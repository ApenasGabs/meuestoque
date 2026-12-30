export type FreezerOrigin = "caseiro" | "industrializado";

export type FreezerCategory =
  | "pratos_prontos"
  | "carnes_aves_peixes"
  | "legumes_vegetais"
  | "frutas_polpas"
  | "paes_massas"
  | "molhos_caldos"
  | "sobremesas_sorvetes"
  | "outros";

export type FreezerUnit = "pote" | "pct" | "un" | "kg" | "g" | "porção";

export type FreezerPackaging =
  | "pote_plastico"
  | "saco_ziploc"
  | "embalagem_vacuo"
  | "pote_vidro"
  | "marmita_aluminio"
  | "filme_plastico";

export type FreezerCompartment =
  | "gaveta_superior_rapido"
  | "gaveta_meio_1"
  | "gaveta_meio_2"
  | "gavetao_inferior"
  | "porta"
  | "prateleira_avulsa";

export type FreezerStatus =
  | "congelado"
  | "descongelando"
  | "pronto"
  | "consumido"
  | "descartado";

export type DefrostMethod =
  | "geladeira_lento"
  | "microondas"
  | "direto_panela"
  | "banho_maria";

export type FreezerFilterChip =
  | "todos"
  | "descongelando"
  | "vencendo"
  | "pratos_prontos"
  | "carnes"
  | "por_gaveta"
  | "historico";

