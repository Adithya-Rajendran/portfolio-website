// A Station for the component tests, with stores for its values, rectangles for its picks, a frame to run by hand, and spies for its calls.
import { vi } from 'vitest';
import { store } from '../../engine/readable.ts';
import type { ContactInfo, ContactLinkState, Focused, PickId, ReaderInfo, Rect, RoomStatus, Station, StationPick, ViewName } from '../../engine/types.ts';

export const rectAt = (x: number, y: number, width: number, height: number): Rect => ({ left: x, top: y, right: x + width, bottom: y + height, x, y, width, height });

export const focusedOn = (pick: StationPick, more: Partial<Focused> = {}): Focused => ({
  pick: pick.id, name: pick.name, verb: pick.verb, aside: false, steady: false, backLabel: 'BACK', tour: { index: 0, count: 1 }, ways: [], options: null,
  current: -1, list: false, canRead: pick.canRead, readLabel: '', typing: false, reads: false, url: null, title: null, ...more,
});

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
  const rects = new Map<PickId, Rect | null>();
  const frames = new Set<(seconds: number) => void>();
  const setView = vi.fn((view: ViewName) => values.view.set(view));
  const rectOf = vi.fn((pick: PickId) => rects.get(pick) ?? null);
  const onFrame = vi.fn((fn: (seconds: number) => void) => { frames.add(fn); return () => { frames.delete(fn); }; });
  const focus = vi.fn((id: PickId | null) => {
    const pick = values.picks.get().find((p) => p.id === id);
    values.focused.set(pick ? focusedOn(pick) : null);
  });
  const read = vi.fn((_id?: PickId) => true);
  const step = vi.fn((_direction: 1 | -1) => {});
  const back = vi.fn(() => {});
  const choose = vi.fn((_option: number) => {});
  const travel = vi.fn((_to: string) => {});
  const setCovered = vi.fn((_region: 'bar', _rect: Rect | null) => {});
  const linkRects = new Map<number, Rect | null>();
  const contactLinkRect = vi.fn((i: number) => linkRects.get(i) ?? null);
  const setContactLinkState = vi.fn((_i: number | null, _state: ContactLinkState) => {});
  const frame = () => { for (const fn of frames) fn(0); };
  const station = { ...values, setView, rectOf, onFrame, focus, read, step, back, choose, travel, setCovered, contactField: () => null, contactLinkRect, setContactLinkState } as unknown as Station;
  return { station, values, setView, rects, frame, focus, read, step, back, choose, travel, setCovered, linkRects, setContactLinkState };
}
