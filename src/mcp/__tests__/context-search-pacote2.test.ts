import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { registerContextTools } from "../tools/contextTools";
import { registerFreezerTools } from "../tools/freezer";
import { registerInsightTools } from "../tools/insights";
import { registerListTools } from "../tools/list";
import { registerStockTools } from "../tools/stock";

interface RegisteredTool {
  name: string;
  config: {
    title?: string;
    description?: string;
    inputSchema: z.ZodType;
    annotations?: {
      readOnlyHint?: boolean;
      destructiveHint?: boolean;
      idempotentHint?: boolean;
    };
  };
  handler: (
    args: Record<string, unknown>,
    extra: unknown,
  ) => Promise<{ isError?: boolean; content: Array<{ type: string; text: string }> }>;
}

const collectAllTools = (): Map<string, RegisteredTool> => {
  const map = new Map<string, RegisteredTool>();
  const mockServer = {
    registerTool: (
      name: string,
      config: RegisteredTool["config"],
      handler: RegisteredTool["handler"],
    ) => {
      map.set(name, { name, config, handler });
    },
  };

  registerContextTools(mockServer);
  registerListTools(mockServer);
  registerStockTools(mockServer);
  registerInsightTools(mockServer);
  registerFreezerTools(mockServer);
  return map;
};

