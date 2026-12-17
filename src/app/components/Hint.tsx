// The hint of the head-up display: the words for a pointer or for touch, of the room or of the station.
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, onSettled } from 'solid-js';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';

export type HintKind = 'pointer' | 'touch';

export function useHint(current: () => RoomId | null) {
  const { state } = useStation();
  const page = usePage();
  const [kind, setKind] = createSignal<HintKind>(matchMedia('(hover: none)').matches ? 'touch' : 'pointer');
  const turned = createMemo<boolean>((prev) => !!prev || state.hintTurnDone());
  const inspected = createMemo<boolean>((prev) => !!prev || !!state.focused());
  const visited = createMemo<string[]>((prev = []) => {
    const now = state.focused(), room = current();
    if (!now || now.reads || !room || prev.includes(room)) return prev;
    const target = page.content.rooms[room].hint?.until;
    if (!target || target === 'turn') return prev;
    const path = state.picks().find(p => p.id === now.pick)?.path;
    return path === target ? [...prev, room] : prev;
  });
  const words = createMemo(() => {
    const done = turned(), seen = inspected(), k = kind();
    const room = current();
    const own = room ? page.content.rooms[room].hint : undefined;
    const complete = own?.until === 'turn' ? done : room && visited().includes(room);
    if (own && !complete) return own[k] ?? '';
    return seen ? '' : page.content.display.hint[k] ?? '';
  });
  onSettled(() => {
    const see = (e: PointerEvent) => { if (e.pointerType) setKind(e.pointerType === 'touch' ? 'touch' : 'pointer'); };
    addEventListener('pointerdown', see);
    addEventListener('pointermove', see);
    return () => {
      removeEventListener('pointerdown', see);
      removeEventListener('pointermove', see);
    };
  });
  return { words, turned };
}

export function Hint(props: { room: RoomId | null; words: string }): JSX.Element {
  const page = usePage();
  const credit = () => !!(props.room && page.content.rooms[props.room].credit);
  return (
    <div class={{ hint: true, gone: !props.words }}>
      <span class="how">{props.words}</span>
      {credit() ? <small>{page.content.credit}</small> : null}
    </div>
  );
}
