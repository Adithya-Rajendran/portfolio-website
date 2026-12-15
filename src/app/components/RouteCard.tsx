// The screen-resolution copy of the focused Navigation card.
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';
import { useStation } from '../state/station.ts';

export function RouteCard(): JSX.Element {
  const { station } = useStation();
  let box!: HTMLDivElement;
  onSettled(() => {
    let last: ReturnType<NonNullable<typeof station.routeCard>> = null;
    function paint() {
      const card = station.routeCard?.() ?? null;
      if (card === last) return;
      last = card;
      if (!card) { box.hidden = true; box.replaceChildren(); return; }
      const { image, rect, label } = card;
      if (image !== box.firstChild) {
        image.style.display = 'block'; image.style.width = '100%'; image.style.height = '100%';
        box.replaceChildren(image); box.setAttribute('aria-label', label);
      }
      box.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
      box.style.width = `${rect.width}px`; box.style.height = `${rect.height}px`;
      box.hidden = false;
    }
    paint();
    const stop = station.onFrame(paint);
    return () => { stop(); box.replaceChildren(); };
  });
  return <div id="route-card" role="img" hidden ref={(el) => { box = el; }}
    style={{ position: 'fixed', left: '0', top: '0', 'z-index': '1', 'pointer-events': 'none' }} />;
}
