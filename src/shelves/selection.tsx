import { useRef, useState } from 'preact/hooks';
import type { CopiesContents } from '../books/books';
import { cleanTag, suggestTags, usedTags } from '../books/tags';
import { DangerSheet } from '../components/DangerSheet';
import { CloseIcon, MoveIcon, PlusIcon, TagIcon, TrashIcon } from '../components/icons';
import { Sheet } from '../components/Sheet';
import type { Id } from '../db/schema';
import { useLiveQuery } from '../db/useLiveQuery';
import { fr } from '../textes/fr';

// Lot 17: several books of a shelf selected, then tagged, moved or deleted together.

/** Half a second without moving: a long press, as on the phone's own lists. */
const LONG_PRESS_MS = 500;
/** A finger that moves farther is scrolling, not pressing. */
const SLOP_PX = 10;

interface Press {
  x: number;
  y: number;
  timer: number;
}

/**
 * Long press on the books of a shelf. `props(id)` goes on each row or spine; `swallowClick()` tells the
 * click that ends a long press, which must neither open the book nor toggle it again. The phone's own
 * menu for links (« Ouvrir dans un nouvel onglet ») is refused.
 */
export function useLongPress(onLongPress: (id: Id) => void) {
  const press = useRef<Press | undefined>(undefined);
  const fired = useRef(false);

  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = undefined;
  };

  return {
    swallowClick: () => {
      const swallow = fired.current;
      fired.current = false;
      return swallow;
    },
    props: (id: Id) => ({
      onPointerDown: (event: PointerEvent) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        cancel();
        fired.current = false;
        const timer = window.setTimeout(() => {
          press.current = undefined;
          fired.current = true;
          onLongPress(id);
        }, LONG_PRESS_MS);
        press.current = { x: event.clientX, y: event.clientY, timer };
      },
      onPointerMove: (event: PointerEvent) => {
        const start = press.current;
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLOP_PX) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (event: Event) => {
        event.preventDefault();
      },
    }),
  };
}

interface SelectionBarProps {
  count: number;
  total: number;
  onAll: () => void;
  onNone: () => void;
  onQuit: () => void;
  onTag: () => void;
  onMove: () => void;
  onDelete: () => void;
}

/** Kept in view at the bottom of the shelf while selecting: how many, and what to do with them. */
export function SelectionBar({ count, total, onAll, onNone, onQuit, onTag, onMove, onDelete }: SelectionBarProps) {
  const none = count === 0;
  return (
    <div class="sticky-footer selection-bar">
      <div class="selection-bar__head">
        <button type="button" class="icon-button" aria-label={fr.selection.quit} onClick={onQuit}>
          <CloseIcon size={22} />
        </button>
        <p class="selection-bar__count" aria-live="polite">
          {fr.selection.count(count)}
        </p>
        <button type="button" class="text-button" onClick={count === total ? onNone : onAll}>
          {count === total ? fr.selection.none : fr.selection.all}
        </button>
      </div>
      <div class="selection-bar__actions">
        <button type="button" class="selection-bar__action" disabled={none} onClick={onTag}>
          <TagIcon size={22} />
          {fr.selection.tag}
        </button>
        <button type="button" class="selection-bar__action" disabled={none} onClick={onMove}>
          <MoveIcon size={22} />
          {fr.selection.move}
        </button>
        <button type="button" class="selection-bar__action selection-bar__action--danger" disabled={none} onClick={onDelete}>
          <TrashIcon size={22} />
          {fr.selection.delete}
        </button>
      </div>
    </div>
  );
}

interface TagSheetProps {
  /** Books selected (two copies of one book count once). */
  books: number;
  onApply: (tag: string) => void;
  onClose: () => void;
}

/** « Étiquette pour 3 ouvrages »: a suggestion or a new tag, given to every book selected. */
export function TagSelectionSheet({ books, onApply, onClose }: TagSheetProps) {
  const used = useLiveQuery<string[]>(() => usedTags(), [], []);
  const [draft, setDraft] = useState('');
  const tag = cleanTag(draft);
  const suggestions = suggestTags([], fr.book.usualTags, used, draft);

  return (
    <Sheet title={fr.selection.tagTitle(books)} onClose={onClose}>
      <form
        class="sheet__form"
        onSubmit={(event) => {
          event.preventDefault();
          if (tag) onApply(tag);
        }}
      >
        <div class="field">
          <label class="field__label" for="selection-tag">
            {fr.selection.tagLabel}
          </label>
          <input
            id="selection-tag"
            class="field__input"
            type="text"
            value={draft}
            placeholder={fr.book.tagPlaceholder}
            autocomplete="off"
            enterKeyHint="done"
            onInput={(event) => {
              setDraft(event.currentTarget.value);
            }}
          />
        </div>
        {suggestions.length > 0 && (
          <div class="chips chips--wrap" role="group" aria-label={fr.book.tagSuggestions}>
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                class="chip chip--large"
                aria-pressed={suggestion === tag}
                onClick={() => {
                  setDraft(suggestion);
                }}
              >
                {suggestion !== tag && <PlusIcon size={16} />}
                {suggestion}
              </button>
            ))}
          </div>
        )}
        <p class="sheet__hint">{fr.selection.tagHint}</p>
        <div class="sheet__actions">
          <button type="submit" class="button button--primary button--large" disabled={!tag}>
            <TagIcon size={18} />
            {tag ? fr.selection.tagConfirm(tag, books) : fr.selection.tag}
          </button>
          <button type="button" class="button button--secondary button--large" onClick={onClose}>
            {fr.common.cancel}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

interface DeleteSheetProps {
  contents: CopiesContents;
  onConfirm: () => void;
  onClose: () => void;
}

/** The copies selected, deleted after the warning of lot 14: books leaving the library, loans erased. */
export function DeleteSelectionSheet({ contents, onConfirm, onClose }: DeleteSheetProps) {
  const texts = fr.places.full;
  const { copies, books, kept, lent } = contents;
  const details = [books > 0 && texts.books(books), kept > 0 && texts.kept(kept), lent > 0 && texts.lent(lent)].filter(
    (detail) => typeof detail === 'string',
  );
  return (
    <DangerSheet
      title={fr.selection.deleteTitle(copies)}
      headline={fr.selection.deleteHeadline(copies)}
      final={texts.final(copies)}
      details={details}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
