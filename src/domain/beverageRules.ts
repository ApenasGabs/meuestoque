export type BeverageClassification = "alcoolica" | "nao_alcoolica";

export type AlcoholicBeverageType =
  | "cerveja"
  | "vinho"
  | "espumante"
  | "licor"
  | "cachaca"
  | "vodka"
  | "saque"
  | "conhaque"
  | "tequila"
  | "whisky"
  | "gin"
  | "rum"
  | "aperitivo_vermute"
  | "drink_pronto"
  | "outro_alcoolico";

export type NonAlcoholicBeverageType =
  | "agua"
  | "refrigerante"
  | "suco"
  | "energetico"
  | "cha_cafe"
  | "isotonico"
  | "agua_tonica"
  | "xarope_mixer"
  | "outro_nao_alcoolico";

export type BeverageType = AlcoholicBeverageType | NonAlcoholicBeverageType;

export type BeveragePackaging =
  | "garrafa_vidro"
  | "lata"
  | "long_neck"
  | "garrafa_pet"
  | "caixa"
  | "barril"
  | "outro";

export type BeverageStorageLocation =
  | "adega"
  | "geladeira"
  | "porta_geladeira"
  | "bar_armario"
  | "cervejeira_freezer"
  | "despensa"
  | "outro";

export type BeverageThermalState = "ambiente" | "gelando" | "gelada";

export type BeverageStatus = "fechada" | "aberta" | "consumida" | "descartada";

export type BeverageFilterChip =
  | "todas"
  | "alcoolicas"
  | "nao_alcoolicas"
  | "geladas"
  | "abertas"
  | "vencendo"
  | "por_local"
  | "historico";

export interface BeverageItemInput {
  id?: string;
  nome: string;
  marca: string | null;
  classificacao: BeverageClassification;
  tipo_bebida: BeverageType;
  teor_alcoolico: number | null;
  quantidade: number;
  volume_ml: number;
  volume_restante_ml?: number;
  dose_padrao_ml: number;
  tipo_embalagem: BeveragePackaging;
  local_armazenamento: BeverageStorageLocation;
  estado_termico: BeverageThermalState;
  status?: BeverageStatus;
  data_validade: string | null;
  validade_nao_aplica: boolean;
  dias_validade_aberta: number | null;
  tags: string[];
  observacoes: string | null;
}

