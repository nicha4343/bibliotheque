import type { Book } from '../db/schema';

// Genres of the books (lot 19): one short list, the same for every user, in the order it is shown.
//
// The identifiers below are what the database, the backup and the shared places hold: never change one.
// - To rename a genre: its label, in `genres.names` of src/textes/fr.ts. Nothing else.
// - To add one: an identifier here, its label in fr.ts, then the codes and words that lead to it in
//   translate.ts (without them, it can still be chosen by hand).
// - To remove one: its identifier here; the compiler and the tests then point to its rules and its label.
//   The books that had it become « Sans genre ».
export const GENRES = ['literature', 'crime', 'sciFi', 'comics', 'children', 'history', 'essay', 'religion', 'practical', 'arts'] as const;

export type Genre = (typeof GENRES)[number];

/** What each genre holds, told to the model reading a photographed cover. */
export const GENRE_HINTS: Record<Genre, string> = {
  literature: 'novels, short stories, theatre, poetry',
  crime: 'crime novels, thrillers',
  sciFi: 'science fiction, fantasy, horror',
  comics: 'comics, manga, graphic novels',
  children: 'books for children or teenagers, comics excepted',
  history: 'history',
  essay: 'society, politics, philosophy, psychology, science, biographies',
  religion: 'religion, spirituality',
  practical: 'cooking, health, home, garden, sport, travel guides',
  arts: 'art, architecture, music, cinema, photography',
};

export const isGenre = (value: unknown): value is Genre => (GENRES as readonly unknown[]).includes(value);

/** The genre of a book; undefined (« Sans genre ») when unknown, or taken off the list since. */
export const genreOf = (book: Pick<Book, 'genre'>): Genre | undefined => (isGenre(book.genre) ? book.genre : undefined);
