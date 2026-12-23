import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBodyScrollLockForTests } from "../../utils/bodyScrollLock";
import { AppUpdatesModal } from "./AppUpdatesModal";

describe("AppUpdatesModal", () => {
  beforeEach(() => {
    resetBodyScrollLockForTests();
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

  afterEach(() => {
    resetBodyScrollLockForTests();
  });

  it("renderiza versao, data formatada, novidades, correcoes e botao Entendi", () => {
    const onConfirm = vi.fn();
    render(
      <AppUpdatesModal
        open
        version="1.45.0"
        entry={{
          version: "1.45.0",
          date: "2026-12-23",
          features: ["**Flag Urgente** na Lista de Compras"],
          fixes: ["Preservacao de itens urgentes ao finalizar"],
        }}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("app-updates-version-badge")).toHaveTextContent("v1.45.0");
    expect(screen.getByTestId("app-updates-date")).toHaveTextContent("23/12/2026");
    expect(screen.getByText("Novidades da versão")).toBeInTheDocument();
    expect(screen.getByText("Flag Urgente")).toBeInTheDocument();
    expect(screen.getByText("Preservacao de itens urgentes ao finalizar")).toBeInTheDocument();

    const confirmBtn = screen.getByTestId("app-updates-confirm-button");
    expect(confirmBtn).toHaveClass("min-h-11");
    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("renderiza skeleton quando loading esta ativo", () => {
    render(
      <AppUpdatesModal
        open
        version="1.45.0"
        entry={null}
        loading
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("app-updates-loading")).toBeInTheDocument();
  });

  it("renderiza estado vazio quando release nao possui bullets detalhados", () => {
    render(
      <AppUpdatesModal
        open
        version="1.45.0"
        entry={{ version: "1.45.0", date: "2026-12-23", features: [], fixes: [] }}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("app-updates-empty")).toBeInTheDocument();
    expect(screen.getByText("Versão v1.45.0 instalada.")).toBeInTheDocument();
  });

  it("renderiza banner de erro de sincronizacao com acao Tentar novamente", () => {
    const onRetrySync = vi.fn();
    render(
      <AppUpdatesModal
        open
        version="1.45.0"
        entry={{ version: "1.45.0", date: "2026-12-23", features: ["Item"], fixes: [] }}
        syncError="Não foi possível sincronizar agora. Alteração mantida localmente."
        onConfirm={vi.fn()}
        onRetrySync={onRetrySync}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("app-updates-sync-error")).toBeInTheDocument();
    const retryBtn = screen.getByTestId("app-updates-retry-button");
    fireEvent.click(retryBtn);
    expect(onRetrySync).toHaveBeenCalledTimes(1);
  });

  it("chama onClose ao clicar no botao fechar e libera scroll ao desmontar", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <AppUpdatesModal
        open
        version="1.45.0"
        entry={null}
        onConfirm={vi.fn()}
        onClose={onClose}
      />,
    );

    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByTestId("app-updates-close-button"));
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.body.style.overflow).toBe("");
  });
});
