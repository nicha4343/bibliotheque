import type { Book } from '../db/schema';
import { GENRE_HINTS, GENRES, isGenre, type Genre } from '../genres/genres';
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

const requestOf = (parts: unknown[]): unknown => ({
  contents: [{ role: 'user', parts }],
  generationConfig: { responseMimeType: 'application/json' },
});

export const geminiRequest = (jpegBase64: string): unknown =>
  requestOf([{ text: COVER_PROMPT }, { inlineData: { mimeType: 'image/jpeg', data: jpegBase64 } }]);

/** The answer of generateContent: the text of the first candidate, its thoughts left out. */
function writtenBy(json: unknown): string {
  if (!isObject(json) || !Array.isArray(json.candidates)) return '';
  const candidate: unknown = json.candidates[0];
  const parts = isObject(candidate) && isObject(candidate.content) && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
  return parts
    .map((part: unknown) => (isObject(part) && part.thought !== true && typeof part.text === 'string' ? part.text : ''))
    .join('');
}

export const parseGeminiAnswer = (json: unknown): ReadCover | undefined => parseCoverText(writtenBy(json));

/** A refused key: unknown, revoked, or restricted to other APIs or sites. */
const refusesKey = (status: number, body: string) =>
  status === 401 || status === 403 || (status === 400 && /api[_ ]?key/i.test(body));

type Answer<T> = { status: 'answered'; value: T } | { status: 'refused' | 'busy' | 'failed' };

/** Asks the models one after the other, until one gives an answer that can be read. */
async function ask<T>(request: unknown, key: string, parse: (json: unknown) => T | undefined, fetchImpl: typeof fetch): Promise<Answer<T>> {
  const body = JSON.stringify(request);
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
      const value = parse(await response.json().catch(() => undefined));
      if (value !== undefined) return { status: 'answered', value };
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

export async function readCoverWithGemini(photo: Blob, key: string, fetchImpl: typeof fetch = fetch.bind(globalThis)): Promise<ReadOutcome> {
  const answer = await ask(geminiRequest(await base64(photo)), key, parseGeminiAnswer, fetchImpl);
  return answer.status === 'answered' ? { status: 'read', cover: answer.value } : { status: answer.status };
}

type NamedBook = Pick<Book, 'title' | 'authors'>;

/** The books are numbered: titles are too easily written back otherwise than they were given. */
export const genresPrompt = (books: readonly NamedBook[]): string =>
  [
    'Here are books of a personal library, mostly French editions, one a line: number, title, authors.',
    'Give the genre of each, among these words only:',
    ...GENRES.map((genre) => `- ${genre}: ${GENRE_HINTS[genre]};`),
    'Write an empty string when you do not know the book or are not sure: never guess from the title alone.',
    'Answer with JSON only, one genre for each number: {"1": "", "2": ""}',
    '',
    ...books.map((book, index) => `${index + 1}. ${JSON.stringify(book.title)}, ${JSON.stringify(book.authors.join(', '))}`),
  ].join('\n');

/** The genre of each book, in their order; undefined when the model is not sure, or answers out of the list. */
export function parseGenres(json: unknown, count: number): (Genre | undefined)[] | undefined {
  let answer: unknown;
  try {
    answer = JSON.parse(writtenBy(json).replace(/^\s*```(?:json)?|```\s*$/g, ''));
  } catch {
    return undefined;
  }
  if (!isObject(answer) || Array.isArray(answer)) return undefined;
  const genres = answer;
  return Array.from({ length: count }, (_, index) => {
    const genre = genres[String(index + 1)];
    return isGenre(genre) ? genre : undefined;
  });
}

/** Lot 19: only the titles and the authors are sent. */
export const genresWithGemini = (
  books: readonly NamedBook[],
  key: string,
  fetchImpl: typeof fetch = fetch.bind(globalThis),
): Promise<Answer<(Genre | undefined)[]>> =>
  ask(requestOf([{ text: genresPrompt(books) }]), key, (json) => parseGenres(json, books.length), fetchImpl);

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
