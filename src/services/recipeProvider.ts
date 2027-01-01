import { extractProductParts } from "../domain/productNormalization";
import { computeExpiryWindowCutoff, type ExpiryAlertWindow } from "../utils/stockStatus";

export type IngredientSource = "stock" | "freezer";

export type RecipeMatchMode = "all" | "ready" | "missing_one";

export interface StockIngredientSourceItem {
  id?: string;
  nome: string;
  produto_base?: string | null;
  categoria?: string | null;
  quantidade: number;
  archived_at?: string | null;
  status?: string | null;
  data_validade_alerta?: string | null;
  data_validade?: string | null;
  validade_nao_aplica?: boolean | null;
  validade_congelado?: string | null;
  limite_consumo_descongelado?: string | null;
  source: IngredientSource;
}

export interface StockIngredientInput {
  term: string;
  rawName: string;
  source: IngredientSource;
  expiresAt: string | null;
  isExpiringSoon: boolean;
}

export interface RecipeSearchFilters {
  mode?: RecipeMatchMode;
  prioritizeExpiring?: boolean;
  meal?: string;
  diet?: string;
  maxTimeMinutes?: number;
  videoOnly?: boolean;
  query?: string;
  start?: number;
  limit?: number;
}

export interface RecipeSummary {
  id: string;
  provider: string;
  title: string;
  domain: string;
  imageUrl: string | null;
  recipeUrl: string | null;
  usedIngredients: string[];
  missingIngredients: string[];
  missingCount: number;
  usesExpiringIngredient: boolean;
  hasVideo: boolean;
  tags: string[];
  rating?: number | null;
  timeInMinutes?: number | null;
}

export interface RecipeIngredientLine {
  text: string;
  matchedIngredients: string[];
  isAvailable: boolean;
}

export interface RecipeDetails {
  id: string;
  provider: string;
  title: string;
  domain: string;
  recipeUrl: string;
  imageUrl: string | null;
  rating: number | null;
  timeInMinutes: number | null;
  ingredients: RecipeIngredientLine[];
  usedIngredients: string[];
  missingIngredients: string[];
  tags: string[];
  videoUrl: string | null;
}

export interface RecipeSearchResult {
  provider: string;
  recipes: RecipeSummary[];
  totalAvailableNow: number;
  totalPossibilities: number;
  normalizedIngredients: string[];
  expiringIngredients: string[];
}

export interface IngredientSuggestion {
  name: string;
  parent?: string;
}

/**
 * Contrato desacoplado para provedores de recomendação de receitas a partir do estoque.
 * Permite substituir ou adicionar novos provedores (v1: SuperCook) sem acoplamento na UI ou MCP.
 */
export interface RecipeProvider {
  readonly providerName: string;
  normalizeIngredients(rawTerms: readonly string[]): Promise<string[]>;
  searchRecipes(
    ingredients: readonly StockIngredientInput[],
    filters?: RecipeSearchFilters,
  ): Promise<RecipeSearchResult>;
  getRecipeDetails(recipeId: string): Promise<RecipeDetails>;
  autocompleteIngredient?(term: string): Promise<IngredientSuggestion[]>;
}

const INACTIVE_FREEZER_STATUSES = new Set(["consumido", "descartado"]);

const NON_CULINARY_CATEGORIES = new Set([
  "limpeza",
  "higiene",
  "pet",
  "descartaveis",
  "descartáveis",
  "casa",
  "bazar",
  "utilidades",
]);

const NON_EDIBLE_TERMS = [
  "papel toalha",
  "papel aluminio",
  "papel alumínio",
  "filme pvc",
  "alcool",
  "álcool",
  "detergente",
  "sabao",
  "sabão",
  "amaciante",
  "desinfetante",
  "esponja",
  "saco de lixo",
  "shampoo",
  "condicionador",
  "creme dental",
  "escova",
  "papel higienico",
  "papel higiênico",
  "absorvente",
  "fralda",
];

const isNonEdibleItem = (term: string): boolean => {
  const normalized = term
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return NON_EDIBLE_TERMS.some((neTerm) => {
    const ne = neTerm
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return normalized.includes(ne);
  });
};

const PACKAGE_SIZE_REGEX = /\b\d+(?:[.,]\d+)?\s*(?:kg|quilos?|g|gramas?|l|litros?|ml|un|unidades?|pct|pacotes?|cx|caixas?|dz|duzias?)\b/gi;

