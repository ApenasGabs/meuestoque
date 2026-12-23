import type { ReactElement } from "react";
import { parseInlineMarkdown } from "./inlineMarkdown";

/**
 * Renders a changelog bullet string with inline bold and code formatting without innerHTML.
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

/**
 * Formats an ISO date string (YYYY-MM-DD) into Brazilian DD/MM/YYYY format when valid.
 */
export const formatReleaseDate = (rawDate: string): string => {
  const trimmed = rawDate.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return trimmed;
  return `${match[3]}/${match[2]}/${match[1]}`;
};
