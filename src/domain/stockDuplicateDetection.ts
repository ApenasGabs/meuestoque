import { computeDominantPackEquivalence, type PackLotInput } from "./packEquivalence";
import { extractStockProductIdentity } from "./stockProductIdentity";

const DUPLICATE_STOP_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "com",
  "sem",
  "para",
  "tipo",
  "un",
  "kg",
  "g",
  "ml",
  "l",
  "pct",
  "cx",
]);

const DUPLICATE_ABBREVIATIONS: Record<string, string> = {
  bov: "bovino",
  bovina: "bovino",
  suin: "suino",
  suina: "suino",
  frg: "frango",
  fgo: "frango",
  int: "integral",
  desn: "desnatado",
  desnat: "desnatado",
  semidesn: "semidesnatado",
  refri: "refrigerante",
  refrig: "refrigerante",
  bisc: "biscoito",
  bol: "bolacha",
  mus: "mussarela",
  muss: "mussarela",
};

const VARIANT_CONFLICT_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["integral", "branco", "parboilizado", "arboreo", "desnatado", "semidesnatado"],
  ["preto", "carioca", "fradinho", "jalo", "rajado"],
  ["tipo 1", "tipo 2", "tipo 3"],
  ["tradicional", "extraforte", "descafeinado"],
  ["refinado", "cristal", "demerara", "mascavo", "confeiteiro"],
];

/**
 * Normaliza o nome do item de estoque para comparação aproximada e deduplicação.
 * Remove acentuação, caracteres especiais e normaliza espaçamentos.
 */
export const normalizeStockNameForComparison = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const singularizeToken = (token: string): string => {
  if (token.length <= 3) return token;
  if (token.endsWith("oes") || token.endsWith("aes")) {
    return `${token.slice(0, -3)}ao`;
  }
  if (token.endsWith("is") && token.length > 4) {
    return `${token.slice(0, -2)}l`;
  }
  if (token.endsWith("ns") && token.length > 4) {
    return `${token.slice(0, -2)}m`;
  }
  if (token.endsWith("res") && token.length > 4) {
    return `${token.slice(0, -2)}`;
  }
  if (token.endsWith("s") && !token.endsWith("ss")) {
    return token.slice(0, -1);
  }
  return token;
};

/**
 * Segmenta o nome de um item em tokens léxicos normalizados, expandindo abreviações
 * conhecidas (ex: 'desn' -> 'desnatado') e removendo stop-words/unidades comuns.
 */
export const tokenizeStockName = (name: string): string[] => {
  const normalized = normalizeStockNameForComparison(name);
  if (!normalized) return [];

  const tokens: string[] = [];
  for (const raw of normalized.split(/\s+/)) {
    if (!raw || DUPLICATE_STOP_WORDS.has(raw) || /^\d+$/.test(raw)) continue;
    const expanded = DUPLICATE_ABBREVIATIONS[raw] ?? raw;
    tokens.push(singularizeToken(expanded));
  }
  return tokens;
};

/**
 * Extrai a especificação de embalagem ou grandeza física de um nome de item de estoque
 * (massa, volume ou contagem/unidades), convertendo para unidades-base para comparação.
 */
export const extractPackageSpec = (
  name: string,
): { amount: number; dimension: "mass" | "volume" | "count"; baseUnits: number } | null => {
  const norm = normalizeStockNameForComparison(name);
  const regex =
    /\b(\d+(?:[.,]\d+)?)\s*(kg|quilos?|g|gramas?|l|litros?|ml|un|unidades?|duzias?|dz)\b/i;
  const match = norm.match(regex);
  if (!match) return null;
  const num = parseFloat(match[1].replace(",", "."));
  if (Number.isNaN(num) || num <= 0) return null;
  const unitStr = match[2].toLowerCase();

  if (unitStr.startsWith("kg") || unitStr.startsWith("quilo")) {
    return { amount: num, dimension: "mass", baseUnits: num * 1000 };
  }
  if (unitStr === "g" || unitStr.startsWith("grama")) {
    return { amount: num, dimension: "mass", baseUnits: num };
  }
  if (unitStr === "l" || unitStr.startsWith("litro")) {
    return { amount: num, dimension: "volume", baseUnits: num * 1000 };
  }
  if (unitStr === "ml") {
    return { amount: num, dimension: "volume", baseUnits: num };
  }
  if (unitStr.startsWith("duzia") || unitStr === "dz") {
    return { amount: num, dimension: "count", baseUnits: num * 12 };
  }
  if (unitStr.startsWith("un")) {
    return { amount: num, dimension: "count", baseUnits: num };
  }
  return null;
};

