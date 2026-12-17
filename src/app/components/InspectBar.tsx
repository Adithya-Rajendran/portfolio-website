// The controls of the inspect bar: the toolbar of BACK and the tour, the ways of a door, the list of choices, READ, the keys of the bar and the area it covers.
import { Dynamic, type JSX } from '@solidjs/web';
import { Show, createEffect, createSignal, flush, onSettled, type Component } from 'solid-js';
import type { Focused, Rect } from '../../engine/types.ts';
import { useContent } from '../state/content.ts';
import { useStation } from '../state/station.ts';
import { HologramClose } from './Hologram.tsx';
import { ScrollKeys } from './ScrollKeys.tsx';
import { Listbox } from '../ui/Listbox.tsx';
import { Tool, Toolbar } from '../ui/Toolbar.tsx';
import type { ControlsProps } from './Bar.tsx';
import type { StopsProps } from './Stops.tsx';
import '../../styles/catalogue.css';

export const TOOLS_LABEL = 'Inspect controls';
export const CHOICES_LABEL = 'Catalogue volumes';
const LIST_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);
const PARTS = 'button, a, #named, [role="listbox"], [role="menu"]';

type Box = { left: number; top: number; width: number; height: number };

function laid(el: HTMLElement, root: HTMLElement, at: DOMRect): Box | null {
  if (!el.offsetWidth || !el.offsetHeight) return null;
  let x = 0, y = 0, n: HTMLElement | null = el;
  while (n && n !== root) {
    x += n.offsetLeft; y += n.offsetTop;
    const up = n.offsetParent as HTMLElement | null;
    if (up && up !== root) { x += up.clientLeft; y += up.clientTop; }
    n = up;
  }
  if (n !== root) return el.getBoundingClientRect();
  return { left: at.left + root.clientLeft + x, top: at.top + root.clientTop + y, width: el.offsetWidth, height: el.offsetHeight };
}

export function covering(root: HTMLElement): Rect | null {
  if (root.hidden) return null;
  if (root.classList.contains('hologram')) {
    const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = root;
    const live = root.getBoundingClientRect();
    const left = Math.min(x, live.left), top = Math.min(y, live.top);
    const right = Math.max(x + width, live.right), bottom = Math.max(y + height, live.bottom);
    return { x: left, y: top, left, top, right, bottom, width: right - left, height: bottom - top };
  }
  const read = root.querySelector<HTMLElement>('#enter[hidden]');
  if (read) read.hidden = false;
  const at = root.getBoundingClientRect();
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const el of root.querySelectorAll<HTMLElement>(PARTS)) {
    const r = laid(el, root, at);
    if (!r || !r.width || !r.height) continue;
    const live = el.getBoundingClientRect();
    left = Math.min(left, r.left, live.left); top = Math.min(top, r.top, live.top);
    right = Math.max(right, r.left + r.width, live.right); bottom = Math.max(bottom, r.top + r.height, live.bottom);
  }
  if (read) read.hidden = true;
  return right > left ? { left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top } : null;
}

const optionOf = (e: Event): number | null => {
  const at = e.target instanceof Element ? e.target.closest('[data-option]') : null;
  return at ? Number(at.getAttribute('data-option')) : null;
};

