import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "./OfflineBanner";

describe("OfflineBanner", () => {
  it("não renderiza quando está online", () => {
    render(
      <OfflineBanner
        isOnline={true}
        pendingCount={3}
        dismissed={false}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();
  });

  it("não renderiza quando não há ações pendentes", () => {
    render(
      <OfflineBanner
        isOnline={false}
        pendingCount={0}
        dismissed={false}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();
  });

  it("não renderiza quando foi dispensado pelo usuário", () => {
    render(
      <OfflineBanner
        isOnline={false}
        pendingCount={2}
        dismissed={true}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();
  });

  it("renderiza mensagem no singular para 1 pendência e no plural para múltiplas", () => {
    const { rerender } = render(
      <OfflineBanner
        isOnline={false}
        pendingCount={1}
        dismissed={false}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByTestId("offline-banner")).toHaveTextContent(
      "Offline \u00b7 1 ação pendente",
    );

    rerender(
      <OfflineBanner
        isOnline={false}
        pendingCount={3}
        dismissed={false}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByTestId("offline-banner")).toHaveTextContent(
      "Offline \u00b7 3 ações pendentes",
    );
  });

  it("aciona onDismiss ao clicar no botão de fechar transparente com área >= 44px", () => {
    const onDismiss = vi.fn();
    render(
      <OfflineBanner
        isOnline={false}
        pendingCount={3}
        dismissed={false}
        onDismiss={onDismiss}
      />,
    );

    const dismissButton = screen.getByTestId("offline-banner-dismiss");
    expect(dismissButton.className).toContain("min-h-11");
    expect(dismissButton.className).toContain("min-w-11");
    expect(dismissButton.className).toContain("bg-transparent");

    fireEvent.click(dismissButton);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
