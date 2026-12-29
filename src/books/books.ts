import { db, type LibraryDatabase } from '../db/db';
import { newId } from '../db/ids';
import type { Book, Copy, Cover, CoverProvider, Id } from '../db/schema';
import { isActive } from '../loans/dates';
import { deleteLoansOf } from '../loans/loans';
import { bookshopCandidates, type CoverCandidate, type FoundCover } from '../metadata/covers';
import { openLibraryCoverUrl } from '../metadata/sources';
import { attachAutoCover } from '../scan/lookups';
import { newCopy } from '../scan/session';
import { deleteBookQuotes } from './quotes';
import { NO_READING, type ReadingFields } from './readings';

// Changes made on the book sheet (screen 6).

export type BookChanges = Partial<
  Pick<Book, 'title' | 'authors' | 'publisher' | 'year' | 'seriesName' | 'seriesIndex' | 'genre' | 'genreChosen' | 'price'>
>;

/** An empty optional field is removed from the notice. */
export async function updateBook(bookId: Id, changes: BookChanges, database: LibraryDatabase = db): Promise<void> {
  await database.books.update(bookId, { ...changes, updatedAt: Date.now() });
}

/** « Ma lecture »: its record is made at the first change. */
export async function updateReading(bookId: Id, changes: Partial<ReadingFields>, database: LibraryDatabase = db): Promise<void> {
  await database.transaction('rw', database.readings, async () => {
    const current = await database.readings.get(bookId);
    await database.readings.put({ ...NO_READING, ...current, ...changes, bookId, updatedAt: Date.now() });
  });
}

async function replaceCover(bookId: Id, cover: Cover | undefined, database: LibraryDatabase): Promise<void> {
  const book = await database.books.get(bookId);
  if (!book) return;
  const previous = book.cover?.blobId;
  if (previous && previous !== cover?.blobId) await database.blobs.delete(previous);
  await database.books.update(bookId, { cover, updatedAt: Date.now() });
}

/** Photograph or gallery image of the user: always wins over automatic covers. */
export async function setUserCover(bookId: Id, image: Blob, database: LibraryDatabase = db): Promise<void> {
  await database.transaction('rw', database.books, database.blobs, async () => {
    const blobId = newId();
    await database.blobs.add({ id: blobId, blob: image, createdAt: Date.now() });
    await replaceCover(bookId, { source: 'user', blobId }, database);
  });
}

/** Another automatic cover chosen among those available. */
export async function setAutoCover(bookId: Id, found: FoundCover, database: LibraryDatabase = db): Promise<void> {
  await database.transaction('rw', database.books, database.blobs, async () => {
    const cover: Cover = { source: 'auto', url: found.url, provider: found.provider };
    if (found.blob) {
      cover.blobId = newId();
      await database.blobs.add({ id: cover.blobId, blob: found.blob, createdAt: Date.now() });
    }
    await replaceCover(bookId, cover, database);
  });
}

/** « Rétablir la couverture automatique »: the photograph is removed, then a cover is searched again. */
export async function restoreAutoCover(bookId: Id, database: LibraryDatabase = db): Promise<boolean> {
  await database.transaction('rw', database.books, database.blobs, () => replaceCover(bookId, undefined, database));
  const book = await database.books.get(bookId);
  if (!book?.isbn13) return false;
  const cached = await database.metadataCache.get(book.isbn13);
  await attachAutoCover(bookId, cached?.payload ?? { isbn13: book.isbn13, providers: [] }, database);
  return Boolean((await database.books.get(bookId))?.cover);
}

/** « Autres couvertures disponibles »: those the sources gave, Open Library's by ISBN, then the booksellers'. */
export async function coverCandidates(book: Book, database: LibraryDatabase = db): Promise<CoverCandidate[]> {
  if (!book.isbn13) return [];
  const cached = await database.metadataCache.get(book.isbn13);
  const candidates: { provider: CoverProvider; url: string }[] = [...(cached?.payload.coverUrls ?? [])];
  const openLibrary = openLibraryCoverUrl(book.isbn13);
  if (!candidates.some((candidate) => candidate.url === openLibrary)) candidates.push({ provider: 'openLibrary', url: openLibrary });
  return [...candidates, ...bookshopCandidates(book.isbn13)];
}

export async function addCopy(bookId: Id, shelfId: Id, database: LibraryDatabase = db): Promise<void> {
  await database.copies.add(newCopy(bookId, shelfId));
}

/**
 * Puts a copy on a shelf; a copy declared lost is thus found again. Its position on its former shelf
 * means nothing on the new one: it comes last there until the shelf is scanned again.
 */
