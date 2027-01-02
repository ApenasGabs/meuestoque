import { formatDecimalPtBr } from "../utils/formatters";

export interface PackLotInput {
  quantidade_restante?: number | null;
  quantidade_inicial?: number | null;
  pack_size?: number | null;
  pack_unit?: string | null;
  pack_label?: string | null;
  marca?: string | null;
  unidade?: string | null;
  data_compra?: string | null;
  created_at?: string | null;
}

export interface BrandStockSummary {
  marca: string;
  quantidade: number;
  unidade: string;
}

export interface DominantPackEquivalence {
  totalQuantity: number;
  stockUnit: string;
  formattedUnit: string;
  dominantPackSize: number | null;
  dominantPackUnit: string | null;
  dominantPackLabel: string;
  packCount: number | null;
  isApproximate: boolean;
  hasMixedPacks: boolean;
  usedHistoricalFallback: boolean;
  displayText: string;
}

const EPSILON = 1e-6;

const UNIT_DISPLAY_MAP: Record<string, string> = {
  kg: "kg",
  g: "g",
  l: "L",
  ml: "mL",
  un: "un",
  cx: "cx",
  pct: "pct",
};

const LABEL_DISPLAY_MAP: Record<string, string> = {
  pacote: "pct",
  pacotes: "pct",
  pct: "pct",
  caixa: "cx",
  caixas: "cx",
  cx: "cx",
  fardo: "fd",
  fardos: "fd",
  fd: "fd",
};

/**
 * Normaliza unidade de medida para exibição compacta consistente (ex: "Kg" -> "kg", "Un" -> "un").
 */
export const formatCompactUnit = (unit: string | null | undefined): string => {
  const trimmed = (unit ?? "").trim();
  if (!trimmed) return "un";
  return UNIT_DISPLAY_MAP[trimmed.toLowerCase()] ?? trimmed;
};

/**
 * Normaliza rótulo de embalagem para exibição compacta (ex: "pacote" -> "pct").
 */
export const formatCompactPackLabel = (label: string | null | undefined): string => {
  const trimmed = (label ?? "").trim();
  if (!trimmed) return "pct";
  return LABEL_DISPLAY_MAP[trimmed.toLowerCase()] ?? trimmed.toLowerCase();
};

const convertPackSizeToStockUnit = (
  packSize: number,
  packUnit: string | null | undefined,
  stockUnit: string,
): number => {
  const from = (packUnit ?? stockUnit).trim().toLowerCase();
  const to = stockUnit.trim().toLowerCase();

  if (from === to) return packSize;
  if (from === "g" && to === "kg") return packSize / 1000;
  if (from === "kg" && to === "g") return packSize * 1000;
  if (from === "ml" && to === "l") return packSize / 1000;
  if (from === "l" && to === "ml") return packSize * 1000;
  return packSize;
};

interface ModeBucket {
  normalizedSize: number;
  displaySize: number;
  displayUnit: string;
  displayLabel: string;
  packageCount: number;
  totalVolume: number;
  latestTimestamp: string;
}

/**
 * Calcula a equivalência do estoque pelo tamanho de pacote predominante (moda de `pack_size`).
 *
 * Regras:
 * - Considera lotes ativos (`quantidade_restante > 0`) com `pack_size > 0`; quando o estoque
 *   estiver zerado ou sem `pack_size` ativo, faz fallback para o histórico de lotes recentes
 *   (ou `fallbackPack` legado de `stock_items`).
 * - Quando todos os pacotes têm o mesmo `pack_size` e a divisão é exata, não exibe `≈`
 *   (ex: `"15 kg · 3 pct de 5 kg"`).
 * - Quando há tamanhos mistos ou sobra fracionária, exibe `≈`
 *   (ex: `"16 kg · ≈ 3,2 pct de 5 kg"`).
 * - Quando não há `pack_size` definido (ex: ovos, esponja), exibe apenas quantidade e unidade
 *   (ex: `"12 un"`).
 */
