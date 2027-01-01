import { describe, it, expect, vi, beforeEach } from "vitest";
import { authenticateRequest, McpAuthError, resetAnonClientForTests, resolveGroupId } from "../auth";
import { extractWriteContext } from "../context";
import { registerStockTools, computeStockNameSimilarity } from "../tools/stock";
import { registerListTools } from "../tools/list";
import { registerInsightTools } from "../tools/insights";

const VALID_KEY = `mest_pat_${"a".repeat(43)}`;

const rpcMock = vi.fn();
const createClientMock = vi.fn();
const postgrestClientMock = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}));

vi.mock("@supabase/postgrest-js", () => ({
  PostgrestClient: class MockPostgrestClient {
    constructor(...args: unknown[]) {
      return postgrestClientMock(...args);
    }
  },
}));

const buildFakeClient = (
  memberRows: Record<string, unknown>[] = [{ group_id: "g1" }],
) => ({
  rpc: rpcMock,
  auth: {
    getUser: vi.fn(async (token: string) => {
      if (token === "valid") return { data: { user: { id: "u1" } }, error: null };
      return { data: { user: null }, error: { message: "Invalid" } };
    }),
  },
  from: vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockResolvedValue({ data: memberRows, error: null }),
  })),
});

beforeEach(() => {
  resetAnonClientForTests();
  rpcMock.mockReset();
  createClientMock.mockReset();
  postgrestClientMock.mockReset();
  createClientMock.mockImplementation(() => buildFakeClient());
  postgrestClientMock.mockImplementation(() => buildFakeClient());
});

describe("MCP Auth & Friendly Group Resolution", () => {
  it("rejects missing header with generic error", async () => {
    await expect(authenticateRequest(null)).rejects.toThrow(McpAuthError);
    await expect(authenticateRequest(null)).rejects.toThrow("Unauthorized");
  });

  it("rejects invalid session token", async () => {
    await expect(authenticateRequest("Bearer invalid")).rejects.toThrow("Unauthorized");
  });

  it("accepts legacy session token with full scopes", async () => {
    const ctx = await authenticateRequest("Bearer valid");
    expect(ctx.userId).toBe("u1");
    expect(ctx.authMethod).toBe("session");
    expect(ctx.scopes).toEqual(["read", "write"]);
  });

  it("rejects malformed api key without calling the database", async () => {
    await expect(authenticateRequest("Bearer mest_pat_short")).rejects.toThrow("Unauthorized");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects revoked or expired api key (exchange returns no row)", async () => {
    rpcMock.mockResolvedValue({ data: [], error: null });
    await expect(authenticateRequest(`Bearer ${VALID_KEY}`)).rejects.toThrow("Unauthorized");
    expect(rpcMock).toHaveBeenCalledWith("exchange_mcp_api_key", { p_key: VALID_KEY });
  });

  it("exchanges valid api key and uses the short-lived JWT for queries", async () => {
    rpcMock.mockResolvedValue({
      data: [{ access_token: "short.jwt.token", user_id: "u2", scopes: ["read"] }],
      error: null,
    });
    const ctx = await authenticateRequest(`Bearer ${VALID_KEY}`);
    expect(ctx.userId).toBe("u2");
    expect(ctx.authMethod).toBe("api_key");
    expect(ctx.scopes).toEqual(["read"]);
    expect(ctx.groups).toEqual([{ id: "g1" }]);
    const lastCallOptions = postgrestClientMock.mock.calls.at(-1)?.[1] as {
      headers: Record<string, string>;
    };
    expect(lastCallOptions.headers.Authorization).toBe("Bearer short.jwt.token");
  });

  it("loads group names from groups(id, nome) join in authenticateRequest", async () => {
    postgrestClientMock.mockImplementation(() =>
      buildFakeClient([
        { group_id: "g1", groups: { id: "g1", nome: "Casa Principal" } },
        { group_id: "g2", groups: [{ id: "g2", nome: "Chácara" }] },
      ]),
    );
    const ctx = await authenticateRequest("Bearer valid");
    expect(ctx.groups).toEqual([
      { id: "g1", nome: "Casa Principal" },
      { id: "g2", nome: "Chácara" },
    ]);
  });

  it("exchanges valid OAuth token (mest_oa_) correctly", async () => {
    const OAUTH_KEY = `mest_oa_${"b".repeat(43)}`;
    rpcMock.mockResolvedValue({
      data: [{ access_token: "short.jwt.oauth", user_id: "u3", scopes: ["read", "write"] }],
      error: null,
    });
    const ctx = await authenticateRequest(`Bearer ${OAUTH_KEY}`);
    expect(ctx.userId).toBe("u3");
    expect(ctx.authMethod).toBe("api_key");
    expect(rpcMock).toHaveBeenCalledWith("exchange_mcp_api_key", { p_key: OAUTH_KEY });
  });

  it("reuses a single anon Supabase client across multiple API key exchanges without instantiating createClient per request", async () => {
    rpcMock.mockResolvedValue({
      data: [{ access_token: "short.jwt.token", user_id: "u2", scopes: ["read"] }],
      error: null,
    });

    await authenticateRequest(`Bearer ${VALID_KEY}`);
    await authenticateRequest(`Bearer ${VALID_KEY}`);

    // 1 anon SupabaseClient (reutilizado); requests autenticadas usam PostgrestClient leve sem leak de GoTrue/Realtime
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(postgrestClientMock).toHaveBeenCalledTimes(2);
  });

  it("logs code and sanitized message when exchange_mcp_api_key fails without leaking keys", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    rpcMock.mockResolvedValue({
      data: null,
      error: {
        code: "",
        message: `FetchError: timeout calling RPC with ${VALID_KEY} and Bearer secret.jwt.token`,
      },
    });

    await expect(authenticateRequest(`Bearer ${VALID_KEY}`)).rejects.toThrow("Unauthorized");
    expect(errorSpy).toHaveBeenCalledWith("[MCP Auth] Falha na troca da chave:", {
      code: "unknown",
      message: "FetchError: timeout calling RPC with mest_*** and Bearer ***",
    });

    errorSpy.mockRestore();
  });

  it("logs code and sanitized message when group_members query fails without leaking keys", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    rpcMock.mockResolvedValue({
      data: [{ user_id: "user-123", access_token: "jwt-123", scopes: ["read"] }],
      error: null,
    });
    postgrestClientMock.mockImplementation(() => ({
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({
          data: null,
          error: {
            code: "PGRST500",
            message: `DB error with ${VALID_KEY} and Bearer secret.jwt.token`,
          },
        }),
      })),
    }));

    await expect(authenticateRequest(`Bearer ${VALID_KEY}`)).rejects.toThrow(
      "Erro interno ao validar grupos do usuario",
    );
    expect(errorSpy).toHaveBeenCalledWith("[MCP Auth] Erro ao buscar grupos:", {
      code: "PGRST500",
      message: "DB error with mest_*** and Bearer ***",
    });

    errorSpy.mockRestore();
  });

  it("resolves group by UUID or case-insensitive/accent-insensitive name and lists clear names on ambiguity", () => {
    const groups = [
      { id: "11111111-1111-4111-8111-111111111111", nome: "Casa Principal" },
      { id: "22222222-2222-4222-8222-222222222222", nome: "Chácara da Família" },
    ];

    // Sem group_id quando há múltiplos grupos -> erro claro com os nomes
    const ambiguous = resolveGroupId(groups);
    expect(ambiguous.groupId).toBeUndefined();
    expect(ambiguous.error).toContain("Múltiplos grupos encontrados");
    expect(ambiguous.error).toContain("Casa Principal");
    expect(ambiguous.error).toContain("Chácara da Família");

    // Resolução por nome case-insensitive e sem acento
    expect(resolveGroupId(groups, "casa principal").groupId).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(resolveGroupId(groups, "chacara da familia").groupId).toBe(
      "22222222-2222-4222-8222-222222222222",
    );

    // Resolução por UUID
    expect(resolveGroupId(groups, "22222222-2222-4222-8222-222222222222").groupId).toBe(
      "22222222-2222-4222-8222-222222222222",
    );

    // Múltiplos grupos com o mesmo nome (ambiguidade de nome normalizado)
    const duplicateNamedGroups = [
      { id: "11111111-1111-4111-8111-111111111111", nome: "Despensa" },
      { id: "33333333-3333-4333-8333-333333333333", nome: "despensa" },
    ];
    const nameAmbiguous = resolveGroupId(duplicateNamedGroups, "despensa");
    expect(nameAmbiguous.groupId).toBeUndefined();
    expect(nameAmbiguous.error).toContain("Nome de grupo ambíguo ('despensa')");
    expect(nameAmbiguous.error).toContain("11111111-1111-4111-8111-111111111111");
    expect(nameAmbiguous.error).toContain("33333333-3333-4333-8333-333333333333");

    // Grupo inexistente
    const denied = resolveGroupId(groups, "Escritório");
    expect(denied.error).toContain("Acesso negado ao grupo especificado.");
    expect(denied.error).toContain("Casa Principal");
  });
});

describe("MCP scopes", () => {
  it("blocks write tools for read-only keys", () => {
    const extra = { authInfo: { scopes: ["read"] } };
    expect(() => extractWriteContext(extra)).toThrow("somente leitura");
  });

  it("allows write tools for write keys", () => {
    const extra = { authInfo: { scopes: ["read", "write"] } };
    expect(extractWriteContext(extra)).toBe(extra.authInfo);
  });
});

