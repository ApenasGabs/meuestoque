import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  DEFAULT_SNAPSHOT_LIMIT,
  parseChangelogMarkdown,
} from "../src/domain/changelogParser.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

/**
 * Synchronizes `src/domain/changelogSnapshot.json` from `CHANGELOG.md`.
 *
 * @param {{ changelogPath?: string, snapshotPath?: string, maxEntries?: number, checkOnly?: boolean }} [options]
 * @returns {{ changed: boolean, latestVersion: string | null, count: number }}
 */
export const syncChangelogSnapshot = (options = {}) => {
  const changelogPath =
    options.changelogPath ?? path.join(ROOT_DIR, "CHANGELOG.md");
  const snapshotPath =
    options.snapshotPath ??
    path.join(ROOT_DIR, "src", "domain", "changelogSnapshot.json");
  const maxEntries = options.maxEntries ?? DEFAULT_SNAPSHOT_LIMIT;
  const checkOnly = options.checkOnly ?? false;

  const markdown = fs.readFileSync(changelogPath, "utf8");
  const entries = parseChangelogMarkdown(markdown, maxEntries);
  const serialized = `${JSON.stringify(entries, null, 2)}\n`;

  const current = fs.existsSync(snapshotPath)
    ? fs.readFileSync(snapshotPath, "utf8")
    : "";
  const changed = current !== serialized;

  if (changed && !checkOnly) {
    fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
    fs.writeFileSync(snapshotPath, serialized, "utf8");
  }

  return {
    changed,
    latestVersion: entries[0]?.version ?? null,
    count: entries.length,
  };
};

/**
 * CLI entrypoint for synchronizing or checking `changelogSnapshot.json`.
 *
 * @param {string[]} [argv=process.argv.slice(2)] - CLI arguments.
 * @returns {number} Exit code (`0` when synced/up-to-date, `1` when `--check` detects drift).
 */
export const main = (argv = process.argv.slice(2)) => {
  const checkOnly = argv.includes("--check");
  const result = syncChangelogSnapshot({ checkOnly });

  if (checkOnly && result.changed) {
    console.error(
      `changelogSnapshot.json is out of sync with CHANGELOG.md (latest: ${result.latestVersion ?? "none"}). Run: npm run sync:changelog`,
    );
    return 1;
  }

  process.stdout.write(
    `${
      result.changed
        ? `Synced changelogSnapshot.json (${result.count} releases, latest v${result.latestVersion ?? "unknown"}).`
        : `changelogSnapshot.json already up to date (v${result.latestVersion ?? "unknown"}).`
    }\n`,
  );
  return 0;
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  process.exitCode = main();
}
