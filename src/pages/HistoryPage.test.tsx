import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webData from "../lib/webData";
import { useAuthStore } from "../stores/authStore";
import { useGroupStore } from "../stores/groupStore";
import { HistoryPage } from "./HistoryPage";

vi.mock("../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/webData")>();
  return {
    ...actual,
    loadShoppingHistory: vi.fn(),
    getStockIncidents: vi.fn(),
    getStockIncidentDetails: vi.fn(),
    ensureActiveListForGroup: vi.fn(),
    addListItem: vi.fn(),
    adjustClosedListItem: vi.fn(),
    getStockItems: vi.fn().mockResolvedValue([]),
  };
});

describe("HistoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGroupStore.setState({
      groupId: "group-1",
      groupName: "Casa",
    });
    useAuthStore.setState({
      userId: "user-1",
    });
  });

  it("exibe aba Perdas e Incidentes, Resumo Mensal e card expansível com Repor na lista", async () => {
    const todayIso = new Date().toISOString();
    vi.mocked(webData.loadShoppingHistory).mockResolvedValue([
      {
        id: "list-1",
        group_id: "group-1",
        ativa: false,
        total: 200,
        finalizada_em: todayIso,
        closed_purchase_date: todayIso.slice(0, 10),
        items: [],
      },
    ]);
    vi.mocked(webData.getStockIncidents).mockResolvedValue([
      {
        id: "inc-1",
        group_id: "group-1",
        titulo: "Infestação de traças na despensa",
        categoria: "praga",
        ocorrido_em: todayIso,
        observacoes: "Despensa seca",
        custo_total_estimado: 42.8,
        criado_por: "user-1",
        criado_em: todayIso,
      },
    ]);
    vi.mocked(webData.getStockIncidentDetails).mockResolvedValue({
      incident: null,
      movements: [
        {
          id: "mov-1",
          item_id: "item-1",
          stock_item_id: "item-1",
          lot_id: null,
          incident_id: "inc-1",
          tipo: "perda",
          quantidade: 2,
          unidade: "pct",
          custo_unitario_ref: 13.45,
          observacao: null,
          origem: "loss_incident",
          source_list_id: null,
          source_list_item_id: null,
          criado_por: "user-1",
          criado_em: todayIso,
          stock_items: { nome: "Arroz Integral 5kg" },
        },
      ],
      freezerItems: [],
    });
    vi.mocked(webData.ensureActiveListForGroup).mockResolvedValue({
      id: "active-list-1",
      group_id: "group-1",
      ativa: true,
      total: null,
      finalizada_em: null,
      closed_purchase_date: null,
    });
    vi.mocked(webData.addListItem).mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>,
    );

    const lossesTab = await screen.findByTestId("history-tab-losses");
    await waitFor(() => {
      expect(lossesTab).toHaveTextContent("Perdas e Incidentes (1)");
    });

    fireEvent.click(lossesTab);

    expect(await screen.findByTestId("monthly-loss-summary-card")).toBeInTheDocument();
    expect(screen.getByTestId("monthly-summary-purchased")).toHaveTextContent("200,00");
    expect(screen.getByTestId("monthly-summary-total-loss")).toHaveTextContent("42,80");

    fireEvent.click(screen.getByTestId("incident-toggle-inc-1"));

    await waitFor(() => {
      expect(screen.getByTestId("incident-details-inc-1")).toBeInTheDocument();
    });
    expect(screen.getByText(/Arroz Integral 5kg/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("incident-restock-inc-1"));

    await waitFor(() => {
      expect(webData.addListItem).toHaveBeenCalledWith(
        expect.objectContaining({
          listId: "active-list-1",
          nome: "Arroz Integral 5kg",
          quantidade: "2 pct",
        }),
      );
    });
  });

  it("exibe estado vazio positivo quando não há incidentes", async () => {
    vi.mocked(webData.loadShoppingHistory).mockResolvedValue([]);
    vi.mocked(webData.getStockIncidents).mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={["/history?tab=losses"]}>
        <HistoryPage />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("losses-empty-state")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma perda registrada")).toBeInTheDocument();
    expect(screen.getByTestId("losses-empty-cta")).toBeInTheDocument();
  });

  it("exibe estado de erro com botão Tentar novamente quando falha ao carregar incidentes", async () => {
    vi.mocked(webData.loadShoppingHistory).mockResolvedValue([]);
    vi.mocked(webData.getStockIncidents).mockRejectedValueOnce(
      new Error("Erro de rede"),
    );

    render(
      <MemoryRouter initialEntries={["/history?tab=losses"]}>
        <HistoryPage />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("losses-error-state")).toBeInTheDocument();
    expect(screen.getByTestId("losses-retry-button")).toBeInTheDocument();
  });

  it("exibe rastro atualizado em/por e permite editar item retroativamente atualizando lista", async () => {
    const initialHistory = [
      {
        id: "list-retro-1",
        group_id: "group-1",
        ativa: false,
        total: 30,
        finalizada_em: "2026-12-15T20:15:00.000Z",
        closed_purchase_date: "2026-12-15",
        atualizado_em: "2026-12-20T11:00:00.000Z",
        updated_by: "user-2",
        updated_by_name: "Gabriel",
        items: [
          {
            id: "item-retro-1",
            list_id: "list-retro-1",
            nome: "Pão de Forma",
            quantidade: "1 un",
            quantidade_num: 1,
            unidade: "Un" as const,
            categoria: "Padaria",
            comprado: true,
            preco: 12.9,
            preco_unitario: 12.9,
            preco_total: 12.9,
            criado_por: "user-1",
            criado_em: "2026-12-15T20:00:00.000Z",
            atualizado_em: "2026-12-20T11:00:00.000Z",
            updated_by: "user-2",
            updated_by_name: "Gabriel",
          },
        ],
      },
    ];

    const updatedHistory = [
      {
        ...initialHistory[0],
        total: 42.9,
        items: [
          {
            ...initialHistory[0].items[0],
            quantidade: "2 un",
            quantidade_num: 2,
            preco: 25.8,
            preco_unitario: 12.9,
            preco_total: 25.8,
          },
        ],
      },
    ];

    vi.mocked(webData.loadShoppingHistory)
      .mockResolvedValueOnce(initialHistory)
      .mockResolvedValueOnce(updatedHistory);
    vi.mocked(webData.getStockIncidents).mockResolvedValue([]);
    vi.mocked(webData.adjustClosedListItem).mockResolvedValue({
      item_id: "item-retro-1",
      list_id: "list-retro-1",
      stock_item_id: "stock-1",
      lot_id: "lot-1",
      movement_id: "mov-1",
      previous_quantidade_num: 1,
      new_quantidade_num: 2,
      unidade: "un",
      previous_preco_total: 12.9,
      new_preco_total: 25.8,
      new_preco_unitario: 12.9,
      stock_quantity_delta: 1,
      new_stock_quantity: 2,
      list_total: 42.9,
      updated_by: "user-1",
    });

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("history-list-audit-list-retro-1")).toHaveTextContent(
      "por Gabriel",
    );
    expect(screen.getByTestId("history-item-audit-item-retro-1")).toHaveTextContent(
      "por Gabriel",
    );

    fireEvent.click(screen.getByTestId("history-edit-item-button-item-retro-1"));
    expect(await screen.findByTestId("retroactive-edit-drawer")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("retroactive-edit-quantity-input"), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByTestId("retroactive-edit-price-input"), {
      target: { value: "25.80" },
    });
    fireEvent.click(screen.getByTestId("retroactive-edit-submit"));

    await waitFor(() => {
      expect(webData.adjustClosedListItem).toHaveBeenCalledWith({
        itemId: "item-retro-1",
        quantidadeNum: 2,
        precoBruto: 25.8,
        desconto: 0,
        precoTotal: 25.8,
      });
    });

    await waitFor(() => {
      expect(webData.loadShoppingHistory).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(/Pão de Forma atualizado/)).toBeInTheDocument();
  });
});
