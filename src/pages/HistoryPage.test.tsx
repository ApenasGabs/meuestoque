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
      setListId: vi.fn(),
    } as unknown as Partial<ReturnType<typeof useGroupStore.getState>>);
    useAuthStore.setState({
      userId: "user-1",
    } as unknown as Partial<ReturnType<typeof useAuthStore.getState>>);

    vi.mocked(webData.loadShoppingHistory).mockResolvedValue([
      {
        id: "list-1",
        group_id: "group-1",
        ativa: false,
        total: 1240,
        finalizada_em: new Date().toISOString(),
        closed_purchase_date: new Date().toISOString().slice(0, 10),
        items: [],
      },
    ]);

    vi.mocked(webData.getStockIncidents).mockResolvedValue([
      {
        id: "inc-1",
        group_id: "group-1",
        titulo: "Infestação de traças na despensa",
        categoria: "praga",
        ocorrido_em: new Date().toISOString(),
        observacoes: null,
        custo_total_estimado: 42.8,
        criado_por: "user-1",
        criado_em: new Date().toISOString(),
      },
      {
        id: "inc-2",
        group_id: "group-1",
        titulo: "Leite vencido",
        categoria: "vencimento",
        ocorrido_em: new Date().toISOString(),
        observacoes: null,
        custo_total_estimado: 15,
        criado_por: "user-1",
        criado_em: new Date().toISOString(),
      },
    ]);

    vi.mocked(webData.getStockIncidentDetails).mockResolvedValue({
      incident: null,
      movements: [
        {
          id: "mv-1",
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
          criado_em: new Date().toISOString(),
          stock_items: { nome: "Arroz Integral 5kg", categoria: "Grãos" },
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
    vi.mocked(webData.addListItem).mockResolvedValue({} as never);
  });

  it("alterna para aba Perdas e Incidentes, exibe Resumo Mensal, expande incidente e repõe na lista", async () => {
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("history-tab-purchases")).toHaveTextContent("Compras (1)");
      expect(screen.getByTestId("history-tab-losses")).toHaveTextContent(
        "Perdas e Incidentes (2)",
      );
    });

    fireEvent.click(screen.getByTestId("history-tab-losses"));

    expect(screen.getByTestId("history-monthly-summary")).toBeInTheDocument();
    expect(screen.getByTestId("history-monthly-purchased")).toHaveTextContent("1.240,00");
    expect(screen.getByTestId("history-monthly-avoidable")).toHaveTextContent("15,00");
    expect(screen.getByTestId("history-monthly-incidents")).toHaveTextContent("42,80");

    // Expand incident inc-1
    fireEvent.click(screen.getByTestId("incident-toggle-inc-1"));

    await waitFor(() => {
      expect(screen.getByText(/Arroz Integral 5kg · -2 pct/)).toBeInTheDocument();
    });

    expect(screen.getByTestId("incident-add-items-inc-1")).toBeInTheDocument();

    // Restock items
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

  it("exibe empty state quando não há incidentes e error state quando falha", async () => {
    vi.mocked(webData.getStockIncidents).mockResolvedValueOnce([]);

    render(
      <MemoryRouter initialEntries={["/history?tab=losses"]}>
        <HistoryPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("history-losses-empty")).toBeInTheDocument();
    });
    expect(screen.getByTestId("history-losses-empty-cta")).toBeInTheDocument();
  });
});
