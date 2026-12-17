// The Atrium model's measurements and destinations.
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import design from '../../../station/design.json';
import { roomCodes } from '../../content/locations.ts';
import { rotation } from '../../station/figures.ts';
import { usePage } from '../state/page.ts';
import { Hologram } from './Hologram.tsx';
import { navigateItems } from '../../content/navigation.ts';
import '../../styles/station-card.css';

const { spin, habitat, structure, orbit } = design;
const gravity = rotation(spin, spin.rpm).floor;

export function StationFacts(): JSX.Element {
  return <section class="station-data" aria-label="Station design">
    <p>Design parameters</p>
    <dl>
      <div class="detail"><dt>Orbit height</dt><dd>{orbit.altitudeKm} km</dd></div>
      <div class="detail"><dt>Ring diameter</dt><dd>{structure.rimOuter * 2} m</dd></div>
      <div><dt>Floor radius</dt><dd>{spin.radius} m</dd></div>
      <div><dt>Spin rate</dt><dd>±{spin.rpm} rpm</dd></div>
      <div><dt>Gravity</dt><dd>{gravity.toFixed(2)} g</dd></div>
      <div class="detail"><dt>Crew</dt><dd>{habitat.crew}</dd></div>
    </dl>
  </section>;
}

export function StationDirectory(): JSX.Element {
  const page = usePage();
  const rooms = spin.rotors.flatMap((ring) => ring.locations).filter((id) => Object.hasOwn(page.content.rooms, id));
  function go(event: MouseEvent, id: string) {
    if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    page.enter(id);
  }
  return <nav class="station-stops hologram" aria-label="Visit a module" onKeyDown={navigateItems}>
    <p>Room directory</p>
    <For each={rooms}>{(id) => <Show when={id !== 'lobby'} fallback={
      <span aria-current="location"><b>{roomCodes[id][0]}</b>{roomCodes[id][2]}<em>Here</em></span>
    }>
      <a href={page.urlFor(id)} onClick={(e) => go(e, id)}>
        <b>{roomCodes[id][0]}</b>{roomCodes[id][2]}<span aria-hidden="true">→</span>
      </a>
    </Show>}</For>
    <Hologram edge="left" entries="a[href]" />
  </nav>;
}
