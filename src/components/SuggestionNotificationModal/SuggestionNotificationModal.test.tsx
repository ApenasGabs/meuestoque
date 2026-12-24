import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { UserSuggestion } from "../../domain/suggestions";
import { SuggestionNotificationModal } from "./SuggestionNotificationModal";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(() => {
    document.querySelectorAll("dialog").forEach((dialog) => {
      dialog.setAttribute("open", "");
    });
  });
  HTMLDialogElement.prototype.close = vi.fn(() => {
    document.querySelectorAll("dialog").forEach((dialog) => {
      dialog.removeAttribute("open");
    });
  });
});

const attendedItem: UserSuggestion = {
  id: "sug-1",
  user_id: "user-1",
  type: "melhoria",
  title: "Filtro de validade rapida",
  description: "Filtrar itens que vencem esta semana.",
  status: "atendida",
  resolution_note: "Adicionado no menu de estoque!",
  resolved_in_version: "1.47.0",
  app_version: "1.46.6",
  resolved_at: "2026-12-24T10:00:00.000Z",
  resolved_by: "admin-1",
  notified_seen_at: null,
  created_at: "2026-12-23T20:00:00.000Z",
  updated_at: "2026-12-24T10:00:00.000Z",
};

describe("SuggestionNotificationModal", () => {
  it("renderiza sugestao atendida com nota e versao e dispara confirmacao", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <SuggestionNotificationModal
        open
        suggestions={[attendedItem]}
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );

    expect(screen.getByText("Sua sugestão foi atendida!")).toBeInTheDocument();
    expect(screen.getByText("Filtro de validade rapida")).toBeInTheDocument();
    expect(screen.getByText("Adicionado no menu de estoque!")).toBeInTheDocument();
    expect(screen.getByText("v1.47.0")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("suggestion-notification-confirm-button"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("exibe banner de erro e botao de retry quando syncError existe", () => {
    const onRetry = vi.fn();
    render(
      <SuggestionNotificationModal
        open
        suggestions={[attendedItem]}
        syncError="Falha temporaria"
        onConfirm={vi.fn()}
        onRetrySync={onRetry}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("suggestion-notification-sync-error")).toHaveTextContent(
      "Falha temporaria",
    );
    fireEvent.click(screen.getByTestId("suggestion-notification-retry-button"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
