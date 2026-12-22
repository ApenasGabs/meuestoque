import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { registerFreezerTools } from "./freezer";
import { computeSuggestedFreezerExpiry } from "../../domain/freezerRules";

type ToolHandler = (
  args: Record<string, unknown>,
  extra: unknown,
) => Promise<{ isError?: boolean; content: Array<{ type: string; text: string }> }>;

interface RegisteredToolMeta {
  config: {
    title: string;
    description: string;
    inputSchema: { safeParse: (input: unknown) => { success: boolean } };
  };
  handler: ToolHandler;
}

const GROUP_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_GROUP_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ITEM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const makeRow = (overrides: Record<string, unknown> = {}) => ({
  id: ITEM_ID,
  group_id: GROUP_ID,
  created_by: USER_ID,
  nome: "Feijao Caseiro",
  origem: "caseiro",
  categoria_freezer: "pratos_prontos",
  tags: ["almoco", "proteina"],
  data_congelamento: "2026-12-01",
  validade_congelado: "2027-03-01",
  dias_validade_descongelado: 3,
  sugestao_automatica_validade: true,
  quantidade: 2,
  unidade: "pote",
  porcoes_por_recipiente: 4,
  peso_estimado: 500,
  tipo_embalagem: "pote_plastico",
  compartimento: "gaveta_meio_1",
  status: "congelado",
  data_inicio_descongelamento: null,
  limite_consumo_descongelado: null,
  metodo_descongelamento: "microondas",
  observacoes: "Temperado com louro",
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-01T10:00:00.000Z",
  ...overrides,
});

const setupFreezerTools = () => {
  const tools: Record<string, RegisteredToolMeta> = {};
  const mockServer = {
    registerTool: vi.fn((name: string, config: unknown, handler: unknown) => {
      tools[name] = {
        config: config as RegisteredToolMeta["config"],
        handler: handler as ToolHandler,
      };
    }),
  };
  registerFreezerTools(mockServer as unknown);
  return { tools, mockServer };
};

const makeAuthExtra = (
  supabase: unknown,
  scopes: Array<"read" | "write"> = ["read", "write"],
  groups = [{ id: GROUP_ID, nome: "Casa Principal" }],
) => ({
  authInfo: {
    supabase,
    userId: USER_ID,
    groups,
    scopes,
    authMethod: "api_key" as const,
  },
});

