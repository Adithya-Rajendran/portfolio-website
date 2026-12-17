// Room description, live readings, navigation hints and image credits.
import type { JSX } from '@solidjs/web';
import { For, createMemo } from 'solid-js';
import { fill, live } from '../../content/live.js';
import { roomCodes } from '../../content/locations.ts';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Hint } from './Hint.tsx';

export function Facts(props: { room: RoomId | null; hint: string }): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const text = () => (props.room ? page.content.rooms[props.room] : null);
  const values = createMemo(() => {
    state.now();
    return live() as Record<string, unknown>;
  });
  const facts = createMemo(() => {
    if (!props.room) return [];
    const count = station.volumesCount;
    return page.content.rooms[props.room].facts
      .filter(([label, value]) => label !== 'DECK' || value !== roomCodes[props.room!]?.[0])
      .map(([label, value]) => ({ label, value: value.replace('{count} VOLUMES', count + (count === 1 ? ' VOLUME' : ' VOLUMES')) }));
  });
  return (
    <footer class="facts">
      <p class="sub" hidden={!text()?.sub.length}>
        <For each={text()?.sub ?? []}>
          {(line, i) => <>
            {i() > 0 ? <br /> : null}
            {line.split(/\{(\w+)\}/).map((piece, j) => (j % 2 ? <span data-live={piece}>{fill('{' + piece + '}', values())}</span> : piece))}
          </>}
        </For>
      </p>
      <For each={facts()}>{(fact) => <div><b>{fact.label}</b> {fact.value}</div>}</For>
      <Hint room={props.room} words={props.hint} />
    </footer>
  );
}
