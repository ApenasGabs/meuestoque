import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBodyScrollLockForTests } from "../../utils/bodyScrollLock";
import { WhatsNewModal } from "./WhatsNewModal";

describe("WhatsNewModal", () => {
  beforeEach(() => {
    resetBodyScrollLockForTests();
  });

  afterEach(() => {
    resetBodyScrollLockForTests();
  });

  it("exibe versão, data formatada, novidades, correções e botão Entendi", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <WhatsNewModal
        open
        version="1.45.0"
        entry={{
          version: "1.45.0",
          date: "2026-12-22",
          features: ["Flag **Urgente** na Lista de Compras"],
          fixes: ["Ajuste de contraste em `360x680`"],
        }}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByTestId("whats-new-modal")).toBeInTheDocument();
    expect(screen.getByTestId("whats-new-version-badge")).toHaveTextContent("v1.45.0");
    expect(screen.getByTestId("whats-new-date")).toHaveTextContent("22/12/2026");
    expect(screen.getByText("NOVIDADES")).toBeInTheDocument();
    expect(screen.getByText("CORREÇÕES")).toBeInTheDocument();
    expect(screen.getByText("Urgente")).toBeInTheDocument();
    expect(screen.getByText("360x680")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(screen.getByTestId("whats-new-confirm-button"));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("whats-new-close-button"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("exibe estados de loading, empty e erro com retry", () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <WhatsNewModal open loading version="1.45.0" onClose={vi.fn()} onConfirm={onConfirm} />,
    );

    expect(screen.getByTestId("whats-new-loading")).toBeInTheDocument();

    rerender(
      <WhatsNewModal
        open
        version="1.45.0"
        entry={null}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByTestId("whats-new-empty")).toHaveTextContent("Versão v1.45.0 instalada.");

    rerender(
      <WhatsNewModal
        open
        version="1.45.0"
        entry={null}
        syncError="Não foi possível sincronizar agora. Alteração mantida localmente."
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByTestId("whats-new-sync-error")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("whats-new-retry-button"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("fecha ao pressionar Escape e libera o scroll lock", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <WhatsNewModal open version="1.45.0" onClose={onClose} onConfirm={vi.fn()} />,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.body.style.overflow).toBe("");
  });
});
