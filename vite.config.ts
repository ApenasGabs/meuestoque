import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import { defineConfig } from "vite";
import {
  DEFAULT_CHANGELOG_LIMIT,
  parseChangelogMarkdown,
  type ChangelogEntry,
} from "./src/domain/changelog";

const packageJson = JSON.parse(fs.readFileSync("./package.json", "utf-8"));

let parsedChangelog: ChangelogEntry[] = [];
try {
  const changelogMarkdown = fs.readFileSync("./CHANGELOG.md", "utf-8");
  parsedChangelog = parseChangelogMarkdown(changelogMarkdown, DEFAULT_CHANGELOG_LIMIT);
} catch (err) {
  console.warn("Failed to parse CHANGELOG.md", err);
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __APP_CHANGELOG__: JSON.stringify(parsedChangelog),
  },

  plugins: [react(), tailwindcss()],
  server: {
    open: true,
    host: "0.0.0.0",
    port: 5174,
    proxy: {
      "/api/tenda": {
        target: "https://api.tendaatacado.com.br",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/tenda/, "/api"),
        headers: {
          Origin: "https://www.tendaatacado.com.br",
          Referer: "https://www.tendaatacado.com.br/",
        },
      },
    },
    hmr: {
      host: "192.168.31.2",
      port: 5174,
    },
  },
});
