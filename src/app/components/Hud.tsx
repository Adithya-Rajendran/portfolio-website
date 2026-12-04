// The head-up display of a room: the brand, the nav, the hero, the facts and the hint.
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal } from 'solid-js';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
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
  const [controls, setControls] = createSignal(false);
  createEffect(() => !!shown(), (on) => {
    if (!on) return;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setControls(true)); });
    return () => cancelAnimationFrame(frame);
  });
  return (
    <div id="hud" class={{ hidden: state.room().status !== 'ready', inspecting: !!state.focused() }}>
      <header>
        <div class="brand"><span class="ring" aria-hidden="true" /><span id="brand">{page.content.brand}</span></div>
        <Nav room={shown()} />
      </header>
      <Hero room={shown()} controls={controls()} />
      <Facts room={shown()} />
    </div>
  );
}
