// The foot of the head-up display: the facts of the room and the hint.
import type { JSX } from '@solidjs/web';
import { For, createMemo } from 'solid-js';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Hint } from './Hint.tsx';

export function Facts(props: { room: RoomId | null }): JSX.Element {
  const { station } = useStation();
  const page = usePage();
  const facts = createMemo(() => {
    if (!props.room) return [];
    const count = station.volumesCount;
    return page.content.rooms[props.room].facts.map(([label, value]) => ({ label, value: value.replace('{count} VOLUMES', `${count} VOLUME${count === 1 ? '' : 'S'}`) }));
  });
  return (
    <footer>
      <For each={facts()}>
        {(fact) => <div><b>{fact.label}</b> {fact.value}</div>}
      </For>
      <Hint room={props.room} />
    </footer>
  );
}
