import type {
  DefrostMethod,
  FreezerCategory,
  FreezerPackaging,
} from "./freezerRules";
import type {
  BeverageClassification,
  BeveragePackaging,
  BeverageStorageLocation,
  BeverageThermalState,
  BeverageType,
} from "./beverageRules";

export type PurchaseDestination = "stock" | "freezer" | "beverage";

export interface FreezerDestinationMetadata {
  categoria_freezer?: FreezerCategory;
  compartimento?: string;
  tipo_embalagem?: FreezerPackaging;
  porcoes_por_recipiente?: number;
  peso_estimado?: number | null;
  dias_validade_descongelado?: number;
  metodo_descongelamento?: DefrostMethod;
  observacoes?: string | null;
}

export interface BeverageDestinationMetadata {
  marca?: string | null;
  classificacao?: BeverageClassification;
  tipo_bebida?: BeverageType;
  teor_alcoolico?: number | null;
  volume_ml?: number;
  dose_padrao_ml?: number;
  tipo_embalagem?: BeveragePackaging;
  local_armazenamento?: BeverageStorageLocation;
  estado_termico?: BeverageThermalState;
  dias_validade_aberta?: number | null;
  observacoes?: string | null;
}

export type PurchaseDestinationMetadata =
  | FreezerDestinationMetadata
  | BeverageDestinationMetadata
  | Record<string, unknown>
  | null;

export interface PurchaseDestinationOption {
  value: PurchaseDestination;
  label: string;
  shortLabel: string;
}

export const PURCHASE_DESTINATION_OPTIONS: readonly PurchaseDestinationOption[] = [
  { value: "stock", label: "Estoque / Despensa", shortLabel: "Estoque" },
  { value: "freezer", label: "Congelados (Freezer)", shortLabel: "Congelados" },
  { value: "beverage", label: "Adega (Bebidas)", shortLabel: "Adega" },
];

const normalizeCategoryToken = (raw: string | null | undefined): string => {
  return (raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
};

/**
 * Checks whether a value is a valid {@link PurchaseDestination}.
 *
 * @param value - Unknown value to check
 * @returns True when value is `"stock"`, `"freezer"`, or `"beverage"`
 */
export const isPurchaseDestination = (value: unknown): value is PurchaseDestination => {
  return value === "stock" || value === "freezer" || value === "beverage";
};

/**
 * Resolves the target storage destination for a shopping list item.
 * Explicit destinations always win; otherwise infers `"freezer"` for
 * `Congelados` and `"beverage"` for `Adega` / `Bebidas`.
 *
 * @param categoria - Category label assigned to the item
 * @param explicitDestination - Optional explicit destination override
 * @returns Canonical destination (`"stock" | "freezer" | "beverage"`)
 */
export const inferPurchaseDestination = (
  categoria?: string | null,
  explicitDestination?: PurchaseDestination | string | null,
): PurchaseDestination => {
  if (isPurchaseDestination(explicitDestination)) {
    return explicitDestination;
  }

  const normalized = normalizeCategoryToken(categoria);
  if (normalized === "congelados" || normalized === "congelado" || normalized === "freezer") {
    return "freezer";
  }

  if (normalized === "adega" || normalized === "bebidas" || normalized === "bebida") {
    return "beverage";
  }

  return "stock";
};

/**
 * Returns the localized display label for a purchase destination.
 *
 * @param destination - Target destination
 * @param short - When true, returns compact badge label
 * @returns Human-readable Portuguese label
 */
export const getPurchaseDestinationLabel = (
  destination: PurchaseDestination,
  short = false,
): string => {
  const match = PURCHASE_DESTINATION_OPTIONS.find((opt) => opt.value === destination);
  if (!match) return short ? "Estoque" : "Estoque / Despensa";
  return short ? match.shortLabel : match.label;
};
