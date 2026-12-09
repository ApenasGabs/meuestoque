import { supabase } from "../lib/supabase";
import {
  getStockLotsByStockItem,
  type ItemRecord,
  type StockItemRecord,
  type StockLotRecord,
} from "../lib/webData";
import { extractProductParts } from "./brandDictionaryService";
import {
  getPriceHistoryForBaseProduct,
  recordStorePriceHistory,
  type StorePriceRecord,
} from "./priceHistoryService";
import {
  quoteShoppingItemOnTenda,
  type ProductSize,
  type TendaBranchInfo,
  type TendaItemQuote,
} from "./tendaService";

export type PriceAlarmSourceType = "list" | "stock" | "custom";

export interface PriceAlarm {
  id: string;
  groupId: string;
  createdBy: string | null;
  sourceType: PriceAlarmSourceType;
  sourceItemId: string | null;
  itemName: string;
  baseProduct: string;
  targetPrice: number;
  active: boolean;
  lastCheckedPrice: number | null;
  lastCheckedSource: string | null;
  lastCheckedAt: string | null;
  lastNotifiedPrice: number | null;
  lastNotifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PriceAlarmInput {
  id?: string;
  groupId: string;
  createdBy?: string | null;
  sourceType: PriceAlarmSourceType;
  sourceItemId?: string | null;
  itemName: string;
  targetPrice: number;
  active?: boolean;
}

export interface PriceAlarmNotification {
  id: string;
  alarmId: string;
  groupId: string;
  itemName: string;
  currentPrice: number;
  targetPrice: number;
  source: string;
  triggeredAt: string;
  read: boolean;
}

export interface PriceCandidate {
  price: number;
  source: string;
  observedAt: string;
  productName?: string;
}

export interface PriceCheckContext {
  listItems: ItemRecord[];
  stockItems: StockItemRecord[];
  tendaBranch?: TendaBranchInfo | null;
  bypassMarketCache?: boolean;
  historyCache?: Map<string, StorePriceRecord[]>;
  lotsCache?: Map<string, StockLotRecord[]>;
  marketQuoteCache?: Map<string, TendaItemQuote>;
}

interface PriceAlarmRow {
  id: string;
  group_id: string;
  created_by: string | null;
  source_type: PriceAlarmSourceType;
  source_item_id: string | null;
  item_name: string;
  produto_base: string | null;
  target_price: number | string;
  active: boolean;
  last_checked_price: number | string | null;
  last_checked_source: string | null;
  last_checked_at: string | null;
  last_notified_price: number | string | null;
  last_notified_at: string | null;
  created_at: string;
  updated_at: string;
}

import { formatBrl } from "../utils/formatters";

const DAILY_RENOTIFY_INTERVAL_MS = 24 * 60 * 60 * 1000;
const HISTORY_LOOKBACK_DAYS = 14;

/**
 * Formata um valor numérico em moeda brasileira (BRL).
 *
 * @param value - Valor monetário
 * @returns String formatada como "R$ 0,00"
 */
export const formatCurrencyBrl = (value: number): string => {
  return formatBrl(value);
};

/**
 * Normaliza um nome de produto para comparações case-insensitive e sem acentos.
 *
 * @param value - Nome original do produto
 * @returns Nome normalizado
 */
export const normalizeAlarmName = (value: string): string => {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
};

/**
 * Verifica se o preço atual está estritamente abaixo do limite configurado no alarme.
 *
 * @param currentPrice - Preço observado
 * @param targetPrice - Limite máximo desejado
 * @returns Verdadeiro quando o preço atual é positivo e menor que o limite
 */
export const isPriceBelowTarget = (
  currentPrice: number | null | undefined,
  targetPrice: number,
): boolean => {
  if (typeof currentPrice !== "number" || !Number.isFinite(currentPrice) || currentPrice <= 0) {
    return false;
  }
  if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
    return false;
  }
  return currentPrice < targetPrice;
};

/**
 * Calcula o preço unitário efetivo de um item da lista de compras.
 *
 * @param item - Campos de preço e quantidade do item
 * @returns Preço unitário positivo ou null quando indisponível
 */
