import { describe, expect, it } from 'vitest';
import type { Book } from '../db/schema';
import { toEntries } from './filter';
import { authorKey, sortEntries } from './order';

const family = (name: string) => authorKey(name).family;

describe('nom de famille d’un auteur', () => {
  it('retient le dernier mot, ou le nom entier d’un auteur à un seul nom', () => {
    expect(authorKey('Albert Camus')).toEqual({ family: 'camus', given: 'albert' });
    expect(authorKey('J. R. R. Tolkien')).toEqual({ family: 'tolkien', given: 'jrr' });
    expect(authorKey('Hergé')).toEqual({ family: 'herge', given: '' });
    expect(family('Jean-Patrick Manchette')).toBe('manchette');
    expect(family('Arturo Pérez-Reverte')).toBe('perez reverte');
  });

  it('ignore les particules et garde les articles', () => {
    expect(family('Simone de Beauvoir')).toBe('beauvoir');
    expect(family('Jean d’Ormesson')).toBe('ormesson');
    expect(family("Jean d'Ormesson")).toBe('ormesson');
    expect(family('Antoine de Saint-Exupéry')).toBe('saint exupery');
    expect(family('Antoine de Saint Exupéry')).toBe('saint exupery');
    expect(family('Madame de La Fayette')).toBe('la fayette');
    expect(family('Jean de La Fontaine')).toBe('la fontaine');
    expect(family('Ursula K. Le Guin')).toBe('le guin');
    expect(family('John le Carré')).toBe('le carre');
    expect(family('Daphné du Maurier')).toBe('du maurier');
    expect(family('Madeleine L’Engle')).toBe('l engle');
  });

  it('garde une particule écrite avec une majuscule', () => {
    expect(family('Erri De Luca')).toBe('de luca');
    expect(family('Jean Van Hamme')).toBe('van hamme');
    expect(family('John Dos Passos')).toBe('dos passos');
    expect(family('Gabriele D’Annunzio')).toBe('d annunzio');
    expect(family('HONORÉ DE BALZAC')).toBe('balzac');
    expect(family('JEAN D’ORMESSON')).toBe('ormesson');
  });

  it('reconnaît les noms composés, sans les confondre avec un prénom', () => {
    expect(family('Gabriel García Márquez')).toBe('garcia marquez');
    expect(family('Mario Vargas Llosa')).toBe('vargas llosa');
    expect(family('Tahar Ben Jelloun')).toBe('ben jelloun');
    expect(family('Pierre Mac Orlan')).toBe('mac orlan');
    expect(family('Ben Aaronovitch')).toBe('aaronovitch');
    expect(family('Le Corbusier')).toBe('le corbusier');
  });

  it('lit un nom inversé, une génération ou des dates', () => {
    expect(authorKey('Camus, Albert')).toEqual({ family: 'camus', given: 'albert' });
    expect(authorKey('Rowling J. K.')).toEqual({ family: 'rowling', given: 'jk' });
    expect(family('Kurt Vonnegut Jr.')).toBe('vonnegut');
    expect(family('Alexandre Dumas fils')).toBe('dumas');
    expect(family('Victor Hugo (1802-1885)')).toBe('hugo');
    expect(authorKey('')).toEqual({ family: '', given: '' });
  });

  it('classe un pape ou un roi à son nom, non à son numéro', () => {
    expect(authorKey('Benoît XVI')).toEqual({ family: 'benoit', given: 'xvi' });
    expect(authorKey('Jean-Paul II')).toEqual({ family: 'jean paul', given: 'ii' });
    expect(family('Pie XII')).toBe('pie');
    expect(family('Pie X')).toBe('pie');
    expect(family('Louis XVIII')).toBe('louis');
    expect(authorKey('Martin Luther King III')).toEqual({ family: 'king', given: 'martinluther' });
    expect(family('Xi Jinping')).toBe('jinping');
    expect(family('Jet Li')).toBe('li');
  });
});

describe('classement de la bibliothèque', () => {
  const book = (id: string, title: string, authors: string[]): Book => ({ id, title, authors, tags: [], createdAt: 0, updatedAt: 0 });
  const entries = toEntries(
    [
      book('sans', 'Anonyme', []),
      book('peste', 'La Peste', ['Albert Camus']),
      book('sexe', 'Le Deuxième Sexe', ['Simone de Beauvoir']),
      book('etranger', 'L’Étranger', ['Albert Camus']),
      book('guin', 'La Main gauche de la nuit', ['Ursula K. Le Guin']),
      book('marcel', 'Le Premier Venu', ['Marcel Camus']),
      book('arsene', 'Arsène Lupin', ['Maurice Leblanc']),
      book('potter', 'La Coupe de feu', ['J.K. Rowling']),
      book('ecole', 'L’École des sorciers', ['J. K. Rowling', 'Jean-François Ménard']),
    ],
    [],
  );
  const ids = (order: 'title' | 'author') => sortEntries(entries, order).map((entry) => entry.book.id);

  it('suit le titre, sans tenir compte de l’article', () => {
    expect(ids('title')).toEqual(['sans', 'arsene', 'potter', 'sexe', 'ecole', 'etranger', 'guin', 'peste', 'marcel']);
  });

  it('suit le nom de famille, le prénom, puis le titre ; les ouvrages sans auteur viennent à la fin', () => {
    expect(ids('author')).toEqual(['sexe', 'etranger', 'peste', 'marcel', 'guin', 'arsene', 'potter', 'ecole', 'sans']);
  });
});
