import { foldText } from '../library/filter';
import type { Genre } from './genres';

// From what the catalogues say of a book to one genre of the list (lot 19). Each has its own way: the BnF
// and Open Library give classification codes, the BnF the form of the work, its collection and its
// public, Open Library and Google Books subjects in several languages. Rules measured on 29 December 2026
// on some 400 books (docs/SPEC.md, « Genres »), from the surest clue to the least sure:
//   1. what the BnF says the work is (« Bandes dessinées », « Ouvrages pour la jeunesse »);
//   2. the classification codes;
//   3. among novels, which the codes do not tell apart, the collection and the subjects;
//   4. without any code, the collection, then the subjects.
// Unknown codes and words are ignored. When nothing is sure enough, the book stays without a genre: a
// blank is quickly filled, an error goes unnoticed.

/** What the sources say of a book that may tell its genre. */
export interface GenreClues {
  /** Classification of the Bibliographie nationale française (UNIMARC 686): « 805 ». */
  bnf?: string[];
  /** Dewey (UNIMARC 676, Open Library): « 741.5 ». */
  dewey?: string[];
  /** Form of the work (UNIMARC 608): « Romans », « Bandes dessinées ». */
  forms?: string[];
  /** Publisher's collection (UNIMARC 225): « Folio Science-fiction ». */
  collections?: string[];
  /** Subjects of the BnF and Open Library, categories of Google Books. */
  subjects?: string[];
  publishers?: string[];
  /** Public given by the BnF (UNIMARC 100): children and teenagers, or adults. */
  audience?: 'young' | 'adult';
  /** Year of the edition catalogued by the BnF. */
  year?: number;
}

/**
 * Codes of the Bibliographie nationale française, read on https://bibliographienationale.bnf.fr/volets/liv
 * (29 December 2026). Left out, as belonging to no genre of the list or to several: 0xx (general works,
 * computing), 130 (esotericism), 400 (languages), 600 to 620 and 650 to 670 (techniques, management), 790.
 */
const BNF_CODES: Record<string, Genre> = {
  ...codes('essay', '100 150 300 320 330 340 350 355 360 370 380 390 500 510 520 530 540 550 560 570 580 590 800'),
  ...codes('religion', '200 220 290'),
  ...codes('practical', '610 630 640 680 690 793 796 910'),
  ...codes('arts', '700 710 720 730 740 750 760 770 780 791 792'),
  ...codes('literature', '801 802 803 804'),
  ...codes('comics', '805'),
  ...codes('children', '809'),
  ...codes('history', '900 930 940 944'),
  // Before 2002: codes absent from today's table, their meaning read from the books that bear them.
  ...codes('essay', '1 10 190 3 30 301 32 34 36 37 39 5 50 51 52 53 54 55 57 58 59 80 820'),
  ...codes('religion', '2 20'),
  ...codes('practical', '61 63 64 91'),
  ...codes('arts', '70 73 74 75 76 77 78'),
  ...codes('literature', '81 82 83 84 821 822 823 824'),
  ...codes('history', '93 94 96'),
};

/** Biographies (92 before 2002): history, religion, arts… according to Dewey, otherwise « Essai ». */
const BIOGRAPHIES = ['920', '92'];

function codes(genre: Genre, list: string): Record<string, Genre> {
  return Object.fromEntries(list.split(' ').map((code) => [code, genre]));
}

/** Dewey: the longest prefix found wins; undefined: no genre of the list, or several. */
const DEWEY_CODES: Record<string, Genre | undefined> = {
  '1': 'essay',
  '13': undefined,
  '2': 'religion',
  '3': 'essay',
  '395': 'practical',
  // Tales: literature, or books for children.
  '398': undefined,
  '5': 'essay',
  '61': 'practical',
  // Psychiatry and psychoanalysis.
  '616.89': 'essay',
  '63': 'practical',
  '64': 'practical',
  '68': 'practical',
  '69': 'practical',
  '7': 'arts',
  '741.5': 'comics',
  // Handicrafts, knitting, sewing.
  '745.5': 'practical',
  '746': 'practical',
  '79': 'practical',
  '790': undefined,
  '791': 'arts',
  '792': 'arts',
  '8': 'literature',
  '809': 'essay',
  '9': 'history',
  '91': 'practical',
  // Historical geography and atlases.
  '911': 'history',
  '92': undefined,
};

