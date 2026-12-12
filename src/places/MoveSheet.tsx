import { useState } from 'preact/hooks';
import { MoveIcon, PlusIcon } from '../components/icons';
import { Sheet } from '../components/Sheet';
import type { Id, Room, Shelf, Site } from '../db/schema';
import { fr } from '../textes/fr';
import { freeName, moveRoom, moveRoomToNewSite, moveShelf, moveShelfToNewRoom, roomWithSite, sameName, type PlaceIndex } from './places';

/** What was moved, where it now is, and the sentence that says so. */
export interface Moved {
  id: Id;
  siteId: Id;
  message: string;
}

interface ChipsProps<T extends { id: Id; name: string }> {
  labelId: string;
  label: string;
  items: readonly T[];
  current: Id | undefined;
  currentLabel: (name: string) => string;
  chosen: Id | undefined;
  onChoose: (item: T) => void;
  add?: { label: string; open: boolean; onOpen: () => void };
}

/** One chip per destination; the current one shown but not chosen. */
function DestinationChips<T extends { id: Id; name: string }>({ labelId, label, items, current, currentLabel, chosen, onChoose, add }: ChipsProps<T>) {
  return (
    <>
      <h3 class="sheet__label" id={labelId}>
        {label}
      </h3>
      <div class="chips chips--wrap" role="group" aria-labelledby={labelId}>
        {items.map((item) =>
          item.id === current ? (
            <button key={item.id} type="button" class="chip chip--large chip--current" disabled>
              {currentLabel(item.name)}
            </button>
          ) : (
            <button
              key={item.id}
              type="button"
              class="chip chip--large"
              aria-pressed={item.id === chosen}
              onClick={() => {
                onChoose(item);
              }}
            >
              {item.name}
            </button>
          ),
        )}
        {add && (
          <button type="button" class="chip chip--large chip--add" aria-pressed={add.open} onClick={add.onOpen}>
            <PlusIcon size={16} />
            {add.label}
          </button>
        )}
      </div>
    </>
  );
}

interface NameFieldProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onInput: (value: string) => void;
}

function NameField({ id, label, placeholder, value, onInput }: NameFieldProps) {
  return (
    <div class="field">
      <label class="field__label" for={id}>
        {label}
      </label>
      <input
        id={id}
        class="field__input"
        type="text"
        value={value}
        placeholder={placeholder}
        autocomplete="off"
        enterKeyHint="done"
        onInput={(event) => {
          onInput(event.currentTarget.value);
        }}
      />
    </div>
  );
}

interface ActionsProps {
  label: string;
  disabled: boolean;
  onClose: () => void;
}

function Actions({ label, disabled, onClose }: ActionsProps) {
  return (
    <div class="sheet__actions">
      <button type="submit" class="button button--primary button--large" disabled={disabled}>
        <MoveIcon size={18} />
        {label}
      </button>
      <button type="button" class="button button--secondary button--large" onClick={onClose}>
        {fr.common.cancel}
      </button>
    </div>
  );
}

interface MoveShelfSheetProps {
  places: PlaceIndex;
  shelf: Shelf;
  /** Copies and items to complete on the shelf: they follow it. */
  copies: number;
  onMoved: (moved: Moved) => void;
  onClose: () => void;
}

