import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FreezerItem } from "../../../domain/freezerRules";
import * as webData from "../../../lib/webData";
import { FreezerDiscardDrawer } from "./FreezerDiscardDrawer";

vi.mock("../../../lib/webData", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/webData")>();
  return {
    ...actual,
    getStockIncidents: vi.fn(),
    createStockIncident: vi.fn(),
  };
});

const sampleItem: FreezerItem = {
  id: "freezer-1",
  group_id: "group-1",
  created_by: null,
  nome: "Polpa de Acerola Natural 500g",
  origem: "industrializado",
  categoria_freezer: "frutas_polpas",
  tags: [],
  data_congelamento: "2026-11-01",
  validade_congelado: "2026-12-12",
  dias_validade_descongelado: 3,
  sugestao_automatica_validade: false,
  quantidade: 2,
  unidade: "pct",
  porcoes_por_recipiente: 5,
  peso_estimado: 500,
  tipo_embalagem: "saco_ziploc",
  compartimento: "gaveta_meio_1",
  status: "congelado",
  data_inicio_descongelamento: null,
  limite_consumo_descongelado: null,
  metodo_descongelamento: "geladeira_lento",
  observacoes: null,
  incident_id: null,
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
};

describe("FreezerDiscardDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(webData.getStockIncidents).mockResolvedValue([
      {
        id: "inc-1",
        group_id: "group-1",
        titulo: "Queda de energia",
        categoria: "energia",
        ocorrido_em: "2026-12-21T12:00:00Z",
        observacoes: null,
        custo_total_estimado: 50,
        criado_por: null,
        criado_em: "2026-12-21T12:00:00Z",
      },
    ]);
    vi.mocked(webData.createStockIncident).mockResolvedValue({
      id: "inc-created-1",
      group_id: "group-1",
      titulo: "Freezer aberto",
      categoria: "acidente",
      ocorrido_em: "2026-12-22T12:00:00Z",
      observacoes: null,
      custo_total_estimado: 0,
      criado_por: null,
      criado_em: "2026-12-22T12:00:00Z",
    });
  });

  it("permite vincular descarte a incidente existente e enviar para lista de compras", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <FreezerDiscardDrawer
        open
        item={sampleItem}
        groupId="group-1"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByTestId("freezer-discard-mode-existing"));

    await waitFor(() => {
      expect(screen.getByTestId("freezer-discard-incident-select")).toHaveValue("inc-1");
    });

    fireEvent.change(screen.getByTestId("freezer-discard-notes"), {
      target: { value: "Descongelou durante queda de energia de 6h." },
    });
    fireEvent.click(screen.getByTestId("freezer-discard-send-to-list"));
    fireEvent.click(screen.getByTestId("freezer-discard-confirm-btn"));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith({
        item: sampleItem,
        incidentId: "inc-1",
        observacoes: "Descongelou durante queda de energia de 6h.",
        sendToShoppingList: true,
      });
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("cria novo incidente antes de confirmar descarte quando modo new está selecionado", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <FreezerDiscardDrawer
        open
        item={sampleItem}
        groupId="group-1"
        createdBy="user-1"
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByTestId("freezer-discard-mode-new"));
    fireEvent.change(screen.getByTestId("freezer-discard-incident-title"), {
      target: { value: "Freezer aberto" },
    });
    fireEvent.click(screen.getByTestId("freezer-discard-confirm-btn"));

    await waitFor(() => {
      expect(webData.createStockIncident).toHaveBeenCalledWith(
        expect.objectContaining({
          groupId: "group-1",
          titulo: "Freezer aberto",
          categoria: "energia",
        }),
      );
      expect(onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          incidentId: "inc-created-1",
        }),
      );
    });
  });
});
