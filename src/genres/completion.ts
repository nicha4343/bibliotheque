import { db, type LibraryDatabase } from '../db/db';
import type { Book, MetadataProvider } from '../db/schema';
import { getSettings } from '../db/settings';
import { toIsbn13 } from '../isbn/isbn';
import { authorKey } from '../library/order';
import { genresWithGemini } from '../metadata/gemini';
import { bnfGenreClues, parseOpenLibrary, unimarcRecords } from '../metadata/sources';
import { bnfSearchUrl, catalogWords, parseBnfResults, type FoundEdition } from '../metadata/titleSearch';
import { isScanning } from '../router';
import { seriesOfIsbnsUrl } from '../series/completion';
import { genreOf, type Genre } from './genres';
import { genreFrom, mergeClues, type GenreClues } from './translate';

// Genre of the books already in the library (lot 19), asked once to the BnF and to Open Library, which
// both answer for ten books at a time. Google Books, which answers for one only and counts its requests,
// is left to the scans. A book without a barcode is searched in the BnF by its title and its author. Then,
// with the Gemini key of the user and only if they accepted it (Settings.geminiGenres), the books still
// without a genre, and the novels, are submitted to it. The genre chosen by the user, « Sans genre »
// included, is kept.

const BATCH = 10;
const PAUSE_MS = 1000;
const GEMINI_BATCH = 25;
const GEMINI_PAUSE_MS = 5000;
/** After the series, asked to the BnF from the fifteenth second on (see series/completion.ts). */
const START_DELAY_MS = 25_000;
/** After a book added by hand, an import or a new key: several may follow one another. */
const SOON_MS = 5000;

type CluesByIsbn = Map<string, GenreClues[]>;

const add = (found: CluesByIsbn, isbn13: string | undefined, clues: GenreClues | undefined) => {
  if (isbn13 && clues) found.set(isbn13, [...(found.get(isbn13) ?? []), clues]);
};

/** Every record counts: the same ISBN may have several. */
export function bnfCluesByIsbn(xml: string): CluesByIsbn {
  const found: CluesByIsbn = new Map();
  for (const fields of unimarcRecords(xml)) {
    const isbns = fields
      .filter((field) => field.tag === '010')
      .flatMap((field) => field.subfields.filter((subfield) => subfield.code === 'a').map((subfield) => toIsbn13(subfield.value)));
    for (const isbn13 of new Set(isbns)) add(found, isbn13, bnfGenreClues(fields));
  }
  return found;
}

export const openLibraryBooksUrl = (books: readonly Pick<Book, 'isbn13'>[]): string =>
  `https://openlibrary.org/api/books?bibkeys=${books.map((book) => `ISBN:${book.isbn13 ?? ''}`).join(',')}&format=json&jscmd=data`;

export function openLibraryCluesByIsbn(json: unknown): CluesByIsbn {
  const found: CluesByIsbn = new Map();
  if (typeof json !== 'object' || json === null) return found;
  for (const [key, entry] of Object.entries(json as Record<string, unknown>)) {
    add(found, toIsbn13(key.replace('ISBN:', '')), parseOpenLibrary({ [key]: entry })?.genreClues);
  }
  return found;
}

const waiting = (book: Book) => !book.genreChosen && book.genreCheckedAt === undefined && !genreOf(book);

type Source = Exclude<MetadataProvider, 'googleBooks'>;

