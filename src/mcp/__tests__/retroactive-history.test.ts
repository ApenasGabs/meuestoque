import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedContext } from "../auth";
import { registerInsightTools } from "../tools/insights";
import { registerListTools } from "../tools/list";
import { registerStockTools } from "../tools/stock";

type ToolHandler = (
  args: Record<string, unknown>,
  extra: { authInfo?: AuthenticatedContext },
) => Promise<{ isError?: boolean; content: Array<{ type: string; text: string }> }>;

const collectTools = (): Record<string, ToolHandler> => {
  const tools: Record<string, ToolHandler> = {};
  const mockServer = {
    registerTool: (name: string, _config: unknown, handler: ToolHandler) => {
      tools[name] = handler;
    },
  };
  registerInsightTools(mockServer);
  registerListTools(mockServer);
  registerStockTools(mockServer);
  return tools;
};

describe("MCP Retroactive History & updated_by parity (GH #153)", () => {
  it("get_shopping_history returns closed lists enriched with updated_by_name and supports fallback", async () => {
    const tools = collectTools();
    const todayIso = new Date().toISOString();

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [{ id: "user-2", nome: "Gabriel" }],
                error: null,
              }),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: "list-1",
                        ativa: false,
                        finalizada_em: todayIso,
                        closed_purchase_date: todayIso.slice(0, 10),
                        total: 42.9,
                        group_id: "g1",
                        atualizado_em: todayIso,
                        updated_by: "user-2",
                        items: [
                          {
                            id: "item-1",
                            nome: "Pão de Forma",
                            quantidade: "2 un",
                            quantidade_num: 2,
                            unidade: "un",
                            categoria: "Padaria",
                            comprado: true,
                            preco: 25.8,
                            preco_unitario: 12.9,
                            preco_total: 25.8,
                            atualizado_em: todayIso,
                            updated_by: "user-2",
                          },
                          {
                            id: "item-2",
                            nome: "Não comprado",
                            quantidade: "1 un",
                            categoria: "Outros",
                            comprado: false,
                            preco: null,
                          },
                        ],
                      },
                    ],
                    error: null,
                  }),
                })),
              })),
            })),
          })),
        };
      }),
    } as unknown as AuthenticatedContext["supabase"];

    const extra: { authInfo: AuthenticatedContext } = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        authMethod: "api_key",
        supabase: fakeSupabase,
      },
    };

    const res = await tools.get_shopping_history({ search: "Pão" }, extra);
    expect(res.isError).toBeUndefined();
    const payload = JSON.parse(res.content[0].text) as {
      lists: Array<{
        list_id: string;
        updated_by_name: string | null;
        items: Array<{ item_id: string; updated_by_name: string | null }>;
      }>;
    };
    expect(payload.lists).toHaveLength(1);
    expect(payload.lists[0].updated_by_name).toBe("Gabriel");
    expect(payload.lists[0].items).toHaveLength(1);
    expect(payload.lists[0].items[0].item_id).toBe("item-1");
    expect(payload.lists[0].items[0].updated_by_name).toBe("Gabriel");
  });

  it("adjust_closed_list_item validates group access, supports dry_run, and executes RPC", async () => {
    const tools = collectTools();
    const itemId = "33333333-3333-4333-8333-333333333333";
    const listId = "44444444-4444-4444-8444-444444444444";
    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        item_id: itemId,
        list_id: listId,
        new_quantidade_num: 3,
        new_preco_total: 29.7,
        list_total: 80.2,
        updated_by: "user-2",
      },
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [{ id: "user-2", nome: "Gabriel" }],
                error: null,
              }),
            })),
          };
        }
        if (table === "stock_lots") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                limit: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: "lot-1",
                      stock_item_id: "stock-1",
                      quantidade_inicial: 2,
                      quantidade_restante: 2,
                    },
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { quantidade: 5 },
                  error: null,
                }),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: itemId,
                  list_id: listId,
                  nome: "Leite",
                  quantidade: "2 un",
                  quantidade_num: 2,
                  unidade: "un",
                  comprado: true,
                  preco: 19.8,
                  preco_unitario: 9.9,
                  preco_total: 19.8,
                  pack_size: null,
                  shopping_lists: {
                    id: listId,
                    group_id: "g1",
                    status: "closed",
                    ativa: false,
                    total: 70.3,
                  },
                },
                error: null,
              }),
            })),
          })),
        };
      }),
    } as unknown as AuthenticatedContext["supabase"];

    const extra: { authInfo: AuthenticatedContext } = {
      authInfo: {
        userId: "user-2",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        authMethod: "api_key",
        supabase: fakeSupabase,
      },
    };

    const invalidInputRes = await tools.adjust_closed_list_item({ item_id: itemId }, extra);
    expect(invalidInputRes.isError).toBe(true);
    expect(invalidInputRes.content[0].text).toContain("[INVALID_INPUT]");

    const dryRunRes = await tools.adjust_closed_list_item(
      { item_id: itemId, quantidade_num: 3, preco_total: 29.7, dry_run: true },
      extra,
    );
    expect(dryRunRes.isError).toBeUndefined();
    const dryPayload = JSON.parse(dryRunRes.content[0].text) as {
      dry_run: boolean;
      stockQuantityDelta: number;
      projectedListTotal: number;
    };
    expect(dryPayload.dry_run).toBe(true);
    expect(dryPayload.stockQuantityDelta).toBe(1);
    expect(dryPayload.projectedListTotal).toBe(80.2);
    expect(rpcMock).not.toHaveBeenCalled();

    const execRes = await tools.adjust_closed_list_item(
      { item_id: itemId, quantidade_num: 3, preco_total: 29.7, observacao: "Correção" },
      extra,
    );
    expect(execRes.isError).toBeUndefined();
    expect(rpcMock).toHaveBeenCalledWith("rpc_adjust_closed_list_item", {
      p_item_id: itemId,
      p_quantidade_num: 3,
      p_preco_unitario: null,
      p_preco_total: 29.7,
      p_clear_price: false,
      p_observacao: "Correção",
    });
    const execPayload = JSON.parse(execRes.content[0].text) as {
      list_total: number;
      updated_by_name: string;
    };
    expect(execPayload.list_total).toBe(80.2);
    expect(execPayload.updated_by_name).toBe("Gabriel");
  });

  it("add_item_to_closed_list infers destination, applies percentage discount, supports dry_run and calls RPC", async () => {
    const tools = collectTools();
    const listId = "55555555-5555-4555-8555-555555555555";
    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        item_id: "new-item-1",
        list_id: listId,
        destino_estoque: "beverage",
        beverage_item_id: "bev-1",
        preco_total: 40,
        desconto: 10,
        list_total: 140,
        updated_by: "user-2",
      },
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [{ id: "user-2", nome: "Gabriel" }],
                error: null,
              }),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: listId,
                  group_id: "g1",
                  status: "closed",
                  ativa: false,
                  total: 100,
                  closed_purchase_date: "2026-12-30",
                },
                error: null,
              }),
            })),
          })),
        };
      }),
    } as unknown as AuthenticatedContext["supabase"];

    const extra: { authInfo: AuthenticatedContext } = {
      authInfo: {
        userId: "user-2",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        authMethod: "api_key",
        supabase: fakeSupabase,
      },
    };

    const dryRes = await tools.add_item_to_closed_list(
      {
        list_id: listId,
        nome: "Vinho Tinto",
        categoria: "Adega",
        preco_total: 50,
        desconto_percentual: 20,
        dry_run: true,
      },
      extra,
    );
    expect(dryRes.isError).toBeUndefined();
    const dryPayload = JSON.parse(dryRes.content[0].text) as {
      dry_run: boolean;
      destino_estoque: string;
      desconto: number;
      net_total: number;
      projected_list_total: number;
    };
    expect(dryPayload.dry_run).toBe(true);
    expect(dryPayload.destino_estoque).toBe("beverage");
    expect(dryPayload.desconto).toBe(10);
    expect(dryPayload.net_total).toBe(40);
    expect(dryPayload.projected_list_total).toBe(140);
    expect(rpcMock).not.toHaveBeenCalled();

    const execRes = await tools.add_item_to_closed_list(
      {
        list_id: listId,
        nome: "Vinho Tinto",
        categoria: "Adega",
        preco_total: 50,
        desconto_percentual: 20,
      },
      extra,
    );
    expect(execRes.isError).toBeUndefined();
    expect(rpcMock).toHaveBeenCalledWith(
      "rpc_add_item_to_closed_list",
      expect.objectContaining({
        p_list_id: listId,
        p_nome: "Vinho Tinto",
        p_categoria: "Adega",
        p_destino_estoque: "beverage",
        p_preco_total: 50,
        p_desconto: 10,
      }),
    );
  });

  it("mark_item_as_bought recomposes gross price from currentPrice + currentDiscount when preco is omitted", async () => {
    const tools = collectTools();
    const itemId = "66666666-6666-4666-8666-666666666666";
    const listId = "77777777-7777-4777-8777-777777777777";
    let storedPrice = 15;
    let storedDiscount = 5;
    const updatePayloads: Array<Record<string, unknown>> = [];

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table !== "items") {
          throw new Error(`Unexpected table ${table}`);
        }
        return {
          select: vi.fn((cols: string) => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockImplementation(async () => {
                if (cols.includes("shopping_lists")) {
                  return {
                    data: {
                      id: itemId,
                      list_id: listId,
                      shopping_lists: { group_id: "g1" },
                    },
                    error: null,
                  };
                }
                return {
                  data: {
                    preco: storedPrice,
                    preco_total: storedPrice,
                    desconto: storedDiscount,
                  },
                  error: null,
                };
              }),
            })),
          })),
          update: vi.fn((payload: Record<string, unknown>) => {
            updatePayloads.push(payload);
            if (typeof payload.preco_total === "number") {
              storedPrice = payload.preco_total;
            }
            if (typeof payload.desconto === "number") {
              storedDiscount = payload.desconto;
            }
            return {
              eq: vi.fn().mockResolvedValue({ error: null }),
            };
          }),
        };
      }),
    } as unknown as AuthenticatedContext["supabase"];

    const extra: { authInfo: AuthenticatedContext } = {
      authInfo: {
        userId: "user-2",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        authMethod: "api_key",
        supabase: fakeSupabase,
      },
    };

    // Re-applying the same discount (5 on gross 20 = net 15) must stay idempotent at 15
    const sameDiscountRes = await tools.mark_item_as_bought(
      { item_id: itemId, desconto: 5 },
      extra,
    );
    expect(sameDiscountRes.isError).toBeUndefined();
    expect(updatePayloads.at(-1)).toMatchObject({
      comprado: true,
      preco: 15,
      preco_total: 15,
      desconto: 5,
    });

    // Updating discount from 5 to 18 (within gross 20) yields net 2
    const higherDiscountRes = await tools.mark_item_as_bought(
      { item_id: itemId, desconto: 18 },
      extra,
    );
    expect(higherDiscountRes.isError).toBeUndefined();
    expect(updatePayloads.at(-1)).toMatchObject({
      comprado: true,
      preco: 2,
      preco_total: 2,
      desconto: 18,
    });

    // Rejects discount above gross price (20)
    const excessiveDiscountRes = await tools.mark_item_as_bought(
      { item_id: itemId, desconto: 21 },
      extra,
    );
    expect(excessiveDiscountRes.isError).toBe(true);
    expect(excessiveDiscountRes.content[0].text).toContain("[INVALID_INPUT]");
  });

  it("get_stock_items exposes updated_by_name when compact=false and item has updated_by", async () => {
    const tools = collectTools();
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [{ id: "user-2", nome: "Gabriel" }],
                error: null,
              }),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              is: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "stock-1",
                    nome: "Arroz",
                    categoria: "Grãos",
                    quantidade: 2,
                    unidade: "Kg",
                    atualizado_em: "2026-12-30T10:00:00Z",
                    updated_by: "user-2",
                  },
                ],
                error: null,
              }),
            })),
          })),
        };
      }),
    } as unknown as AuthenticatedContext["supabase"];

    const extra: { authInfo: AuthenticatedContext } = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        authMethod: "api_key",
        supabase: fakeSupabase,
      },
    };

    const res = await tools.get_stock_items({ compact: false }, extra);
    const payload = JSON.parse(res.content[0].text) as {
      items: Array<{ id: string; updated_by_name?: string | null }>;
    };
    expect(payload.items[0].updated_by_name).toBe("Gabriel");
  });
});
