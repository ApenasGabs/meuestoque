export const SUGGESTION_TYPES = ["sugestao", "melhoria", "bug"] as const;
export type SuggestionType = (typeof SUGGESTION_TYPES)[number];

export const SUGGESTION_STATUSES = ["aberta", "em_analise", "atendida", "arquivada"] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

export const SUGGESTION_TYPE_LABELS: Record<SuggestionType, string> = {
  sugestao: "Sugestão",
  melhoria: "Melhoria",
  bug: "Correção de bug",
};

export const SUGGESTION_STATUS_LABELS: Record<SuggestionStatus, string> = {
  aberta: "Recebida",
  em_analise: "Em análise",
  atendida: "Atendida",
  arquivada: "Arquivada",
};

export const SUGGESTION_TITLE_MIN_LENGTH = 3;
export const SUGGESTION_TITLE_MAX_LENGTH = 120;
export const SUGGESTION_DESCRIPTION_MIN_LENGTH = 5;
export const SUGGESTION_DESCRIPTION_MAX_LENGTH = 2000;
export const SUGGESTION_RESOLUTION_NOTE_MAX_LENGTH = 1000;

export interface UserSuggestion {
  id: string;
  user_id: string;
  type: SuggestionType;
  title: string;
  description: string;
  status: SuggestionStatus;
  resolution_note: string | null;
  resolved_in_version: string | null;
  app_version: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  notified_seen_at: string | null;
  created_at: string;
  updated_at: string;
  author_name?: string | null;
}

export interface CreateSuggestionInput {
  type: SuggestionType;
  title: string;
  description: string;
  appVersion?: string | null;
}

export interface UpdateSuggestionAdminInput {
  status: SuggestionStatus;
  resolution_note?: string | null;
  resolved_in_version?: string | null;
}

export type SuggestionValidationResult =
  | {
      ok: true;
      data: {
        type: SuggestionType;
        title: string;
        description: string;
      };
    }
  | {
      ok: false;
      error: string;
    };

export interface AttendedSuggestionSummaryItem {
  id: string;
  type: SuggestionType;
  title: string;
  resolution_note: string | null;
  resolved_in_version: string | null;
  resolved_at: string | null;
}

export interface AttendedSuggestionsContextPayload {
  has_unread_attended: boolean;
  unread_count: number;
  items: AttendedSuggestionSummaryItem[];
  assistant_hint: string | null;
}

const isSuggestionType = (value: string): value is SuggestionType =>
  (SUGGESTION_TYPES as readonly string[]).includes(value);

/**
 * Validates and normalizes user input for creating a suggestion, improvement, or bug report.
 *
 * @param input - Raw suggestion fields from UI or MCP.
 * @returns Normalized payload or user-facing validation error message.
 */
export const validateSuggestionInput = (input: {
  type: string;
  title: string;
  description: string;
}): SuggestionValidationResult => {
  if (!isSuggestionType(input.type)) {
    return {
      ok: false,
      error: "Selecione um tipo válido: Sugestão, Melhoria ou Correção de bug.",
    };
  }

  const title = input.title.trim();
  if (title.length < SUGGESTION_TITLE_MIN_LENGTH) {
    return {
      ok: false,
      error: `O título precisa ter pelo menos ${SUGGESTION_TITLE_MIN_LENGTH} caracteres.`,
    };
  }
  if (title.length > SUGGESTION_TITLE_MAX_LENGTH) {
    return {
      ok: false,
      error: `O título deve ter no máximo ${SUGGESTION_TITLE_MAX_LENGTH} caracteres.`,
    };
  }

  const description = input.description.trim();
  if (description.length < SUGGESTION_DESCRIPTION_MIN_LENGTH) {
    return {
      ok: false,
      error: `Descreva com pelo menos ${SUGGESTION_DESCRIPTION_MIN_LENGTH} caracteres.`,
    };
  }
  if (description.length > SUGGESTION_DESCRIPTION_MAX_LENGTH) {
    return {
      ok: false,
      error: `A descrição deve ter no máximo ${SUGGESTION_DESCRIPTION_MAX_LENGTH} caracteres.`,
    };
  }

  return {
    ok: true,
    data: {
      type: input.type,
      title,
      description,
    },
  };
};

/**
 * Filters suggestions that were marked as attended and have not been acknowledged by the user yet.
 *
 * @param suggestions - List of user suggestions.
 * @returns Unread attended suggestions.
 */
export const filterUnreadAttendedSuggestions = (
  suggestions: readonly UserSuggestion[],
): UserSuggestion[] =>
  suggestions.filter(
    (item) => item.status === "atendida" && item.notified_seen_at === null,
  );

/**
 * Formats a concise human-readable notification message for an attended suggestion.
 *
 * @param suggestion - Attended suggestion record.
 * @returns Message suitable for toast or native browser Notification.
 */
export const formatSuggestionNotificationMessage = (
  suggestion: Pick<UserSuggestion, "type" | "title" | "resolution_note">,
): string => {
  const typeLabel = SUGGESTION_TYPE_LABELS[suggestion.type];
  const note = suggestion.resolution_note?.trim();
  if (note) {
    return `Sua ${typeLabel.toLowerCase()} "${suggestion.title}" foi atendida: ${note}`;
  }
  return `Sua ${typeLabel.toLowerCase()} "${suggestion.title}" foi atendida!`;
};

/**
 * Builds the `attended_suggestions` payload exposed by MCP `get_context`.
 *
 * @param unreadAttended - Unread attended suggestions for the authenticated user.
 * @returns Structured notification payload with optional assistant hint.
 */
export const buildAttendedSuggestionsContextPayload = (
  unreadAttended: readonly UserSuggestion[],
): AttendedSuggestionsContextPayload => {
  const items: AttendedSuggestionSummaryItem[] = unreadAttended.map((item) => ({
    id: item.id,
    type: item.type,
    title: item.title,
    resolution_note: item.resolution_note,
    resolved_in_version: item.resolved_in_version,
    resolved_at: item.resolved_at,
  }));

  const hasUnread = items.length > 0;
  return {
    has_unread_attended: hasUnread,
    unread_count: items.length,
    items,
    assistant_hint: hasUnread
      ? "O usuário possui sugestões/melhorias/bugs recém-atendidos. Avise-o de forma amigável sobre cada item atendido e, após informar, chame mark_suggestion_notification_seen com os IDs exibidos."
      : null,
  };
};