const hasStockVariantConflict = (nameA: string, nameB: string): boolean => {
  const normA = normalizeStockNameForComparison(nameA);
  const normB = normalizeStockNameForComparison(nameB);
  if (!normA || !normB) return false;

  const extractMarkers = (norm: string): Set<string> => {
    const markers = new Set<string>();
    const expanded = norm
      .replace(/\bint\b/g, "integral")
      .replace(/\bdesn(?:at)?\b/g, "desnatado")
      .replace(/\bsemidesn\b/g, "semidesnatado")
      .replace(/\btrad\b/g, "tradicional");

    for (const group of VARIANT_CONFLICT_GROUPS) {
      for (const variant of group) {
        const regex = new RegExp(`\\b${variant.replace(/\s+/g, "\\s+")}\\b`);
        if (regex.test(expanded)) {
          markers.add(variant);
        }
      }
    }
    return markers;
  };

  const markersA = extractMarkers(normA);
  const markersB = extractMarkers(normB);

  for (const group of VARIANT_CONFLICT_GROUPS) {
    const inA = group.filter((v) => markersA.has(v));
    const inB = group.filter((v) => markersB.has(v));
    if (inA.length > 0 && inB.length > 0 && !inA.some((v) => inB.includes(v))) {
      return true;
    }
  }
  return false;
};

/**
 * Calcula a similaridade entre dois nomes de itens de estoque (0 a 1).
 * Agrupa marcas do mesmo produto base, preserva variantes reais e penaliza
 * especificações de embalagem divergentes quando não há marca envolvida.
 */
