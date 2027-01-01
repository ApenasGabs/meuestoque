import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveProductByEan, saveEanMapping } from "./barcodeService";
import { supabase } from "./supabase";

describe("barcodeService (matching por produto base e EAN por lote)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("saveEanMapping associa EAN ao produto base sem marca preservando variantes", async () => {
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn().mockReturnValue({ eq: updateEqMock });

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "product_catalog") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "cat-arroz-tipo1",
                    nome: "Arroz Tipo 1",
                    produto_base: "Arroz Tipo 1",
                    ean: null,
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: updateMock,
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const productId = await saveEanMapping(
      "group-1",
      "7896006711111",
      "Arroz Tipo 1 Camil 5kg",
      "Kg",
      "Grãos",
    );

    expect(productId).toBe("cat-arroz-tipo1");
    expect(updateMock).toHaveBeenCalledWith({
      ean: "7896006711111",
      produto_base: "Arroz Tipo 1",
    });
  });

  it("resolveProductByEan encontra produto via stock_lots.ean quando há múltiplas marcas para o mesmo produto base", async () => {
    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "product_catalog") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "stock_lots") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      marca: "Namorado",
                      nome_original: "Arroz Tipo 1 Namorado 5kg",
                      stock_items: {
                        id: "si-1",
                        group_id: "group-1",
                        nome: "Arroz Tipo 1",
                        categoria: "Grãos",
                        unidade: "Kg",
                        product_id: "cat-arroz-tipo1",
                      },
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const result = await resolveProductByEan("7896006722222", "group-1");

    expect(result.found).toBe(true);
    expect(result.source).toBe("supabase");
    expect(result.name).toBe("Arroz Tipo 1");
    expect(result.brand).toBe("Namorado");
    expect(result.productId).toBe("cat-arroz-tipo1");
  });
});
