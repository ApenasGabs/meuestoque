import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Toast } from "./Toast";

describe("Toast", () => {
  it("renderiza abaixo do header com role=status e botao explicito para fechar", () => {
    const onDismiss = vi.fn();
    render(
      <Toast visible type="info" onDismiss={onDismiss} testId="alarm-toast">
        2 alarmes de preco atingidos
      </Toast>,
    );

    const toast = screen.getByTestId("alarm-toast");
    expect(toast).toHaveAttribute("role", "status");
    expect(toast.className).toContain("top-16");

    fireEvent.click(screen.getByTestId("alarm-toast-dismiss"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("usa role=alert para erros e retorna null quando invisivel", () => {
    const { rerender } = render(
      <Toast visible type="error" testId="err-toast">
        Falha de rede
      </Toast>,
    );
    expect(screen.getByTestId("err-toast")).toHaveAttribute("role", "alert");

    rerender(
      <Toast visible={false} type="error" testId="err-toast">
        Falha de rede
      </Toast>,
    );
    expect(screen.queryByTestId("err-toast")).toBeNull();
  });
});