function deweyGenre(code: string): Genre | undefined {
  // Open Library: « [Fic] », « [E] » are the shelves of children's libraries.
  if (/^\[(?:fic|e)\]/i.test(code)) return 'children';
  const digits = /^\d{3}(?:[./]*\d+)?/.exec(code.replace(/\s/g, ''))?.[0].replace('/', '');
  if (!digits) return undefined;
  // « 843.912 (critique) »: a study of a work, not the work.
  if (digits.startsWith('8') && /critique/i.test(code)) return 'essay';
  for (let length = digits.length; length > 0; length -= 1) {
    const prefix = digits.slice(0, length);
    if (prefix in DEWEY_CODES) return DEWEY_CODES[prefix];
  }
  return undefined;
}

// Patterns are applied to a text without accents nor capital letters (foldText).
const COMICS = /\bbandes? dessinees?\b|\bmangas?\b|\bcomic (?:books?|strips?)\b|\bcomics\b|\bgraphic novels?\b/;
const CHILDREN = /\bjeunesse\b|\bjeunes adultes\b|\bjuvenile\b|\bchildren's (?:fiction|stories|books|literature|plays|picture books)\b|\byoung adult\b/;
const CRIME = /\bpolici(?:er|ers|ere|eres)\b|\bpolars?\b|\bdetective\b|\bcrime fiction\b|\bfiction, crime\b|\bmystery fiction\b|\bfiction, mystery\b|\bmystery (?:&|and) detective\b/;
const SCI_FI = /\bscience[ -]fiction\b|\bfantasy\b|\bfantastique\b|\bfantastic fiction\b|\bhorror\b|\bdystopian?\b/;
const FICTION = /\bromans?\b|\bnouvelles\b|\bpoesies?\b|\bpoemes?\b|\btheatre\b|(?<!\bnon[- ])\bfiction\b|\bnovels?\b|\bpoetry\b|\bdrama\b|\bshort stories\b/;

