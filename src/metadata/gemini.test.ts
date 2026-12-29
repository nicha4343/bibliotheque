import { describe, expect, it } from 'vitest';
import { checkGeminiKey, GEMINI_MODELS, geminiRequest, genresPrompt, genresWithGemini, parseGeminiAnswer, readCoverWithGemini } from './gemini';

const urlOf = (input: RequestInfo | URL) => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);

/** An answer of generateContent whose first candidate wrote this text. */
const answer = (written: string) => Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: written }] } }] });
const error = (status: number, message = '') => Response.json({ error: { code: status, message } }, { status });

const LOTUS = '{"isBook": true, "title": "Le Lotus bleu", "authors": ["Hergé"], "publisher": "Casterman", "series": "Tintin", "volume": 5}';

const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' });

/** Gemini answering each request with the next answer; the models asked and the keys sent, in order. */
function gemini(...answers: (() => Response)[]): { fetchImpl: typeof fetch; asked: string[]; keys: string[] } {
  const asked: string[] = [];
  const keys: string[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    asked.push(/models\/([^:]+):generateContent/.exec(urlOf(input))?.[1] ?? '');
    keys.push(new Headers(init?.headers).get('x-goog-api-key') ?? '');
    return Promise.resolve((answers[asked.length - 1] ?? answers.at(-1) ?? (() => error(500)))());
  };
  return { fetchImpl, asked, keys };
}

describe('lecture des couvertures par Gemini', () => {
  it('envoie la photographie et demande une réponse JSON', () => {
    const request = geminiRequest('AAAA') as {
      contents: { parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] }[];
      generationConfig: { responseMimeType: string };
    };
    expect(request.contents[0]?.parts[1]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } });
    expect(request.generationConfig.responseMimeType).toBe('application/json');
  });

  it('lit la réponse du premier candidat, sans ses pensées', () => {
    expect(
      parseGeminiAnswer({ candidates: [{ content: { parts: [{ text: 'Je regarde la couverture.', thought: true }, { text: LOTUS }] } }] }),
    ).toEqual({ title: 'Le Lotus bleu', authors: ['Hergé'], publisher: 'Casterman', seriesName: 'Tintin', seriesIndex: 5 });
    expect(parseGeminiAnswer({ promptFeedback: { blockReason: 'OTHER' } })).toBeUndefined();
  });

  it('lit la couverture avec le premier modèle et la clé de l’utilisateur', async () => {
    const { fetchImpl, asked, keys } = gemini(() => answer(LOTUS));
    const outcome = await readCoverWithGemini(photo, 'clé', fetchImpl);
    expect(outcome).toEqual({ status: 'read', cover: expect.objectContaining({ title: 'Le Lotus bleu' }) as unknown });
    expect(asked).toEqual([GEMINI_MODELS[0]]);
    expect(keys).toEqual(['clé']);
  });

  it('essaie l’autre modèle quand le premier est saturé ou retiré', async () => {
    const { fetchImpl, asked } = gemini(
      () => error(503),
      () => answer(LOTUS),
    );
    expect((await readCoverWithGemini(photo, 'clé', fetchImpl)).status).toBe('read');
    expect(asked).toEqual(GEMINI_MODELS);
    expect((await readCoverWithGemini(photo, 'clé', gemini(() => error(404), () => answer(LOTUS)).fetchImpl)).status).toBe('read');
  });

  it('attend quand Google est saturé ou injoignable', async () => {
    expect(await readCoverWithGemini(photo, 'clé', gemini(() => error(429, 'Resource has been exhausted')).fetchImpl)).toEqual({ status: 'busy' });
    expect(await readCoverWithGemini(photo, 'clé', () => Promise.reject(new TypeError('Failed to fetch')))).toEqual({ status: 'busy' });
  });

  it('signale une clé refusée', async () => {
    expect((await readCoverWithGemini(photo, 'clé', gemini(() => error(400, 'API key not valid. Please pass a valid API key.')).fetchImpl)).status).toBe('refused');
    expect((await readCoverWithGemini(photo, 'clé', gemini(() => error(401)).fetchImpl)).status).toBe('refused');
    expect((await readCoverWithGemini(photo, 'clé', gemini(() => error(403)).fetchImpl)).status).toBe('refused');
  });

  it('échoue quand aucun modèle ne lit la photographie', async () => {
    expect(await readCoverWithGemini(photo, 'clé', gemini(() => answer('Je ne vois pas de livre.')).fetchImpl)).toEqual({ status: 'failed' });
    expect(await readCoverWithGemini(photo, 'clé', gemini(() => error(400, 'Request contains an invalid argument.')).fetchImpl)).toEqual({ status: 'failed' });
  });

  it('vérifie la clé en demandant la liste des modèles', async () => {
    expect(await checkGeminiKey('clé', () => Promise.resolve(Response.json({ models: [] })))).toBe('valid');
    expect(await checkGeminiKey('clé', () => Promise.resolve(error(400, 'API key not valid.')))).toBe('refused');
    expect(await checkGeminiKey('clé', () => Promise.resolve(error(500)))).toBe('unverified');
    expect(await checkGeminiKey('clé', () => Promise.reject(new TypeError('Failed to fetch')))).toBe('unverified');
  });
});

describe('genres demandés à Gemini', () => {
  const books = [
    { title: 'Pars vite et reviens tard', authors: ['Fred Vargas'] },
    { title: 'Carnet', authors: [] },
  ];

  it('n’envoie que les titres et les auteurs, numérotés', () => {
    expect(genresPrompt(books)).toContain('1. "Pars vite et reviens tard", "Fred Vargas"\n2. "Carnet", ""');
  });

  it('ne retient que les genres de la liste', async () => {
    const { fetchImpl } = gemini(() => answer('```json\n{"1": "crime", "2": "western"}\n```'));
    expect(await genresWithGemini(books, 'clé', fetchImpl)).toEqual({ status: 'answered', value: ['crime', undefined] });
  });

  it('essaie l’autre modèle quand la réponse est illisible', async () => {
    const { fetchImpl, asked } = gemini(
      () => answer('Je ne sais pas.'),
      () => answer('{"1": "crime", "2": ""}'),
    );
    expect((await genresWithGemini(books, 'clé', fetchImpl)).status).toBe('answered');
    expect(asked).toEqual(GEMINI_MODELS);
  });
});
