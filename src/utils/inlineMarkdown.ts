export interface InlineMarkdownToken {
  type: "text" | "bold" | "code";
  value: string;
}

const STRIP_LEADING_EMOJI_PATTERN = /^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u;

/**
 * Parses a single line of inline Markdown (**bold**, `code`, and [label](url))
 * into safe plain-text tokens without using innerHTML.
 */
export const parseInlineMarkdown = (raw: string): InlineMarkdownToken[] => {
  const withoutLinks = raw.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  const tokens: InlineMarkdownToken[] = [];
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`)/g;

  let lastIndex = 0;
  let match = pattern.exec(withoutLinks);

  while (match !== null) {
    if (match.index > lastIndex) {
      tokens.push({
        type: "text",
        value: withoutLinks.slice(lastIndex, match.index),
      });
    }

    if (match[2] !== undefined) {
      const cleanedBold = match[2].replace(STRIP_LEADING_EMOJI_PATTERN, "");
      tokens.push({ type: "bold", value: cleanedBold });
    } else if (match[3] !== undefined) {
      tokens.push({ type: "code", value: match[3] });
    }

    lastIndex = match.index + match[0].length;
    match = pattern.exec(withoutLinks);
  }

  if (lastIndex < withoutLinks.length) {
    tokens.push({
      type: "text",
      value: withoutLinks.slice(lastIndex),
    });
  }

  return tokens;
};