export function InspectBar(props: ControlsProps): JSX.Element {
  const { station, state } = useStation();
  const words = useContent().reader;
  const [opened, setOpened] = createSignal<string | null>(null);
  const [stops, setStops] = createSignal<Component<StopsProps> | undefined>(undefined);
  const f = () => state.focused();
  const path = () => state.picks().find((item) => item.id === f()?.pick)?.path;
  const plans = () => path() === '/portfolio/personal-website/';
  const label = () => {
    const url = path();
    if (url?.startsWith('/blog/') || f()?.list) return 'note';
    if (url?.startsWith('/portfolio/')) return 'project';
    if (url?.startsWith('/about/')) return 'bio';
    return '';
  };
  const folded = () => {
    const now = f();
    return !!now && now.current >= 0 && opened() !== now.pick;
  };
  const measure = () => { station.setCovered('bar', covering(props.root())); };
  createEffect(() => [f(), folded()], () => measure());

  let was: number | null = null;
  const down = (e: PointerEvent) => {
    const i = optionOf(e);
    was = i !== null && i === station.focused.get()?.current ? i : null;
  };
  const press = (e: MouseEvent) => {
    const i = optionOf(e), now = station.focused.get(), held = was;
    was = null;
    if (i === null || !now) return;
    if (i === held && i === now.current && now.list) setOpened(opened() === now.pick ? null : now.pick);
    else setOpened(null);
  };

  onSettled(() => {
    const root = props.root();
    const again = (e: KeyboardEvent) => {
      const i = optionOf(e), now = station.focused.get();
      if (i === null || !now || i !== now.current) return;
      if (folded() && now.list &&
          (LIST_KEYS.has(e.key) || (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey))) {
        setOpened(now.pick);
        flush();
        return;
      }
      if (e.key !== 'Enter') return;
      if (now.canRead) station.read();
      else if (now.list && opened() !== now.pick) setOpened(now.pick);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const keep = (e: KeyboardEvent) => {
      const at = e.target instanceof Element && root.contains(e.target) ? e.target : null;
      if (!at) return;
      const side = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (e.key === 'Enter' || (e.key === 'Escape' && at.closest('[role="menu"]')) || (side && at.closest('[role="toolbar"]'))) e.stopPropagation();
    };
    let asked = false;
    const load = (now: Focused | null) => {
      if (asked || !now || now.ways.length < 2) return;
      asked = true;
      import('./Stops.tsx').then((m) => setStops(() => m.Stops), (e: unknown) => console.error('The stops did not load: ' + (e instanceof Error ? e.message : String(e))));
    };
    const sized = new ResizeObserver(() => measure());
    root.addEventListener('keydown', again, true);
    document.addEventListener('keydown', keep);
    addEventListener('resize', measure);
    sized.observe(root);
    const ways = root.querySelector('#ways');
    if (ways) sized.observe(ways);
    load(station.focused.get());
    const stop = station.focused.subscribe(load);
    measure();
    return () => {
      stop();
      root.removeEventListener('keydown', again, true);
      document.removeEventListener('keydown', keep);
      removeEventListener('resize', measure);
      sized.disconnect();
      station.setCovered('bar', null);
    };
  });

  return (
    <>
      <Show when={f()?.list || props.projection} fallback={
        <Toolbar label={TOOLS_LABEL}>
          <Tool id="back" label={f()?.backLabel && f()?.backLabel !== '←  BACK' ? f()?.backLabel : 'Back to room'} onPress={() => station.back()}>
            <span class="holo-cross" aria-hidden="true" />
          </Tool>
          <Tool id="prev" label="Previous room stop" onPress={() => station.step(-1)}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m11 3-6 6 6 6" /></svg>
          </Tool>
          <span class="room-stop"><span class="stop-label">Stop </span><span id="count">{f() ? `${f()!.tour.index + 1} / ${f()!.tour.count}` : ''}</span></span>
          <Tool id="next" label="Next room stop" onPress={() => station.step(1)}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m7 3 6 6-6 6" /></svg>
          </Tool>
        </Toolbar>
      }>
        <HologramClose id="back" label={f()?.list ? 'Back to library' : 'Back to Atrium'} close={() => station.back()} />
      </Show>
      <span id="ways" class={{ list: !!f()?.list, chosen: folded(), 'holo-track': !!f()?.list && !folded() }} onPointerDown={down} onClick={press}>
        <Show when={f()?.ways.length === 1 ? f()!.ways[0] : null}>
          {(way) => (
            <button type="button" data-to={way().to} disabled={!way().to} onClick={() => { if (way().to) station.travel(way().to); }}>
              {way().label}{way().to ? '  →' : '  ·  NOT YET OPEN'}
            </button>
          )}
        </Show>
        <Show when={(f()?.ways.length ?? 0) > 1 ? stops() : undefined}>
          {(view) => <Dynamic component={view()} label={f()?.verb ?? ''} ways={f()?.ways ?? []} onShown={measure} />}
        </Show>
        <Show when={f()?.name === 'TELESCOPE'}>
          <div role="group" aria-label="Telescope magnification" class="magnification">
            {['1×', '2×', '4×'].map((label, i) => <button type="button" aria-pressed={f()?.current === i ? 'true' : 'false'} onClick={() => station.choose(i)}>{label}</button>)}
          </div>
        </Show>
        <Show when={f()?.name !== 'TELESCOPE' ? f()?.options : null}>
          {(choices) => <Listbox label={CHOICES_LABEL} choices={choices()} current={f()?.current ?? -1} onChoose={(i) => station.choose(i)} />}
        </Show>
        <Show when={f()?.list}>
          <span class={{ delivery: true, retrieving: !!f()?.retrieving }} role="status">
            {f()?.retrieving ? 'Drone en route' : f()?.canRead ? 'Note delivered' : 'Choose a note for the drone to bring.'}
          </span>
        </Show>
        <Show when={f()?.readLabel}>
          <button id="enter" type="button" hidden={!f()?.canRead} aria-label={f()?.retrieving ? 'Read now' : label() ? 'Read ' + label() : words.readThis}
            onClick={() => { if (station.focused.get()?.canRead) station.read(); }}>
            Read<span>{f()?.retrieving ? ' now' : label() ? ' ' + label() : ''}</span><b aria-hidden="true">→</b>
          </button>
        </Show>
        <Show when={plans()}>
          <a class="plans" href="/station/"><span>Station </span>plans ↗</a>
        </Show>
      </span>
      <Show when={f()?.list && !folded()}>
        <ScrollKeys label="Scroll field notes" list={() => props.root().querySelector('#ways .choices')} />
      </Show>
    </>
  );
}
