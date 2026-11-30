// The hint of the head-up display: the words for a pointer or for touch, the words of the room until the visitor turns its map, and the general words until the first inspection.
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, onSettled } from 'solid-js';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';

export type HintKind = 'pointer' | 'touch';

export function Hint(props: { room: RoomId | null }): JSX.Element {
  const { state } = useStation();
  const page = usePage();
  const [kind, setKind] = createSignal<HintKind>(matchMedia('(hover: none)').matches ? 'touch' : 'pointer');
  const turned = createMemo<boolean>((prev) => !!prev || state.hintTurnDone());
  const inspected = createMemo<boolean>((prev) => !!prev || !!state.focused());
  const words = createMemo(() => {
    const done = turned(), seen = inspected(), k = kind();
    const own = props.room ? page.content.rooms[props.room].hint : undefined;
    if (own && !(own.until === 'turn' && done)) return own[k] ?? '';
    return seen ? '' : page.content.display.hint[k] ?? '';
  });
  const credit = () => !!(props.room && page.content.rooms[props.room].credit);
  onSettled(() => {
    const see = (e: PointerEvent) => { if (e.pointerType) setKind(e.pointerType === 'touch' ? 'touch' : 'pointer'); };
    addEventListener('pointerdown', see);
    addEventListener('pointermove', see);
    return () => {
      removeEventListener('pointerdown', see);
      removeEventListener('pointermove', see);
    };
  });
  return (
    <div class={{ hint: true, gone: !words() }}>
      <span class="how">{words()}</span>
      {credit() ? <small>{page.content.credit}</small> : null}
    </div>
  );
}