export const computeDominantPackEquivalence = (
  totalQuantity: number,
  stockUnit: string,
  lots: ReadonlyArray<PackLotInput>,
  fallbackPack?: {
    packSize?: number | null;
    packUnit?: string | null;
    packLabel?: string | null;
  },
): DominantPackEquivalence => {
  const safeTotal = Number.isFinite(totalQuantity) ? Math.max(0, totalQuantity) : 0;
  const formattedStockUnit = formatCompactUnit(stockUnit);
  const formattedTotalQty = formatDecimalPtBr(safeTotal, 2);

  const activePackLots = lots.filter(
    (lot) =>
      Number(lot.quantidade_restante ?? 0) > 0 &&
      lot.pack_size !== null &&
      lot.pack_size !== undefined &&
      Number.isFinite(Number(lot.pack_size)) &&
      Number(lot.pack_size) > 0,
  );

  const historicalPackLots = lots.filter(
    (lot) =>
      lot.pack_size !== null &&
      lot.pack_size !== undefined &&
      Number.isFinite(Number(lot.pack_size)) &&
      Number(lot.pack_size) > 0,
  );

  const usedHistoricalFallback = activePackLots.length === 0 && historicalPackLots.length > 0;
  const candidateLots = activePackLots.length > 0 ? activePackLots : historicalPackLots;

  if (candidateLots.length === 0) {
    const fbSize =
      fallbackPack?.packSize !== null &&
      fallbackPack?.packSize !== undefined &&
      Number.isFinite(Number(fallbackPack.packSize)) &&
      Number(fallbackPack.packSize) > 0
        ? Number(fallbackPack.packSize)
        : null;

    if (fbSize === null) {
      return {
        totalQuantity: safeTotal,
        stockUnit,
        formattedUnit: formattedStockUnit,
        dominantPackSize: null,
        dominantPackUnit: null,
        dominantPackLabel: "pct",
        packCount: null,
        isApproximate: false,
        hasMixedPacks: false,
        usedHistoricalFallback: false,
        displayText: `${formattedTotalQty} ${formattedStockUnit}`,
      };
    }

    const fbUnit = formatCompactUnit(fallbackPack?.packUnit ?? stockUnit);
    const fbLabel = formatCompactPackLabel(fallbackPack?.packLabel);
    const normalizedFbSize = convertPackSizeToStockUnit(fbSize, fallbackPack?.packUnit, stockUnit);
    const rawCount = safeTotal / normalizedFbSize;
    const roundedCount = Math.round(rawCount * 100) / 100;
    const isExact = Math.abs(rawCount - Math.round(rawCount)) < EPSILON;
    const isApprox = safeTotal > 0 && !isExact;

    const displayText =
      safeTotal > 0
        ? `${formattedTotalQty} ${formattedStockUnit} · ${isApprox ? "≈ " : ""}${formatDecimalPtBr(roundedCount, 2)} ${fbLabel} de ${formatDecimalPtBr(fbSize, 2)} ${fbUnit}`
        : `${formattedTotalQty} ${formattedStockUnit}`;

    return {
      totalQuantity: safeTotal,
      stockUnit,
      formattedUnit: formattedStockUnit,
      dominantPackSize: fbSize,
      dominantPackUnit: fbUnit,
      dominantPackLabel: fbLabel,
      packCount: roundedCount,
      isApproximate: isApprox,
      hasMixedPacks: false,
      usedHistoricalFallback: true,
      displayText,
    };
  }

  const buckets = new Map<number, ModeBucket>();

  for (const lot of candidateLots) {
    const rawSize = Number(lot.pack_size);
    const lotPackUnit = lot.pack_unit ?? stockUnit;
    const normalizedSize = Math.round(convertPackSizeToStockUnit(rawSize, lotPackUnit, stockUnit) * 10000) / 10000;
    if (normalizedSize <= 0) continue;

    const lotQty =
      activePackLots.length > 0
        ? Math.max(0, Number(lot.quantidade_restante ?? 0))
        : Math.max(0, Number(lot.quantidade_inicial ?? lot.quantidade_restante ?? 0));

    const estimatedPacks = lotQty > 0 ? Math.max(1, Math.round((lotQty / normalizedSize) * 1000) / 1000) : 1;
    const lotTimestamp = lot.data_compra ?? lot.created_at ?? "";

    const existing = buckets.get(normalizedSize);
    if (!existing) {
      buckets.set(normalizedSize, {
        normalizedSize,
        displaySize: rawSize,
        displayUnit: formatCompactUnit(lotPackUnit),
        displayLabel: formatCompactPackLabel(lot.pack_label),
        packageCount: estimatedPacks,
        totalVolume: lotQty,
        latestTimestamp: lotTimestamp,
      });
    } else {
      existing.packageCount += estimatedPacks;
      existing.totalVolume += lotQty;
      if (lotTimestamp > existing.latestTimestamp) {
        existing.latestTimestamp = lotTimestamp;
        existing.displayLabel = formatCompactPackLabel(lot.pack_label);
      }
    }
  }

  const sortedBuckets = Array.from(buckets.values()).sort((a, b) => {
    if (Math.abs(b.packageCount - a.packageCount) > EPSILON) {
      return b.packageCount - a.packageCount;
    }
    if (Math.abs(b.totalVolume - a.totalVolume) > EPSILON) {
      return b.totalVolume - a.totalVolume;
    }
    if (b.latestTimestamp !== a.latestTimestamp) {
      return b.latestTimestamp.localeCompare(a.latestTimestamp);
    }
    return b.normalizedSize - a.normalizedSize;
  });

  const winner = sortedBuckets[0];
  const hasMixedPacks = sortedBuckets.length > 1;
  const rawPackCount = safeTotal / winner.normalizedSize;
  const roundedPackCount = Math.round(rawPackCount * 100) / 100;
  const isFractional = Math.abs(rawPackCount - Math.round(rawPackCount)) > EPSILON;
  const isApproximate = safeTotal > 0 && (hasMixedPacks || isFractional);

  const displayText =
    safeTotal > 0
      ? `${formattedTotalQty} ${formattedStockUnit} · ${isApproximate ? "≈ " : ""}${formatDecimalPtBr(roundedPackCount, 2)} ${winner.displayLabel} de ${formatDecimalPtBr(winner.displaySize, 2)} ${winner.displayUnit}`
      : `${formattedTotalQty} ${formattedStockUnit}`;

  return {
    totalQuantity: safeTotal,
    stockUnit,
    formattedUnit: formattedStockUnit,
    dominantPackSize: winner.displaySize,
    dominantPackUnit: winner.displayUnit,
    dominantPackLabel: winner.displayLabel,
    packCount: roundedPackCount,
    isApproximate,
    hasMixedPacks,
    usedHistoricalFallback,
    displayText,
  };
};

