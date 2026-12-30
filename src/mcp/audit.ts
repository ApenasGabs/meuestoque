import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Checks whether a PostgREST/Postgres error indicates missing audit columns
 * (`updated_by` or `atualizado_em`) on an environment whose migration has not run yet.
 *
 * @param error - Database error returned by Supabase/PostgREST
 * @returns `true` when the error references missing `updated_by` or `atualizado_em`
 */
export const isMissingAuditColumnError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: string; message?: string };
  const code = errObj.code ?? "";
  const message = (errObj.message ?? "").toLowerCase();
  if (!message.includes("updated_by") && !message.includes("atualizado_em")) {
    return false;
  }
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("does not exist") ||
    message.includes("schema cache")
  );
};

/**
 * Safely resolves display names from `public.profiles (id, nome)` for `updated_by` UUIDs.
 * Never queries `auth.users` and degrades to an empty map if `profiles` is unavailable.
 *
 * @param supabase - Authenticated Supabase/PostgREST client
 * @param userIds - Audit UUIDs to resolve
 * @returns Map of userId -> display name
 */
export const loadMcpProfileNamesByIds = async (
  supabase: SupabaseClient,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string>> => {
  const uniqueIds = Array.from(
    new Set(
      userIds.filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      ),
    ),
  );
  if (uniqueIds.length === 0) {
    return new Map();
  }

  try {
    const query = supabase.from("profiles")?.select("id, nome");
    if (!query || typeof query.in !== "function") {
      return new Map();
    }
    const { data, error } = await query.in("id", uniqueIds);
    if (error || !Array.isArray(data)) {
      return new Map();
    }

    const nameMap = new Map<string, string>();
    for (const profile of data as Array<{ id?: string; nome?: string | null }>) {
      const trimmed = profile.nome?.trim();
      if (profile.id && trimmed) {
        nameMap.set(profile.id, trimmed);
      }
    }
    return nameMap;
  } catch {
    return new Map();
  }
};
