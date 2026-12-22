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
    expect(lossesTab).toHaveTextContent("Perdas e Incidentes (1)");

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
});
