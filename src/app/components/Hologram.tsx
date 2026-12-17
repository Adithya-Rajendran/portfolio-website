// Projected panel anchors, light emitters, close controls and keyboard navigation.
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';
import { useStation, type StationState } from '../state/station.ts';
import '../../styles/hologram.css';

export function projectionOf(state: StationState) {
  const f = state.focused();
  if (!f || f.reads) return null;
  if (f.list) return 'catalogue';
  if (state.room().id === 'lobby' && state.picks().some((pick) => pick.id === f.pick && pick.surface === 'projection')) return 'station';
  return null;
}

export function navigateItems(event: KeyboardEvent & { currentTarget: HTMLElement }, tabBody?: HTMLElement) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!(event.target instanceof HTMLElement)) return;
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, a[href]'));
  const index = items.indexOf(event.target);
  if (index === -1) return;
  let next: HTMLElement | null = null;
  switch (event.key) {
    case 'Home': next = items[0]; break;
    case 'End': next = items.at(-1)!; break;
    case 'ArrowDown':
      next = tabBody ? tabBody.querySelector('a[href], button:enabled, input:checked') : items[(index + 1) % items.length];
      break;
    case 'ArrowUp': if (!tabBody) next = items.at(index - 1)!; break;
    case 'ArrowLeft': if (tabBody) next = items.at(index - 1)!; break;
    case 'ArrowRight': if (tabBody) next = items[(index + 1) % items.length]; break;
  }
  if (!next) return;
  event.preventDefault();
  event.stopPropagation();
  next.focus();
  if (tabBody && event.currentTarget.contains(next)) next.click();
}

export function HologramClose(props: { id?: string; label: string; close: () => void }): JSX.Element {
  return <button type="button" id={props.id} class="holo-key holo-close" aria-label={props.label} onClick={() => props.close()}>
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m3 3 12 12M3 15 15 3" /></svg>
  </button>;
}

export function Hologram(props: { edge: 'base' | 'left' | 'right' | 'frame'; anchor?: number }): JSX.Element {
  const { station } = useStation();
  let light!: HTMLDivElement;
  onSettled(() => {
    if (light.dataset.edge !== 'base') return;
    const panel = light.parentElement!;
    let x = 0, y = 0, settled = false;
    const position = () => {
      const moving = station.gliding.get();
      if (settled && !moving) return;
      const focus = station.focused.get();
      const box = focus && station.rectOf(focus.pick);
      if (!box) return;
      const nextX = Math.round(box.left + box.width / 2);
      const nextY = Math.round(box.top + box.height * (props.anchor ?? .5));
      settled = !moving && x === nextX && y === nextY;
      if (nextX !== x) panel.style.setProperty('--source-x', (x = nextX) + 'px');
      if (nextY !== y) panel.style.setProperty('--source-y', (y = nextY) + 'px');
    };
    const resize = () => { settled = false; };
    const stop = station.onFrame(position);
    position();
    addEventListener('resize', resize);
    return () => {
      stop();
      removeEventListener('resize', resize);
      panel.style.removeProperty('--source-x');
      panel.style.removeProperty('--source-y');
    };
  });
  return <div class="holo-light" ref={(el) => { light = el; }} data-edge={props.edge} aria-hidden="true"><span class="holo-ray" /><span class="holo-origin" /></div>;
}
