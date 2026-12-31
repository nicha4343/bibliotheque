import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryDatabase } from '../db/db';
import { newId } from '../db/ids';
import type { Book } from '../db/schema';
import { updateSettings } from '../db/settings';
import { newBook } from '../scan/session';
import type { FoundEdition } from '../metadata/titleSearch';
import { askGenresToGemini, completeGenres, completeGenresByTitle, genreOfEditions } from './completion';
import type { Genre } from './genres';

let database: LibraryDatabase;

beforeEach(() => {
  vi.stubGlobal('window', { location: { hash: '#/bibliotheque' } });
  database = new LibraryDatabase(`test-${newId()}`);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await database.delete();
});

const TINTIN = '9782203001053';
const DUNE = '9782266320481';
const PESTE = '9782070360420';

const field = (tag: string, ...subfields: [string, string][]) =>
  `<mxc:datafield tag="${tag}" ind1=" " ind2=" ">${subfields.map(([code, value]) => `<mxc:subfield code="${code}">${value}</mxc:subfield>`).join('')}</mxc:datafield>`;
const record = (isbn: string, code: string) =>
  `<mxc:record format="unimarc">${field('010', ['a', isbn])}${field('200', ['a', 'Titre'])}${field('686', ['a', code], ['2', 'Cadre de classement de la Bibliographie nationale française'])}</mxc:record>`;

const urlOf = (input: RequestInfo | URL) => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);

function catalogues(bnf: string, openLibrary: unknown) {
  const urls: string[] = [];
  const fetchImpl: typeof fetch = (input) => {
    urls.push(urlOf(input));
    return Promise.resolve(urlOf(input).includes('bnf.fr') ? new Response(bnf) : Response.json(openLibrary));
  };
  return { fetchImpl, urls };
}

const add = async (...books: (Partial<Book> & { title: string })[]): Promise<Book[]> => {
  const added = books.map((book) => newBook({ authors: [], ...book }));
  await database.books.bulkAdd(added);
  return added;
};
const saved = async (book: Book | undefined) => database.books.get(book?.id ?? '');

describe('genres des ouvrages déjà catalogués', () => {
  it('sont demandés une fois à la BnF et à Open Library', async () => {
    const [tintin, dune, inconnu] = await add({ title: 'Tintin', isbn13: TINTIN }, { title: 'Dune', isbn13: DUNE }, { title: 'Inconnu', isbn13: PESTE });
    const { fetchImpl, urls } = catalogues(`${record(TINTIN, '805')}${record(DUNE, '803')}`, {
      [`ISBN:${DUNE}`]: { title: 'Dune', subjects: [{ name: 'Science fiction' }] },
    });
    expect(await completeGenres(database, fetchImpl, 0)).toBe(2);
    expect(urls).toHaveLength(2);
    expect((await saved(tintin))?.genre).toBe('comics');
    // The code of the BnF says « a novel », the subject of Open Library which one.
    expect((await saved(dune))?.genre).toBe('sciFi');
    expect((await saved(inconnu))?.genre).toBeUndefined();
    expect((await saved(inconnu))?.genreCheckedAt).toBeTypeOf('number');
    expect(await completeGenres(database, fetchImpl, 0)).toBe(0);
    expect(urls).toHaveLength(2);
  });

  it('respectent le choix de l’utilisateur, « Sans genre » compris', async () => {
    const [choisi, vide] = await add({ title: 'Choisi', isbn13: TINTIN, genre: 'arts', genreChosen: true }, { title: 'Vidé', isbn13: DUNE, genreChosen: true });
    const { fetchImpl, urls } = catalogues(`${record(TINTIN, '805')}${record(DUNE, '803')}`, {});
    expect(await completeGenres(database, fetchImpl, 0)).toBe(0);
    expect(urls).toHaveLength(0);
    expect((await saved(choisi))?.genre).toBe('arts');
    expect((await saved(vide))?.genre).toBeUndefined();
  });

  it('attendent le prochain démarrage quand une source ne répond pas', async () => {
    const [tintin] = await add({ title: 'Tintin', isbn13: TINTIN });
    expect(await completeGenres(database, () => Promise.resolve(new Response('', { status: 503 })), 0)).toBe(0);
    expect((await saved(tintin))?.genreCheckedAt).toBeUndefined();
  });
});

