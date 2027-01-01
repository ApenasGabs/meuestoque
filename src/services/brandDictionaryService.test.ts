import { describe, expect, it, vi } from "vitest";
import {
  extractProductParts,
  recordDiscoveredBrand,
  syncBrandDictionaryFromSupabase,
  getKnownBrandsCount,
} from "./brandDictionaryService";
import { supabase } from "../lib/supabase";

describe("brandDictionaryService", () => {
  describe("extractProductParts", () => {
    it("deve extrair produto base, marca e tamanho de um item completo", () => {
      const parts = extractProductParts("Feijão Preto Camil Tipo 1 1kg");
      expect(parts.baseProduct).toBe("Feijão Preto");
      expect(parts.brand).toBe("Camil");
      expect(parts.size).toEqual({ value: 1, unit: "kg" });
    });

    it("deve lidar com itens sem marca", () => {
      const parts = extractProductParts("Arroz Branco 5kg");
      expect(parts.baseProduct).toBe("Arroz Branco");
      expect(parts.brand).toBeNull();
      expect(parts.size).toEqual({ value: 5, unit: "kg" });
    });

    it("deve lidar com marcas compostas e acentuadas", () => {
      const parts = extractProductParts("Café 3 Corações 500g");
      expect(parts.baseProduct).toBe("Café");
      expect(parts.brand).toBe("3 Corações");
      expect(parts.size).toEqual({ value: 500, unit: "g" });
    });

    it("deve limpar stop words periféricas", () => {
      const parts = extractProductParts("Óleo de Soja Soya 900ml");
      expect(parts.baseProduct).toBe("Óleo de Soja Soya");
      expect(parts.brand).toBeNull(); // soya não está na lista por padrão
      expect(parts.size).toEqual({ value: 900, unit: "ml" });
    });
  });

  describe("syncBrandDictionaryFromSupabase & recordDiscoveredBrand", () => {
    it("deve registrar nova marca no cache e reconhecê-la posteriormente", async () => {
      const initialParts = extractProductParts("Biscoito Trakinas 120g");
      expect(initialParts.brand).toBeNull();

      // Registra a nova marca descoberta
      await recordDiscoveredBrand("Trakinas");

      const updatedParts = extractProductParts("Biscoito Trakinas 120g");
      expect(updatedParts.brand).toBe("Trakinas");
      expect(updatedParts.baseProduct).toBe("Biscoito");
    });

    it("deve retornar a contagem correta de marcas conhecidas", () => {
      const count = getKnownBrandsCount();
      expect(count).toBeGreaterThan(50);
    });

    it("deve sincronizar marcas ativas do Supabase com sucesso", async () => {
      vi.spyOn(supabase, "from").mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockResolvedValueOnce({
            data: [
              { nome: "Qualitá", nome_normalizado: "qualita" },
              { nome: "Taeq", nome_normalizado: "taeq" },
            ],
            error: null,
          }),
        }),
      } as unknown as ReturnType<typeof supabase.from>);

      await syncBrandDictionaryFromSupabase();

      const parts = extractProductParts("Suco Taeq 1L");
      expect(parts.brand).toBe("Taeq");
    });

    it("não deve quebrar se o Supabase falhar na sincronização", async () => {
      vi.spyOn(supabase, "from").mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockRejectedValueOnce(new Error("Network Error")),
        }),
      } as unknown as ReturnType<typeof supabase.from>);

      await expect(syncBrandDictionaryFromSupabase()).resolves.toBeUndefined();
    });

    it("deve sincronizar aliases a partir de global_brands e resolver nome canonico", async () => {
      vi.spyOn(supabase, "from").mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockResolvedValueOnce({
            data: [
              {
                nome: "3 Corações",
                nome_normalizado: "3 coracoes",
                aliases: ["Tres Coracoes", "3 Coracoes Cafe"],
              },
            ],
            error: null,
          }),
        }),
      } as unknown as ReturnType<typeof supabase.from>);

      await syncBrandDictionaryFromSupabase();

      const parts = extractProductParts("Café Tres Coracoes 500g");
      expect(parts.brand).toBe("Tres Coracoes");
    });
  });

  describe("NFC-e prefix sanitization and new brands", () => {
    it("strips *K* prefix and extracts Rosalito brand from NFC-e item name", () => {
      const parts = extractProductParts("*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg");
      expect(parts.brand?.toLowerCase()).toBe("rosalito");
      expect(parts.baseProduct.toLowerCase()).toContain("feijao");
      expect(parts.baseProduct).not.toContain("*K*");
      expect(parts.baseProduct.toLowerCase()).not.toContain("rosalito");
    });

    it("extracts Namorado brand from Arroz Tipo 1 Namorado 5kg", () => {
      const parts = extractProductParts("Arroz Tipo 1 Namorado 5kg");
      expect(parts.brand?.toLowerCase()).toBe("namorado");
      expect(parts.baseProduct).toBe("Arroz");
    });

    it("extracts Lebre brand from Sal Refinado Lebre 1kg", () => {
      const parts = extractProductParts("Sal Refinado Lebre 1kg");
      expect(parts.brand?.toLowerCase()).toBe("lebre");
      expect(parts.baseProduct).toBe("Sal Refinado");
    });

    it("strips *K* prefix even when attached without whitespace (*K*FEIJAO)", () => {
      const parts = extractProductParts("*K*FEIJAO PRETO TIPO 1 ROSALITO 1Kg");
      expect(parts.brand?.toLowerCase()).toBe("rosalito");
      expect(parts.baseProduct.toLowerCase()).toBe("feijao preto");
      expect(parts.baseProduct).not.toContain("*K*");
    });

    it("strips SCH, TRAD, UN, PCT qualifiers from NFC-e names", () => {
      const parts = extractProductParts("CAFE TRAD SCH 500g");
      expect(parts.baseProduct).not.toContain("TRAD");
      expect(parts.baseProduct).not.toContain("SCH");
    });
  });
});
