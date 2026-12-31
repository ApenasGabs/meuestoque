import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SyncIndicatorChip } from "./SyncIndicatorChip";

describe("SyncIndicatorChip", () => {
  it("renderiza estado offline com tokens e área de toque acessível", () => {
    render(<SyncIndicatorChip status="offline" pendingCount={2} />);

    const chip = screen.getByTestId("sync-indicator-chip");
    expect(chip).toHaveAttribute("data-sync-status", "offline");
    expect(chip).toHaveAttribute("role", "status");
    expect(chip).toHaveTextContent("Offline");
    expect(chip).toHaveAttribute("aria-label", expect.stringContaining("2 ações pendentes"));
    expect(chip.className).toContain("min-h-11");
    expect(chip.className).toContain("min-w-11");
  });

  it("renderiza estado sincronizando com animação de rotação no ícone", () => {
    render(<SyncIndicatorChip status="syncing" pendingCount={1} />);

    const chip = screen.getByTestId("sync-indicator-chip");
    expect(chip).toHaveAttribute("data-sync-status", "syncing");
    expect(chip).toHaveTextContent("Sincronizando\u2026");

    const svg = chip.querySelector("svg");
    expect(svg).toBeInTheDocument();
    expect(svg?.getAttribute("class")).toContain("animate-spin");
  });

  it("renderiza estado sincronizado", () => {
    render(<SyncIndicatorChip status="synced" />);

    const chip = screen.getByTestId("sync-indicator-chip");
    expect(chip).toHaveAttribute("data-sync-status", "synced");
    expect(chip).toHaveTextContent("Sincronizado");
  });

  it("renderiza botão de retentativa manual no estado de erro e aciona onRetry", () => {
    const onRetry = vi.fn();
    render(
      <SyncIndicatorChip
        status="error"
        pendingCount={1}
        lastError="Falha ao salvar no servidor"
        onRetry={onRetry}
      />,
    );

    const retryButton = screen.getByRole("button", { name: /Erro de Sync/i });
    expect(retryButton).toHaveAttribute("data-testid", "sync-indicator-chip");
    expect(retryButton).toHaveAttribute("data-sync-status", "error");
    expect(retryButton).toHaveTextContent("Erro de Sync");
    expect(retryButton).toHaveAttribute(
      "title",
      expect.stringContaining("Falha ao salvar no servidor"),
    );

    fireEvent.click(retryButton);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
