import { supabase } from "../lib/supabase";
import { autoAddToShoppingList } from "../lib/webData";
import {
  normalizeFreezerUnit,
  type DefrostMethod,
  type FreezerCategory,
  type FreezerItem,
  type FreezerOrigin,
  type FreezerPackaging,
  type FreezerStatus,
} from "../domain/freezerRules";

interface FreezerItemRow {
  id: string;
  group_id: string;
  created_by: string | null;
  nome: string;
  origem: FreezerOrigin;
  categoria_freezer: FreezerCategory;
  tags: string[] | null;
  data_congelamento: string;
  validade_congelado: string;
  dias_validade_descongelado: number;
  sugestao_automatica_validade: boolean;
  quantidade: number | string;
  unidade: string;
  porcoes_por_recipiente: number;
  peso_estimado: number | null;
  tipo_embalagem: FreezerPackaging;
  compartimento: string;
  status: FreezerStatus;
  data_inicio_descongelamento: string | null;
  limite_consumo_descongelado: string | null;
  metodo_descongelamento: DefrostMethod;
  observacoes: string | null;
  incident_id?: string | null;
  created_at: string;
  updated_at: string;
}

const isMissingFreezerTableError = (error: { code?: string; message?: string } | null): boolean => {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("freezer_items") ||
    msg.includes("does not exist")
  );
};

const mapRowToFreezerItem = (row: FreezerItemRow): FreezerItem => ({
  id: row.id,
  group_id: row.group_id,
  created_by: row.created_by,
  nome: row.nome,
  origem: row.origem,
  categoria_freezer: row.categoria_freezer,
  tags: Array.isArray(row.tags) ? row.tags : [],
  data_congelamento: row.data_congelamento.slice(0, 10),
  validade_congelado: row.validade_congelado.slice(0, 10),
  dias_validade_descongelado: Number(row.dias_validade_descongelado) || 0,
  sugestao_automatica_validade: Boolean(row.sugestao_automatica_validade),
  quantidade: Number(row.quantidade) || 0,
  unidade: normalizeFreezerUnit(row.unidade),
  porcoes_por_recipiente: Math.max(1, Number(row.porcoes_por_recipiente) || 1),
  peso_estimado: row.peso_estimado !== null ? Number(row.peso_estimado) : null,
  tipo_embalagem: row.tipo_embalagem,
  compartimento: row.compartimento,
  status: row.status,
  data_inicio_descongelamento: row.data_inicio_descongelamento,
  limite_consumo_descongelado: row.limite_consumo_descongelado,
  metodo_descongelamento: row.metodo_descongelamento,
  observacoes: row.observacoes,
  incident_id: row.incident_id ?? null,
  created_at: row.created_at,
  updated_at: row.updated_at,
});

/**
 * Carrega os itens congelados do grupo ativo a partir do Supabase.
 * Retorna null caso a tabela ainda não exista no ambiente, permitindo fallback local.
 *
 * @param groupId - UUID do grupo ativo
 * @returns Lista de itens do freezer ou null se indisponível
 */
export const loadFreezerItemsFromSupabase = async (
  groupId: string,
): Promise<FreezerItem[] | null> => {
  if (!groupId) return null;

  try {
    const { data, error } = await supabase
      .from("freezer_items")
      .select("*")
      .eq("group_id", groupId)
      .order("validade_congelado", { ascending: true });

    if (error) {
      if (!isMissingFreezerTableError(error)) {
        console.warn("[freezerService] Falha ao carregar itens do freezer:", error.message);
      }
      return null;
    }

    return ((data ?? []) as FreezerItemRow[]).map(mapRowToFreezerItem);
  } catch (err) {
    console.warn("[freezerService] Erro de rede ao carregar freezer:", err);
    return null;
  }
};

/**
 * Persiste ou atualiza um item congelado no Supabase.
 *
 * @param item - Item congelado completo
 * @returns Verdadeiro se persistido remotamente, falso se pendente em fallback local
 */
export const upsertFreezerItemInSupabase = async (item: FreezerItem): Promise<boolean> => {
  try {
    const { error } = await supabase.from("freezer_items").upsert({
      id: item.id,
      group_id: item.group_id,
      created_by: item.created_by,
      nome: item.nome,
      origem: item.origem,
      categoria_freezer: item.categoria_freezer,
      tags: item.tags,
      data_congelamento: item.data_congelamento,
      validade_congelado: item.validade_congelado,
      dias_validade_descongelado: item.dias_validade_descongelado,
      sugestao_automatica_validade: item.sugestao_automatica_validade,
      quantidade: item.quantidade,
      unidade: item.unidade,
      porcoes_por_recipiente: item.porcoes_por_recipiente,
      peso_estimado: item.peso_estimado,
      tipo_embalagem: item.tipo_embalagem,
      compartimento: item.compartimento,
      status: item.status,
      data_inicio_descongelamento: item.data_inicio_descongelamento,
      limite_consumo_descongelado: item.limite_consumo_descongelado,
      metodo_descongelamento: item.metodo_descongelamento,
      observacoes: item.observacoes,
      ...(item.incident_id !== undefined ? { incident_id: item.incident_id } : {}),
    });

    if (error) {
      if (!isMissingFreezerTableError(error)) {
        console.warn("[freezerService] Falha ao salvar item do freezer:", error.message);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[freezerService] Erro ao persistir item do freezer:", err);
    return false;
  }
};

/**
 * Remove um item do freezer no Supabase pelo ID.
 *
 * @param itemId - UUID do item congelado
 * @returns Verdadeiro se removido remotamente, falso se pendente de sincronização
 */
export const deleteFreezerItemInSupabase = async (itemId: string): Promise<boolean> => {
  try {
    const { error } = await supabase.from("freezer_items").delete().eq("id", itemId);
    if (error) {
      if (!isMissingFreezerTableError(error)) {
        console.warn("[freezerService] Falha ao excluir item do freezer:", error.message);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[freezerService] Erro ao excluir item do freezer:", err);
    return false;
  }
};

/**
 * Envia o nome do item do freezer para a lista de compras ativa do grupo.
 *
 * @param groupId - UUID do grupo ativo
 * @param itemName - Nome do produto a adicionar
 * @returns Verdadeiro se foi inserido, falso se já existia na lista
 */
export const sendFreezerItemToShoppingList = async (
  groupId: string,
  itemName: string,
): Promise<boolean> => {
  return autoAddToShoppingList(groupId, itemName);
};
