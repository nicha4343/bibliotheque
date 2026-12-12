import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { fr } from '../textes/fr';
import { TrashIcon, WarningIcon } from './icons';
import { Sheet } from './Sheet';

interface DangerSheetProps {
  title: string;
  /** « Attention : la pièce « Séjour » contient 3 exemplaires. » */
  headline: string;
  /** « Tous seront supprimés définitivement, sans annulation possible. » */
  final: string;
  /** What goes with them: books leaving the library, loans erased… */
  details: readonly string[];
  /** Under the red box: how to keep the books instead. */
  children?: ComponentChildren;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * A deletion that takes books with it (lot 14): a warning framed in red, then « Supprimer
 * définitivement », active only once « Je comprends que cette suppression est définitive » is ticked.
 */
export function DangerSheet({ title, headline, final, details, children, onConfirm, onClose }: DangerSheetProps) {
  const [understood, setUnderstood] = useState(false);
  const texts = fr.places.full;
  return (
    <Sheet title={title} onClose={onClose}>
      <div class="danger-box">
        <p class="danger-box__headline">
          <WarningIcon size={24} />
          <span>{headline}</span>
        </p>
        <p class="danger-box__final">{final}</p>
        {details.length > 0 && (
          <ul class="danger-box__list">
            {details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
      </div>
      {children}
      <label class="danger-check">
        <input
          type="checkbox"
          class="danger-check__box"
          checked={understood}
          onChange={(event) => {
            setUnderstood(event.currentTarget.checked);
          }}
        />
        {texts.understood}
      </label>
      <div class="sheet__actions">
        <button type="button" class="button button--danger-solid button--large" disabled={!understood} onClick={onConfirm}>
          <TrashIcon size={18} />
          {texts.confirm}
        </button>
        <button type="button" class="button button--secondary button--large" onClick={onClose}>
          {fr.common.cancel}
        </button>
      </div>
    </Sheet>
  );
}
