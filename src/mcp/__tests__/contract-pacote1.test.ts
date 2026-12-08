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

const collectAll26Tools = (): Map<string, RegisteredTool> => {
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

describe("MCP Pacote 1/3 Contract (Issue #86)", () => {
  it("registers all 27 tools with coherent annotations and clean JSON Schemas", () => {
    const tools = collectAll26Tools();
    expect(tools.size).toBe(27);

    const readOnlyTools = new Set([
      "get_context",
      "get_shopping_list",
      "get_stock_items",
      "get_expiring_items",
      "get_low_stock_items",
      "find_duplicate_stock_items",
      "get_consumption_history",
      "get_spending_summary",
      "get_price_trend",
      "get_purchase_history",
      "get_stock_as_of",
      "list_freezer_items",
      "get_freezer_alerts",
    ]);

    const destructiveTools = new Set([
      "remove_item_from_list",
      "finalize_shopping_list",
      "delete_stock_item",
      "merge_stock_items",
    ]);

    for (const [name, tool] of tools.entries()) {
      expect(tool.config.annotations, `${name} missing annotations`).toBeDefined();
      expect(typeof tool.config.annotations?.readOnlyHint).toBe("boolean");
      expect(typeof tool.config.annotations?.destructiveHint).toBe("boolean");
      expect(typeof tool.config.annotations?.idempotentHint).toBe("boolean");

      if (readOnlyTools.has(name)) {
        expect(tool.config.annotations?.readOnlyHint, `${name} should be readOnlyHint=true`).toBe(
          true,
        );
        expect(
          tool.config.annotations?.destructiveHint,
          `${name} should be destructiveHint=false`,
        ).toBe(false);
      } else {
        expect(tool.config.annotations?.readOnlyHint, `${name} should be readOnlyHint=false`).toBe(
          false,
        );
      }

      if (destructiveTools.has(name)) {
        expect(
          tool.config.annotations?.destructiveHint,
          `${name} should be destructiveHint=true`,
        ).toBe(true);
      }

      const jsonSchema = z.toJSONSchema(tool.config.inputSchema) as {
        properties?: Record<string, { type?: string }>;
      };
      const serialized = JSON.stringify(jsonSchema);
      expect(serialized, `${name} leaked MAX_SAFE_INTEGER`).not.toContain("9007199254740991");
      expect(serialized, `${name} contains oneOf`).not.toContain('"oneOf"');
      expect(serialized, `${name} contains anyOf`).not.toContain('"anyOf"');

      for (const [propName, propSchema] of Object.entries(jsonSchema.properties ?? {})) {
        expect(propSchema.type, `${name}.${propName} missing explicit type`).toBeTruthy();
      }
    }

    const addFreezerSchema = z.toJSONSchema(tools.get("add_freezer_item")!.config.inputSchema) as {
      properties: Record<string, { type?: string; minimum?: number; maximum?: number }>;
    };
    expect(addFreezerSchema.properties.peso_estimado.type).toBe("integer");
    expect(addFreezerSchema.properties.peso_estimado.minimum).toBe(0);
  });

  it("returns isError=true with stable codes on group access denied and ambiguous group", async () => {
    const tools = collectAll26Tools();
    const deniedExtra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn(), rpc: vi.fn() },
      },
    };
    const ambiguousExtra = {
      authInfo: {
        userId: "u1",
        groups: [
          { id: "g1", nome: "Casa" },
          { id: "g2", nome: "Trabalho" },
        ],
        scopes: ["read", "write"],
        supabase: { from: vi.fn(), rpc: vi.fn() },
      },
    };

    for (const toolName of [
      "get_shopping_list",
      "get_stock_items",
      "get_consumption_history",
      "list_freezer_items",
    ]) {
      const denied = await tools.get(toolName)!.handler({ group_id: "other" }, deniedExtra);
      expect(denied.isError, `${toolName} denied should set isError=true`).toBe(true);
      expect(denied.content[0].text).toContain("[GROUP_ACCESS_DENIED]");

      const ambiguous = await tools.get(toolName)!.handler({}, ambiguousExtra);
      expect(ambiguous.isError, `${toolName} ambiguous should set isError=true`).toBe(true);
      expect(ambiguous.content[0].text).toContain("[GROUP_AMBIGUOUS]");
    }
  });

  it("supports dry_run=true in delete_stock_item without mutating the database", async () => {
    const tools = collectAll26Tools();
    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const deleteMock = vi.fn();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: itemId,
                group_id: "g1",
                nome: "Café Torrado",
                categoria: "Bebidas",
                quantidade: 2,
                unidade: "pct",
              },
              error: null,
            }),
          })),
        })),
        delete: deleteMock,
      })),
    };

    const res = await tools.get("delete_stock_item")!.handler(
      { item_id: itemId, dry_run: true },
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read", "write"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    expect(deleteMock).not.toHaveBeenCalled();
    const payload = JSON.parse(res.content[0].text);
    expect(payload.dry_run).toBe(true);
    expect(payload.action).toBe("delete_stock_item");
    expect(payload.would_delete.nome).toBe("Café Torrado");
  });

  it("supports dry_run=true in merge_stock_items without mutating the database", async () => {
    const tools = collectAll26Tools();
    const targetId = "11111111-1111-4111-8111-111111111111";
    const sourceId = "22222222-2222-4222-8222-222222222222";
    const updateMock = vi.fn();
    const deleteMock = vi.fn();
    const insertMock = vi.fn();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [
              {
                id: targetId,
                group_id: "g1",
                nome: "Arroz Integral",
                quantidade: 2,
                quantidade_minima: 1,
                unidade: "kg",
                data_validade_alerta: "2027-06-01",
              },
              {
                id: sourceId,
                group_id: "g1",
                nome: "Arroz Int.",
                quantidade: 3,
                quantidade_minima: 2,
                unidade: "kg",
                data_validade_alerta: "2027-03-01",
              },
            ],
            error: null,
          }),
        })),
        update: updateMock,
        delete: deleteMock,
        insert: insertMock,
      })),
    };

    const res = await tools.get("merge_stock_items")!.handler(
      { target_item_id: targetId, source_item_id: sourceId, dry_run: true },
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read", "write"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    expect(updateMock).not.toHaveBeenCalled();
    expect(deleteMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
    const payload = JSON.parse(res.content[0].text);
    expect(payload.dry_run).toBe(true);
    expect(payload.action).toBe("merge_stock_items");
    expect(payload.target_item.final_quantity).toBe(5);
    expect(payload.target_item.final_min_quantity).toBe(2);
    expect(payload.target_item.earliest_validity).toBe("2027-03-01");
    expect(payload.would_remove_sources).toHaveLength(1);
  });

  it("supports dry_run=true in finalize_shopping_list without calling rpc", async () => {
    const tools = collectAll26Tools();
    const listId = "33333333-3333-4333-8333-333333333333";
    const rpcMock = vi.fn();

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "shopping_lists") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: listId, group_id: "g1", ativa: true },
                  error: null,
                }),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "i1",
                    nome: "Leite",
                    quantidade: "2",
                    categoria: "Laticinios",
                    comprado: true,
                    preco: 12.5,
                  },
                  {
                    id: "i2",
                    nome: "Pão",
                    quantidade: "1",
                    categoria: "Padaria",
                    comprado: false,
                    preco: 8.0,
                  },
                ],
                error: null,
              }),
            })),
          })),
        };
      }),
    };

    const res = await tools.get("finalize_shopping_list")!.handler(
      { list_id: listId, data_compra: "2026-12-08", dry_run: true },
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read", "write"],
          supabase: fakeSupabase,
        },
      },
    );

    expect(res.isError).toBeUndefined();
    expect(rpcMock).not.toHaveBeenCalled();
    const payload = JSON.parse(res.content[0].text);
    expect(payload.dry_run).toBe(true);
    expect(payload.action).toBe("finalize_shopping_list");
    expect(payload.total_bought_items).toBe(1);
    expect(payload.total_estimated_cost).toBe(12.5);
    expect(payload.would_move_to_stock).toHaveLength(1);
    expect(payload.pending_items_not_moved).toHaveLength(1);
  });
});
