// The region of the room's things: the display lock and the cue over the picks, and their buttons, which load once the first room is ready.
import { Dynamic, type JSX } from '@solidjs/web';
import { Show, createSignal, onSettled, type Component } from 'solid-js';
import type { RoomStatus } from '../../engine/types.ts';
import { useStation } from '../state/station.ts';
import { createMarks, type MarksState } from './marks.ts';
import '../../styles/picks.css';

export interface PicksMirror {
  state(): MarksState;
}

export const quietMarks = (): MarksState => ({ lock: null, cue: null });

export function Picks(props: { mirror: PicksMirror }): JSX.Element {
  const { station } = useStation();
  const [things, setThings] = createSignal<Component | null>(null);
  onSettled(() => {
    const lock = document.getElementById('lock'), marks = lock ? createMarks(station, lock) : null, mirror = props.mirror;
    if (marks) mirror.state = marks.state;
    let asked = false;
    const load = (s: RoomStatus) => {
      if (asked || s.status !== 'ready' || !s.id) return;
      asked = true;
      import('./Things.tsx').then((m) => setThings(() => m.Things), (e: unknown) => console.error('The room things did not load: ' + (e instanceof Error ? e.message : String(e))));
    };
    load(station.room.get());
    const stop = station.room.subscribe(load);
    return () => { stop(); marks?.dispose(); mirror.state = quietMarks; };
  });
  return (
    <Show when={things()}>{(view) => <Dynamic component={view()} />}</Show>
  );
}
