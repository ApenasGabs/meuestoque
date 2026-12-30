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

    if (!result || result.error || !result.data) {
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
  } catch {
    return { ...DEFAULT_WINDOW };
  }
};