export async function moveCopy(copyId: Id, shelfId: Id, database: LibraryDatabase = db): Promise<void> {
  await database.transaction('rw', database.copies, async () => {
    const copy = await database.copies.get(copyId);
    if (!copy) return;
    await database.copies.update(copyId, {
      shelfId,
      lostAt: undefined,
      position: copy.shelfId === shelfId ? copy.position : undefined,
    });
  });
}

/** moveCopy for several copies (a selection on a shelf); returns how many changed shelf. */
export async function moveCopies(copyIds: readonly Id[], shelfId: Id, database: LibraryDatabase = db): Promise<number> {
  return database.transaction('rw', database.copies, async () => {
    const copies = (await database.copies.bulkGet([...copyIds])).filter((copy) => copy !== undefined);
    const moving = copies.filter((copy) => copy.shelfId !== shelfId);
    for (const copy of moving) await moveCopy(copy.id, shelfId, database);
    return moving.length;
  });
}

/** Removes one copy and its loans; the last one goes only with its notice (deleteBook). */
export async function removeCopy(copyId: Id, database: LibraryDatabase = db): Promise<boolean> {
  return database.transaction('rw', database.copies, database.loans, async () => {
    const copy = await database.copies.get(copyId);
    if (!copy) return false;
    if ((await database.copies.where('bookId').equals(copy.bookId).count()) < 2) return false;
    await database.copies.delete(copyId);
    await deleteLoansOf([copyId], database);
    return true;
  });
}

/** « Supprimer de ma bibliothèque »: the notice, its copies and their loans, its cover, its reading and its quotes. */
export async function deleteBook(bookId: Id, database: LibraryDatabase = db): Promise<void> {
  await deleteBooks([bookId], database);
}

/** Of the notices of these copies, those with no copy anywhere else: deleting the copies deletes them. */
export async function leavingBooks(copies: readonly Copy[], database: LibraryDatabase = db): Promise<Set<Id>> {
  const here = new Set(copies.map((copy) => copy.id));
  const leaving = new Set(copies.map((copy) => copy.bookId));
  const all = await database.copies.where('bookId').anyOf([...leaving]).toArray();
  for (const copy of all) if (!here.has(copy.id)) leaving.delete(copy.bookId);
  return leaving;
}

/** What deleting copies takes with it, told before. */
export interface CopiesContents {
  copies: number;
  /** Notices whose every copy is among them: they leave the library. */
  books: number;
  /** Notices that keep a copy elsewhere. */
  kept: number;
  /** Copies lent at the moment: their loans go with them. */
  lent: number;
}

export async function copiesContents(copyIds: readonly Id[], database: LibraryDatabase = db): Promise<CopiesContents> {
  return database.transaction('r', database.copies, database.loans, async () => {
    const copies = (await database.copies.bulkGet([...copyIds])).filter((copy) => copy !== undefined);
    const leaving = await leavingBooks(copies, database);
    const loans = await database.loans.where('copyId').anyOf(copies.map((copy) => copy.id)).toArray();
    return {
      copies: copies.length,
      books: leaving.size,
      kept: new Set(copies.map((copy) => copy.bookId)).size - leaving.size,
      lent: new Set(loans.filter(isActive).map((loan) => loan.copyId)).size,
    };
  });
}

/**
 * Removes copies and their loans (a selection on a shelf, a shelf being deleted); a notice whose every
 * copy is among them leaves the library (deleteBooks).
 */
export async function deleteCopies(copyIds: readonly Id[], database: LibraryDatabase = db): Promise<void> {
  const tables = [database.books, database.readings, database.copies, database.loans, database.quotes, database.blobs];
  await database.transaction('rw', tables, async () => {
    const copies = (await database.copies.bulkGet([...copyIds])).filter((copy) => copy !== undefined);
    const leaving = await leavingBooks(copies, database);
    await deleteBooks([...leaving], database);
    const others = copies.filter((copy) => !leaving.has(copy.bookId)).map((copy) => copy.id);
    await deleteLoansOf(others, database);
    await database.copies.bulkDelete(others);
  });
}

/** deleteBook for many notices at once: those of a full place, room or shelf being deleted. */
export async function deleteBooks(bookIds: readonly Id[], database: LibraryDatabase = db): Promise<void> {
  if (bookIds.length === 0) return;
  const ids = [...bookIds];
  const tables = [database.books, database.readings, database.copies, database.loans, database.quotes, database.blobs];
  await database.transaction('rw', tables, async () => {
    const books = await database.books.bulkGet(ids);
    await database.blobs.bulkDelete(books.flatMap((book) => (book?.cover?.blobId ? [book.cover.blobId] : [])));
    const copyIds = await database.copies.where('bookId').anyOf(ids).primaryKeys();
    await deleteLoansOf(copyIds, database);
    await database.copies.bulkDelete(copyIds);
    await deleteBookQuotes(ids, database);
    await database.readings.bulkDelete(ids);
    await database.books.bulkDelete(ids);
  });
}
