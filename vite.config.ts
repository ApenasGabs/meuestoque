import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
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

  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifestFilename: "manifest.webmanifest",
      manifest: {
        name: "Meu Estoque",
        short_name: "Meu Estoque",
        description:
          "Lista de Compras, Controle de Estoque, Congelados, Adega e Histórico Financeiro para consumo doméstico.",
        lang: "pt-BR",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait-primary",
        theme_color: "#7C9E87",
        background_color: "#f2f2f2",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "/pwa-icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,webmanifest,woff,woff2}"],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/api/") || url.pathname.startsWith("/.well-known/"),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/api/") || url.pathname.startsWith("/.well-known/"),
            method: "POST",
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/auth/v1/"),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/auth/v1/"),
            method: "POST",
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.includes("/rest/v1/") || url.pathname.includes("/realtime/"),
            handler: "NetworkOnly",
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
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
      "/api/supercook": {
        target: "https://d1.supercook.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/supercook/, ""),
        headers: {
          Origin: "https://www.supercook.com",
          Referer: "https://www.supercook.com/",
        },
      },
    },
    hmr: {
      host: "192.168.31.2",
      port: 5174,
    },
  },
});