const setupStockTools = () => {
  const tools: Record<
    string,
    (
      args: Record<string, unknown>,
      extra: unknown,
    ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>
  > = {};
  const mockServer = {
    registerTool: vi.fn((name: string, _config: unknown, handler: unknown) => {
      tools[name] = handler as (
        args: Record<string, unknown>,
        extra: unknown,
      ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>;
    }),
  };
  registerStockTools(mockServer as unknown);
  return { tools, mockServer };
};

describe("MCP Tools (Stock)", () => {
  it("registers all stock tools correctly", () => {
    const { tools, mockServer } = setupStockTools();
    expect(mockServer.registerTool).toHaveBeenCalled();
    expect(Object.keys(tools)).toEqual(
      expect.arrayContaining([
        "get_stock_items",
        "consume_stock_item",
        "get_expiring_items",
        "get_low_stock_items",
        "update_stock_item_validity",
        "add_stock_item",
        "set_stock_quantity",
        "update_stock_item",
        "delete_stock_item",
        "archive_stock_item",
        "find_duplicate_stock_items",
        "merge_stock_items",
      ]),
    );
  });

  it("executes get_stock_items successfully when query succeeds", async () => {
    const { tools } = setupStockTools();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockResolvedValue({
          data: [{ id: "item-1", nome: "Arroz", quantidade: 5 }],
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

    const result = await tools["get_stock_items"]({ group_id: "casa", filtro: "todos" }, extra);
    expect(result).toBeDefined();
    expect(result.content[0].text).toContain("Arroz");
  });

  it("lists clear group names in get_stock_items when user has multiple groups and omits group_id", async () => {
    const { tools } = setupStockTools();

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [
          { id: "g1", nome: "Apartamento" },
          { id: "g2", nome: "Sítio" },
        ],
        scopes: ["read"],
        supabase: {},
      },
    };

    const result = await tools["get_stock_items"]({ filtro: "todos" }, extra);
    expect(result.content[0].text).toContain("Múltiplos grupos encontrados");
    expect(result.content[0].text).toContain("Apartamento (g1)");
    expect(result.content[0].text).toContain("Sítio (g2)");
  });

  it("supports filtro 'vencido' in get_stock_items", async () => {
    const { tools } = setupStockTools();
    const ltMock = vi.fn().mockReturnThis();
    const isMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "item-expired",
          nome: "Iogurte",
          quantidade: 2,
          data_validade_alerta: "2020-01-01",
          validade_nao_aplica: false,
        },
      ],
      error: null,
    });
    const eqMock = vi.fn().mockReturnThis();
    const gtMock = vi.fn().mockReturnThis();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        gt: gtMock,
        eq: eqMock,
        lt: ltMock,
        is: isMock,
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

    const result = await tools["get_stock_items"]({ filtro: "vencido" }, extra);
    expect(gtMock).toHaveBeenCalledWith("quantidade", 0);
    expect(eqMock).toHaveBeenCalledWith("group_id", "g1");
    expect(eqMock).toHaveBeenCalledWith("validade_nao_aplica", false);
    expect(ltMock).toHaveBeenCalledWith(
      "data_validade_alerta",
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(result.content[0].text).toContain("Iogurte");
  });

  it("supports apenas_vencidos: true in get_expiring_items", async () => {
    const { tools } = setupStockTools();
    const orderMock = vi.fn().mockResolvedValue({
      data: [{ id: "item-exp", nome: "Queijo", quantidade: 1, data_validade_alerta: "2022-05-10" }],
      error: null,
    });
    const ltMock = vi.fn(() => ({ order: orderMock }));
    const gtMock = vi.fn().mockReturnThis();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        gt: gtMock,
        lt: ltMock,
        is: vi.fn().mockReturnThis(),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["get_expiring_items"]({ apenas_vencidos: true }, extra);
    expect(gtMock).toHaveBeenCalledWith("quantidade", 0);
    expect(ltMock).toHaveBeenCalledWith(
      "data_validade_alerta",
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(result.content[0].text).toContain("Queijo");
  });

  it("throws database error in get_stock_items when query fails", async () => {
    const { tools } = setupStockTools();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockResolvedValue({
          data: null,
          error: { message: "connection timeout" },
        }),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const res = await tools["get_stock_items"]({ group_id: "g1", filtro: "todos" }, extra);
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[DATABASE_ERROR]");
    expect(res.content[0].text).toContain("Falha ao carregar itens do estoque.");
    expect(res.content[0].text).not.toContain("connection timeout");
  });

  it("executes consume_stock_item successfully calling consume_stock_fifo with correct parameters", async () => {
    const { tools } = setupStockTools();

    const rpcMock = vi.fn().mockResolvedValue({ data: 1, error: null });
    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockResolvedValue({
          data: [
            {
              id: "99240b13-7904-4f19-9784-60db8893834c",
              group_id: "g1",
              nome: "Item Teste",
              quantidade: 5,
              unidade: "Un",
            },
          ],
          error: null,
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u-test-123",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["consume_stock_item"](
      { item_id: "99240b13-7904-4f19-9784-60db8893834c", quantidade: 1 },
      extra,
    );

    expect(result).toBeDefined();
    expect(result.content[0].text).toContain("Consumo registrado com sucesso.");
    expect(rpcMock).toHaveBeenCalledWith("consume_stock_fifo", {
      p_stock_item_id: "99240b13-7904-4f19-9784-60db8893834c",
      p_quantidade: 1,
      p_tipo: "saida",
      p_observacao: "Consumo rápido",
      p_origem: "quick_consume",
      p_criado_por: "u-test-123",
    });
  });

  it("executes consume_stock_item with tipo 'descarte' and motivo for expired food without inflating consumption", async () => {
    const { tools } = setupStockTools();
    const rpcMock = vi.fn().mockResolvedValue({ data: 1, error: null });
    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockResolvedValue({
          data: [
            {
              id: "99240b13-7904-4f19-9784-60db8893834c",
              group_id: "g1",
              nome: "Item Teste",
              quantidade: 5,
              unidade: "Un",
            },
          ],
          error: null,
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u-test-123",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["consume_stock_item"](
      {
        item_id: "99240b13-7904-4f19-9784-60db8893834c",
        quantidade: 2,
        tipo: "descarte",
        motivo: "Venceu semana passada",
      },
      extra,
    );

    expect(result).toBeDefined();
    expect(result.content[0].text).toContain("Descarte registrado com sucesso.");
    expect(rpcMock).toHaveBeenCalledWith("consume_stock_fifo", {
      p_stock_item_id: "99240b13-7904-4f19-9784-60db8893834c",
      p_quantidade: 2,
      p_tipo: "descarte",
      p_observacao: "Venceu semana passada",
      p_origem: "quick_consume",
      p_criado_por: "u-test-123",
    });
  });

  it("throws generic error when consume_stock_fifo fails in consume_stock_item", async () => {
    const { tools } = setupStockTools();

    const rpcMock = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "item não encontrado" },
    });
    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockResolvedValue({
          data: [
            {
              id: "99240b13-7904-4f19-9784-60db8893834c",
              group_id: "g1",
              nome: "Item Teste",
              quantidade: 5,
              unidade: "Un",
            },
          ],
          error: null,
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u-test-123",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const res = await tools["consume_stock_item"](
      { item_id: "99240b13-7904-4f19-9784-60db8893834c", quantidade: 1 },
      extra,
    );
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[DATABASE_ERROR]");
    expect(res.content[0].text).toContain("Falha ao consumir estoque.");
    expect(res.content[0].text).not.toContain("item não encontrado");
  });

  it("blocks update_stock_item_validity for read-only keys", async () => {
    const { tools } = setupStockTools();

    const rpcMock = vi.fn();
    const extra = {
      authInfo: {
        userId: "u-readonly",
        groups: [{ id: "g1" }],
        scopes: ["read"],
        supabase: { rpc: rpcMock },
      },
    };

    await expect(
      tools["update_stock_item_validity"](
        { item_id: "99240b13-7904-4f19-9784-60db8893834c", data_validade: "2026-12-31" },
        extra,
      ),
    ).rejects.toThrow("somente leitura");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("executes update_stock_item_validity setting expiration date for multiple items", async () => {
    const { tools } = setupStockTools();

    const rpcMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const extra = {
      authInfo: {
        userId: "u-test-123",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: { rpc: rpcMock },
      },
    };

    const itemIds = [
      "99240b13-7904-4f19-9784-60db8893834c",
      "11240b13-7904-4f19-9784-60db8893834d",
    ];
    const result = await tools["update_stock_item_validity"](
      { item_ids: itemIds, data_validade: "2027-03-15", nao_aplica: false },
      extra,
    );

    expect(result.content[0].text).toContain("2 itens atualizados");
    expect(result.content[0].text).toContain("2027-03-15");
    expect(rpcMock).toHaveBeenCalledWith("rpc_bulk_update_stock_validity", {
      p_item_ids: itemIds,
      p_data_validade: "2027-03-15",
      p_nao_aplica: false,
    });
  });

  it("executes update_stock_item_validity with nao_aplica: true clearing expiration date", async () => {
    const { tools } = setupStockTools();

    const rpcMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const extra = {
      authInfo: {
        userId: "u-test-123",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: { rpc: rpcMock },
      },
    };

    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const result = await tools["update_stock_item_validity"](
      { item_id: itemId, nao_aplica: true, data_validade: "2027-01-01" },
      extra,
    );

    expect(result.content[0].text).toContain("1 item atualizado");
    expect(result.content[0].text).toContain("Não se aplica");
    expect(rpcMock).toHaveBeenCalledWith("rpc_bulk_update_stock_validity", {
      p_item_ids: [itemId],
      p_data_validade: null,
      p_nao_aplica: true,
    });
  });

  it("validates missing item_ids/data_validade and propagates RPC errors in update_stock_item_validity", async () => {
    const { tools } = setupStockTools();

    const rpcMock = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "Sem permissão para item de estoque" },
    });
    const extra = {
      authInfo: {
        userId: "u-test-123",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: { rpc: rpcMock },
      },
    };

    const missingItemRes = await tools["update_stock_item_validity"](
      { data_validade: "2027-01-01" },
      extra,
    );
    expect(missingItemRes.isError).toBe(true);
    expect(missingItemRes.content[0].text).toContain("[INVALID_INPUT]");
    expect(missingItemRes.content[0].text).toContain("Informe ao menos um item");

    const missingDateRes = await tools["update_stock_item_validity"](
      { item_id: "99240b13-7904-4f19-9784-60db8893834c", nao_aplica: false },
      extra,
    );
    expect(missingDateRes.isError).toBe(true);
    expect(missingDateRes.content[0].text).toContain("[INVALID_INPUT]");
    expect(missingDateRes.content[0].text).toContain("Informe 'data_validade'");

    const invalidDateRes = await tools["update_stock_item_validity"](
      { item_id: "99240b13-7904-4f19-9784-60db8893834c", data_validade: "2026-02-31" },
      extra,
    );
    expect(invalidDateRes.isError).toBe(true);
    expect(invalidDateRes.content[0].text).toContain("[INVALID_INPUT]");
    expect(invalidDateRes.content[0].text).toContain("Data de validade inválida");

    const dbErrRes = await tools["update_stock_item_validity"](
      { item_id: "99240b13-7904-4f19-9784-60db8893834c", data_validade: "2027-01-01" },
      extra,
    );
    expect(dbErrRes.isError).toBe(true);
    expect(dbErrRes.content[0].text).toContain("[DATABASE_ERROR]");
    expect(dbErrRes.content[0].text).toContain("Falha ao atualizar validade do estoque.");
    expect(dbErrRes.content[0].text).not.toContain("Sem permissão para item de estoque");
  });

  it("creates a new stock item via add_stock_item with friendly group name and normalized unit", async () => {
    const { tools } = setupStockTools();

    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: {
        id: "new-item-uuid",
        group_id: "g-casa",
        nome: "Feijão Carioca",
        categoria: "Graos",
        unidade: "Kg",
        quantidade: 3,
        quantidade_minima: 1,
        data_validade_alerta: "2027-06-01",
        validade_nao_aplica: false,
        auto_adicionar_lista: true,
      },
      error: null,
    });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const stockItemsInsertMock = vi.fn(() => ({ select: selectMock }));
    const movementsInsertMock = vi.fn().mockResolvedValue({ error: null });

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return { insert: stockItemsInsertMock };
        }
        if (table === "stock_movements") {
          return { insert: movementsInsertMock };
        }
        return {};
      }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [
          { id: "g-casa", nome: "Minha Casa" },
          { id: "g-praia", nome: "Casa de Praia" },
        ],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["add_stock_item"](
      {
        group_id: "minha casa",
        nome: "Feijão Carioca",
        categoria: "Graos",
        quantidade: 3,
        quantidade_minima: 1,
        unidade: "kg",
        origem: "estoque_inicial",
        data_validade: "2027-06-01",
        nao_aplica: false,
        auto_adicionar_lista: true,
      },
      extra,
    );

    expect(stockItemsInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        group_id: "g-casa",
        nome: "Feijão Carioca",
        categoria: "Graos",
        unidade: "Kg",
        quantidade: 3,
        quantidade_atual: 3,
        quantidade_minima: 1,
        data_validade: "2027-06-01",
        data_validade_alerta: "2027-06-01",
        validade_nao_aplica: false,
        auto_adicionar_lista: true,
      }),
    );
    expect(movementsInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        item_id: "new-item-uuid",
        stock_item_id: "new-item-uuid",
        tipo: "estoque_inicial",
        quantidade: 3,
        unidade: "Kg",
        origem: "initial_stock",
      }),
    );
    expect(result.content[0].text).toContain("Feijão Carioca");
  });

  it("adjusts inventory balance via set_stock_quantity and records audit movement with tipo = 'ajuste'", async () => {
    const { tools } = setupStockTools();

    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: updateEqMock }));
    const movementInsertMock = vi.fn().mockResolvedValue({ error: null });

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: itemId,
                    group_id: "g1",
                    nome: "Café Torrado",
                    quantidade: 2,
                    unidade: "pct",
                  },
                  error: null,
                }),
              })),
            })),
            update: updateMock,
          };
        }
        if (table === "stock_movements") {
          return {
            insert: movementInsertMock,
          };
        }
        return {};
      }),
    };

    const extra = {
      authInfo: {
        userId: "u-auditor",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["set_stock_quantity"](
      {
        item_id: itemId,
        quantidade: 5,
        observacao: "Contagem física na despensa",
      },
      extra,
    );

    expect(updateMock).toHaveBeenCalledWith({
      quantidade: 5,
      quantidade_atual: 5,
    });
    expect(updateEqMock).toHaveBeenCalledWith("id", itemId);
    expect(movementInsertMock).toHaveBeenCalledWith({
      item_id: itemId,
      stock_item_id: itemId,
      tipo: "ajuste",
      quantidade: 5,
      unidade: "pct",
      observacao: "[Correção Auditada] Contagem física na despensa (2 -> 5)",
      origem: "adjustment",
      criado_por: "u-auditor",
    });
    expect(result.content[0].text).toContain("Café Torrado");
    expect(result.content[0].text).toContain("2 -> 5 pct");
  });

  it("updates stock item metadata via update_stock_item and rejects empty field updates", async () => {
    const { tools } = setupStockTools();

    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: updateEqMock }));

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: itemId, group_id: "g1", nome: "Leite" },
              error: null,
            }),
          })),
        })),
        update: updateMock,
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

    const emptyUpdateRes = await tools["update_stock_item"]({ item_id: itemId }, extra);
    expect(emptyUpdateRes.isError).toBe(true);
    expect(emptyUpdateRes.content[0].text).toContain("[INVALID_INPUT]");
    expect(emptyUpdateRes.content[0].text).toContain("Informe ao menos um campo para atualizar");

    const result = await tools["update_stock_item"](
      {
        item_id: itemId,
        nome: "Leite Integral UHT",
        categoria: "Laticinios",
        unidade: "l",
        quantidade_minima: 4,
        auto_adicionar_lista: true,
      },
      extra,
    );

    expect(updateMock).toHaveBeenCalledWith({
      nome: "Leite Integral UHT",
      categoria: "Laticinios",
      unidade: "L",
      quantidade_minima: 4,
      auto_adicionar_lista: true,
    });
    expect(result.content[0].text).toContain("Leite Integral UHT");
  });

  it("deletes stock item via delete_stock_item and blocks cross-group deletion", async () => {
    const { tools } = setupStockTools();

    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const deleteEqMock = vi.fn().mockResolvedValue({ error: null });
    const deleteMock = vi.fn(() => ({ eq: deleteEqMock }));

    let itemGroupId = "g1";
    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockImplementation(async () => ({
              data: { id: itemId, group_id: itemGroupId, nome: "Biscoito" },
              error: null,
            })),
          })),
        })),
        delete: deleteMock,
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

    const result = await tools["delete_stock_item"]({ item_id: itemId }, extra);
    expect(deleteEqMock).toHaveBeenCalledWith("id", itemId);
    expect(result.content[0].text).toContain("Biscoito");

    // Tentativa de excluir item de outro grupo
    itemGroupId = "g-other";
    const deniedRes = await tools["delete_stock_item"]({ item_id: itemId }, extra);
    expect(deniedRes.isError).toBe(true);
    expect(deniedRes.content[0].text).toContain("[GROUP_ACCESS_DENIED]");
    expect(deniedRes.content[0].text).toContain("Acesso negado ao grupo especificado.");
  });

  it("detects duplicate items via find_duplicate_stock_items using normalization and similarity", async () => {
    const { tools } = setupStockTools();

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockResolvedValue({
          data: [
            { id: "id-1", nome: "Leite Integral", quantidade: 4, unidade: "L" },
            { id: "id-2", nome: "leite int", quantidade: 2, unidade: "L" },
            { id: "id-3", nome: "Sabão em Pó", quantidade: 1, unidade: "Kg" },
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

    const result = await tools["find_duplicate_stock_items"]({}, extra);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.total_grupos_duplicados).toBe(1);
    expect(parsed.duplicados[0].sugestao_item_principal_id).toBe("id-1");
    expect(parsed.duplicados[0].quantidade_total).toBe(6);
    expect(parsed.duplicados[0].itens).toHaveLength(2);
  });

  it("merges duplicate items into target via merge_stock_items transferring lots, movements, and balance", async () => {
    const { tools } = setupStockTools();

    const targetId = "11111111-1111-4111-8111-111111111111";
    const dupId = "22222222-2222-4222-8222-222222222222";

    const lotsInMock = vi.fn().mockResolvedValue({ error: null });
    const movementsInMock = vi.fn().mockResolvedValue({ error: null });
    const movementsInsertMock = vi.fn().mockResolvedValue({ error: null });
    const stockDeleteInMock = vi.fn().mockResolvedValue({ error: null });
    const stockUpdateEqMock = vi.fn().mockResolvedValue({ error: null });
    const stockUpdateMock = vi.fn(() => ({ eq: stockUpdateEqMock }));

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: targetId,
                    group_id: "g1",
                    nome: "Arroz Branco",
                    quantidade: 5,
                    quantidade_minima: 2,
                    unidade: "Kg",
                    data_validade_alerta: "2027-08-01",
                    validade_nao_aplica: false,
                    auto_adicionar_lista: false,
                  },
                  {
                    id: dupId,
                    group_id: "g1",
                    nome: "arroz branco",
                    quantidade: 3,
                    quantidade_minima: 4,
                    unidade: "Kg",
                    data_validade_alerta: "2027-05-01",
                    validade_nao_aplica: false,
                    auto_adicionar_lista: true,
                  },
                ],
                error: null,
              }),
            })),
            delete: vi.fn(() => ({ in: stockDeleteInMock })),
            update: stockUpdateMock,
          };
        }
        if (table === "stock_lots") {
          return {
            update: vi.fn(() => ({ in: lotsInMock })),
          };
        }
        if (table === "stock_movements") {
          return {
            update: vi.fn(() => ({ in: movementsInMock })),
            insert: movementsInsertMock,
          };
        }
        return {};
      }),
    };

    const extra = {
      authInfo: {
        userId: "u-merge",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["merge_stock_items"](
      {
        target_item_id: targetId,
        source_item_ids: [dupId],
      },
      extra,
    );

    expect(lotsInMock).toHaveBeenCalledWith("stock_item_id", [dupId]);
    expect(movementsInMock).toHaveBeenCalledWith("stock_item_id", [dupId]);
    expect(stockDeleteInMock).toHaveBeenCalledWith("id", [dupId]);
    expect(stockUpdateMock).toHaveBeenCalledWith({
      quantidade: 8,
      quantidade_atual: 8,
      quantidade_minima: 4,
      auto_adicionar_lista: true,
      data_validade: "2027-05-01",
      data_validade_alerta: "2027-05-01",
    });
    expect(movementsInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        item_id: targetId,
        stock_item_id: targetId,
        tipo: "ajuste",
        quantidade: 8,
        origem: "merge",
        criado_por: "u-merge",
      }),
    );
    expect(result.content[0].text).toContain("Mesclagem concluída com sucesso");
    expect(result.content[0].text).toContain("8 Kg");
  });
});

