import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LibraryDatabase } from '../db/db';
import { newId } from '../db/ids';
import type { Book, Shelf } from '../db/schema';
import { createRoom, createShelf } from '../places/places';
import { newBook, newCopy } from '../scan/session';
import { lendCopy } from '../loans/loans';
import {
  addCopy,
  copiesContents,
  deleteBook,
  deleteCopies,
  moveCopies,
  moveCopy,
  removeCopy,
  setAutoCover,
  setUserCover,
  updateBook,
  updateReading,
} from './books';
import { addQuote, bookQuotes, deleteQuote, updateQuote } from './quotes';
import { addTag, removeTag, suggestTags, tagBooks, untagBooks, usedTags, withTag } from './tags';

let database: LibraryDatabase;
let shelf: Shelf;
let book: Book;

beforeEach(async () => {
  database = new LibraryDatabase(`test-${newId()}`);
  ({ shelf } = await createRoom('Salon', database));
  book = newBook({ isbn13: '9782070360420', title: 'La Peste', authors: ['Albert Camus'], publisher: 'Folio' });
  await database.books.add(book);
  await database.copies.add(newCopy(book.id, shelf.id));
});

afterEach(async () => {
  await database.delete();
});

describe('fiche ouvrage', () => {
  it('retire un champ facultatif laissé vide', async () => {
    await updateBook(book.id, { publisher: undefined, year: 1972 }, database);
    const updated = await database.books.get(book.id);
    expect(updated?.publisher).toBeUndefined();
    expect(updated?.year).toBe(1972);
  });

  it('remplace la couverture automatique par la photographie, sans laisser d’image orpheline', async () => {
    await setAutoCover(book.id, { provider: 'openLibrary', url: 'https://example.org/c.jpg', blob: new Blob(['auto']) }, database);
    await setUserCover(book.id, new Blob(['photo']), database);
    const updated = await database.books.get(book.id);
    expect(updated?.cover?.source).toBe('user');
    expect(await database.blobs.count()).toBe(1);
  });

  it('ajoute, déplace et retire des exemplaires, sauf le dernier', async () => {
    const other = await createShelf(shelf.roomId, undefined, database);
    await addCopy(book.id, other.id, database);
    const copies = await database.copies.where('bookId').equals(book.id).sortBy('addedAt');
    expect(copies).toHaveLength(2);
    await moveCopy(copies[0]?.id ?? '', other.id, database);
    expect((await database.copies.get(copies[0]?.id ?? ''))?.shelfId).toBe(other.id);
    expect(await removeCopy(copies[1]?.id ?? '', database)).toBe(true);
    expect(await removeCopy(copies[0]?.id ?? '', database)).toBe(false);
  });

  it('supprime la notice avec ses exemplaires, sa couverture, sa lecture et ses citations', async () => {
    await setUserCover(book.id, new Blob(['photo']), database);
    await addQuote(book.id, { photo: new Blob(['passage']) }, database);
    await updateReading(book.id, { status: 'read' }, database);
    await deleteBook(book.id, database);
    expect(await database.books.count()).toBe(0);
    expect(await database.readings.count()).toBe(0);
    expect(await database.copies.count()).toBe(0);
    expect(await database.quotes.count()).toBe(0);
    expect(await database.blobs.count()).toBe(0);
  });

  it('enregistre le statut, la note et l’avis à part de la notice', async () => {
    expect(await database.readings.get(book.id)).toBeUndefined();
    await updateReading(book.id, { rating: 4 }, database);
    await updateReading(book.id, { review: 'D’une force intacte.' }, database);
    expect(await database.readings.get(book.id)).toMatchObject({ status: 'toread', rating: 4, review: 'D’une force intacte.' });
    await updateReading(book.id, { status: 'read' }, database);
    expect(await database.readings.get(book.id)).toMatchObject({ status: 'read', rating: 4, review: 'D’une force intacte.' });
    expect(await database.books.get(book.id)).toEqual(book);
  });
});

