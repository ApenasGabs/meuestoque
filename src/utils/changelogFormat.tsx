import type { ReactElement } from "react";
import type { ChangelogEntry } from "../domain/changelog";
import { getCurrentAppVersion, getRecentReleases } from "../lib/appUpdates";
import { parseInlineMarkdown } from "./inlineMarkdown";

/**
 * Returns the current application version from Vite build-time define or `package.json` fallback.
 *
 * @returns Semantic version string without leading `v` (e.g. `"1.45.0"`).
 */
export const resolveAppVersion = (): string => {
  if (typeof __APP_VERSION__ !== "undefined" && __APP_VERSION__.trim().length > 0) {
    return __APP_VERSION__.trim();
  }
  return getCurrentAppVersion();
};

/**
 * Returns recent changelog entries from Vite build-time define or static snapshot fallback.
 *
 * @returns Ordered list of changelog entries from newest to oldest.
 */
export const resolveAppChangelog = (): ChangelogEntry[] => {
  if (typeof __APP_CHANGELOG__ !== "undefined" && Array.isArray(__APP_CHANGELOG__)) {
    return __APP_CHANGELOG__;
  }
  return getRecentReleases();
};

/**
 * Formats an ISO `YYYY-MM-DD` release date to `DD/MM/YYYY` for display.
 *
 * @param dateStr - Raw date string from changelog entry.
 * @returns Formatted date string or original value if not ISO `YYYY-MM-DD`.
 */
export const formatChangelogDate = (dateStr: string): string => {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr.trim();
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
};

/**
 * Renders inline markdown (`**bold**`, `` `code` ``) inside changelog bullets as React elements.
 *
 * @param line - Raw changelog bullet string.
 * @returns Array of formatted React elements.
 */
export const renderChangelogText = (line: string): ReactElement[] =>
  parseInlineMarkdown(line).map((token, index) => {
    if (token.type === "bold") {
      return (
        <strong key={index} className="font-semibold text-base-content">
          {token.value}
        </strong>
      );
    }
    if (token.type === "code") {
      return (
        <code key={index} className="rounded bg-base-200 px-1 py-0.5 text-xs font-mono break-all">
          {token.value}
        </code>
      );
    }
    return <span key={index}>{token.value}</span>;
  });
