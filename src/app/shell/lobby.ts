// The hooks of the tests on window: __lobby with the debug values, the display, the reader and the way to a room, and __station.
import type { RoomId, Station } from '../../engine/types.ts';
import type { MarksState } from '../components/marks.ts';

export interface LobbyCalls {
  enter(id: RoomId): void;
  readPost(url: string, fly: boolean): void;
  back(): void;
  marks(): MarksState | null;
}

export function exposeLobby(station: Station, calls: LobbyCalls): void {
  const dbg = station.debug;
  const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
  const display = () => {
    const marks = calls.marks();
    return { lock: marks?.lock ?? null, named: text('#named'), hint: text('#hud .hint .how'), gliding: station.gliding.get(), cue: marks?.cue ?? null };
  };
  window.__lobby = {
    renderer: dbg.renderer, camera: dbg.camera, post: dbg.post, gov: dbg.gov, series: dbg.series, setFocus: dbg.setFocus,
    step: (d: 1 | -1) => station.step(d), enter: (id: RoomId) => calls.enter(id), ready: dbg.ready, display: { state: display },
    get turn() { return dbg.turn; },
    get scene() { return dbg.room?.scene; },
    get picks() { return dbg.room?.picks ?? []; },
    ...(dbg.lightFrame && { lightFrame: dbg.lightFrame }),
    reader: {
      state: () => station.reader.get().state,
      url: () => station.reader.get().url,
      slug: () => station.reader.get().url?.split('#')[0].split('/').filter(Boolean).pop() ?? null,
      read: (what: string) => calls.readPost(what.startsWith('/') ? what : `/blog/${what}/`, true),
      close: () => { if (station.focused.get()?.reads) calls.back(); },
    },
    volumes: dbg.volumes, held: dbg.held, mode: dbg.mode,
  };
  window.__station = station;
}