describe('étiquettes', () => {
  it('n’ajoute pas deux fois la même étiquette, quels que soient la casse et les accents', () => {
    expect(withTag(['Abîmé'], 'abime')).toEqual(['Abîmé']);
    expect(withTag(['Abîmé'], '  Format   poche ')).toEqual(['Abîmé', 'Format poche']);
    expect(withTag(['Abîmé'], '   ')).toEqual(['Abîmé']);
  });

  it('propose les étiquettes usuelles puis celles déjà employées, sauf celles de l’ouvrage', () => {
    const usual = ['Dédicacé', 'Cadeau', 'À relire'];
    expect(suggestTags(['cadeau'], usual, ['Cadeau', 'Polar'], '')).toEqual(['Dédicacé', 'À relire', 'Polar']);
    expect(suggestTags([], usual, ['Polar'], 'dedi')).toEqual(['Dédicacé']);
    expect(suggestTags([], usual, ['Polar'], 'R')).toEqual(['À relire', 'Polar']);
  });

  it('ajoute et retire les étiquettes d’un ouvrage ; la liste des étiquettes employées s’en déduit', async () => {
    await addTag(book.id, 'Format poche', database);
    await addTag(book.id, 'Dédicacé', database);
    await addTag(book.id, 'dédicacé', database);
    expect((await database.books.get(book.id))?.tags).toEqual(['Format poche', 'Dédicacé']);
    expect(await usedTags(database)).toEqual(['Dédicacé', 'Format poche']);
    await removeTag(book.id, 'Format poche', database);
    expect((await database.books.get(book.id))?.tags).toEqual(['Dédicacé']);
    expect(await usedTags(database)).toEqual(['Dédicacé']);
  });
});

describe('citations', () => {
  it('ajoute une citation photographiée, en modifie le texte puis la supprime avec sa photographie', async () => {
    const quote = await addQuote(book.id, { photo: new Blob(['passage']) }, database);
    expect(quote.text).toBe('');
    expect(await database.blobs.count()).toBe(1);
    await updateQuote(quote.id, '  Aujourd’hui, maman est morte. ', database);
    await addQuote(book.id, { text: 'Il faut imaginer Sisyphe heureux.' }, database);
    const quotes = await bookQuotes(book.id, database);
    expect(quotes.map((item) => item.text).sort()).toEqual(['Aujourd’hui, maman est morte.', 'Il faut imaginer Sisyphe heureux.']);
    await deleteQuote(quote.id, database);
    expect(await database.quotes.count()).toBe(1);
    expect(await database.blobs.count()).toBe(0);
  });
});

describe('sélection de plusieurs exemplaires', () => {
  async function addBook(title: string, shelfId = shelf.id): Promise<Book> {
    const added = newBook({ title, authors: ['Albert Camus'] });
    await database.books.add(added);
    await database.copies.add(newCopy(added.id, shelfId));
    return added;
  }

  it('donne une étiquette à plusieurs ouvrages, sauf à ceux qui l’ont déjà, et l’annule', async () => {
    const etranger = await addBook('L’Étranger');
    await addTag(etranger.id, 'dédicacé', database);
    const tagged = await tagBooks([book.id, etranger.id, book.id], ' Dédicacé ', database);
    expect(tagged).toEqual([book.id]);
    expect((await database.books.get(book.id))?.tags).toEqual(['Dédicacé']);
    expect((await database.books.get(etranger.id))?.tags).toEqual(['dédicacé']);

    await untagBooks(tagged, 'Dédicacé', database);
    expect((await database.books.get(book.id))?.tags).toEqual([]);
    expect((await database.books.get(etranger.id))?.tags).toEqual(['dédicacé']);
  });

  it('déplace plusieurs exemplaires vers une autre étagère, leur position oubliée', async () => {
    const other = await createShelf(shelf.roomId, undefined, database);
    await addBook('L’Étranger');
    const copies = await database.copies.toArray();
    await database.copies.update(copies[0]?.id ?? '', { position: 1 });
    expect(await moveCopies(copies.map((copy) => copy.id), other.id, database)).toBe(2);
    const moved = await database.copies.toArray();
    expect(moved.map((copy) => copy.shelfId)).toEqual([other.id, other.id]);
    expect(moved.every((copy) => copy.position === undefined)).toBe(true);
    expect(await moveCopies([moved[0]?.id ?? ''], other.id, database)).toBe(0);
  });

  it('supprime plusieurs exemplaires : la notice part avec son dernier, reste si elle en a un ailleurs', async () => {
    const other = await createShelf(shelf.roomId, undefined, database);
    const etranger = await addBook('L’Étranger');
    await addCopy(etranger.id, other.id, database);
    const here = await database.copies.where('shelfId').equals(shelf.id).toArray();
    await lendCopy(here[0]?.id ?? '', 'Sam', '2w', database);
    const ids = here.map((copy) => copy.id);

    expect(await copiesContents(ids, database)).toEqual({ copies: 2, books: 1, kept: 1, lent: 1 });
    await deleteCopies(ids, database);
    expect((await database.books.toArray()).map((left) => left.title)).toEqual(['L’Étranger']);
    expect((await database.copies.toArray()).map((copy) => copy.shelfId)).toEqual([other.id]);
    expect(await database.loans.count()).toBe(0);
  });
});
