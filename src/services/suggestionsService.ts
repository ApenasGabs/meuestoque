import {
  formatSuggestionNotificationMessage,
  validateSuggestionInput,
  type CreateSuggestionInput,
  type SuggestionStatus,
  type UpdateSuggestionAdminInput,
  type UserSuggestion,
} from "../domain/suggestions";
import { supabase } from "../lib/supabase";

const SUGGESTION_SELECT =
  "id, user_id, type, title, description, status, resolution_note, resolved_in_version, app_version, resolved_at, resolved_by, notified_seen_at, created_at, updated_at";

interface ProfileAdminRow {
  is_admin?: boolean | null;
}

interface ProfileNameRow {
  id: string;
  nome: string | null;
}

/**
 * Checks whether the given user has administrative privileges (`profiles.is_admin = true`).
 *
 * @param userId - Authenticated user ID.
 * @returns True if the user is an administrator, false otherwise.
 */
export const fetchIsUserAdmin = async (userId: string): Promise<boolean> => {
  if (!userId) return false;

  const { data, error } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return false;
  }

  return Boolean((data as ProfileAdminRow | null)?.is_admin);
};

/**
 * Loads all suggestions submitted by the specified user, newest first.
 *
 * @param userId - Authenticated user ID.
 * @returns List of suggestions owned by the user.
 */
export const fetchMySuggestions = async (userId: string): Promise<UserSuggestion[]> => {
  const { data, error } = await supabase
    .from("user_suggestions")
    .select(SUGGESTION_SELECT)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message || "Não foi possível carregar suas sugestões.");
  }

  return (data ?? []) as UserSuggestion[];
};

/**
 * Loads suggestions owned by the user that were marked as attended and not yet acknowledged.
 *
 * @param userId - Authenticated user ID.
 * @returns Unread attended suggestions, most recently resolved first.
 */
export const fetchUnreadAttendedSuggestions = async (
  userId: string,
): Promise<UserSuggestion[]> => {
  const { data, error } = await supabase
    .from("user_suggestions")
    .select(SUGGESTION_SELECT)
    .eq("user_id", userId)
    .eq("status", "atendida")
    .is("notified_seen_at", null)
    .order("resolved_at", { ascending: false });

  if (error) {
    throw new Error(error.message || "Não foi possível verificar sugestões atendidas.");
  }

  return (data ?? []) as UserSuggestion[];
};

/**
 * Creates a new suggestion, improvement, or bug report for the authenticated user.
 *
 * @param userId - Authenticated user ID.
 * @param input - Suggestion type, title, description, and optional app version.
 * @returns Created suggestion record.
 */
export const createSuggestion = async (
  userId: string,
  input: CreateSuggestionInput,
): Promise<UserSuggestion> => {
  const validation = validateSuggestionInput(input);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const { data, error } = await supabase
    .from("user_suggestions")
    .insert({
      user_id: userId,
      type: validation.data.type,
      title: validation.data.title,
      description: validation.data.description,
      status: "aberta" as SuggestionStatus,
      app_version: input.appVersion?.trim() || null,
    })
    .select(SUGGESTION_SELECT)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Não foi possível registrar sua sugestão.");
  }

  return data as UserSuggestion;
};

/**
 * Marks one or more attended suggestions as acknowledged (`notified_seen_at = now`).
 *
 * @param userId - Authenticated user ID.
 * @param suggestionIds - IDs of attended suggestions to mark as seen.
 * @returns ISO timestamp applied to `notified_seen_at`.
 */
export const markSuggestionsNotifiedSeen = async (
  userId: string,
  suggestionIds: readonly string[],
): Promise<string> => {
  const seenAt = new Date().toISOString();
  if (suggestionIds.length === 0) {
    return seenAt;
  }

  const { error } = await supabase
    .from("user_suggestions")
    .update({ notified_seen_at: seenAt })
    .eq("user_id", userId)
    .in("id", [...suggestionIds]);

  if (error) {
    throw new Error(error.message || "Não foi possível confirmar a leitura da notificação.");
  }

  return seenAt;
};

/**
 * Loads all user suggestions across accounts for administrators, enriching author names when available.
 *
 * @returns List of all suggestions sorted newest first.
 */
export const fetchAllSuggestionsForAdmin = async (): Promise<UserSuggestion[]> => {
  const { data, error } = await supabase
    .from("user_suggestions")
    .select(SUGGESTION_SELECT)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message || "Não foi possível carregar as sugestões para administração.");
  }

  const suggestions = (data ?? []) as UserSuggestion[];
  const uniqueUserIds = Array.from(new Set(suggestions.map((item) => item.user_id)));

  if (uniqueUserIds.length === 0) {
    return suggestions;
  }

  const { data: profilesData } = await supabase
    .from("profiles")
    .select("id, nome")
    .in("id", uniqueUserIds);

  const nameByUserId = new Map<string, string>();
  for (const row of (profilesData ?? []) as ProfileNameRow[]) {
    if (row.nome && row.nome.trim().length > 0) {
      nameByUserId.set(row.id, row.nome.trim());
    }
  }

  return suggestions.map((item) => ({
    ...item,
    author_name: nameByUserId.get(item.user_id) ?? null,
  }));
};

/**
 * Updates a suggestion's status and optional resolution note/version as an administrator.
 *
 * @param suggestionId - Target suggestion ID.
 * @param input - New status, resolution note, and version.
 * @returns Updated suggestion record.
 */
export const updateSuggestionStatusForAdmin = async (
  suggestionId: string,
  input: UpdateSuggestionAdminInput,
): Promise<UserSuggestion> => {
  const trimmedNote = input.resolution_note?.trim() || null;
  const trimmedVersion = input.resolved_in_version?.trim() || null;

  const { data, error } = await supabase
    .from("user_suggestions")
    .update({
      status: input.status,
      resolution_note: trimmedNote,
      resolved_in_version: trimmedVersion,
    })
    .eq("id", suggestionId)
    .select(SUGGESTION_SELECT)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Não foi possível atualizar o status da sugestão.");
  }

  return data as UserSuggestion;
};

/**
 * Dispatches a native browser Notification when permission is already granted.
 *
 * @param suggestion - Attended suggestion record.
 * @returns True if a native notification was dispatched.
 */
export const sendNativeSuggestionNotification = (
  suggestion: Pick<UserSuggestion, "id" | "type" | "title" | "resolution_note">,
): boolean => {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return false;
  }

  if (Notification.permission !== "granted") {
    return false;
  }

  try {
    const body = formatSuggestionNotificationMessage(suggestion);
    new Notification("Sua sugestão foi atendida!", {
      body,
      tag: `suggestion-attended-${suggestion.id}`,
    });
    return true;
  } catch {
    return false;
  }
};
