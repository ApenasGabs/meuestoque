import { describe, expect, it, vi } from "vitest";
import { normalizeInviteCode } from "../domain/listRules";
import { pickActiveGroup } from "../domain/sessionRules";
import {
  addListItem,
  adjustClosedListItem,
  archiveStockItem,
  archiveStockItemsBulk,
  autoAddToShoppingList,
  createStockLot,
  loadListItems,
  loadProfileNamesByIds,
  loadShoppingHistory,
  recordStockMovement,
  updateListItemName,
  duplicateShoppingListToActive,
  getActiveStockLotsByStockItems,
  getArchivedStockItems,
  getStockItems,
  getStockLotsByStockItem,
  registerStockLoss,
  getStockIncidents,
  createStockIncident,
  getStockIncidentDetails,
  getStockConsumptionSummary,
  getUserExpiryAlertPreferences,
  updateUserExpiryAlertPreferences,
  unarchiveStockItem,
  unarchiveStockItemsBulk,
  upsertStockItem,
} from "./webData";
import { supabase } from "./supabase";

describe("web data helpers", () => {
  it("normalizes invite code", () => {
    expect(normalizeInviteCode(" abcd-1234 ")).toBe("ABCD-1234");
  });

  it("prefers the saved group when restoring context", () => {
    const groups = [
      { id: "1", nome: "Casa", codigo_convite: "AAAA" },
      { id: "2", nome: "Trabalho", codigo_convite: "BBBB" },
    ];

    expect(pickActiveGroup(groups, "2")?.id).toBe("2");
  });

  it("addListItem extrai e persiste marca e produto_base automaticamente", async () => {
    const insertMock = vi.fn().mockResolvedValueOnce({ error: null });
    vi.spyOn(supabase, "from").mockReturnValueOnce({
      insert: insertMock,
    } as unknown as ReturnType<typeof supabase.from>);

    await addListItem({
      listId: "list-1",
      nome: "Feijão Preto Camil Tipo 1 1kg",
      quantidade: "2 un",
      categoria: "Grãos",
    });

    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "Feijão Preto Camil Tipo 1 1kg",
        marca: "Camil",
        produto_base: "Feijão Preto",
      }),
    );
  });

  it("updateListItemName re-extrai e atualiza marca e produto_base", async () => {
    const eqMock = vi.fn().mockResolvedValueOnce({ error: null });
    const updateMock = vi.fn().mockReturnValueOnce({ eq: eqMock });
    vi.spyOn(supabase, "from").mockReturnValueOnce({
      update: updateMock,
    } as unknown as ReturnType<typeof supabase.from>);

    await updateListItemName("item-1", "Detergente Ypê Coco 500ml");

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "Detergente Ypê Coco 500ml",
        marca: "Ypê",
        produto_base: "Detergente Coco",
      }),
    );
    expect(eqMock).toHaveBeenCalledWith("id", "item-1");
  });

  it("duplicateShoppingListToActive extrai marca e produto_base ao duplicar itens", async () => {
    // Mock loadListItems para sourceList
    const selectSourceMock = vi.fn().mockReturnValueOnce({
      eq: vi.fn().mockReturnValueOnce({
        order: vi.fn().mockResolvedValueOnce({
          data: [
            {
              id: "src-1",
              nome: "Café Pilão Tradicional 500g",
              quantidade: "1 un",
              categoria: "Mercearia",
              preco: 18.5,
              comprado: false,
              criado_por: "user-1",
            },
          ],
          error: null,
        }),
      }),
    });

    // Mock ensureActiveListForGroup
    const selectActiveListMock = vi.fn().mockReturnValueOnce({
      eq: vi.fn().mockReturnValueOnce({
        or: vi.fn().mockReturnValueOnce({
          limit: vi.fn().mockResolvedValueOnce({
            data: [{ id: "active-list-1" }],
            error: null,
          }),
        }),
      }),
    });

    // Mock loadListItems para targetList (vazio)
    const selectTargetMock = vi.fn().mockReturnValueOnce({
      eq: vi.fn().mockReturnValueOnce({
        order: vi.fn().mockResolvedValueOnce({
          data: [],
          error: null,
        }),
      }),
    });

    // Mock insert para novos itens
    const insertMock = vi.fn().mockResolvedValueOnce({ error: null });

    let fromCallCount = 0;
    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "shopping_lists") {
        return { select: selectActiveListMock } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "items") {
        fromCallCount++;
        if (fromCallCount === 1)
          return { select: selectSourceMock } as unknown as ReturnType<typeof supabase.from>;
        if (fromCallCount === 2)
          return { select: selectTargetMock } as unknown as ReturnType<typeof supabase.from>;
        if (fromCallCount === 3)
          return { insert: insertMock } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const result = await duplicateShoppingListToActive("group-1", "source-list-1");

    expect(result.duplicatedCount).toBe(1);
    expect(insertMock).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          nome: "Café Pilão Tradicional 500g",
          marca: "Pilão",
          produto_base: "Café Tradicional",
        }),
      ]),
    );
  });

  it("registerStockLoss chama rpc_register_stock_loss com payload serializado e retorna resumo", async () => {
    const rpcSpy = vi.spyOn(supabase, "rpc").mockResolvedValueOnce({
      data: {
        incident_id: "inc-1",
        total_cost: 42.5,
        processed_items: 2,
        shopping_list_added: 1,
      },
      error: null,
    } as never);

    const result = await registerStockLoss({
      groupId: "group-1",
      titulo: "Infestação de traças na despensa",
      categoria: "praga",
      ocorridoEm: "2026-12-20T10:00:00.000Z",
      addToShoppingList: true,
      items: [
        { stockItemId: "si-1", quantidade: 2, tipo: "perda", observacao: "Pacote furado" },
        { stockItemId: "si-2", quantidade: 1, tipo: "descarte", addToShoppingList: false },
      ],
    });

    expect(rpcSpy).toHaveBeenCalledWith("rpc_register_stock_loss", {
      p_group_id: "group-1",
      p_items: [
        {
          stock_item_id: "si-1",
          quantidade: 2,
          tipo: "perda",
          observacao: "Pacote furado",
          add_to_shopping_list: null,
        },
        {
          stock_item_id: "si-2",
          quantidade: 1,
          tipo: "descarte",
          observacao: null,
          add_to_shopping_list: false,
        },
      ],
      p_incident_id: null,
      p_create_incident: true,
      p_titulo: "Infestação de traças na despensa",
      p_categoria: "praga",
      p_ocorrido_em: "2026-12-20T10:00:00.000Z",
      p_observacoes: null,
      p_add_to_shopping_list: true,
      p_origem: "loss_incident",
      p_criado_por: null,
    });

    expect(result).toEqual({
      incident_id: "inc-1",
      total_cost: 42.5,
      processed_items: 2,
      shopping_list_added: 1,
    });
  });

  it("registerStockLoss permite vincular a incidentId existente e valida entradas inválidas", async () => {
    await expect(
      registerStockLoss({ groupId: "", items: [{ stockItemId: "si-1", quantidade: 1 }] }),
    ).rejects.toThrow("groupId é obrigatório");

    await expect(registerStockLoss({ groupId: "group-1", items: [] })).rejects.toThrow(
      "Informe ao menos um item para registrar perda",
    );

    await expect(
      registerStockLoss({
        groupId: "group-1",
        items: [{ stockItemId: "si-1", quantidade: 0 }],
      }),
    ).rejects.toThrow("Quantidade deve ser maior que zero");

    const rpcSpy = vi.spyOn(supabase, "rpc").mockResolvedValueOnce({
      data: {
        incident_id: "inc-existing",
        total_cost: 10,
        processed_items: 1,
        shopping_list_added: 0,
      },
      error: null,
    } as never);

    const result = await registerStockLoss({
      groupId: "group-1",
      incidentId: "inc-existing",
      items: [{ stockItemId: "si-3", quantidade: 1 }],
    });

    expect(rpcSpy).toHaveBeenCalledWith(
      "rpc_register_stock_loss",
      expect.objectContaining({
        p_incident_id: "inc-existing",
      }),
    );
    expect(result.incident_id).toBe("inc-existing");
  });

  it("getStockIncidents aplica filtros de grupo e período", async () => {
    const lteMock = vi.fn().mockResolvedValueOnce({
      data: [
        {
          id: "inc-1",
          group_id: "group-1",
          titulo: "Queda de energia",
          categoria: "energia",
          ocorrido_em: "2026-12-15T12:00:00Z",
          observacoes: null,
          custo_total_estimado: 120,
          criado_por: "user-1",
          criado_em: "2026-12-15T12:05:00Z",
        },
      ],
      error: null,
    });
    const gteMock = vi.fn().mockReturnValueOnce({ lte: lteMock });
    const limitMock = vi.fn().mockReturnValueOnce({ gte: gteMock });
    const orderMock = vi.fn().mockReturnValueOnce({ limit: limitMock });
    const eqMock = vi.fn().mockReturnValueOnce({ order: orderMock });
    const selectMock = vi.fn().mockReturnValueOnce({ eq: eqMock });

    vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: selectMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const rows = await getStockIncidents("group-1", {
      limit: 20,
      fromDate: "2026-12-01T00:00:00Z",
      toDate: "2026-12-31T23:59:59Z",
    });

    expect(eqMock).toHaveBeenCalledWith("group_id", "group-1");
    expect(limitMock).toHaveBeenCalledWith(20);
    expect(gteMock).toHaveBeenCalledWith("ocorrido_em", "2026-12-01T00:00:00Z");
    expect(lteMock).toHaveBeenCalledWith("ocorrido_em", "2026-12-31T23:59:59Z");
    expect(rows).toHaveLength(1);
    expect(rows[0].titulo).toBe("Queda de energia");
  });

  it("createStockIncident valida título e persiste incidente", async () => {
    await expect(createStockIncident({ groupId: "group-1", titulo: "   " })).rejects.toThrow(
      "Título do incidente é obrigatório",
    );

    const singleMock = vi.fn().mockResolvedValueOnce({
      data: {
        id: "inc-freezer",
        group_id: "group-1",
        titulo: "Freezer desligado",
        categoria: "energia",
        ocorrido_em: "2026-12-22T10:00:00.000Z",
        observacoes: "Disjuntor caiu",
        custo_total_estimado: 0,
        criado_por: null,
        criado_em: "2026-12-22T10:00:00.000Z",
      },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValueOnce({ single: singleMock });
    const insertMock = vi.fn().mockReturnValueOnce({ select: selectMock });

    vi.spyOn(supabase, "from").mockReturnValueOnce({
      insert: insertMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const created = await createStockIncident({
      groupId: "group-1",
      titulo: "Freezer desligado",
      categoria: "energia",
      observacoes: "Disjuntor caiu",
    });

    expect(created.id).toBe("inc-freezer");
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        group_id: "group-1",
        titulo: "Freezer desligado",
        categoria: "energia",
      }),
    );
  });

  it("getStockIncidentDetails agrega incidente, movimentações e itens do freezer", async () => {
    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "stock_incidents") {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              maybeSingle: vi.fn().mockResolvedValueOnce({
                data: { id: "inc-1", titulo: "Traça" },
                error: null,
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "stock_movements") {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              order: vi.fn().mockResolvedValueOnce({
                data: [{ id: "mov-1", tipo: "perda", incident_id: "inc-1", quantidade: 2 }],
                error: null,
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "freezer_items") {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              order: vi.fn().mockResolvedValueOnce({
                data: [{ id: "fr-1", nome: "Carne", status: "descartado" }],
                error: null,
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const details = await getStockIncidentDetails("inc-1");
    expect(details.incident?.id).toBe("inc-1");
    expect(details.movements).toHaveLength(1);
    expect(details.freezerItems).toHaveLength(1);
  });

  it("getStockConsumptionSummary ignora movimentos de perda e descarte na query", async () => {
    const inMock = vi.fn().mockReturnValueOnce({
      gte: vi.fn().mockResolvedValueOnce({
        data: [{ quantidade: 3, tipo: "saida", criado_em: new Date().toISOString() }],
        error: null,
      }),
    });

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "stock_items") {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              maybeSingle: vi.fn().mockResolvedValueOnce({
                data: { id: "si-1", quantidade: 6 },
                error: null,
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "stock_movements") {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              in: inMock,
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const summary = await getStockConsumptionSummary("si-1");
    expect(inMock).toHaveBeenCalledWith("tipo", ["saida", "consumo_auto"]);
    expect(summary.consumedLast30Days).toBe(3);
  });

  it("duplicateShoppingListToActive reseta urgente para false ao refazer lista (Issue #121)", async () => {
    const insertMock = vi.fn().mockResolvedValueOnce({ error: null });
    let fromCallCount = 0;

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "shopping_lists") {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              or: vi.fn().mockReturnValueOnce({
                limit: vi.fn().mockResolvedValueOnce({
                  data: [{ id: "active-list-1" }],
                  error: null,
                }),
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "items") {
        fromCallCount++;
        if (fromCallCount === 1) {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [
                    {
                      id: "src-1",
                      nome: "Leite Integral",
                      quantidade: "2 L",
                      categoria: "Laticínios",
                      preco: 12,
                      comprado: true,
                      urgente: true,
                      criado_por: "user-1",
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          } as unknown as ReturnType<typeof supabase.from>;
        }
        if (fromCallCount === 2) {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [],
                  error: null,
                }),
              }),
            }),
          } as unknown as ReturnType<typeof supabase.from>;
        }
        if (fromCallCount === 3) {
          return { insert: insertMock } as unknown as ReturnType<typeof supabase.from>;
        }
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const result = await duplicateShoppingListToActive("group-1", "source-list-1");
    expect(result.duplicatedCount).toBe(1);
    expect(insertMock).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          nome: "Leite Integral",
          comprado: false,
          urgente: false,
        }),
      ]),
    );
  });

  it("finishShoppingList fallback preserva urgente ao mover itens pendentes (Issue #121)", async () => {
    const { finishShoppingList } = await import("./webData");
    vi.spyOn(supabase, "rpc").mockResolvedValueOnce({
      data: null,
      error: { message: "RPC unavailable" },
    } as never);

    const pendingInsertMock = vi.fn().mockResolvedValueOnce({ error: null });
    let itemsCallCount = 0;
    let shoppingListsCallCount = 0;

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "items") {
        itemsCallCount++;
        if (itemsCallCount === 1) {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockResolvedValueOnce({
                data: [
                  {
                    id: "item-pending-1",
                    nome: "Água Mineral",
                    quantidade: "1 un",
                    quantidade_num: 1,
                    unidade: "Un",
                    categoria: "Bebidas",
                    comprado: false,
                    urgente: true,
                    preco: null,
                    preco_unitario: null,
                    preco_total: null,
                    criado_por: "user-1",
                    data_validade: null,
                    pack_label: null,
                    pack_size: null,
                    pack_unit: null,
                  },
                ],
                error: null,
              }),
            }),
          } as unknown as ReturnType<typeof supabase.from>;
        }
        return { insert: pendingInsertMock } as unknown as ReturnType<typeof supabase.from>;
      }

      if (table === "shopping_lists") {
        shoppingListsCallCount++;
        if (shoppingListsCallCount === 1) {
          return {
            update: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockResolvedValueOnce({ error: null }),
            }),
          } as unknown as ReturnType<typeof supabase.from>;
        }
        if (shoppingListsCallCount === 2) {
          return {
            update: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                or: vi.fn().mockResolvedValueOnce({ error: null }),
              }),
            }),
          } as unknown as ReturnType<typeof supabase.from>;
        }
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              or: vi.fn().mockReturnValueOnce({
                limit: vi.fn().mockResolvedValueOnce({
                  data: [{ id: "next-list-1" }],
                  error: null,
                }),
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }

      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const nextListId = await finishShoppingList("list-1", "group-1", "2026-12-23");
    expect(nextListId).toBe("next-list-1");
    expect(pendingInsertMock).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          nome: "Água Mineral",
          comprado: false,
          urgente: true,
        }),
      ]),
    );
  });

  it("loadListItems faz fallback sem coluna urgente quando schema remoto retorna 42703", async () => {
    const orderMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { code: "42703", message: "column items.urgente does not exist" },
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: "item-1",
            nome: "Café",
            quantidade: "1 Un",
            categoria: "Outros",
            comprado: false,
            preco: 15,
            preco_unitario: null,
            preco_total: 15,
            criado_por: "user-1",
            list_id: "list-1",
            criado_em: "2026-12-23T00:00:00Z",
          },
        ],
        error: null,
      });
    const eqMock = vi.fn().mockReturnValue({ order: orderMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });

    vi.spyOn(supabase, "from").mockReturnValue({
      select: selectMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const items = await loadListItems("list-1");
    expect(selectMock).toHaveBeenCalledTimes(2);
    expect(selectMock.mock.calls[1][0]).not.toContain("urgente");
    expect(items).toHaveLength(1);
    expect(items[0].urgente).toBe(false);
  });

  it("addListItem faz fallback sem coluna urgente quando schema remoto retorna PGRST204", async () => {
    const insertMock = vi
      .fn()
      .mockResolvedValueOnce({
        error: {
          code: "PGRST204",
          message: "Could not find the 'urgente' column of 'items' in the schema cache",
        },
      })
      .mockResolvedValueOnce({ error: null });

    vi.spyOn(supabase, "from").mockReturnValue({
      insert: insertMock,
    } as unknown as ReturnType<typeof supabase.from>);

    await addListItem({
      listId: "list-1",
      nome: "Arroz",
      quantidade: "2 Un",
      categoria: "Outros",
      price: 9.9,
      urgente: true,
    });

    expect(insertMock).toHaveBeenCalledTimes(2);
    expect(insertMock.mock.calls[0][0]).toHaveProperty("urgente", true);
    expect(insertMock.mock.calls[1][0]).not.toHaveProperty("urgente");
  });

  it("getStockItems filtra arquivados por padrão, aceita includeArchived e faz fallback sem coluna archived_at", async () => {
    const orderMock = vi.fn().mockResolvedValueOnce({
      data: [{ id: "si-1", nome: "Arroz", archived_at: null }],
      error: null,
    });
    const isMock = vi.fn().mockReturnValueOnce({ order: orderMock });
    const eqMock = vi.fn().mockReturnValueOnce({ is: isMock });
    const selectMock = vi.fn().mockReturnValueOnce({ eq: eqMock });

    vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: selectMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const activeItems = await getStockItems("group-1");
    expect(isMock).toHaveBeenCalledWith("archived_at", null);
    expect(activeItems).toHaveLength(1);
    expect(activeItems[0].archived_at).toBeNull();

    // includeArchived: true não aplica .is("archived_at", null)
    const orderAllMock = vi.fn().mockResolvedValueOnce({
      data: [
        { id: "si-1", nome: "Arroz", archived_at: null },
        { id: "si-2", nome: "Panetone", archived_at: "2026-12-30T10:00:00Z" },
      ],
      error: null,
    });
    vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({ order: orderAllMock }),
      }),
    } as unknown as ReturnType<typeof supabase.from>);

    const allItems = await getStockItems("group-1", { includeArchived: true });
    expect(allItems).toHaveLength(2);
    expect(allItems[1].archived_at).toBe("2026-12-30T10:00:00Z");

    // Fallback quando coluna archived_at não existe (42703)
    const fallbackOrderMock = vi.fn().mockResolvedValueOnce({
      data: [{ id: "si-legacy", nome: "Café" }],
      error: null,
    });
    const missingOrderMock = vi.fn().mockResolvedValueOnce({
      data: null,
      error: { code: "42703", message: "column stock_items.archived_at does not exist" },
    });

    let callIdx = 0;
    vi.spyOn(supabase, "from").mockImplementation(() => {
      callIdx++;
      if (callIdx === 1) {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              is: vi.fn().mockReturnValueOnce({ order: missingOrderMock }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({ order: fallbackOrderMock }),
        }),
      } as unknown as ReturnType<typeof supabase.from>;
    });

    const fallbackItems = await getStockItems("group-1");
    expect(fallbackItems).toEqual([{ id: "si-legacy", nome: "Café", archived_at: null }]);
  });

  it("getArchivedStockItems lista apenas itens arquivados e retorna [] quando schema não tem archived_at", async () => {
    const orderMock = vi.fn().mockResolvedValueOnce({
      data: [{ id: "si-arch", nome: "Sazonal", archived_at: "2026-12-30T12:00:00Z" }],
      error: null,
    });
    const notMock = vi.fn().mockReturnValueOnce({ order: orderMock });

    vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({ not: notMock }),
      }),
    } as unknown as ReturnType<typeof supabase.from>);

    const archived = await getArchivedStockItems("group-1");
    expect(notMock).toHaveBeenCalledWith("archived_at", "is", null);
    expect(archived).toHaveLength(1);

    vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({
          not: vi.fn().mockReturnValueOnce({
            order: vi.fn().mockResolvedValueOnce({
              data: null,
              error: { code: "PGRST204", message: "Could not find the 'archived_at' column" },
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabase.from>);

    const emptyFallback = await getArchivedStockItems("group-1");
    expect(emptyFallback).toEqual([]);
  });

  it("archiveStockItem, unarchiveStockItem e ações bulk preservam histórico e usam RPC com fallback", async () => {
    const archivedTs = "2026-12-30T15:00:00.000Z";
    vi.spyOn(supabase, "from")
      .mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({
            maybeSingle: vi.fn().mockResolvedValueOnce({
              data: { id: "si-1", nome: "Arroz", archived_at: null },
              error: null,
            }),
          }),
        }),
      } as unknown as ReturnType<typeof supabase.from>)
      .mockReturnValueOnce({
        update: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({
            select: vi.fn().mockReturnValueOnce({
              maybeSingle: vi.fn().mockResolvedValueOnce({
                data: { id: "si-1", nome: "Arroz", archived_at: archivedTs },
                error: null,
              }),
            }),
          }),
        }),
      } as unknown as ReturnType<typeof supabase.from>)
      .mockReturnValueOnce({
        update: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({
            select: vi.fn().mockReturnValueOnce({
              maybeSingle: vi.fn().mockResolvedValueOnce({
                data: { id: "si-1", nome: "Arroz", archived_at: null },
                error: null,
              }),
            }),
          }),
        }),
      } as unknown as ReturnType<typeof supabase.from>);

    const archived = await archiveStockItem("si-1");
    expect(archived.archived_at).toBe(archivedTs);

    const restored = await unarchiveStockItem("si-1");
    expect(restored.archived_at).toBeNull();

    const rpcSpy = vi
      .spyOn(supabase, "rpc")
      .mockResolvedValueOnce({ data: [], error: null } as never)
      .mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST202", message: "Could not find the function public.rpc_archive_stock_items" },
      } as never);

    await archiveStockItemsBulk(["si-1", "si-2"]);
    expect(rpcSpy).toHaveBeenCalledWith("rpc_archive_stock_items", {
      p_item_ids: ["si-1", "si-2"],
      p_archived: true,
    });

    const inMock = vi.fn().mockResolvedValueOnce({ error: null });
    const updateMock = vi.fn().mockReturnValueOnce({ in: inMock });
    vi.spyOn(supabase, "from").mockReturnValueOnce({
      update: updateMock,
    } as unknown as ReturnType<typeof supabase.from>);

    await unarchiveStockItemsBulk(["si-1", "si-2"]);
    expect(updateMock).toHaveBeenCalledWith({ archived_at: null });
    expect(inMock).toHaveBeenCalledWith("id", ["si-1", "si-2"]);
  });

  it("loadProfileNamesByIds consulta public.profiles sem tocar auth.users e resolve nomes", async () => {
    vi.restoreAllMocks();
    const inMock = vi.fn().mockResolvedValueOnce({
      data: [
        { id: "u-1", nome: "Gabriel Rodrigues" },
        { id: "u-2", nome: "  " },
      ],
      error: null,
    });
    const selectMock = vi.fn().mockReturnValueOnce({ in: inMock });
    const fromSpy = vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: selectMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const result = await loadProfileNamesByIds(["u-1", "u-1", "u-2", null, undefined]);

    expect(fromSpy).toHaveBeenCalledWith("profiles");
    expect(selectMock).toHaveBeenCalledWith("id, nome");
    expect(inMock).toHaveBeenCalledWith("id", ["u-1", "u-2"]);
    expect(result.get("u-1")).toBe("Gabriel Rodrigues");
    expect(result.has("u-2")).toBe(false);
  });

  it("loadShoppingHistory resolve updated_by_name via public.profiles para listas e itens", async () => {
    vi.restoreAllMocks();
    const orderHistoryMock = vi.fn().mockResolvedValueOnce({
      data: [
        {
          id: "list-closed-1",
          ativa: false,
          finalizada_em: "2026-12-28T14:00:00Z",
          closed_purchase_date: "2026-12-28",
          total: 50,
          group_id: "group-1",
          updated_by: "user-1",
          atualizado_em: "2026-12-29T10:00:00Z",
          items: [
            {
              id: "item-1",
              nome: "Arroz 5kg",
              quantidade: "2 Un",
              categoria: "Grãos",
              comprado: true,
              preco: 50,
              preco_unitario: 25,
              preco_total: 50,
              quantidade_num: 2,
              criado_por: "user-1",
              list_id: "list-closed-1",
              criado_em: "2026-12-28T12:00:00Z",
              atualizado_em: "2026-12-29T10:00:00Z",
              updated_by: "user-2",
            },
          ],
        },
      ],
      error: null,
    });

    const inProfilesMock = vi.fn().mockResolvedValueOnce({
      data: [
        { id: "user-1", nome: "Gabriel" },
        { id: "user-2", nome: "Maria" },
      ],
      error: null,
    });

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "shopping_lists") {
        return {
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: orderHistoryMock,
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "profiles") {
        return {
          select: vi.fn().mockReturnValueOnce({
            in: inProfilesMock,
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const history = await loadShoppingHistory("group-1");
    expect(history).toHaveLength(1);
    expect(history[0].updated_by_name).toBe("Gabriel");
    expect(history[0].items?.[0]?.updated_by_name).toBe("Maria");
  });

  it("getStockItems resolve updated_by_name via public.profiles e faz fallback sem updated_by quando 42703", async () => {
    vi.restoreAllMocks();
    const orderMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { code: "42703", message: "column stock_items.updated_by does not exist" },
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: "si-1",
            group_id: "group-1",
            nome: "Café",
            categoria: "Mercearia",
            unidade: "Un",
            quantidade: 2,
            quantidade_minima: 1,
            tamanho_porcao: 1,
            na_lista: false,
            auto_adicionar_lista: false,
            consumo_frequencia: "weekly",
            consumo_valor: 0,
            data_compra: "2026-12-28",
            data_validade: null,
            validade_nao_aplica: false,
            ultimo_consumo_auto_em: null,
            criado_em: "2026-12-28T00:00:00Z",
            atualizado_em: "2026-12-28T00:00:00Z",
            pack_label: null,
            pack_size: null,
            product_id: null,
          },
        ],
        error: null,
      });

    const selectMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        is: vi.fn().mockReturnValue({ order: orderMock }),
      }),
    });

    vi.spyOn(supabase, "from").mockReturnValue({
      select: selectMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const items = await getStockItems("group-1");
    expect(selectMock).toHaveBeenCalledTimes(2);
    expect(selectMock.mock.calls[1][0]).not.toContain("updated_by");
    expect(items).toHaveLength(1);
    expect(items[0].nome).toBe("Café");
  });

  it("adjustClosedListItem valida entradas e chama rpc_adjust_closed_list_item", async () => {
    vi.restoreAllMocks();
    await expect(adjustClosedListItem({ itemId: "" })).rejects.toThrow("itemId é obrigatório");
    await expect(adjustClosedListItem({ itemId: "item-1" })).rejects.toThrow(
      "Informe ao menos quantidade, preço ou desconto para ajustar o item",
    );
    await expect(
      adjustClosedListItem({ itemId: "item-1", quantidadeNum: 0 }),
    ).rejects.toThrow("Quantidade deve ser maior que zero");
    await expect(
      adjustClosedListItem({ itemId: "item-1", precoUnitario: -1 }),
    ).rejects.toThrow("Preço unitário não pode ser negativo");
    await expect(
      adjustClosedListItem({ itemId: "item-1", precoTotal: -10 }),
    ).rejects.toThrow("Preço total não pode ser negativo");

    const rpcSpy = vi.spyOn(supabase, "rpc").mockResolvedValueOnce({
      data: {
        item_id: "item-1",
        list_id: "list-closed-1",
        stock_item_id: "si-1",
        lot_id: "lot-1",
        movement_id: "mov-1",
        previous_quantidade_num: 2,
        new_quantidade_num: 3,
        unidade: "Un",
        previous_preco_total: 20,
        new_preco_total: 30,
        new_preco_unitario: 10,
        stock_quantity_delta: 1,
        new_stock_quantity: 5,
        list_total: 130,
        updated_by: "user-1",
      },
      error: null,
    } as never);

    const res = await adjustClosedListItem({
      itemId: "item-1",
      quantidadeNum: 3,
      precoUnitario: 10,
      observacao: "Correção de nota fiscal",
    });

    expect(rpcSpy).toHaveBeenCalledWith("rpc_adjust_closed_list_item", {
      p_item_id: "item-1",
      p_quantidade_num: 3,
      p_preco_unitario: 10,
      p_preco_total: null,
      p_clear_price: false,
      p_observacao: "Correção de nota fiscal",
    });
    expect(res.new_stock_quantity).toBe(5);
    expect(res.list_total).toBe(130);
    expect(res.updated_by).toBe("user-1");
  });

  it("adjustClosedListItem propaga erro de permissão ou regra de negócio retornado pela RPC", async () => {
    vi.restoreAllMocks();
    vi.spyOn(supabase, "rpc").mockResolvedValueOnce({
      data: null,
      error: { message: "Sem permissão para editar item deste grupo" },
    } as never);

    await expect(
      adjustClosedListItem({
        itemId: "item-other-group",
        quantidadeNum: 2,
      }),
    ).rejects.toThrow("Sem permissão para editar item deste grupo");
  });

  it("getUserExpiryAlertPreferences le configuracao de profiles e faz fallback para 7 dias", async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: { expiry_alert_days: 14, expiry_alert_hours: 12 },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: "42703", message: "column expiry_alert_days does not exist" },
      });

    vi.spyOn(supabase, "from").mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: maybeSingleMock,
        }),
      }),
    } as unknown as ReturnType<typeof supabase.from>);

    const loaded = await getUserExpiryAlertPreferences("user-1");
    expect(loaded).toEqual({ expiryAlertDays: 14, expiryAlertHours: 12 });

    const fallback = await getUserExpiryAlertPreferences("user-1");
    expect(fallback).toEqual({ expiryAlertDays: 7, expiryAlertHours: null });
  });

  it("updateUserExpiryAlertPreferences valida limites e persiste em profiles", async () => {
    await expect(
      updateUserExpiryAlertPreferences("user-1", { expiryAlertDays: -1 }),
    ).rejects.toThrow(/Dias de antecedência/);
    await expect(
      updateUserExpiryAlertPreferences("user-1", { expiryAlertDays: 7, expiryAlertHours: 200 }),
    ).rejects.toThrow(/Janela curta em horas/);

    const maybeSingleMock = vi.fn().mockResolvedValueOnce({
      data: { expiry_alert_days: 10, expiry_alert_hours: 24 },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
    const eqMock = vi.fn().mockReturnValue({ select: selectMock });
    const updateMock = vi.fn().mockReturnValue({ eq: eqMock });

    vi.spyOn(supabase, "from").mockReturnValueOnce({
      update: updateMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const updated = await updateUserExpiryAlertPreferences("user-1", {
      expiryAlertDays: 10,
      expiryAlertHours: 24,
    });

    expect(updateMock).toHaveBeenCalledWith({
      expiry_alert_days: 10,
      expiry_alert_hours: 24,
    });
    expect(eqMock).toHaveBeenCalledWith("id", "user-1");
    expect(updated).toEqual({ expiryAlertDays: 10, expiryAlertHours: 24 });
  });

  it("recordStockMovement passa p_lot_id e só dispara auto-lista sem marca quando saldo consolidado atinge mínimo", async () => {
    vi.restoreAllMocks();
    const rpcSpy = vi.spyOn(supabase, "rpc").mockResolvedValue({ data: 5, error: null } as never);
    const itemsInsertMock = vi.fn().mockResolvedValue({ error: null });
    const stockUpdateEqMock = vi.fn().mockResolvedValue({ error: null });

    let stockFetchCount = 0;
    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "stock_items") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockImplementation(async () => {
                stockFetchCount += 1;
                // 1a chamada (inicial): 10 kg; 2a (após baixa Camil 5 kg): 5 kg (> min 2 kg)
                // 3a chamada (2a baixa): 5 kg; 4a (após baixa Namorado 5 kg): 0 kg (<= min 2 kg)
                const qty = stockFetchCount <= 1 ? 10 : stockFetchCount <= 3 ? 5 : 0;
                return {
                  data: {
                    id: "si-arroz",
                    group_id: "group-1",
                    nome: "Arroz Tipo 1",
                    categoria: "Grãos",
                    unidade: "Kg",
                    quantidade: qty,
                    quantidade_minima: 2,
                    tamanho_porcao: 1,
                    na_lista: false,
                    auto_adicionar_lista: true,
                    consumo_frequencia: "weekly",
                    consumo_valor: 0,
                    data_compra: "2026-12-20",
                    data_validade: null,
                    validade_nao_aplica: false,
                    ultimo_consumo_auto_em: null,
                    criado_em: "2026-12-20T00:00:00Z",
                    atualizado_em: "2026-12-20T00:00:00Z",
                    pack_label: null,
                    pack_size: null,
                    product_id: null,
                  },
                  error: null,
                };
              }),
            }),
          }),
          update: vi.fn().mockReturnValue({ eq: stockUpdateEqMock }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "shopping_lists") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              or: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({ data: [{ id: "list-active" }], error: null }),
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "items") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
          insert: itemsInsertMock,
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    // Baixa do lote Camil (5 kg): Namorado ainda tem 5 kg -> NÃO adiciona na lista
    const res1 = await recordStockMovement({
      itemId: "si-arroz",
      lotId: "lot-camil",
      tipo: "saida",
      quantidade: 5,
    });
    expect(rpcSpy).toHaveBeenCalledWith(
      "consume_stock_fifo",
      expect.objectContaining({
        p_stock_item_id: "si-arroz",
        p_quantidade: 5,
        p_lot_id: "lot-camil",
      }),
    );
    expect(res1.autoAddedToList).toBe(false);
    expect(itemsInsertMock).not.toHaveBeenCalled();

    // Baixa do lote Namorado (5 kg): saldo consolidado zera -> adiciona 1 único item sem marca
    const res2 = await recordStockMovement({
      itemId: "si-arroz",
      lotId: "lot-namorado",
      tipo: "saida",
      quantidade: 5,
    });
    expect(res2.autoAddedToList).toBe(true);
    expect(itemsInsertMock).toHaveBeenCalledTimes(1);
    expect(itemsInsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        list_id: "list-active",
        nome: "Arroz Tipo 1",
        marca: null,
        produto_base: "Arroz Tipo 1",
      }),
    );
  });

  it("autoAddToShoppingList não duplica quando item já existe na lista por produto base", async () => {
    vi.restoreAllMocks();
    const insertMock = vi.fn().mockResolvedValue({ error: null });

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "shopping_lists") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              or: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({ data: [{ id: "list-active" }], error: null }),
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "items") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [{ id: "i-1", nome: "Arroz Tipo 1 Namorado 5kg", produto_base: "Arroz Tipo 1" }],
              error: null,
            }),
          }),
          insert: insertMock,
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    const added = await autoAddToShoppingList("group-1", "Arroz Tipo 1 Camil 5kg", "Grãos");
    expect(added).toBe(false);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("getStockLotsByStockItem, getActiveStockLotsByStockItems, createStockLot e upsertStockItem não silenciam erro 42703/PGRST204", async () => {
    vi.restoreAllMocks();
    const missingMarcaError = { code: "42703", message: "column stock_lots.marca does not exist" };

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "stock_lots") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: null, error: missingMarcaError }),
            }),
            in: vi.fn().mockReturnValue({
              gt: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({ data: null, error: missingMarcaError }),
                  }),
                }),
              }),
            }),
          }),
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: missingMarcaError }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      if (table === "stock_items") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "si-arroz",
                    group_id: "group-1",
                    nome: "Arroz Tipo 1",
                    categoria: "Grãos",
                    unidade: "Kg",
                    quantidade: 5,
                    quantidade_minima: 1,
                    tamanho_porcao: 1,
                    na_lista: false,
                    auto_adicionar_lista: false,
                    consumo_frequencia: "weekly",
                    consumo_valor: 0,
                    data_compra: "2026-12-20",
                    data_validade: null,
                    validade_nao_aplica: false,
                    ultimo_consumo_auto_em: null,
                    criado_em: "2026-12-20T00:00:00Z",
                    atualizado_em: "2026-12-20T00:00:00Z",
                    pack_label: null,
                    pack_size: null,
                    product_id: null,
                    archived_at: null,
                    updated_by: null,
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: "si-arroz",
                    group_id: "group-1",
                    nome: "Arroz Tipo 1",
                    categoria: "Grãos",
                    unidade: "Kg",
                    quantidade: 10,
                    archived_at: null,
                  },
                  error: null,
                }),
              }),
            }),
          }),
        } as unknown as ReturnType<typeof supabase.from>;
      }
      return {} as unknown as ReturnType<typeof supabase.from>;
    });

    await expect(getStockLotsByStockItem("si-arroz")).rejects.toThrow("column stock_lots.marca does not exist");
    await expect(getActiveStockLotsByStockItems(["si-arroz"])).rejects.toThrow(
      "column stock_lots.marca does not exist",
    );
    await expect(
      createStockLot({
        stockItemId: "si-arroz",
        quantidade: 5,
        unidade: "Kg",
        dataCompra: "2027-01-01",
        marca: "Camil",
      }),
    ).rejects.toThrow("column stock_lots.marca does not exist");
    await expect(
      upsertStockItem({
        groupId: "group-1",
        nome: "Arroz Tipo 1 Camil 5kg",
        categoria: "Grãos",
        unidade: "Kg",
        quantidade: 5,
        quantidadeMinima: 1,
        tamanhoPorcao: 1,
        autoAdicionarLista: false,
        consumoFrequencia: "weekly",
        consumoValor: 0,
        matchByBaseProduct: true,
      }),
    ).rejects.toThrow("column stock_lots.marca does not exist");
  });
});
