// Projected list scrolling, keyboard focus, motion and progress.
export function bindScroll(list: HTMLElement, up: HTMLButtonElement, down: HTMLButtonElement) {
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
  const step = (direction: number) => shift(direction * Math.max(48, list.clientHeight * .78));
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
  up.addEventListener('click', () => step(-1), { signal });
  down.addEventListener('click', () => step(1), { signal });
  indicate();
  return () => { cancel(); resize.disconnect(); ac.abort(); };
}
