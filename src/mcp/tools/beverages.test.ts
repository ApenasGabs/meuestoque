import { describe, expect, it, vi } from "vitest";
import { registerBeverageTools } from "./beverages";

type ToolHandler = (
  args: Record<string, unknown>,
  extra: unknown,
) => Promise<{ isError?: boolean; content: Array<{ type: string; text: string }> }>;

const collectTools = (): Map<string, ToolHandler> => {
  const map = new Map<string, ToolHandler>();
  registerBeverageTools({
    registerTool: (name: string, _config: unknown, handler: ToolHandler) => {
      map.set(name, handler);
    },
  });
  return map;
};

const makeRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "11111111-1111-4111-8111-111111111111",
  group_id: "g1",
  created_by: "u1",
  nome: "José Cuervo Ouro",
  marca: "José Cuervo",
  classificacao: "alcoolica",
  tipo_bebida: "tequila",
  teor_alcoolico: 38,
  quantidade: 1,
  volume_ml: 750,
  volume_restante_ml: 750,
  dose_padrao_ml: 50,
  tipo_embalagem: "garrafa_vidro",
  local_armazenamento: "bar_armario",
  estado_termico: "ambiente",
  status: "fechada",
  data_validade: null,
  validade_nao_aplica: true,
  data_abertura: null,
  dias_validade_aberta: null,
  limite_consumo_aberta: null,
  tags: [],
  observacoes: null,
  created_at: "2026-12-20T00:00:00.000Z",
  updated_at: "2026-12-20T00:00:00.000Z",
  ...overrides,
});

const parseResult = (res: { content: Array<{ text: string }> }): Record<string, unknown> =>
  JSON.parse(res.content[0].text) as Record<string, unknown>;

