import { describe, expect, it, vi } from "vitest";
import { computeExpiryWindowCutoff } from "../../utils/stockStatus";
import { type AuthenticatedContext } from "../auth";
import { fetchUserExpiryAlertPreferences } from "../preferences";
import { registerBeverageTools } from "../tools/beverages";
import { registerContextTools } from "../tools/contextTools";
import { registerFreezerTools } from "../tools/freezer";
import { registerStockTools } from "../tools/stock";

interface RegisteredTool {
  name: string;
  handler: (
    args: Record<string, unknown>,
    extra: unknown,
  ) => Promise<{ isError?: boolean; content: Array<{ type: string; text: string }> }>;
}

const collectAlertTools = (): Map<string, RegisteredTool> => {
  const map = new Map<string, RegisteredTool>();
  const mockServer = {
    registerTool: (
      name: string,
      _config: unknown,
      handler: RegisteredTool["handler"],
    ) => {
      map.set(name, { name, handler });
    },
  };

  registerContextTools(mockServer);
  registerStockTools(mockServer);
  registerFreezerTools(mockServer);
  registerBeverageTools(mockServer);
  return map;
};

describe("MCP Expiry Alert Preferences (GH #152)", () => {
  it("get_context retorna preferencias_alerta configuradas e faz fallback para 7 dias quando coluna nao existe", async () => {
    const tools = collectAlertTools();
    const getContext = tools.get("get_context")!;

    const configuredSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({
              data: [
                {
                  last_seen_mcp_version: "1.48.2",
                  expiry_alert_days: 12,
                  expiry_alert_hours: 36,
                },
              ],
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }),
    };

    const res = await getContext.handler(
      {},
      {
        authInfo: {
          userId: "user-1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase: configuredSupabase,
        },
      },
    );
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.preferencias_alerta).toEqual({
      dias_antecedencia: 12,
      horas_antecedencia: 36,
    });

    const missingColumnSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn((cols: string) => ({
              eq: vi.fn().mockResolvedValue(
                cols.includes("expiry_alert_days")
                  ? {
                      data: null,
                      error: { code: "42703", message: "column expiry_alert_days does not exist" },
                    }
                  : { data: [{ last_seen_mcp_version: "1.48.2" }], error: null },
              ),
            })),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }),
    };

    const fallbackRes = await getContext.handler(
      {},
      {
        authInfo: {
          userId: "user-1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase: missingColumnSupabase,
        },
      },
    );
    const fallbackParsed = JSON.parse(fallbackRes.content[0].text);
    expect(fallbackParsed.preferencias_alerta).toEqual({
      dias_antecedencia: 7,
      horas_antecedencia: null,
    });
  });

  it("get_stock_items e get_expiring_items usam preferencia configurada quando dias omitido e respeitam override", async () => {
    const tools = collectAlertTools();
    const lteStockCalls: Array<[string, string]> = [];
    const gtStockCalls: Array<[string, number]> = [];

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { expiry_alert_days: 14, expiry_alert_hours: 12 },
                error: null,
              }),
            }),
          };
        }

        const chain = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          gt: vi.fn((col: string, val: number) => {
            gtStockCalls.push([col, val]);
            return chain;
          }),
          lte: vi.fn((col: string, val: string) => {
            lteStockCalls.push([col, val]);
            return chain;
          }),
          is: vi.fn().mockResolvedValue({
            data: [
              {
                id: "i1",
                nome: "Leite",
                quantidade: 1,
                data_validade_alerta: lteStockCalls[lteStockCalls.length - 1]?.[1] ?? "2026-12-20",
              },
            ],
            error: null,
          }),
          order: vi.fn().mockResolvedValue({
            data: [{ id: "i1", nome: "Leite", quantidade: 1, data_validade_alerta: "2026-12-20" }],
            error: null,
          }),
        };

        return chain;
      }),
    };

    const extra = {
      authInfo: {
        userId: "user-1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const expected14 = computeExpiryWindowCutoff({ days: 14, hours: 12 }).cutoffIsoDate;
    await tools.get("get_stock_items")!.handler({ filtro: "vencendo" }, extra);
    expect(gtStockCalls).toContainEqual(["quantidade", 0]);
    expect(lteStockCalls[0]).toEqual(["data_validade_alerta", expected14]);

    const expected3 = computeExpiryWindowCutoff({ days: 3, hours: null }).cutoffIsoDate;
    await tools.get("get_stock_items")!.handler(
      { filtro: "vencendo", dias_vencimento: 3 },
      extra,
    );
    expect(lteStockCalls[1]).toEqual(["data_validade_alerta", expected3]);

    // get_expiring_items chains .lte(...).order(...)
    const expiringLteCalls: Array<[string, string]> = [];
    const expiringSupabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { expiry_alert_days: 10, expiry_alert_hours: null },
                error: null,
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          gt: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          lte: vi.fn((col: string, val: string) => {
            expiringLteCalls.push([col, val]);
            return {
              order: vi.fn().mockResolvedValue({
                data: [{ id: "i1", nome: "Iogurte", quantidade: 2, data_validade_alerta: val }],
                error: null,
              }),
            };
          }),
        };
      }),
    };

    const expiringExtra = {
      authInfo: {
        userId: "user-1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: expiringSupabase,
      },
    };

    const expected10 = computeExpiryWindowCutoff({ days: 10, hours: null }).cutoffIsoDate;
    await tools.get("get_expiring_items")!.handler({}, expiringExtra);
    expect(expiringLteCalls[0]).toEqual(["data_validade_alerta", expected10]);
  });

  it("get_freezer_alerts usa preferencia configurada (dias/horas) e ignora quantidade <= 0", async () => {
    const tools = collectAlertTools();
    const now = new Date();
    const in10Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10)
      .toISOString()
      .slice(0, 10);
    const in30Hours = new Date(now.getTime() + 30 * 60 * 60 * 1000).toISOString();

    const freezerRows = [
      {
        id: "f1",
        group_id: "g1",
        created_by: "u1",
        nome: "Frango Congelado",
        origem: "caseiro",
        categoria_freezer: "carnes_aves_peixes",
        tags: [],
        data_congelamento: "2026-12-01",
        validade_congelado: in10Days,
        dias_validade_descongelado: 2,
        sugestao_automatica_validade: true,
        quantidade: 2,
        unidade: "pote",
        porcoes_por_recipiente: 1,
        peso_estimado: null,
        tipo_embalagem: "pote_plastico",
        compartimento: "gaveta_meio_1",
        status: "congelado",
        data_inicio_descongelamento: null,
        limite_consumo_descongelado: null,
        metodo_descongelamento: "geladeira_lento",
        observacoes: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
      {
        id: "f2",
        group_id: "g1",
        created_by: "u1",
        nome: "Peixe Descongelando",
        origem: "caseiro",
        categoria_freezer: "carnes_aves_peixes",
        tags: [],
        data_congelamento: "2026-12-01",
        validade_congelado: "2027-06-01",
        dias_validade_descongelado: 2,
        sugestao_automatica_validade: true,
        quantidade: 1,
        unidade: "pote",
        porcoes_por_recipiente: 1,
        peso_estimado: null,
        tipo_embalagem: "pote_plastico",
        compartimento: "gaveta_meio_1",
        status: "descongelando",
        data_inicio_descongelamento: now.toISOString(),
        limite_consumo_descongelado: in30Hours,
        metodo_descongelamento: "geladeira_lento",
        observacoes: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
      {
        id: "f3",
        group_id: "g1",
        created_by: "u1",
        nome: "Item Zerado",
        origem: "caseiro",
        categoria_freezer: "outros",
        tags: [],
        data_congelamento: "2026-12-01",
        validade_congelado: "2020-01-01",
        dias_validade_descongelado: 1,
        sugestao_automatica_validade: true,
        quantidade: 0,
        unidade: "pote",
        porcoes_por_recipiente: 1,
        peso_estimado: null,
        tipo_embalagem: "pote_plastico",
        compartimento: "gaveta_meio_1",
        status: "congelado",
        data_inicio_descongelamento: null,
        limite_consumo_descongelado: null,
        metodo_descongelamento: "geladeira_lento",
        observacoes: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
    ];

    const supabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { expiry_alert_days: 12, expiry_alert_hours: 48 },
                error: null,
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: freezerRows, error: null }),
        };
      }),
    };

    const res = await tools.get("get_freezer_alerts")!.handler(
      {},
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase,
        },
      },
    );
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.janela_dias).toBe(12);
    expect(parsed.janela_horas_urgencia).toBe(48);
    expect(parsed.resumo.total_itens_ativos).toBe(2);
    expect(parsed.vencidos_no_freezer).toEqual([]);
    expect(parsed.vencendo_no_freezer.map((i: { nome: string }) => i.nome)).toEqual([
      "Frango Congelado",
    ]);
    expect(parsed.descongelando_urgentes.map((i: { nome: string }) => i.nome)).toEqual([
      "Peixe Descongelando",
    ]);
  });

  it("get_beverage_alerts usa preferencia configurada e ignora quantidade <= 0", async () => {
    const tools = collectAlertTools();
    const now = new Date();
    const in10Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10)
      .toISOString()
      .slice(0, 10);
    const in36Hours = new Date(now.getTime() + 36 * 60 * 60 * 1000).toISOString();

    const beverageRows = [
      {
        id: "b1",
        group_id: "g1",
        created_by: "u1",
        nome: "Suco Natural",
        marca: null,
        classificacao: "nao_alcoolica",
        tipo_bebida: "suco",
        teor_alcoolico: null,
        quantidade: 1,
        volume_ml: 1000,
        volume_restante_ml: 1000,
        dose_padrao_ml: 200,
        tipo_embalagem: "caixa",
        local_armazenamento: "geladeira",
        estado_termico: "gelada",
        status: "fechada",
        data_validade: in10Days,
        validade_nao_aplica: false,
        data_abertura: null,
        dias_validade_aberta: 3,
        limite_consumo_aberta: null,
        tags: [],
        observacoes: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
      {
        id: "b2",
        group_id: "g1",
        created_by: "u1",
        nome: "Vinho Aberto",
        marca: null,
        classificacao: "alcoolica",
        tipo_bebida: "vinho",
        teor_alcoolico: 13,
        quantidade: 1,
        volume_ml: 750,
        volume_restante_ml: 500,
        dose_padrao_ml: 150,
        tipo_embalagem: "garrafa_vidro",
        local_armazenamento: "adega",
        estado_termico: "ambiente",
        status: "aberta",
        data_validade: null,
        validade_nao_aplica: true,
        data_abertura: now.toISOString(),
        dias_validade_aberta: 4,
        limite_consumo_aberta: in36Hours,
        tags: [],
        observacoes: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
      {
        id: "b3",
        group_id: "g1",
        created_by: "u1",
        nome: "Bebida Zerada",
        marca: null,
        classificacao: "nao_alcoolica",
        tipo_bebida: "agua",
        teor_alcoolico: null,
        quantidade: 0,
        volume_ml: 500,
        volume_restante_ml: 0,
        dose_padrao_ml: 200,
        tipo_embalagem: "garrafa_pet",
        local_armazenamento: "geladeira",
        estado_termico: "gelada",
        status: "fechada",
        data_validade: "2020-01-01",
        validade_nao_aplica: false,
        data_abertura: null,
        dias_validade_aberta: null,
        limite_consumo_aberta: null,
        tags: [],
        observacoes: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
    ];

    const supabase = {
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { expiry_alert_days: 12, expiry_alert_hours: 48 },
                error: null,
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          in: vi.fn().mockResolvedValue({ data: beverageRows, error: null }),
        };
      }),
    };

    const res = await tools.get("get_beverage_alerts")!.handler(
      {},
      {
        authInfo: {
          userId: "u1",
          groups: [{ id: "g1", nome: "Casa" }],
          scopes: ["read"],
          supabase,
        },
      },
    );
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.janela_dias).toBe(12);
    expect(parsed.janela_horas_aberta).toBe(48);
    expect(parsed.total_alertas).toBe(2);
    expect(parsed.avisos).toBe(2);
    expect(parsed.items.map((i: { nome: string }) => i.nome).sort()).toEqual([
      "Suco Natural",
      "Vinho Aberto",
    ]);
  });

  it("fetchUserExpiryAlertPreferences registra console.warn em erros inesperados e silencia ausencia de coluna", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const missingColCtx = {
        userId: "u1",
        groups: [],
        scopes: ["read"],
        supabase: {
          from: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: { code: "PGRST204", message: "Could not find the 'expiry_alert_days' column" },
              }),
            }),
          }),
        },
      } as unknown as AuthenticatedContext;

      const missingRes = await fetchUserExpiryAlertPreferences(missingColCtx);
      expect(missingRes).toEqual({ days: 7, hours: null });
      expect(warnSpy).not.toHaveBeenCalled();

      const unexpectedErrCtx = {
        userId: "u1",
        groups: [],
        scopes: ["read"],
        supabase: {
          from: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: { code: "42501", message: "permission denied for table profiles" },
              }),
            }),
          }),
        },
      } as unknown as AuthenticatedContext;

      const unexpectedRes = await fetchUserExpiryAlertPreferences(unexpectedErrCtx);
      expect(unexpectedRes).toEqual({ days: 7, hours: null });
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
