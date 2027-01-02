import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DuplicateStockCluster } from "../../../../domain/stockDuplicateDetection";
import { MergeByBrandModal } from "./MergeByBrandModal";

const mockCluster: DuplicateStockCluster = {
  clusterKey: "arroz tipo 1",
  targetBaseName: "Arroz Tipo 1",
  targetItemId: "id-camil",
  targetItemName: "Arroz Camil 5kg",
  sourceItemIds: ["id-namorado"],
  totalQuantity: 15,
  unidade: "Kg",
  hasZeroItem: false,
  consolidatedDisplayText: "15 kg · 3 pct de 5 kg",
  items: [
    {
      id: "id-camil",
      nome: "Arroz Camil 5kg",
      quantidade: 10,
      unidade: "Kg",
      inferredBrand: "Camil",
      packSize: 5,
      packLabel: "pct",
      equivalenceText: "10 kg (2× 5 kg)",
    },
    {
      id: "id-namorado",
      nome: "Arroz Namorado 5kg",
      quantidade: 5,
      unidade: "Kg",
      inferredBrand: "Namorado",
      packSize: 5,
      packLabel: "pct",
      equivalenceText: "5 kg (1× 5 kg)",
    },
  ],
};

describe("MergeByBrandModal", () => {
  beforeEach(() => {
    const setDialogsOpen = (isOpen: boolean): void => {
      document.querySelectorAll("dialog").forEach((element) => {
        if (isOpen) {
          element.setAttribute("open", "");
        } else {
          element.removeAttribute("open");
        }
      });
    };
    HTMLDialogElement.prototype.showModal = vi.fn(() => {
      setDialogsOpen(true);
    });
    HTMLDialogElement.prototype.close = vi.fn(() => {
      setDialogsOpen(false);
    });
  });

  it("exibe estado vazio quando não há duplicados por marca", () => {
    const onClose = vi.fn();
    render(
      <MergeByBrandModal
        open={true}
        onClose={onClose}
        clusters={[]}
        onMergeCluster={vi.fn()}
      />,
    );

    expect(screen.getByTestId("merge-modal-empty")).toBeInTheDocument();
    expect(screen.getByText("Nenhum duplicado por marca")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("merge-modal-empty-close-button"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("exibe pré-visualização, preserva lotes/variantes na mensagem e conclui unificação com sucesso", async () => {
    const onMergeCluster = vi.fn().mockResolvedValue({
      target_item_id: "id-camil",
      target_nome: "Arroz Tipo 1",
      merged_source_ids: ["id-namorado"],
      transferred_lots_count: 2,
      final_quantity: 15,
      final_min_quantity: 2,
    });
    const onClose = vi.fn();

    const { rerender } = render(
      <MergeByBrandModal
        open={true}
        onClose={onClose}
        clusters={[mockCluster]}
        onMergeCluster={onMergeCluster}
      />,
    );

    expect(screen.getByTestId("merge-modal-preservation-notice")).toHaveTextContent(
      "Variantes como Arroz Integral seguem separadas",
    );
    expect(screen.getByText("Arroz Tipo 1")).toBeInTheDocument();
    expect(screen.getByText("15 kg · 3 pct de 5 kg")).toBeInTheDocument();
    expect(screen.getByText("Lote: Camil")).toBeInTheDocument();
    expect(screen.getByText("Lote: Namorado")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("merge-modal-confirm-button"));

    await waitFor(() => {
      expect(onMergeCluster).toHaveBeenCalledWith({
        targetItemId: "id-camil",
        sourceItemIds: ["id-namorado"],
        sumQuantities: true,
        targetName: "Arroz Tipo 1",
      });
      expect(screen.getByTestId("merge-modal-success")).toBeInTheDocument();
    });

    // Simula atualização da lista após fetchItems esvaziar os clusters duplicados
    rerender(
      <MergeByBrandModal
        open={true}
        onClose={onClose}
        clusters={[]}
        onMergeCluster={onMergeCluster}
      />,
    );
    expect(screen.getByTestId("merge-modal-success")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("merge-modal-view-stock-button"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