export const getEffectiveListItemUnitPrice = (
  item: Pick<ItemRecord, "preco" | "preco_unitario" | "quantidade_num">,
): number | null => {
  if (
    typeof item.preco_unitario === "number" &&
    Number.isFinite(item.preco_unitario) &&
    item.preco_unitario > 0
  ) {
    return item.preco_unitario;
  }

  if (typeof item.preco === "number" && Number.isFinite(item.preco) && item.preco > 0) {
    if (
      typeof item.quantidade_num === "number" &&
      Number.isFinite(item.quantidade_num) &&
      item.quantidade_num > 1
    ) {
      return Math.round((item.preco / item.quantidade_num) * 100) / 100;
    }
    return item.preco;
  }

  return null;
};

/**
 * Formata a mensagem padrão de notificação contendo nome do item, preço atual e limite.
 *
 * @param params - Dados do disparo do alarme
 * @returns Mensagem legível para toast e notificação nativa
 */
export const formatPriceAlarmNotificationMessage = (params: {
  itemName: string;
  currentPrice: number;
  targetPrice: number;
  source?: string | null;
}): string => {
  const baseMessage = `${params.itemName}: preço atual ${formatCurrencyBrl(params.currentPrice)} (limite: ${formatCurrencyBrl(params.targetPrice)})`;
  return params.source ? `${baseMessage} - ${params.source}` : baseMessage;
};

interface NormalizedProductSize {
  kind: "mass" | "volume";
  value: number;
}

const normalizeSize = (size: ProductSize | null | undefined): NormalizedProductSize | null => {
  if (!size || !Number.isFinite(size.value) || size.value <= 0) {
    return null;
  }
  if (size.unit === "kg") {
    return { kind: "mass", value: size.value * 1000 };
  }
  if (size.unit === "g") {
    return { kind: "mass", value: size.value };
  }
  if (size.unit === "l") {
    return { kind: "volume", value: size.value * 1000 };
  }
  return { kind: "volume", value: size.value };
};

const areSizesEqual = (
  a: NormalizedProductSize | null,
  b: NormalizedProductSize | null,
): boolean => {
  if (!a || !b) return false;
  return a.kind === b.kind && Math.abs(a.value - b.value) <= 0.01;
};

const isGenericCustomAlarm = (
  alarm: Pick<PriceAlarm, "sourceType" | "itemName">,
  alarmParts: ReturnType<typeof extractProductParts>,
): boolean => {
  return alarm.sourceType === "custom" && !alarmParts.brand && !alarmParts.size;
};

const areAlarmAndProductCompatible = (
  candidateName: string,
  alarm: Pick<PriceAlarm, "sourceType" | "itemName" | "baseProduct">,
): boolean => {
  const candNorm = normalizeAlarmName(candidateName);
  const alarmNorm = normalizeAlarmName(alarm.itemName);
  if (!candNorm || !alarmNorm) return false;
  if (candNorm === alarmNorm) return true;

  const candParts = extractProductParts(candidateName);
  const alarmParts = extractProductParts(alarm.itemName);
  const candBase = normalizeAlarmName(candParts.baseProduct);
  const alarmBase = normalizeAlarmName(
    alarm.baseProduct || alarmParts.baseProduct || alarm.itemName,
  );

  if (!candBase || !alarmBase || candBase !== alarmBase) {
    return false;
  }

  // Fallback por baseProduct sem marca/tamanho e permitido apenas para alarmes genericos customizados
  if (isGenericCustomAlarm(alarm, alarmParts)) {
    return true;
  }

  const candBrand = candParts.brand ? normalizeAlarmName(candParts.brand) : null;
  const alarmBrand = alarmParts.brand ? normalizeAlarmName(alarmParts.brand) : null;
  if (candBrand !== alarmBrand) {
    return false;
  }

  const candSize = normalizeSize(candParts.size);
  const alarmSize = normalizeSize(alarmParts.size);
  if (candSize === null && alarmSize === null) {
    return true;
  }
  return areSizesEqual(candSize, alarmSize);
};

const hasConflictingSourceId = (
  alarm: Pick<PriceAlarm, "sourceType" | "sourceItemId">,
  params: { sourceType: "list" | "stock"; sourceItemId?: string | null },
): boolean => {
  return Boolean(
    params.sourceItemId &&
      alarm.sourceType === params.sourceType &&
      alarm.sourceItemId &&
      alarm.sourceItemId !== params.sourceItemId,
  );
};