export interface FreezerItem {
  id: string;
  group_id: string;
  created_by: string | null;
  nome: string;
  origem: FreezerOrigin;
  categoria_freezer: FreezerCategory;
  tags: string[];
  data_congelamento: string;
  validade_congelado: string;
  dias_validade_descongelado: number;
  sugestao_automatica_validade: boolean;
  quantidade: number;
  unidade: FreezerUnit;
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

export interface FreezerItemInput {
  id?: string;
  nome: string;
  origem: FreezerOrigin;
  categoria_freezer: FreezerCategory;
  tags: string[];
  data_congelamento: string;
  validade_congelado: string;
  dias_validade_descongelado: number;
  sugestao_automatica_validade: boolean;
  quantidade: number;
  unidade: FreezerUnit;
  porcoes_por_recipiente: number;
  peso_estimado: number | null;
  tipo_embalagem: FreezerPackaging;
  compartimento: string;
  status?: FreezerStatus;
  data_inicio_descongelamento?: string | null;
  limite_consumo_descongelado?: string | null;
  metodo_descongelamento: DefrostMethod;
  observacoes: string | null;
}

export interface FreezerCategoryPreset {
  label: string;
  frozenDays: number;
  defrostedDays: number;
  defaultMethod: DefrostMethod;
  shoppingCategory: string;
}

export interface FreezerExpiryAlert {
  level: "ok" | "warning" | "error";
  reason: "freezer_expired" | "freezer_expiring" | "defrost_expired" | "defrost_urgent" | "none";
  label: string | null;
  daysRemaining: number | null;
}

export interface FreezerSummary {
  totalItems: number;
  totalPortions: number;
  defrostingCount: number;
  readyCount: number;
  alertCount: number;
}

export const FREEZER_EXPIRING_SOON_DAYS = 15;
export const DEFROST_URGENT_DAYS = 1;

export const FREEZER_ORIGIN_LABELS: Record<FreezerOrigin, string> = {
  caseiro: "Caseiro",
  industrializado: "Industrializado",
};

export const FREEZER_CATEGORY_PRESETS: Record<FreezerCategory, FreezerCategoryPreset> = {
  pratos_prontos: {
    label: "Pratos Prontos",
    frozenDays: 90,
    defrostedDays: 3,
    defaultMethod: "microondas",
    shoppingCategory: "Pratos Prontos",
  },
  carnes_aves_peixes: {
    label: "Carnes, Aves e Peixes",
    frozenDays: 180,
    defrostedDays: 1,
    defaultMethod: "geladeira_lento",
    shoppingCategory: "Carnes",
  },
  legumes_vegetais: {
    label: "Legumes e Vegetais",
    frozenDays: 240,
    defrostedDays: 3,
    defaultMethod: "direto_panela",
    shoppingCategory: "Hortifruti",
  },
  frutas_polpas: {
    label: "Frutas e Polpas",
    frozenDays: 240,
    defrostedDays: 3,
    defaultMethod: "geladeira_lento",
    shoppingCategory: "Hortifruti",
  },
  paes_massas: {
    label: "Pães e Massas",
    frozenDays: 90,
    defrostedDays: 4,
    defaultMethod: "microondas",
    shoppingCategory: "Padaria",
  },
  molhos_caldos: {
    label: "Molhos e Caldos",
    frozenDays: 90,
    defrostedDays: 3,
    defaultMethod: "direto_panela",
    shoppingCategory: "Mercearia",
  },
  sobremesas_sorvetes: {
    label: "Sobremesas e Sorvetes",
    frozenDays: 60,
    defrostedDays: 1,
    defaultMethod: "geladeira_lento",
    shoppingCategory: "Congelados",
  },
  outros: {
    label: "Outros",
    frozenDays: 90,
    defrostedDays: 2,
    defaultMethod: "geladeira_lento",
    shoppingCategory: "Outros",
  },
};

export const FREEZER_UNIT_OPTIONS: Array<{ value: FreezerUnit; label: string }> = [
  { value: "pote", label: "Pote(s)" },
  { value: "pct", label: "Pacote(s)" },
  { value: "un", label: "Unidade(s)" },
  { value: "kg", label: "Quilo (kg)" },
  { value: "g", label: "Grama (g)" },
  { value: "porção", label: "Porção(ões)" },
];

export const FREEZER_PACKAGING_LABELS: Record<FreezerPackaging, string> = {
  pote_plastico: "Pote plástico",
  saco_ziploc: "Saco ziploc",
  embalagem_vacuo: "Embalagem a vácuo",
  pote_vidro: "Pote de vidro",
  marmita_aluminio: "Marmita de alumínio",
  filme_plastico: "Filme plástico",
};

export const FREEZER_COMPARTMENT_LABELS: Record<FreezerCompartment, string> = {
  gaveta_superior_rapido: "Gaveta Superior (Rápido)",
  gaveta_meio_1: "Gaveta Meio 1",
  gaveta_meio_2: "Gaveta Meio 2",
  gavetao_inferior: "Gavetão Inferior",
  porta: "Porta",
  prateleira_avulsa: "Prateleira Avulsa",
};

export const FREEZER_STATUS_LABELS: Record<FreezerStatus, string> = {
  congelado: "Congelado",
  descongelando: "Descongelando",
  pronto: "Pronto",
  consumido: "Consumido",
  descartado: "Descartado",
};

export const DEFROST_METHOD_LABELS: Record<DefrostMethod, string> = {
  geladeira_lento: "Geladeira (lento)",
  microondas: "Micro-ondas",
  direto_panela: "Direto na panela",
  banho_maria: "Banho-maria",
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Converte uma data local YYYY-MM-DD para Date no início do dia local sem desvio UTC.
 *
 * @param isoDate - Data no formato YYYY-MM-DD (ou ISO completo)
 * @returns Objeto Date no início do dia local, ou null se inválido
 */
export const parseLocalIsoDate = (isoDate: string | null | undefined): Date | null => {
  if (!isoDate) return null;
  const datePart = isoDate.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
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
 * Formata uma instância Date para string YYYY-MM-DD no fuso local.
 *
 * @param date - Data a formatar
 * @returns String YYYY-MM-DD
 */
export const formatLocalIsoDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Formata uma data ISO (YYYY-MM-DD ou timestamp) para padrão brasileiro DD/MM/AAAA.
 *
 * @param isoDate - Data ISO
 * @returns Data formatada ou "--"
 */
export const formatFreezerDateBr = (isoDate: string | null | undefined): string => {
  const parsed = parseLocalIsoDate(isoDate);
  if (!parsed) return "--";
  const day = String(parsed.getDate()).padStart(2, "0");
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
};

/**
 * Calcula a data limite sugerida no freezer a partir da data de congelamento e categoria.
 *
 * @param frozenDateIso - Data de congelamento em YYYY-MM-DD
 * @param category - Categoria do freezer
 * @returns Data sugerida de validade em YYYY-MM-DD
 */
export const computeSuggestedFreezerExpiry = (
  frozenDateIso: string,
  category: FreezerCategory,
): string => {
  const baseDate = parseLocalIsoDate(frozenDateIso) ?? new Date();
  const preset = FREEZER_CATEGORY_PRESETS[category] ?? FREEZER_CATEGORY_PRESETS.outros;
  const target = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  target.setDate(target.getDate() + preset.frozenDays);
  return formatLocalIsoDate(target);
};

/**
 * Calcula o timestamp limite de consumo após o início do descongelamento na geladeira.
 *
 * @param defrostStartIso - Timestamp ISO de início do descongelamento
 * @param daysAfterDefrost - Dias seguros na geladeira após descongelar
 * @returns Timestamp ISO limite para consumo
 */
export const computeDefrostDeadlineIso = (
  defrostStartIso: string,
  daysAfterDefrost: number,
): string => {
  const start = new Date(defrostStartIso);
  const safeStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const safeDays = Math.max(0, Math.round(daysAfterDefrost));
  const deadline = new Date(safeStart.getTime() + safeDays * MS_PER_DAY);
  return deadline.toISOString();
};

/**
 * Calcula há quantos dias o item foi congelado.
 *
 * @param frozenDateIso - Data de congelamento em YYYY-MM-DD
 * @param now - Data de referência opcional
 * @returns Quantidade não-negativa de dias desde o congelamento
 */
export const getDaysFrozen = (frozenDateIso: string, now: Date = new Date()): number => {
  const frozenDate = parseLocalIsoDate(frozenDateIso);
  if (!frozenDate) return 0;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((today.getTime() - frozenDate.getTime()) / MS_PER_DAY);
  return Math.max(0, diff);
};

/**
 * Retorna texto amigável com o tempo de permanência no freezer.
 *
 * @param frozenDateIso - Data de congelamento em YYYY-MM-DD
 * @param now - Data de referência opcional
 * @returns Descrição legível (ex: "Congelado hoje", "Congelado há 12 dias")
 */
export const formatDaysFrozenLabel = (frozenDateIso: string, now: Date = new Date()): string => {
  const days = getDaysFrozen(frozenDateIso, now);
  if (days === 0) return "Congelado hoje";
  if (days === 1) return "Congelado há 1 dia";
  return `Congelado há ${days} dias`;
};

/**
 * Retorna o rótulo legível de um compartimento do freezer.
 *
 * @param compartment - Identificador do compartimento
 * @returns Rótulo amigável
 */
export const getCompartmentLabel = (compartment: string): string => {
  if (compartment in FREEZER_COMPARTMENT_LABELS) {
    return FREEZER_COMPARTMENT_LABELS[compartment as FreezerCompartment];
  }
  return compartment.trim() || FREEZER_COMPARTMENT_LABELS.prateleira_avulsa;
};

/**
 * Normaliza unidade de freezer aceitando variação com ou sem acento.
 *
 * @param raw - Unidade vinda do banco ou formulário
 * @returns Unidade canônica do tipo FreezerUnit
 */
export const normalizeFreezerUnit = (raw: string | null | undefined): FreezerUnit => {
  if (!raw) return "pote";
  const normalized = raw.trim().toLowerCase();
  if (normalized === "porcao" || normalized === "porção") return "porção";
  if (normalized === "pct" || normalized === "un" || normalized === "kg" || normalized === "g") {
    return normalized;
  }
  return "pote";
};

/**
 * Calcula a quantidade total de porções disponíveis para um item.
 *
 * @param item - Item do freezer
 * @returns Porções totais (quantidade * porcoes_por_recipiente)
 */
export const getTotalAvailablePortions = (
  item: Pick<FreezerItem, "quantidade" | "porcoes_por_recipiente">,
): number => {
  const qty = Math.max(0, Number(item.quantidade) || 0);
  const portions = Math.max(1, Number(item.porcoes_por_recipiente) || 1);
  const raw = qty * portions;
  const nearestInt = Math.round(raw);
  if (Math.abs(raw - nearestInt) < 0.02) {
    return nearestInt;
  }
  return Math.round(raw * 100) / 100;
};

export interface FreezerExpiryAlertOptions {
  expiringSoonDays?: number;
  urgentHours?: number | null;
}

/**
 * Avalia alertas térmicos e de conservação (no freezer ou pós-descongelamento).
 *
 * @param item - Item congelado
 * @param now - Data/hora de referência opcional
 * @param options - Limiares opcionais de dias e horas para janela de alerta
 * @returns Estado do alerta para exibição visual e filtragem
 */
export const getFreezerExpiryAlert = (
  item: FreezerItem,
  now: Date = new Date(),
  options?: FreezerExpiryAlertOptions,
): FreezerExpiryAlert => {
  if (
    item.status === "consumido" ||
    item.status === "descartado" ||
    (Number(item.quantidade) || 0) <= 0
  ) {
    return { level: "ok", reason: "none", label: null, daysRemaining: null };
  }

  if (item.status === "descongelando" || item.status === "pronto") {
    if (!item.limite_consumo_descongelado) {
      return { level: "ok", reason: "none", label: null, daysRemaining: null };
    }

    const deadline = new Date(item.limite_consumo_descongelado);
    if (Number.isNaN(deadline.getTime())) {
      return { level: "ok", reason: "none", label: null, daysRemaining: null };
    }

    const diffMs = deadline.getTime() - now.getTime();
    const diffHours = Math.ceil(diffMs / (60 * 60 * 1000));
    const daysRemaining = Math.ceil(diffMs / MS_PER_DAY);
    const urgentWindowHours =
      typeof options?.urgentHours === "number" && Number.isFinite(options.urgentHours) && options.urgentHours > 0
        ? options.urgentHours
        : DEFROST_URGENT_DAYS * 24;

    if (diffMs <= 0) {
      return {
        level: "error",
        reason: "defrost_expired",
        label: "Prazo na geladeira vencido",
        daysRemaining: 0,
      };
    }

    if (diffHours <= urgentWindowHours) {
      const hoursLeft = Math.max(1, diffHours);
      return {
        level: "warning",
        reason: "defrost_urgent",
        label:
          hoursLeft <= 24
            ? `Consumir em até ${hoursLeft}h`
            : `Consumir em ${daysRemaining} ${daysRemaining === 1 ? "dia" : "dias"}`,
        daysRemaining,
      };
    }

    return {
      level: "ok",
      reason: "none",
      label: `Consumir em até ${daysRemaining} dias`,
      daysRemaining,
    };
  }

  const expiryDate = parseLocalIsoDate(item.validade_congelado);
  if (!expiryDate) {
    return { level: "ok", reason: "none", label: null, daysRemaining: null };
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysRemaining = Math.ceil((expiryDate.getTime() - today.getTime()) / MS_PER_DAY);
  const expiringSoonDays =
    typeof options?.expiringSoonDays === "number" && Number.isFinite(options.expiringSoonDays)
      ? Math.max(0, options.expiringSoonDays)
      : FREEZER_EXPIRING_SOON_DAYS;

  if (daysRemaining <= 0) {
    return {
      level: "error",
      reason: "freezer_expired",
      label: "Vencido no freezer",
      daysRemaining,
    };
  }

  if (daysRemaining <= expiringSoonDays) {
    return {
      level: "warning",
      reason: "freezer_expiring",
      label: daysRemaining === 1 ? "Vence amanhã no freezer" : `Vence em ${daysRemaining}d`,
      daysRemaining,
    };
  }

  return { level: "ok", reason: "none", label: null, daysRemaining };
};

/**
 * Calcula estatísticas consolidadas dos itens ativos no freezer.
 *
 * @param items - Lista completa de itens do freezer do grupo
 * @param now - Data de referência opcional
 * @param options - Limiares opcionais de dias e horas para alertas
 * @returns Totais para os cards de resumo da FreezerPage
 */
export const computeFreezerSummary = (
  items: FreezerItem[],
  now: Date = new Date(),
  options?: FreezerExpiryAlertOptions,
): FreezerSummary => {
  const activeItems = items.filter(
    (item) => item.status !== "consumido" && item.status !== "descartado",
  );

  let totalPortions = 0;
  let defrostingCount = 0;
  let readyCount = 0;
  let alertCount = 0;

  for (const item of activeItems) {
    totalPortions += getTotalAvailablePortions(item);
    if (item.status === "descongelando") defrostingCount += 1;
    if (item.status === "pronto") readyCount += 1;
    const alert = getFreezerExpiryAlert(item, now, options);
    if (alert.level === "warning" || alert.level === "error") {
      alertCount += 1;
    }
  }

  return {
    totalItems: activeItems.length,
    totalPortions: Math.round(totalPortions * 100) / 100,
    defrostingCount,
    readyCount,
    alertCount,
  };
};

/**
 * Filtra itens do freezer por busca textual, chip operacional e compartimento selecionado.
 *
 * @param items - Lista de itens do freezer
 * @param options - Critérios de filtro
 * @param now - Data de referência opcional
 * @returns Itens filtrados e ordenados por prioridade térmica
 */
export const filterFreezerItems = (
  items: FreezerItem[],
  options: {
    search: string;
    chip: FreezerFilterChip;
    compartment?: string | null;
    alertOptions?: FreezerExpiryAlertOptions;
  },
  now: Date = new Date(),
): FreezerItem[] => {
  const query = options.search.trim().toLowerCase();

  return items
    .filter((item) => {
      const isHistorical = item.status === "consumido" || item.status === "descartado";

      if (options.chip === "historico") {
        if (!isHistorical) return false;
      } else if (isHistorical) {
        return false;
      }

      if (query.length > 0) {
        const matchesName = item.nome.toLowerCase().includes(query);
        const matchesTags = item.tags.some((tag) => tag.toLowerCase().includes(query));
        const matchesNotes = (item.observacoes ?? "").toLowerCase().includes(query);
        if (!matchesName && !matchesTags && !matchesNotes) {
          return false;
        }
      }

      if (options.chip === "descongelando") {
        return item.status === "descongelando" || item.status === "pronto";
      }

      if (options.chip === "vencendo") {
        const alert = getFreezerExpiryAlert(item, now, options.alertOptions);
        return alert.level === "warning" || alert.level === "error";
      }

      if (options.chip === "pratos_prontos") {
        return item.categoria_freezer === "pratos_prontos";
      }

      if (options.chip === "carnes") {
        return item.categoria_freezer === "carnes_aves_peixes";
      }

      if (options.chip === "por_gaveta" && options.compartment) {
        return item.compartimento === options.compartment;
      }

      return true;
    })
    .sort((a, b) => {
      const priority = (item: FreezerItem): number => {
        const alert = getFreezerExpiryAlert(item, now, options.alertOptions);
        if (alert.level === "error") return 0;
        if (item.status === "descongelando" || item.status === "pronto") return 1;
        if (alert.level === "warning") return 2;
        return 3;
      };

      const diff = priority(a) - priority(b);
      if (diff !== 0) return diff;
      return a.validade_congelado.localeCompare(b.validade_congelado);
    });
};

/**
 * Converte texto de tags separadas por vírgula em lista normalizada sem duplicatas.
 *
 * @param raw - Texto com tags separadas por vírgula
 * @returns Array de tags limpas
 */
export const parseFreezerTagsInput = (raw: string): string[] => {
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
