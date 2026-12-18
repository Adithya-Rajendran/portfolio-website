// The room directory, interactive object list and rendering controls.
import type { JSX } from '@solidjs/web';
import { closeOnBackdrop, openDialog } from '../../tap.ts';
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import { roomCodes } from '../../content/locations.ts';
import { getTextureQuality, setTextureQuality, type TextureQuality } from '../../engine/room/streaming.ts';
import type { RoomId, StationPick } from '../../engine/types.ts';
import { soundSwitch, type SoundMode } from '../sound/control.ts';
import { useStation } from '../state/station.ts';
import { Hologram, HologramClose } from './Hologram.tsx';
import { navigateItems } from '../../content/navigation.ts';
import { CameraViews, Nav } from './Nav.tsx';
import { Facts } from './Facts.tsx';
import { Shortcuts } from './Hero.tsx';
import { ScrollKeys } from './ScrollKeys.tsx';
import { caption, importance, sign, visit } from './points.ts';
import '../../styles/directory.css';

const tabs = ['All rooms', 'This room', 'Settings'] as const;
type Tab = (typeof tabs)[number];
const detail: [TextureQuality, string, string][] = [
  ['auto', 'Auto', 'Match this device and connection'],
  ['economy', 'Performance', 'Smaller downloads and faster rendering'],
  ['balanced', 'Balanced', 'Detailed textures and smooth motion'],
  ['ultra', 'Quality', 'Finer edges and sharper reflections'],
];

const icons = {
  quiet: 'M3 9v6h4l5 4V5L7 9ZM16 10l5 5m-5 0 5-5',
  sound: 'M3 9v6h4l5 4V5L7 9ZM16 9a4 4 0 0 1 0 6M18 5.5a8 8 0 0 1 0 13',
  rooms: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  next: 'M5 12h14m-6-6 6 6-6 6',
  eye: 'M2 12C7 3 17 3 22 12 17 21 7 21 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  hidden: 'M3 3l18 18M4 8l-2 4Q7 20 15 18M9 6q8-2 13 6l-2 3',
};

function icon(id: keyof typeof icons) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" aria-hidden="true"><path d={icons[id]} /></svg>;
}

function subtitle(point: StationPick) {
  if (point.kind === 'terminal') return 'Use the library retrieval drone';
  if (point.kind === 'contact') return 'LinkedIn, GitHub and résumé';
  const description = caption(point);
  return description === sign(point) ? point.verb : description;
}

