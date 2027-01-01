import type { InventoryProduct, InventoryShoppingListItem } from "../features/inventory/types";
import type { Unit } from "../types/inventory.types";
import { toUnit } from "../types/inventory.types";
import type { NfceItem } from "./nfceParser";
import { extractStockProductIdentity } from "./stockProductIdentity";

export interface MatchedReceiptItem {
  notaItem: NfceItem;
  listItem: InventoryShoppingListItem;
  product: InventoryProduct;
  confidence: number;
  selected: boolean;
  proposedPrice: number;
  proposedUnitPrice: number;
  proposedQuantity: number;
  proposedUnit: Unit;
  preserveValidityDate: string | null;
  preserveNaoAplica: boolean;
  extractedBrand?: string | null;
  baseProductName?: string;
}

export interface UnmatchedNotaItem {
  notaItem: NfceItem;
  selected: boolean;
  proposedPrice: number;
  proposedUnitPrice: number;
  proposedQuantity: number;
  proposedUnit: Unit;
  extractedBrand?: string | null;
  baseProductName?: string;
}

export interface UnmatchedListItem {
  listItem: InventoryShoppingListItem;
  product: InventoryProduct;
}

export interface MatchReceiptResult {
  matches: MatchedReceiptItem[];
  unmatchedNota: UnmatchedNotaItem[];
  unmatchedList: UnmatchedListItem[];
}

const ABBREVIATIONS: Record<string, string> = {
  bov: "bovino",
  bovina: "bovino",
  suin: "suino",
  suina: "suino",
  frg: "frango",
  fgo: "frango",
  ling: "linguica",
  lingui: "linguica",
  tosc: "toscana",
  int: "integral",
  desn: "desnatado",
  desnat: "desnatado",
  semidesn: "semidesnatado",
  mol: "molho",
  ext: "extrato",
  tom: "tomate",
  choc: "chocolate",
  refri: "refrigerante",
  refrig: "refrigerante",
  sab: "sabao",
  amac: "amaciante",
  cond: "condicionador",
  shamp: "shampoo",
  bisc: "biscoito",
  bol: "bolacha",
  queij: "queijo",
  qjo: "queijo",
  mus: "mussarela",
  muss: "mussarela",
  pres: "presunto",
  pct: "pacote",
  cx: "caixa",
  cxa: "caixa",
  uht: "leite",
};

const NOISE_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "com",
  "sem",
  "para",
  "p/",
  "tipo",
  "leve",
  "mais",
  "pague",
  "menos",
  "promo",
  "un",
  "kg",
  "g",
  "ml",
  "l",
]);

/**
 * Remove acentos, pontuações e converte para minúsculas.
 *
 * @param text - Texto bruto de entrada
 * @returns Texto normalizado sem acentos e em letras minúsculas
 */
export const normalizeText = (text: string): string => {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

/**
 * Converte o texto em tokens expandindo abreviações e filtrando ruídos.
 *
 * @param text - Descrição do item ou nome do produto
 * @returns Lista de tokens normalizados e expandidos
 */
export const tokenizeText = (text: string): string[] => {
  const normalized = normalizeText(text);
  if (!normalized) return [];

  const rawTokens = normalized.split(/\s+/);
  const result: string[] = [];

  for (const token of rawTokens) {
    if (NOISE_WORDS.has(token)) continue;
    const expanded = ABBREVIATIONS[token] ?? token;
    result.push(expanded);
  }

  return result;
};

/**
 * Calcula a similaridade entre duas listas de tokens.
 *
 * @param tokensA - Tokens do item A (ex: item da lista)
 * @param tokensB - Tokens do item B (ex: item da nota fiscal)
 * @returns Pontuação de similaridade entre 0.0 e 1.0
 */
export const calculateTokenSimilarity = (tokensA: string[], tokensB: string[]): number => {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);

  let commonCount = 0;
  for (const tokenA of setA) {
    if (setB.has(tokenA)) {
      commonCount++;
    } else {
      for (const tokenB of setB) {
        if (
          (tokenA.length >= 4 && tokenB.startsWith(tokenA)) ||
          (tokenB.length >= 4 && tokenA.startsWith(tokenB))
        ) {
          commonCount += 0.85;
          break;
        }
      }
    }
  }

  const coverageA = commonCount / setA.size;
  const coverageB = commonCount / setB.size;

  return Math.min(1, Math.max(coverageA * 0.7 + coverageB * 0.3, coverageA));
};

/**
 * Mapeia a unidade da nota fiscal para a unidade suportada pelo sistema.
 *
 * @param notaUnidade - Unidade textual extraída da NFC-e (ex: "KG", "UN")
 * @returns Unidade canônica do sistema (Unit)
 */
export const mapNotaUnitToSystemUnit = (notaUnidade: string): Unit => {
  const clean = notaUnidade.trim().toUpperCase();
  if (clean === "KG") return "Kg";
  if (clean === "G" || clean === "GR") return "g";
  if (clean === "L" || clean === "LT") return "L";
  if (clean === "ML") return "mL";
  if (clean === "CX") return "cx";
  if (clean === "PCT") return "pct";
  return toUnit(notaUnidade);
};

interface CandidatePair {
  notaIndex: number;
  listIndex: number;
  score: number;
}

const VARIANT_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["integral", "branco", "parboilizado", "arboreo", "desnatado", "semidesnatado"],
  ["preto", "carioca", "fradinho", "jalo", "rajado"],
  ["tipo 1", "tipo 2", "tipo 3"],
  ["tradicional", "extraforte", "descafeinado"],
  ["refinado", "cristal", "demerara", "mascavo", "confeiteiro"],
];