const setupInsightTools = () => {
  const tools: Record<
    string,
    (
      args: Record<string, unknown>,
      extra: unknown,
    ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>
  > = {};
  const mockServer = {
    registerTool: vi.fn((name: string, _config: unknown, handler: unknown) => {
      tools[name] = handler as (
        args: Record<string, unknown>,
        extra: unknown,
      ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>;
    }),
  };
  registerInsightTools(mockServer as unknown);
  return { tools, mockServer };
};

describe("MCP Issue #68 Improvements", () => {
  it("get_stock_items returns data_compra and data_validade and supports filtro 'em_estoque'", async () => {
    const { tools } = setupStockTools();
    const isArchivedMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "item-1",
          nome: "Café",
          categoria: "Bebidas",
          quantidade: 2,
          quantidade_minima: 1,
          unidade: "pct",
          data_compra: "2026-11-01",
          data_validade: "2027-05-01",
          data_validade_alerta: "2027-05-01",
          auto_adicionar_lista: false,
          validade_nao_aplica: false,
        },
      ],
      error: null,
    });
    const gtMock = vi.fn(() => ({ is: isArchivedMock }));
    const eqMock = vi.fn(() => ({ gt: gtMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    const fakeSupabase = {
      from: vi.fn(() => ({ select: selectMock })),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["get_stock_items"]({ filtro: "em_estoque", compact: false }, extra);
    expect(selectMock).toHaveBeenCalledWith(
      expect.stringContaining("data_compra, data_validade, data_validade_alerta"),
    );
    expect(eqMock).toHaveBeenCalledWith("group_id", "g1");
    expect(gtMock).toHaveBeenCalledWith("quantidade", 0);
    expect(result.content[0].text).toContain("Café");
    expect(result.content[0].text).toContain("2026-11-01");
  });

  it("get_stock_items supports filtro 'sem_validade' ignoring items without stock", async () => {
    const { tools } = setupStockTools();
    const isArchivedMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "item-no-val",
          nome: "Biscoito",
          quantidade: 3,
          data_validade_alerta: null,
          validade_nao_aplica: false,
        },
      ],
      error: null,
    });
    const isMock = vi.fn(() => ({ is: isArchivedMock }));
    const eqValidadeMock = vi.fn(() => ({ is: isMock }));
    const gtMock = vi.fn(() => ({ eq: eqValidadeMock }));
    const eqGroupMock = vi.fn(() => ({ gt: gtMock }));
    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({ eq: eqGroupMock })),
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

    const result = await tools["get_stock_items"]({ filtro: "sem_validade" }, extra);
    expect(eqGroupMock).toHaveBeenCalledWith("group_id", "g1");
    expect(gtMock).toHaveBeenCalledWith("quantidade", 0);
    expect(eqValidadeMock).toHaveBeenCalledWith("validade_nao_aplica", false);
    expect(isMock).toHaveBeenCalledWith("data_validade_alerta", null);
    expect(result.content[0].text).toContain("Biscoito");
  });

  it("get_purchase_history returns purchase lots and filters by product and days", async () => {
    const { tools } = setupInsightTools();
    const limitMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "lot-1",
          data_compra: "2026-10-15",
          quantidade_inicial: 10,
          quantidade_restante: 6,
          unidade: "Kg",
          custo_unitario: 5.5,
          custo_total: 55,
          data_validade: "2027-01-01",
          stock_items: { id: "item-arroz", nome: "Arroz Tio João", categoria: "Grãos", group_id: "g1" },
        },
      ],
      error: null,
    });
    const orderMock = vi.fn(() => ({ limit: limitMock }));
    const ilikeMock = vi.fn(() => ({ order: orderMock }));
    const gteMock = vi.fn(() => ({ order: orderMock, ilike: ilikeMock }));
    const eqMock = vi.fn(() => ({ gte: gteMock }));
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        expect(table).toBe("stock_lots");
        return {
          select: vi.fn(() => ({ eq: eqMock })),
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

    const result = await tools["get_purchase_history"](
      { produto: "Arroz", dias: 60, compact: false },
      extra,
    );

    expect(eqMock).toHaveBeenCalledWith("stock_items.group_id", "g1");
    expect(gteMock).toHaveBeenCalledWith("data_compra", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(ilikeMock).toHaveBeenCalledWith("stock_items.nome", "%Arroz%");
    expect(orderMock).toHaveBeenCalledWith("data_compra", { ascending: false });

    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.total).toBe(1);
    expect(parsed.limit).toBe(30);
    expect(parsed.offset).toBe(0);
    expect(parsed.has_more).toBe(false);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toEqual({
      nome: "Arroz Tio João",
      destino: "stock",
      data_compra: "2026-10-15",
      quantidade_inicial: 10,
      quantidade_restante: 6,
      unidade: "Kg",
      custo_unitario: 5.5,
      custo_total: 55,
      data_validade: "2027-01-01",
    });
  });

  it("update_stock_item_validity calculates relative date from data_compra and persists Catalog Learning", async () => {
    const { tools } = setupStockTools();
    const itemId = "a1111111-1111-4111-8111-111111111111";
    const catalogId = "c1111111-1111-4111-8111-111111111111";

    const rpcMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const catalogUpdateMock = vi.fn(() => ({
      eq: vi.fn().mockResolvedValue({ data: null, error: null }),
    }));

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: itemId,
                    group_id: "g1",
                    nome: "Pão de Forma",
                    product_id: catalogId,
                    data_compra: "2026-11-01",
                  },
                ],
                error: null,
              }),
            })),
          };
        }
        if (table === "product_catalog") {
          return {
            update: catalogUpdateMock,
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

    const result = await tools["update_stock_item_validity"](
      {
        item_id: itemId,
        prazo_dias: 14,
        base_calculo: "data_compra",
      },
      extra,
    );

    // 2026-11-01 + 14 dias = 2026-11-15
    expect(rpcMock).toHaveBeenCalledWith("rpc_bulk_update_stock_validity", {
      p_item_ids: [itemId],
      p_data_validade: "2026-11-15",
      p_nao_aplica: false,
    });
    expect(catalogUpdateMock).toHaveBeenCalledWith({
      validade_padrao_dias: 14,
      perecivel: true,
    });
    expect(result.content[0].text).toContain("2026-11-15");
    expect(result.content[0].text).toContain("catálogo aprendido: validade padrão de 14 dias");
  });

  it("update_stock_item_validity falls back to 'hoje' when data_compra is missing", async () => {
    const { tools } = setupStockTools();
    const itemId = "b2222222-2222-4222-8222-222222222222";
    const rpcMock = vi.fn().mockResolvedValue({ data: null, error: null });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: itemId,
                    group_id: "g1",
                    nome: "Fruta",
                    product_id: null,
                    data_compra: null,
                  },
                ],
                error: null,
              }),
            })),
          };
        }
        if (table === "stock_lots") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                not: vi.fn(() => ({
                  order: vi.fn(() => ({
                    limit: vi.fn(() => ({
                      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                    })),
                  })),
                })),
              })),
            })),
          };
        }
        if (table === "product_catalog") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                ilike: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                })),
              })),
            })),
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

    const result = await tools["update_stock_item_validity"](
      {
        item_id: itemId,
        prazo_dias: 7,
        base_calculo: "data_compra",
      },
      extra,
    );

    expect(rpcMock).toHaveBeenCalledWith(
      "rpc_bulk_update_stock_validity",
      expect.objectContaining({
        p_item_ids: [itemId],
        p_nao_aplica: false,
      }),
    );
    expect(result.content[0].text).toContain("fallback para 'hoje'");
  });

  it("consume_stock_item supports consumir_tudo: true and clears residual expiration date when zeroed", async () => {
    const { tools } = setupStockTools();
    const itemId = "c3333333-3333-4333-8333-333333333333";
    const rpcMock = vi.fn().mockResolvedValue({ data: 1, error: null });
    const stockUpdateMock = vi.fn(() => ({
      eq: vi.fn().mockResolvedValue({ data: null, error: null }),
    }));

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: itemId,
                    group_id: "g1",
                    nome: "Pão Australiano",
                    quantidade: 0.382,
                    unidade: "Kg",
                    data_validade: "2026-11-20",
                    data_validade_alerta: "2026-11-20",
                  },
                ],
                error: null,
              }),
            })),
            update: stockUpdateMock,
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

    const result = await tools["consume_stock_item"](
      {
        item_id: itemId,
        consumir_tudo: true,
      },
      extra,
    );

    expect(rpcMock).toHaveBeenCalledWith("consume_stock_fifo", {
      p_stock_item_id: itemId,
      p_quantidade: 0.382,
      p_tipo: "saida",
      p_observacao: "Consumo rápido",
      p_origem: "quick_consume",
      p_criado_por: "u1",
    });

    expect(stockUpdateMock).toHaveBeenCalledWith({
      data_validade: null,
      data_validade_alerta: null,
    });

    expect(result.content[0].text).toContain("Pão Australiano: 0.382 Kg baixado(s)");
    expect(result.content[0].text).toContain("saldo zerado, alerta de validade limpo");
  });

  it("consume_stock_item supports batch consumption via item_ids and itens array", async () => {
    const { tools } = setupStockTools();
    const id1 = "d4444444-4444-4444-8444-444444444441";
    const id2 = "d4444444-4444-4444-8444-444444444442";
    const rpcMock = vi.fn().mockResolvedValue({ data: 1, error: null });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [
              { id: id1, group_id: "g1", nome: "Maçã", quantidade: 5, unidade: "un" },
              { id: id2, group_id: "g1", nome: "Banana", quantidade: 6, unidade: "un" },
            ],
            error: null,
          }),
        })),
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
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

    const result = await tools["consume_stock_item"](
      {
        itens: [
          { item_id: id1, quantidade: 2 },
          { item_id: id2, consumir_tudo: true },
        ],
      },
      extra,
    );

    expect(rpcMock).toHaveBeenCalledWith(
      "consume_stock_fifo",
      expect.objectContaining({ p_stock_item_id: id1, p_quantidade: 2 }),
    );
    expect(rpcMock).toHaveBeenCalledWith(
      "consume_stock_fifo",
      expect.objectContaining({ p_stock_item_id: id2, p_quantidade: 6 }),
    );
    expect(result.content[0].text).toContain("2 itens em lote");
  });

  it("find_duplicate_stock_items penalizes divergent package specs and highlights possui_item_zerado", async () => {
    // 1. Validar que embalagens divergentes não são agrupadas
    const simOvos = computeStockNameSimilarity("Ovos 20 unidades", "Ovos 5 duzias");
    expect(simOvos).toBeLessThan(0.75);

    const simLeite = computeStockNameSimilarity("Leite Condensado 397g", "Leite Condensado 1kg");
    expect(simLeite).toBeLessThan(0.75);

    // 2. Validar sinalização de possui_item_zerado: true no cluster
    const { tools } = setupStockTools();
    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            is: vi.fn().mockResolvedValue({
              data: [
                {
                  id: "item-active",
                  nome: "Molho de Tomate Tradicional",
                  quantidade: 2,
                  unidade: "un",
                },
                {
                  id: "item-zero",
                  nome: "Molho de Tomate Tradicional",
                  quantidade: 0,
                  unidade: "un",
                },
              ],
              error: null,
            }),
          })),
        })),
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

    const result = await tools["find_duplicate_stock_items"]({}, extra);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.total_grupos_duplicados).toBe(1);
    expect(parsed.duplicados[0].possui_item_zerado).toBe(true);
    expect(parsed.duplicados[0].sugestao_item_principal_id).toBe("item-active");
  });

  it("consume_stock_item rejects item_ids without explicit quantidade or consumir_tudo: true", async () => {
    const { tools } = setupStockTools();
    const itemId = "99240b13-7904-4f19-9784-60db8893834c";

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: {
          rpc: vi.fn(),
          from: vi.fn(),
        },
      },
    };

    const missingQtyRes = await tools["consume_stock_item"](
      {
        item_ids: [itemId],
      },
      extra,
    );
    expect(missingQtyRes.isError).toBe(true);
    expect(missingQtyRes.content[0].text).toContain("[INVALID_INPUT]");
    expect(missingQtyRes.content[0].text).toContain(
      "Informe uma quantidade positiva ou utilize 'consumir_tudo: true' para dar baixa.",
    );
  });

  it("consume_stock_item consolidates duplicate item IDs summing positive quantities", async () => {
    const { tools } = setupStockTools();
    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const rpcMock = vi.fn().mockResolvedValue({ data: 1, error: null });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [{ id: itemId, group_id: "g1", nome: "Iogurte", quantidade: 10, unidade: "un" }],
            error: null,
          }),
        })),
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["consume_stock_item"](
      {
        itens: [
          { item_id: itemId, quantidade: 2 },
          { item_id: itemId, quantidade: 3 },
        ],
      },
      extra,
    );

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith(
      "consume_stock_fifo",
      expect.objectContaining({ p_stock_item_id: itemId, p_quantidade: 5 }),
    );
    expect(result.content[0].text).toContain("5 un baixado(s)");
  });

  it("consume_stock_item throws error when clearing validity alert on zeroed item fails", async () => {
    const { tools } = setupStockTools();
    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const rpcMock = vi.fn().mockResolvedValue({ data: 1, error: null });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [{ id: itemId, group_id: "g1", nome: "Queijo", quantidade: 1, unidade: "un" }],
            error: null,
          }),
        })),
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({
            data: null,
            error: { code: "P0001", message: "falha ao atualizar item" },
          }),
        })),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const clearAlertErrRes = await tools["consume_stock_item"](
      {
        item_id: itemId,
        consumir_tudo: true,
      },
      extra,
    );
    expect(clearAlertErrRes.isError).toBe(true);
    expect(clearAlertErrRes.content[0].text).toContain("[DATABASE_ERROR]");
    expect(clearAlertErrRes.content[0].text).toContain(
      "Falha ao limpar alertas de validade do item zerado.",
    );
    expect(clearAlertErrRes.content[0].text).not.toContain("falha ao atualizar item");
  });

  it("add_stock_item throws error when stock_movements insert fails", async () => {
    const { tools } = setupStockTools();
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            insert: vi.fn(() => ({
              select: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "new-item-123", group_id: "g1", nome: "Arroz" },
                  error: null,
                }),
              })),
            })),
          };
        }
        if (table === "stock_movements") {
          return {
            insert: vi.fn().mockResolvedValue({
              error: { code: "P0002", message: "falha ao auditar movimentacao" },
            }),
          };
        }
        return {};
      }),
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const movementErrRes = await tools["add_stock_item"](
      {
        nome: "Arroz",
        quantidade: 2,
      },
      extra,
    );
    expect(movementErrRes.isError).toBe(true);
    expect(movementErrRes.content[0].text).toContain("[DATABASE_ERROR]");
    expect(movementErrRes.content[0].text).toContain(
      "Falha ao registrar movimentação no histórico de estoque.",
    );
    expect(movementErrRes.content[0].text).not.toContain("falha ao auditar movimentacao");
  });
});

