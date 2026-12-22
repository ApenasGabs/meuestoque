import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FreezerDiscardModal } from "./FreezerDiscardModal";
import type { FreezerItem } from "../../../domain/freezerRules";
import * as webData from "../../../lib/webData";
import { useFreezerStore } from "../../../stores/freezerStore";

vi.mock("../../../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/webData")>();
  return {
    ...actual,
    getStockIncidents: vi.fn(),
    createStockIncident: vi.fn(),
    autoAddToShoppingList: vi.fn(),
  };
});

const makeFreezerItem = (): FreezerItem => ({
  id: "fr-1",
  group_id: "group-1",
  created_by: null,
  nome: "Polpa de Acerola Natural 500g",
  origem: "industrializado",
  categoria_freezer: "frutas_polpas",
  tags: [],
  data_congelamento: "2026-12-01",
  validade_congelado: "2026-12-12",
  dias_validade_descongelado: 3,
  sugestao_automatica_validade: false,
  quantidade: 2,
  unidade: "pct",
  porcoes_por_recipiente: 5,
  peso_estimado: 500,
  tipo_embalagem: "saco_ziploc",
  compartimento: "gaveta_superior_rapido",
  status: "congelado",
  data_inicio_descongelamento: null,
  limite_consumo_descongelado: null,
  metodo_descongelamento: "geladeira_lento",
  observacoes: null,
  incident_id: null,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
});

describe("FreezerDiscardModal", () => {
  const discardItemMock = vi.fn();

  beforeEach(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.open = true;
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.open = false;
      };
    }
    vi.clearAllMocks();
    useFreezerStore.setState({
      discardItem: discardItemMock,
    } as never);

    vi.mocked(webData.getStockIncidents).mockResolvedValue([
      {
        id: "inc-power",
        group_id: "group-1",
        titulo: "Queda de energia",
        categoria: "energia",
        ocorrido_em: "2026-12-21T12:00:00Z",
        observacoes: null,
        custo_total_estimado: 80,
        criado_por: null,
        criado_em: "2026-12-21T12:00:00Z",
      },
    ]);

    vi.mocked(webData.createStockIncident).mockResolvedValue({
      id: "inc-new",
      group_id: "group-1",
      titulo: "Novo incidente freezer",
      categoria: "energia",
      ocorrido_em: "2026-12-22T12:00:00Z",
      observacoes: null,
      custo_total_estimado: 0,
      criado_por: null,
      criado_em: "2026-12-22T12:00:00Z",
    });

    vi.mocked(webData.autoAddToShoppingList).mockResolvedValue(true);
    discardItemMock.mockResolvedValue(makeFreezerItem());
  });

  it("links discard to an existing incident and optionally adds to shopping list", async () => {
    const onSuccess = vi.fn();

    render(
      <FreezerDiscardModal
        open={true}
        onClose={vi.fn()}
        item={makeFreezerItem()}
        groupId="group-1"
        onSuccess={onSuccess}
      />,
    );

    fireEvent.click(screen.getByTestId("freezer-discard-mode-existing"));

    await waitFor(() => {
      expect(screen.getByTestId("freezer-discard-incident-select")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId("freezer-discard-notes-input"), {
      target: { value: "Descongelou durante queda de energia de 6h." },
    });
    fireEvent.click(screen.getByTestId("freezer-discard-shopping-list-checkbox"));
    fireEvent.click(screen.getByTestId("freezer-discard-confirm-btn"));

    await waitFor(() => {
      expect(discardItemMock).toHaveBeenCalledWith("fr-1", {
        incidentId: "inc-power",
        observacoes: "Descongelou durante queda de energia de 6h.",
      });
    });

    expect(webData.autoAddToShoppingList).toHaveBeenCalledWith(
      "group-1",
      "Polpa de Acerola Natural 500g",
    );
    expect(onSuccess).toHaveBeenCalledWith({
      itemName: "Polpa de Acerola Natural 500g",
      incidentTitle: "Queda de energia",
      addedToShoppingList: true,
    });
  });

  it("creates a new incident when mode is new", async () => {
    render(
      <FreezerDiscardModal
        open={true}
        onClose={vi.fn()}
        item={makeFreezerItem()}
        groupId="group-1"
      />,
    );

    fireEvent.click(screen.getByTestId("freezer-discard-mode-new"));
    fireEvent.change(screen.getByTestId("freezer-discard-title-input"), {
      target: { value: "Freezer desligado" },
    });
    fireEvent.click(screen.getByTestId("freezer-discard-confirm-btn"));

    await waitFor(() => {
      expect(webData.createStockIncident).toHaveBeenCalledWith(
        expect.objectContaining({
          groupId: "group-1",
          titulo: "Freezer desligado",
        }),
      );
      expect(discardItemMock).toHaveBeenCalledWith("fr-1", {
        incidentId: "inc-new",
        observacoes: null,
      });
    });
  });
});
