// The nav of the head-up display: a link to each room with the current room marked, and the buttons of the camera view.
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import type { RoomId, ViewName } from '../../engine/types.ts';
import { anticipate } from '../../flight/transit.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';

const VIEWS: Array<[ViewName, string]> = [['wide', '0'], ['close', '1']];

export function Nav(props: { room: RoomId | null }): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const rooms = Object.entries(page.content.rooms).map(([id, text]) => ({ id, label: text.nav.replace(/^[A-Z]+$/, (s) => s[0] + s.slice(1).toLowerCase()) }));
  const go = (e: MouseEvent, id: RoomId) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    page.enter(id);
  };
  const move = (e: KeyboardEvent) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey) return;
    const links = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('a[data-room]')];
    const at = links.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    links[(at + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length].focus();
  };
  return (
    <nav aria-label="Rooms" onKeyDown={move}>
      <For each={rooms}>
        {(room) => (
          <a href={page.urlFor(room.id)} data-room={room.id} onPointerEnter={() => { if (props.room !== room.id) anticipate(room.id); }} class={{ here: room.id === props.room }} aria-current={room.id === props.room ? 'page' : undefined} onClick={(e) => go(e, room.id)}>{room.label}</a>
        )}
      </For>
      <span class="sep" aria-hidden="true" />
      <Show when={props.room}>
        {(room) => (
          <span class="views" role="group" aria-label="Camera view">
            <For each={VIEWS}>
              {([view, n]) => (
                <button type="button" data-view={n} aria-pressed={state.view() === view ? 'true' : 'false'} aria-keyshortcuts="V" title="V" onClick={() => station.setView(view)}>
                  {view === 'wide' ? 'WIDE' : page.content.rooms[room()].close}
                </button>
              )}
            </For>
          </span>
        )}
      </Show>
    </nav>
  );
}
