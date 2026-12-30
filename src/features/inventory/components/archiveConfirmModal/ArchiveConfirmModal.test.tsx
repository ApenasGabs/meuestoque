import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArchiveConfirmModal } from "./ArchiveConfirmModal";

describe("ArchiveConfirmModal", () => {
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

  it("renderiza texto singular, icone SVG e aciona cancelar/confirmar", async () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <ArchiveConfirmModal
        open={true}
        onClose={onClose}
        onConfirm={onConfirm}
        itemName="Arroz Integral 5kg"
      />,
    );

    const modal = screen.getByTestId("archive-confirm-modal");
    expect(screen.getByText("Arquivar item?")).toBeInTheDocument();
    expect(screen.getByText(/Arroz Integral 5kg/)).toBeInTheDocument();
    expect(modal.querySelector("svg")).not.toBeNull();

    fireEvent.click(screen.getByTestId("archive-confirm-cancel-btn"));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("archive-confirm-submit-btn"));
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(2);
    });
  });

  it("renderiza contagem plural no modo em lote", () => {
    render(
      <ArchiveConfirmModal
        open={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        count={3}
      />,
    );

    expect(screen.getByText("Arquivar 3 itens?")).toBeInTheDocument();
    expect(screen.getByText(/Os 3 itens selecionados/)).toBeInTheDocument();
  });
});
