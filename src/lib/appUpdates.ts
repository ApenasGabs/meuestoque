import packageJson from "../../package.json";
import changelogSnapshot from "../domain/changelogSnapshot.json";
import { DEFAULT_CHANGELOG_LIMIT, type ChangelogEntry } from "../domain/changelog";

export interface AppUpdatesPayload {
  current_version: string;
  last_seen_version: string | null;
  has_unread_updates: boolean;
  recent_releases: ChangelogEntry[];
  assistant_hint: string | null;
}

/**
 * Returns the current application version declared in `package.json`.
 * Safe for Vercel Edge, Node, and browser bundles.
 *
 * @returns Current semantic version string (e.g. `"1.43.1"`).
 */
export const getCurrentAppVersion = (): string => packageJson.version;

/**
 * Returns recent changelog releases from the static Edge-safe snapshot.
 *
 * @param limit - Maximum number of releases to include (default: 5).
 * @returns Sliced list of recent changelog entries.
 */
export const getRecentReleases = (
  limit: number = DEFAULT_CHANGELOG_LIMIT,
): ChangelogEntry[] => {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_CHANGELOG_LIMIT;
  return (changelogSnapshot as ChangelogEntry[]).slice(0, safeLimit);
};

/**
 * Builds the `app_updates` payload returned by `get_context` and `get_app_updates`.
 *
 * @param lastSeenVersion - User's last seen version stored in `profiles.last_seen_mcp_version`.
 * @param limit - Maximum number of recent releases to include (default: 5).
 * @returns Structured update status and optional assistant hint when unread updates exist.
 */
export const buildAppUpdatesPayload = (
  lastSeenVersion: string | null | undefined,
  limit: number = DEFAULT_CHANGELOG_LIMIT,
): AppUpdatesPayload => {
  const currentVersion = getCurrentAppVersion();
  const normalizedLastSeen =
    typeof lastSeenVersion === "string" && lastSeenVersion.trim().length > 0
      ? lastSeenVersion.trim()
      : null;
  const hasUnreadUpdates = normalizedLastSeen !== currentVersion;

  return {
    current_version: currentVersion,
    last_seen_version: normalizedLastSeen,
    has_unread_updates: hasUnreadUpdates,
    recent_releases: getRecentReleases(limit),
    assistant_hint: hasUnreadUpdates
      ? `O usuário ainda não viu as novidades da versão v${currentVersion} do MeuEstoque neste canal. Comente de forma descontraída e breve o que mudou (usando recent_releases), dê uma opinião prática sobre como isso ajuda no dia a dia e chame mark_app_updates_seen após avisar.`
      : null,
  };
};
