import {
  extractProductSize,
  KNOWN_BRANDS,
  normalizeProductText,
  type ProductSize,
} from "./productNormalization";

export interface StockProductIdentity {
  rawName: string;
  baseProduct: string;
  normalizedBaseKey: string;
  brand: string | null;
  size: ProductSize | null;
}

const NFCE_PREFIX_NOISE_REGEX = /(?<=^|\s)\*[A-Z0-9]+\*\s*/gi;
const NFCE_PACKAGING_NOISE_REGEX = /\b(?:SCH|UN|PCT|CX|FD|LT)\b/gi;

const PT_BR_LOWERCASE_CONNECTORS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "sem", "para"]);

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildAccentInsensitivePattern = (text: string): string =>
  text
    .split("")
    .map((char) => {
      if (/[aáàâãä]/i.test(char)) return "[aáàâãä]";
      if (/[eéèêë]/i.test(char)) return "[eéèêë]";
      if (/[iíìîï]/i.test(char)) return "[iíìîï]";
      if (/[oóòôõö]/i.test(char)) return "[oóòôõö]";
      if (/[uúùûü]/i.test(char)) return "[uúùûü]";
      if (/[cç]/i.test(char)) return "[cç]";
      return escapeRegExp(char);
    })
    .join("");

const isAllUpperCase = (value: string): boolean => {
  const letters = value.replace(/[^\p{L}]/gu, "");
  return letters.length >= 3 && letters === letters.toUpperCase();
};

const formatDisplayBaseName = (value: string): string => {
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (!collapsed) return "";

  if (isAllUpperCase(collapsed)) {
    return collapsed
      .toLowerCase()
      .split(" ")
      .map((word, index) => {
        if (index > 0 && PT_BR_LOWERCASE_CONNECTORS.has(word)) {
          return word;
        }
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(" ");
  }

  return collapsed.charAt(0).toUpperCase() + collapsed.slice(1);
};

const stripTokenFromText = (text: string, token: string): string => {
  const pattern = buildAccentInsensitivePattern(token.trim());
  if (!pattern) return text;
  const regex = new RegExp(`(?<=^|[^\\p{L}\\d])${pattern}(?=$|[^\\p{L}\\d])`, "giu");
  return text.replace(regex, " ");
};

/**
 * Extrai a identidade do produto de despensa para matching de estoque, lista, NFC-e, barcode e cadastro manual.
 * Separa marca e tamanho físico sem apagar variantes reais do produto (ex: "Arroz Tipo 1" vs "Arroz Integral",
 * "Feijão Preto" vs "Feijão Carioca", "Leite Integral" vs "Leite Desnatado").
 *
 * @param itemName - Nome original informado ou importado via NFC-e/barcode
 * @param explicitBrand - Marca explícita opcional (quando informada separadamente pelo usuário)
 * @returns Identidade estruturada com baseProduct, chave normalizada, marca e tamanho
 */
export const extractStockProductIdentity = (
  itemName: string,
  explicitBrand?: string | null,
): StockProductIdentity => {
  const trimmedRaw = itemName.trim();
  const cleanedName =
    trimmedRaw
      .replace(NFCE_PREFIX_NOISE_REGEX, " ")
      .replace(NFCE_PACKAGING_NOISE_REGEX, " ")
      .replace(/\s+/g, " ")
      .trim() || trimmedRaw;

  const size = extractProductSize(cleanedName);

  let working = cleanedName;
  if (size) {
    const sizePattern = String(size.value).replace(".", "[.,]");
    const sizeRegex = new RegExp(`\\b${sizePattern}\\s*${size.unit}\\b`, "gi");
    working = working.replace(sizeRegex, " ").replace(/\s+/g, " ").trim();
  }

  const trimmedExplicitBrand = explicitBrand?.trim() || null;
  let foundBrand: string | null = trimmedExplicitBrand;

  if (trimmedExplicitBrand) {
    working = stripTokenFromText(working, trimmedExplicitBrand);
  }

  if (!foundBrand) {
    const sortedBrands = Array.from(KNOWN_BRANDS).sort((a, b) => b.length - a.length);
    for (const candidate of sortedBrands) {
      const pattern = buildAccentInsensitivePattern(candidate);
      const regex = new RegExp(`(?<=^|[^\\p{L}\\d])${pattern}(?=$|[^\\p{L}\\d])`, "iu");
      const match = working.match(regex);
      if (match) {
        foundBrand = formatDisplayBaseName(match[0]);
        working = stripTokenFromText(working, match[0]);
        break;
      }
    }
  } else {
    // Normaliza o casing se a marca explícita corresponder a um match conhecido no texto
    const pattern = buildAccentInsensitivePattern(foundBrand);
    const regex = new RegExp(`(?<=^|[^\\p{L}\\d])${pattern}(?=$|[^\\p{L}\\d])`, "iu");
    if (regex.test(cleanedName)) {
      foundBrand = formatDisplayBaseName(foundBrand);
    }
  }

  const cleanedBase = working
    .replace(/\s+/g, " ")
    .replace(/^(?:de|com|sabor)\s+/i, "")
    .replace(/\s+(?:de|com|sabor)$/i, "")
    .replace(/[^\p{L}\d\s.,-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const baseProduct = formatDisplayBaseName(cleanedBase) || formatDisplayBaseName(cleanedName) || trimmedRaw;

  return {
    rawName: itemName,
    baseProduct,
    normalizedBaseKey: normalizeProductText(baseProduct),
    brand: foundBrand,
    size,
  };
};

/**
 * Compara se dois nomes pertencem ao mesmo produto base de despensa (ignorando marca e tamanho,
 * mas preservando variantes reais como "Arroz Tipo 1" vs "Arroz Integral").
 */
export const isSameStockBaseProduct = (
  nameA: string,
  nameB: string,
  brandA?: string | null,
  brandB?: string | null,
): boolean => {
  const idA = extractStockProductIdentity(nameA, brandA);
  const idB = extractStockProductIdentity(nameB, brandB);
  if (!idA.normalizedBaseKey || !idB.normalizedBaseKey) return false;
  return idA.normalizedBaseKey === idB.normalizedBaseKey;
};