/**
 * Sanitiza um nome de produto para termo culinário base quando `produto_base` não está preenchido.
 * Aplica remoção de ruídos/qualificadores NFC-e (`*K*`, `TIPO 1`, `TRAD`, `SCH`, `UN`, `PCT`),
 * marcas conhecidas (`lebre`, `namorado`, `rosalito`, etc.) e medidas de embalagem, garantindo paridade UI + MCP.
 *
 * @param name - Nome bruto do produto
 * @returns Termo limpo sem marcas, prefixos NFC-e ou medidas de embalagem
 */
export const sanitizeIngredientTerm = (name: string): string => {
  const { baseProduct } = extractProductParts(name);
  return baseProduct
    .replace(PACKAGE_SIZE_REGEX, " ")
    .replace(/[()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

const normalizeTermKey = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const resolveExpiryDateForItem = (item: StockIngredientSourceItem): string | null => {
  if (item.source === "freezer") {
    return item.limite_consumo_descongelado ?? item.validade_congelado ?? null;
  }
  if (item.validade_nao_aplica) {
    return null;
  }
  return item.data_validade_alerta ?? item.data_validade ?? null;
};

const isExpiringWithinCutoff = (
  expiryValue: string | null,
  cutoffIsoDate: string,
  cutoffIsoTimestamp: string,
): boolean => {
  if (!expiryValue) {
    return false;
  }
  const trimmed = expiryValue.trim();
  if (!trimmed) {
    return false;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed <= cutoffIsoDate;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return parsed.toISOString() <= cutoffIsoTimestamp;
};

export interface BuildStockIngredientsOptions {
  alertWindow?: Partial<ExpiryAlertWindow>;
  referenceDate?: Date;
}

/**
 * Converte itens de `stock_items` e `freezer_items` em entradas normalizadas para busca de receitas.
 * Filtra estritamente itens ativos com `quantidade > 0`, prioriza `produto_base` e sinaliza
 * ingredientes próximos do vencimento conforme a janela configurada do grupo/usuário.
 *
 * @param items - Itens combinados de estoque e freezer
 * @param options - Janela de alerta de validade e data de referência
 * @returns Lista deduplicada de ingredientes prontos para o `RecipeProvider`
 */
export const buildStockIngredientInputs = (
  items: readonly StockIngredientSourceItem[],
  options: BuildStockIngredientsOptions = {},
): StockIngredientInput[] => {
  const { cutoffIsoDate, cutoffIsoTimestamp } = computeExpiryWindowCutoff(
    options.alertWindow,
    options.referenceDate,
  );

  const byKey = new Map<string, StockIngredientInput>();

  for (const item of items) {
    if (!Number.isFinite(item.quantidade) || item.quantidade <= 0) {
      continue;
    }
    if (item.source === "stock" && item.archived_at) {
      continue;
    }
    if (
      item.source === "freezer" &&
      item.status &&
      INACTIVE_FREEZER_STATUSES.has(item.status.toLowerCase())
    ) {
      continue;
    }

    if (
      item.categoria &&
      NON_CULINARY_CATEGORIES.has(
        item.categoria.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(),
      )
    ) {
      continue;
    }

    const baseTerm = item.produto_base?.trim() || sanitizeIngredientTerm(item.nome);

    if (isNonEdibleItem(baseTerm) || isNonEdibleItem(item.nome)) {
      continue;
    }
    if (!baseTerm) {
      continue;
    }

    const key = normalizeTermKey(baseTerm);
    if (!key) {
      continue;
    }

    const expiresAt = resolveExpiryDateForItem(item);
    const isExpiringSoon = isExpiringWithinCutoff(expiresAt, cutoffIsoDate, cutoffIsoTimestamp);

    const existing = byKey.get(key);
    if (existing) {
      if (isExpiringSoon) {
        existing.isExpiringSoon = true;
      }
      if (expiresAt && (!existing.expiresAt || expiresAt < existing.expiresAt)) {
        existing.expiresAt = expiresAt;
      }
      continue;
    }

    byKey.set(key, {
      term: baseTerm,
      rawName: item.nome,
      source: item.source,
      expiresAt,
      isExpiringSoon,
    });
  }

  return Array.from(byKey.values());
};
