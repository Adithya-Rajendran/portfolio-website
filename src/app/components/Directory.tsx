// The room directory, interactive object list and rendering controls.
import type { JSX } from '@solidjs/web';
import { closeOnBackdrop } from '../../tap.ts';
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import { doorLabel, doorRoutes, roomCodes } from '../../content/locations.ts';
import { getTextureQuality, setTextureQuality, type TextureQuality } from '../../engine/room/streaming.ts';
import type { StationPick } from '../../engine/types.ts';
import { soundSwitch, type SoundMode } from '../sound/control.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Hologram } from './Hologram.tsx';
import { ScrollKeys } from './ScrollKeys.tsx';
import { caption, importance, sign, visit } from './points.ts';
import '../../styles/directory.css';

const tabs = ['This room', 'All rooms', 'Settings'] as const;
type Tab = (typeof tabs)[number];
const detail: [TextureQuality, string, string][] = [
  ['auto', 'Auto', 'Match this device and connection'],
  ['economy', 'Economy', 'Keep downloads small'],
  ['balanced', 'Balanced', 'Sharper surfaces and reflections'],
  ['ultra', 'Ultra', 'Full detail on supported devices'],
];

const icons = {
  quiet: 'M3 9v6h4l5 4V5L7 9ZM16 10l5 5m-5 0 5-5',
  sound: 'M3 9v6h4l5 4V5L7 9ZM16 9a4 4 0 0 1 0 6M18 5.5a8 8 0 0 1 0 13',
  list: 'M4 5h2v2H4zM10 6h10M4 11h2v2H4zM10 12h10M4 17h2v2H4zM10 18h10',
  rooms: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  tune: 'M3 6h4m5 0h9M3 18h9m5 0h4M9.5 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5M14.5 15.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5',
  next: 'M5 12h14m-6-6 6 6-6 6',
  close: 'M5 5l14 14M5 19 19 5',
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
  if (point.kind === 'door' && !point.stops) return 'Return to the Lobby';
  return caption(point);
}

