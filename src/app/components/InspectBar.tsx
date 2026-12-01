// The controls of the inspect bar: the toolbar of BACK and the tour, the ways of a door, the list of choices, READ, the keys of the bar and the area it covers.
import { Dynamic, type JSX } from '@solidjs/web';
import { Show, createEffect, createSignal, onSettled, type Component } from 'solid-js';
import type { Focused, Rect } from '../../engine/types.ts';
import { useContent } from '../state/content.ts';
import { useStation } from '../state/station.ts';
import { Listbox } from '../ui/Listbox.tsx';
import { Tool, Toolbar } from '../ui/Toolbar.tsx';
import type { ControlsProps } from './Bar.tsx';
import type { StopsProps } from './Stops.tsx';

export const TOOLS_LABEL = 'Inspect controls';
export const CHOICES_LABEL = 'Catalogue volumes';
export const PHONE = '(max-width: 720px)';
const PARTS = 'button, #named, [role="listbox"], [role="menu"]';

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
  const read = root.querySelector<HTMLElement>('#enter[hidden]');
  if (read) read.hidden = false;
  const at = root.getBoundingClientRect();
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const el of root.querySelectorAll<HTMLElement>(PARTS)) {
    const r = laid(el, root, at);
    if (!r || !r.width || !r.height) continue;
    left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.left + r.width); bottom = Math.max(bottom, r.top + r.height);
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
    if (i === held && i === now.current && matchMedia(PHONE).matches) setOpened(opened() === now.pick ? null : now.pick);
    else setOpened(null);
  };

  onSettled(() => {
    const root = props.root();
    const again = (e: KeyboardEvent) => {
      const i = optionOf(e), now = station.focused.get();
      if (e.key !== 'Enter' || i === null || !now || i !== now.current) return;
      if (now.canRead) station.read();
      else if (matchMedia(PHONE).matches && opened() !== now.pick) setOpened(now.pick);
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
      <Toolbar label={TOOLS_LABEL}>
        <Tool id="back" onPress={() => station.back()}>{f()?.backLabel ?? ''}</Tool>
        <Tool id="prev" label="Previous" onPress={() => station.step(-1)}>‹</Tool>
        <span id="count">{f() ? `${f()!.tour.index + 1} / ${f()!.tour.count}` : ''}</span>
        <Tool id="next" label="Next" onPress={() => station.step(1)}>›</Tool>
      </Toolbar>
      <span id="ways" class={{ list: !!f()?.list, chosen: folded() }} onPointerDown={down} onClick={press}>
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
        <Show when={f()?.options}>
          {(choices) => <Listbox label={CHOICES_LABEL} choices={choices()} current={f()?.current ?? -1} onChoose={(i) => station.choose(i)} />}
        </Show>
        <Show when={f()?.readLabel}>
          <button id="enter" type="button" hidden={!f()?.canRead} aria-label={words.readThis} onClick={() => { if (station.focused.get()?.canRead) station.read(); }}>{f()?.readLabel}</button>
        </Show>
      </span>
    </>
  );
}
