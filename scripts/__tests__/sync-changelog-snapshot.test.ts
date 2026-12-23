import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { syncChangelogSnapshot } from "../sync-changelog-snapshot.mjs";

const tempDirs: string[] = [];

const makeTempDir = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "changelog-sync-"));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("sync-changelog-snapshot", () => {
  it("writes changelogSnapshot.json from CHANGELOG.md and reports idempotency on second run", () => {
    const dir = makeTempDir();
    const changelogPath = path.join(dir, "CHANGELOG.md");
    const snapshotPath = path.join(dir, "changelogSnapshot.json");

    fs.writeFileSync(
      changelogPath,
      `# Changelog

## [1.46.4](https://example.com) (2026-12-23)

### 🐛 Bug Fixes

* **list:** fallback resiliente ([4afbe8f](https://example.com/commit))

## [1.46.0](https://example.com) (2026-12-23)

### ✨ Features

* ✨ flag urgente na lista ([32459e7](https://example.com/commit))
`,
      "utf8",
    );

    const first = syncChangelogSnapshot({ changelogPath, snapshotPath });
    expect(first.changed).toBe(true);
    expect(first.latestVersion).toBe("1.46.4");
    expect(first.count).toBe(2);

    const written = JSON.parse(fs.readFileSync(snapshotPath, "utf8")) as Array<{
      version: string;
      features: string[];
      fixes: string[];
    }>;
    expect(written[0].version).toBe("1.46.4");
    expect(written[0].fixes).toEqual(["**list:** fallback resiliente"]);
    expect(written[1].features).toEqual(["✨ flag urgente na lista"]);

    const checkClean = syncChangelogSnapshot({
      changelogPath,
      snapshotPath,
      checkOnly: true,
    });
    expect(checkClean.changed).toBe(false);
  });

  it("detects drift in checkOnly mode without modifying snapshot file", () => {
    const dir = makeTempDir();
    const changelogPath = path.join(dir, "CHANGELOG.md");
    const snapshotPath = path.join(dir, "changelogSnapshot.json");

    fs.writeFileSync(
      changelogPath,
      "## [1.50.0] (2026-12-24)\n\n### Features\n\n* Nova feature\n",
      "utf8",
    );
    fs.writeFileSync(snapshotPath, "[]\n", "utf8");

    const drift = syncChangelogSnapshot({
      changelogPath,
      snapshotPath,
      checkOnly: true,
    });

    expect(drift.changed).toBe(true);
    expect(drift.latestVersion).toBe("1.50.0");
    expect(fs.readFileSync(snapshotPath, "utf8")).toBe("[]\n");
  });
});