export function Directory(): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const [tab, setTab] = createSignal<Tab>('This room');
  const [labels, setLabels] = createSignal(!document.documentElement.hasAttribute('data-no-labels'));
  const [quality, setQuality] = createSignal(getTextureQuality());
  const [sound, setSound] = createSignal<SoundMode>('off');
  const audio = soundSwitch(station, setSound);
  const audible = () => sound() === 'on' || sound() === 'starting';
  const level = () => ({ on: 'On', starting: 'Starting…', off: 'Off', unavailable: 'Unavailable' })[sound()];
  const supported = typeof AudioContext === 'function';
  const current = () => state.room().id ?? '';
  const objects = createMemo(() => [...state.picks()].sort((a, b) => importance(b) - importance(a)));
  const entries = Object.keys(roomCodes).filter((key) => Object.hasOwn(page.content.rooms, key));
  let sheet!: HTMLDialogElement, list!: HTMLDivElement;
  const close = () => { if (sheet?.open) sheet.close(); };
  function reveal(next: Tab) {
    setTab(next);
    if (!sheet.open) {
      sheet.dataset.origin = next === 'All rooms' ? 'top' : 'bottom';
      sheet.showModal();
    }
    list.scrollTop = 0;
  }
  function navigate(e: KeyboardEvent) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !(e.target instanceof HTMLElement)) return;
    const section = e.target.closest('.directory-tabs');
    const row = e.target.closest('.selection');
    if (!section && !row) return;
    const items = Array.from((section ?? row)!.querySelectorAll<HTMLElement>('button, a'));
    const at = items.indexOf(e.target);
    if (at < 0) return;
    const step = e.key === (section ? 'ArrowLeft' : 'ArrowUp') ? -1 : e.key === (section ? 'ArrowRight' : 'ArrowDown') ? 1 : 0;
    let next: HTMLElement | null = null;
    if (e.key === 'Home') next = items[0];
    else if (e.key === 'End') next = items.at(-1)!;
    else if (section && e.key === 'ArrowDown') next = list.querySelector('a, button, input:checked');
    else if (step) next = items[(at + step + items.length) % items.length];
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    next.focus();
    if (section?.contains(next)) next.click();
  }
  function toggle() {
    const next = !labels();
    document.documentElement.toggleAttribute('data-no-labels', !next);
    setLabels(next);
  }
  const select = (key: TextureQuality) => { setTextureQuality(key); setQuality(key); };
  function change(e: MouseEvent, id: string) {
    if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    close();
    if (id === current()) { station.focus(null); station.setView('wide'); }
    else page.enter(id);
  }
  createEffect(() => state.room().status, (s) => { if (s !== 'ready') close(); });
  function connect(el: HTMLDialogElement) {
    sheet = el;
    closeOnBackdrop(el);
  }
  onCleanup(close);
  onCleanup(audio.dispose);

  return <>
    <button class="room-toggle" type="button" aria-haspopup="dialog" aria-controls="directory" onClick={() => reveal('All rooms')}>
      {icon('rooms')} Rooms
    </button>
    <div class="instruments" role="group" aria-label="Explore the station">
      <button class="open-points" type="button" aria-haspopup="dialog" aria-controls="directory" onClick={() => reveal('This room')}>
        {icon('list')}<span>Explore room</span>
      </button>
      <button type="button" class="label-toggle" onClick={toggle} aria-label="Object labels"
        title={labels() ? 'Hide object labels' : 'Show object labels'} aria-pressed={labels() ? 'true' : 'false'}>
        {labels() ? icon('eye') : icon('hidden')}
      </button>
      <Show when={supported}>
        <button type="button" class="audio-toggle" aria-label="Station sounds" title={'Station sounds and music · ' + level()}
          aria-pressed={audible() ? 'true' : 'false'} aria-busy={sound() === 'starting' ? 'true' : 'false'} onClick={() => void audio.toggle()}>
          {audible() ? icon('sound') : icon('quiet')}
        </button>
      </Show>
      <button type="button" class="configure" aria-label="Station settings" title="Station settings" aria-haspopup="dialog"
        aria-controls="directory" onClick={() => reveal('Settings')}>{icon('tune')}</button>
    </div>
    <dialog id="directory" class="hologram" ref={connect} aria-labelledby="directory-title" onKeyDown={navigate}>
      <Hologram edge="frame" />
      <div class="directory-content">
        <div class="directory-heading">
          <div>
            <small>{roomCodes[current()]?.[0]} &nbsp;/&nbsp; Arcadia Station</small>
            <h2 id="directory-title">{roomCodes[current()]?.[1]}</h2>
          </div>
          <button type="button" aria-label="Close directory" onClick={close}>{icon('close')}</button>
          <ScrollKeys label="Scroll directory" list={() => list} />
        </div>
        <div class="directory-tabs" role="group" aria-label="Directory sections">
          <For each={tabs}>
            {(section) => <button type="button" aria-pressed={tab() === section ? 'true' : 'false'}
              onClick={() => reveal(section)}>{section}</button>}
          </For>
        </div>
        <div class="directory-track holo-track">
          <div class="directory-body" id="directory-body" ref={(el) => { list = el; }}>
            <div>
              <Show when={tab() === 'This room'}>
                <ol class="selection objects">
                  <For each={objects()}>
                    {(point, i) => <For each={doorRoutes(point.stops)} fallback={
                      <li><button type="button" data-object={point.id} onClick={() => { close(); visit(station, point.id); }}>
                        <b>{current() === 'lobby' ? roomCodes.lobby[0] : String(i() + 1).padStart(2, '0')}</b>
                        <span>{sign(point)}<small>{subtitle(point)}</small></span>
                        {icon('next')}
                      </button></li>
                    }>
                      {(id) => <li><a href={page.urlFor(id)} onClick={(e) => change(e, id)}>
                        <b>{roomCodes[id][0]}</b><span>{doorLabel(id)}<small>{roomCodes[id][1]}</small></span>
                        {icon('next')}
                      </a></li>}
                    </For>}
                  </For>
                </ol>
              </Show>
              <Show when={tab() === 'All rooms'}>
                <ol class="selection cabins">
                  <For each={entries}>
                    {(id) => <li><a href={page.urlFor(id)} aria-current={current() === id ? 'page' : undefined} onClick={(e) => change(e, id)}>
                      <b>{roomCodes[id][0]}</b><span>{roomCodes[id][2]}
                        <small>{id === 'lobby' ? 'Station entrance' : roomCodes[id][1]}</small>
                      </span>{current() === id ? <em>Here</em> : icon('next')}
                    </a></li>}
                  </For>
                </ol>
              </Show>
              <Show when={tab() === 'Settings'}>
                <div class="settings">
                  <fieldset>
                    <legend>Texture quality</legend>
                    <For each={detail}>
                      {([key, name, note]) => <label class="render-option">
                        <input type="radio" name="textures" value={key} checked={quality() === key} onChange={() => select(key)} />
                        <span>{name}<small>{note}</small></span>
                      </label>}
                    </For>
                  </fieldset>
                  <fieldset>
                    <legend>Camera view</legend>
                    <For each={['wide', 'close'] as const}>
                      {(view) => <button type="button" aria-pressed={state.view() === view ? 'true' : 'false'}
                        onClick={() => { close(); station.focus(null); station.setView(view); }}>{view === 'wide' ? 'Wide' : 'Close-up'}</button>}
                    </For>
                  </fieldset>
                  <Show when={supported}>
                    <button class="labels" type="button" aria-label="Station sounds" aria-description="Room sounds and music" aria-pressed={audible() ? 'true' : 'false'}
                      aria-busy={sound() === 'starting' ? 'true' : 'false'} onClick={() => void audio.toggle()}>
                      {audible() ? icon('sound') : icon('quiet')} Station sounds <span role="status">{level()}</span>
                    </button>
                  </Show>
                  <button class="labels" type="button" aria-pressed={labels() ? 'true' : 'false'} onClick={toggle}>
                    {labels() ? icon('eye') : icon('hidden')} Object labels <span>{labels() ? 'On' : 'Off'}</span>
                  </button>
                </div>
              </Show>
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