describe("MCP Issue #70 Temporal Ledger (get_stock_as_of)", () => {
  it("get_stock_as_of invokes rpc_get_stock_as_of with normalized end-of-day ISO timestamp", async () => {
    const { tools } = setupInsightTools();
    const rpcMock = vi.fn().mockResolvedValue({
      data: [
        {
          stock_item_id: "item-arroz",
          nome: "Arroz Integral",
          categoria: "Grãos",
          unidade: "Kg",
          quantidade_as_of: 7.5,
          custo_unitario_medio_ref: 6.4,
          valor_estimado_as_of: 48,
          ultimo_movimento_em: "2026-10-14T12:00:00.000Z",
          total_movimentos: 3,
        },
      ],
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
    };

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["get_stock_as_of"](
      {
        as_of: "2026-10-15",
        produto: "Arroz",
        compact: false,
      },
      extra,
    );

    expect(rpcMock).toHaveBeenCalledWith("rpc_get_stock_as_of", {
      p_group_id: "g1",
      p_as_of: "2026-10-15T23:59:59.999Z",
      p_product_search: "Arroz",
    });

    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.as_of).toBe("2026-10-15T23:59:59.999Z");
    expect(parsed.total_itens).toBe(1);
    expect(parsed.valor_total_estimado).toBe(48);
    expect(parsed.itens[0]).toEqual({
      stock_item_id: "item-arroz",
      nome: "Arroz Integral",
      categoria: "Grãos",
      unidade: "Kg",
      quantidade_as_of: 7.5,
      custo_unitario_medio_ref: 6.4,
      valor_estimado_as_of: 48,
      ultimo_movimento_em: "2026-10-14T12:00:00.000Z",
      total_movimentos: 3,
    });
  });

  it("get_stock_as_of falls back to client-side ledger replay when RPC is not available (PGRST202)", async () => {
    const { tools } = setupInsightTools();
    const rpcMock = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function public.rpc_get_stock_as_of" },
    });

    const movementsData = [
      {
        id: "m1",
        stock_item_id: "item-leite",
        tipo: "entrada",
        quantidade: 12,
        custo_unitario_ref: 5,
        criado_em: "2026-10-01T10:00:00.000Z",
        stock_items: { id: "item-leite", nome: "Leite Integral", categoria: "Laticínios", unidade: "L", group_id: "g1" },
      },
      {
        id: "m2",
        stock_item_id: "item-leite",
        tipo: "saida",
        quantidade: 4,
        custo_unitario_ref: 5,
        criado_em: "2026-10-05T10:00:00.000Z",
        stock_items: { id: "item-leite", nome: "Leite Integral", categoria: "Laticínios", unidade: "L", group_id: "g1" },
      },
      {
        id: "m3",
        stock_item_id: "item-leite",
        tipo: "ajuste",
        quantidade: 10,
        custo_unitario_ref: null,
        criado_em: "2026-10-10T10:00:00.000Z",
        stock_items: { id: "item-leite", nome: "Leite Integral", categoria: "Laticínios", unidade: "L", group_id: "g1" },
      },
      {
        id: "m4",
        stock_item_id: "item-leite",
        tipo: "consumo_auto",
        quantidade: 3,
        custo_unitario_ref: 5,
        criado_em: "2026-10-12T10:00:00.000Z",
        stock_items: { id: "item-leite", nome: "Leite Integral", categoria: "Laticínios", unidade: "L", group_id: "g1" },
      },
    ];

    const limitMock = vi.fn().mockResolvedValue({ data: movementsData, error: null });
    const orderMock = vi.fn(() => ({ limit: limitMock }));
    const lteMock = vi.fn(() => ({ order: orderMock }));
    const eqMock = vi.fn(() => ({ lte: lteMock }));

    const selectMock = vi.fn(() => ({ eq: eqMock }));
    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        expect(table).toBe("stock_movements");
        return {
          select: selectMock,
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

    const result = await tools["get_stock_as_of"](
      {
        as_of: "2026-10-15T12:00:00Z",
        compact: false,
      },
      extra,
    );

    expect(selectMock).toHaveBeenCalledWith(
      expect.stringContaining("stock_items!stock_movements_stock_item_id_fkey!inner("),
    );
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.total_itens).toBe(1);
    expect(parsed.itens[0].quantidade_as_of).toBe(7);
    expect(parsed.itens[0].custo_unitario_medio_ref).toBe(5);
    expect(parsed.itens[0].valor_estimado_as_of).toBe(35);
    expect(parsed.itens[0].total_movimentos).toBe(4);
  });

  it("get_stock_as_of throws clear validation error when as_of is invalid", async () => {
    const { tools } = setupInsightTools();
    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: {},
      },
    };

    const invalidAsOfRes = await tools["get_stock_as_of"]({ as_of: "data-invalida" }, extra);
    expect(invalidAsOfRes.isError).toBe(true);
    expect(invalidAsOfRes.content[0].text).toContain("[INVALID_INPUT]");
    expect(invalidAsOfRes.content[0].text).toContain("Parâmetro 'as_of' inválido");
  });
});

