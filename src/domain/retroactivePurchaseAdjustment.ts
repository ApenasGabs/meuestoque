export type RetroactiveMovementType =
  | "ajuste_compra_entrada"
  | "ajuste_compra_saida"
  | "ajuste_compra_preco";

export interface RetroactivePermissionContext {
  userId: string | null | undefined;
  isGroupMember: boolean;
  listStatus?: string | null;
  listAtiva?: boolean | null;
  itemComprado: boolean;
}

export interface RetroactivePermissionCheckResult {
  allowed: boolean;
  reason?: string;
}

export interface RetroactiveAdjustmentInput {
  itemNome: string;
  currentQuantityNum: number;
  unidade: string;
  currentPrecoUnitario: number | null;
  currentPrecoTotal: number | null;
  newQuantidadeNum?: number | null;
  newPrecoUnitario?: number | null;
  newPrecoTotal?: number | null;
  clearPrice?: boolean;
  packSize?: number | null;
  lotInitialQuantity?: number | null;
  lotRemainingQuantity?: number | null;
  currentStockQuantity?: number | null;
  otherBoughtItemsTotal?: number;
}

export interface RetroactiveAdjustmentCalculation {
  previousQuantityNum: number;
  newQuantityNum: number;
  unidade: string;
  formattedQuantityLabel: string;
  previousTotalPrice: number | null;
  newTotalPrice: number | null;
  newUnitPrice: number | null;
  conversionFactor: number;
  lotConsumedQuantity: number;
  newLotInitialQuantity: number;
  newLotRemainingQuantity: number | null;
  lotUnitCost: number | null;
  stockQuantityDelta: number;
  projectedStockQuantity: number | null;
  projectedListTotal: number | null;
  movementType: RetroactiveMovementType | null;
  movementQuantity: number;
}

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const formatNumericLabel = (value: number): string => {
  const rounded = roundTo(value, 4);
  return String(rounded);
};

/**
 * Valida pre-requisitos de permissao e estado para edicao retroativa de item em lista fechada.
 *
 * @param context - Contexto de autenticacao, membership e status da lista/item
 * @returns Resultado indicando se o ajuste e permitido e o motivo em caso negativo
 */
export const canAdjustClosedListItem = (
  context: RetroactivePermissionContext,
): RetroactivePermissionCheckResult => {
  if (!context.userId || context.userId.trim().length === 0) {
    return { allowed: false, reason: "Usuário não autenticado" };
  }

  if (!context.isGroupMember) {
    return { allowed: false, reason: "Sem permissão para editar item deste grupo" };
  }

  const effectiveStatus = context.listStatus ?? (context.listAtiva ? "active" : "closed");
  if (effectiveStatus !== "closed" || context.listAtiva === true) {
    return {
      allowed: false,
      reason: "Ajuste retroativo permitido apenas para listas já fechadas",
    };
  }

  if (!context.itemComprado) {
    return {
      allowed: false,
      reason: "Apenas itens comprados podem ser ajustados retroativamente",
    };
  }

  return { allowed: true };
};

/**
 * Calcula de forma deterministica o impacto de quantidade, precos, lote FIFO,
 * saldo de estoque, total da compra e tipo de movimento de ajuste retroativo.
 *
 * @param input - Estado atual do item/lote/estoque e novos valores informados
 * @returns Projecao completa validada para persistencia ou preview
 * @throws {Error} Quando valores sao invalidos ou violam saldo ja consumido do lote
 */
