import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBodyScrollLockForTests } from "../../utils/bodyScrollLock";
import { Drawer } from "../Drawer/Drawer";
import { Modal } from "./Modal";

describe("Modal - bloqueio de scroll do body", () => {
  let closeSpy: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    resetBodyScrollLockForTests();
    closeSpy = vi.fn<() => void>();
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
      closeSpy();
    });
  });

  afterEach(() => {
    resetBodyScrollLockForTests();
  });

  it("bloqueia ao abrir, chama dialog.close() e libera ao fechar pela prop open", () => {
    const { rerender } = render(
      <Modal open onClose={vi.fn()} testId="modal">
        conteudo
      </Modal>,
    );
    expect(document.body.style.overflow).toBe("hidden");

    rerender(
      <Modal open={false} onClose={vi.fn()} testId="modal">
        conteudo
      </Modal>,
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(document.body.style.overflow).toBe("");
  });

  it("libera o scroll e chama onClose quando o dialog fecha nativamente (ESC / voltar do Android)", () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} testId="modal">
        conteudo
      </Modal>,
    );
    expect(document.body.style.overflow).toBe("hidden");

    const dialog = screen.getByTestId("modal");
    dialog.removeAttribute("open");
    dialog.dispatchEvent(new Event("close"));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.body.style.overflow).toBe("");
  });

  it("libera o scroll quando desmontado ainda aberto", () => {
    const { unmount } = render(
      <Modal open onClose={vi.fn()} testId="modal">
        conteudo
      </Modal>,
    );
    expect(document.body.style.overflow).toBe("hidden");

    unmount();

    expect(document.body.style.overflow).toBe("");
  });

  it("mantem body travado quando Modal fecha enquanto um Drawer continua aberto", () => {
    const { rerender } = render(
      <>
        <Drawer open onClose={vi.fn()} title="Painel" testId="drawer">
          <button type="button">Acao</button>
        </Drawer>
        <Modal open onClose={vi.fn()} testId="modal">
          confirmacao
        </Modal>
      </>,
    );
    expect(document.body.style.overflow).toBe("hidden");

    rerender(
      <>
        <Drawer open onClose={vi.fn()} title="Painel" testId="drawer">
          <button type="button">Acao</button>
        </Drawer>
        <Modal open={false} onClose={vi.fn()} testId="modal">
          confirmacao
        </Modal>
      </>,
    );
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("nao perde scroll lock quando um Drawer monta fechado junto com Modal aberto", () => {
    render(
      <>
        <Modal open onClose={vi.fn()} testId="modal">
          conteudo
        </Modal>
        <Drawer open={false} onClose={vi.fn()} title="Fechado" testId="closed-drawer">
          vazio
        </Drawer>
      </>,
    );
    expect(document.body.style.overflow).toBe("hidden");
  });
});