describe("MCP Issue #79 Supabase Query Fixes (insights.ts)", () => {
  it("get_consumption_history disambiguates stock_items FK via stock_movements_stock_item_id_fkey", async () => {
    const { tools } = setupInsightTools();
    const rows = [
      {
        criado_em: "2026-12-01T12:00:00.000Z",
        quantidade: 2,
        tipo: "consumo",
        stock_items: { nome: "Arroz 5kg", unidade: "Pct", group_id: "g1" },
      },
    ];
    const limitMock = vi.fn().mockResolvedValue({ data: rows, error: null });
    const orderMock = vi.fn(() => ({ limit: limitMock }));
    const gteMock = vi.fn(() => ({ order: orderMock }));
    const inMock = vi.fn(() => ({ gte: gteMock }));
    const eqMock = vi.fn(() => ({ in: inMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        expect(table).toBe("stock_movements");
        return { select: selectMock };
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

    const result = await tools["get_consumption_history"]({ dias: 30 }, extra);
    expect(selectMock).toHaveBeenCalledWith(
      "criado_em, quantidade, tipo, stock_items!stock_movements_stock_item_id_fkey!inner(nome, unidade, group_id)",
    );
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed).toEqual({
      total: 1,
      limit: 30,
      offset: 0,
      has_more: false,
      items: [
        {
          data: "2026-12-01T12:00:00.000Z",
          nome: "Arroz 5kg",
          unidade: "Pct",
          quantidade: 2,
        },
      ],
    });
  });

  it("get_price_trend selects valid store_price_history columns (loja, filial_nome, filial_id) instead of loja_nome", async () => {
    const { tools } = setupInsightTools();
    const rows = [
      {
        data_cotacao: "2026-12-01",
        preco: 24.9,
        loja: "tenda",
        filial_nome: "Tenda Campinas",
        filial_id: 12,
      },
    ];
    const limitMock = vi.fn().mockResolvedValue({ data: rows, error: null });
    const orderMock = vi.fn(() => ({ limit: limitMock }));
    const gteMock = vi.fn(() => ({ order: orderMock }));
    const ilikeMock = vi.fn(() => ({ gte: gteMock }));
    const selectMock = vi.fn<(cols: string) => { ilike: typeof ilikeMock }>(() => ({
      ilike: ilikeMock,
    }));

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        expect(table).toBe("store_price_history");
        return { select: selectMock };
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

    const result = await tools["get_price_trend"]({ produto: "Arroz", dias: 30 }, extra);
    expect(selectMock).toHaveBeenCalledWith("data_cotacao, preco, loja, filial_nome, filial_id");
    expect(selectMock.mock.calls[0]?.[0]).not.toContain("loja_nome");
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed).toEqual(rows);
  });
});

describe("MCP Stock Incidents (GH #115)", () => {
  it("register_stock_incident calls rpc_register_stock_loss with resolved quantities and shopping list flag", async () => {
    const { tools } = setupStockTools();
    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        incident_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        processed_items: 2,
        total_cost: 32.5,
        shopping_list_added: 1,
      },
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        expect(table).toBe("stock_items");
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockResolvedValue({
            data: [
              {
                id: "11111111-1111-4111-8111-111111111111",
                group_id: "g1",
                nome: "Leite Integral",
                quantidade: 3,
                unidade: "L",
              },
              {
                id: "22222222-2222-4222-8222-222222222222",
                group_id: "g1",
                nome: "Iogurte Natural",
                quantidade: 4,
                unidade: "Un",
              },
            ],
            error: null,
          }),
        };
      }),
    };

    const extra = {
      authInfo: {
        userId: "u-inc-1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const result = await tools["register_stock_incident"](
      {
        titulo: "Queda de energia",
        categoria: "energia",
        tipo: "perda",
        adicionar_lista_compras: true,
        itens: [
          {
            item_id: "11111111-1111-4111-8111-111111111111",
            consumir_tudo: true,
          },
          {
            item_id: "22222222-2222-4222-8222-222222222222",
            quantidade: 2,
            tipo: "descarte",
            adicionar_lista_compras: false,
          },
        ],
      },
      extra,
    );

    expect(result.isError).toBeFalsy();
    expect(rpcMock).toHaveBeenCalledWith("rpc_register_stock_loss", {
      p_group_id: "g1",
      p_items: [
        {
          stock_item_id: "11111111-1111-4111-8111-111111111111",
          quantidade: 3,
          tipo: "perda",
          observacao: null,
          add_to_shopping_list: true,
        },
        {
          stock_item_id: "22222222-2222-4222-8222-222222222222",
          quantidade: 2,
          tipo: "descarte",
          observacao: null,
          add_to_shopping_list: false,
        },
      ],
      p_incident_id: null,
      p_create_incident: true,
      p_titulo: "Queda de energia",
      p_categoria: "energia",
      p_ocorrido_em: null,
      p_observacoes: null,
      p_add_to_shopping_list: true,
      p_origem: "loss_incident",
      p_criado_por: "u-inc-1",
    });

    const parsed = JSON.parse(result.content[0].text) as {
      ok: boolean;
      incident_id: string;
      items_processed: number;
      custo_total_estimado: number;
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.incident_id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(parsed.items_processed).toBe(2);
    expect(parsed.custo_total_estimado).toBe(32.5);
  });

  it("list_stock_incidents lists incidents and optionally includes linked stock_movements", async () => {
    const { tools } = setupStockTools();

    const incidentRows = [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        group_id: "g1",
        titulo: "Queda de energia",
        categoria: "queda_energia",
        ocorrido_em: "2026-12-22T10:00:00.000Z",
        observacoes: "Geladeira desligada",
        custo_total_estimado: 45.5,
        criado_por: "u1",
        criado_em: "2026-12-22T10:05:00.000Z",
      },
    ];
    const movementRows = [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        stock_item_id: "11111111-1111-4111-8111-111111111111",
        incident_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        tipo: "perda",
        quantidade: 2,
        unidade: "L",
        custo_unitario_ref: 5.5,
        observacao: "Azedou",
        origem: "loss_incident",
        criado_em: "2026-12-22T10:05:00.000Z",
      },
    ];

    const incidentsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      then: (onFulfilled: (v: unknown) => unknown) =>
        Promise.resolve({ data: incidentRows, error: null }).then(onFulfilled),
    };

    const movementsQuery = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: movementRows, error: null }),
    };

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_incidents") return incidentsQuery;
        if (table === "stock_movements") return movementsQuery;
        throw new Error(`Unexpected table ${table}`);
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

    const result = await tools["list_stock_incidents"](
      { categoria: "queda_energia", incluir_movimentos: true },
      extra,
    );

    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(result.content[0].text) as {
      total: number;
      incidents: Array<{ id: string; movimentos: Array<{ tipo: string; origem: string }> }>;
    };
    expect(parsed.total).toBe(1);
    expect(parsed.incidents[0].id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(parsed.incidents[0].movimentos).toHaveLength(1);
    expect(parsed.incidents[0].movimentos[0].tipo).toBe("perda");
    expect(parsed.incidents[0].movimentos[0].origem).toBe("loss_incident");
  });

  it("consume_stock_item routes to rpc_register_stock_loss when incident_id is provided and maps vencido to descarte", async () => {
    const { tools } = setupStockTools();
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ incident_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }],
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockResolvedValue({
          data: [
            {
              id: "99240b13-7904-4f19-9784-60db8893834c",
              group_id: "g1",
              nome: "Iogurte",
              quantidade: 2,
              unidade: "Un",
            },
          ],
          error: null,
        }),
      })),
    };

    const extra = {
      authInfo: {
        userId: "u-test-123",
        groups: [{ id: "g1" }],
        scopes: ["read", "write"],
        supabase: fakeSupabase,
      },
    };

    const resWithIncident = await tools["consume_stock_item"](
      {
        item_id: "99240b13-7904-4f19-9784-60db8893834c",
        quantidade: 2,
        tipo: "vencido",
        incident_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      },
      extra,
    );

    expect(resWithIncident.isError).toBeFalsy();
    expect(rpcMock).toHaveBeenCalledWith("rpc_register_stock_loss", {
      p_group_id: "g1",
      p_items: [
        {
          stock_item_id: "99240b13-7904-4f19-9784-60db8893834c",
          quantidade: 2,
          tipo: "descarte",
          observacao: "Baixa por vencido",
          add_to_shopping_list: false,
        },
      ],
      p_incident_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      p_create_incident: false,
      p_titulo: null,
      p_categoria: "outro",
      p_ocorrido_em: null,
      p_observacoes: "Baixa por vencido",
      p_add_to_shopping_list: false,
      p_origem: "loss_incident",
      p_criado_por: "u-test-123",
    });

    // Without incident_id, tipo 'vencido' must map to 'descarte' for stock_movements CHECK constraint
    const resWithoutIncident = await tools["consume_stock_item"](
      {
        item_id: "99240b13-7904-4f19-9784-60db8893834c",
        quantidade: 1,
        tipo: "vencido",
      },
      extra,
    );
    expect(resWithoutIncident.isError).toBeFalsy();
    expect(rpcMock).toHaveBeenCalledWith("consume_stock_fifo", {
      p_stock_item_id: "99240b13-7904-4f19-9784-60db8893834c",
      p_quantidade: 1,
      p_tipo: "descarte",
      p_observacao: "Baixa por vencido",
      p_origem: "quick_consume",
      p_criado_por: "u-test-123",
    });
  });
});

