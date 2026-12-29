import { describe, expect, it } from 'vitest';
import { genreFrom, mergeClues, type GenreClues } from './translate';

// Clues of real records of the BnF and Open Library (29 December 2026).

const cases = (rows: [string, GenreClues, string | undefined][]) => {
  for (const [title, clues, genre] of rows) expect(genreFrom(clues), title).toBe(genre);
};

describe('traduction des sources en genres', () => {
  it('lit le classement de la Bibliographie nationale française', () => {
    cases([
      ['Un roman', { bnf: ['803'], year: 2015 }, 'literature'],
      ['Un recueil de poèmes', { bnf: ['801'], year: 2015 }, 'literature'],
      ['Une bande dessinée', { bnf: ['805'], year: 2015 }, 'comics'],
      ['Un album', { bnf: ['809'], year: 2015 }, 'children'],
      ['Sapiens', { bnf: ['900'], dewey: ['909'] }, 'history'],
      ['Un livre de cuisine', { bnf: ['640'], dewey: ['641.5'] }, 'practical'],
      ['Psychologie', { bnf: ['150'] }, 'essay'],
      ['La Bible', { bnf: ['220'] }, 'religion'],
      ['Un manuel de tricot', { bnf: ['740'], dewey: ['746.432 041'] }, 'practical'],
      ['Rossini', { bnf: ['780'], dewey: ['782.109 2'] }, 'arts'],
    ]);
  });

  it('lit les codes employés avant 2002, terminés par une espace', () => {
    cases([
      ['Un roman', { bnf: ['83 '], audience: 'adult', year: 1984 }, 'literature'],
      ['La cuisine', { bnf: ['64 '], year: 1984 }, 'practical'],
      ['La prière', { bnf: ['2  '], year: 1984 }, 'religion'],
      ['La Seconde Guerre mondiale', { bnf: ['93 '], year: 1995 }, 'history'],
    ]);
  });

  it('distingue, sous l’ancien code des romans, les bandes dessinées et les livres pour la jeunesse', () => {
    cases([
      ['Lucky Luke', { bnf: ['823'], publishers: ['Dargaud'], audience: 'young', year: 1995 }, 'comics'],
      ['Claude Ponti', { bnf: ['823'], publishers: ['École des loisirs'], audience: 'young', year: 1995 }, 'children'],
      ['Le Club des Cinq', { bnf: ['83'], collections: ['Bibliothèque rose'], audience: 'adult', year: 1984 }, 'children'],
      // Casterman publishes both Martine and Tintin.
      ['Martine en voyage', { bnf: ['823'], publishers: ['Casterman'], audience: 'young', year: 1996 }, undefined],
      // Since 2007, a novel for the young under this code is a classic read at school.
      ['Le Cid', { bnf: ['803'], audience: 'young', year: 2012 }, 'literature'],
    ]);
  });

  it('fait passer le genre le plus précis avant les autres', () => {
    cases([
      ['Sapiens en bande dessinée', { bnf: ['900'], dewey: ['902.22'], forms: ['Bandes dessinées'] }, 'comics'],
      ['Le Trône de fer, en bande dessinée', { bnf: ['740'], dewey: ['741.597 3'], publishers: ['Soleil'] }, 'comics'],
      ['Petite histoire de France', { bnf: ['944'], forms: ['Ouvrages pour la jeunesse'], audience: 'young' }, 'children'],
      ['Une étude sur Le Petit Prince', { bnf: ['800'], dewey: ['843.912 (critique)'] }, 'essay'],
      ['Une biographie de saint', { bnf: ['920'], dewey: ['270.092'] }, 'religion'],
      ['Une biographie', { bnf: ['920'] }, 'essay'],
    ]);
  });

  it('reconnaît les policiers et la science-fiction à leur collection, puis à leurs sujets', () => {
    cases([
      ['Vargas', { bnf: ['803'], collections: ['J’ai lu / Policier'] }, 'crime'],
      ['Ellroy', { bnf: ['823'], collections: ['Rivages-noir'], year: 1995 }, 'crime'],
      ['Dune', { bnf: ['823'], collections: ['Ailleurs et demain'], year: 1995 }, 'sciFi'],
      ['Fondation', { bnf: ['803'], collections: ['Folio / Science-fiction'] }, 'sciFi'],
      ['Agatha Christie', { bnf: ['803'], subjects: ['Detective and mystery stories', 'Fiction, mystery & detective, general', 'Fiction'] }, 'crime'],
      ['Le Guin', { bnf: ['803'], subjects: ['Science fiction', 'Fantasy fiction', 'Detective and mystery stories'] }, 'sciFi'],
      // « Thriller » and « Murder » alone are not enough.
      ['Chanson douce', { bnf: ['803'], subjects: ['Fiction, thrillers', 'Murder', 'Nannies'] }, 'literature'],
      ['Continents noirs', { bnf: ['803'], collections: ['Continents noirs'] }, 'literature'],
    ]);
  });

  it('se contente des sujets, en français ou en anglais, à défaut de code', () => {
    cases([
      ['Google Books : roman', { subjects: ['Fiction'] }, 'literature'],
      ['Google Books : policier', { subjects: ['Fiction / Mystery & Detective / General'] }, 'crime'],
      ['Google Books : bande dessinée', { subjects: ['Comics & Graphic Novels'] }, 'comics'],
      ['Google Books : jeunesse', { subjects: ['Juvenile Fiction'] }, 'children'],
      ['Google Books : cuisine', { subjects: ['Cooking'] }, 'practical'],
      ['Google Books : essai', { subjects: ['Biography & Autobiography'] }, 'essay'],
      ['Open Library', { subjects: ['Cookery, French', 'Cuisine française'] }, 'practical'],
      ['Open Library : jeunesse', { dewey: ['[Fic]'] }, 'children'],
    ]);
  });

  it('néglige un mot isolé parmi les sujets de toutes les éditions d’une œuvre', () => {
    const others = Array.from({ length: 40 }, (_, index) => `Sujet ${index}`);
    cases([
      ['L’Étranger', { subjects: ['Fiction', 'Comics & graphic novels, literary', ...others] }, 'literature'],
      ['L’Étranger, Folio, 1971', { bnf: ['824'], collections: ['Folio'], year: 1971, subjects: ['Comics & graphic novels, literary', ...others] }, 'literature'],
      ['Le Seigneur des anneaux', { subjects: ['Fantasy fiction', 'Juvenile fiction', ...others] }, 'sciFi'],
    ]);
  });

  it('laisse l’ouvrage sans genre plutôt que de se tromper', () => {
    cases([
      ['Rien', {}, undefined],
      ['Un code inconnu', { bnf: ['413'] }, undefined],
      ['Informatique', { bnf: ['004'], dewey: ['005.1'] }, undefined],
      ['Des mots sans rapport', { subjects: ['Large type books', 'Paris (France)'] }, undefined],
      ['Deux genres à égalité', { subjects: ['Cooking', 'History'] }, undefined],
      ['Non-fiction', { subjects: ['Non-fiction'], forms: ['non fiction'] }, undefined],
    ]);
  });

  it('réunit les indices des sources', () => {
    expect(mergeClues([{ bnf: ['803'], audience: 'adult', year: 2001 }, undefined, { subjects: ['Fiction'], dewey: ['843'] }, { subjects: ['Roman'] }])).toEqual({
      bnf: ['803'],
      dewey: ['843'],
      subjects: ['Fiction', 'Roman'],
      audience: 'adult',
      year: 2001,
    });
  });
});
