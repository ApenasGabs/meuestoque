import packageJson from "../../package.json";
import changelogSnapshot from "../domain/changelogSnapshot.json";
import { DEFAULT_CHANGELOG_LIMIT, type ChangelogEntry } from "../domain/changelog";

export interface UserFacingHighlight {
  version: string;
  date: string;
  resumo: string;
}

export interface AppUpdatesPayload {
  current_version: string;
  last_seen_version: string | null;
  has_unread_updates: boolean;
  destaques_para_usuario: UserFacingHighlight[];
  recent_releases?: ChangelogEntry[];
}

const INTERNAL_SCOPES = new Set([
  "release",
  "e2e",
  "scripts",
  "script",
  "ci",
  "chore",
  "test",
  "tests",
  "docs",
  "doc",
  "build",
  "deps",
  "refactor",
  "lint",
  "style",
  "infra",
  "perf",
]);

const TECHNICAL_PREFIX_REGEX = /^\*\*([a-z0-9_-]+):\*\*\s*/i;
const ISSUE_LINK_SUFFIX_REGEX =
  /\s*\((?:Closes|Refs|Fixes|GH)\s+(?:\[#\d+\]\([^)]+\)|#\d+)(?:,\s*(?:Closes|Refs|Fixes|GH)?\s*(?:\[#\d+\]\([^)]+\)|#\d+))*\)\s*$/i;
const LEADING_SYMBOL_REGEX = /^[^\p{L}\p{N}]+/u;

const parseSemver = (version: string): [number, number, number] | null => {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/i.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
};

/**
 * Compares two semantic version strings (`a > b => 1`, `a < b => -1`, `a === b => 0`).
 *
 * @param a - First semver string.
 * @param b - Second semver string.
 * @returns Comparison integer (`-1`, `0`, or `1`).
 */
export const compareSemver = (a: string, b: string): number => {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return a.localeCompare(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
};

const isInternalFeatureItem = (raw: string): boolean => {
  const trimmed = raw.trim();
  const scopeMatch = TECHNICAL_PREFIX_REGEX.exec(trimmed);
  if (scopeMatch && INTERNAL_SCOPES.has(scopeMatch[1].toLowerCase())) {
    return true;
  }
  return false;
};

const sanitizeHighlightText = (raw: string): string => {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(TECHNICAL_PREFIX_REGEX, "");
  cleaned = cleaned.replace(LEADING_SYMBOL_REGEX, "").trim();
  cleaned = cleaned.replace(ISSUE_LINK_SUFFIX_REGEX, "").trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};

/**
 * Extracts user-facing feature highlights from changelog releases, discarding bug fixes
 * and internal/technical scopes (`release`, `e2e`, `scripts`, `ci`, `chore`, `test`, `docs`, etc.).
 *
 * @param releases - List of changelog entries ordered newest first.
 * @param maxHighlights - Maximum number of highlights to return (default: 5).
 * @returns Clean list of user-facing highlights.
 */
export const buildUserFacingHighlights = (
  releases: readonly ChangelogEntry[],
  maxHighlights: number = DEFAULT_CHANGELOG_LIMIT,
): UserFacingHighlight[] => {
  const safeMax =
    Number.isFinite(maxHighlights) && maxHighlights > 0
      ? Math.floor(maxHighlights)
      : DEFAULT_CHANGELOG_LIMIT;
  const highlights: UserFacingHighlight[] = [];

  for (const release of releases) {
    const features = Array.isArray(release.features) ? release.features : [];
    for (const rawFeature of features) {
      if (isInternalFeatureItem(rawFeature)) continue;
      const resumo = sanitizeHighlightText(rawFeature);
      if (!resumo) continue;
      highlights.push({
        version: release.version,
        date: release.date,
        resumo,
      });
      if (highlights.length >= safeMax) {
        return highlights;
      }
    }
  }

  return highlights;
};

/**
 * Returns the current application version declared in `package.json`.
 * Safe for Vercel Edge, Node, and browser bundles.
 *
 * @returns Current semantic version string (e.g. `"1.48.0"`).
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
 * Builds the neutral `app_updates` payload returned by `get_context` and `get_app_updates`.
 * Contains only structured facts (no imperative instructions) and filters out fixes/internal commits.
 *
 * @param lastSeenVersion - User's last seen version stored in `profiles.last_seen_mcp_version`.
 * @param limit - Maximum number of highlights/releases to include (default: 5).
 * @param options - Optional flags (`includeTechnical` to include raw `recent_releases`, `releases` override for tests, `currentVersion` override for tests).
 * @returns Structured update status and user-facing highlights.
 */
export const buildAppUpdatesPayload = (
  lastSeenVersion: string | null | undefined,
  limit: number = DEFAULT_CHANGELOG_LIMIT,
  options: {
    includeTechnical?: boolean;
    releases?: readonly ChangelogEntry[];
    currentVersion?: string;
  } = {},
): AppUpdatesPayload => {
  const currentVersion = options.currentVersion ?? getCurrentAppVersion();
  const normalizedLastSeen =
    typeof lastSeenVersion === "string" && lastSeenVersion.trim().length > 0
      ? lastSeenVersion.trim()
      : null;

  const allReleases = options.releases ?? (changelogSnapshot as ChangelogEntry[]);
  const isDifferentVersion = normalizedLastSeen !== currentVersion;

  const unreadReleases =
    isDifferentVersion && normalizedLastSeen
      ? allReleases.filter((entry) => compareSemver(entry.version, normalizedLastSeen) > 0)
      : isDifferentVersion
        ? allReleases
        : [];

  const unreadHighlights = buildUserFacingHighlights(unreadReleases, limit);
  const hasUnreadUpdates = isDifferentVersion && unreadHighlights.length > 0;
  const highlights = hasUnreadUpdates
    ? unreadHighlights
    : buildUserFacingHighlights(allReleases, limit);

  const payload: AppUpdatesPayload = {
    current_version: currentVersion,
    last_seen_version: normalizedLastSeen,
    has_unread_updates: hasUnreadUpdates,
    destaques_para_usuario: highlights,
  };

  if (options.includeTechnical) {
    const safeLimit =
      Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_CHANGELOG_LIMIT;
    payload.recent_releases = allReleases.slice(0, safeLimit);
  }

  return payload;
};
