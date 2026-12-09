import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal - bloqueio de scroll do body", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    document.body.style.overflow = "";
  });

  afterEach(() => {
    document.body.style.overflow = "";
  });

  it("bloqueia ao abrir e libera ao fechar pela prop open", () => {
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

    screen.getByTestId("modal").dispatchEvent(new Event("close"));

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
});
