import { fr } from '../textes/fr';
import { rememberSortOrder, type SortOrder } from './order';

const ORDERS: { id: SortOrder; label: string }[] = [
  { id: 'title', label: fr.library.sortTitle },
  { id: 'author', label: fr.library.sortAuthor },
];

/** « Classer par : Titre, Auteur », above the list of the library and of a shared place; kept on this device. */
export function SortChoice({ value, onChange }: { value: SortOrder; onChange: (order: SortOrder) => void }) {
  return (
    <div class="sort-choice" role="group" aria-labelledby="sort-choice-label">
      <span class="sort-choice__label" id="sort-choice-label">
        {fr.library.sort}
      </span>
      {ORDERS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          class="chip"
          aria-pressed={value === id}
          onClick={() => {
            rememberSortOrder(id);
            onChange(id);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
