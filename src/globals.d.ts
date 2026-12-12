// Injected at build time by vite.config.ts.
declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;

// Lot 18: what the owner of the app set up once for everyone (src/config.ts, docs/RELAIS.md).
interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_GOOGLE_RELAY_URL?: string;
  readonly VITE_GOOGLE_BOOKS_KEY?: string;
}
