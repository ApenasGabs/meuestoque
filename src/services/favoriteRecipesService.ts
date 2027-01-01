import { supabase } from "../lib/supabase";

export interface FavoriteRecipeRecord {
  id: string;
  group_id: string;
  provider: string;
  external_recipe_id: string;
  title: string;
  domain: string | null;
  recipe_url: string;
  image_url: string | null;
  metadata: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
}

export interface SaveFavoriteRecipeInput {
  groupId: string;
  provider: string;
  externalRecipeId: string;
  title: string;
  domain?: string | null;
  recipeUrl: string;
  imageUrl?: string | null;
  metadata?: Record<string, unknown>;
  createdBy?: string | null;
}

const FAVORITE_RECIPE_SELECT =
  "id, group_id, provider, external_recipe_id, title, domain, recipe_url, image_url, metadata, created_by, created_at";

/**
 * Lista todas as receitas favoritas salvas no Supabase para o grupo ativo.
 *
 * @param groupId - UUID do grupo familiar
 * @returns Lista de receitas favoritas ordenadas da mais recente para a mais antiga
 */
export const listFavoriteRecipes = async (groupId: string): Promise<FavoriteRecipeRecord[]> => {
  if (!groupId) return [];

  const { data, error } = await supabase
    .from("favorite_recipes")
    .select(FAVORITE_RECIPE_SELECT)
    .eq("group_id", groupId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as FavoriteRecipeRecord[];
};

/**
 * Salva (ou atualiza de forma idempotente) uma receita favorita no grupo via Supabase.
 *
 * @param input - Dados da receita favorita e identificador do provedor
 * @returns Registro persistido em `public.favorite_recipes`
 */
export const saveFavoriteRecipe = async (
  input: SaveFavoriteRecipeInput,
): Promise<FavoriteRecipeRecord> => {
  const payload = {
    group_id: input.groupId,
    provider: input.provider.trim(),
    external_recipe_id: input.externalRecipeId.trim(),
    title: input.title.trim(),
    domain: input.domain?.trim() || null,
    recipe_url: input.recipeUrl.trim(),
    image_url: input.imageUrl?.trim() || null,
    metadata: input.metadata ?? {},
    ...(input.createdBy ? { created_by: input.createdBy } : {}),
  };

  const { data, error } = await supabase
    .from("favorite_recipes")
    .upsert(payload, { onConflict: "group_id,provider,external_recipe_id" })
    .select(FAVORITE_RECIPE_SELECT)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Não foi possível salvar a receita favorita.");
  }

  return data as FavoriteRecipeRecord;
};

/**
 * Remove uma receita favorita do grupo pelo par `(provider, external_recipe_id)`.
 *
 * @param groupId - UUID do grupo familiar
 * @param provider - Nome do provedor da receita
 * @param externalRecipeId - Identificador externo da receita
 */
export const removeFavoriteRecipe = async (
  groupId: string,
  provider: string,
  externalRecipeId: string,
): Promise<void> => {
  const { error } = await supabase
    .from("favorite_recipes")
    .delete()
    .eq("group_id", groupId)
    .eq("provider", provider.trim())
    .eq("external_recipe_id", externalRecipeId.trim());

  if (error) {
    throw new Error(error.message);
  }
};
