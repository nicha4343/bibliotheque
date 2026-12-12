// Relay of the Google sign-in (lot 18), a Cloudflare Worker. Google gives the tokens of a « Web
// application » client only against its secret, which a static app cannot hide: the app sends the
// code or the refresh token here, the relay adds the secret and asks Google, then hands back Google's
// answer untouched. It stores nothing and sees no book: only the sign-ins and their renewals.
//
// Deployment and secrets: docs/RELAIS.md.

export interface Env {
  /** The app's Google client (public). */
  GOOGLE_CLIENT_ID: string;
  /** Its secret, set with « wrangler secret put »: never in the repository. */
  GOOGLE_CLIENT_SECRET: string;
  /** Pages allowed to call the relay, separated by commas: the app and its local copies. */
  ALLOWED_ORIGINS: string;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** The fields of each kind of request passed on to Google; anything else is dropped. */
const FIELDS: Record<string, readonly string[]> = {
  authorization_code: ['code', 'code_verifier', 'redirect_uri'],
  refresh_token: ['refresh_token'],
};

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: object, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

export async function handle(request: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((value) => value.trim());
  if (!allowed.includes(origin)) return json({ error: 'origin_not_allowed' }, 403, {});
  const cors = corsHeaders(origin);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/token') return json({ error: 'not_found' }, 404, cors);

  let received: URLSearchParams;
  try {
    received = new URLSearchParams(await request.text());
  } catch {
    return json({ error: 'invalid_request' }, 400, cors);
  }
  const grant = received.get('grant_type') ?? '';
  const fields = FIELDS[grant];
  // Only the app's client: the relay never lends its secret to another one.
  if (!fields || received.get('client_id') !== env.GOOGLE_CLIENT_ID) return json({ error: 'invalid_client' }, 400, cors);

  const sent = new URLSearchParams({ grant_type: grant, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET });
  for (const field of fields) {
    const value = received.get(field);
    if (value) sent.set(field, value);
  }
  let answer: Response;
  try {
    answer = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: sent,
    });
  } catch {
    return json({ error: 'google_unreachable' }, 502, cors);
  }
  return new Response(await answer.text(), {
    status: answer.status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export default { fetch: (request: Request, env: Env) => handle(request, env) };
