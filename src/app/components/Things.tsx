// The buttons of the room's things: projected markers, keyboard navigation and reading.
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { doorLabel, doorRoutes } from '../../content/locations.ts';
import { usePage } from '../state/page.ts';
import { anticipate } from '../../flight/transit.ts';
import { useStation } from '../state/station.ts';
import { pinboard } from './pinboard.ts';
import { destination, finding, result, sign, spokenSign, visit } from './points.ts';
import { ScenePick, ScenePicks } from '../ui/ScenePicks.tsx';

export const THINGS_LABEL = 'Room things';

const COVERS = '#hud:not(.hidden) :is(.brand, nav, .room-toggle, .instruments, .hero > *, footer > *), #leave, #inspectbar:not([hidden])';

export const covers = () => [...document.querySelectorAll(COVERS)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);

function DoorLinks(props: { rooms: string[] }): JSX.Element {
  const page = usePage();
  const enter = (event: MouseEvent, id: string) => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    page.enter(id);
  };
  return <div class="door-links">
    <For each={props.rooms}>{(id) => (
      <a href={page.urlFor(id)} data-stop={id} onPointerEnter={() => anticipate(id)} onFocus={() => anticipate(id)} onClick={(e) => enter(e, id)}>
        {doorLabel(id)}
      </a>
    )}</For>
  </div>;
}

export function Things(): JSX.Element {
  const { station, state } = useStation();
  const place = pinboard(station);
  const canRead = (id: string) => {
    const f = station.focused.get();
    return f?.pick === id ? f.canRead : !!station.picks.get().find((p) => p.id === id)?.canRead;
  };
  const blocked = () => station.room.get().status !== 'ready' || station.reader.get().state !== 'closed' || !!station.focused.get()?.typing;
  return (
    <ScenePicks
      class="picks"
      aria-label={THINGS_LABEL}
      value={state.focused()?.pick ?? null}
      things={state.picks()}
      onValueChange={(id) => { if (id !== null && station.focused.get()?.pick !== id) visit(station, id); }}
      rectOf={(id) => station.rectOf(id)}
      onFrame={(fn) => station.onFrame((time) => { fn(); place(time); })}
      canRead={canRead}
      onRead={(id) => station.read(id)}
      blocked={blocked}
      voiced={() => !!document.querySelector('#named[aria-live]')}
      avoid={covers}
    >
      <For each={state.picks()}>
        {(pick) => (
          <>
            <ScenePick class="pick" value={pick.id} name={spokenSign(pick)} aria-description={finding(pick)} verb={destination(pick) ? 'Enter' : pick.verb}>
              <span class="signal" aria-hidden="true" data-kind={pick.kind} onPointerEnter={() => anticipate(destination(pick))}>
                <span class="leader" />
                <span class="reticle" />
                <span class="point-name">
                  <span>{sign(pick)}</span>
                  <Show when={result(pick)}>{(value) => <>{' '}<small>{value()}</small></>}</Show>
                  <Show when={!pick.stops?.length}>
                    <svg viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65">
                      <path d={pick.kind === 'door' ? 'M2 9h13m-6-6 6 6-6 6' : 'M3 9h12M9 3v12'} />
                    </svg>
                  </Show>
                </span>
              </span>
            </ScenePick>
            <Show when={pick.stops && doorRoutes(pick.stops).length > 1}>
              <DoorLinks rooms={doorRoutes(pick.stops).slice(1)} />
            </Show>
          </>
        )}
      </For>
    </ScenePicks>
  );
}
