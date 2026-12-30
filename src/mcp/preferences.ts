import {
  DEFAULT_EXPIRY_ALERT_DAYS,
  normalizeExpiryAlertWindow,
  type ExpiryAlertWindow,
} from "../utils/stockStatus";
import { type AuthenticatedContext } from "./auth";

interface ProfileExpiryAlertRow {
  expiry_alert_days?: number | null;
  expiry_alert_hours?: number | null;
}

const DEFAULT_WINDOW: ExpiryAlertWindow = {
  days: DEFAULT_EXPIRY_ALERT_DAYS,
  hours: null,
};

const isMissingExpiryAlertColumnError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: string; message?: string };
  const code = errObj.code ?? "";
  const message = (errObj.message ?? "").toLowerCase();
  if (code === "42703" || code === "PGRST204") {
    return true;
  }
  return (
    (message.includes("expiry_alert_days") || message.includes("expiry_alert_hours")) &&
    (message.includes("does not exist") || message.includes("schema cache"))
  );
};

/**
 * Fetches the user's configured expiry alert thresholds from `public.profiles`.
 * Safely falls back to `{ days: 7, hours: null }` when unconfigured, when columns
 * are not yet migrated, or when running against minimal unit-test mocks.
 *
 * @param context - Authenticated MCP request context
 * @returns Normalized expiry alert window (`days` and optional `hours`)
 */
export const fetchUserExpiryAlertPreferences = async (
  context: AuthenticatedContext,
): Promise<ExpiryAlertWindow> => {
  if (!context.userId || typeof context.supabase?.from !== "function") {
    return { ...DEFAULT_WINDOW };
  }

  try {
    const query = context.supabase
      .from("profiles")
      .select("expiry_alert_days, expiry_alert_hours")
      .eq("id", context.userId) as unknown as {
      maybeSingle?: () => Promise<{ data?: unknown; error?: unknown }>;
      then?: Promise<{ data?: unknown; error?: unknown }>["then"];
    };

    if (!query || typeof query !== "object") {
      return { ...DEFAULT_WINDOW };
    }

    let result: { data?: unknown; error?: unknown } | undefined;
    if (typeof query.maybeSingle === "function") {
      result = await query.maybeSingle();
    } else if (typeof query.then === "function") {
      result = await (query as unknown as Promise<{ data?: unknown; error?: unknown }>);
    } else {
      return { ...DEFAULT_WINDOW };
    }

    if (!result) {
      return { ...DEFAULT_WINDOW };
    }

    if (result.error) {
      if (!isMissingExpiryAlertColumnError(result.error)) {
        console.warn(
          "[mcp:preferences] Failed to load expiry alert preferences, falling back to default:",
          result.error,
        );
      }
      return { ...DEFAULT_WINDOW };
    }

    if (!result.data) {
      return { ...DEFAULT_WINDOW };
    }

    const row = (Array.isArray(result.data) ? result.data[0] : result.data) as
      | ProfileExpiryAlertRow
      | null
      | undefined;

    if (!row || typeof row !== "object") {
      return { ...DEFAULT_WINDOW };
    }

    return normalizeExpiryAlertWindow({
      days: row.expiry_alert_days,
      hours: row.expiry_alert_hours,
    });
  } catch (err) {
    if (!isMissingExpiryAlertColumnError(err)) {
      console.warn(
        "[mcp:preferences] Unexpected error loading expiry alert preferences, falling back to default:",
        err,
      );
    }
    return { ...DEFAULT_WINDOW };
  }
};
