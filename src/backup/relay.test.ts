import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtIn } from '../config';
import { BackupFailure, requestToken, usesAppClient } from './google';

const APP_CLIENT = 'app.apps.googleusercontent.com';

describe('jetons Google et relais (lot 18)', () => {
  let fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ access_token: 'a', expires_in: 3600 })));
    vi.stubGlobal('fetch', fetchImpl);
    builtIn.googleClientId = APP_CLIENT;
    builtIn.googleRelayUrl = 'https://relais.example';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    builtIn.googleClientId = '';
    builtIn.googleRelayUrl = '';
  });

  it('passe par le relais, sans code secret, pour le client de l’application', async () => {
    await requestToken({ grant_type: 'refresh_token', refresh_token: 'r' }, { clientId: APP_CLIENT, clientSecret: '' });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://relais.example/token');
    expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({ grant_type: 'refresh_token', refresh_token: 'r', client_id: APP_CLIENT });
  });

  it('s’adresse directement à Google pour un client créé par l’utilisateur', async () => {
    await requestToken({ grant_type: 'refresh_token', refresh_token: 'r' }, { clientId: 'perso', clientSecret: 'GOCSPX-perso' });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(Object.fromEntries(init?.body as URLSearchParams)).toMatchObject({ client_id: 'perso', client_secret: 'GOCSPX-perso' });
  });

  it('refuse sans relais configuré, et traduit les refus du relais', async () => {
    builtIn.googleRelayUrl = '';
    await expect(requestToken({ grant_type: 'refresh_token', refresh_token: 'r' }, { clientId: APP_CLIENT, clientSecret: '' })).rejects.toEqual(
      new BackupFailure('refused'),
    );
    builtIn.googleRelayUrl = 'https://relais.example';
    fetchImpl.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expect(requestToken({ grant_type: 'refresh_token', refresh_token: 'r' }, { clientId: APP_CLIENT, clientSecret: '' })).rejects.toEqual(
      new BackupFailure('refused'),
    );
    fetchImpl.mockRejectedValueOnce(new TypeError('network'));
    await expect(requestToken({ grant_type: 'refresh_token', refresh_token: 'r' }, { clientId: APP_CLIENT, clientSecret: '' })).rejects.toEqual(
      new BackupFailure('offline'),
    );
  });

  it('reconnaît une connexion faite avec le client de l’application', () => {
    expect(usesAppClient({ clientSecret: '' })).toBe(true);
    expect(usesAppClient({ clientSecret: 'GOCSPX-perso' })).toBe(false);
    expect(usesAppClient(undefined)).toBe(false);
  });
});
