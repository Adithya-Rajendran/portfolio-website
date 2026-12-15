// The head-up display of a room: the brand, the nav, the hero, the facts and the hint.
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Directory } from './Directory.tsx';
import { Facts } from './Facts.tsx';
import { Hero } from './Hero.tsx';
import { Nav } from './Nav.tsx';
import '../../styles/hud.css';

export function Hud(): JSX.Element {
  const { state } = useStation();
  const page = usePage();
  const shown = createMemo<RoomId | null>((prev) => {
    const now = state.room();
    return now.status === 'ready' && now.id ? now.id : prev ?? null;
  });
  return (
    <section id="hud" aria-label="Station controls" class={{ hidden: state.room().status !== 'ready', inspecting: !!state.focused() }}>
      <header>
        <a class="brand" href="/?view=orbit" aria-label="Arcadia Station · Back to orbit">
          <img src="/arcadia.svg" alt="" width="36" height="36" />
          <span id="brand">{page.content.brand}</span>
        </a>
        <Nav room={shown()} />
      </header>
      <Directory />
      <Hero room={shown()} />
      <Facts room={shown()} />
    </section>
  );
}
