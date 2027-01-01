export interface ProductSize {
  value: number;
  unit: "kg" | "g" | "l" | "ml";
}

export interface ProductParts {
  rawName: string;
  baseProduct: string;
  brand: string | null;
  size: ProductSize | null;
}

/**
 * Base compartilhada de marcas conhecidas para inicialização imediata e fallback offline.
 * Mantida neste módulo puro (sem dependências de browser/Supabase) para uso tanto na UI quanto no MCP/Node.
 */
export const KNOWN_BRANDS = new Set([
  "camil",
  "namorado",
  "rosalito",
  "lebre",
  "cisne",
  "kicaldo",
  "tio joao",
  "tio joão",
  "pilao",
  "pilão",
  "melitta",
  "3 coracoes",
  "3 corações",
  "uniao",
  "união",
  "nestle",
  "nestlé",
  "omo",
  "ype",
  "ypê",
  "bauducco",
  "dona benta",
  "qualita",
  "qualitá",
  "select",
  "da casa",
  "garoto",
  "lacta",
  "sadia",
  "perdigao",
  "perdigão",
  "seara",
  "aurora",
  "coca-cola",
  "coca cola",
  "pepsi",
  "guarana antarctica",
  "guaraná antarctica",
  "italac",
  "piracanjuba",
  "parmalat",
  "elegance",
  "gallo",
  "andorinha",
  "borges",
  "haze",
  "heinz",
  "hellmanns",
  "hellmann's",
  "quero",
  "fugini",
  "predilecta",
  "ajinomoto",
  "sazon",
  "sazón",
  "maggi",
  "knorr",
  "kitano",
  "limpol",
  "minuano",
  "brilhante",
  "tixan",
  "ariel",
  "comfort",
  "downy",
  "fofo",
  "veja",
  "urca",
  "bombril",
  "assolan",
  "pampers",
  "huggies",
  "turma da monica",
  "turma da mônica",
  "colgate",
  "sorriso",
  "close up",
  "oral-b",
  "oral b",
  "dove",
  "rexona",
  "nivea",
  "nívea",
  "seda",
  "pantene",
  "tresemme",
  "tresemmé",
  "clear",
  "head & shoulders",
  "monange",
  "paixao",
  "paixão",
  "johnson & johnson",
  "johnson's",
  "listerine",
  "band-aid",
  "cotonetes",
  "intimus",
  "always",
  "sym",
  "personal",
  "neve",
  "scott",
  "mili",
  "prato fino",
  "broto legal",
  "estrela",
  "renata",
  "adrin",
  "panco",
  "pullman",
  "nutrella",
  "wickbold",
  "visconti",
  "santa edwiges",
  "toddy",
  "nescau",
  "italiano",
  "café brasileiro",
  "cafe brasileiro",
  "damasco",
  "pimpinela",
  "marata",
  "maratá",
  "santa clara",
]);

/**
 * Normaliza um texto removendo acentos e convertendo para minúsculas.
 */
export const normalizeProductText = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/**
 * Extrai a medida e unidade (ex: 5kg, 500ml, 1L) a partir do texto do produto.
 *
 * @param text - Nome ou descrição do produto
 * @returns Objeto com valor e unidade normalizados ou nulo se não houver
 */
export const extractProductSize = (text: string): ProductSize | null => {
  const normalized = text.toLowerCase().replace(",", ".");
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*(kg|g|l|ml)\b/);
  if (!match) return null;

  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;

  const rawUnit = match[2];
  const unit = rawUnit === "l" ? "l" : (rawUnit as "kg" | "g" | "ml");

  return { value, unit };
};

const NFCE_NOISE_REGEX = /(?<=^|\s)\*[A-Z]+\*\s*/gi;
const NFCE_QUALIFIER_REGEX = /\b(?:TIPO\s*\d+|TRAD|SCH|UN|PCT)\b/gi;

/**
 * Analisa o nome de um item e extrai suas partes constituintes (Produto Base, Marca e Tamanho/Peso).
 *
 * @param itemName - Nome original cadastrado pelo usuário ou importado via NFC-e
 * @returns Objeto com as partes extraídas
 */
export const extractProductParts = (itemName: string): ProductParts => {
  const cleanedName =
    itemName
      .replace(NFCE_NOISE_REGEX, " ")
      .replace(NFCE_QUALIFIER_REGEX, " ")
      .replace(/\s+/g, " ")
      .trim() || itemName;

  const size = extractProductSize(cleanedName);

  let foundBrand: string | null = null;
  let brandOriginalCase: string | null = null;

  let nameWithoutSize = cleanedName;
  if (size) {
    const sizePattern = String(size.value).replace(".", "[.,]");
    const sizeRegex = new RegExp(`\\b${sizePattern}\\s*${size.unit}\\b`, "gi");
    nameWithoutSize = nameWithoutSize.replace(sizeRegex, "").trim();
  }

  // Ordena as marcas por comprimento decrescente para priorizar "coca-cola" em vez de "coca"
  const sortedBrands = Array.from(KNOWN_BRANDS).sort((a, b) => b.length - a.length);

  for (const b of sortedBrands) {
    const accentInsensitivePattern = b
      .split("")
      .map((char) => {
        if (/[aáàâãä]/i.test(char)) return "[aáàâãä]";
        if (/[eéèêë]/i.test(char)) return "[eéèêë]";
        if (/[iíìîï]/i.test(char)) return "[iíìîï]";
        if (/[oóòôõö]/i.test(char)) return "[oóòôõö]";
        if (/[uúùûü]/i.test(char)) return "[uúùûü]";
        if (/[cç]/i.test(char)) return "[cç]";
        return char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("");

    const regexOriginal = new RegExp(
      `(?<=^|[^\\p{L}\\d])${accentInsensitivePattern}(?=$|[^\\p{L}\\d])`,
      "iu",
    );
    const originalMatch = nameWithoutSize.match(regexOriginal);

    if (originalMatch) {
      foundBrand = b;
      brandOriginalCase = originalMatch[0];
      break;
    }
  }

  let baseProduct = nameWithoutSize;

  if (foundBrand && brandOriginalCase) {
    const escapedCase = brandOriginalCase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const removeRegex = new RegExp(`(?<=^|[^\\p{L}\\d])${escapedCase}(?=$|[^\\p{L}\\d])`, "gu");
    baseProduct = baseProduct.replace(removeRegex, "");
  }

  baseProduct = baseProduct
    .replace(/\s+/g, " ")
    .replace(/\b(?:tipo\s*\d+)\b/gi, "")
    .replace(/^(?:de|com|sabor)\s+/i, "")
    .replace(/\s+(?:de|com|sabor)$/i, "")
    .replace(/[^\p{L}\d\s.,-]/gu, "")
    .trim();

  if (baseProduct.length > 0) {
    baseProduct = baseProduct.charAt(0).toUpperCase() + baseProduct.slice(1);
  }

  return {
    rawName: itemName,
    baseProduct: baseProduct || itemName,
    brand: brandOriginalCase,
    size,
  };
};