const createSelectQueryMock = (result: { data: unknown; error: unknown }) => {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    single: vi.fn().mockResolvedValue(result),
    then: (resolve: (val: { data: unknown; error: unknown }) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  return chain;
};

describe("MCP Tools (Freezer / Produtos Congelados)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("registers all 5 freezer tools with valid Zod schemas", () => {
    const { tools, mockServer } = setupFreezerTools();
    expect(mockServer.registerTool).toHaveBeenCalledTimes(5);
    expect(Object.keys(tools)).toEqual([
      "list_freezer_items",
      "add_freezer_item",
      "start_freezer_thaw",
      "update_freezer_item_status",
      "get_freezer_alerts",
    ]);

    expect(
      tools.add_freezer_item.config.inputSchema.safeParse({ nome: "Lasanha Bolonhesa" }).success,
    ).toBe(true);
    expect(tools.add_freezer_item.config.inputSchema.safeParse({ nome: "" }).success).toBe(false);
    expect(
      tools.start_freezer_thaw.config.inputSchema.safeParse({ item_id: "not-a-uuid" }).success,
    ).toBe(false);
    expect(
      tools.start_freezer_thaw.config.inputSchema.safeParse({ item_id: ITEM_ID }).success,
    ).toBe(true);
    expect(
      tools.update_freezer_item_status.config.inputSchema.safeParse({
        item_id: ITEM_ID,
        porcoes_consumidas: 0.0005,
      }).success,
    ).toBe(false);
  });

  describe("list_freezer_items", () => {
    it("lists active items by default and computes portions and compartment labels", async () => {
      const { tools } = setupFreezerTools();
      const query = createSelectQueryMock({
        data: [
          makeRow({ id: ITEM_ID, nome: "Feijao Caseiro", quantidade: 2, porcoes_por_recipiente: 4 }),
          makeRow({
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            nome: "File de Frango",
            categoria_freezer: "carnes_aves_peixes",
            quantidade: 1,
            porcoes_por_recipiente: 3,
            compartimento: "gaveta_superior_rapido",
          }),
        ],
        error: null,
      });
      const supabase = { from: vi.fn().mockReturnValue(query) };

      const res = await tools.list_freezer_items.handler({}, makeAuthExtra(supabase, ["read"]));
      const parsed = JSON.parse(res.content[0].text) as {
        group_id: string;
        total_itens: number;
        total_porcoes: number;
        itens: Array<{ nome: string; porcoes_disponiveis: number; compartimento_label: string }>;
      };

      expect(supabase.from).toHaveBeenCalledWith("freezer_items");
      expect(query.eq).toHaveBeenCalledWith("group_id", GROUP_ID);
      expect(query.in).toHaveBeenCalledWith("status", ["congelado", "descongelando", "pronto"]);
      expect(parsed.group_id).toBe(GROUP_ID);
      expect(parsed.total_itens).toBe(2);
      expect(parsed.total_porcoes).toBe(11);
      expect(parsed.itens[0].porcoes_disponiveis).toBe(8);
      expect(parsed.itens[1].compartimento_label).toBe("Gaveta Superior (Rápido)");
    });

    it("applies status, category, compartment, search and expiring_in_days filters", async () => {
      const { tools } = setupFreezerTools();
      const query = createSelectQueryMock({
        data: [
          makeRow({
            id: ITEM_ID,
            nome: "Molho Bolonhesa",
            tags: ["massa", "jantar"],
            validade_congelado: "2026-12-12",
          }),
          makeRow({
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            nome: "Molho Branco",
            tags: ["massa"],
            validade_congelado: "2027-02-01",
          }),
        ],
        error: null,
      });
      const supabase = { from: vi.fn().mockReturnValue(query) };

      const res = await tools.list_freezer_items.handler(
        {
          group_id: "casa principal",
          status: "congelado",
          categoria_freezer: "molhos_caldos",
          compartimento: "gaveta_meio_1",
          search: "bolonhesa",
          expiring_in_days: 7,
        },
        makeAuthExtra(supabase, ["read"]),
      );
      const parsed = JSON.parse(res.content[0].text) as {
        total_itens: number;
        itens: Array<{ nome: string }>;
      };

      expect(query.eq).toHaveBeenCalledWith("status", "congelado");
      expect(query.eq).toHaveBeenCalledWith("categoria_freezer", "molhos_caldos");
      expect(query.eq).toHaveBeenCalledWith("compartimento", "gaveta_meio_1");
      expect(parsed.total_itens).toBe(1);
      expect(parsed.itens[0].nome).toBe("Molho Bolonhesa");
    });

    it("denies access when group_id does not belong to authenticated user", async () => {
      const { tools } = setupFreezerTools();
      const supabase = { from: vi.fn() };

      const res = await tools.list_freezer_items.handler(
        { group_id: OTHER_GROUP_ID },
        makeAuthExtra(supabase, ["read"]),
      );

      expect(res.content[0].text).toContain("Acesso negado");
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it("includes historical items when incluir_historico is true", async () => {
      const { tools } = setupFreezerTools();
      const query = createSelectQueryMock({
        data: [
          makeRow({ id: ITEM_ID, nome: "Feijao Ativo", status: "congelado" }),
          makeRow({
            id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            nome: "Sopa Consumida",
            status: "consumido",
            quantidade: 0,
          }),
        ],
        error: null,
      });
      const supabase = { from: vi.fn().mockReturnValue(query) };

      const res = await tools.list_freezer_items.handler(
        { incluir_historico: true },
        makeAuthExtra(supabase, ["read"]),
      );
      const parsed = JSON.parse(res.content[0].text) as {
        total_itens: number;
        itens: Array<{ nome: string; status: string }>;
      };

      expect(query.in).not.toHaveBeenCalled();
      expect(parsed.total_itens).toBe(2);
      expect(parsed.itens.map((item) => item.status)).toEqual(["congelado", "consumido"]);
    });

    it("throws friendly error when Supabase query fails", async () => {
      const { tools } = setupFreezerTools();
      const query = createSelectQueryMock({
        data: null,
        error: { message: "permission denied", code: "42501" },
      });
      const supabase = { from: vi.fn().mockReturnValue(query) };

      const res = await tools.list_freezer_items.handler({}, makeAuthExtra(supabase, ["read"]));
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain("[DATABASE_ERROR]");
      expect(res.content[0].text).toContain("Falha ao listar itens do freezer.");
      expect(res.content[0].text).not.toContain("permission denied");
      expect(res.content[0].text).not.toContain("42501");
    });
  });

  describe("add_freezer_item", () => {
    it("blocks read-only API keys", async () => {
      const { tools } = setupFreezerTools();
      const supabase = { from: vi.fn() };

      await expect(
        tools.add_freezer_item.handler(
          { nome: "Frango Desfiado" },
          makeAuthExtra(supabase, ["read"]),
        ),
      ).rejects.toThrow("somente leitura");
    });

    it("applies category preset defaults when validade_congelado is omitted", async () => {
      const { tools } = setupFreezerTools();
      let insertedPayload: Record<string, unknown> | null = null;
      const expectedExpiry = computeSuggestedFreezerExpiry("2026-12-08", "carnes_aves_peixes");

      const insertChain = {
        insert: vi.fn((payload: Record<string, unknown>) => {
          insertedPayload = payload;
          return insertChain;
        }),
        select: vi.fn().mockReturnThis(),
        single: vi.fn(async () => ({
          data: makeRow({
            ...(insertedPayload ?? {}),
            id: ITEM_ID,
          }),
          error: null,
        })),
      };
      const supabase = { from: vi.fn().mockReturnValue(insertChain) };

      const res = await tools.add_freezer_item.handler(
        {
          nome: "Patinho Moido",
          categoria_freezer: "carnes_aves_peixes",
          unidade: "porcao",
          tags: ["carne", "Carne", " jantar "],
          quantidade: 3,
          porcoes_por_recipiente: 2,
        },
        makeAuthExtra(supabase, ["read", "write"]),
      );

      expect(insertedPayload).toMatchObject({
        group_id: GROUP_ID,
        created_by: USER_ID,
        nome: "Patinho Moido",
        categoria_freezer: "carnes_aves_peixes",
        data_congelamento: "2026-12-08",
        validade_congelado: expectedExpiry,
        dias_validade_descongelado: 1,
        sugestao_automatica_validade: true,
        metodo_descongelamento: "geladeira_lento",
        unidade: "porção",
        tags: ["carne", "jantar"],
        status: "congelado",
      });

      const parsed = JSON.parse(res.content[0].text) as {
        mensagem: string;
        item: { validade_congelado: string; porcoes_disponiveis: number };
      };
      expect(parsed.mensagem).toContain("Patinho Moido");
      expect(parsed.item.validade_congelado).toBe(expectedExpiry);
      expect(parsed.item.porcoes_disponiveis).toBe(6);
    });

    it("rejects invalid ISO dates with friendly error", async () => {
      const { tools } = setupFreezerTools();
      const supabase = { from: vi.fn() };

      const res = await tools.add_freezer_item.handler(
        { nome: "Sopa de Legumes", validade_congelado: "2026-02-30" },
        makeAuthExtra(supabase, ["read", "write"]),
      );
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain("[INVALID_INPUT]");
      expect(res.content[0].text).toContain("Parametro 'validade_congelado' invalido");
    });
  });

  describe("start_freezer_thaw", () => {
    it("blocks read-only API keys", async () => {
      const { tools } = setupFreezerTools();
      const supabase = { from: vi.fn() };

      await expect(
        tools.start_freezer_thaw.handler({ item_id: ITEM_ID }, makeAuthExtra(supabase, ["read"])),
      ).rejects.toThrow("somente leitura");
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it("transitions item to descongelando and calculates limite_consumo_descongelado", async () => {
      const { tools } = setupFreezerTools();
      let updatePayload: Record<string, unknown> | null = null;
      const existingRow = makeRow({
        status: "congelado",
        dias_validade_descongelado: 2,
        metodo_descongelamento: "geladeira_lento",
      });

      const selectChain = createSelectQueryMock({ data: existingRow, error: null });
      const updateChain = {
        update: vi.fn((payload: Record<string, unknown>) => {
          updatePayload = payload;
          return updateChain;
        }),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({
          data: { ...existingRow, ...(updatePayload ?? {}) },
          error: null,
        })),
      };

      const fromMock = vi
        .fn()
        .mockReturnValueOnce(selectChain)
        .mockReturnValueOnce(updateChain);
      const supabase = { from: fromMock };

      const res = await tools.start_freezer_thaw.handler(
        { item_id: ITEM_ID, metodo_descongelamento: "microondas" },
        makeAuthExtra(supabase, ["read", "write"]),
      );

      expect(updatePayload).toEqual({
        status: "descongelando",
        data_inicio_descongelamento: "2026-12-08T12:00:00.000Z",
        limite_consumo_descongelado: "2026-12-10T12:00:00.000Z",
        metodo_descongelamento: "microondas",
        dias_validade_descongelado: 2,
      });
      expect(selectChain.eq).toHaveBeenCalledWith("id", ITEM_ID);
      expect(selectChain.eq).toHaveBeenCalledWith("group_id", GROUP_ID);
      expect(updateChain.eq).toHaveBeenCalledWith("status", "congelado");

      const parsed = JSON.parse(res.content[0].text) as {
        mensagem: string;
        item: { status: string; limite_consumo_descongelado: string };
      };
      expect(parsed.item.status).toBe("descongelando");
      expect(parsed.item.limite_consumo_descongelado).toBe("2026-12-10T12:00:00.000Z");
    });

    it("rejects thawing when item is missing, consumido, or already descongelando/pronto", async () => {
      const { tools } = setupFreezerTools();

      const missingChain = createSelectQueryMock({ data: null, error: null });
      const missingRes = await tools.start_freezer_thaw.handler(
        { item_id: ITEM_ID },
        makeAuthExtra({ from: vi.fn().mockReturnValue(missingChain) }, ["read", "write"]),
      );
      expect(missingRes.isError).toBe(true);
      expect(missingRes.content[0].text).toContain("[NOT_FOUND]");
      expect(missingRes.content[0].text).toContain("Item congelado nao encontrado");

      const consumedChain = createSelectQueryMock({
        data: makeRow({ status: "consumido" }),
        error: null,
      });
      const consumedRes = await tools.start_freezer_thaw.handler(
        { item_id: ITEM_ID },
        makeAuthExtra({ from: vi.fn().mockReturnValue(consumedChain) }, ["read", "write"]),
      );
      expect(consumedRes.isError).toBe(true);
      expect(consumedRes.content[0].text).toContain("[CONFLICT]");
      expect(consumedRes.content[0].text).toContain("Nao e possivel iniciar descongelamento");

      const alreadyThawingChain = createSelectQueryMock({
        data: makeRow({
          status: "descongelando",
          data_inicio_descongelamento: "2026-12-07T08:00:00.000Z",
          limite_consumo_descongelado: "2026-12-09T08:00:00.000Z",
        }),
        error: null,
      });
      const alreadyThawingRes = await tools.start_freezer_thaw.handler(
        { item_id: ITEM_ID },
        makeAuthExtra({ from: vi.fn().mockReturnValue(alreadyThawingChain) }, ["read", "write"]),
      );
      expect(alreadyThawingRes.isError).toBe(true);
      expect(alreadyThawingRes.content[0].text).toContain("[CONFLICT]");
      expect(alreadyThawingRes.content[0].text).toContain("2026-12-09T08:00:00.000Z");
    });
  });

  describe("update_freezer_item_status", () => {
    it("blocks read-only API keys", async () => {
      const { tools } = setupFreezerTools();
      const supabase = { from: vi.fn() };

      await expect(
        tools.update_freezer_item_status.handler(
          { item_id: ITEM_ID, status: "pronto" },
          makeAuthExtra(supabase, ["read"]),
        ),
      ).rejects.toThrow("somente leitura");
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it("rejects consuming portions from consumido, descartado or zero-balance items", async () => {
      const { tools } = setupFreezerTools();

      for (const badState of [
        { status: "consumido", quantidade: 0 },
        { status: "descartado", quantidade: 1 },
        { status: "congelado", quantidade: 0 },
      ]) {
        const selectChain = createSelectQueryMock({ data: makeRow(badState), error: null });
        const supabase = { from: vi.fn().mockReturnValue(selectChain) };

        const res = await tools.update_freezer_item_status.handler(
          { item_id: ITEM_ID, porcoes_consumidas: 1 },
          makeAuthExtra(supabase, ["read", "write"]),
        );
        expect(res.isError).toBe(true);
        expect(res.content[0].text).toContain("[CONFLICT]");
        expect(res.content[0].text).toContain("Nao e possivel consumir porcoes");
        expect(supabase.from).toHaveBeenCalledTimes(1);
      }
    });

    it("rejects contradictory combinations of porcoes_consumidas with conflicting status", async () => {
      const { tools } = setupFreezerTools();

      for (const badStatus of ["descartado", "congelado"]) {
        const supabase = { from: vi.fn() };
        const badRes = await tools.update_freezer_item_status.handler(
          { item_id: ITEM_ID, porcoes_consumidas: 1, status: badStatus },
          makeAuthExtra(supabase, ["read", "write"]),
        );
        expect(badRes.isError).toBe(true);
        expect(badRes.content[0].text).toContain("[INVALID_INPUT]");
        expect(badRes.content[0].text).toContain("Combinacao contraditoria");
        expect(supabase.from).not.toHaveBeenCalled();
      }

      const partialSelectChain = createSelectQueryMock({
        data: makeRow({ quantidade: 2, porcoes_por_recipiente: 4, status: "pronto" }),
        error: null,
      });
      const partialRes = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, porcoes_consumidas: 1, status: "consumido" },
        makeAuthExtra({ from: vi.fn().mockReturnValue(partialSelectChain) }, ["read", "write"]),
      );
      expect(partialRes.isError).toBe(true);
      expect(partialRes.content[0].text).toContain("[INVALID_INPUT]");
      expect(partialRes.content[0].text).toContain("Combinacao contraditoria");

      const exhaustingSelectChain = createSelectQueryMock({
        data: makeRow({ quantidade: 1, porcoes_por_recipiente: 2, status: "descongelando" }),
        error: null,
      });
      const exhaustingRes = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, porcoes_consumidas: 2, status: "pronto" },
        makeAuthExtra(
          { from: vi.fn().mockReturnValue(exhaustingSelectChain) },
          ["read", "write"],
        ),
      );
      expect(exhaustingRes.isError).toBe(true);
      expect(exhaustingRes.content[0].text).toContain("[INVALID_INPUT]");
      expect(exhaustingRes.content[0].text).toContain("Combinacao contraditoria");
    });

    it("decrements quantity proportionally using optimistic locking on updated_at", async () => {
      const { tools } = setupFreezerTools();
      let updatePayload: Record<string, unknown> | null = null;
      const existingRow = makeRow({
        quantidade: 2,
        porcoes_por_recipiente: 4,
        status: "congelado",
        updated_at: "2026-12-01T10:00:00.000Z",
      });

      const selectChain = createSelectQueryMock({ data: existingRow, error: null });
      const updateChain = {
        update: vi.fn((payload: Record<string, unknown>) => {
          updatePayload = payload;
          return updateChain;
        }),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({
          data: { ...existingRow, ...(updatePayload ?? {}) },
          error: null,
        })),
      };
      const supabase = {
        from: vi.fn().mockReturnValueOnce(selectChain).mockReturnValueOnce(updateChain),
      };

      const res = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, porcoes_consumidas: 2 },
        makeAuthExtra(supabase, ["read", "write"]),
      );

      expect(updatePayload).toMatchObject({
        quantidade: 1.5,
        status: "congelado",
      });
      expect(updateChain.eq).toHaveBeenCalledWith("updated_at", "2026-12-01T10:00:00.000Z");

      const parsed = JSON.parse(res.content[0].text) as {
        mensagem: string;
        item: { quantidade: number; porcoes_disponiveis: number; status: string };
      };
      expect(parsed.item.quantidade).toBe(1.5);
      expect(parsed.item.porcoes_disponiveis).toBe(6);
      expect(parsed.item.status).toBe("congelado");
    });

    it("throws concurrency conflict error when optimistic lock misses", async () => {
      const { tools } = setupFreezerTools();
      const existingRow = makeRow({ quantidade: 2, porcoes_por_recipiente: 4 });
      const selectChain = createSelectQueryMock({ data: existingRow, error: null });
      const updateChain = {
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      };
      const supabase = {
        from: vi.fn().mockReturnValueOnce(selectChain).mockReturnValueOnce(updateChain),
      };

      const res = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, porcoes_consumidas: 1 },
        makeAuthExtra(supabase, ["read", "write"]),
      );
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain("[CONFLICT]");
      expect(res.content[0].text).toContain("Conflito de atualizacao concorrente");
    });

    it("rejects sub-minimum fractional portions", async () => {
      const { tools } = setupFreezerTools();
      const res = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, porcoes_consumidas: 0.001 },
        makeAuthExtra({ from: vi.fn() }, ["read", "write"]),
      );
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain("[INVALID_INPUT]");
      expect(res.content[0].text).toContain("maior ou igual a 0.01");
    });

    it("transitions to consumido automatically when consumed portions exhaust balance", async () => {
      const { tools } = setupFreezerTools();
      let updatePayload: Record<string, unknown> | null = null;
      const existingRow = makeRow({
        quantidade: 1,
        porcoes_por_recipiente: 2,
        status: "pronto",
        data_inicio_descongelamento: "2026-12-07T10:00:00.000Z",
        limite_consumo_descongelado: "2026-12-10T10:00:00.000Z",
      });

      const selectChain = createSelectQueryMock({ data: existingRow, error: null });
      const updateChain = {
        update: vi.fn((payload: Record<string, unknown>) => {
          updatePayload = payload;
          return updateChain;
        }),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({
          data: { ...existingRow, ...(updatePayload ?? {}) },
          error: null,
        })),
      };
      const supabase = {
        from: vi.fn().mockReturnValueOnce(selectChain).mockReturnValueOnce(updateChain),
      };

      const res = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, porcoes_consumidas: 2 },
        makeAuthExtra(supabase, ["read", "write"]),
      );

      expect(updatePayload).toMatchObject({
        quantidade: 0,
        status: "consumido",
      });

      const parsed = JSON.parse(res.content[0].text) as {
        mensagem: string;
        item: { status: string; quantidade: number };
      };
      expect(parsed.mensagem).toContain("consumido");
      expect(parsed.item.status).toBe("consumido");
      expect(parsed.item.quantidade).toBe(0);
    });

    it("marks item as pronto or descartado and rejects empty update args", async () => {
      const { tools } = setupFreezerTools();
      const emptyRes = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID },
        makeAuthExtra({ from: vi.fn() }, ["read", "write"]),
      );
      expect(emptyRes.isError).toBe(true);
      expect(emptyRes.content[0].text).toContain("[INVALID_INPUT]");
      expect(emptyRes.content[0].text).toContain("Informe 'status' ou 'porcoes_consumidas'");

      let updatePayload: Record<string, unknown> | null = null;
      const existingRow = makeRow({ status: "congelado", dias_validade_descongelado: 3 });
      const selectChain = createSelectQueryMock({ data: existingRow, error: null });
      const updateChain = {
        update: vi.fn((payload: Record<string, unknown>) => {
          updatePayload = payload;
          return updateChain;
        }),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({
          data: { ...existingRow, ...(updatePayload ?? {}) },
          error: null,
        })),
      };
      const supabase = {
        from: vi.fn().mockReturnValueOnce(selectChain).mockReturnValueOnce(updateChain),
      };

      const res = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, status: "pronto" },
        makeAuthExtra(supabase, ["read", "write"]),
      );

      expect(updatePayload).toMatchObject({
        status: "pronto",
        data_inicio_descongelamento: "2026-12-08T12:00:00.000Z",
        limite_consumo_descongelado: "2026-12-11T12:00:00.000Z",
      });
      const parsed = JSON.parse(res.content[0].text) as { item: { status: string } };
      expect(parsed.item.status).toBe("pronto");
    });

    it("marks item as descartado and clears defrost timestamps when returning to congelado", async () => {
      const { tools } = setupFreezerTools();

      let discardPayload: Record<string, unknown> | null = null;
      const discardExisting = makeRow({ status: "congelado", quantidade: 1 });
      const discardSelect = createSelectQueryMock({ data: discardExisting, error: null });
      const discardUpdate = {
        update: vi.fn((payload: Record<string, unknown>) => {
          discardPayload = payload;
          return discardUpdate;
        }),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({
          data: { ...discardExisting, ...(discardPayload ?? {}) },
          error: null,
        })),
      };
      const discardRes = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, status: "descartado", observacoes: "Queimadura de freezer" },
        makeAuthExtra(
          { from: vi.fn().mockReturnValueOnce(discardSelect).mockReturnValueOnce(discardUpdate) },
          ["read", "write"],
        ),
      );
      expect(discardPayload).toMatchObject({
        status: "descartado",
        observacoes: "Queimadura de freezer",
      });
      expect(
        (JSON.parse(discardRes.content[0].text) as { item: { status: string } }).item.status,
      ).toBe("descartado");

      let refreezePayload: Record<string, unknown> | null = null;
      const refreezeExisting = makeRow({
        status: "descongelando",
        data_inicio_descongelamento: "2026-12-08T08:00:00.000Z",
        limite_consumo_descongelado: "2026-12-10T08:00:00.000Z",
      });
      const refreezeSelect = createSelectQueryMock({ data: refreezeExisting, error: null });
      const refreezeUpdate = {
        update: vi.fn((payload: Record<string, unknown>) => {
          refreezePayload = payload;
          return refreezeUpdate;
        }),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn(async () => ({
          data: { ...refreezeExisting, ...(refreezePayload ?? {}) },
          error: null,
        })),
      };
      const refreezeRes = await tools.update_freezer_item_status.handler(
        { item_id: ITEM_ID, status: "congelado" },
        makeAuthExtra(
          {
            from: vi
              .fn()
              .mockReturnValueOnce(refreezeSelect)
              .mockReturnValueOnce(refreezeUpdate),
          },
          ["read", "write"],
        ),
      );
      expect(refreezePayload).toMatchObject({
        status: "congelado",
        data_inicio_descongelamento: null,
        limite_consumo_descongelado: null,
      });
      expect(
        (
          JSON.parse(refreezeRes.content[0].text) as {
            item: {
              status: string;
              data_inicio_descongelamento: string | null;
              limite_consumo_descongelado: string | null;
            };
          }
        ).item,
      ).toMatchObject({
        status: "congelado",
        data_inicio_descongelamento: null,
        limite_consumo_descongelado: null,
      });
    });
  });

  describe("get_freezer_alerts", () => {
    it("categorizes expired, expiring soon, and urgent/expired thawing items", async () => {
      const { tools } = setupFreezerTools();
      const query = createSelectQueryMock({
        data: [
          makeRow({
            id: "10000000-0000-4000-8000-000000000001",
            nome: "Caldo Vencido",
            status: "congelado",
            validade_congelado: "2026-12-05",
          }),
          makeRow({
            id: "10000000-0000-4000-8000-000000000002",
            nome: "Lasanha Vencendo",
            status: "congelado",
            validade_congelado: "2026-12-18",
          }),
          makeRow({
            id: "10000000-0000-4000-8000-000000000003",
            nome: "Peixe Descongelando Urgente",
            status: "descongelando",
            data_inicio_descongelamento: "2026-12-08T00:00:00.000Z",
            limite_consumo_descongelado: "2026-12-09T00:00:00.000Z",
          }),
          makeRow({
            id: "10000000-0000-4000-8000-000000000004",
            nome: "Carne Descongelada Vencida",
            status: "pronto",
            data_inicio_descongelamento: "2026-12-05T10:00:00.000Z",
            limite_consumo_descongelado: "2026-12-07T10:00:00.000Z",
          }),
          makeRow({
            id: "10000000-0000-4000-8000-000000000005",
            nome: "Polpa Saudavel",
            status: "congelado",
            validade_congelado: "2027-06-01",
          }),
        ],
        error: null,
      });
      const supabase = { from: vi.fn().mockReturnValue(query) };

      const res = await tools.get_freezer_alerts.handler(
        { expiring_in_days: 15 },
        makeAuthExtra(supabase, ["read"]),
      );
      const parsed = JSON.parse(res.content[0].text) as {
        resumo: { total_itens_ativos: number; total_alertas: number };
        vencidos_no_freezer: Array<{ nome: string }>;
        vencendo_no_freezer: Array<{ nome: string }>;
        descongelando_vencidos: Array<{ nome: string }>;
        descongelando_urgentes: Array<{ nome: string }>;
      };

      expect(parsed.resumo.total_itens_ativos).toBe(5);
      expect(parsed.resumo.total_alertas).toBe(4);
      expect(parsed.vencidos_no_freezer.map((i) => i.nome)).toEqual(["Caldo Vencido"]);
      expect(parsed.vencendo_no_freezer.map((i) => i.nome)).toEqual(["Lasanha Vencendo"]);
      expect(parsed.descongelando_vencidos.map((i) => i.nome)).toEqual([
        "Carne Descongelada Vencida",
      ]);
      expect(parsed.descongelando_urgentes.map((i) => i.nome)).toEqual([
        "Peixe Descongelando Urgente",
      ]);
    });

    it("vincula incident_id ao descartar item congelado via update_freezer_item_status", async () => {
      const { tools } = setupFreezerTools();
      const existing = makeRow({ status: "congelado", quantidade: 1 });
      const updated = makeRow({ status: "descartado", quantidade: 1 });

      const freezerSelectQuery = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: existing, error: null }),
      };
      const incidentSelectQuery = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", group_id: GROUP_ID },
          error: null,
        }),
      };
      const freezerUpdateQuery = {
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: updated, error: null }),
      };

      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "stock_incidents") return incidentSelectQuery;
          if (table === "freezer_items") {
            return freezerSelectQuery.maybeSingle.mock.calls.length === 0
              ? freezerSelectQuery
              : freezerUpdateQuery;
          }
          throw new Error(`Unexpected table ${table}`);
        }),
      };

      const res = await tools.update_freezer_item_status.handler(
        {
          item_id: ITEM_ID,
          status: "descartado",
          incident_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        },
        makeAuthExtra(supabase, ["read", "write"]),
      );

      expect(res.isError).toBeUndefined();
      expect(freezerUpdateQuery.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "descartado",
          incident_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        }),
      );
    });
  });
});
