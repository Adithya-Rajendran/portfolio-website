// The region of the inspect bar: the bar, the name of the thing in focus, the controls that load later, and the focus that comes back after a reading.
import { Dynamic, type JSX } from '@solidjs/web';
import { createSignal, flush, onSettled, type Component } from 'solid-js';
import type { Focused } from '../../engine/types.ts';
import { useStation } from '../state/station.ts';
import '../../styles/bar.css';

export const BACK_TO = ['#ways [aria-current]', '#enter:not([hidden])', '#ways [data-option]', '.hero .cta', '#back'];

export function backTarget(doc: Document): HTMLElement | null {
  for (const sel of BACK_TO) {
    const el = doc.querySelector<HTMLElement>(sel);
    if (el) return el;
  }
  return null;
}

export interface ControlsProps {
  root: () => HTMLElement;
}

export function Bar(): JSX.Element {
  const { station, state } = useStation();
  const [controls, setControls] = createSignal<Component<ControlsProps> | undefined>(undefined);
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    let asked = false, reading: string | null = null;
    const load = (f: Focused | null) => {
      if (!f || asked) return;
      asked = true;
      import('./InspectBar.tsx').then((m) => setControls(() => m.InspectBar), (e: unknown) => console.error('The inspect bar did not load: ' + (e instanceof Error ? e.message : String(e))));
    };
    const back = () => {
      flush();
      const now = document.activeElement;
      if (now && now !== document.body && !now.closest('#reader')) return;
      backTarget(document)?.focus({ preventScroll: true });
    };
    const seen = (f: Focused | null) => {
      load(f);
      const room = station.room.get().id;
      if (f?.reads) { reading = room; return; }
      const was = reading;
      reading = null;
      if (was !== null && was === room) void Promise.resolve().then(back);
    };
    load(station.focused.get());
    return station.focused.subscribe(seen);
  });
  return (
    <div id="inspectbar" ref={(el) => { root = el; }} hidden={!state.focused()} class={{ aside: !!state.focused()?.aside }}>
      <span id="named" aria-live="polite" title={state.focused()?.name ?? ''}>{state.focused()?.name ?? ''}</span>
      {controls() ? <Dynamic component={controls()} root={() => root!} /> : null}
    </div>
  );
}