/** « Déplacer l’étagère … »: to another room, of this place or another, or to a new room. */
export function MoveShelfSheet({ places, shelf, copies, onMoved, onClose }: MoveShelfSheetProps) {
  const current = places.byShelfId.get(shelf.id);
  const [siteId, setSiteId] = useState(current?.site.id);
  const site = places.sites.find((s) => s.id === siteId) ?? places.sites[0];
  const rooms = (site && places.roomsBySite.get(site.id)) ?? [];
  const hasChoice = (siteRooms: readonly Room[]) => siteRooms.some((room) => room.id !== current?.room.id);
  const [roomId, setRoomId] = useState<Id>();
  const [adding, setAdding] = useState(!hasChoice(rooms));
  const [draft, setDraft] = useState('');
  const newName = draft.trim();

  // A new room named like an existing one of the place is that room.
  const target = adding ? (newName ? rooms.find((room) => sameName(room.name, newName)) : undefined) : rooms.find((room) => room.id === roomId);
  const same = target !== undefined && target.id === current?.room.id;
  const placeLabel = (room: string) => (places.severalSites && site ? fr.places.label(site.name, room) : room);
  const taken = target ? (places.shelvesByRoom.get(target.id) ?? []).map((other) => other.name) : [];
  const name = target && !same ? freeName(shelf.name, taken) : shelf.name;

  const chooseSite = (chosen: Site) => {
    setSiteId(chosen.id);
    setRoomId(undefined);
    setAdding(!hasChoice(places.roomsBySite.get(chosen.id) ?? []));
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    if (!site || same) return;
    if (target) {
      const moved = await moveShelf(shelf.id, target.id);
      onMoved({ id: shelf.id, siteId: site.id, message: fr.move.movedShelf(moved?.name ?? name, placeLabel(target.name)) });
    } else if (adding && newName) {
      const { room, shelf: moved } = await moveShelfToNewRoom(shelf.id, newName, site.id);
      onMoved({ id: shelf.id, siteId: site.id, message: fr.move.movedShelf(moved?.name ?? name, placeLabel(room.name)) });
    }
  };

  const label = same
    ? fr.move.button
    : target
      ? fr.move.to(placeLabel(target.name))
      : adding && newName
        ? fr.move.toNewRoom(newName)
        : fr.move.button;

  return (
    <Sheet title={fr.move.shelf(shelf.name)} onClose={onClose}>
      <form class="sheet__form move" onSubmit={(event) => void submit(event)}>
        <p class="sheet__text">
          {current && fr.move.shelfNow(roomWithSite(places, current.room))} {fr.move.shelfFollows(copies)}
        </p>
        {places.severalSites && (
          <DestinationChips
            labelId="move-shelf-site"
            label={fr.sites.label}
            items={places.sites}
            current={undefined}
            currentLabel={fr.move.currentSite}
            chosen={site?.id}
            onChoose={chooseSite}
          />
        )}
        <DestinationChips
          labelId="move-shelf-room"
          label={fr.move.toRoom}
          items={rooms}
          current={current?.room.id}
          currentLabel={fr.move.currentRoom}
          chosen={adding ? undefined : roomId}
          onChoose={(room) => {
            setRoomId(room.id);
            setAdding(false);
          }}
          add={{
            label: fr.places.newRoom,
            open: adding,
            onOpen: () => {
              setAdding(true);
            },
          }}
        />
        {adding && (
          <NameField
            id="move-new-room"
            label={fr.places.newRoomLabel}
            placeholder={fr.places.newRoomPlaceholder}
            value={draft}
            onInput={setDraft}
          />
        )}
        {same && <p class="sheet__hint">{fr.move.sameRoom}</p>}
        {target && !same && name !== shelf.name && <p class="sheet__hint">{fr.move.shelfRenamed(target.name, shelf.name, name)}</p>}
        <p class="sheet__hint">{fr.move.qrHint}</p>
        <Actions label={label} disabled={same || (!target && !(adding && newName))} onClose={onClose} />
      </form>
    </Sheet>
  );
}

interface MoveRoomSheetProps {
  places: PlaceIndex;
  room: Room;
  /** Copies and items to complete on its shelves: they follow it. */
  copies: number;
  onMoved: (moved: Moved) => void;
  onClose: () => void;
}

/** « Déplacer la pièce … »: to another place, or to a new place. */
export function MoveRoomSheet({ places, room, copies, onMoved, onClose }: MoveRoomSheetProps) {
  const current = places.siteOfRoom.get(room.id);
  const [siteId, setSiteId] = useState<Id>();
  const [adding, setAdding] = useState(!places.sites.some((site) => site.id !== current?.id));
  const [draft, setDraft] = useState('');
  const newName = draft.trim();

  // A new place named like an existing one is that place.
  const target = adding
    ? newName
      ? places.sites.find((site) => sameName(site.name, newName))
      : undefined
    : places.sites.find((site) => site.id === siteId);
  const same = target !== undefined && target.id === current?.id;
  const taken = target ? (places.roomsBySite.get(target.id) ?? []).map((other) => other.name) : [];
  const name = target && !same ? freeName(room.name, taken) : room.name;
  const shelves = places.shelvesByRoom.get(room.id)?.length ?? 0;

  const submit = async (event: Event) => {
    event.preventDefault();
    if (same) return;
    if (target) {
      const moved = await moveRoom(room.id, target.id);
      onMoved({ id: room.id, siteId: target.id, message: fr.move.movedRoom(moved?.name ?? name, target.name) });
    } else if (adding && newName) {
      const { site, room: moved } = await moveRoomToNewSite(room.id, newName);
      onMoved({ id: room.id, siteId: site.id, message: fr.move.movedRoom(moved?.name ?? name, site.name) });
    }
  };

  const label = same ? fr.move.button : target ? fr.move.to(target.name) : adding && newName ? fr.move.toNewSite(newName) : fr.move.button;

  return (
    <Sheet title={fr.move.room(room.name)} onClose={onClose}>
      <form class="sheet__form move" onSubmit={(event) => void submit(event)}>
        <p class="sheet__text">
          {current && fr.move.roomNow(current.name)} {fr.move.roomFollows(shelves, copies)}
        </p>
        <DestinationChips
          labelId="move-room-site"
          label={fr.move.toSite}
          items={places.sites}
          current={current?.id}
          currentLabel={fr.move.currentSite}
          chosen={adding ? undefined : siteId}
          onChoose={(site) => {
            setSiteId(site.id);
            setAdding(false);
          }}
          add={{
            label: fr.sites.newSite,
            open: adding,
            onOpen: () => {
              setAdding(true);
            },
          }}
        />
        {adding && (
          <NameField
            id="move-new-site"
            label={fr.sites.newSiteLabel}
            placeholder={fr.sites.newSitePlaceholder}
            value={draft}
            onInput={setDraft}
          />
        )}
        {same && <p class="sheet__hint">{fr.move.sameSite}</p>}
        {target && !same && name !== room.name && <p class="sheet__hint">{fr.move.roomRenamed(target.name, room.name, name)}</p>}
        <Actions label={label} disabled={same || (!target && !(adding && newName))} onClose={onClose} />
      </form>
    </Sheet>
  );
}
