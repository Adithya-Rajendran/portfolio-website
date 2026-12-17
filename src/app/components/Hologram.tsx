// Projected panel anchors and light emitters.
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
