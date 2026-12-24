import {
  computeBeverageConsumption,
  computeOpenDeadlineIso,
  DEFAULT_BEVERAGE_DOSE_ML,
  type BeverageClassification,
  type BeverageConsumptionPlan,
  type BeverageItem,
  type BeveragePackaging,
  type BeverageStatus,
  type BeverageStorageLocation,
  type BeverageThermalState,
  type BeverageType,
} from "../domain/beverageRules";
import { supabase } from "../lib/supabase";
import { autoAddToShoppingList } from "../lib/webData";

interface BeverageItemRow {
  id: string;
  group_id: string;
  created_by: string | null;
  nome: string;
  marca: string | null;
  classificacao: BeverageClassification;
  tipo_bebida: BeverageType;
  teor_alcoolico: number | string | null;
  quantidade: number | string;
  volume_ml: number | string;
  volume_restante_ml: number | string;
  dose_padrao_ml: number | string;
  tipo_embalagem: BeveragePackaging;
  local_armazenamento: BeverageStorageLocation;
  estado_termico: BeverageThermalState;
  status: BeverageStatus;
  data_validade: string | null;
  validade_nao_aplica: boolean;
  data_abertura: string | null;
  dias_validade_aberta: number | null;
  limite_consumo_aberta: string | null;
  tags: string[] | null;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BeverageActionResult {
  item: BeverageItem;
  synced: boolean;
}

export interface BeverageConsumeResult extends BeverageActionResult {
  plan: BeverageConsumptionPlan;
}

const isMissingBeverageTableError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (msg.includes("beverage_items") &&
      (msg.includes("does not exist") ||
        msg.includes("schema cache") ||
        msg.includes("could not find")))
  );
};

