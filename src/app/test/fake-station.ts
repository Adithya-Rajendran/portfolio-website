// A Station for the component tests, with stores for its values and spies for its calls.
import { vi } from 'vitest';
import { store } from '../../engine/readable.ts';
import type { ContactInfo, Focused, PickId, ReaderInfo, RoomStatus, Station, StationPick, ViewName } from '../../engine/types.ts';

export function fakeStation() {
  const values = {
    room: store<RoomStatus>({ id: 'lobby', status: 'ready', progress: 1, label: '' } as RoomStatus),
    focused: store<Focused | null>(null),
    picks: store<StationPick[]>([]),
    pointed: store<PickId | null>(null),
    gliding: store(false),
    wideAtRest: store(true),
    hintTurnDone: store(false),
    reader: store<ReaderInfo>({ state: 'closed', url: null, title: null, phone: false }),
    contact: store<ContactInfo>({ open: false, links: [] }),
    view: store<ViewName>('wide'),
  };
  const setView = vi.fn((view: ViewName) => values.view.set(view));
  const station = { ...values, setView } as unknown as Station;
  return { station, values, setView };
}
