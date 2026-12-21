import { base64, COVER_PROMPT, parseCoverText, type KeyCheck, type ReadCover, type ReadOutcome } from './openRouter';

// Reading of a cover photograph by Gemini Flash-Lite with the user's own key of Google AI Studio (lot 6,
// 21 December 2026): since 20 December the free models of OpenRouter answered 429 and 503 all day long,
// Google's Gemma 4 included when reached with the user's own key. The free tier of the Gemini API gives
// each Google project a quota of its own. The key is the user's only, never one of the application: the
// terms of the Gemini API allow only paid services to an application offered to users in the European
// Economic Area. For those users, Google applies its paid-service terms to the free tier too: the
// photographs are not used to improve its products. When entered, the key is preferred to OpenRouter's.

const API = 'https://generativelanguage.googleapis.com/v1beta';
const TIMEOUT_MS = 45_000;

/** Stable models of the free tier reading images (21 December 2026), the most recent first. */
export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export function geminiRequest(jpegBase64: string): unknown {
  return {
    contents: [
      {
        role: 'user',
        parts: [{ text: COVER_PROMPT }, { inlineData: { mimeType: 'image/jpeg', data: jpegBase64 } }],
      },
    ],
    generationConfig: { responseMimeType: 'application/json' },
  };
}

/** The answer of generateContent: the text of the first candidate, its thoughts left out. */
export function parseGeminiAnswer(json: unknown): ReadCover | undefined {
  if (!isObject(json) || !Array.isArray(json.candidates)) return undefined;
  const candidate: unknown = json.candidates[0];
  const parts = isObject(candidate) && isObject(candidate.content) && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
  const written = parts
    .map((part: unknown) => (isObject(part) && part.thought !== true && typeof part.text === 'string' ? part.text : ''))
    .join('');
  return parseCoverText(written);
}

/** A refused key: unknown, revoked, or restricted to other APIs or sites. */
const refusesKey = (status: number, body: string) =>
  status === 401 || status === 403 || (status === 400 && /api[_ ]?key/i.test(body));

export async function readCoverWithGemini(photo: Blob, key: string, fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<ReadOutcome> {
  const body = JSON.stringify(geminiRequest(await base64(photo)));
  let busy = false;
  for (const model of GEMINI_MODELS) {
    let response: Response;
    try {
      response = await fetchImpl(`${API}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return { status: 'busy' };
    }
    if (response.ok) {
      const cover = parseGeminiAnswer(await response.json().catch(() => undefined));
      if (cover) return { status: 'read', cover };
      // No candidate, or not the JSON asked for: the other model may do better.
      continue;
    }
    const text = await response.text().catch(() => '');
    if (refusesKey(response.status, text)) return { status: 'refused' };
    // Over its quota, overloaded, or withdrawn: the other model, which has a quota of its own, is tried.
    busy ||= response.status === 429 || response.status >= 500;
  }
  return busy ? { status: 'busy' } : { status: 'failed' };
}

/** Lists the models with the key: free, and enough to tell a refused key. */
export async function checkGeminiKey(key: string, fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<KeyCheck> {
  try {
    const response = await fetchImpl(`${API}/models?pageSize=1`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(8000) });
    if (response.ok) return 'valid';
    return refusesKey(response.status, await response.text().catch(() => '')) ? 'refused' : 'unverified';
  } catch {
    return 'unverified';
  }
}