const hasVariantConflict = (textA: string, textB: string): boolean => {
  const normA = normalizeText(textA);
  const normB = normalizeText(textB);
  if (!normA || !normB) return false;

  const extractMarkers = (norm: string): Set<string> => {
    const markers = new Set<string>();
    const expanded = norm
      .replace(/\bint\b/g, "integral")
      .replace(/\bdesn(?:at)?\b/g, "desnatado")
      .replace(/\bsemidesn\b/g, "semidesnatado")
      .replace(/\btrad\b/g, "tradicional");

    for (const group of VARIANT_GROUPS) {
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

  for (const group of VARIANT_GROUPS) {
    const inA = group.filter((v) => markersA.has(v));
    const inB = group.filter((v) => markersB.has(v));
    if (inA.length > 0 && inB.length > 0) {
      const sharesAny = inA.some((v) => inB.includes(v));
      if (!sharesAny) return true;
    }
  }

  return false;
};

/**
 * Realiza o match entre os itens da NFC-e e a lista de compras atual.
 * Usa produto base sem marca preservando variantes reais (ex: "Arroz Tipo 1" ≠ "Arroz Integral").
 *
 * @param notaItens - Lista de itens extraídos da nota fiscal
 * @param listaItens - Itens ativos da lista de compras do usuário
 * @param produtos - Catálogo de produtos carregado no estado
 * @returns Resultado agrupado em itens casados, novos na nota e ausentes na nota
 */
export const matchReceiptWithShoppingList = (
  notaItens: NfceItem[],
  listaItens: InventoryShoppingListItem[],
  produtos: InventoryProduct[],
): MatchReceiptResult => {
  const productMap = new Map<string, InventoryProduct>();
  for (const p of produtos) {
    productMap.set(p.id, p);
  }

  const listItemsMeta = listaItens.map((item) => {
    const product = productMap.get(item.productId);
    const productName = product ? product.name : "";
    const identity = extractStockProductIdentity(productName);
    const tokens = tokenizeText(identity.baseProduct || productName);
    return { item, product, productName, identity, tokens };
  });

  const notaItemsMeta = notaItens.map((notaItem) => {
    const identity = extractStockProductIdentity(notaItem.descricao);
    return {
      notaItem,
      identity,
      tokens: tokenizeText(identity.baseProduct || notaItem.descricao),
    };
  });

  const candidates: CandidatePair[] = [];

  for (let nIdx = 0; nIdx < notaItemsMeta.length; nIdx++) {
    const nMeta = notaItemsMeta[nIdx];
    for (let lIdx = 0; lIdx < listItemsMeta.length; lIdx++) {
      const lMeta = listItemsMeta[lIdx];
      if (hasVariantConflict(lMeta.productName, nMeta.notaItem.descricao)) {
        continue;
      }

      const score = calculateTokenSimilarity(lMeta.tokens, nMeta.tokens);

      if (score >= 0.4) {
        candidates.push({ notaIndex: nIdx, listIndex: lIdx, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const matchedNotaIndexes = new Set<number>();
  const matchedListIndexes = new Set<number>();
  const matches: MatchedReceiptItem[] = [];

  for (const cand of candidates) {
    if (matchedNotaIndexes.has(cand.notaIndex) || matchedListIndexes.has(cand.listIndex)) {
      continue;
    }

    matchedNotaIndexes.add(cand.notaIndex);
    matchedListIndexes.add(cand.listIndex);

    const nMeta = notaItemsMeta[cand.notaIndex];
    const lMeta = listItemsMeta[cand.listIndex];

    const product =
      lMeta.product ??
      ({
        id: lMeta.item.productId,
        name: nMeta.notaItem.descricao,
        quantity: 0,
        minStock: 0,
        categoryId: "",
      } as InventoryProduct);

    const proposedUnit = mapNotaUnitToSystemUnit(nMeta.notaItem.unidade);

    matches.push({
      notaItem: nMeta.notaItem,
      listItem: lMeta.item,
      product,
      confidence: cand.score,
      selected: true,
      proposedPrice: nMeta.notaItem.valorTotal,
      proposedUnitPrice: nMeta.notaItem.valorUnitario,
      proposedQuantity: nMeta.notaItem.quantidade,
      proposedUnit,
      preserveValidityDate: lMeta.item.validityDate ?? null,
      preserveNaoAplica: Boolean(lMeta.item.naoAplicaValidade),
      extractedBrand: nMeta.identity.brand,
      baseProductName: nMeta.identity.baseProduct,
    });
  }

  const unmatchedNota: UnmatchedNotaItem[] = [];
  for (let nIdx = 0; nIdx < notaItemsMeta.length; nIdx++) {
    if (!matchedNotaIndexes.has(nIdx)) {
      const nMeta = notaItemsMeta[nIdx];
      const nItem = nMeta.notaItem;
      unmatchedNota.push({
        notaItem: nItem,
        selected: true,
        proposedPrice: nItem.valorTotal,
        proposedUnitPrice: nItem.valorUnitario,
        proposedQuantity: nItem.quantidade,
        proposedUnit: mapNotaUnitToSystemUnit(nItem.unidade),
        extractedBrand: nMeta.identity.brand,
        baseProductName: nMeta.identity.baseProduct,
      });
    }
  }

  const unmatchedList: UnmatchedListItem[] = [];
  for (let lIdx = 0; lIdx < listItemsMeta.length; lIdx++) {
    if (!matchedListIndexes.has(lIdx)) {
      const lMeta = listItemsMeta[lIdx];
      const product =
        lMeta.product ??
        ({
          id: lMeta.item.productId,
          name: "Item da lista",
          quantity: 0,
          minStock: 0,
          categoryId: "",
        } as InventoryProduct);

      unmatchedList.push({
        listItem: lMeta.item,
        product,
      });
    }
  }

  return {
    matches,
    unmatchedNota,
    unmatchedList,
  };
};