export const computeRetroactiveItemAdjustment = (
  input: RetroactiveAdjustmentInput,
): RetroactiveAdjustmentCalculation => {
  if (
    input.newQuantidadeNum !== undefined &&
    input.newQuantidadeNum !== null &&
    (!Number.isFinite(input.newQuantidadeNum) || input.newQuantidadeNum <= 0)
  ) {
    throw new Error("Quantidade deve ser maior que zero");
  }

  if (
    input.newPrecoUnitario !== undefined &&
    input.newPrecoUnitario !== null &&
    (!Number.isFinite(input.newPrecoUnitario) || input.newPrecoUnitario < 0)
  ) {
    throw new Error("Preço unitário não pode ser negativo");
  }

  if (
    input.newPrecoTotal !== undefined &&
    input.newPrecoTotal !== null &&
    (!Number.isFinite(input.newPrecoTotal) || input.newPrecoTotal < 0)
  ) {
    throw new Error("Preço total não pode ser negativo");
  }

  const hasQtyInput =
    input.newQuantidadeNum !== undefined && input.newQuantidadeNum !== null;
  const hasUnitPriceInput =
    input.newPrecoUnitario !== undefined && input.newPrecoUnitario !== null;
  const hasTotalPriceInput =
    input.newPrecoTotal !== undefined && input.newPrecoTotal !== null;
  const clearPrice = Boolean(input.clearPrice);

  if (!hasQtyInput && !hasUnitPriceInput && !hasTotalPriceInput && !clearPrice) {
    throw new Error("Informe ao menos quantidade ou preço para ajustar o item");
  }

  const previousQuantityNum =
    Number.isFinite(input.currentQuantityNum) && input.currentQuantityNum > 0
      ? roundTo(input.currentQuantityNum, 4)
      : 1;
  const newQuantityNum = hasQtyInput
    ? roundTo(input.newQuantidadeNum as number, 4)
    : previousQuantityNum;

  const unidade = input.unidade.trim() || "Un";
  const formattedQuantityLabel = `${formatNumericLabel(newQuantityNum)} ${unidade}`;

  const previousTotalPrice =
    input.currentPrecoTotal !== null && input.currentPrecoTotal > 0
      ? roundTo(input.currentPrecoTotal, 2)
      : null;

  let newTotalPrice: number | null = null;
  let newUnitPrice: number | null = null;

  if (clearPrice) {
    newTotalPrice = null;
    newUnitPrice = null;
  } else if (hasTotalPriceInput && hasUnitPriceInput) {
    const roundedTotal = roundTo(input.newPrecoTotal as number, 2);
    const roundedUnit = roundTo(input.newPrecoUnitario as number, 4);
    newTotalPrice = roundedTotal > 0 ? roundedTotal : null;
    newUnitPrice = roundedUnit > 0 ? roundedUnit : null;
  } else if (hasTotalPriceInput) {
    const roundedTotal = roundTo(input.newPrecoTotal as number, 2);
    newTotalPrice = roundedTotal > 0 ? roundedTotal : null;
    newUnitPrice =
      newTotalPrice !== null && newQuantityNum > 0
        ? roundTo(newTotalPrice / newQuantityNum, 4)
        : null;
  } else if (hasUnitPriceInput) {
    const roundedUnit = roundTo(input.newPrecoUnitario as number, 4);
    newUnitPrice = roundedUnit > 0 ? roundedUnit : null;
    newTotalPrice =
      newUnitPrice !== null && newQuantityNum > 0
        ? roundTo(newUnitPrice * newQuantityNum, 2)
        : null;
  } else if (input.currentPrecoUnitario !== null && input.currentPrecoUnitario > 0) {
    newUnitPrice = roundTo(input.currentPrecoUnitario, 4);
    newTotalPrice = roundTo(newUnitPrice * newQuantityNum, 2);
  } else if (previousTotalPrice !== null && previousTotalPrice > 0) {
    newTotalPrice = previousTotalPrice;
    newUnitPrice =
      newQuantityNum > 0 ? roundTo(newTotalPrice / newQuantityNum, 4) : null;
  }

  const hasLot =
    input.lotInitialQuantity !== undefined &&
    input.lotInitialQuantity !== null &&
    input.lotRemainingQuantity !== undefined &&
    input.lotRemainingQuantity !== null;

  let conversionFactor = 1;
  if (
    hasLot &&
    input.packSize !== undefined &&
    input.packSize !== null &&
    input.packSize > 0 &&
    previousQuantityNum > 0 &&
    Math.abs((input.lotInitialQuantity as number) - previousQuantityNum * input.packSize) < 0.001
  ) {
    conversionFactor = input.packSize;
  }

  const oldLotInitial = hasLot
    ? roundTo(input.lotInitialQuantity as number, 4)
    : previousQuantityNum;
  const newLotInitialQuantity = roundTo(newQuantityNum * conversionFactor, 4);
  const stockQuantityDelta = roundTo(newLotInitialQuantity - oldLotInitial, 4);

  let lotConsumedQuantity = 0;
  let newLotRemainingQuantity: number | null = null;

  if (hasLot) {
    const oldRemaining = roundTo(input.lotRemainingQuantity as number, 4);
    lotConsumedQuantity = Math.max(0, roundTo(oldLotInitial - oldRemaining, 4));
    if (newLotInitialQuantity < lotConsumedQuantity) {
      throw new Error(
        `Não é possível reduzir a quantidade para ${newLotInitialQuantity} pois ${lotConsumedQuantity} já foi consumido deste lote`,
      );
    }
    newLotRemainingQuantity = Math.max(0, roundTo(oldRemaining + stockQuantityDelta, 4));
  } else if (
    input.currentStockQuantity !== undefined &&
    input.currentStockQuantity !== null &&
    input.currentStockQuantity + stockQuantityDelta < 0
  ) {
    throw new Error(
      `Não é possível reduzir a quantidade pois o saldo atual em estoque (${input.currentStockQuantity}) ficaria negativo`,
    );
  }

  const projectedStockQuantity =
    input.currentStockQuantity !== undefined && input.currentStockQuantity !== null
      ? Math.max(0, roundTo(input.currentStockQuantity + stockQuantityDelta, 4))
      : null;

  const lotUnitCost =
    newTotalPrice !== null && newTotalPrice > 0 && newLotInitialQuantity > 0
      ? roundTo(newTotalPrice / newLotInitialQuantity, 6)
      : null;

  const otherTotal = roundTo(input.otherBoughtItemsTotal ?? 0, 2);
  const rawListTotal = roundTo(otherTotal + (newTotalPrice ?? 0), 2);
  const projectedListTotal = rawListTotal > 0 ? rawListTotal : null;

  const priceChanged =
    newTotalPrice !== previousTotalPrice ||
    newUnitPrice !== input.currentPrecoUnitario;
  const qtyChanged = stockQuantityDelta !== 0;

  let movementType: RetroactiveMovementType | null = null;
  let movementQuantity = 0;

  if (qtyChanged || priceChanged) {
    if (stockQuantityDelta > 0) {
      movementType = "ajuste_compra_entrada";
      movementQuantity = stockQuantityDelta;
    } else if (stockQuantityDelta < 0) {
      movementType = "ajuste_compra_saida";
      movementQuantity = Math.abs(stockQuantityDelta);
    } else {
      movementType = "ajuste_compra_preco";
      movementQuantity = 0;
    }
  }

  return {
    previousQuantityNum,
    newQuantityNum,
    unidade,
    formattedQuantityLabel,
    previousTotalPrice,
    newTotalPrice,
    newUnitPrice,
    conversionFactor,
    lotConsumedQuantity,
    newLotInitialQuantity,
    newLotRemainingQuantity,
    lotUnitCost,
    stockQuantityDelta,
    projectedStockQuantity,
    projectedListTotal,
    movementType,
    movementQuantity,
  };
};