describe("MCP Stock Archiving (GH #151)", () => {
  it("get_stock_items supports include_archived, filtro 'arquivados', and missing archived_at fallback", async () => {
    const { tools } = setupStockTools();

    const notMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "item-arch",
          nome: "Panetone",
          categoria: "Sazonais",
          quantidade: 1,
          unidade: "Un",
          data_validade_alerta: null,
          archived_at: "2026-12-30T10:00:00Z",
        },
      ],
      error: null,
    });
    const eqMock = vi.fn(() => ({
      not: notMock,
      is: vi.fn().mockResolvedValue({
        data: [
          {
            id: "item-active",
            nome: "Arroz",
            categoria: "Grãos",
            quantidade: 2,
            unidade: "Kg",
            data_validade_alerta: null,
            archived_at: null,
          },
        ],
        error: null,
      }),
    }));

    const fakeSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: eqMock,
        })),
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

    const archivedOnlyRes = await tools["get_stock_items"]({ filtro: "arquivados" }, extra);
    expect(notMock).toHaveBeenCalledWith("archived_at", "is", null);
    const archivedOnly = JSON.parse(archivedOnlyRes.content[0].text);
    expect(archivedOnly.items).toEqual([
      {
        id: "item-arch",
        nome: "Panetone",
        categoria: "Sazonais",
        quantidade: 1,
        unidade: "Un",
        data_validade_alerta: null,
        archived_at: "2026-12-30T10:00:00Z",
      },
    ]);

    // include_archived: true não chama .is/.not
    const eqIncludeMock = vi.fn().mockResolvedValue({
      data: [
        { id: "item-active", nome: "Arroz", archived_at: null },
        { id: "item-arch", nome: "Panetone", archived_at: "2026-12-30T10:00:00Z" },
      ],
      error: null,
    });
    const extraInclude = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: {
          from: vi.fn(() => ({
            select: vi.fn(() => ({
              eq: eqIncludeMock,
            })),
          })),
        },
      },
    };

    const includeRes = await tools["get_stock_items"]({ include_archived: true }, extraInclude);
    const includeParsed = JSON.parse(includeRes.content[0].text);
    expect(includeParsed.total).toBe(2);

    // Fallback quando coluna archived_at não existe no banco remoto
    let queryCount = 0;
    const extraFallback = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: {
          from: vi.fn(() => ({
            select: vi.fn(() => {
              queryCount++;
              if (queryCount === 1) {
                return {
                  eq: vi.fn(() => ({
                    is: vi.fn().mockResolvedValue({
                      data: null,
                      error: { code: "42703", message: "column stock_items.archived_at does not exist" },
                    }),
                  })),
                };
              }
              return {
                eq: vi.fn().mockResolvedValue({
                  data: [{ id: "item-legacy", nome: "Feijão", quantidade: 1, unidade: "Kg" }],
                  error: null,
                }),
              };
            }),
          })),
        },
      },
    };

    const fallbackRes = await tools["get_stock_items"]({}, extraFallback);
    const fallbackParsed = JSON.parse(fallbackRes.content[0].text);
    expect(fallbackParsed.total).toBe(1);
    expect(fallbackParsed.items[0].nome).toBe("Feijão");
  });

  it("archive_stock_item supports single/bulk archive and restore via RPC, dry_run, and validation", async () => {
    const { tools } = setupStockTools();
    const id1 = "11111111-1111-4111-8111-111111111111";
    const id2 = "22222222-2222-4222-8222-222222222222";
    const rpcMock = vi.fn().mockResolvedValue({ data: [], error: null });

    const allItems = [
      { id: id1, group_id: "g1", nome: "Panetone", quantidade: 2, unidade: "Un", archived_at: null },
      { id: id2, group_id: "g1", nome: "Chocotone", quantidade: 1, unidade: "Un", archived_at: null },
    ];
    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn((_col: string, ids: string[]) =>
            Promise.resolve({
              data: allItems.filter((item) => ids.includes(item.id)),
              error: null,
            }),
          ),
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

    // dry_run não chama rpc
    const dryRunRes = await tools["archive_stock_item"](
      { item_ids: [id1, id2], arquivado: true, dry_run: true },
      extra,
    );
    expect(rpcMock).not.toHaveBeenCalled();
    const dryPayload = JSON.parse(dryRunRes.content[0].text);
    expect(dryPayload.dry_run).toBe(true);
    expect(dryPayload.action).toBe("archive_stock_item");
    expect(dryPayload.preserves_history).toBe(true);
    expect(dryPayload.items).toHaveLength(2);

    // Arquivamento em lote via RPC
    const archiveRes = await tools["archive_stock_item"](
      { item_ids: [id1, id2], arquivado: true },
      extra,
    );
    expect(archiveRes.isError).toBeUndefined();
    expect(rpcMock).toHaveBeenCalledWith("rpc_archive_stock_items", {
      p_item_ids: [id1, id2],
      p_archived: true,
    });
    expect(archiveRes.content[0].text).toContain("arquivado(s) com sucesso");

    // Restauração de item único via RPC
    const restoreRes = await tools["archive_stock_item"](
      { item_id: id1, arquivado: false },
      extra,
    );
    expect(restoreRes.isError).toBeUndefined();
    expect(rpcMock).toHaveBeenCalledWith("rpc_archive_stock_items", {
      p_item_ids: [id1],
      p_archived: false,
    });

    // Fallback para update direto se RPC ainda não existir (PGRST202)
    const fallbackInMock = vi.fn().mockResolvedValue({ error: null });
    const fallbackUpdateMock = vi.fn(() => ({ in: fallbackInMock }));
    const fallbackExtra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: {
          rpc: vi.fn().mockResolvedValue({
            data: null,
            error: { code: "PGRST202", message: "Could not find the function rpc_archive_stock_items" },
          }),
          from: vi.fn(() => ({
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [{ id: id1, group_id: "g1", nome: "Panetone", archived_at: null }],
                error: null,
              }),
            })),
            update: fallbackUpdateMock,
          })),
        },
      },
    };
    const fallbackRes = await tools["archive_stock_item"]({ item_id: id1, arquivado: true }, fallbackExtra);
    expect(fallbackRes.isError).toBeUndefined();
    expect(fallbackUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ archived_at: expect.any(String) }),
    );
    expect(fallbackInMock).toHaveBeenCalledWith("id", [id1]);

    // Read-only key bloqueada
    const readOnlyExtra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };
    await expect(tools["archive_stock_item"]({ item_id: id1 }, readOnlyExtra)).rejects.toThrow();

    // Input vazio retorna INVALID_INPUT
    const emptyRes = await tools["archive_stock_item"]({}, extra);
    expect(emptyRes.isError).toBe(true);
    expect(emptyRes.content[0].text).toContain("[INVALID_INPUT]");
  });

  it("update_stock_item also supports arquivado boolean field", async () => {
    const { tools } = setupStockTools();
    const itemId = "99240b13-7904-4f19-9784-60db8893834c";
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: updateEqMock }));

    const extra = {
      authInfo: {
        userId: "u1",
        groups: [{ id: "g1", nome: "Casa" }],
        scopes: ["read", "write"],
        supabase: {
          from: vi.fn(() => ({
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: itemId, group_id: "g1", nome: "Panetone" },
                  error: null,
                }),
              })),
            })),
            update: updateMock,
          })),
        },
      },
    };

    await tools["update_stock_item"]({ item_id: itemId, arquivado: true }, extra);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ archived_at: expect.any(String) }),
    );

    await tools["update_stock_item"]({ item_id: itemId, arquivado: false }, extra);
    expect(updateMock).toHaveBeenCalledWith({ archived_at: null });
  });
});