const mapRowToBeverageItem = (row: BeverageItemRow): BeverageItem => {
  const volumeMl = Math.max(1, Math.round(Number(row.volume_ml) || 750));
  const rawRemaining = Number(row.volume_restante_ml);
  const volumeRestanteMl = Number.isFinite(rawRemaining)
    ? Math.max(0, Math.min(volumeMl, Math.round(rawRemaining)))
    : volumeMl;

  return {
    id: row.id,
    group_id: row.group_id,
    created_by: row.created_by ?? null,
    nome: row.nome,
    marca: row.marca ?? null,
    classificacao: row.classificacao,
    tipo_bebida: row.tipo_bebida,
    teor_alcoolico:
      row.teor_alcoolico === null || row.teor_alcoolico === undefined
        ? null
        : Number(row.teor_alcoolico),
    quantidade: Math.max(0, Math.round(Number(row.quantidade) || 0)),
    volume_ml: volumeMl,
    volume_restante_ml: volumeRestanteMl,
    dose_padrao_ml: Math.max(1, Math.round(Number(row.dose_padrao_ml) || DEFAULT_BEVERAGE_DOSE_ML)),
    tipo_embalagem: row.tipo_embalagem,
    local_armazenamento: row.local_armazenamento,
    estado_termico: row.estado_termico,
    status: row.status,
    data_validade: row.data_validade ? row.data_validade.slice(0, 10) : null,
    validade_nao_aplica: Boolean(row.validade_nao_aplica),
    data_abertura: row.data_abertura ?? null,
    dias_validade_aberta:
      row.dias_validade_aberta === null || row.dias_validade_aberta === undefined
        ? null
        : Number(row.dias_validade_aberta),
    limite_consumo_aberta: row.limite_consumo_aberta ?? null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    observacoes: row.observacoes ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * Carrega os itens da Adega do grupo ativo a partir do Supabase.
 * Retorna null quando a tabela ainda não existe no ambiente (fallback local)
 * e lança erro em falhas de rede ou permissão para exibição de estado de erro.
 *
 * @param groupId - UUID do grupo ativo
 * @returns Lista de bebidas do grupo ou null se tabela ausente
 */
export const loadBeverageItemsFromSupabase = async (
  groupId: string,
): Promise<BeverageItem[] | null> => {
  if (!groupId) return null;

  const { data, error } = await supabase
    .from("beverage_items")
    .select("*")
    .eq("group_id", groupId)
    .order("nome", { ascending: true });

  if (error) {
    if (isMissingBeverageTableError(error)) {
      return null;
    }
    throw new Error(error.message || "Falha ao carregar bebidas da Adega.");
  }

  return ((data ?? []) as BeverageItemRow[]).map(mapRowToBeverageItem);
};

/**
 * Persiste ou atualiza uma bebida no Supabase (`public.beverage_items`).
 *
 * @param item - Registro completo da bebida
 * @returns Verdadeiro se persistido remotamente, falso se pendente em fallback local
 */
export const upsertBeverageItemInSupabase = async (item: BeverageItem): Promise<boolean> => {
  const safeVolume = Math.max(1, Math.round(item.volume_ml));
  const safeRemaining = Math.max(0, Math.min(safeVolume, Math.round(item.volume_restante_ml)));
  const safeAbv =
    item.classificacao === "alcoolica"
      ? item.teor_alcoolico
      : item.teor_alcoolico !== null && item.teor_alcoolico <= 0.5
        ? item.teor_alcoolico
        : null;

  try {
    const { error } = await supabase.from("beverage_items").upsert({
      id: item.id,
      group_id: item.group_id,
      created_by: item.created_by,
      nome: item.nome,
      marca: item.marca,
      classificacao: item.classificacao,
      tipo_bebida: item.tipo_bebida,
      teor_alcoolico: safeAbv,
      quantidade: Math.max(0, Math.round(item.quantidade)),
      volume_ml: safeVolume,
      volume_restante_ml: safeRemaining,
      dose_padrao_ml: Math.max(1, Math.round(item.dose_padrao_ml || DEFAULT_BEVERAGE_DOSE_ML)),
      tipo_embalagem: item.tipo_embalagem,
      local_armazenamento: item.local_armazenamento,
      estado_termico: item.estado_termico,
      status: item.status,
      data_validade: item.validade_nao_aplica ? null : item.data_validade,
      validade_nao_aplica: item.validade_nao_aplica,
      data_abertura: item.data_abertura,
      dias_validade_aberta: item.dias_validade_aberta,
      limite_consumo_aberta: item.limite_consumo_aberta,
      tags: item.tags,
      observacoes: item.observacoes,
    });

    if (error) {
      if (!isMissingBeverageTableError(error)) {
        console.warn("[beverageService] Falha ao salvar bebida:", error.message);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[beverageService] Erro ao persistir bebida:", err);
    return false;
  }
};

/**
 * Remove uma bebida do Supabase pelo ID.
 *
 * @param itemId - UUID da bebida
 * @returns Verdadeiro se removida remotamente, falso se pendente de sincronização
 */
export const deleteBeverageItemInSupabase = async (itemId: string): Promise<boolean> => {
  try {
    const { error } = await supabase.from("beverage_items").delete().eq("id", itemId);
    if (error) {
      if (!isMissingBeverageTableError(error)) {
        console.warn("[beverageService] Falha ao excluir bebida:", error.message);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[beverageService] Erro ao excluir bebida:", err);
    return false;
  }
};

/**
 * Calcula o estado atualizado de uma bebida ao ser aberta.
 *
 * @param item - Bebida atual
 * @param now - Data/hora de abertura opcional
 * @returns Bebida atualizada com status `aberta`, `data_abertura` e `limite_consumo_aberta`
 */
export const buildOpenedBeverageItem = (
  item: BeverageItem,
  now: Date = new Date(),
): BeverageItem => {
  const nowIso = now.toISOString();
  const openedAt = item.status === "aberta" && item.data_abertura ? item.data_abertura : nowIso;
  const deadline = computeOpenDeadlineIso(openedAt, item.dias_validade_aberta);
  const nextRemaining = item.volume_restante_ml > 0 ? item.volume_restante_ml : item.volume_ml;

  return {
    ...item,
    status: "aberta",
    volume_restante_ml: nextRemaining,
    data_abertura: openedAt,
    limite_consumo_aberta: deadline,
    updated_at: nowIso,
  };
};

/**
 * Abre uma bebida fechada e persiste a alteração no Supabase.
 *
 * @param item - Bebida a ser aberta
 * @param now - Data/hora de referência opcional
 * @returns Bebida atualizada e status de sincronização
 */
export const openBeverage = async (
  item: BeverageItem,
  now: Date = new Date(),
): Promise<BeverageActionResult> => {
  const updated = buildOpenedBeverageItem(item, now);
  const synced = await upsertBeverageItemInSupabase(updated);
  return { item: updated, synced };
};

/**
 * Calcula o estado atualizado de uma bebida após consumo de volume (em ml).
 *
 * @param item - Bebida atual
 * @param requestedVolumeMl - Volume solicitado em ml
 * @param now - Data/hora de referência opcional
 * @returns Bebida atualizada e plano calculado pelo domínio
 */
export const buildConsumedBeverageItem = (
  item: BeverageItem,
  requestedVolumeMl: number,
  now: Date = new Date(),
): { item: BeverageItem; plan: BeverageConsumptionPlan } => {
  const plan = computeBeverageConsumption(item, requestedVolumeMl, now);
  const updated: BeverageItem = {
    ...item,
    quantidade: plan.nextQuantity,
    volume_restante_ml: plan.nextVolumeRemainingMl,
    status: plan.nextStatus,
    data_abertura: plan.nextDataAbertura,
    limite_consumo_aberta: plan.nextLimiteConsumoAberta,
    updated_at: now.toISOString(),
  };
  return { item: updated, plan };
};

/**
 * Registra o consumo de uma bebida em ml (usando `computeBeverageConsumption`) e persiste no Supabase.
 *
 * @param item - Bebida a ser consumida
 * @param requestedVolumeMl - Volume consumido em ml (padrão: `item.dose_padrao_ml`)
 * @param now - Data/hora de referência opcional
 * @returns Bebida atualizada, plano de consumo e status de sincronização
 */
export const consumeBeverage = async (
  item: BeverageItem,
  requestedVolumeMl: number = item.dose_padrao_ml,
  now: Date = new Date(),
): Promise<BeverageConsumeResult> => {
  const { item: updated, plan } = buildConsumedBeverageItem(item, requestedVolumeMl, now);
  const synced = await upsertBeverageItemInSupabase(updated);
  return { item: updated, plan, synced };
};

/**
 * Calcula o estado atualizado da bebida ao alterar o estado térmico.
 *
 * @param item - Bebida atual
 * @param estadoTermico - Novo estado térmico (`ambiente`, `gelando` ou `gelada`)
 * @param now - Data/hora opcional
 * @returns Bebida atualizada
 */
export const buildThermalUpdatedBeverageItem = (
  item: BeverageItem,
  estadoTermico: BeverageThermalState,
  now: Date = new Date(),
): BeverageItem => ({
  ...item,
  estado_termico: estadoTermico,
  updated_at: now.toISOString(),
});

/**
 * Atualiza o estado térmico da bebida e persiste no Supabase.
 *
 * @param item - Bebida a atualizar
 * @param estadoTermico - Novo estado térmico (`ambiente` | `gelando` | `gelada`)
 * @param now - Data/hora opcional
 * @returns Bebida atualizada e status de sincronização
 */
export const updateBeverageThermalState = async (
  item: BeverageItem,
  estadoTermico: BeverageThermalState,
  now: Date = new Date(),
): Promise<BeverageActionResult> => {
  const updated = buildThermalUpdatedBeverageItem(item, estadoTermico, now);
  const synced = await upsertBeverageItemInSupabase(updated);
  return { item: updated, synced };
};

/**
 * Envia o nome da bebida para a lista de compras ativa do grupo na categoria Bebidas.
 *
 * @param groupId - UUID do grupo ativo
 * @param itemName - Nome da bebida a adicionar
 * @returns Verdadeiro se foi inserida, falso se já existia na lista
 */
export const sendBeverageToShoppingList = async (
  groupId: string,
  itemName: string,
): Promise<boolean> => {
  return autoAddToShoppingList(groupId, itemName, "Bebidas");
};
