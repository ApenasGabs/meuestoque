import { describe, expect, it } from "vitest";
import {
  buildAttendedSuggestionsContextPayload,
  filterUnreadAttendedSuggestions,
  formatSuggestionNotificationMessage,
  SUGGESTION_STATUS_LABELS,
  SUGGESTION_TYPE_LABELS,
  validateSuggestionInput,
  type UserSuggestion,
} from "./suggestions";

const baseSuggestion: UserSuggestion = {
  id: "sug-1",
  user_id: "user-1",
  type: "melhoria",
  title: "Filtro por validade no estoque",
  description: "Seria util filtrar itens que vencem em 7 dias.",
  status: "atendida",
  resolution_note: "Adicionado filtro rapido de vencimento na tela de estoque.",
  resolved_in_version: "1.47.0",
  app_version: "1.46.6",
  resolved_at: "2026-12-24T10:00:00.000Z",
  resolved_by: "admin-1",
  notified_seen_at: null,
  created_at: "2026-12-23T20:00:00.000Z",
  updated_at: "2026-12-24T10:00:00.000Z",
};

describe("domain/suggestions", () => {
  it("expoe labels legiveis para tipos e status", () => {
    expect(SUGGESTION_TYPE_LABELS.sugestao).toBe("Sugestão");
    expect(SUGGESTION_TYPE_LABELS.melhoria).toBe("Melhoria");
    expect(SUGGESTION_TYPE_LABELS.bug).toBe("Correção de bug");
    expect(SUGGESTION_STATUS_LABELS.aberta).toBe("Recebida");
    expect(SUGGESTION_STATUS_LABELS.em_analise).toBe("Em análise");
    expect(SUGGESTION_STATUS_LABELS.atendida).toBe("Atendida");
    expect(SUGGESTION_STATUS_LABELS.arquivada).toBe("Arquivada");
  });

  it("valida entrada valida fazendo trim", () => {
    const result = validateSuggestionInput({
      type: "bug",
      title: "  Botao nao responde no mobile  ",
      description: "  Ao clicar em salvar no Safari mobile nada acontece.  ",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual({
        type: "bug",
        title: "Botao nao responde no mobile",
        description: "Ao clicar em salvar no Safari mobile nada acontece.",
      });
    }
  });

  it("rejeita titulo curto, descricao curta ou tipo invalido", () => {
    expect(
      validateSuggestionInput({
        type: "sugestao",
        title: "ab",
        description: "Descricao valida aqui",
      }).ok,
    ).toBe(false);

    expect(
      validateSuggestionInput({
        type: "melhoria",
        title: "Titulo valido",
        description: "1234",
      }).ok,
    ).toBe(false);

    expect(
      validateSuggestionInput({
        type: "outro" as "bug",
        title: "Titulo valido",
        description: "Descricao suficientemente longa",
      }).ok,
    ).toBe(false);
  });

  it("filtra apenas sugestoes atendidas com notified_seen_at nulo", () => {
    const list: UserSuggestion[] = [
      baseSuggestion,
      { ...baseSuggestion, id: "sug-2", notified_seen_at: "2026-12-24T11:00:00.000Z" },
      { ...baseSuggestion, id: "sug-3", status: "aberta", notified_seen_at: null },
      { ...baseSuggestion, id: "sug-4", status: "em_analise", notified_seen_at: null },
    ];

    const unread = filterUnreadAttendedSuggestions(list);
    expect(unread.map((item) => item.id)).toEqual(["sug-1"]);
  });

  it("formata mensagem de notificacao com e sem nota de resolucao", () => {
    expect(formatSuggestionNotificationMessage(baseSuggestion)).toContain(
      "Filtro por validade no estoque",
    );
    expect(formatSuggestionNotificationMessage(baseSuggestion)).toContain(
      "Adicionado filtro rapido",
    );

    const withoutNote: UserSuggestion = { ...baseSuggestion, resolution_note: null };
    expect(formatSuggestionNotificationMessage(withoutNote)).toContain("foi atendida");
  });

  it("monta payload MCP de sugestoes atendidas pendentes com assistant_hint", () => {
    const payload = buildAttendedSuggestionsContextPayload([baseSuggestion]);
    expect(payload.has_unread_attended).toBe(true);
    expect(payload.unread_count).toBe(1);
    expect(payload.items).toHaveLength(1);
    expect(payload.assistant_hint).toContain("mark_suggestion_notification_seen");

    const emptyPayload = buildAttendedSuggestionsContextPayload([]);
    expect(emptyPayload.has_unread_attended).toBe(false);
    expect(emptyPayload.unread_count).toBe(0);
    expect(emptyPayload.assistant_hint).toBeNull();
  });
});
