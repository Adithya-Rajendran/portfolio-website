// Hologram scrolling, focus tracking, progress and navigation buttons.
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';

export function ScrollKeys(props: { label: string; list: () => HTMLElement | null }): JSX.Element {
  let up!: HTMLButtonElement, down!: HTMLButtonElement;
  let step = (_direction: number) => {};
  onSettled(() => {
    const list = props.list();
    if (!list) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, goal = 0, last = 0;
    const limit = () => Math.max(0, list.scrollHeight - list.clientHeight);
    const controls = up.parentElement!;
    const rail = list.parentElement!;
    if (list.id) {
      up.setAttribute('aria-controls', list.id);
      down.setAttribute('aria-controls', list.id);
    }
    const indicate = () => {
      const end = limit();
      up.disabled = list.scrollTop < 1;
      down.disabled = list.scrollTop >= end - 1;
      controls.hidden = !end;
      rail.style.setProperty('--extent', (end ? 100 * list.clientHeight / list.scrollHeight : 0) + '%');
      rail.style.setProperty('--scroll', (end ? 100 * list.scrollTop / list.scrollHeight : 0) + '%');
    };
    const cancel = () => { cancelAnimationFrame(frame); frame = 0; };
    const tick = (now: number) => {
      goal = Math.min(limit(), goal);
      const distance = goal - list.scrollTop;
      const mix = 1 - Math.exp(-Math.min(60, now - last) / 78);
      last = now;
      if (Math.abs(distance) < 1.5) { list.scrollTop = goal; frame = 0; return; }
      const before = list.scrollTop;
      list.scrollTop += Math.sign(distance) * Math.max(1, Math.abs(distance) * mix);
      if (list.scrollTop === before) { frame = 0; return; }
      frame = requestAnimationFrame(tick);
    };
    const shift = (delta: number) => {
      goal = Math.max(0, Math.min(limit(), (frame ? goal : list.scrollTop) + delta));
      if (motion.matches) { cancel(); list.scrollTop = goal; }
      else if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
    };
    step = (direction) => shift(direction * Math.max(48, list.clientHeight * .78));
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || !e.deltaY || !limit()) return;
      e.preventDefault();
      shift(e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? list.clientHeight : 1));
    };
    const follow = () => {
      cancel();
      const item = document.activeElement;
      if (!(item instanceof HTMLElement) || !list.contains(item) || !item.hasAttribute('data-option')) return;
      const bottom = item.offsetTop + item.offsetHeight;
      if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    };
    const panel = list.closest('.hologram') ?? list;
    const interrupt = (event: Event) => {
      if (event.target instanceof Node && !controls.contains(event.target)) cancel();
    };
    const resize = new ResizeObserver(() => { follow(); indicate(); });
    resize.observe(list);
    for (const child of list.children) resize.observe(child);
    const ac = new AbortController();
    const { signal } = ac;
    panel.addEventListener('close', cancel, { signal });
    list.addEventListener('wheel', wheel, { passive: false, signal });
    list.addEventListener('scroll', indicate, { passive: true, signal });
    list.addEventListener('focusin', follow, { signal });
    for (const type of ['pointerdown', 'keydown', 'click']) panel.addEventListener(type, interrupt, { capture: true, signal });
    motion.addEventListener('change', cancel, { signal });
    indicate();
    return () => { cancel(); resize.disconnect(); ac.abort(); };
  });
  return <span class="holo-scroll" role="group" aria-label={props.label}>
    <button class="holo-key" ref={(el) => { up = el; }} type="button" aria-label="Scroll up" onClick={() => step(-1)}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 12 9 6 15 12" /></svg>
    </button>
    <button class="holo-key" ref={(el) => { down = el; }} type="button" aria-label="Scroll down" onClick={() => step(1)}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 6 9 12 15 6" /></svg>
    </button>
  </span>;
}
