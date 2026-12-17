// Room destinations, current location and camera choices.
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { roomCodes } from '../../content/locations.ts';
import type { RoomId } from '../../engine/types.ts';
import { anticipate } from '../../flight/transit.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { navigateItems } from '../../content/navigation.ts';

type Props = { room: RoomId | null; close: () => void };

export function Nav(props: Props): JSX.Element {
  const page = usePage();
  const { station } = useStation();
  const rooms = Object.keys(roomCodes).filter((key) => Object.hasOwn(page.content.rooms, key));
  const go = (e: MouseEvent, id: RoomId) => {
    if (e.defaultPrevented || e.button || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    props.close();
    if (id !== props.room) page.enter(id);
    else {
      station.focus(null, { travel: false });
      station.setView('wide');
    }
  };
  return (
    <nav aria-label="Rooms">
      <ol class="selection cabins" onKeyDown={navigateItems}>
        <For each={rooms}>
          {(id) => {
            const label = page.content.rooms[id].nav.replace(/^[A-Z]+$/, (s) => s[0] + s.slice(1).toLowerCase());
            const current = () => id === props.room;
            return <li>
              <a href={page.urlFor(id)} data-room={id} onPointerEnter={() => { if (!current()) anticipate(id); }}
                class={{ here: current() }} aria-current={current() ? 'page' : undefined} onClick={(e) => go(e, id)}>
                <b>{roomCodes[id][0]}</b>
                <span>{label}<small>{roomCodes[id][1]}</small></span>
                <Show when={current()} fallback={<span aria-hidden="true">→</span>}><em>Here</em></Show>
              </a>
            </li>;
          }}
        </For>
      </ol>
    </nav>
  );
}

export function CameraViews(props: Props): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  return <Show when={props.room}>
    {(room) => <fieldset class="views">
      <legend>Camera view <kbd>V</kbd></legend>
      <For each={['wide', 'close'] as const}>
        {(view, i) => <button type="button" data-view={i()} aria-pressed={state.view() === view ? 'true' : 'false'}
          aria-keyshortcuts="V" title="V" onClick={() => { props.close(); station.focus(null); station.setView(view); }}>
          {view === 'wide' ? 'Wide' : page.content.rooms[room()].close.toLowerCase().replace(/^./, (s) => s.toUpperCase())}
        </button>}
      </For>
    </fieldset>}
  </Show>;
}
