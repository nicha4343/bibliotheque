import { useEffect, useRef, useState } from 'preact/hooks';
import { BackAnchor } from '../components/BackLink';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { MoveIcon, PencilIcon, PlusIcon, QrIcon, ShareIcon, TrashIcon, WarningIcon } from '../components/icons';
import { Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { db } from '../db/db';
import type { Id, Room, Shelf, Site } from '../db/schema';
import { useLiveQuery } from '../db/useLiveQuery';
import {
  createRoom,
  createShelf,
  deleteRoom,
  deleteShelf,
  deleteSite,
  isEmptyPlace,
  loadPlaces,
  noteCreatedShelf,
  placeContents,
  rememberShownSite,
  renameRoom,
  renameShelf,
  renameSite,
  shownSiteOf,
  type PlaceContents,
  type PlaceIndex,
} from '../places/places';
import { MoveRoomSheet, MoveShelfSheet, type Moved } from '../places/MoveSheet';
import { NewSiteSheet, SiteChips } from '../places/SiteChips';
import { routeHref } from '../router';
import { fr } from '../textes/fr';

interface PlacesData {
  places: PlaceIndex;
  /** Copies and items to complete per shelf. */
  usage: Map<Id, number>;
}

async function loadData(): Promise<PlacesData> {
  const [places, copies, pending] = await Promise.all([loadPlaces(), db.copies.toArray(), db.pendingItems.toArray()]);
  const usage = new Map<Id, number>();
  for (const { shelfId } of [...copies, ...pending]) usage.set(shelfId, (usage.get(shelfId) ?? 0) + 1);
  return { places, usage };
}

type Target = { kind: 'site'; site: Site } | { kind: 'room'; room: Room } | { kind: 'shelf'; shelf: Shelf };
/** A room moves to another place, a shelf to another room. */
type MoveTarget = { kind: 'room'; room: Room } | { kind: 'shelf'; shelf: Shelf };
type Dialog =
  | { action: 'rename'; target: Target }
  | { action: 'move'; target: MoveTarget }
  | { action: 'delete'; target: Target; contents: PlaceContents }
  | { action: 'newSite' };

/** Copies and items to complete on a room's shelves, or on a shelf. */
function usageOf(target: MoveTarget, data: PlacesData): number {
  const shelves = target.kind === 'shelf' ? [target.shelf] : (data.places.shelvesByRoom.get(target.room.id) ?? []);
  return shelves.reduce((sum, shelf) => sum + (data.usage.get(shelf.id) ?? 0), 0);
}

const nameOf = (target: Target) =>
  target.kind === 'site' ? target.site.name : target.kind === 'room' ? target.room.name : target.shelf.name;

const idOf = (target: Target) => (target.kind === 'site' ? target.site.id : target.kind === 'room' ? target.room.id : target.shelf.id);

const DELETE_TEXTS = {
  site: { title: fr.sites.deleteTitle, text: fr.sites.deleteText },
  room: { title: fr.places.deleteRoomTitle, text: fr.places.deleteRoomText },
  shelf: { title: fr.places.deleteShelfTitle, text: fr.places.deleteShelfText },
};

/**
 * Places, rooms and shelves: create, rename, move (a room to another place, a shelf to another room),
 * delete (with their books, after a warning); with several places, one at a time.
 */
export function PlacesScreen() {
  const data = useLiveQuery<PlacesData | undefined>(() => loadData(), [], undefined);
  const [dialog, setDialog] = useState<Dialog>();
  const [draft, setDraft] = useState('');
  const [siteId, setSiteId] = useState<Id>();
  // The room or shelf just moved: pointed out where it now is, and a sentence says where.
  const [moved, setMoved] = useState<Moved>();
  const shownMove = useRef<Id | undefined>(undefined);
  const places = data?.places;
  const site = places && (places.sites.find((s) => s.id === siteId) ?? shownSiteOf(places));
  const rooms = (site && places.roomsBySite.get(site.id)) ?? [];

  // Brought into view once it appears in its new place (the list reloads after the move).
  useEffect(() => {
    if (!moved || shownMove.current === moved.id) return;
    const element = document.getElementById(`place-${moved.id}`);
    if (!element) return;
    shownMove.current = moved.id;
    element.scrollIntoView({ block: 'center' });
  }, [moved, data]);

  const open = (next: Dialog) => {
    setMoved(undefined);
    shownMove.current = undefined;
    setDialog(next);
  };

  const close = () => {
    setDialog(undefined);
  };

  const show = (chosen: Site) => {
    rememberShownSite(chosen.id);
    setSiteId(chosen.id);
  };

  // The place where it now is is shown (a new place appears once the list reloads).
  const onMoved = (done: Moved) => {
    close();
    rememberShownSite(done.siteId);
    setSiteId(done.siteId);
    setMoved(done);
  };

  // What the deletion takes with it is counted first: an empty one asks once, a full one warns.
  const askDelete = async (target: Target) => {
    const contents = await placeContents(target.kind, idOf(target));
    open({ action: 'delete', target, contents });
  };

  const remove = async (target: Target) => {
    close();
    if (target.kind === 'site') await deleteSite(target.site.id);
    else if (target.kind === 'room') await deleteRoom(target.room.id);
    else await deleteShelf(target.shelf.id);
  };

  // « Étagères » points out the shelf created here when the user comes back to it.
  const addShelf = async (roomId: Id) => {
    const shelf = await createShelf(roomId);
    noteCreatedShelf(shelf.id);
  };

  const addRoom = async (event: Event) => {
    event.preventDefault();
    if (!draft.trim()) return;
    const { shelf } = await createRoom(draft, db, site?.id);
    noteCreatedShelf(shelf.id);
    setDraft('');
  };

  return (
    <Screen title={fr.places.screenTitle}>
      <div class="back-bar">
        <BackAnchor href={routeHref('settings')} label={fr.places.back} />
        <a class="text-button" href={routeHref('labels')}>
          <QrIcon size={18} />
          {fr.settings.labels}
        </a>
      </div>
      <p class="screen__intro">{fr.places.intro}</p>

      {places && site && (
        <SiteChips
          places={places}
          shown={site}
          onShow={show}
          onAdd={() => {
            open({ action: 'newSite' });
          }}
        />
      )}
      <p class="status-line" role="status">
        {moved?.message}
      </p>
      {places?.severalSites && site && (
        <div class="place-site">
          <button
            type="button"
            class="text-button"
            onClick={() => {
              open({ action: 'rename', target: { kind: 'site', site } });
            }}
          >
            <PencilIcon size={16} />
            {fr.sites.rename(site.name)}
          </button>
          {!site.share && (
            <button
              type="button"
              class="icon-button place__delete"
              aria-label={fr.sites.delete(site.name)}
              onClick={() => void askDelete({ kind: 'site', site })}
            >
              <TrashIcon size={18} />
            </button>
          )}
        </div>
      )}
      {places?.severalSites && site && (
        <div class="place-site">
          <a class="text-button" href={routeHref('sharing', site.id)}>
            <ShareIcon size={16} />
            {site.share ? fr.sharing.title : fr.sharing.placesLink(site.name)}
          </a>
        </div>
      )}

      {places && rooms.length === 0 && <p class="screen__intro">{places.severalSites ? fr.sites.noRooms : fr.places.noRooms}</p>}

      {data &&
        rooms.map((room) => {
          const shelves = data.places.shelvesByRoom.get(room.id) ?? [];
          return (
            <section
              key={room.id}
              id={`place-${room.id}`}
              class={moved?.id === room.id ? 'section place--moved' : 'section'}
              aria-label={room.name}
            >
              <div class="place-room">
                <button
                  type="button"
                  class="place-room__name"
                  aria-label={fr.places.rename(room.name)}
                  onClick={() => {
                    open({ action: 'rename', target: { kind: 'room', room } });
                  }}
                >
                  {room.name}
                  <PencilIcon size={16} />
                </button>
                <button
                  type="button"
                  class="text-button place__move"
                  aria-label={fr.move.room(room.name)}
                  onClick={() => {
                    open({ action: 'move', target: { kind: 'room', room } });
                  }}
                >
                  <MoveIcon size={18} />
                  {fr.move.button}
                </button>
                <button
                  type="button"
                  class="icon-button place__delete"
                  aria-label={fr.places.deleteRoom(room.name)}
                  onClick={() => void askDelete({ kind: 'room', room })}
                >
                  <TrashIcon size={18} />
                </button>
              </div>
              <ul class="card place-list">
                {shelves.map((shelf) => {
                  const used = data.usage.get(shelf.id) ?? 0;
                  return (
                    <li
                      key={shelf.id}
                      id={`place-${shelf.id}`}
                      class={moved?.id === shelf.id ? 'place-shelf place--moved' : 'place-shelf'}
                    >
                      <button
                        type="button"
                        class="place-shelf__name"
                        aria-label={fr.places.rename(shelf.name)}
                        onClick={() => {
                          open({ action: 'rename', target: { kind: 'shelf', shelf } });
                        }}
                      >
                        <span>{shelf.name}</span>
                        <span class="place-shelf__count">{fr.places.copies(used)}</span>
                      </button>
                      <button
                        type="button"
                        class="text-button place__move"
                        aria-label={fr.move.shelf(shelf.name)}
                        onClick={() => {
                          open({ action: 'move', target: { kind: 'shelf', shelf } });
                        }}
                      >
                        <MoveIcon size={18} />
                        {fr.move.button}
                      </button>
                      <button
                        type="button"
                        class="icon-button place__delete"
                        aria-label={fr.places.deleteShelf(shelf.name)}
                        onClick={() => void askDelete({ kind: 'shelf', shelf })}
                      >
                        <TrashIcon size={18} />
                      </button>
                    </li>
                  );
                })}
                <li class="place-shelf">
                  <button type="button" class="place-shelf__add" onClick={() => void addShelf(room.id)}>
                    <PlusIcon size={18} />
                    {fr.places.newShelf}
                  </button>
                </li>
              </ul>
            </section>
          );
        })}

      <form class="inline-form" onSubmit={(event) => void addRoom(event)}>
        <div class="field inline-form__field">
          <label class="field__label" for="places-new-room">
            {places?.severalSites && site ? fr.sites.newRoomIn(site.name) : fr.places.newRoomLabel}
          </label>
          <input
            id="places-new-room"
            class="field__input"
            type="text"
            value={draft}
            placeholder={fr.places.newRoomPlaceholder}
            autocomplete="off"
            enterKeyHint="done"
            onInput={(event) => {
              setDraft(event.currentTarget.value);
            }}
          />
        </div>
        <button type="submit" class="button button--primary" disabled={!draft.trim()}>
          {fr.common.create}
        </button>
      </form>

      {places && !places.severalSites && (
        <section class="section place-sites" aria-label={fr.sites.newSite}>
          <p class="screen__intro">{fr.sites.oneSiteIntro}</p>
          <button
            type="button"
            class="text-button text-button--soft place-sites__add"
            onClick={() => {
              open({ action: 'newSite' });
            }}
          >
            <PlusIcon size={18} />
            {fr.sites.newSite}
          </button>
        </section>
      )}

      {dialog?.action === 'newSite' && places && (
        <NewSiteSheet
          places={places}
          onCreated={(created) => {
            close();
            show(created);
          }}
          onClose={close}
        />
      )}
      {dialog?.action === 'rename' && <RenameSheet target={dialog.target} onClose={close} />}
      {dialog?.action === 'move' &&
        data &&
        (dialog.target.kind === 'room' ? (
          <MoveRoomSheet places={data.places} room={dialog.target.room} copies={usageOf(dialog.target, data)} onMoved={onMoved} onClose={close} />
        ) : (
          <MoveShelfSheet
            places={data.places}
            shelf={dialog.target.shelf}
            copies={usageOf(dialog.target, data)}
            onMoved={onMoved}
            onClose={close}
          />
        ))}
      {dialog?.action === 'delete' && places && (
        <DeleteSheet
          target={dialog.target}
          contents={dialog.contents}
          severalSites={places.severalSites}
          onConfirm={() => void remove(dialog.target)}
          onMove={(target) => {
            open({ action: 'move', target });
          }}
          onClose={close}
        />
      )}
    </Screen>
  );
}

interface DeleteSheetProps {
  target: Target;
  contents: PlaceContents;
  severalSites: boolean;
  onConfirm: () => void;
  /** « Déplacer plutôt … »: keeps the books. */
  onMove: (target: MoveTarget) => void;
  onClose: () => void;
}

/**
 * An empty place, room or shelf: one question. One that holds books: a warning, to be acknowledged, and
 * for a shelf (or a room, with several places) the offer to move it instead.
 */
function DeleteSheet({ target, contents, severalSites, onConfirm, onMove, onClose }: DeleteSheetProps) {
  const [understood, setUnderstood] = useState(false);
  const name = nameOf(target);
  if (isEmptyPlace(contents)) {
    const { title, text } = DELETE_TEXTS[target.kind];
    return <ConfirmSheet title={title} text={text(name)} confirm={fr.places.deleteConfirm} onConfirm={onConfirm} onClose={onClose} />;
  }

  const texts = fr.places.full;
  const { copies, books, kept, lent, waiting } = contents;
  const details =
    copies > 0
      ? [
          books > 0 && texts.books(books),
          kept > 0 && texts.kept(kept),
          lent > 0 && texts.lent(lent),
          waiting > 0 && texts.alsoWaiting(waiting),
        ].filter((detail) => typeof detail === 'string')
      : [];
  const movable: MoveTarget | undefined =
    target.kind === 'shelf' || (target.kind === 'room' && severalSites) ? target : undefined;
  const keep =
    target.kind === 'site' ? texts.keepSite : movable?.kind === 'room' ? texts.keepRoom : movable ? texts.keepShelf : undefined;

  return (
    <Sheet title={texts.title[target.kind]} onClose={onClose}>
      <div class="danger-box">
        <p class="danger-box__headline">
          <WarningIcon size={24} />
          <span>{texts.headline(texts.place[target.kind](name), copies > 0 ? texts.copies(copies) : texts.waiting(waiting))}</span>
        </p>
        <p class="danger-box__final">{texts.final(copies > 0 ? copies : waiting)}</p>
        {details.length > 0 && (
          <ul class="danger-box__list">
            {details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
      </div>
      {keep && <p class="sheet__hint">{keep}</p>}
      {movable && (
        <button
          type="button"
          class="button button--secondary button--large"
          onClick={() => {
            onMove(movable);
          }}
        >
          <MoveIcon size={18} />
          {fr.move.rather[movable.kind]}
        </button>
      )}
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

/** A new name (moving has its own button, « Déplacer »). */
function RenameSheet({ target, onClose }: { target: Target; onClose: () => void }) {
  const [name, setName] = useState(nameOf(target));

  const submit = async (event: Event) => {
    event.preventDefault();
    if (!name.trim()) return;
    if (target.kind === 'site') await renameSite(target.site.id, name);
    else if (target.kind === 'room') await renameRoom(target.room.id, name);
    else await renameShelf(target.shelf.id, name);
    onClose();
  };

  return (
    <Sheet title={fr.places.renameTitle} onClose={onClose}>
      <form class="sheet__form" onSubmit={(event) => void submit(event)}>
        <div class="field">
          <label class="field__label" for="rename-field">
            {fr.places.nameLabel}
          </label>
          <input
            id="rename-field"
            class="field__input"
            type="text"
            value={name}
            autocomplete="off"
            enterKeyHint="done"
            onInput={(event) => {
              setName(event.currentTarget.value);
            }}
          />
        </div>
        <p class="sheet__hint">{target.kind === 'site' ? fr.sites.newSiteHint : fr.places.namesHint}</p>
        <button type="submit" class="button button--primary button--large" disabled={!name.trim()}>
          {fr.common.save}
        </button>
      </form>
    </Sheet>
  );
}
