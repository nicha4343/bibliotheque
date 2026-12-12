import { describe, expect, it, vi } from 'vitest';
import { handle, type Env } from './worker';

const env: Env = {
  GOOGLE_CLIENT_ID: 'app.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'GOCSPX-secret',
  ALLOWED_ORIGINS: 'https://nicha4343.github.io, http://localhost:5173',
};
const APP = 'https://nicha4343.github.io';

function post(body: Record<string, string>, origin = APP, path = '/token'): Request {
  return new Request(`https://relais.example${path}`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
}

function google(status = 200, body: object = { access_token: 'a', expires_in: 3600 }) {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
}

describe('relais de connexion Google', () => {
  it('ajoute le code secret à un échange de code et rend la réponse de Google', async () => {
    const fetchImpl = google(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 });
    const response = await handle(
      post({
        grant_type: 'authorization_code',
        client_id: env.GOOGLE_CLIENT_ID,
        code: 'c',
        code_verifier: 'v',
        redirect_uri: 'https://nicha4343.github.io/bibliotheque/',
        client_secret: 'imposé par la page',
      }),
      env,
      fetchImpl,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(APP);
    expect(await response.json()).toEqual({ access_token: 'a', refresh_token: 'r', expires_in: 3600 });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    const sent = Object.fromEntries(init?.body as URLSearchParams);
    expect(sent).toEqual({
      grant_type: 'authorization_code',
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: 'GOCSPX-secret',
      code: 'c',
      code_verifier: 'v',
      redirect_uri: 'https://nicha4343.github.io/bibliotheque/',
    });
  });

  it('renouvelle un jeton et transmet un refus de Google tel quel', async () => {
    const fetchImpl = google(400, { error: 'invalid_grant' });
    const response = await handle(post({ grant_type: 'refresh_token', client_id: env.GOOGLE_CLIENT_ID, refresh_token: 'r' }), env, fetchImpl);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_grant' });
    expect(Object.fromEntries(fetchImpl.mock.calls[0]?.[1]?.body as URLSearchParams)).toEqual({
      grant_type: 'refresh_token',
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: 'GOCSPX-secret',
      refresh_token: 'r',
    });
  });

  it('refuse une page étrangère, un autre client, une autre demande', async () => {
    const fetchImpl = google();
    const refresh = { grant_type: 'refresh_token', client_id: env.GOOGLE_CLIENT_ID, refresh_token: 'r' };
    expect((await handle(post(refresh, 'https://ailleurs.example'), env, fetchImpl)).status).toBe(403);
    expect((await handle(post({ ...refresh, client_id: 'autre.apps.googleusercontent.com' }), env, fetchImpl)).status).toBe(400);
    expect((await handle(post({ ...refresh, grant_type: 'client_credentials' }), env, fetchImpl)).status).toBe(400);
    expect((await handle(post(refresh, APP, '/autre'), env, fetchImpl)).status).toBe(404);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('répond à la question préalable du navigateur', async () => {
    const response = await handle(
      new Request('https://relais.example/token', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } }),
      env,
      google(),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
  });

  it('signale Google injoignable', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('network')));
    const response = await handle(post({ grant_type: 'refresh_token', client_id: env.GOOGLE_CLIENT_ID, refresh_token: 'r' }), env, fetchImpl);
    expect(response.status).toBe(502);
  });
});