/** Form of the work (BnF): said by a cataloguer, book in hand. */
const FORMS: [RegExp, Genre][] = [
  [COMICS, 'comics'],
  [/\bpour la jeunesse\b|\bpremieres lectures\b/, 'children'],
  [/\bguides? pratiques?\b|\bmanuels d'amateurs\b|\brecettes\b/, 'practical'],
];

/** Collections of the publishers, by the word that names their genre, or by their own name. */
const COLLECTIONS: [RegExp, Genre][] = [
  [/\bpolici(?:er|ers)\b|\bpolars?\b|\bthrillers?\b|\bsuspense\b|\bdetectives?\b|\bserie noire\b|\brivages[ -/]*(?:casterman[ -/]*)?noir\b|\bbabel noir\b|\bactes noirs\b|\bpoints crime\b|^le masque\b/, 'crime'],
  [/\bscience[ -]fiction\b|\bsf\b|\bfantasy\b|\bfantastique\b|\bailleurs et demain\b|\bpresence du futur\b|\blunes d'encre\b/, 'sciFi'],
  [/\bjunior\b|\bjeunesse\b|\bbibliotheque (?:rose|verte)\b|\blutin poche\b|\bcastor poche\b/, 'children'],
  [/\btheatre\b|\bpoesie\b/, 'literature'],
  [/\bhistoire\b/, 'history'],
  [/\bspiritualites?\b/, 'religion'],
  [/\bessais?\b|\bphilosophie\b/, 'essay'],
  [/\bcuisine\b|\bguides? du routard\b|\blonely planet\b/, 'practical'],
];

/** Publishers of crime novels, or of science fiction and fantasy, and nothing else, or nearly. */
const FICTION_PUBLISHERS: [RegExp, 'crime' | 'sciFi'][] = [
  [/\b(?:editions|ed\.) du masque\b|\ble masque\b|\blibrairie des champs-elysees\b/, 'crime'],
  [/\bbragelonne\b|\bmnemos\b|\bactusf\b|\bbelial\b|\bl'atalante\b/, 'sciFi'],
];
/** The same for comics. */
const COMICS_PUBLISHERS =
  /\b(?:dargaud|dupuis|lombard|delcourt|soleil|fluide glacial|audie|albert[ -]rene|lucky (?:comics|productions)|vents d'ouest|humanoides associes|marsu|bamboo|glenat|kana|pika|kurokawa|ki-oon|panini|urban comics|futuropolis)\b/;
/** As many picture books (Martine) as comics (Tintin). */
const MIXED_PUBLISHERS = /\bcasterman\b/;
/** From this year on, the BnF gives comics a code of their own; before, that of the novels. */
const COMICS_CODE_YEAR = 2007;

/** Headings of the American booksellers (BISAC): the categories of Google Books, found in Open Library too. */
const HEADINGS: Record<string, Genre> = {
  ...headings('comics', 'comics & graphic novels'),
  ...headings('children', 'juvenile fiction', 'juvenile nonfiction', 'young adult fiction', 'young adult nonfiction'),
  ...headings('history', 'history'),
  ...headings('religion', 'religion', 'bibles'),
  ...headings(
    'essay',
    'biography & autobiography',
    'business & economics',
    'education',
    'law',
    'literary criticism',
    'mathematics',
    'nature',
    'philosophy',
    'political science',
    'psychology',
    'science',
    'social science',
    'true crime',
  ),
  ...headings(
    'practical',
    'cooking',
    'crafts & hobbies',
    'family & relationships',
    'games & activities',
    'gardening',
    'health & fitness',
    'house & home',
    'medical',
    'pets',
    'self-help',
    'sports & recreation',
    'travel',
  ),
  ...headings('arts', 'antiques & collectibles', 'architecture', 'art', 'design', 'music', 'performing arts', 'photography'),
};

function headings(genre: Genre, ...names: string[]): Record<string, Genre> {
  return Object.fromEntries(names.map((name) => [name, genre]));
}

/** Other subjects, when no code is known. */
const SUBJECTS: [RegExp, Genre][] = [
  [/\bhistory and criticism\b|\bhistoire et critique\b|\bphilosoph|\bpsycholog|\bpsychanaly|\bsociolog|\bpoliti|\beconomi|\bethnolog|\banthropolog|\bbiograph|\bautobiograph|\bfeminis/, 'essay'],
  [/\breligio|\bchristian|\bchretien|\btheolog|\bbible\b|\bislam|\bbouddhi|\bbuddhi|\bjudai|\bspiritualit|\bpriere/, 'religion'],
  [/\bcook|\bcuisine\b|\brecettes?\b|\bpatisserie\b|\bgardening\b|\bjardin|\bbricolage\b|\bpuericulture\b|\bnutrition\b|\btricot\b|\bcouture\b|\bguidebooks\b|\bguides touristiques\b/, 'practical'],
  [/\bpainting|\bpeinture\b|\barchitectur|\bphotograph|\bmusic\b|\bmusique\b|\bcinema\b|\bmotion pictures\b|\bsculpture\b|\bhistoire de l'art\b/, 'arts'],
  [/\bhistoire\b|\bworld war\b|\bguerre mondiale\b/, 'history'],
];

const firstMatch = (rules: readonly [RegExp, Genre][], texts: readonly string[]): Genre | undefined =>
  rules.find(([pattern]) => texts.some((text) => pattern.test(text)))?.[1];

const count = (pattern: RegExp, texts: readonly string[]): number => texts.filter((text) => pattern.test(text)).length;

/**
 * Open Library gathers the subjects of every edition of a work: among the sixty of « L’Étranger », one is
 * « Comics & graphic novels », for its adaptation. A word lost among the others says nothing of the book.
 */
const isMarked = (pattern: RegExp, texts: readonly string[]): boolean => {
  const found = count(pattern, texts);
  return found > 0 && found * 8 >= texts.length;
};

/** The novels are told apart by their collection or publisher, then by their subjects: the most numerous win. */
function kindOfFiction(collections: readonly string[], publishers: readonly string[], subjects: readonly string[]): Genre | undefined {
  const collection = firstMatch(COLLECTIONS, collections);
  if (collection === 'crime' || collection === 'sciFi') return collection;
  const publisher = firstMatch(FICTION_PUBLISHERS, publishers);
  if (publisher) return publisher;
  const crime = count(CRIME, subjects);
  const sciFi = count(SCI_FI, subjects);
  if (crime === sciFi) return undefined;
  return crime > sciFi ? 'crime' : 'sciFi';
}

/** The genre most of the subjects lead to; none when two are equal. */
function mostFrequent(subjects: readonly string[]): Genre | undefined {
  const votes = new Map<Genre, number>();
  for (const subject of subjects) {
    // « BIOGRAPHY & AUTOBIOGRAPHY / Women », « Cooking, french »: the heading comes first.
    const heading = subject.split(/ ?[/,] ?| -- ?/)[0] ?? '';
    const genre = HEADINGS[heading] ?? firstMatch(SUBJECTS, [subject]);
    if (genre) votes.set(genre, (votes.get(genre) ?? 0) + 1);
  }
  const [first, second] = [...votes].sort((a, b) => b[1] - a[1]);
  return first && first[1] !== second?.[1] ? first[0] : undefined;
}

/** The genre of a book, from everything the sources say of it; undefined when nothing is sure enough. */
export function genreFrom(clues: GenreClues): Genre | undefined {
  const [forms, collections, subjects, publishers] = [clues.forms, clues.collections, clues.subjects, clues.publishers].map((list) =>
    (list ?? []).map(foldText),
  ) as [string[], string[], string[], string[]];
  const bnfCodes = (clues.bnf ?? []).map((code) => code.trim());
  const deweyGenres = (clues.dewey ?? []).map(deweyGenre).filter((genre) => genre !== undefined);

  const form = firstMatch(FORMS, forms);
  if (form) return form;
  const bnf = bnfCodes.map((code) => BNF_CODES[code]).find((genre) => genre !== undefined);
  if (bnf === 'comics' || deweyGenres.includes('comics')) return 'comics';
  if (bnf === 'children' || deweyGenres.includes('children')) return 'children';

  // Dewey is the more precise of the two, except for literature: « 800 » is a study of the work classed there.
  const dewey = deweyGenres.find((genre) => genre !== 'literature');
  if (bnfCodes.some((code) => BIOGRAPHIES.includes(code))) {
    if (dewey === 'history') return forms.some((text) => text.startsWith('autobiograph')) ? 'essay' : 'history';
    return dewey ?? 'essay';
  }
  const code = dewey ?? bnf ?? deweyGenres[0];
  if (code && code !== 'literature') return code;

  const young = clues.audience === 'young';
  const collection = firstMatch(COLLECTIONS, collections);
  if (code) {
    if (collection === 'children') return 'children';
    // In the older records, comics and books for children bear the code of the novels.
    if (!clues.year || clues.year < COMICS_CODE_YEAR) {
      if (publishers.some((publisher) => COMICS_PUBLISHERS.test(publisher)) || isMarked(COMICS, subjects)) return 'comics';
      if (publishers.some((publisher) => MIXED_PUBLISHERS.test(publisher))) return undefined;
      if (young) return 'children';
    }
    // Since then, a novel for young readers under the code of the novels is a classic read at school.
    if (young && bnf !== 'literature') return 'children';
    return kindOfFiction(collections, publishers, subjects) ?? 'literature';
  }

  if (collection) return collection;
  if (isMarked(COMICS, subjects) || publishers.some((publisher) => COMICS_PUBLISHERS.test(publisher))) return 'comics';
  if (young || publishers.some((publisher) => /\bjeunesse\b/.test(publisher)) || (clues.audience !== 'adult' && isMarked(CHILDREN, subjects))) return 'children';
  const publisher = firstMatch(FICTION_PUBLISHERS, publishers);
  if (publisher) return publisher;
  if (count(FICTION, [...forms, ...subjects]) > 0) return kindOfFiction(collections, publishers, subjects) ?? 'literature';
  return mostFrequent(subjects);
}

/** The clues of several sources, or of several records, about the same book. */
export function mergeClues(list: readonly (GenreClues | undefined)[]): GenreClues {
  const merged: GenreClues = {};
  for (const clues of list) {
    if (!clues) continue;
    for (const field of ['bnf', 'dewey', 'forms', 'collections', 'subjects', 'publishers'] as const) {
      const values = clues[field];
      if (values?.length) merged[field] = [...(merged[field] ?? []), ...values];
    }
    if (clues.audience) merged.audience ??= clues.audience;
    if (clues.year) merged.year ??= clues.year;
  }
  return merged;
}
