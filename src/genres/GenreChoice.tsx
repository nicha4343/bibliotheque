import { fr } from '../textes/fr';
import { GENRES, type Genre } from './genres';

interface GenreChoiceProps {
  /** Distinguishes the field from another one on the page. */
  id: string;
  value: Genre | undefined;
  onChange: (genre: Genre | undefined) => void;
}

/** « Genre », in the forms of a book: one chip per genre, « Sans genre » last. */
export function GenreChoice({ id, value, onChange }: GenreChoiceProps) {
  return (
    <div class="field" role="group" aria-labelledby={id}>
      <span class="field__label" id={id}>
        {fr.genres.label}
      </span>
      <div class="chips chips--wrap">
        {[...GENRES, undefined].map((genre) => (
          <button
            key={genre ?? 'none'}
            type="button"
            class="chip chip--large"
            aria-pressed={value === genre}
            onClick={() => {
              onChange(genre);
            }}
          >
            {genre ? fr.genres.names[genre] : fr.genres.none}
          </button>
        ))}
      </div>
    </div>
  );
}
