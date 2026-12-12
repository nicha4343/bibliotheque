import { challengeOf, newPendingSignIn, redirectUri } from '../backup/google';
import { updateSettings } from '../db/settings';
import { routeHref } from '../router';

// Lot 18: « Connecter OpenRouter ». OpenRouter's own sign-in (OAuth with PKCE) hands the app a key of the
// user's account: nothing to create on its site, nothing to copy. The exchange is made from the page
// itself (OpenRouter allows any origin, checked on 12 December 2026). The verifier waits in localStorage,
// shared by the installed app and the browser tab OpenRouter's page may open in.

const AUTH_URL = 'https://openrouter.ai/auth';
const KEYS_URL = 'https://openrouter.ai/api/v1/auth/keys';
const PENDING_KEY = 'bibliotheque.connexionOpenRouter';

/** OpenRouter's page: sign-in or new account, then consent; it comes back with ?code=… only. */
export async function openRouterAuthUrl(verifier: string, callbackUrl: string): Promise<string> {
  const params = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: await challengeOf(verifier),
    code_challenge_method: 'S256',
  });
  return `${AUTH_URL}?${params.toString()}`;
}

/** Leaves the app for OpenRouter's page; takeOpenRouterReturn takes over on return. */
export async function startOpenRouterConnection(): Promise<void> {
  const { verifier } = newPendingSignIn();
  try {
    localStorage.setItem(PENDING_KEY, verifier);
  } catch {
    return;
  }
  window.location.assign(await openRouterAuthUrl(verifier, redirectUri()));
}

export type OpenRouterConnection = 'connected' | 'offline' | 'failed';

/** Exchanges the code for the key of the user's account. */
export async function exchangeOpenRouterCode(
  code: string,
  verifier: string,
  fetchImpl: typeof fetch = fetch.bind(globalThis),
): Promise<{ key: string } | { error: Exclude<OpenRouterConnection, 'connected'> }> {
  let response: Response;
  try {
    response = await fetchImpl(KEYS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { error: 'offline' };
  }
  if (!response.ok) return { error: 'failed' };
  const { key } = (await response.json().catch(() => ({}))) as { key?: unknown };
  return typeof key === 'string' && key.trim() ? { key: key.trim() } : { error: 'failed' };
}

let connection: Promise<OpenRouterConnection> | undefined;

/**
 * Before the first rendering: a return from OpenRouter's page (?code=… without Google's « state »,
 * a verifier waiting) is removed from the address, the Paramètres shown, and the key fetched.
 */
export function takeOpenRouterReturn(): void {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  if (!code || params.has('state')) return;
  let verifier: string | null = null;
  try {
    verifier = localStorage.getItem(PENDING_KEY);
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage refused: nothing to exchange the code with.
  }
  if (!verifier) return;
  window.history.replaceState(null, '', `${redirectUri()}${routeHref('settings')}`);
  connection = exchangeOpenRouterCode(code, verifier).then(async (result) => {
    if ('error' in result) return result.error;
    await updateSettings({ openRouterKey: result.key });
    return 'connected';
  });
}

/** Outcome of the return from OpenRouter's page, given once to the Paramètres. */
export function takeOpenRouterConnection(): Promise<OpenRouterConnection> | undefined {
  const result = connection;
  connection = undefined;
  return result;
}
