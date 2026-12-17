// Station home link, current location, room controls and contextual action.
import type { JSX } from '@solidjs/web';
import { For, Show, createMemo } from 'solid-js';
import { roomCodes } from '../../content/locations.ts';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Directory } from './Directory.tsx';
import { projectionOf } from './Hologram.tsx';
import { useHint } from './Hint.tsx';
import { Hero } from './Hero.tsx';
import '../../styles/hud.css';

export function Hud(): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const shown = createMemo<RoomId | null>((prev) => {
    const now = state.room();
    return now.status === 'ready' && now.id ? now.id : prev ?? null;
  });
  const { words, turned } = useHint(shown);
  const home = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
    event.preventDefault();
    if (station.room.get().id === 'lobby') {
      station.focus(null, { travel: false });
      station.setView('wide');
    } else page.enter('lobby');
  };
  return (
    <section id="hud" aria-label="Station controls" class={{ hidden: state.room().status !== 'ready', inspecting: !!state.focused(), projecting: !!projectionOf(state) }}>
      <header>
        <a class="brand" href={page.urlFor('lobby')} onClick={home} aria-label={page.content.brand + ' · Lobby'} title="Lobby">
          <img src="/arcadia.svg" alt="" width="36" height="36" />
        </a>
        <Show when={shown()}>
          {(room) => <div class="location">
            <p class="kicker">{page.content.rooms[room()].kicker}</p>
            <div role={room() !== 'lobby' ? 'heading' : undefined} aria-level={room() !== 'lobby' ? 1 : undefined}>
              <Show when={room() !== 'lobby'} fallback={<span id="brand">{page.content.brand}</span>}>
                <span class="headline"><For each={page.content.rooms[room()].headline}>{(line) => line}</For></span>
              </Show>
              <span class="short-location">{roomCodes[room()]?.[2]}</span>
            </div>
          </div>}
        </Show>
      </header>
      <Directory room={shown()} hint={words()} />
      <Hero room={shown()} hint={turned() ? '' : words()} />
    </section>
  );
}
