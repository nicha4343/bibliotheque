import { describe, expect, it, vi } from 'vitest';
import { challengeOf } from '../backup/google';
import { exchangeOpenRouterCode, openRouterAuthUrl } from './openRouterConnect';

describe('connexion à OpenRouter', () => {
  it('mène à la page d’OpenRouter avec le défi du vérificateur', async () => {
    const url = new URL(await openRouterAuthUrl('verificateur', 'https://nicha4343.github.io/bibliotheque/'));
    expect(url.origin + url.pathname).toBe('https://openrouter.ai/auth');
    expect(url.searchParams.get('callback_url')).toBe('https://nicha4343.github.io/bibliotheque/');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe(await challengeOf('verificateur'));
  });

  it('échange le code contre la clé du compte', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ key: 'sk-or-v1-abc' })));
    expect(await exchangeOpenRouterCode('code', 'verificateur', fetchImpl)).toEqual({ key: 'sk-or-v1-abc' });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://openrouter.ai/api/v1/auth/keys');
    expect(JSON.parse(init?.body as string)).toEqual({ code: 'code', code_verifier: 'verificateur', code_challenge_method: 'S256' });
  });

  it('distingue un code refusé d’un réseau absent', async () => {
    const refused = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ error: { message: 'Invalid code' } }, { status: 400 })));
    expect(await exchangeOpenRouterCode('code', 'v', refused)).toEqual({ error: 'failed' });
    const offline = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('network')));
    expect(await exchangeOpenRouterCode('code', 'v', offline)).toEqual({ error: 'offline' });
    const empty = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({})));
    expect(await exchangeOpenRouterCode('code', 'v', empty)).toEqual({ error: 'failed' });
  });
});
