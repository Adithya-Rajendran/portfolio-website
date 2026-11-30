// The nav of the head-up display: a link to each room with the current room marked, and the camera view.
import type { JSX } from '@solidjs/web';
import { For, Loading, Show, createMemo, lazy } from 'solid-js';
import type { RoomId, ViewName } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';

const SegmentedControl = lazy(() => import('../ui/SegmentedControl.tsx'), { export: 'SegmentedControl' });

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

export function Nav(props: { room: RoomId | null; controls: boolean }): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const rooms = Object.entries(page.content.rooms).map(([id, text]) => ({ id, label: text.nav }));
  const views = createMemo(() => [
    { value: 'wide' as ViewName, label: 'WIDE', attrs: { 'data-view': '0' } },
    { value: 'close' as ViewName, label: props.room ? page.content.rooms[props.room].close : '', attrs: { 'data-view': '1' } },
  ]);
  const go = (e: MouseEvent, id: RoomId) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    page.enter(id);
  };
  const press = (e: MouseEvent) => {
    const view = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-view]')?.dataset.view : undefined;
    if (view !== undefined) station.setView(view === '1' ? 'close' : 'wide');
  };
  const keep = (e: KeyboardEvent) => {
    if (ARROWS.has(e.key) && e.target instanceof Element && e.target.closest('[data-view]')) e.stopPropagation();
  };
  return (
    <nav aria-label="Rooms" onClick={press} onKeyDown={keep}>
      <For each={rooms}>
        {(room) => (
          <a href={page.urlFor(room.id)} data-room={room.id} class={{ here: room.id === props.room }} aria-current={room.id === props.room ? 'page' : undefined} onClick={(e) => go(e, room.id)}>{room.label}</a>
        )}
      </For>
      <span class="sep" aria-hidden="true" />
      <Show when={props.controls && props.room}>
        <Loading fallback={null}>
          <SegmentedControl label="Camera view" class="views" indicator={false} value={state.view()} choices={views()} onChange={(view: ViewName) => station.setView(view)} />
        </Loading>
      </Show>
    </nav>
  );
}
