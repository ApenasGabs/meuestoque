/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;

declare interface AppChangelogEntry {
  version: string;
  date: string;
  features: string[];
  fixes: string[];
}

declare const __APP_CHANGELOG__: AppChangelogEntry[];
