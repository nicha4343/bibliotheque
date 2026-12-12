// Lot 18: what the owner of the app set up once for everyone, so that nobody else creates a key or a
// Google client: given at build time (repository variables of GitHub for the published app, .env.local
// on the computer; docs/RELAIS.md). Empty in a build without them: each user then types their own keys,
// as before. None is a secret: the client's secret stays in the relay.

export const builtIn = {
  /** The app's Google client, whose secret only the relay knows. */
  googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim(),
  /** Address of the relay of the Google sign-in (relay/worker.ts), without the final slash. */
  googleRelayUrl: (import.meta.env.VITE_GOOGLE_RELAY_URL ?? '').trim().replace(/\/+$/, ''),
  /** Google Books key of the app, restricted to its address: its daily quota is shared by all. */
  googleBooksKey: (import.meta.env.VITE_GOOGLE_BOOKS_KEY ?? '').trim(),
};

/** The app's Google client can be used: the sign-in asks nothing but the Google account. */
export const hasAppGoogleClient = (): boolean => builtIn.googleClientId !== '' && builtIn.googleRelayUrl !== '';

/** The key Google Books is asked with: the user's own, otherwise the app's. */
export const googleBooksKeyOf = (settings: { googleBooksKey: string }): string =>
  settings.googleBooksKey.trim() || builtIn.googleBooksKey;
