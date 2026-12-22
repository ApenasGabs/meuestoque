import { describe, expect, it, vi } from "vitest";
import { normalizeInviteCode } from "../domain/listRules";
import { pickActiveGroup } from "../domain/sessionRules";
import {
  addListItem,
  updateListItemName,
  duplicateShoppingListToActive,
  registerStockLoss,
  getStockIncidents,
  getStockIncidentMovements,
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

  it("registerStockLoss valida entrada vazia ou quantidade invalida", async () => {
    await expect(
      registerStockLoss({
        groupId: "group-1",
        items: [],
      }),
    ).rejects.toThrow("Informe ao menos um item");

    await expect(
      registerStockLoss({
        groupId: "group-1",
        items: [{ stockItemId: "item-1", quantidade: 0 }],
      }),
    ).rejects.toThrow("Quantidade deve ser maior que zero");
  });

  it("registerStockLoss chama rpc_register_stock_loss e normaliza retorno", async () => {
    const rpcSpy = vi.spyOn(supabase, "rpc").mockResolvedValueOnce({
      data: [
        {
          incident_id: "inc-1",
          items_processed: 2,
          total_quantity_lost: 5,
          custo_total_estimado: "42.50",
          added_to_shopping_list_count: 1,
        },
      ],
      error: null,
    } as never);

    const result = await registerStockLoss({
      groupId: "group-1",
      titulo: "Queda de energia",
      categoria: "queda_energia",
      tipo: "perda",
      addToShoppingList: true,
      items: [
        { stockItemId: "item-1", quantidade: 2 },
        { stockItemId: "item-2", quantidade: 3, tipo: "descarte", addToShoppingList: false },
      ],
    });

    expect(rpcSpy).toHaveBeenCalledWith("rpc_register_stock_loss", {
      p_group_id: "group-1",
      p_items: [
        {
          stock_item_id: "item-1",
          quantidade: 2,
          tipo: "perda",
          observacao: null,
          add_to_shopping_list: true,
        },
        {
          stock_item_id: "item-2",
          quantidade: 3,
          tipo: "descarte",
          observacao: null,
          add_to_shopping_list: false,
        },
      ],
      p_incident_id: null,
      p_titulo: "Queda de energia",
      p_categoria: "queda_energia",
      p_ocorrido_em: null,
      p_observacoes: null,
      p_tipo: "perda",
      p_add_to_shopping_list: true,
      p_criado_por: null,
    });

    expect(result).toEqual({
      incidentId: "inc-1",
      itemsProcessed: 2,
      totalQuantityLost: 5,
      custoTotalEstimado: 42.5,
      addedToShoppingListCount: 1,
    });
  });

  it("getStockIncidents aplica filtros de grupo e data e converte custo para number", async () => {
    const lteMock = vi.fn().mockResolvedValueOnce({
      data: [
        {
          id: "inc-1",
          group_id: "group-1",
          titulo: "Geladeira desligada",
          categoria: "queda_energia",
          ocorrido_em: "2026-12-22T10:00:00Z",
          observacoes: null,
          custo_total_estimado: "120.75",
          criado_por: "user-1",
          criado_em: "2026-12-22T10:05:00Z",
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

    const incidents = await getStockIncidents("group-1", {
      startDate: "2026-12-01T00:00:00Z",
      endDate: "2026-12-31T23:59:59Z",
      limit: 10,
    });

    expect(eqMock).toHaveBeenCalledWith("group_id", "group-1");
    expect(limitMock).toHaveBeenCalledWith(10);
    expect(gteMock).toHaveBeenCalledWith("ocorrido_em", "2026-12-01T00:00:00Z");
    expect(lteMock).toHaveBeenCalledWith("ocorrido_em", "2026-12-31T23:59:59Z");
    expect(incidents[0]?.custo_total_estimado).toBe(120.75);
  });

  it("getStockIncidentMovements busca movimentos pelo incident_id", async () => {
    const orderMock = vi.fn().mockResolvedValueOnce({
      data: [{ id: "mov-1", incident_id: "inc-1", tipo: "perda", quantidade: 2 }],
      error: null,
    });
    const eqMock = vi.fn().mockReturnValueOnce({ order: orderMock });
    const selectMock = vi.fn().mockReturnValueOnce({ eq: eqMock });

    vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: selectMock,
    } as unknown as ReturnType<typeof supabase.from>);

    const movements = await getStockIncidentMovements("inc-1");
    expect(eqMock).toHaveBeenCalledWith("incident_id", "inc-1");
    expect(movements).toHaveLength(1);
    expect(movements[0]?.tipo).toBe("perda");
  });
});