export interface BeverageItem {
  id: string;
  group_id: string;
  created_by: string | null;
  nome: string;
  marca: string | null;
  classificacao: BeverageClassification;
  tipo_bebida: BeverageType;
  teor_alcoolico: number | null;
  quantidade: number;
  volume_ml: number;
  volume_restante_ml: number;
  dose_padrao_ml: number;
  tipo_embalagem: BeveragePackaging;
  local_armazenamento: BeverageStorageLocation;
  estado_termico: BeverageThermalState;
  status: BeverageStatus;
  data_validade: string | null;
  validade_nao_aplica: boolean;
  data_abertura: string | null;
  dias_validade_aberta: number | null;
  limite_consumo_aberta: string | null;
  tags: string[];
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BeverageTypePreset {
  label: string;
  classificacao: BeverageClassification;
  defaultVolumeMl: number;
  defaultDoseMl: number;
  defaultOpenDays: number | null;
  defaultPackaging: BeveragePackaging;
  defaultStorage: BeverageStorageLocation;
  defaultValidityNotApplicable: boolean;
  shoppingCategory: string;
}

export interface BeverageAlert {
  level: "ok" | "warning" | "error";
  reason: "expired" | "expiring" | "open_expired" | "open_urgent" | "none";
  label: string | null;
  daysRemaining: number | null;
}

export interface BeverageSummary {
  totalItems: number;
  totalUnits: number;
  totalVolumeMl: number;
  alcoholicCount: number;
  nonAlcoholicCount: number;
  chilledCount: number;
  openCount: number;
  alertCount: number;
}

export interface BeverageConsumptionPlan {
  volumeConsumedMl: number;
  dosesConsumed: number;
  nextQuantity: number;
  nextVolumeRemainingMl: number;
  nextStatus: BeverageStatus;
  openedAutomatically: boolean;
  unitsFinished: number;
  nextDataAbertura: string | null;
  nextLimiteConsumoAberta: string | null;
}

export const DEFAULT_BEVERAGE_DOSE_ML = 50;
export const BEVERAGE_EXPIRING_SOON_DAYS = 15;
export const BEVERAGE_OPEN_URGENT_HOURS = 24;

export const ALCOHOLIC_BEVERAGE_TYPES: readonly AlcoholicBeverageType[] = [
  "cerveja",
  "vinho",
  "espumante",
  "licor",
  "cachaca",
  "vodka",
  "saque",
  "conhaque",
  "tequila",
  "whisky",
  "gin",
  "rum",
  "aperitivo_vermute",
  "drink_pronto",
  "outro_alcoolico",
];

export const NON_ALCOHOLIC_BEVERAGE_TYPES: readonly NonAlcoholicBeverageType[] = [
  "agua",
  "refrigerante",
  "suco",
  "energetico",
  "cha_cafe",
  "isotonico",
  "agua_tonica",
  "xarope_mixer",
  "outro_nao_alcoolico",
];

export const ALL_BEVERAGE_TYPES: readonly BeverageType[] = [
  ...ALCOHOLIC_BEVERAGE_TYPES,
  ...NON_ALCOHOLIC_BEVERAGE_TYPES,
];

export const BEVERAGE_CLASSIFICATION_LABELS: Record<BeverageClassification, string> = {
  alcoolica: "Alcoólica",
  nao_alcoolica: "Não alcoólica",
};

export const BEVERAGE_PACKAGING_LABELS: Record<BeveragePackaging, string> = {
  garrafa_vidro: "Garrafa de vidro",
  lata: "Lata",
  long_neck: "Long neck",
  garrafa_pet: "Garrafa PET",
  caixa: "Caixa / Tetra Pak",
  barril: "Barril",
  outro: "Outro",
};

export const BEVERAGE_STORAGE_LABELS: Record<BeverageStorageLocation, string> = {
  adega: "Adega",
  geladeira: "Geladeira",
  porta_geladeira: "Porta da geladeira",
  bar_armario: "Bar / Armário",
  cervejeira_freezer: "Cervejeira / Freezer",
  despensa: "Despensa",
  outro: "Outro",
};

export const BEVERAGE_THERMAL_LABELS: Record<BeverageThermalState, string> = {
  ambiente: "Ambiente",
  gelando: "Gelando",
  gelada: "Gelada",
};

export const BEVERAGE_STATUS_LABELS: Record<BeverageStatus, string> = {
  fechada: "Fechada",
  aberta: "Aberta",
  consumida: "Consumida",
  descartada: "Descartada",
};

export const BEVERAGE_TYPE_PRESETS: Record<BeverageType, BeverageTypePreset> = {
  cerveja: {
    label: "Cerveja",
    classificacao: "alcoolica",
    defaultVolumeMl: 350,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 1,
    defaultPackaging: "lata",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  vinho: {
    label: "Vinho",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 4,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "adega",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  espumante: {
    label: "Espumante",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 2,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "adega",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  licor: {
    label: "Licor",
    classificacao: "alcoolica",
    defaultVolumeMl: 700,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 180,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  cachaca: {
    label: "Cachaça",
    classificacao: "alcoolica",
    defaultVolumeMl: 700,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: true,
    shoppingCategory: "Bebidas",
  },
  vodka: {
    label: "Vodka",
    classificacao: "alcoolica",
    defaultVolumeMl: 1000,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: true,
    shoppingCategory: "Bebidas",
  },
  saque: {
    label: "Saquê",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 14,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  conhaque: {
    label: "Conhaque",
    classificacao: "alcoolica",
    defaultVolumeMl: 700,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: true,
    shoppingCategory: "Bebidas",
  },
  tequila: {
    label: "Tequila",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: true,
    shoppingCategory: "Bebidas",
  },
  whisky: {
    label: "Whisky",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: true,
    shoppingCategory: "Bebidas",
  },
  gin: {
    label: "Gin",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: true,
    shoppingCategory: "Bebidas",
  },
  rum: {
    label: "Rum",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: true,
    shoppingCategory: "Bebidas",
  },
  aperitivo_vermute: {
    label: "Aperitivo / Vermute",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 30,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  drink_pronto: {
    label: "Drink Pronto",
    classificacao: "alcoolica",
    defaultVolumeMl: 269,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 1,
    defaultPackaging: "lata",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  outro_alcoolico: {
    label: "Outro Alcoólico",
    classificacao: "alcoolica",
    defaultVolumeMl: 750,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: null,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "adega",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  agua: {
    label: "Água",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 500,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 3,
    defaultPackaging: "garrafa_pet",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  refrigerante: {
    label: "Refrigerante",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 2000,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 3,
    defaultPackaging: "garrafa_pet",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  suco: {
    label: "Suco",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 1000,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 3,
    defaultPackaging: "caixa",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  energetico: {
    label: "Energético",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 250,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 1,
    defaultPackaging: "lata",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  cha_cafe: {
    label: "Chá / Café Pronto",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 500,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 3,
    defaultPackaging: "garrafa_pet",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  isotonico: {
    label: "Isotônico",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 500,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 2,
    defaultPackaging: "garrafa_pet",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  agua_tonica: {
    label: "Água Tônica",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 350,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 2,
    defaultPackaging: "lata",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  xarope_mixer: {
    label: "Xarope / Mixer",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 700,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 60,
    defaultPackaging: "garrafa_vidro",
    defaultStorage: "bar_armario",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
  outro_nao_alcoolico: {
    label: "Outro Não Alcoólico",
    classificacao: "nao_alcoolica",
    defaultVolumeMl: 500,
    defaultDoseMl: DEFAULT_BEVERAGE_DOSE_ML,
    defaultOpenDays: 3,
    defaultPackaging: "garrafa_pet",
    defaultStorage: "geladeira",
    defaultValidityNotApplicable: false,
    shoppingCategory: "Bebidas",
  },
};

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Parses a local YYYY-MM-DD date string into a midnight Date instance.
 */
export const parseBeverageIsoDate = (isoDate: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
};

/**
 * Returns whether a beverage is still active in stock (closed or open with remaining quantity).
 */
export const isBeverageActive = (item: Pick<BeverageItem, "status" | "quantidade">): boolean =>
  (item.status === "fechada" || item.status === "aberta") && item.quantidade > 0;

/**
 * Computes the total available volume in milliliters across all sealed units plus the current unit.
 */
export const getTotalAvailableVolumeMl = (
  item: Pick<BeverageItem, "quantidade" | "volume_ml" | "volume_restante_ml" | "status">,
): number => {
  if (!isBeverageActive(item)) return 0;
  const sealedUnits = Math.max(0, item.quantidade - 1);
  const currentRemaining = Math.max(0, Math.min(item.volume_restante_ml, item.volume_ml));
  return sealedUnits * item.volume_ml + currentRemaining;
};

/**
 * Computes how many standard doses remain in the current bottle/container.
 */
export const getRemainingDosesInCurrentUnit = (
  item: Pick<BeverageItem, "volume_restante_ml" | "dose_padrao_ml" | "status" | "quantidade">,
): number => {
  if (!isBeverageActive(item)) return 0;
  const dose = item.dose_padrao_ml > 0 ? item.dose_padrao_ml : DEFAULT_BEVERAGE_DOSE_ML;
  return Math.ceil(Math.max(0, item.volume_restante_ml) / dose);
};

/**
 * Computes how many standard doses remain across all available units of the beverage.
 */
export const getTotalRemainingDoses = (
  item: Pick<
    BeverageItem,
    "quantidade" | "volume_ml" | "volume_restante_ml" | "dose_padrao_ml" | "status"
  >,
): number => {
  const totalMl = getTotalAvailableVolumeMl(item);
  if (totalMl <= 0) return 0;
  const dose = item.dose_padrao_ml > 0 ? item.dose_padrao_ml : DEFAULT_BEVERAGE_DOSE_ML;
  return Math.ceil(totalMl / dose);
};

/**
 * Computes the ISO deadline timestamp after opening a beverage.
 */
export const computeOpenDeadlineIso = (
  openedAtIso: string,
  daysValidAfterOpen: number | null,
): string | null => {
  if (daysValidAfterOpen === null || daysValidAfterOpen < 0) return null;
  const openedAt = new Date(openedAtIso);
  if (Number.isNaN(openedAt.getTime())) return null;
  const deadline = new Date(openedAt.getTime() + daysValidAfterOpen * MS_PER_DAY);
  return deadline.toISOString();
};

export interface BeverageAlertOptions {
  expiringSoonDays?: number;
  openUrgentHours?: number | null;
}

/**
 * Evaluates expiration and post-opening alerts for a beverage item.
 */
export const getBeverageAlert = (
  item: Pick<
    BeverageItem,
    | "status"
    | "quantidade"
    | "data_validade"
    | "validade_nao_aplica"
    | "limite_consumo_aberta"
  >,
  now: Date = new Date(),
  options?: BeverageAlertOptions,
): BeverageAlert => {
  if (!isBeverageActive(item)) {
    return { level: "ok", reason: "none", label: null, daysRemaining: null };
  }

  const urgentHours =
    typeof options?.openUrgentHours === "number" &&
    Number.isFinite(options.openUrgentHours) &&
    options.openUrgentHours > 0
      ? options.openUrgentHours
      : BEVERAGE_OPEN_URGENT_HOURS;
  const expiringSoonDays =
    typeof options?.expiringSoonDays === "number" && Number.isFinite(options.expiringSoonDays)
      ? Math.max(0, options.expiringSoonDays)
      : BEVERAGE_EXPIRING_SOON_DAYS;

  let openAlert: BeverageAlert | null = null;
  if (item.status === "aberta" && item.limite_consumo_aberta) {
    const deadline = new Date(item.limite_consumo_aberta);
    if (!Number.isNaN(deadline.getTime())) {
      const diffMs = deadline.getTime() - now.getTime();
      const diffHours = Math.ceil(diffMs / MS_PER_HOUR);
      const diffDays = Math.ceil(diffMs / MS_PER_DAY);
      if (diffMs <= 0) {
        openAlert = {
          level: "error",
          reason: "open_expired",
          label: "Prazo pós-abertura expirado",
          daysRemaining: diffDays,
        };
      } else if (diffHours <= urgentHours) {
        openAlert = {
          level: "warning",
          reason: "open_urgent",
          label: `Consumir em até ${diffHours}h`,
          daysRemaining: diffDays,
        };
      }
    }
  }

  let expiryAlert: BeverageAlert | null = null;
  if (!item.validade_nao_aplica && item.data_validade) {
    const parsedDate = parseBeverageIsoDate(item.data_validade);
    if (parsedDate) {
      const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const diffDays = Math.round((parsedDate.getTime() - todayMidnight.getTime()) / MS_PER_DAY);
      if (diffDays < 0) {
        expiryAlert = {
          level: "error",
          reason: "expired",
          label: `Vencida há ${Math.abs(diffDays)} dia(s)`,
          daysRemaining: diffDays,
        };
      } else if (diffDays <= expiringSoonDays) {
        expiryAlert = {
          level: "warning",
          reason: "expiring",
          label: diffDays === 0 ? "Vence hoje" : `Vence em ${diffDays} dia(s)`,
          daysRemaining: diffDays,
        };
      }
    }
  }

  if (openAlert?.level === "error") return openAlert;
  if (expiryAlert?.level === "error") return expiryAlert;
  if (openAlert?.level === "warning") return openAlert;
  if (expiryAlert?.level === "warning") return expiryAlert;

  return { level: "ok", reason: "none", label: null, daysRemaining: null };
};

/**
 * Computes the next beverage state after consuming a given volume in ml.
 * Automatically opens sealed bottles, rolls over to the next unit when a container hits 0 ml,
 * and marks the beverage as `consumida` when all units are depleted.
 */
export const computeBeverageConsumption = (
  item: Pick<
    BeverageItem,
    | "quantidade"
    | "volume_ml"
    | "volume_restante_ml"
    | "dose_padrao_ml"
    | "status"
    | "data_abertura"
    | "dias_validade_aberta"
    | "limite_consumo_aberta"
  >,
  requestedVolumeMl: number,
  now: Date = new Date(),
): BeverageConsumptionPlan => {
  const safeDose = item.dose_padrao_ml > 0 ? item.dose_padrao_ml : DEFAULT_BEVERAGE_DOSE_ML;
  if (
    !Number.isFinite(requestedVolumeMl) ||
    requestedVolumeMl <= 0 ||
    item.volume_ml <= 0 ||
    !isBeverageActive(item)
  ) {
    return {
      volumeConsumedMl: 0,
      dosesConsumed: 0,
      nextQuantity: item.quantidade,
      nextVolumeRemainingMl: item.volume_restante_ml,
      nextStatus: item.status,
      openedAutomatically: false,
      unitsFinished: 0,
      nextDataAbertura: item.data_abertura,
      nextLimiteConsumoAberta: item.limite_consumo_aberta,
    };
  }

  const availableTotal = getTotalAvailableVolumeMl(item);
  const actualConsumed = Math.max(0, Math.min(Math.round(requestedVolumeMl), availableTotal));

  if (actualConsumed <= 0) {
    return {
      volumeConsumedMl: 0,
      dosesConsumed: 0,
      nextQuantity: item.quantidade,
      nextVolumeRemainingMl: item.volume_restante_ml,
      nextStatus: item.status,
      openedAutomatically: false,
      unitsFinished: 0,
      nextDataAbertura: item.data_abertura,
      nextLimiteConsumoAberta: item.limite_consumo_aberta,
    };
  }

  const remainingTotal = availableTotal - actualConsumed;
  const dosesConsumed = Number((actualConsumed / safeDose).toFixed(2));
  const nowIso = now.toISOString();

  if (remainingTotal <= 0) {
    return {
      volumeConsumedMl: actualConsumed,
      dosesConsumed,
      nextQuantity: 0,
      nextVolumeRemainingMl: 0,
      nextStatus: "consumida",
      openedAutomatically: item.status === "fechada",
      unitsFinished: item.quantidade,
      nextDataAbertura: item.data_abertura ?? nowIso,
      nextLimiteConsumoAberta: item.limite_consumo_aberta,
    };
  }

  const fullUnitsRemaining = Math.floor(remainingTotal / item.volume_ml);
  const partialRemaining = remainingTotal % item.volume_ml;

  if (partialRemaining === 0) {
    const unitsFinished = Math.max(0, item.quantidade - fullUnitsRemaining);
    return {
      volumeConsumedMl: actualConsumed,
      dosesConsumed,
      nextQuantity: fullUnitsRemaining,
      nextVolumeRemainingMl: item.volume_ml,
      nextStatus: "fechada",
      openedAutomatically: false,
      unitsFinished,
      nextDataAbertura: null,
      nextLimiteConsumoAberta: null,
    };
  }

  const nextQuantity = fullUnitsRemaining + 1;
  const unitsFinished = Math.max(0, item.quantidade - nextQuantity);
  const openedNewBottle = item.status === "fechada" || unitsFinished > 0;
  const nextDataAbertura = openedNewBottle ? nowIso : (item.data_abertura ?? nowIso);
  const nextLimiteConsumoAberta = openedNewBottle
    ? computeOpenDeadlineIso(nextDataAbertura, item.dias_validade_aberta)
    : item.limite_consumo_aberta;

  return {
    volumeConsumedMl: actualConsumed,
    dosesConsumed,
    nextQuantity,
    nextVolumeRemainingMl: partialRemaining,
    nextStatus: "aberta",
    openedAutomatically: item.status === "fechada",
    unitsFinished,
    nextDataAbertura,
    nextLimiteConsumoAberta,
  };
};

/**
 * Computes summary metrics for a list of beverages.
 */
export const computeBeverageSummary = (
  items: readonly BeverageItem[],
  now: Date = new Date(),
  options?: BeverageAlertOptions,
): BeverageSummary => {
  const active = items.filter((item) => isBeverageActive(item));
  let totalUnits = 0;
  let totalVolumeMl = 0;
  let alcoholicCount = 0;
  let nonAlcoholicCount = 0;
  let chilledCount = 0;
  let openCount = 0;
  let alertCount = 0;

  for (const item of active) {
    totalUnits += item.quantidade;
    totalVolumeMl += getTotalAvailableVolumeMl(item);
    if (item.classificacao === "alcoolica") {
      alcoholicCount += 1;
    } else {
      nonAlcoholicCount += 1;
    }
    if (item.estado_termico === "gelada") {
      chilledCount += 1;
    }
    if (item.status === "aberta") {
      openCount += 1;
    }
    if (getBeverageAlert(item, now, options).level !== "ok") {
      alertCount += 1;
    }
  }

  return {
    totalItems: active.length,
    totalUnits,
    totalVolumeMl,
    alcoholicCount,
    nonAlcoholicCount,
    chilledCount,
    openCount,
    alertCount,
  };
};

/**
 * Formats a milliliter volume into a compact human-readable Portuguese label.
 */
export const formatVolumeMl = (volumeMl: number): string => {
  if (volumeMl >= 1000) {
    const liters = volumeMl / 1000;
    const formatted = Number.isInteger(liters)
      ? String(liters)
      : liters.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    return `${formatted} L`;
  }
  return `${Math.round(volumeMl)} ml`;
};

const normalizeBeverageSearchText = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Returns the next thermal state in the quick-toggle cycle (ambiente -> gelando -> gelada -> ambiente).
 */
export const getNextThermalState = (current: BeverageThermalState): BeverageThermalState => {
  switch (current) {
    case "ambiente":
      return "gelando";
    case "gelando":
      return "gelada";
    case "gelada":
    default:
      return "ambiente";
  }
};

/**
 * Returns a localized pluralized unit label for a beverage packaging type.
 */
export const formatBeveragePackagingPlural = (
  packaging: BeveragePackaging,
  quantity: number,
): string => {
  const plural = quantity !== 1;
  switch (packaging) {
    case "garrafa_vidro":
    case "garrafa_pet":
      return plural ? "garrafas" : "garrafa";
    case "lata":
      return plural ? "latas" : "lata";
    case "long_neck":
      return plural ? "long necks" : "long neck";
    case "caixa":
      return plural ? "caixas" : "caixa";
    case "barril":
      return plural ? "barris" : "barril";
    case "outro":
    default:
      return plural ? "unidades" : "unidade";
  }
};

/**
 * Parses a comma-separated tags string into deduplicated clean tags.
 */
export const parseBeverageTagsInput = (raw: string): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of raw.split(",")) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }

  return result;
};

/**
 * Filters and sorts beverage items by search text, operational chip, and optional storage location.
 */
export const filterBeverageItems = (
  items: readonly BeverageItem[],
  options: {
    search: string;
    chip: BeverageFilterChip;
    location?: BeverageStorageLocation | null;
    alertOptions?: BeverageAlertOptions;
  },
  now: Date = new Date(),
): BeverageItem[] => {
  const query = normalizeBeverageSearchText(options.search);

  return items
    .filter((item) => {
      const isHistorical = item.status === "consumida" || item.status === "descartada";

      if (options.chip === "historico") {
        if (!isHistorical) return false;
      } else if (!isBeverageActive(item)) {
        return false;
      }

      if (query.length > 0) {
        const typeLabel = BEVERAGE_TYPE_PRESETS[item.tipo_bebida]?.label ?? item.tipo_bebida;
        const storageLabel =
          BEVERAGE_STORAGE_LABELS[item.local_armazenamento] ?? item.local_armazenamento;
        const haystack = [
          item.nome,
          item.marca ?? "",
          item.tipo_bebida,
          typeLabel,
          storageLabel,
          item.observacoes ?? "",
          ...item.tags,
        ]
          .map(normalizeBeverageSearchText)
          .join(" ");

        if (!haystack.includes(query)) {
          return false;
        }
      }

      if (options.chip === "alcoolicas") {
        return item.classificacao === "alcoolica";
      }

      if (options.chip === "nao_alcoolicas") {
        return item.classificacao === "nao_alcoolica";
      }

      if (options.chip === "geladas") {
        return item.estado_termico === "gelada";
      }

      if (options.chip === "abertas") {
        return item.status === "aberta";
      }

      if (options.chip === "vencendo") {
        return getBeverageAlert(item, now, options.alertOptions).level !== "ok";
      }

      if (options.chip === "por_local" && options.location) {
        return item.local_armazenamento === options.location;
      }

      return true;
    })
    .sort((a, b) => {
      const priority = (item: BeverageItem): number => {
        const alert = getBeverageAlert(item, now, options.alertOptions);
        if (alert.level === "error") return 0;
        if (alert.level === "warning") return 1;
        if (item.status === "aberta") return 2;
        return 3;
      };

      const diff = priority(a) - priority(b);
      if (diff !== 0) return diff;

      const dateA = a.validade_nao_aplica || !a.data_validade ? "9999-12-31" : a.data_validade;
      const dateB = b.validade_nao_aplica || !b.data_validade ? "9999-12-31" : b.data_validade;
      const dateDiff = dateA.localeCompare(dateB);
      if (dateDiff !== 0) return dateDiff;

      return a.nome.localeCompare(b.nome, "pt-BR");
    });
};
