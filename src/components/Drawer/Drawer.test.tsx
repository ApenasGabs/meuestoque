import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBodyScrollLockForTests } from "../../utils/bodyScrollLock";
import { Drawer } from "./Drawer";

describe("Drawer - acessibilidade e fechamento", () => {
  beforeEach(() => {
    resetBodyScrollLockForTests();
  });

  afterEach(() => {
    resetBodyScrollLockForTests();
  });

  it("renderiza role=dialog, aria-modal e botao explicito de fechar", () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} title="Central de Alarmes" testId="alarms-drawer">
        <p>Conteudo</p>
      </Drawer>,
    );

    const dialog = screen.getByRole("dialog", { name: "Central de Alarmes" });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    const closeBtn = screen.getByTestId("alarms-drawer-close");
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("fecha ao pressionar Escape", () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} title="Filtros" testId="filters-drawer">
        <button type="button">Aplicar</button>
      </Drawer>,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("mantem o foco dentro do drawer com Tab e restaura o foco ao fechar", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Abrir";
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(
      <Drawer open onClose={vi.fn()} title="Painel" testId="trap-drawer">
        <button type="button">Botao interno</button>
      </Drawer>,
    );

    const closeBtn = screen.getByTestId("trap-drawer-close");
    const innerBtn = screen.getByRole("button", { name: "Botao interno" });

    expect(document.activeElement).toBe(closeBtn);

    innerBtn.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(innerBtn);

    rerender(
      <Drawer open={false} onClose={vi.fn()} title="Painel" testId="trap-drawer">
        <button type="button">Botao interno</button>
      </Drawer>,
    );
    expect(document.activeElement).toBe(trigger);

    trigger.remove();
  });
});