describe("MCP Parity GH #178 (Marca no Lote, Moda de Pacote, p_lot_id e Merge)", () => {
  it("get_stock_items retorna equivalencia_texto pela moda de pack_size, chips de marcas e lotes", async () => {
    const { tools } = setupStockTools();
    const lotsData = [
      {
        id: "lot-1",
        stock_item_id: "si-arroz",
        marca: "Camil",
        nome_original: "Arroz Tipo 1 Camil 5kg",
        pack_size: 5,
        pack_unit: "Kg",
        pack_label: "pacote",
        quantidade_inicial: 10,
        quantidade_restante: 10,
        unidade: "Kg",
        custo_unitario: 5.5,
        data_compra: "2026-12-20",
        data_validade: "2027-10-01",
      },
      {
        id: "lot-2",
        stock_item_id: "si-arroz",
        marca: "Namorado",
        nome_original: "Arroz Tipo 1 Namorado 5kg",
        pack_size: 5,
        pack_unit: "Kg",
        pack_label: "pacote",
        quantidade_inicial: 5,
        quantidade_restante: 5,
        unidade: "Kg",
        custo_unitario: 5.2,
        data_compra: "2026-12-22",
        data_validade: "2027-11-01",
      },
      {
        id: "lot-3",
        stock_item_id: "si-arroz",
        marca: "Tio João",
        nome_original: "Arroz Tipo 1 Tio João 1kg",
        pack_size: 1,
        pack_unit: "Kg",
        pack_label: "pacote",
        quantidade_inicial: 1,
        quantidade_restante: 1,
        unidade: "Kg",
        custo_unitario: 7.0,
        data_compra: "2026-12-25",
        data_validade: "2027-12-01",
      },
    ];

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            is: vi.fn().mockResolvedValue({
              data: [
                {
                  id: "si-arroz",
                  nome: "Arroz Tipo 1",
                  categoria: "Grãos",
                  quantidade: 16,
                  quantidade_minima: 2,
                  unidade: "Kg",
                  data_validade_alerta: "2027-10-01",
                  validade_nao_aplica: false,
                },
              ],
              error: null,
            }),
          };
        }
        if (table === "stock_lots") {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: lotsData, error: null }),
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
        scopes: ["read"],
        supabase: fakeSupabase,
      },
    };

    const res = await tools["get_stock_items"]({ compact: false }, extra);
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].equivalencia_texto).toBe("16 kg · ≈ 3,2 pct de 5 kg");
    expect(parsed.items[0].marcas).toEqual([
      { marca: "Camil", quantidade: 10, unidade: "Kg" },
      { marca: "Namorado", quantidade: 5, unidade: "Kg" },
      { marca: "Tio João", quantidade: 1, unidade: "Kg" },
    ]);
    expect(parsed.items[0].lotes).toHaveLength(3);
  });

  it("consume_stock_item suporta lot_id enviando p_lot_id para consume_stock_fifo", async () => {
    const { tools } = setupStockTools();
    const rpcMock = vi.fn().mockResolvedValue({ data: 5, error: null });
    const itemId = "11111111-1111-4111-8111-111111111111";
    const lotCamilId = "33333333-3333-4333-8333-333333333333";

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn().mockReturnThis(),
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: itemId,
                  group_id: "g1",
                  nome: "Arroz Tipo 1",
                  quantidade: 10,
                  quantidade_minima: 2,
                  unidade: "Kg",
                  auto_adicionar_lista: true,
                  na_lista: false,
                },
              ],
              error: null,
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

    const res = await tools["consume_stock_item"](
      { item_id: itemId, lot_id: lotCamilId, quantidade: 5 },
      extra,
    );

    expect(res.isError).toBeUndefined();
    expect(rpcMock).toHaveBeenCalledWith("consume_stock_fifo", {
      p_stock_item_id: itemId,
      p_quantidade: 5,
      p_tipo: "saida",
      p_observacao: "Consumo rápido",
      p_origem: "quick_consume",
      p_criado_por: "u1",
      p_lot_id: lotCamilId,
    });
  });

  it("add_stock_item consolida marcas no mesmo produto base sem misturar Arroz Integral", async () => {
    const { tools } = setupStockTools();
    const updateEqSelectMaybe = vi.fn().mockResolvedValue({
      data: { id: "si-arroz", nome: "Arroz Tipo 1", quantidade: 10, unidade: "Kg" },
      error: null,
    });
    const lotsInsertMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: { id: "lot-new" }, error: null }),
      }),
    });
    const movementsInsertMock = vi.fn().mockResolvedValue({ error: null });

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  { id: "si-arroz", nome: "Arroz Tipo 1", unidade: "Kg", quantidade: 5 },
                  { id: "si-integral", nome: "Arroz Integral", unidade: "Kg", quantidade: 2 },
                ],
                error: null,
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({ maybeSingle: updateEqSelectMaybe }),
              }),
            }),
          };
        }
        if (table === "stock_lots") {
          return { insert: lotsInsertMock };
        }
        if (table === "stock_movements") {
          return { insert: movementsInsertMock };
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

    const res = await tools["add_stock_item"](
      {
        nome: "Arroz Tipo 1 Namorado 5kg",
        quantidade: 5,
        unidade: "Kg",
        categoria: "Grãos",
      },
      extra,
    );

    expect(res.isError).toBeUndefined();
    expect(lotsInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        stock_item_id: "si-arroz",
        marca: "Namorado",
        nome_original: "Arroz Tipo 1 Namorado 5kg",
        pack_size: 5,
        pack_unit: "Kg",
      }),
    );
  });

  it("find_duplicate_stock_items agrupa marcas de Arroz Tipo 1 sem agrupar Arroz Integral", () => {
    const simSame = computeStockNameSimilarity("Arroz Tipo 1 Camil 5kg", "Arroz Tipo 1 Tio João 1kg");
    const simDiffVariant = computeStockNameSimilarity("Arroz Tipo 1 Camil 5kg", "Arroz Integral Camil 1kg");

    expect(simSame).toBeGreaterThanOrEqual(0.75);
    expect(simDiffVariant).toBeLessThan(0.5);
  });

  it("add_item_to_list persiste marca, produto_base e pack_size", async () => {
    const tools: Record<
      string,
      (
        args: Record<string, unknown>,
        extra: unknown,
      ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>
    > = {};
    const mockServer = {
      registerTool: vi.fn((name: string, _config: unknown, handler: unknown) => {
        tools[name] = handler as typeof tools[string];
      }),
    };
    registerListTools(mockServer as unknown);

    const insertMock = vi.fn().mockResolvedValue({ error: null });
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "shopping_lists") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { id: "list-1" }, error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "items") {
          return { insert: insertMock };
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

    const res = await tools["add_item_to_list"](
      {
        nome: "*K* FEIJAO PRETO TIPO 1 ROSALITO 1Kg",
        quantidade: "2 pct",
        categoria: "Grãos",
      },
      extra,
    );

    expect(res.isError).toBeUndefined();
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        marca: "Rosalito",
        produto_base: "Feijao Preto Tipo 1",
        pack_size: 1,
        pack_unit: "Kg",
        pack_label: "pct",
      }),
    );
  });

  it("merge_stock_items preserva marcas e embalagens nos lotes ao consolidar itens legados", async () => {
    const { tools } = setupStockTools();
    const targetId = "11111111-1111-4111-8111-111111111111";
    const sourceId = "22222222-2222-4222-8222-222222222222";

    const lotRowUpdateEqMock = vi.fn().mockResolvedValue({ error: null });
    const lotsTransferInMock = vi.fn().mockResolvedValue({ error: null });
    const stockUpdateEqMock = vi.fn().mockResolvedValue({ error: null });
    const stockUpdateMock = vi.fn(() => ({ eq: stockUpdateEqMock }));

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: targetId,
                    group_id: "g1",
                    nome: "Arroz Tipo 1 Camil 5kg",
                    quantidade: 10,
                    quantidade_minima: 2,
                    unidade: "Kg",
                    validade_nao_aplica: false,
                    auto_adicionar_lista: false,
                  },
                  {
                    id: sourceId,
                    group_id: "g1",
                    nome: "Arroz Tipo 1 Namorado 5kg",
                    quantidade: 5,
                    quantidade_minima: 1,
                    unidade: "Kg",
                    validade_nao_aplica: false,
                    auto_adicionar_lista: true,
                  },
                ],
                error: null,
              }),
            })),
            delete: vi.fn(() => ({ in: vi.fn().mockResolvedValue({ error: null }) })),
            update: stockUpdateMock,
          };
        }
        if (table === "stock_lots") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "lot-namorado-1",
                    stock_item_id: sourceId,
                    marca: null,
                    nome_original: null,
                    pack_size: 5,
                    pack_unit: "Kg",
                    pack_label: "pct",
                  },
                ],
                error: null,
              }),
            })),
            update: vi.fn(() => ({
              eq: lotRowUpdateEqMock,
              in: lotsTransferInMock,
            })),
          };
        }
        if (table === "stock_movements") {
          return {
            update: vi.fn(() => ({ in: vi.fn().mockResolvedValue({ error: null }) })),
            insert: vi.fn().mockResolvedValue({ error: null }),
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

    const res = await tools["merge_stock_items"](
      {
        target_item_id: targetId,
        source_item_ids: [sourceId],
        target_nome: "Arroz Tipo 1",
      },
      extra,
    );

    expect(res.isError).toBeUndefined();
    expect(lotRowUpdateEqMock).toHaveBeenCalledWith("id", "lot-namorado-1");
    expect(lotsTransferInMock).toHaveBeenCalledWith("stock_item_id", [sourceId]);
    expect(stockUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "Arroz Tipo 1",
        quantidade: 15,
      }),
    );
  });

  it("merge_stock_items preserva marca/nome_original e cria lote legado para o item alvo antes de renomear", async () => {
    const { tools } = setupStockTools();
    const targetId = "11111111-1111-4111-8111-111111111111";
    const sourceId = "22222222-2222-4222-8222-222222222222";

    const lotInsertMock = vi.fn().mockResolvedValue({ error: null });
    const lotRowUpdateEqMock = vi.fn().mockResolvedValue({ error: null });
    const lotsTransferInMock = vi.fn().mockResolvedValue({ error: null });
    const stockUpdateMock = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: targetId,
                    group_id: "g1",
                    nome: "Arroz Tipo 1 Camil 5kg",
                    quantidade: 10,
                    quantidade_minima: 2,
                    unidade: "Kg",
                    validade_nao_aplica: false,
                    auto_adicionar_lista: false,
                  },
                  {
                    id: sourceId,
                    group_id: "g1",
                    nome: "Arroz Tipo 1 Namorado 5kg",
                    quantidade: 5,
                    quantidade_minima: 1,
                    unidade: "Kg",
                    validade_nao_aplica: false,
                    auto_adicionar_lista: true,
                  },
                ],
                error: null,
              }),
            })),
            delete: vi.fn(() => ({ in: vi.fn().mockResolvedValue({ error: null }) })),
            update: stockUpdateMock,
          };
        }
        if (table === "stock_lots") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "lot-namorado-1",
                    stock_item_id: sourceId,
                    marca: null,
                    nome_original: null,
                    pack_size: 5,
                    pack_unit: "Kg",
                    pack_label: "pct",
                  },
                ],
                error: null,
              }),
            })),
            update: vi.fn(() => ({
              eq: lotRowUpdateEqMock,
              in: lotsTransferInMock,
            })),
            insert: lotInsertMock,
          };
        }
        if (table === "stock_movements") {
          return {
            update: vi.fn(() => ({ in: vi.fn().mockResolvedValue({ error: null }) })),
            insert: vi.fn().mockResolvedValue({ error: null }),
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

    const res = await tools["merge_stock_items"](
      {
        target_item_id: targetId,
        source_item_ids: [sourceId],
        target_nome: "Arroz Tipo 1",
      },
      extra,
    );

    expect(res.isError).toBeUndefined();
    expect(lotInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        stock_item_id: targetId,
        marca: "Camil",
        nome_original: "Arroz Tipo 1 Camil 5kg",
        quantidade_restante: 10,
        pack_size: 5,
      }),
    );
    expect(lotRowUpdateEqMock).toHaveBeenCalledWith("id", "lot-namorado-1");
  });

  it("get_stock_items, add_stock_item e add_item_to_list propagam erros 42703/PGRST204 das novas colunas sem fallback silencioso", async () => {
    const { tools: stockTools } = setupStockTools();
    const listTools: Record<
      string,
      (
        args: Record<string, unknown>,
        extra: unknown,
      ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>
    > = {};
    registerListTools({
      registerTool: vi.fn((name: string, _config: unknown, handler: unknown) => {
        listTools[name] = handler as typeof listTools[string];
      }),
    } as unknown);

    const missingColError = { code: "42703", message: "column marca does not exist" };
    const fakeSupabase = {
      from: vi.fn((table: string) => {
        if (table === "stock_items") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                is: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: "si-arroz",
                      nome: "Arroz Tipo 1",
                      categoria: "Grãos",
                      quantidade: 5,
                      quantidade_minima: 1,
                      unidade: "Kg",
                    },
                  ],
                  error: null,
                }),
              }),
            }),
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "si-new", nome: "Arroz Tipo 1", unidade: "Kg", quantidade: 5 },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "stock_lots") {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: null, error: missingColError }),
            }),
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: missingColError }),
              }),
            }),
          };
        }
        if (table === "shopping_lists") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { id: "list-1" }, error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "items") {
          return {
            insert: vi.fn().mockResolvedValue({ error: missingColError }),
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

    const getRes = await stockTools["get_stock_items"]({ compact: false }, extra);
    expect(getRes.isError).toBe(true);
    expect(getRes.content[0].text).toContain("[DATABASE_ERROR]");

    const addStockRes = await stockTools["add_stock_item"](
      { nome: "Arroz Tipo 1 Camil 5kg", quantidade: 5, unidade: "Kg" },
      extra,
    );
    expect(addStockRes.isError).toBe(true);
    expect(addStockRes.content[0].text).toContain("[DATABASE_ERROR]");

    const addListRes = await listTools["add_item_to_list"](
      { nome: "Arroz Tipo 1 Camil 5kg", quantidade: "1 pct", categoria: "Grãos" },
      extra,
    );
    expect(addListRes.isError).toBe(true);
    expect(addListRes.content[0].text).toContain("[DATABASE_ERROR]");
  });
});