describe("MCP Beverage Tools (Adega)", () => {
  it("finds a bottle named 'José Cuervo Ouro' when searching for 'tequila'", async () => {
    const tools = collectTools();
    const rows = [
      makeRow(),
      makeRow({
        id: "22222222-2222-4222-8222-222222222222",
        nome: "Coca-Cola Original",
        marca: "Coca-Cola",
        classificacao: "nao_alcoolica",
        tipo_bebida: "refrigerante",
        teor_alcoolico: null,
        volume_ml: 2000,
        volume_restante_ml: 2000,
      }),
    ];

    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      then: (resolve: (val: unknown) => void) => resolve({ data: rows, error: null }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn(() => chain) },
      },
    };

    const res = await tools.get("list_beverage_items")!({ search: "tequila" }, extra);
    expect(res.isError).toBeUndefined();
    const payload = parseResult(res);
    const items = payload.items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(1);
    expect(items[0].nome).toBe("José Cuervo Ouro");
    expect(items[0].tipo_bebida).toBe("tequila");
    expect(items[0].teor_alcoolico).toBe(38);
  });

  it("consumes 2 doses (100 ml) of tequila, opening the bottle automatically", async () => {
    const tools = collectTools();
    const existingRow = makeRow();
    let capturedUpdate: Record<string, unknown> | null = null;

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: existingRow, error: null }),
            })),
          })),
        })),
        update: vi.fn((updates: Record<string, unknown>) => {
          capturedUpdate = updates;
          return {
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: { ...existingRow, ...updates },
                    error: null,
                  }),
                })),
              })),
            })),
          };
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

    const res = await tools.get("consume_beverage_item")!(
      { item_id: existingRow.id, doses: 2 },
      extra,
    );

    expect(res.isError).toBeUndefined();
    expect(capturedUpdate).toMatchObject({
      quantidade: 1,
      volume_restante_ml: 650,
      status: "aberta",
    });

    const payload = parseResult(res);
    const consumo = payload.consumo as Record<string, unknown>;
    const item = payload.item as Record<string, unknown>;
    expect(consumo.doses_consumidas).toBe(2);
    expect(consumo.volume_consumido_ml).toBe(100);
    expect(consumo.abriu_automaticamente).toBe(true);
    expect(item.volume_restante_ml).toBe(650);
    expect(item.doses_restantes_unidade).toBe(13);
  });

  it("rejects teor_alcoolico > 0.5 for non-alcoholic beverages in add_beverage_item", async () => {
    const tools = collectTools();
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn() },
      },
    };

    const res = await tools.get("add_beverage_item")!(
      {
        nome: "Suco de Laranja",
        tipo_bebida: "suco",
        teor_alcoolico: 5,
      },
      extra,
    );

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[INVALID_INPUT]");
  });

  it("rejects multiple consumption modes at once in consume_beverage_item", async () => {
    const tools = collectTools();
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn() },
      },
    };

    const res = await tools.get("consume_beverage_item")!(
      {
        item_id: "11111111-1111-4111-8111-111111111111",
        doses: 2,
        volume_ml: 100,
      },
      extra,
    );

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[INVALID_INPUT]");
  });

  it("returns expiring and open-expired beverages in get_beverage_alerts", async () => {
    const tools = collectTools();
    const rows = [
      makeRow({
        id: "11111111-1111-4111-8111-111111111111",
        nome: "Vinho Tinto",
        tipo_bebida: "vinho",
        status: "aberta",
        validade_nao_aplica: false,
        data_validade: "2020-01-01",
      }),
      makeRow({
        id: "22222222-2222-4222-8222-222222222222",
        nome: "Vodka",
        tipo_bebida: "vodka",
        status: "fechada",
        validade_nao_aplica: true,
        data_validade: null,
      }),
    ];

    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({ data: rows, error: null }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn(() => chain) },
      },
    };

    const res = await tools.get("get_beverage_alerts")!({}, extra);
    expect(res.isError).toBeUndefined();
    const payload = parseResult(res);
    expect(payload.total_alertas).toBe(1);
    expect(payload.criticos).toBe(1);
  });

  it("rejects mismatched classificacao and tipo_bebida in add_beverage_item", async () => {
    const tools = collectTools();
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn() },
      },
    };

    const res = await tools.get("add_beverage_item")!(
      {
        nome: "Tequila Fake",
        tipo_bebida: "tequila",
        classificacao: "nao_alcoolica",
      },
      extra,
    );

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[INVALID_INPUT]");
  });

  it("rejects validade_nao_aplica=true combined with data_validade in add_beverage_item", async () => {
    const tools = collectTools();
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn() },
      },
    };

    const res = await tools.get("add_beverage_item")!(
      {
        nome: "Vodka",
        tipo_bebida: "vodka",
        validade_nao_aplica: true,
        data_validade: "2027-01-01",
      },
      extra,
    );

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[INVALID_INPUT]");
  });

  it("syncs volume_restante_ml when updating volume_ml of a sealed bottle and enforces lifecycle invariants", async () => {
    const tools = collectTools();
    const sealedRow = makeRow({ volume_ml: 750, volume_restante_ml: 750, status: "fechada" });
    let capturedUpdate: Record<string, unknown> | null = null;

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: sealedRow, error: null }),
            })),
          })),
        })),
        update: vi.fn((updates: Record<string, unknown>) => {
          capturedUpdate = updates;
          return {
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: { ...sealedRow, ...updates },
                    error: null,
                  }),
                })),
              })),
            })),
          };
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

    const res = await tools.get("update_beverage_item")!(
      { item_id: sealedRow.id, volume_ml: 1000 },
      extra,
    );

    expect(res.isError).toBeUndefined();
    expect(capturedUpdate).toMatchObject({
      volume_ml: 1000,
      volume_restante_ml: 1000,
    });
  });

  it("rejects reopening an already open bottle without dias_validade_aberta in open_beverage_item", async () => {
    const tools = collectTools();
    const openRow = makeRow({
      status: "aberta",
      data_abertura: "2026-12-18T12:00:00.000Z",
    });

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: openRow, error: null }),
            })),
          })),
        })),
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

    const res = await tools.get("open_beverage_item")!({ item_id: openRow.id }, extra);
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[INVALID_INPUT]");
  });

  it("returns graceful empty alerts when public.beverage_items is missing (PGRST205) in get_beverage_alerts", async () => {
    const tools = collectTools();
    const pgrst205Error = {
      code: "PGRST205",
      message: "Could not find the table 'public.beverage_items' in the schema cache",
    };

    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({ data: null, error: pgrst205Error }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn(() => chain) },
      },
    };

    const res = await tools.get("get_beverage_alerts")!({}, extra);
    expect(res.isError).toBeUndefined();
    const payload = parseResult(res);
    expect(payload.total_alertas).toBe(0);
    expect(payload.criticos).toBe(0);
    expect(payload.avisos).toBe(0);
    expect(payload.items).toEqual([]);
    expect(payload.migration_pending).toBe(true);
    expect(payload.aviso).toContain("20261220_02_create_beverage_items.sql");
  });

  it("returns graceful empty list when public.beverage_items is missing (PGRST205) in list_beverage_items", async () => {
    const tools = collectTools();
    const pgrst205Error = {
      code: "PGRST205",
      message: "Could not find the table 'public.beverage_items' in the schema cache",
    };

    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({ data: null, error: pgrst205Error }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn(() => chain) },
      },
    };

    const res = await tools.get("list_beverage_items")!({}, extra);
    expect(res.isError).toBeUndefined();
    const payload = parseResult(res);
    expect(payload.total).toBe(0);
    expect(payload.items).toEqual([]);
    expect(payload.migration_pending).toBe(true);
  });

  it("returns actionable DATABASE_ERROR when public.beverage_items is missing (PGRST205) in add_beverage_item", async () => {
    const tools = collectTools();
    const pgrst205Error = {
      code: "PGRST205",
      message: "Could not find the table 'public.beverage_items' in the schema cache",
    };

    const chain = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: pgrst205Error }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: { from: vi.fn(() => chain) },
      },
    };

    const res = await tools.get("add_beverage_item")!(
      { nome: "José Cuervo", tipo_bebida: "tequila" },
      extra,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[DATABASE_ERROR]");
    expect(res.content[0].text).toContain("20261220_02_create_beverage_items.sql");
  });
});