/**
 * Localiza um alarme correspondente a um item específico da lista ou do estoque.
 *
 * @param alarms - Lista de alarmes carregados
 * @param params - Critérios de identificação do item
 * @returns O alarme correspondente ou null
 */
export const findMatchingAlarmForItem = (
  alarms: PriceAlarm[],
  params: {
    groupId?: string | null;
    sourceType: "list" | "stock";
    sourceItemId?: string | null;
    itemName: string;
  },
): PriceAlarm | null => {
  const scopedAlarms = params.groupId
    ? alarms.filter((alarm) => alarm.groupId === params.groupId)
    : alarms;

  if (params.sourceItemId) {
    const byId = scopedAlarms.find(
      (alarm) =>
        alarm.sourceType === params.sourceType && alarm.sourceItemId === params.sourceItemId,
    );
    if (byId) return byId;
  }

  const normalizedName = normalizeAlarmName(params.itemName);
  if (!normalizedName) return null;

  const exactNameMatch = scopedAlarms.find(
    (alarm) =>
      !hasConflictingSourceId(alarm, params) && normalizeAlarmName(alarm.itemName) === normalizedName,
  );
  if (exactNameMatch) return exactNameMatch;

  return (
    scopedAlarms.find(
      (alarm) =>
        !hasConflictingSourceId(alarm, params) &&
        areAlarmAndProductCompatible(params.itemName, alarm),
    ) ?? null
  );
};

/**
 * Determina se uma nova notificação deve ser disparada evitando spam repetido no mesmo preço.
 *
 * @param alarm - Alarme avaliado
 * @param detectedPrice - Preço mais recente encontrado
 * @param nowMs - Timestamp atual em milissegundos
 * @returns Verdadeiro se deve emitir nova notificação
 */
export const shouldDispatchAlarmNotification = (
  alarm: PriceAlarm,
  detectedPrice: number,
  nowMs: number = Date.now(),
): boolean => {
  if (!alarm.active || !isPriceBelowTarget(detectedPrice, alarm.targetPrice)) {
    return false;
  }

  if (!alarm.lastNotifiedAt || alarm.lastNotifiedPrice === null) {
    return true;
  }

  if (detectedPrice < alarm.lastNotifiedPrice) {
    return true;
  }

  const lastNotifiedMs = new Date(alarm.lastNotifiedAt).getTime();
  if (Number.isNaN(lastNotifiedMs)) {
    return true;
  }

  return nowMs - lastNotifiedMs >= DAILY_RENOTIFY_INTERVAL_MS;
};

const namesMatch = (candidateName: string, alarm: PriceAlarm): boolean => {
  return areAlarmAndProductCompatible(candidateName, alarm);
};

/**
 * Consulta todas as fontes disponíveis (lista de compras, histórico de cotações,
 * lotes do estoque e mercado Tenda) e retorna o menor preço válido encontrado.
 *
 * @param alarm - Alarme de preço configurado
 * @param context - Contexto compartilhado de itens e caches da verificação
 * @returns Candidato com menor preço encontrado ou null
 */
