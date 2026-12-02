// The buttons of the room's things: one for each live pick, placed over the pick in each frame, for the keyboard and a screen reader.
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { useStation } from '../state/station.ts';
import { ScenePick, ScenePicks } from '../ui/ScenePicks.tsx';

export const THINGS_LABEL = 'Room things';

const COVERS = '#hud:not(.hidden) :is(.brand, nav, .hero > *, footer > *), #inspectbar:not([hidden])';

export const covers = () => [...document.querySelectorAll(COVERS)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);

export function Things(): JSX.Element {
  const { station, state } = useStation();
  const canRead = (id: string) => {
    const f = station.focused.get();
    return f?.pick === id ? f.canRead : !!station.picks.get().find((p) => p.id === id)?.canRead;
  };
  const blocked = () => station.reader.get().state !== 'closed' || !!station.focused.get()?.typing;
  return (
    <ScenePicks
      class="picks"
      aria-label={THINGS_LABEL}
      value={state.focused()?.pick ?? null}
      things={state.picks()}
      onValueChange={(id) => { if (id !== null && station.focused.get()?.pick !== id) station.focus(id); }}
      rectOf={(id) => station.rectOf(id)}
      onFrame={(fn) => station.onFrame(fn)}
      canRead={canRead}
      onRead={(id) => station.read(id)}
      blocked={blocked}
      voiced={() => !!document.querySelector('#named[aria-live]')}
      avoid={covers}
    >
      <For each={state.picks()}>
        {(pick) => <ScenePick class="pick" value={pick.id} name={pick.name} verb={pick.verb} />}
      </For>
    </ScenePicks>
  );
}
