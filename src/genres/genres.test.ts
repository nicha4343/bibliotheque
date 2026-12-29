import { describe, expect, it } from 'vitest';
import { newBook } from '../scan/session';
import { matchesGenre, type LibraryEntry } from '../library/filter';
import { fr } from '../textes/fr';
import { GENRES, genreOf } from './genres';

const entry = (genre?: string): LibraryEntry => ({ book: newBook({ title: 'Titre', authors: [], ...(genre ? { genre } : {}) }) }) as LibraryEntry;

describe('genres', () => {
  it('portent chacun un intitulé différent', () => {
    expect(Object.keys(fr.genres.names)).toEqual([...GENRES]);
    expect(new Set(Object.values(fr.genres.names)).size).toBe(GENRES.length);
  });

  it('rangent parmi les ouvrages sans genre celui dont le genre a quitté la liste', () => {
    expect(genreOf({ genre: 'crime' })).toBe('crime');
    expect(genreOf({ genre: 'western' })).toBeUndefined();
    expect(matchesGenre(entry('western'), 'none')).toBe(true);
  });

  it('filtrent la bibliothèque', () => {
    expect(matchesGenre(entry('crime'), 'all')).toBe(true);
    expect(matchesGenre(entry('crime'), 'crime')).toBe(true);
    expect(matchesGenre(entry('crime'), 'literature')).toBe(false);
    expect(matchesGenre(entry('crime'), 'none')).toBe(false);
    expect(matchesGenre(entry(), 'none')).toBe(true);
    expect(matchesGenre(entry(), 'crime')).toBe(false);
  });
});