export const findBestPriceForAlarm = async (
  alarm: PriceAlarm,
  context: PriceCheckContext,
): Promise<PriceCandidate | null> => {
  const candidates: PriceCandidate[] = [];
  const nowIso = new Date().toISOString();

  // 1. Preço atual nos itens da lista de compras
  for (const listItem of context.listItems) {
    const isDirectMatch = alarm.sourceType === "list" && alarm.sourceItemId === listItem.id;
    if (!isDirectMatch && !namesMatch(listItem.nome, alarm)) {
      continue;
    }

    const unitPrice = getEffectiveListItemUnitPrice(listItem);
    if (unitPrice !== null && unitPrice > 0) {
      candidates.push({
        price: unitPrice,
        source: "Lista de Compras",
        observedAt: listItem.criado_em ?? nowIso,
        productName: listItem.nome,
      });
    }
  }

  // 2. Histórico recente de cotações e NFC-e (store_price_history)
  const baseKey = (alarm.baseProduct || alarm.itemName).trim();
  if (baseKey) {
    try {
      const historyCache = context.historyCache;
      const cacheKey = normalizeAlarmName(baseKey);
      let historyRecords = historyCache?.get(cacheKey);
      if (!historyRecords) {
        historyRecords = await getPriceHistoryForBaseProduct(baseKey, HISTORY_LOOKBACK_DAYS);
        historyCache?.set(cacheKey, historyRecords);
      }

      for (const rec of historyRecords) {
        const recPrice = Number(rec.preco);
        if (!Number.isFinite(recPrice) || recPrice <= 0) continue;
        const candidateName = rec.produto_nome || rec.produto_base;
        if (candidateName && !namesMatch(candidateName, alarm)) {
          continue;
        }
        const label =
          rec.loja === "tenda"
            ? `Histórico Tenda (${rec.filial_nome || "Mercado"})`
            : rec.filial_nome || rec.loja || "Histórico de Preços";
        candidates.push({
          price: recPrice,
          source: label,
          observedAt: rec.data_cotacao || rec.created_at || nowIso,
          productName: rec.produto_nome,
        });
      }
    } catch {
      // Continua verificação com as demais fontes caso o histórico falhe
    }
  }

  // 3. Lotes recentes do estoque (stock_lots)
  const matchedStock = context.stockItems.find((stockItem) => {
    if (alarm.sourceType === "stock" && alarm.sourceItemId === stockItem.id) {
      return true;
    }
    return namesMatch(stockItem.nome, alarm);
  });

  if (matchedStock) {
    try {
      const lotsCache = context.lotsCache;
      let lots = lotsCache?.get(matchedStock.id);
      if (!lots) {
        lots = await getStockLotsByStockItem(matchedStock.id);
        lotsCache?.set(matchedStock.id, lots);
      }

      for (const lot of lots.slice(0, 5)) {
        if (typeof lot.custo_unitario === "number" && lot.custo_unitario > 0) {
          candidates.push({
            price: lot.custo_unitario,
            source: "Última Compra (Estoque)",
            observedAt: lot.data_compra || lot.created_at || nowIso,
            productName: matchedStock.nome,
          });
        }
      }
    } catch {
      // Ignora erro de consulta de lotes para não interromper alarmes
    }
  }

  // 4. Cotação recente de mercado (Tenda Atacado)
  if (context.tendaBranch?.branchId) {
    try {
      const quoteKey = `${context.tendaBranch.branchId}::${normalizeAlarmName(alarm.itemName)}`;
      let quote = context.marketQuoteCache?.get(quoteKey);
      if (!quote) {
        quote = await quoteShoppingItemOnTenda(
          alarm.itemName,
          context.tendaBranch.branchId,
          undefined,
          Boolean(context.bypassMarketCache),
        );
        context.marketQuoteCache?.set(quoteKey, quote);
        if (quote.startingFromPrice && quote.startingFromPrice > 0) {
          void recordStorePriceHistory([quote], context.tendaBranch);
        }
      }

      if (quote.startingFromPrice && quote.startingFromPrice > 0) {
        candidates.push({
          price: quote.startingFromPrice,
          source: `Tenda (${context.tendaBranch.branchName})`,
          observedAt: nowIso,
          productName: quote.recommended?.name || alarm.itemName,
        });
      }
    } catch {
      // Falha silenciosa em consulta externa de mercado
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  return candidates.reduce((best, current) => (current.price < best.price ? current : best));
};

/**
 * Retorna o status atual de permissão de notificações nativas do navegador.
 *
 * @returns Estado da permissão ou "unsupported" se indisponível
 */
export const getNativeNotificationPermission = (): NotificationPermission | "unsupported" => {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
};

/**
 * Solicita permissão ao usuário para enviar notificações nativas do navegador.
 *
 * @returns Permissão concedida/negada ou "unsupported"
 */
export const requestNativeNotificationPermission = async (): Promise<
  NotificationPermission | "unsupported"
> => {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (window.Notification.permission === "granted") {
    return "granted";
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
};

/**
 * Envia uma notificação nativa do navegador quando a permissão estiver concedida.
 *
 * @param params - Dados do item e valores do alarme disparado
 * @returns Verdadeiro se a notificação foi disparada com sucesso
 */
export const sendNativePriceNotification = (params: {
  alarmId: string;
  itemName: string;
  currentPrice: number;
  targetPrice: number;
  source: string;
}): boolean => {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  if (window.Notification.permission !== "granted") {
    return false;
  }

  try {
    const title = `Alarme de Preço: ${params.itemName}`;
    const body = formatPriceAlarmNotificationMessage({
      itemName: params.itemName,
      currentPrice: params.currentPrice,
      targetPrice: params.targetPrice,
      source: params.source,
    });
    new window.Notification(title, {
      body,
      tag: `price-alarm-${params.alarmId}`,
    });
    return true;
  } catch {
    return false;
  }
};

const isMissingTableError = (error: { code?: string; message?: string } | null): boolean => {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("price_alarms") ||
    msg.includes("does not exist")
  );
};

const mapRowToAlarm = (row: PriceAlarmRow): PriceAlarm => ({
  id: row.id,
  groupId: row.group_id,
  createdBy: row.created_by,
  sourceType: row.source_type,
  sourceItemId: row.source_item_id,
  itemName: row.item_name,
  baseProduct: row.produto_base || extractProductParts(row.item_name).baseProduct || row.item_name,
  targetPrice: Number(row.target_price),
  active: Boolean(row.active),
  lastCheckedPrice: row.last_checked_price !== null ? Number(row.last_checked_price) : null,
  lastCheckedSource: row.last_checked_source,
  lastCheckedAt: row.last_checked_at,
  lastNotifiedPrice: row.last_notified_price !== null ? Number(row.last_notified_price) : null,
  lastNotifiedAt: row.last_notified_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/**
 * Carrega os alarmes de preço do grupo a partir do Supabase.
 * Retorna null caso a tabela ainda não exista no ambiente (fallback para estado local).
 *
 * @param groupId - UUID do grupo ativo
 * @returns Lista de alarmes persistidos ou null em caso de tabela ausente/erro
 */
export const loadPriceAlarmsFromSupabase = async (
  groupId: string,
): Promise<PriceAlarm[] | null> => {
  if (!groupId) return null;

  try {
    const { data, error } = await supabase
      .from("price_alarms")
      .select("*")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false });

    if (error) {
      if (!isMissingTableError(error)) {
        console.warn("[priceAlarmService] Falha ao carregar alarmes:", error.message);
      }
      return null;
    }

    return ((data ?? []) as PriceAlarmRow[]).map(mapRowToAlarm);
  } catch {
    return null;
  }
};

/**
 * Persiste ou atualiza um alarme de preço no Supabase.
 * Falha silenciosamente caso a migration ainda não tenha sido aplicada.
 *
 * @param alarm - Alarme de preço completo
 */
export const upsertPriceAlarmInSupabase = async (alarm: PriceAlarm): Promise<void> => {
  try {
    const { error } = await supabase.from("price_alarms").upsert({
      id: alarm.id,
      group_id: alarm.groupId,
      created_by: alarm.createdBy,
      source_type: alarm.sourceType,
      source_item_id: alarm.sourceItemId,
      item_name: alarm.itemName,
      produto_base: alarm.baseProduct,
      target_price: alarm.targetPrice,
      active: alarm.active,
      last_checked_price: alarm.lastCheckedPrice,
      last_checked_source: alarm.lastCheckedSource,
      last_checked_at: alarm.lastCheckedAt,
      last_notified_price: alarm.lastNotifiedPrice,
      last_notified_at: alarm.lastNotifiedAt,
    });

    if (error && !isMissingTableError(error)) {
      console.warn("[priceAlarmService] Falha ao salvar alarme:", error.message);
    }
  } catch {
    // Fallback local garantido pela store
  }
};

/**
 * Remove um alarme de preço do Supabase pelo ID.
 *
 * @param alarmId - UUID do alarme
 */
export const deletePriceAlarmInSupabase = async (alarmId: string): Promise<void> => {
  try {
    const { error } = await supabase.from("price_alarms").delete().eq("id", alarmId);
    if (error && !isMissingTableError(error)) {
      console.warn("[priceAlarmService] Falha ao excluir alarme:", error.message);
    }
  } catch {
    // Fallback local garantido pela store
  }
};