export function Directory(props: { room: RoomId | null; hint: string }): JSX.Element {
  const { station, state } = useStation();
  const [tab, setTab] = createSignal<Tab>('All rooms');
  const [labels, setLabels] = createSignal(!document.documentElement.hasAttribute('data-no-labels'));
  const [quality, setQuality] = createSignal(getTextureQuality());
  const [sound, setSound] = createSignal<SoundMode>('off');
  const audio = soundSwitch(station, setSound);
  const audible = () => sound() === 'on' || sound() === 'starting';
  const level = () => ({ on: 'On', starting: 'Starting…', off: 'Off', unavailable: 'Unavailable' })[sound()];
  const supported = typeof AudioContext === 'function';
  const current = () => props.room ?? '';
  const objects = createMemo(() => state.picks().filter((pick) => pick.kind !== 'door').sort((a, b) => importance(b) - importance(a)));
  let sheet!: HTMLDialogElement, list!: HTMLDivElement;
  const close = () => { if (sheet?.open) sheet.close(); };
  function reveal(opener: HTMLButtonElement) {
    setTab('All rooms');
    openDialog(sheet, opener);
    sheet.querySelector<HTMLElement>('[role=tab]')?.focus({ preventScroll: true });
    list.scrollTop = 0;
  }
  function toggle() {
    const next = !labels();
    document.documentElement.toggleAttribute('data-no-labels', !next);
    setLabels(next);
  }
  const select = (key: TextureQuality) => { setTextureQuality(key); setQuality(key); };
  createEffect(() => state.room().status, (s) => { if (s !== 'ready') close(); });
  function connect(el: HTMLDialogElement) {
    sheet = el;
    closeOnBackdrop(el);
  }
  onCleanup(close);
  onCleanup(audio.dispose);

  return <>
    <div class="instruments" role="group" aria-label="Explore the station">
      <button class="room-toggle" type="button" aria-haspopup="dialog" aria-controls="directory" onClick={(e) => reveal(e.currentTarget)}>
        {icon('rooms')} Rooms
      </button>
      <Show when={supported}>
        <button type="button" class="audio-toggle" aria-label="Station sounds" title={'Station sounds and music · ' + level()}
          aria-pressed={audible() ? 'true' : 'false'} aria-busy={sound() === 'starting' ? 'true' : 'false'} onClick={() => void audio.toggle()}>
          {audible() ? icon('sound') : icon('quiet')}
        </button>
      </Show>
    </div>
    <dialog id="directory" class="hologram" ref={connect} aria-labelledby="directory-title">
      <Hologram edge="frame" />
      <div class="directory-content">
        <div class="directory-heading">
          <div>
            <small>{roomCodes[current()]?.[0]} &nbsp;/&nbsp; Arcadia Station</small>
            <h2 id="directory-title">{roomCodes[current()]?.[1]}</h2>
          </div>
          <HologramClose label="Close directory" close={close} />
          <ScrollKeys label="Scroll directory" list={() => list} />
        </div>
        <div class="directory-tabs" role="tablist" aria-label="Directory sections" onKeyDown={(event) => navigateItems(event, list)}>
          <For each={tabs}>
            {(section, i) => <button type="button" role="tab" id={'room-tab-' + i()} aria-controls={'room-panel-' + i()}
              aria-selected={tab() === section ? 'true' : 'false'} tabindex={tab() === section ? 0 : -1}
              onClick={() => { setTab(section); list.scrollTop = 0; }}>{section}</button>}
          </For>
        </div>
        <div class="directory-track holo-track">
          <div class="directory-body" id="directory-body" ref={(el) => { list = el; }}>
            <div>
              <div role="tabpanel" id="room-panel-0" aria-labelledby="room-tab-0" hidden={tab() !== 'All rooms'}>
                <Nav room={props.room} close={close} />
              </div>
              <div role="tabpanel" id="room-panel-1" aria-labelledby="room-tab-1" hidden={tab() !== 'This room'} onKeyDown={navigateItems}>
                <Shortcuts room={props.room} close={close} />
                <ol class="selection objects">
                  <For each={objects()}>
                    {(point, i) => <li>
                      <button type="button" data-object={point.id} onClick={() => { close(); visit(station, point.id); }}>
                        <b>{String(i() + 1).padStart(2, '0')}</b>
                        <span>{sign(point)}<small>{subtitle(point)}</small></span>
                        {icon('next')}
                      </button>
                    </li>}
                  </For>
                </ol>
                <Facts room={props.room} hint={props.hint} />
              </div>
              <div role="tabpanel" id="room-panel-2" aria-labelledby="room-tab-2" hidden={tab() !== 'Settings'}>
                <div class="settings">
                  <CameraViews room={props.room} close={close} />
                  <button class="labels label-toggle" type="button" aria-label="Object labels" aria-pressed={labels() ? 'true' : 'false'} onClick={toggle}>
                    {labels() ? icon('eye') : icon('hidden')} Object labels <span>{labels() ? 'On' : 'Off'}</span>
                  </button>
                  <fieldset>
                    <legend>Graphics</legend>
                    <For each={detail}>
                      {([key, name, note]) => <label class="render-option">
                        <input type="radio" name="textures" value={key} checked={quality() === key} onChange={() => select(key)} />
                        <span>{name}<small>{note}</small></span>
                      </label>}
                    </For>
                  </fieldset>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="directory-links">
          <a href="/?view=orbit">Back to orbit</a>
          <a href="/station/">Station plans {icon('next')}</a>
        </div>
      </div>
    </dialog>
  </>;
}
