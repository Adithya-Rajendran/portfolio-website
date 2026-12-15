// The adapter of the router: the only calls of pushState and replaceState in the site, and the popstate event that the router hears.
import type { RoomId } from '../../engine/types.ts';
import type { RouterHistory } from '@solidjs/router';

export interface ReadingPlace {
  url: string;
  top: number;
  anchor?: string;
  link: number;
  room?: RoomId;
  control?: 'study' | 'room' | 'list';
  source?: string;
}

export function saveReading(place: ReadingPlace | null, stop?: { room: RoomId; pick: string }): void {
  if (!place && !stop && !history.state?.arcadiaReader && !history.state?.arcadiaStop) return;
  const state = { ...history.state };
  if (place) state.arcadiaReader = place;
  else delete state.arcadiaReader;
  if (!place && stop) state.arcadiaStop = stop;
  else delete state.arcadiaStop;
  history.replaceState(state, '');
}

export function savedStop(room: RoomId): string | null {
  const stop = history.state?.arcadiaStop;
  return stop?.room === room && typeof stop.pick === 'string' ? stop.pick : null;
}

export function savedReading(url: string): ReadingPlace | null {
  const place = history.state?.arcadiaReader;
  return place?.url === url && Number.isFinite(place.top) && Number.isInteger(place.link) ? place : null;
}

export function replaceLocation(url: string | URL) {
  history.replaceState(history.state, '', url);
}

export function stationHistory(): RouterHistory {
  saveReading(null);
  return {
    get: () => location.pathname + location.search + location.hash,
    set({ value, replace }) {
      if (replace) history.replaceState(null, '', value);
      else history.pushState(null, '', value);
    },
    init(notify) {
      const changed = () => notify();
      addEventListener('popstate', changed);
      return () => removeEventListener('popstate', changed);
    },
  };
}
