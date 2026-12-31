import type { Book } from '../db/schema';
import { foldText, type LibraryEntry } from './filter';

// Order of the library and of a shared place: by title (the leading article ignored), or by the family
// name of the first author. The sources give the authors as « First name Last name »: the family name
// is read from its last words.

export type SortOrder = 'title' | 'author';

export interface AuthorKey {
  family: string;
  given: string;
}

/** « J. R. Ewing Jr. », « Alexandre Dumas fils »: not part of the family name. */
const SUFFIX = /^(?:jr|sr|junior|senior|fils|pere)\.?$/;
/** « Benoît XVI », « Louis XIV », « Martin Luther King III »: a number in capitals, up to XXXIX, not a name. */
const NUMBER = /^(?=[XVI])X{0,3}(?:IX|IV|V?I{0,3})$/;
/** « Rowling J. K. »: initials at the end are the first names of an inverted name. */
const INITIALS = /^(?:\p{Lu}\.-?)+$/u;
/** « La Fontaine », « Du Bellay », « le Carré »: always the beginning of the family name. */
const ARTICLES = new Set(['la', 'le', 'les', 'du', 'des', 'saint', 'sainte']);
/** « Tahar Ben Jelloun », « Pierre Mac Orlan », « Gabriel García Márquez »: the same, but these may also be first names. */
const COMPOUNDS = new Set(['abd', 'abou', 'al', 'ben', 'el', 'garcia', 'mac', 'mc', 'ould', 'ruiz', 'vargas']);
/**
 * « Simone de Beauvoir », « Herbert von Karajan »: ignored in lower case; with a capital letter, they belong
 * to the family name (« Erri De Luca », « Jean Van Hamme », « John Dos Passos »).
 */
const PARTICLES = new Set(['da', 'dal', 'de', 'del', 'della', 'den', 'der', 'di', 'dos', 'ten', 'ter', 'van', 'von', 'y', 'zu']);

const words = (text: string): string => foldText(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const letters = (text: string): string => words(text).replace(/ /g, '');

/** « Simone de Beauvoir » → beauvoir, simone; « Ursula K. Le Guin » → le guin, ursulak; « Hergé » → herge. */
export function authorKey(name: string): AuthorKey {
  const clean = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const comma = clean.indexOf(',');
  if (comma > 0) return { family: words(clean.slice(0, comma)), given: letters(clean.slice(comma + 1)) };

  const all = clean.split(' ');
  const parts = all.filter((part, index) => index === 0 || !(SUFFIX.test(foldText(part)) || NUMBER.test(part)));
  // A pope or a king: the number stands for the first name, so that « Pie X » and « Pie XII » stay apart.
  if (parts.length === 1) return { family: words(parts[0] ?? ''), given: letters(all.slice(1).filter((part) => NUMBER.test(part)).join(' ')) };
  const inverted = parts.length > 1 && INITIALS.test(parts.at(-1) ?? '');
  if (inverted) {
    const first = parts.findIndex((part, index) => index > 0 && INITIALS.test(part));
    return { family: words(parts.slice(0, first).join(' ')), given: letters(parts.slice(first).join(' ')) };
  }

  // In a name all in capitals, those of the particles mean nothing.
  const capitals = clean === clean.toLocaleUpperCase('fr');
  const belongs = (index: number): boolean => {
    const part = parts[index] ?? '';
    const key = foldText(part);
    if (ARTICLES.has(key)) return true;
    if (COMPOUNDS.has(key)) return index > 0;
    return PARTICLES.has(key) && !capitals && part !== part.toLocaleLowerCase('fr');
  };
  let start = parts.length - 1;
  while (start > 0 && belongs(start - 1)) start -= 1;
  const [head = '', ...rest] = parts.slice(start);
  // « Jean d’Ormesson » → ormesson; « Gabriele D’Annunzio » keeps its capital letter.
  const family = [capitals ? head.replace(/^D['’]/, '') : head.replace(/^d['’]/, ''), ...rest].join(' ');
  return { family: words(family), given: letters(parts.slice(0, start).join(' ')) };
}

const compare = (a: string, b: string): number => a.localeCompare(b, 'fr');

/** Family name, then first name, then title; the books without an author come last. */
function byAuthor(a: LibraryEntry, b: LibraryEntry, keys: ReadonlyMap<string, AuthorKey>): number {
  const first = keys.get(a.book.id);
  const second = keys.get(b.book.id);
  if (!first?.family || !second?.family) return Number(!first?.family) - Number(!second?.family);
  return compare(first.family, second.family) || compare(first.given, second.given);
}

/** The entries in the order chosen; toEntries gives them by title already. */
export function sortEntries(entries: readonly LibraryEntry[], order: SortOrder): LibraryEntry[] {
  if (order === 'title') return [...entries];
  const keys = new Map(entries.map(({ book }) => [book.id, authorKey(firstAuthor(book))]));
  // The sort is stable: the books of an author stay in the order of their titles.
  return [...entries].sort((a, b) => byAuthor(a, b, keys));
}

const firstAuthor = (book: Book): string => book.authors.find((author) => author.trim()) ?? '';

// The order chosen, the same for the library and the shared places, kept on this device.
const ORDER_KEY = 'bibliotheque.classement';
let shownOrder: SortOrder | undefined;

export function rememberSortOrder(order: SortOrder): void {
  shownOrder = order;
  try {
    localStorage.setItem(ORDER_KEY, order);
  } catch {
    // Storage refused (private browsing): remembered while the application stays open.
  }
}

export function savedSortOrder(): SortOrder {
  if (shownOrder === undefined) {
    try {
      shownOrder = localStorage.getItem(ORDER_KEY) === 'author' ? 'author' : 'title';
    } catch {
      shownOrder = 'title';
    }
  }
  return shownOrder;
}
