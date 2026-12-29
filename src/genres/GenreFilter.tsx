import { useState } from 'preact/hooks';
import { ChevronDownIcon } from '../components/icons';
import { Sheet } from '../components/Sheet';
import type { GenreFilter as GenreValue, LibraryEntry } from '../library/filter';
import { formatNumber, fr } from '../textes/fr';
import { genreOf, GENRES } from './genres';

const labelOf = (value: GenreValue): string =>
  value === 'all' ? fr.genres.all : value === 'none' ? fr.genres.none : fr.genres.names[value];

interface GenreFilterProps {
  /** Every book of the library or of the shared place: only their genres are offered. */
  entries: readonly LibraryEntry[];
  value: GenreValue;
  onChange: (value: GenreValue) => void;
  /** Books shown for this genre, with the search, the place and the reading status chosen. */
  countOf: (value: GenreValue) => number;
}

/** « Genre », above the list: a chip opening the list of the genres; nothing while no book has a genre. */
export function GenreFilter({ entries, value, onChange, countOf }: GenreFilterProps) {
  const [choosing, setChoosing] = useState(false);
  const present = new Set(entries.map((entry) => genreOf(entry.book) ?? 'none'));
  const genres = GENRES.filter((genre) => present.has(genre) || genre === value);
  if (genres.length === 0 && value === 'all') return null;
  const options: GenreValue[] = ['all', ...genres];
  if (present.has('none') || value === 'none') options.push('none');
  const close = () => {
    setChoosing(false);
  };

  return (
    <>
      <button
        type="button"
        class="chip chip--genre"
        aria-haspopup="dialog"
        aria-pressed={value !== 'all'}
        aria-label={fr.genres.named(labelOf(value))}
        onClick={() => {
          setChoosing(true);
        }}
      >
        {value === 'all' ? fr.genres.label : labelOf(value)}
        <ChevronDownIcon size={16} />
      </button>
      {choosing && (
        <Sheet title={fr.genres.label} onClose={close}>
          <div class="option-list">
            {options.map((option) => (
              <button
                key={option}
                type="button"
                class="option-list__item"
                aria-pressed={option === value}
                onClick={() => {
                  onChange(option);
                  close();
                }}
              >
                <span class="radio" aria-hidden="true" />
                <span class="option-list__label">{labelOf(option)}</span>
                <span class="option-list__count">{formatNumber(countOf(option))}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
