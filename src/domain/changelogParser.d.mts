export interface ChangelogEntry {
  version: string;
  date: string;
  features: string[];
  fixes: string[];
}

export declare const DEFAULT_CHANGELOG_LIMIT: number;
export declare const DEFAULT_SNAPSHOT_LIMIT: number;

export declare const parseChangelogMarkdown: (
  markdown: string,
  maxEntries?: number,
) => ChangelogEntry[];
