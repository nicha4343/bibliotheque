import { useState } from 'preact/hooks';
import { PencilIcon } from '../components/icons';
import { Sheet } from '../components/Sheet';
import { fr } from '../textes/fr';
import { GENRES, type Genre } from './genres';

interface GenreButtonProps {
  value: Genre | undefined;
  onChange: (genre: Genre | undefined) => void;
}

/** On the sheet of a book: its genre, or « Choisir un genre » while it has none; opens the list of the genres. */
export function GenreButton({ value, onChange }: GenreButtonProps) {
  const [choosing, setChoosing] = useState(false);
  const close = () => {
    setChoosing(false);
  };

  return (
    <>
      <button
        type="button"
        class="text-button book__genre"
        aria-haspopup="dialog"
        onClick={() => {
          setChoosing(true);
        }}
      >
        {value ? fr.genres.named(fr.genres.names[value]) : fr.genres.choose}
        <PencilIcon size={16} />
      </button>
      {choosing && (
        <Sheet title={fr.genres.label} onClose={close}>
          <div class="option-list">
            {[...GENRES, undefined].map((genre) => (
              <button
                key={genre ?? 'none'}
                type="button"
                class="option-list__item"
                aria-pressed={genre === value}
                onClick={() => {
                  onChange(genre);
                  close();
                }}
              >
                <span class="radio" aria-hidden="true" />
                <span class="option-list__label">{genre ? fr.genres.names[genre] : fr.genres.none}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