async function ask(source: Source, books: readonly Book[], fetchImpl: typeof fetch): Promise<CluesByIsbn> {
  const url = source === 'bnf' ? seriesOfIsbnsUrl(books) : openLibraryBooksUrl(books);
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${source} answered ${response.status}`);
  return source === 'bnf' ? bnfCluesByIsbn(await response.text()) : openLibraryCluesByIsbn((await response.json()) as unknown);
}

/** Returns how many books were given a genre. Stops when a source cannot be reached: the rest waits for the next start. */
export async function completeGenres(
  database: LibraryDatabase = db,
  fetchImpl: typeof fetch = fetch.bind(globalThis),
  pauseMs = PAUSE_MS,
): Promise<number> {
  const enabled = (await getSettings(database)).sources;
  const sources = (['bnf', 'openLibrary'] as const).filter((source) => enabled[source]);
  if (sources.length === 0) return 0;
  const books = (await database.books.toArray()).filter((book) => book.isbn13 && waiting(book));
  let given = 0;
  for (let start = 0; start < books.length && !isScanning(); start += BATCH) {
    const batch = books.slice(start, start + BATCH);
    let answers: CluesByIsbn[];
    try {
      answers = await Promise.all(sources.map((source) => ask(source, batch, fetchImpl)));
    } catch {
      return given;
    }
    const now = Date.now();
    given += await database.transaction('rw', database.books, async () => {
      let count = 0;
      for (const { id, isbn13 = '' } of batch) {
        // The user may have chosen a genre, or deleted the book, meanwhile.
        const current = await database.books.get(id);
        if (!current || !waiting(current)) continue;
        const genre = genreFrom(mergeClues(answers.flatMap((answer) => answer.get(isbn13) ?? [])));
        if (genre) count += 1;
        await database.books.update(id, genre ? { genre, genreCheckedAt: now } : { genreCheckedAt: now });
      }
      return count;
    });
    if (start + BATCH < books.length) await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return given;
}

/**
 * The genre most of the editions of a book have in the catalogue: same title, same author. The BnF says
 * « a novel » of nearly every one: a single edition in a crime or science fiction series tells which.
 */
export function genreOfEditions(book: Pick<Book, 'title' | 'authors'>, editions: readonly FoundEdition[]): Genre | undefined {
  const title = catalogWords(book.title);
  const families = new Set(book.authors.map((author) => authorKey(author).family));
  const votes = new Map<Genre, number>();
  for (const edition of editions) {
    const same = catalogWords(edition.title) === title && edition.authors.some((author) => families.has(authorKey(author).family));
    if (same && edition.genre) votes.set(edition.genre, (votes.get(edition.genre) ?? 0) + 1);
  }
  const crime = votes.get('crime') ?? 0;
  const sciFi = votes.get('sciFi') ?? 0;
  if (crime !== sciFi) {
    votes.set(crime > sciFi ? 'crime' : 'sciFi', Math.max(crime, sciFi) + (votes.get('literature') ?? 0));
    votes.delete('literature');
  }
  const total = [...votes.values()].reduce((sum, count) => sum + count, 0);
  return [...votes].find(([, count]) => count * 2 > total)?.[0];
}

/**
 * The books without a barcode, searched once each in the BnF by title and author. Returns how many were
 * given a genre; stops when the BnF cannot be reached: the rest waits for the next start.
 */
export async function completeGenresByTitle(
  database: LibraryDatabase = db,
  fetchImpl: typeof fetch = fetch.bind(globalThis),
  pauseMs = PAUSE_MS,
): Promise<number> {
  if (!(await getSettings(database)).sources.bnf) return 0;
  const searched = (book: Book) => !book.isbn13 && Boolean(book.title.trim()) && book.authors.length > 0 && waiting(book);
  let given = 0;
  for (const book of (await database.books.toArray()).filter(searched)) {
    if (isScanning()) return given;
    let editions: FoundEdition[];
    try {
      const response = await fetchImpl(bnfSearchUrl(`${book.title} ${book.authors[0] ?? ''}`), { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) return given;
      editions = parseBnfResults(await response.text());
    } catch {
      return given;
    }
    const genre = genreOfEditions(book, editions);
    given += await database.transaction('rw', database.books, async () => {
      const current = await database.books.get(book.id);
      if (!current || !waiting(current)) return 0;
      await database.books.update(book.id, genre ? { genre, genreCheckedAt: Date.now() } : { genreCheckedAt: Date.now() });
      return genre ? 1 : 0;
    });
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return given;
}

/** What Gemini may make of a book the catalogues only know as a novel. */
const KINDS_OF_FICTION: readonly Genre[] = ['crime', 'sciFi', 'comics', 'children'];

/** Without a genre, or « Littérature » according to the sources, which seldom tell a crime novel from another. */
const unsure = (book: Book) =>
  !book.genreChosen && book.genreAskedAt === undefined && book.title.trim() !== '' && (genreOf(book) ?? 'literature') === 'literature';

/**
 * The books the catalogues leave without a genre, or among the novels, are submitted once to Gemini, by
 * title and author, when the user entered a key of their own and turned the option on. Never during a scan. Returns how many
 * genres were given; stops when Gemini refuses or is busy: the rest waits for the next start.
 */
export async function askGenresToGemini(
  database: LibraryDatabase = db,
  fetchImpl: typeof fetch = fetch.bind(globalThis),
  pauseMs = GEMINI_PAUSE_MS,
): Promise<number> {
  // Read again before each request: the option may be turned off meanwhile.
  const acceptedKey = async () => {
    const { geminiKey, geminiGenres } = await getSettings(database);
    return geminiGenres ? geminiKey.trim() : '';
  };
  if (!(await acceptedKey())) return 0;
  const books = (await database.books.toArray()).filter(unsure);
  let given = 0;
  for (let start = 0; start < books.length && !isScanning(); start += GEMINI_BATCH) {
    const key = await acceptedKey();
    if (!key) return given;
    const batch = books.slice(start, start + GEMINI_BATCH);
    const answer = await genresWithGemini(batch, key, fetchImpl);
    if (answer.status !== 'answered') return given;
    const now = Date.now();
    given += await database.transaction('rw', database.books, async () => {
      let count = 0;
      for (const [index, { id }] of batch.entries()) {
        const current = await database.books.get(id);
        if (!current || !unsure(current)) continue;
        const genre = answer.value[index];
        const accepted = genre && (!genreOf(current) || KINDS_OF_FICTION.includes(genre));
        if (accepted) count += 1;
        await database.books.update(id, accepted ? { genre, genreAskedAt: now } : { genreAskedAt: now });
      }
      return count;
    });
    if (start + GEMINI_BATCH < books.length) await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return given;
}

let runLater: ((delayMs: number) => void) | undefined;

/** A book was added by hand, an import is over or a key was entered: without waiting for the next start. */
export function completeGenresSoon(): void {
  runLater?.(SOON_MS);
}

/** Some time after the start, after each scan, when the network comes back, and when asked (completeGenresSoon). */
export function startGenreCompletion(): void {
  let running = false;
  const later = (delayMs: number) => {
    window.setTimeout(() => void run(), delayMs);
  };
  const run = async () => {
    if (!navigator.onLine || isScanning()) return;
    if (running) {
      later(SOON_MS);
      return;
    }
    running = true;
    try {
      await completeGenres();
      await completeGenresByTitle();
      await askGenresToGemini();
    } catch (error) {
      console.error(error);
    } finally {
      running = false;
    }
  };
  runLater = later;
  later(START_DELAY_MS);
  window.addEventListener('online', () => void run());
  let scanning = isScanning();
  window.addEventListener('hashchange', () => {
    // The books just scanned: once their search is over.
    if (scanning && !isScanning()) later(START_DELAY_MS);
    scanning = isScanning();
  });
}
