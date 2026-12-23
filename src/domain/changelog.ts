export interface ChangelogEntry {
  version: string;
  date: string;
  features: string[];
  fixes: string[];
}

export const DEFAULT_CHANGELOG_LIMIT = 5;

const cleanChangelogBullet = (line: string): string => {
  return line
    .trim()
    .replace(/^\* (?::[a-z_]+: )?/, "")
    .replace(/\s\(\[.*?\]\(.*?\)\)$/, "")
    .trim();
};

/**
 * Parses a Keep-a-Changelog / semantic-release Markdown document into structured release entries.
 * Pure string parser with zero Node/DOM dependencies, safe for Vercel Edge, Node, and browser bundles.
 *
 * @param markdown - Raw contents of `CHANGELOG.md`.
 * @param maxEntries - Maximum number of recent releases to return (default: 5).
 * @returns Ordered list of parsed release entries from newest to oldest.
 * @example
 * const entries = parseChangelogMarkdown(changelogText, 5);
 */
export const parseChangelogMarkdown = (
  markdown: string,
  maxEntries: number = DEFAULT_CHANGELOG_LIMIT,
): ChangelogEntry[] => {
  if (!markdown || maxEntries <= 0) {
    return [];
  }

  const normalized = markdown.replace(/\r\n/g, "\n");
  const releases = normalized.split("## [").slice(1);

  return releases
    .map((release): ChangelogEntry | null => {
      const [header = "", ...rest] = release.split("\n");
      const trimmedHeader = header.trim();

      const versionMatch = trimmedHeader.match(/^([^\]]+)\]/);
      const dateMatch = trimmedHeader.match(/\(([^)]+)\)$/);

      if (!versionMatch) {
        return null;
      }

      const version = versionMatch[1].trim();
      const date = dateMatch ? dateMatch[1].trim() : "";

      const features: string[] = [];
      const fixes: string[] = [];
      let currentSection: "features" | "fixes" | null = null;

      for (const line of rest) {
        if (line.startsWith("### ")) {
          if (line.includes("Features") || line.includes("Novidades")) {
            currentSection = "features";
          } else if (line.includes("Bug Fixes") || line.includes("Correções")) {
            currentSection = "fixes";
          } else {
            currentSection = null;
          }
        } else if (line.trim().startsWith("* ") && currentSection) {
          const cleanLine = cleanChangelogBullet(line);
          if (!cleanLine) continue;

          if (currentSection === "features") {
            features.push(cleanLine);
          } else {
            fixes.push(cleanLine);
          }
        }
      }

      return { version, date, features, fixes };
    })
    .filter((entry): entry is ChangelogEntry => entry !== null)
    .slice(0, maxEntries);
};
