import { supabase } from "./supabase";
import { extractStockProductIdentity } from "../domain/stockProductIdentity";

export interface BarcodeResult {
  found: boolean;
  source: "supabase" | "openfoodfacts" | "none";
  ean: string;
  name?: string;
  baseProduct?: string;
  brand?: string | null;
  unit?: string;
  category?: string;
  productId?: string;
}

const eanCache = new Map<string, BarcodeResult>();
const EAN_COOLDOWN_MS = 3000;
const lastProcessed = new Map<string, number>();

/**
 * Valida se a string é um código de barras EAN válido (comprimento de 8 a 14 dígitos).
 *
 * @param ean - O código de barras a ser validado
 * @returns Retorna verdadeiro se o EAN for válido
 */
export const isValidEan = (ean: string): boolean => {
  return /^\d{8,14}$/.test(ean);
};

const OPENFOODFACTS_TIMEOUT_MS = 5000;

/**
 * Resolve informações de um produto a partir do código EAN.
 * Busca em cache, no catálogo interno (Supabase) e na API do OpenFoodFacts.
 *
 * @param ean - O código de barras (EAN/UPC) do produto
 * @param groupId - O ID do grupo/estoque atual
 * @returns Promessa com o resultado do produto resolvido
 */
export const resolveProductByEan = async (ean: string, groupId: string): Promise<BarcodeResult> => {
  if (!isValidEan(ean)) {
    return { found: false, source: "none", ean };
  }

  const cached = eanCache.get(`${groupId}:${ean}`);
  if (cached) return cached;

  // Busca interna (Supabase)
  const { data: localProduct } = await supabase
    .from("product_catalog")
    .select("id, nome, categoria, unidade_estoque")
    .eq("group_id", groupId)
    .eq("ean", ean)
    .maybeSingle();

  if (localProduct) {
    const identity = extractStockProductIdentity(localProduct.nome);
    const result: BarcodeResult = {
      found: true,
      source: "supabase",
      ean,
      name: localProduct.nome,
      baseProduct: identity.baseProduct,
      brand: identity.brand,
      unit: localProduct.unidade_estoque,
      category: localProduct.categoria,
      productId: localProduct.id,
    };
    eanCache.set(`${groupId}:${ean}`, result);
    return result;
  }

  // Busca secundária em stock_lots (mesmo produto base pode ter múltiplos EANs por marca/tamanho)
  try {
    const { data: lotMatch } = await supabase
      .from("stock_lots")
      .select(
        "marca, nome_original, stock_items!inner(id, group_id, nome, categoria, unidade, product_id)",
      )
      .eq("ean", ean)
      .eq("stock_items.group_id", groupId)
      .limit(1)
      .maybeSingle();

    if (lotMatch) {
      const joined = Array.isArray(lotMatch.stock_items)
        ? lotMatch.stock_items[0]
        : lotMatch.stock_items;
      if (joined) {
        const result: BarcodeResult = {
          found: true,
          source: "supabase",
          ean,
          name: joined.nome,
          baseProduct: joined.nome,
          brand: (lotMatch as { marca?: string | null }).marca ?? null,
          unit: joined.unidade,
          category: joined.categoria,
          productId: joined.product_id ?? undefined,
        };
        eanCache.set(`${groupId}:${ean}`, result);
        return result;
      }
    }
  } catch {
    // Ambientes sem stock_lots.ean continuam usando product_catalog e OpenFoodFacts
  }

  // Busca externa (OpenFoodFacts)
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), OPENFOODFACTS_TIMEOUT_MS);

    const response = await fetch(`https://world.openfoodfacts.org/api/v0/product/${ean}.json`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const data = await response.json();

    if (data.status === 1 && data.product?.product_name) {
      const fullName = data.product.brands
        ? `${data.product.product_name} - ${data.product.brands}`
        : data.product.product_name;
      const explicitBrand =
        typeof data.product.brands === "string" ? data.product.brands.split(",")[0]?.trim() : null;
      const identity = extractStockProductIdentity(data.product.product_name, explicitBrand);

      const result: BarcodeResult = {
        found: true,
        source: "openfoodfacts",
        ean,
        name: fullName,
        baseProduct: identity.baseProduct,
        brand: identity.brand ?? explicitBrand ?? null,
      };
      eanCache.set(`${groupId}:${ean}`, result);
      return result;
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      console.warn("OpenFoodFacts timeout para EAN:", ean);
    } else {
      console.warn("Erro ao consultar OpenFoodFacts:", error);
    }
  }

  const result: BarcodeResult = { found: false, source: "none", ean };
  eanCache.set(`${groupId}:${ean}`, result);
  return result;
};

/**
 * Associa um código EAN a um produto no catálogo. Se o produto não existir, cria um novo.
 *
 * @param groupId - O ID do grupo/estoque atual
 * @param ean - O código de barras a ser associado
 * @param nome - Nome do produto
 * @param unidade - Unidade de estoque (ex: Un, Kg, L)
 * @param categoria - Categoria do produto
 * @returns Promessa contendo o ID do produto no catálogo
 */
export const saveEanMapping = async (
  groupId: string,
  ean: string,
  nome: string,
  unidade: string = "Un",
  categoria: string = "Outros",
): Promise<string> => {
  const identity = extractStockProductIdentity(nome);
  const baseName = identity.baseProduct || nome.trim();

  const { data: catalogCandidates } = await supabase
    .from("product_catalog")
    .select("id, nome, produto_base, ean")
    .eq("group_id", groupId)
    .eq("unidade_estoque", unidade);

  const existing = (catalogCandidates ?? []).find((row) => {
    const rowBase = extractStockProductIdentity(row.produto_base || row.nome).normalizedBaseKey;
    return rowBase === identity.normalizedBaseKey;
  });

  if (existing) {
    await supabase
      .from("product_catalog")
      .update({
        ean: existing.ean ?? ean,
        produto_base: baseName,
      })
      .eq("id", existing.id);

    eanCache.set(`${groupId}:${ean}`, {
      found: true,
      source: "supabase",
      ean,
      name: existing.nome,
      baseProduct: baseName,
      brand: identity.brand,
      productId: existing.id,
      unit: unidade,
    });

    return existing.id;
  }

  const { data: created, error } = await supabase
    .from("product_catalog")
    .insert({
      group_id: groupId,
      nome: baseName,
      marca: null,
      produto_base: baseName,
      categoria,
      ean,
      unidade_estoque: unidade,
      unidade_tipo: "simple",
      porcao_padrao: 1,
      unidade_porcao: "un",
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  eanCache.set(`${groupId}:${ean}`, {
    found: true,
    source: "supabase",
    ean,
    name: baseName,
    baseProduct: baseName,
    brand: identity.brand,
    productId: created.id,
    unit: unidade,
    category: categoria,
  });

  return created.id;
};

/**
 * Verifica se um código EAN está no período de cooldown para evitar leituras duplicadas.
 *
 * @param ean - O código de barras a ser verificado
 * @returns Retorna verdadeiro se o código estiver sob período de cooldown
 */
export const isEanInCooldown = (ean: string): boolean => {
  const last = lastProcessed.get(ean);
  if (!last) return false;
  return Date.now() - last < EAN_COOLDOWN_MS;
};

/**
 * Marca um código EAN como processado registrando o timestamp atual para controle de cooldown.
 *
 * @param ean - O código de barras processado
 */
export const markEanProcessed = (ean: string): void => {
  lastProcessed.set(ean, Date.now());
};