describe("MCP Pacote 2/3 — Context, Search, Pagination & Compact Mode (Issue #87)", () => {
  it("get_stock_items supports accent-insensitive search, pagination, and compact default", async () => {
    const tools = collectAllTools();
    const rows = [
      {
        id: "i1",
        nome: "Feijão Carioca",
        categoria: "Grãos",
        quantidade: 3,
        quantidade_minima: 1,
        unidade: "Kg",
        data_compra: "2026-12-01",
        data_validade: "2027-06-01",
        data_validade_alerta: "2027-06-01",
        auto_adicionar_lista: true,
        validade_nao_aplica: false,
      },
      {
        id: "i2",
        nome: "Feijão Preto",
        categoria: "Grãos",
        quantidade: 2,
        quantidade_minima: 1,
        unidade: "Kg",
        data_compra: "2026-12-02",
        data_validade: "2027-07-01",
        data_validade_alerta: "2027-07-01",
        auto_adicionar_lista: false,
        validade_nao_aplica: false,
      },
      {
        id: "i3",
        nome: "Arroz Branco",
        categoria: "Grãos",
        quantidade: 5,
        quantidade_minima: 2,
        unidade: "Kg",
        data_compra: "2026-12-03",
        data_validade: "2027-08-01",
        data_validade_alerta: "2027-08-01",
        auto_adicionar_lista: false,
        validade_nao_aplica: false,
      },
    ];

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockResolvedValue({ data: rows, error: null }),
      })),
    };
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const page1 = await tools.get("get_stock_items")!.handler(
      { search: "feijao", limit: 1, offset: 0 },
      extra,
    );
    const parsedPage1 = JSON.parse(page1.content[0].text);
    expect(parsedPage1.total).toBe(2);
    expect(parsedPage1.limit).toBe(1);
    expect(parsedPage1.offset).toBe(0);
    expect(parsedPage1.has_more).toBe(true);
    expect(parsedPage1.items).toEqual([
      {
        id: "i1",
        nome: "Feijão Carioca",
        categoria: "Grãos",
        quantidade: 3,
        unidade: "Kg",
        data_validade_alerta: "2027-06-01",
      },
    ]);
    expect(parsedPage1.items[0].data_compra).toBeUndefined();

    const fullRes = await tools.get("get_stock_items")!.handler(
      { search: "feijao", limit: 1, offset: 1, compact: false },
      extra,
    );
    const parsedFull = JSON.parse(fullRes.content[0].text);
    expect(parsedFull.has_more).toBe(false);
    expect(parsedFull.items[0].data_compra).toBe("2026-12-02");
  });

  it("get_purchase_history and get_consumption_history support search, pagination, and compact", async () => {
    const tools = collectAllTools();

    const lotsData = [
      {
        id: "l1",
        data_compra: "2026-12-01",
        quantidade_inicial: 4,
        quantidade_restante: 2,
        unidade: "Kg",
        custo_unitario: 10,
        custo_total: 40,
        data_validade: "2027-01-01",
        stock_items: { id: "i1", nome: "Açúcar Cristal", categoria: "Mercearia", group_id: "g1" },
      },
      {
        id: "l2",
        data_compra: "2026-12-02",
        quantidade_inicial: 2,
        quantidade_restante: 2,
        unidade: "Kg",
        custo_unitario: 12,
        custo_total: 24,
        data_validade: "2027-02-01",
        stock_items: { id: "i2", nome: "Café Torrado", categoria: "Bebidas", group_id: "g1" },
      },
    ];
    const consumptionData = [
      {
        criado_em: "2026-12-03T10:00:00Z",
        quantidade: 1,
        tipo: "consumo",
        stock_items: { nome: "Açúcar Cristal", unidade: "Kg", group_id: "g1" },
      },
      {
        criado_em: "2026-12-04T10:00:00Z",
        quantidade: 1,
        tipo: "saida",
        stock_items: { nome: "Café Torrado", unidade: "Kg", group_id: "g1" },
      },
    ];

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_lots") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                gte: vi.fn(() => ({
                  order: vi.fn(() => ({
                    limit: vi.fn().mockResolvedValue({ data: lotsData, error: null }),
                  })),
                })),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              in: vi.fn(() => ({
                gte: vi.fn(() => ({
                  order: vi.fn(() => ({
                    limit: vi.fn().mockResolvedValue({ data: consumptionData, error: null }),
                  })),
                })),
              })),
            })),
          })),
        };
      }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const purchaseRes = await tools.get("get_purchase_history")!.handler(
      { search: "acucar", limit: 10, offset: 0 },
      extra,
    );
    const parsedPurchase = JSON.parse(purchaseRes.content[0].text);
    expect(parsedPurchase.total).toBe(1);
    expect(parsedPurchase.has_more).toBe(false);
    expect(parsedPurchase.items[0]).toEqual({
      nome: "Açúcar Cristal",
      data_compra: "2026-12-01",
      quantidade_inicial: 4,
      unidade: "Kg",
      custo_total: 40,
    });

    const consRes = await tools.get("get_consumption_history")!.handler(
      { search: "acucar", compact: false },
      extra,
    );
    const parsedCons = JSON.parse(consRes.content[0].text);
    expect(parsedCons.total).toBe(1);
    expect(parsedCons.items[0].tipo).toBe("consumo");
  });

  it("get_stock_as_of and find_duplicate_stock_items support search, pagination, and compact", async () => {
    const tools = collectAllTools();
    const rpcMock = vi.fn().mockResolvedValue({
      data: [
        {
          stock_item_id: "i1",
          nome: "Maçã Gala",
          categoria: "Hortifruti",
          unidade: "Kg",
          quantidade_as_of: 3,
          custo_unitario_medio_ref: 8,
          valor_estimado_as_of: 24,
          ultimo_movimento_em: "2026-12-01T10:00:00Z",
          total_movimentos: 2,
        },
        {
          stock_item_id: "i2",
          nome: "Banana Prata",
          categoria: "Hortifruti",
          unidade: "Kg",
          quantidade_as_of: 2,
          custo_unitario_medio_ref: 6,
          valor_estimado_as_of: 12,
          ultimo_movimento_em: "2026-12-01T10:00:00Z",
          total_movimentos: 1,
        },
      ],
      error: null,
    });

    const dupItems = [
      { id: "d1", nome: "Leite Integral", categoria: "Laticínios", quantidade: 4, unidade: "L" },
      { id: "d2", nome: "leite int", categoria: "Laticínios", quantidade: 2, unidade: "L" },
      { id: "d3", nome: "Sabão em Pó", categoria: "Limpeza", quantidade: 1, unidade: "Kg" },
      { id: "d4", nome: "sabao po", categoria: "Limpeza", quantidade: 2, unidade: "Kg" },
    ];

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockResolvedValue({ data: dupItems, error: null }),
      })),
    };
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const asOfRes = await tools.get("get_stock_as_of")!.handler(
      { as_of: "2026-12-05", search: "maca", limit: 5, offset: 0 },
      extra,
    );
    const parsedAsOf = JSON.parse(asOfRes.content[0].text);
    expect(parsedAsOf.total).toBe(1);
    expect(parsedAsOf.limit).toBe(5);
    expect(parsedAsOf.offset).toBe(0);
    expect(parsedAsOf.has_more).toBe(false);
    expect(parsedAsOf.itens[0]).toEqual({
      stock_item_id: "i1",
      nome: "Maçã Gala",
      unidade: "Kg",
      quantidade_as_of: 3,
      valor_estimado_as_of: 24,
    });

    const dupRes = await tools.get("find_duplicate_stock_items")!.handler(
      { search: "sabao", limit: 1, offset: 0 },
      extra,
    );
    const parsedDup = JSON.parse(dupRes.content[0].text);
    expect(parsedDup.total).toBe(1);
    expect(parsedDup.has_more).toBe(false);
    expect(parsedDup.duplicados[0].itens[0]).toEqual({
      id: "d3",
      nome: "Sabão em Pó",
      quantidade: 1,
      unidade: "Kg",
    });
    expect(parsedDup.duplicados[0].itens[0].categoria).toBeUndefined();
  });

  it("get_context returns groups, stock categories/units, and domain enums safely", async () => {
    const tools = collectAllTools();
    const contextTool = tools.get("get_context")!;
    expect(contextTool.config.annotations?.readOnlyHint).toBe(true);

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({
          data: [
            { categoria: "Grãos", unidade: "Kg" },
            { categoria: "Bebidas", unidade: "L" },
            { categoria: "grãos", unidade: "kg" },
          ],
          error: null,
        }),
      })),
    };

    const multiGroupExtra = {
      authInfo: {
        userId: "u1",
        groups: [
          { id: "g1", nome: "Casa" },
          { id: "g2", nome: "Escritório" },
        ],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    // Omitting group_id with multiple groups does not fail; lists accessible groups
    const discoveryRes = await contextTool.handler({}, multiGroupExtra);
    expect(discoveryRes.isError).toBeUndefined();
    const parsedDiscovery = JSON.parse(discoveryRes.content[0].text);
    expect(parsedDiscovery.grupos_acessiveis).toHaveLength(2);
    expect(parsedDiscovery.grupo_ativo_id).toBeNull();
    expect(parsedDiscovery.unidades_estoque).toContain("Kg");
    expect(parsedDiscovery.freezer.categorias.length).toBeGreaterThan(0);
    expect(parsedDiscovery.freezer.compartimentos.length).toBeGreaterThan(0);

    // Passing valid group_id loads categories and units for that group
    const scopedRes = await contextTool.handler({ group_id: "casa" }, multiGroupExtra);
    const parsedScoped = JSON.parse(scopedRes.content[0].text);
    expect(parsedScoped.grupo_ativo_id).toBe("g1");
    expect(parsedScoped.grupo_ativo_nome).toBe("Casa");
    expect(parsedScoped.categorias_estoque).toEqual(["Bebidas", "Grãos"]);
    expect(parsedScoped.unidades_usadas).toEqual(["Kg", "L"]);

    // Passing unauthorized group_id returns GROUP_ACCESS_DENIED
    const deniedRes = await contextTool.handler({ group_id: "other-group" }, multiGroupExtra);
    expect(deniedRes.isError).toBe(true);
    expect(deniedRes.content[0].text).toContain("[GROUP_ACCESS_DENIED]");
  });

  it("get_shopping_list returns list_id even when items are empty", async () => {
    const tools = collectAllTools();
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "shopping_lists") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: "list-123" }, error: null }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const res = await tools.get("get_shopping_list")!.handler({}, extra);
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed).toEqual({
      group_id: "g1",
      group_name: "Casa",
      list_id: "list-123",
      items: [],
    });
  });

  it("get_spending_summary returns currency, echoed period, total_geral, and total_compras", async () => {
    const tools = collectAllTools();
    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockResolvedValue({
          data: [
            { custo_total: 45.5, stock_items: { categoria: "Grãos", group_id: "g1" } },
            { custo_total: 14.5, stock_items: { categoria: "Bebidas", group_id: "g1" } },
          ],
          error: null,
        }),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const res = await tools.get("get_spending_summary")!.handler(
      { de: "2026-12-01", ate: "2026-12-31" },
      extra,
    );
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed).toEqual({
      moeda: "BRL",
      periodo: { de: "2026-12-01", ate: "2026-12-31" },
      total_geral: 60,
      total_compras: 2,
      por_categoria: {
        Grãos: { total_gasto: 45.5, num_compras: 1 },
        Bebidas: { total_gasto: 14.5, num_compras: 1 },
      },
    });
  });

  it("clarifies tool descriptions and restricts update_freezer_item_status from starting thaw on frozen items", async () => {
    const tools = collectAllTools();
    for (const toolName of ["consume_stock_item", "set_stock_quantity", "update_stock_item"]) {
      const desc = tools.get(toolName)!.config.description ?? "";
      expect(desc).toContain("Use quando:");
      expect(desc).toContain("Não use quando:");
    }

    const thawDesc = tools.get("start_freezer_thaw")!.config.description ?? "";
    const statusDesc = tools.get("update_freezer_item_status")!.config.description ?? "";
    expect(thawDesc).toContain("Use quando:");
    expect(statusDesc).toContain("start_freezer_thaw");

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: "f1",
            group_id: "g1",
            created_by: "u1",
            nome: "Frango",
            origem: "caseiro",
            categoria_freezer: "carnes_aves_peixes",
            tags: [],
            data_congelamento: "2026-12-01",
            validade_congelado: "2027-03-01",
            dias_validade_descongelado: 2,
            sugestao_automatica_validade: true,
            quantidade: 1,
            unidade: "pote",
            porcoes_por_recipiente: 2,
            peso_estimado: 500,
            tipo_embalagem: "pote_plastico",
            compartimento: "gaveta_meio_1",
            status: "congelado",
            data_inicio_descongelamento: null,
            limite_consumo_descongelado: null,
            metodo_descongelamento: "geladeira_lento",
            observacoes: null,
            created_at: "2026-12-01T10:00:00Z",
            updated_at: "2026-12-01T10:00:00Z",
          },
          error: null,
        }),
      })),
    };
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const res = await tools.get("update_freezer_item_status")!.handler(
      { item_id: "99240b13-7904-4f19-9784-60db8893834c", status: "descongelando" },
      extra,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[INVALID_INPUT]");
    expect(res.content[0].text).toContain("start_freezer_thaw");
  });

  it("get_context returns generic DATABASE_ERROR without leaking raw database error details", async () => {
    const tools = collectAllTools();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({
          data: null,
          error: { code: "42P01", message: "relation stock_items does not exist" },
        }),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const res = await tools.get("get_context")!.handler({}, extra);
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[DATABASE_ERROR]");
    expect(res.content[0].text).toContain("Falha ao carregar contexto do estoque.");
    expect(res.content[0].text).not.toContain("42P01");
    expect(res.content[0].text).not.toContain("relation stock_items");
    expect(errorSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
  });

  it("get_purchase_history and get_consumption_history paginate and search beyond 500 rows", async () => {
    const tools = collectAllTools();

    const totalRows = 1005;
    const lotsDataset = Array.from({ length: totalRows }, (_, index) => ({
      id: `lot-${index}`,
      data_compra: "2026-12-01",
      quantidade_inicial: 1,
      quantidade_restante: 1,
      unidade: "Un",
      custo_unitario: 5,
      custo_total: 5,
      data_validade: "2027-01-01",
      stock_items: {
        id: `item-${index}`,
        nome: index === 502 ? "Azeite Extra Virgem Especial" : `Produto Lote ${index}`,
        categoria: "Mercearia",
        group_id: "g1",
      },
    }));

    const consumptionDataset = Array.from({ length: totalRows }, (_, index) => ({
      criado_em: "2026-12-01T10:00:00Z",
      quantidade: 1,
      tipo: "consumo",
      stock_items: {
        nome: index === 1003 ? "Vinagre Balsâmico Raro" : `Item Consumo ${index}`,
        unidade: "Un",
        group_id: "g1",
      },
    }));

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_lots") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                gte: vi.fn(() => ({
                  order: vi.fn(() => ({
                    range: vi.fn((from: number, to: number) =>
                      Promise.resolve({ data: lotsDataset.slice(from, to + 1), error: null }),
                    ),
                  })),
                })),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              in: vi.fn(() => ({
                gte: vi.fn(() => ({
                  order: vi.fn(() => ({
                    range: vi.fn((from: number, to: number) =>
                      Promise.resolve({ data: consumptionDataset.slice(from, to + 1), error: null }),
                    ),
                  })),
                })),
              })),
            })),
          })),
        };
      }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const purchaseOffset500 = await tools.get("get_purchase_history")!.handler(
      { offset: 500, limit: 10 },
      extra,
    );
    const parsedPurchasePage = JSON.parse(purchaseOffset500.content[0].text);
    expect(parsedPurchasePage.total).toBe(totalRows);
    expect(parsedPurchasePage.offset).toBe(500);
    expect(parsedPurchasePage.has_more).toBe(true);
    expect(parsedPurchasePage.items).toHaveLength(10);

    const purchaseSearchBeyond500 = await tools.get("get_purchase_history")!.handler(
      { search: "azeite extra virgem" },
      extra,
    );
    const parsedPurchaseSearch = JSON.parse(purchaseSearchBeyond500.content[0].text);
    expect(parsedPurchaseSearch.total).toBe(1);
    expect(parsedPurchaseSearch.items[0].nome).toBe("Azeite Extra Virgem Especial");

    const consOffset500 = await tools.get("get_consumption_history")!.handler(
      { offset: 500, limit: 10 },
      extra,
    );
    const parsedConsPage = JSON.parse(consOffset500.content[0].text);
    expect(parsedConsPage.total).toBe(totalRows);
    expect(parsedConsPage.offset).toBe(500);
    expect(parsedConsPage.has_more).toBe(true);
    expect(parsedConsPage.items).toHaveLength(10);

    const consSearchBeyond1000 = await tools.get("get_consumption_history")!.handler(
      { search: "balsamico raro" },
      extra,
    );
    const parsedConsSearch = JSON.parse(consSearchBeyond1000.content[0].text);
    expect(parsedConsSearch.total).toBe(1);
    expect(parsedConsSearch.items[0].nome).toBe("Vinagre Balsâmico Raro");
  });

  it("get_shopping_list retorna urgente nos itens e add_item_to_list aceita urgente com default false (Issue #121)", async () => {
    const tools = collectAllTools();
    const listItems = [
      {
        id: "item-1",
        nome: "Leite Integral",
        quantidade: "2 L",
        categoria: "Laticínios",
        comprado: false,
        preco: 10.5,
        urgente: true,
      },
      {
        id: "item-2",
        nome: "Pão Francês",
        quantidade: "6 un",
        categoria: "Padaria",
        comprado: false,
        preco: null,
        urgente: false,
      },
    ];
    const insertPayloads: Array<Record<string, unknown>> = [];

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "shopping_lists") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: "list-1" }, error: null }),
          };
        }
        if (table === "items") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({ data: listItems, error: null }),
            insert: vi.fn((payload: Record<string, unknown>) => {
              insertPayloads.push(payload);
              return Promise.resolve({ error: null });
            }),
          };
        }
        return {};
      }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const listResponse = await tools.get("get_shopping_list")!.handler({}, extra);
    const parsedList = JSON.parse(listResponse.content[0].text);
    expect(parsedList.items).toEqual(listItems);
    expect(parsedList.items[0].urgente).toBe(true);
    expect(parsedList.items[1].urgente).toBe(false);

    const addDefault = await tools.get("add_item_to_list")!.handler(
      { nome: "Café", quantidade: "1 un", categoria: "Mercearia" },
      extra,
    );
    expect(addDefault.isError).toBeUndefined();

    const addUrgent = await tools.get("add_item_to_list")!.handler(
      { nome: "Remédio", quantidade: "1 cx", categoria: "Farmácia", urgente: true },
      extra,
    );
    expect(addUrgent.isError).toBeUndefined();

    expect(insertPayloads[0].urgente).toBe(false);
    expect(insertPayloads[1].urgente).toBe(true);
  });
});
