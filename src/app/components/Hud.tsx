// The head-up display of a room: the brand, the nav, the hero, the facts and the hint.
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Directory } from './Directory.tsx';
import { Facts } from './Facts.tsx';
import { projectionOf } from './Hologram.tsx';
import { Hero } from './Hero.tsx';
import { Nav } from './Nav.tsx';
import '../../styles/hud.css';

export function Hud(): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const shown = createMemo<RoomId | null>((prev) => {
    const now = state.room();
    return now.status === 'ready' && now.id ? now.id : prev ?? null;
  });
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
        <a class="brand" href={page.urlFor('lobby')} onClick={home} aria-label="Arcadia Station · Lobby" title="Lobby">
          <img src="/arcadia.svg" alt="" width="36" height="36" />
          <span id="brand">{page.content.brand}</span><span class="home-label">Lobby</span>
        </a>
        <Nav room={shown()} />
      </header>
      <Directory />
      <Hero room={shown()} />
      <Facts room={shown()} />
    </section>
  );
}
