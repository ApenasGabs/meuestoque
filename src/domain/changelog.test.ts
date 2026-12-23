import { describe, expect, it } from "vitest";
import { parseChangelogMarkdown } from "./changelog";

describe("parseChangelogMarkdown", () => {
  it("extracts version, date, features and fixes while stripping emoji prefixes and commit links", () => {
    const sample = `# Changelog

## [1.43.1](https://github.com/ApenasGabs/meuestoque/compare/v1.43.0...v1.43.1) (2026-12-22)

### 🐛 Bug Fixes

* **mcp:** tratar PGRST205 nas tools da Adega (Closes [#128](https://github.com/ApenasGabs/meuestoque/issues/128)) ([417839c](https://github.com/ApenasGabs/meuestoque/commit/417839cc))

## [1.43.0](https://github.com/ApenasGabs/meuestoque/compare/v1.42.0...v1.43.0) (2026-12-22)

### ✨ Features

* :sparkles: aba Perdas e Incidentes na HistoryPage ([f54f65e](https://github.com/ApenasGabs/meuestoque/commit/f54f65e2))

### 📚 Documentation

* docs ignored in features/fixes list ([2b45050](https://github.com/ApenasGabs/meuestoque/commit/2b45050b))
`;

    const entries = parseChangelogMarkdown(sample, 5);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      version: "1.43.1",
      date: "2026-12-22",
      features: [],
      fixes: [
        "**mcp:** tratar PGRST205 nas tools da Adega (Closes [#128](https://github.com/ApenasGabs/meuestoque/issues/128))",
      ],
    });
    expect(entries[1]).toEqual({
      version: "1.43.0",
      date: "2026-12-22",
      features: ["aba Perdas e Incidentes na HistoryPage"],
      fixes: [],
    });
  });

  it("supports Portuguese section headings and CRLF line endings with limit", () => {
    const sample =
      "## [2.0.0] (2026-12-25)\r\n\r\n### Novidades\r\n\r\n* Flag urgente\r\n\r\n### Correções\r\n\r\n* Ajuste mobile\r\n\r\n## [1.0.0] (2026-01-01)\r\n\r\n### Features\r\n\r\n* Inicial\r\n";

    const entries = parseChangelogMarkdown(sample, 1);
    expect(entries).toEqual([
      {
        version: "2.0.0",
        date: "2026-12-25",
        features: ["Flag urgente"],
        fixes: ["Ajuste mobile"],
      },
    ]);
  });

  it("returns empty array for empty markdown or non-positive limit", () => {
    expect(parseChangelogMarkdown("", 5)).toEqual([]);
    expect(parseChangelogMarkdown("## [1.0.0] (2026-01-01)", 0)).toEqual([]);
  });
});