export const computeStockNameSimilarity = (nameA: string, nameB: string): number => {
  const normA = normalizeStockNameForComparison(nameA);
  const normB = normalizeStockNameForComparison(nameB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  if (hasStockVariantConflict(nameA, nameB)) {
    return 0.2;
  }

  const identityA = extractStockProductIdentity(nameA);
  const identityB = extractStockProductIdentity(nameB);
  if (
    (identityA.brand !== null || identityB.brand !== null) &&
    identityA.normalizedBaseKey &&
    identityA.normalizedBaseKey === identityB.normalizedBaseKey
  ) {
    return 0.96;
  }

  const specA = extractPackageSpec(nameA);
  const specB = extractPackageSpec(nameB);
  if (specA && specB) {
    if (specA.dimension !== specB.dimension) {
      return 0.2;
    }
    const ratio =
      Math.min(specA.baseUnits, specB.baseUnits) / Math.max(specA.baseUnits, specB.baseUnits);
    if (ratio < 0.85) {
      return 0.2;
    }
  }

  const tokensA = tokenizeStockName(nameA);
  const tokensB = tokenizeStockName(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const keyA = [...new Set(tokensA)].sort().join(" ");
  const keyB = [...new Set(tokensB)].sort().join(" ");
  if (keyA === keyB) return 0.98;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let matches = 0;

  for (const tA of setA) {
    if (setB.has(tA)) {
      matches += 1;
    } else {
      for (const tB of setB) {
        if ((tA.length >= 4 && tB.startsWith(tA)) || (tB.length >= 4 && tA.startsWith(tB))) {
          matches += 0.85;
          break;
        }
      }
    }
  }

  return (2 * matches) / (setA.size + setB.size);
};

export interface DuplicateStockCandidate {
  id: string;
  nome: string;
  quantidade: number;
  unidade: string;
  packSize?: number | null;
  packLabel?: string | null;
  lots?: ReadonlyArray<PackLotInput>;
}

export interface DuplicateStockClusterItem {
  id: string;
  nome: string;
  quantidade: number;
  unidade: string;
  inferredBrand: string | null;
  packSize: number | null;
  packLabel: string | null;
  equivalenceText: string;
}

export interface DuplicateStockCluster {
  clusterKey: string;
  targetBaseName: string;
  targetItemId: string;
  targetItemName: string;
  sourceItemIds: string[];
  totalQuantity: number;
  unidade: string;
  hasZeroItem: boolean;
  consolidatedDisplayText: string;
  items: DuplicateStockClusterItem[];
}

/**
 * Agrupa itens de estoque duplicados ou legados separados por marca, preservando
 * variantes reais e calculando a pré-visualização da consolidação.
 */
export const findDuplicateStockClusters = (
  items: ReadonlyArray<DuplicateStockCandidate>,
  threshold = 0.75,
): DuplicateStockCluster[] => {
  if (items.length < 2) return [];

  const parent = items.map((_, idx) => idx);
  const findRoot = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    let curr = i;
    while (curr !== root) {
      const nxt = parent[curr];
      parent[curr] = root;
      curr = nxt;
    }
    return root;
  };
  const union = (i: number, j: number): void => {
    const rootI = findRoot(i);
    const rootJ = findRoot(j);
    if (rootI !== rootJ) parent[rootJ] = rootI;
  };

  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const unitA = items[i].unidade.trim().toLowerCase();
      const unitB = items[j].unidade.trim().toLowerCase();
      if (unitA && unitB && unitA !== unitB) {
        continue;
      }
      const sim = computeStockNameSimilarity(items[i].nome, items[j].nome);
      if (sim >= threshold) {
        union(i, j);
      }
    }
  }

  const clustersMap = new Map<number, DuplicateStockCandidate[]>();
  for (let i = 0; i < items.length; i += 1) {
    const root = findRoot(i);
    const bucket = clustersMap.get(root) ?? [];
    bucket.push(items[i]);
    clustersMap.set(root, bucket);
  }

  return Array.from(clustersMap.values())
    .filter((cluster) => cluster.length >= 2)
    .map((cluster) => {
      const sorted = [...cluster].sort((a, b) => b.quantidade - a.quantidade);
      const primary = sorted[0];
      const primaryIdentity = extractStockProductIdentity(primary.nome);
      const targetBaseName = primaryIdentity.baseProduct || primary.nome;
      const totalQuantity = sorted.reduce((sum, entry) => sum + Math.max(0, entry.quantidade), 0);
      const hasActive = sorted.some((entry) => entry.quantidade > 0);
      const hasZero = sorted.some((entry) => entry.quantidade <= 0);

      const combinedLots: PackLotInput[] = [];
      const clusterItems: DuplicateStockClusterItem[] = sorted.map((entry) => {
        const identity = extractStockProductIdentity(entry.nome);
        const inferredPackSize =
          entry.packSize && entry.packSize > 0
            ? entry.packSize
            : identity.size && identity.size.unit.toLowerCase() === entry.unidade.toLowerCase()
              ? identity.size.value
              : null;

        const entryLots: PackLotInput[] =
          entry.lots && entry.lots.length > 0
            ? [...entry.lots]
            : entry.quantidade > 0
              ? [
                  {
                    quantidade_restante: entry.quantidade,
                    quantidade_inicial: entry.quantidade,
                    pack_size: inferredPackSize,
                    pack_unit: entry.unidade,
                    pack_label: entry.packLabel ?? (inferredPackSize ? "pct" : null),
                    marca: identity.brand,
                    unidade: entry.unidade,
                  },
                ]
              : [];

        combinedLots.push(...entryLots);

        const itemEq = computeDominantPackEquivalence(
          entry.quantidade,
          entry.unidade,
          entryLots,
          {
            packSize: inferredPackSize,
            packUnit: entry.unidade,
            packLabel: entry.packLabel ?? (inferredPackSize ? "pct" : null),
          },
        );

        return {
          id: entry.id,
          nome: entry.nome,
          quantidade: entry.quantidade,
          unidade: entry.unidade,
          inferredBrand: identity.brand,
          packSize: inferredPackSize,
          packLabel: entry.packLabel ?? (inferredPackSize ? "pct" : null),
          equivalenceText: itemEq.displayText,
        };
      });

      const consolidatedEq = computeDominantPackEquivalence(
        totalQuantity,
        primary.unidade,
        combinedLots,
        {
          packSize: primary.packSize ?? clusterItems[0]?.packSize ?? null,
          packUnit: primary.unidade,
          packLabel: primary.packLabel ?? clusterItems[0]?.packLabel ?? null,
        },
      );

      return {
        clusterKey:
          tokenizeStockName(primary.nome).join(" ") ||
          normalizeStockNameForComparison(primary.nome),
        targetBaseName,
        targetItemId: primary.id,
        targetItemName: primary.nome,
        sourceItemIds: sorted.slice(1).map((entry) => entry.id),
        totalQuantity,
        unidade: primary.unidade,
        hasZeroItem: hasActive && hasZero,
        consolidatedDisplayText: consolidatedEq.displayText,
        items: clusterItems,
      };
    });
};
