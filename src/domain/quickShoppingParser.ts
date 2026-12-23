import { toUnit, type Unit } from "../types/inventory.types";

export interface SmartShoppingDraft {
  name: string;
  quantity: number;
  price: number | null;
  hasQuantity: boolean;
  packSize: number | null;
  packUnit: Unit | null;
  urgente: boolean;
}

const parseLocalizedNumber = (raw: string): number | null => {
  const cleaned = raw
    .trim()
    .replace(/^R\$\s*/i, "")
    .trim();

  if (!cleaned) return null;

  // Handle thousand separator + decimal comma (e.g. 1.250,90) or plain comma decimal (28,90)
  let normalized = cleaned;
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+,\d+$/.test(cleaned)) {
    normalized = cleaned.replace(",", ".");
  }

  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return null;
  }

  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const splitSmartFields = (raw: string): string[] => {
  // Split on semicolons or commas that act as field delimiters,
  // preserving pt-BR decimal commas directly between digits (e.g. "28,90" or "1,5").
  // Exception: when there are no spaces around a comma after an integer followed by a dotted decimal (e.g. "2,8.50"),
  // treat that comma as a field separator too.
  const fields: string[] = [];
  let current = "";

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];

    if (ch === ";") {
      if (current.trim().length > 0) fields.push(current.trim());
      current = "";
      continue;
    }

    if (ch === ",") {
      const prev = i > 0 ? raw[i - 1] : "";
      const next = i + 1 < raw.length ? raw[i + 1] : "";
      const restAfterComma = raw.slice(i + 1);
      const isDigitBefore = /\d/.test(prev);
      const isDigitAfter = /\d/.test(next);
      const followedByDottedDecimal = /^\d+\.\d+/.test(restAfterComma);
      const isDecimalComma = isDigitBefore && isDigitAfter && !followedByDottedDecimal;

      if (!isDecimalComma) {
        if (current.trim().length > 0) fields.push(current.trim());
        current = "";
        continue;
      }
    }

    current += ch;
  }

  if (current.trim().length > 0) {
    fields.push(current.trim());
  }

  return fields;
};

/**
 * Parses the quick-add shopping list input supporting both:
 * - Comma/semicolon separated fields: "Pao, 2, 8,50", "Banana, 1,5, 6,90", "Leite, 2x1L, 11,90"
 * - Natural input with BRL currency: "Arroz Integral 5kg R$ 28,90"
 * - Urgent flag via leading "!" or keyword "urgente": "! Leite, 2, 11,90", "Leite urgente"
 */
export const parseQuickShoppingInput = (
  rawInput: string,
  defaultUnit: Unit = "Un",
): SmartShoppingDraft => {
  let workingInput = rawInput.trim();
  let urgente = false;

  if (workingInput.startsWith("!")) {
    urgente = true;
    workingInput = workingInput.replace(/^!+\s*/, "");
  }

  if (/\burgente\b/i.test(workingInput)) {
    urgente = true;
    workingInput = workingInput.replace(/\burgente\b/gi, "").replace(/\s{2,}/g, " ").trim();
  }

  const parts = splitSmartFields(workingInput);

  if (parts.length === 0) {
    return {
      name: "",
      quantity: 1,
      price: null,
      hasQuantity: false,
      packSize: null,
      packUnit: null,
      urgente,
    };
  }

  let name = parts[0] ?? "";
  let rawQty = parts[1] ?? "";
  let rawPrice = parts[2] ?? "";

  // Natural format without separators: "Arroz Integral 5kg R$ 28,90"
  if (parts.length === 1) {
    const currencyTailMatch = name.match(/^(.*?)\s+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+(?:[.,]\d{1,2})?)\s*$/i);
    if (currencyTailMatch && currencyTailMatch[1].trim().length > 0) {
      name = currencyTailMatch[1].trim();
      rawPrice = currencyTailMatch[2];
    }
  } else if (parts.length === 2 && /^R\$\s*/i.test(rawQty)) {
    // Format "Arroz 5kg, R$ 28,90" where the second field is explicitly a currency value
    rawPrice = rawQty;
    rawQty = "";
  }

  const packMatch = rawQty.match(/^(\d+(?:[.,]\d+)?)\s*[xX]\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)$/);

  let quantity = 1;
  let packSize: number | null = null;
  let packUnit: Unit | null = null;
  let hasQuantity = false;

  if (packMatch) {
    const qtyVal = parseLocalizedNumber(packMatch[1]);
    const sizeVal = parseLocalizedNumber(packMatch[2]);
    hasQuantity = qtyVal !== null && qtyVal > 0;
    quantity = hasQuantity && qtyVal !== null ? qtyVal : 1;
    packSize = sizeVal !== null && sizeVal > 0 ? sizeVal : null;
    packUnit = packMatch[3] ? (toUnit(packMatch[3]) ?? defaultUnit) : defaultUnit;
  } else if (rawQty.length > 0) {
    const qtyVal = parseLocalizedNumber(rawQty);
    hasQuantity = qtyVal !== null && qtyVal > 0;
    quantity = hasQuantity && qtyVal !== null ? qtyVal : 1;
  }

  const parsedPrice = rawPrice.length > 0 ? parseLocalizedNumber(rawPrice) : null;

  return {
    name,
    quantity,
    price: parsedPrice !== null && parsedPrice >= 0 ? parsedPrice : null,
    hasQuantity,
    packSize,
    packUnit,
    urgente,
  };
};
