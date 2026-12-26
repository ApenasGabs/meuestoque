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
  "db",
  "migration",
  "migrations",
  "schema",
]);

const TECHNICAL_PREFIX_REGEX =
  /^(?:[^\p{L}\p{N}]+\s*)?(?:\*\*([a-z0-9_/-]+):\*\*|([a-z0-9_/-]+):)\s+/iu;
const ISSUE_LINK_SUFFIX_REGEX =
  /\s*\((?:(?:Closes|Refs|Fixes|GH)\s+)?(?:\[#\d+\]\([^)]+\)|#\d+)(?:,\s*(?:(?:Closes|Refs|Fixes|GH)\s+)?(?:\[#\d+\]\([^)]+\)|#\d+))*\)\s*$/i;
const LEADING_SYMBOL_REGEX = /^[^\p{L}\p{N}]+/u;

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

const parseSemver = (version: string): ParsedSemver | null => {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/i.exec(
    version.trim(),
  );
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
};

/**
 * Compares two semantic version strings (`a > b => 1`, `a < b => -1`, `a === b => 0`),
 * following SemVer 2.0.0 precedence including pre-release identifiers.
 *
 * @param a - First semver string.
 * @param b - Second semver string.
 * @returns Comparison integer (`-1`, `0`, or `1`).
 */
export const compareSemver = (a: string, b: string): number => {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return a.localeCompare(b);

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const aHasPre = pa.prerelease.length > 0;
  const bHasPre = pb.prerelease.length > 0;
  if (!aHasPre && !bHasPre) return 0;
  if (!aHasPre && bHasPre) return 1;
  if (aHasPre && !bHasPre) return -1;

  const maxLen = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < maxLen; i += 1) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    if (idA === idB) continue;

    const aNum = /^\d+$/.test(idA);
    const bNum = /^\d+$/.test(idB);
    if (aNum && bNum) {
      return Number(idA) > Number(idB) ? 1 : -1;
    }
    if (aNum !== bNum) {
      return aNum ? -1 : 1;
    }
    return idA > idB ? 1 : -1;
  }

  return 0;
};

const isInternalFeatureItem = (raw: string): boolean => {
  const trimmed = raw.trim();
  const scopeMatch = TECHNICAL_PREFIX_REGEX.exec(trimmed);
  const scope = (scopeMatch?.[1] ?? scopeMatch?.[2])?.toLowerCase();
  if (scope && INTERNAL_SCOPES.has(scope)) {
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
  const hasNewerVersion =
    normalizedLastSeen === null || compareSemver(currentVersion, normalizedLastSeen) > 0;

  const unreadReleases = !hasNewerVersion
    ? []
    : normalizedLastSeen !== null
      ? allReleases.filter(
          (entry) =>
            compareSemver(entry.version, normalizedLastSeen) > 0 &&
            compareSemver(entry.version, currentVersion) <= 0,
        )
      : allReleases.filter((entry) => compareSemver(entry.version, currentVersion) <= 0);

  const unreadHighlights = buildUserFacingHighlights(unreadReleases, limit);
  const hasUnreadUpdates = hasNewerVersion && unreadHighlights.length > 0;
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