describe('genres des ouvrages sans code-barres', () => {
  const editions = (title: string, author: string, ...genres: (Genre | undefined)[]): FoundEdition[] =>
    genres.map((genre) => ({ provider: 'bnf', title, authors: [author], ...(genre ? { genre } : {}) }));

  it('sont ceux de la plupart des éditions du même titre et du même auteur', () => {
    const plaisir = { title: 'Au plaisir de Dieu', authors: ['Jean d’Ormesson'] };
    const found = [
      ...editions('Au plaisir de Dieu', 'Jean d’ Ormesson', 'literature', 'literature', undefined, 'essay'),
      ...editions('Au plaisir de Dieu', 'Paul Untel', 'religion', 'religion', 'religion', 'religion'),
      ...editions('Au plaisir de Dieu et des hommes', 'Jean d’Ormesson', 'essay', 'essay', 'essay'),
    ];
    expect(genreOfEditions(plaisir, found)).toBe('literature');
    expect(genreOfEditions(plaisir, [])).toBeUndefined();
    // Without a majority, no genre rather than a wrong one.
    expect(genreOfEditions(plaisir, editions(plaisir.title, 'Jean d’Ormesson', 'children', 'literature'))).toBeUndefined();
  });

  it('précisent un roman dès qu’une édition dit lequel', () => {
    const roman = { title: 'Glacé', authors: ['Bernard Minier'] };
    expect(genreOfEditions(roman, editions('Glacé', 'Bernard Minier', 'literature', 'literature', 'crime'))).toBe('crime');
    expect(genreOfEditions(roman, editions('Glacé', 'Bernard Minier', 'literature', 'sciFi', 'crime'))).toBeUndefined();
  });

  it('sont cherchés une fois à la BnF, sauf sans auteur ou choisis par l’utilisateur', async () => {
    const [tintin] = await add(
      { title: 'Titre', authors: ['Hergé'] },
      { title: 'Titre' },
      { title: 'Titre', authors: ['Hergé'], genreChosen: true },
    );
    const urls: string[] = [];
    const answer = record(TINTIN, '805').replace('</mxc:record>', `${field('700', ['a', 'Hergé'], ['4', '070'])}</mxc:record>`);
    const fetchImpl: typeof fetch = (input) => {
      urls.push(urlOf(input));
      return Promise.resolve(new Response(answer));
    };
    expect(await completeGenresByTitle(database, fetchImpl, 0)).toBe(1);
    expect((await saved(tintin))?.genre).toBe('comics');
    expect(await completeGenresByTitle(database, fetchImpl, 0)).toBe(0);
    expect(urls).toHaveLength(1);
  });
});

describe('genres demandés à Gemini', () => {
  const answering = (genres: Record<string, string>) => {
    const prompts: string[] = [];
    const fetchImpl: typeof fetch = (_input, init) => {
      prompts.push(typeof init?.body === 'string' ? init.body : '');
      return Promise.resolve(Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(genres) }] } }] }));
    };
    return { fetchImpl, prompts };
  };

  it('ne le sont jamais sans la clé de l’utilisateur', async () => {
    await add({ title: 'Pars vite et reviens tard' });
    const { fetchImpl, prompts } = answering({ '1': 'crime' });
    expect(await askGenresToGemini(database, fetchImpl, 0)).toBe(0);
    expect(prompts).toHaveLength(0);
  });

  it('ne le sont pas avec une clé seule : l’utilisateur doit l’avoir accepté', async () => {
    await updateSettings({ geminiKey: 'clé' }, database);
    await add({ title: 'Pars vite et reviens tard' });
    const { fetchImpl, prompts } = answering({ '1': 'crime' });
    expect(await askGenresToGemini(database, fetchImpl, 0)).toBe(0);
    expect(prompts).toHaveLength(0);
  });

  it('cessent dès que l’utilisateur désactive l’option, entre deux demandes', async () => {
    await updateSettings({ geminiKey: 'clé', geminiGenres: true }, database);
    await add(...Array.from({ length: 30 }, (_, index) => ({ title: `Roman ${index}` })));
    const { fetchImpl, prompts } = answering({});
    const disabling: typeof fetch = async (input, init) => {
      const response = await fetchImpl(input, init);
      await updateSettings({ geminiGenres: false }, database);
      return response;
    };
    await askGenresToGemini(database, disabling, 0);
    expect(prompts).toHaveLength(1);
  });

  it('ne concernent que les ouvrages sans genre et les romans, une seule fois', async () => {
    await updateSettings({ geminiKey: 'clé', geminiGenres: true }, database);
    const [vargas, peste, album, choisi] = await add(
      { title: 'Pars vite et reviens tard', authors: ['Fred Vargas'], genre: 'literature' },
      { title: 'La Peste', genre: 'literature' },
      { title: 'Le Lotus bleu', genre: 'comics' },
      { title: 'Noces', genre: 'literature', genreChosen: true },
    );
    // The books come in the order of the database, by identifier.
    const vargasFirst = (vargas?.id ?? '') < (peste?.id ?? '');
    const { fetchImpl, prompts } = answering(vargasFirst ? { '1': 'crime', '2': 'history' } : { '1': 'history', '2': 'crime' });
    expect(await askGenresToGemini(database, fetchImpl, 0)).toBe(1);
    expect((await saved(vargas))?.genre).toBe('crime');
    // The catalogues said it is a novel: only the kind of novel is asked.
    expect((await saved(peste))?.genre).toBe('literature');
    expect((await saved(album))?.genreAskedAt).toBeUndefined();
    expect((await saved(choisi))?.genreAskedAt).toBeUndefined();
    expect(await askGenresToGemini(database, fetchImpl, 0)).toBe(0);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('Fred Vargas');
    expect(prompts[0]).not.toContain('Le Lotus bleu');
  });

  it('attendent quand Gemini refuse la clé ou n’est pas disponible', async () => {
    await updateSettings({ geminiKey: 'clé', geminiGenres: true }, database);
    const [book] = await add({ title: 'Pars vite et reviens tard' });
    for (const status of [403, 429]) {
      expect(await askGenresToGemini(database, () => Promise.resolve(new Response('', { status })), 0)).toBe(0);
    }
    expect((await saved(book))?.genreAskedAt).toBeUndefined();
  });
});