/**
 * Agrupa o saldo ativo por marca a partir dos lotes do item (para chips discretos na UI e MCP).
 */
export const summarizeActiveBrandsFromLots = (
  lots: ReadonlyArray<PackLotInput>,
  defaultUnit: string,
): BrandStockSummary[] => {
  const byBrand = new Map<string, { marca: string; quantidade: number; unidade: string }>();

  for (const lot of lots) {
    const qty = Number(lot.quantidade_restante ?? 0);
    if (qty <= 0) continue;
    const rawBrand = lot.marca?.trim();
    if (!rawBrand) continue;

    const key = rawBrand.toLowerCase();
    const existing = byBrand.get(key);
    if (existing) {
      existing.quantidade = Math.round((existing.quantidade + qty) * 10000) / 10000;
    } else {
      byBrand.set(key, {
        marca: rawBrand,
        quantidade: Math.round(qty * 10000) / 10000,
        unidade: lot.unidade ?? defaultUnit,
      });
    }
  }

  return Array.from(byBrand.values()).sort((a, b) => b.quantidade - a.quantidade);
};

/**
 * Identifica marcas cujo saldo atual zerou em lotes anteriores, útil quando o produto
 * ainda possui saldo consolidado positivo em outra marca.
 */
export const summarizeDepletedBrandsFromLots = (
  lots: ReadonlyArray<PackLotInput>,
  activeBrands: ReadonlyArray<BrandStockSummary>,
  defaultUnit: string,
): BrandStockSummary[] => {
  const activeKeys = new Set(activeBrands.map((brand) => brand.marca.trim().toLowerCase()));
  const depletedByBrand = new Map<string, BrandStockSummary>();

  for (const lot of lots) {
    const qty = Number(lot.quantidade_restante ?? 0);
    if (qty > 0) continue;
    const rawBrand = lot.marca?.trim();
    if (!rawBrand) continue;

    const key = rawBrand.toLowerCase();
    if (activeKeys.has(key) || depletedByBrand.has(key)) continue;

    depletedByBrand.set(key, {
      marca: rawBrand,
      quantidade: 0,
      unidade: lot.unidade ?? defaultUnit,
    });
  }

  return Array.from(depletedByBrand.values());
};
