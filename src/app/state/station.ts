// The values of the Station as Solid accessors, the clock of the live values, and the context that gives them to the components.
import { createContext, createSignal, onSettled, useContext, type Accessor } from 'solid-js';
import type { ContactInfo, Focused, PickId, ReaderInfo, Readable, RoomStatus, Station, StationPick, ViewName } from '../../engine/types.ts';

export const LIVE_MS = 500;

export function follow<T>(source: Readable<T>): Accessor<T> {
  const [box, setBox] = createSignal({ value: source.get() }, { equals: (a, b) => Object.is(a.value, b.value) });
  onSettled(() => {
    setBox({ value: source.get() });
    return source.subscribe((value) => setBox({ value }));
  });
  return () => box().value;
}

export function clock(ms = LIVE_MS): Accessor<number> {
  const [now, setNow] = createSignal(Date.now());
  onSettled(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  });
  return now;
}

export interface StationState {
  room: Accessor<RoomStatus>;
  focused: Accessor<Focused | null>;
  picks: Accessor<StationPick[]>;
  pointed: Accessor<PickId | null>;
  gliding: Accessor<boolean>;
  wideAtRest: Accessor<boolean>;
  hintTurnDone: Accessor<boolean>;
  reader: Accessor<ReaderInfo>;
  contact: Accessor<ContactInfo>;
  view: Accessor<ViewName>;
  now: Accessor<number>;
}

export function stationState(station: Station): StationState {
  return {
    room: follow(station.room),
    focused: follow(station.focused),
    picks: follow(station.picks),
    pointed: follow(station.pointed),
    gliding: follow(station.gliding),
    wideAtRest: follow(station.wideAtRest),
    hintTurnDone: follow(station.hintTurnDone),
    reader: follow(station.reader),
    contact: follow(station.contact),
    view: follow(station.view),
    now: clock(),
  };
}

export interface StationValue {
  station: Station;
  state: StationState;
}

export const StationContext = createContext<StationValue>();

export const useStation = (): StationValue => useContext(StationContext);
