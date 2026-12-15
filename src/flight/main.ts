// Orbital motion, camera gestures and transitions from the approach to each room.
import { getTextureQuality } from '../engine/room/streaming.ts';
import { frameQueue } from '../engine/frame-pacing.ts';
import { mesh, type Assembly } from './assembly.ts';
import { camera, hatch, modules, orbitLimits, portal, spin, zenith, type Room } from './camera.ts';
import { renderer } from './renderer.ts';

const clamp = (x: number, max: number) => Math.min(max, Math.max(-max, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const small = matchMedia('(max-width: 819px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function sky(box: HTMLElement) {
  const poster = box.querySelector<HTMLImageElement>('.orbit-picture img')!;
  const narrow = small.matches;
  const source = '/arrival/clean-' + (narrow ? 'zenith-' : 'portal-');
  const type = new URL(poster.currentSrc || poster.src).pathname.endsWith('.avif') ? '.avif' : '.webp';
  const image = new Image();
  image.alt = '';
  image.sizes = narrow ? '100vw' : '(min-width: 1840px) 1840px, 100vw';
  image.srcset = (narrow ? [640, 1080, 1440] : [1280, 2048, 2880]).map((w) => source + w + type + ' ' + w + 'w').join(', ');
  image.src = source + (narrow ? 640 : 1280) + type;
  return image;
}

export async function fly(root: HTMLElement) {
  const canvas = root.querySelector('canvas')!, host = canvas.parentElement!;
  const pins = Array.from(root.querySelectorAll<HTMLAnchorElement>('.orbit-link'));
  const controls = root.querySelector<HTMLElement>('.orbit-controls')!;
  const motion = controls.querySelector('button')!;
  const controller = new AbortController(), { signal } = controller;
  const quality = getTextureQuality();
  const net = navigator.connection;
  const sparse = quality === 'economy' || (quality === 'auto' && ((net?.downlink ?? Infinity) < 1.5 || /2g/.test(net?.effectiveType ?? '')));
  let device: ReturnType<typeof renderer> | undefined;
  let queue: ReturnType<typeof frameQueue> | undefined;
  let coarse: Assembly | undefined, fine: Assembly | undefined;
  let now = 0, last = 0, request = 0, sceneTime = 0, ticket = 0;
  let visible = true, ready = false, paused = false, sluggish = false;
  let dx = 0, dy = 0, x = 0, y = 0, hold = false;
  let drag: { id: number; x: number; y: number; dx: number; dy: number } | undefined;
  let course: { target: number[]; start: number; rect: DOMRect; base: string; zoom: number } | undefined;
  let stalled = false, pacing = 4;
  let samples = 0, total = 0, healthy = 0, strained = 0, loading = false;
  let scale = sparse ? .86 : 1, shadows = 0;
  let targetWidth = 0, targetHeight = 0;
  let limits = orbitLimits(root.clientWidth), playRequested = false, retry = 0;
  const resize = new ResizeObserver(() => size());
  const viewport = new IntersectionObserver(([entry]) => {
    if (visible === !!entry?.isIntersecting) return;
    visible = !!entry?.isIntersecting;
    last = 0;
    schedule();
  });

  function release() {
    if (signal.aborted) return;
    controller.abort();
    resize.disconnect();
    viewport.disconnect();
    cancelAnimationFrame(request);
    coarse?.dispose();
    fine?.dispose();
    queue?.clear();
    device?.dispose();
    root.removeAttribute('data-live');
    controls.hidden = true;
    for (const pin of pins) { pin.style.removeProperty('left'); pin.style.removeProperty('top'); }
  }

  function schedule() {
    if (request || !visible || !ready || signal.aborted || document.hidden) return;
    request = requestAnimationFrame(draw);
  }

  function size() {
    if (!ready) return;
    const limit = small.matches ? 1440 : 2880;
    limits = orbitLimits(root.clientWidth);
    x = Math.max(limits.left, x); dx = Math.max(limits.left, dx);
    y = clamp(y, limits.pitch); dy = clamp(dy, limits.pitch);
    targetWidth = Math.max(2, Math.round(scale * Math.min(limit, root.clientWidth * Math.min(devicePixelRatio, small.matches ? 2.5 : 2))));
    targetHeight = Math.round(targetWidth * (small.matches ? .75 : 9 / 16));
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) last = 0;
    schedule();
  }

  async function adapt() {
    if (fine || loading || sparse || performance.now() < retry || (quality === 'auto' && ((net?.downlink ?? Infinity) < 3 || net?.effectiveType === '3g'))) return;
    loading = true;
    try {
      const build = await mesh('orbital', signal);
      if (!signal.aborted && device) {
        fine = build(device.gl);
        pacing = 4;
        shadows = quality === 'balanced' ? 0 : small.matches ? 1024 : 2048;
        healthy = strained = samples = total = 0;
        schedule();
      }
    } catch {
      retry = performance.now() + 60000;
    } finally {
      loading = false;
    }
  }

  function meter(dt: number) {
    if (!dt || course || paused || sluggish || hold || drag) { stalled = false; return; }
    const severe = !fine && !playRequested && dt > 160;
    if (severe && stalled) {
      sluggish = true;
      pause(true);
      return true;
    }
    stalled = severe;
    total += Math.min(dt, 160);
    samples++;
    if (samples < 8 && total < 850) return;
    const cost = total / samples;
    total = samples = 0;
    if (cost < (small.matches ? 36 : 24)) {
      if (++healthy >= 4 && !fine && !loading) { healthy = 0; void adapt(); }
      strained = 0;
    } else if (cost > 45) {
      healthy = 0;
      if (++strained >= 2 || cost > 110) {
        if (shadows) shadows = 0;
        else if (scale > .82) { scale = .81; size(); }
        else if (fine && quality === 'auto') { fine.dispose(); fine = undefined; retry = performance.now() + 20000; }
        else if (cost > 80) {
          sluggish = true;
          if (!playRequested) { scale = 1; pause(true); size(); }
        }
        strained = 0;
      }
    }
  }

  function draw(t: number) {
    request = 0;
    if (!visible || document.hidden || !device || !ready || !coarse || signal.aborted) return;
    const dt = last ? t - last : 0;
    if (last && dt < (drag || course ? 12 : small.matches ? 31 : 15)) { schedule(); return; }
    if (dt > 70) pacing = 4;
    if (queue && !queue.ready()) { schedule(); return; }
    last = t;
    if (meter(dt)) { last = 0; return; }
    const delta = Math.min(dt, 60) / 1000;
    if (!hold && !paused && !course) sceneTime += delta;
    const tracking = !hold && !paused && !drag && !course;
    const offset = tracking ? Math.sin(sceneTime * .33) * .046 : 0;
    const pitch = tracking ? Math.sin(sceneTime * .19) * .032 : 0;
    const k = paused ? 1 : 1 - Math.exp(-delta * (drag ? 21 : 6));
    if (!hold || course) {
      x += (dx + offset - x) * k;
      y += (dy + pitch - y) * k;
    }
    const frame = small.matches ? zenith : portal;
    const f = course ? ease(Math.min(1, Math.max(0, (t - course.start) / 780))) : 0;
    const view = camera(frame, x, y, f, course?.target);
    if (course) {
      const { rect, zoom, base } = course;
      const at = view.project(course.target);
      const expand = 1 - (1 - f) ** 3;
      const scale = 1 + (zoom - 1) * expand;
      const across = rect.width * scale, high = rect.height * scale;
      const moveX = innerWidth / 2 - (.5 * rect.width + rect.left);
      const moveY = innerHeight / 2 - (.5 * rect.height + rect.top);
      const x = moveX * expand + clamp((.5 - at.x) * across, Math.max(0, (across - innerWidth) / 2)) * expand;
      const y = moveY * expand + clamp((.5 - at.y) * high, Math.max(0, (high - innerHeight) / 2)) * expand;
      root.style.transform = 'translate(' + x + 'px,' + y + 'px) ' + base + ' scale(' + scale + ')';
    }
    const angle = sceneTime * spin * .18;
    try {
      if (canvas.width !== targetWidth) canvas.width = targetWidth;
      if (canvas.height !== targetHeight) canvas.height = targetHeight;
      device.render(fine || coarse, frame, view, angle, shadows);
      if (pacing > 0) { queue?.finish(); pacing--; }
    } catch { release(); return; }
    if (!root.hasAttribute('data-live')) root.setAttribute('data-live', '');
    const detail = fine ? 'full' : 'light';
    if (root.dataset.model !== detail) root.dataset.model = detail;
    if (!course) {
      for (const pin of pins) {
        const point = view.project(modules[pin.dataset.dock as Room]);
        pin.style.left = (100 * point.x).toFixed(3) + '%';
        pin.style.top = (100 * point.y).toFixed(3) + '%';
      }
    }
    now = t;
    if (course ? f < 1 : !paused && !hold) schedule();
    else last = 0;
  }

  function pause(state: boolean) {
    paused = state;
    motion.setAttribute('aria-label', state ? 'Resume station movement' : 'Pause station movement');
    motion.title = motion.getAttribute('aria-label')!;
    motion.toggleAttribute('data-paused', paused);
    if (state) { dx = x; dy = y; }
    else { dx = dy = 0; schedule(); }
  }

  async function backplate(first = false) {
    const version = ++ticket, picture = sky(root);
    if (!first) { ready = false; root.removeAttribute('data-live'); }
    try { await picture.decode(); }
    catch (error) {
      if (version !== ticket || signal.aborted) return;
      if (picture.currentSrc) await picture.decode();
      else throw error;
    }
    if (signal.aborted || version !== ticket) return;
    host.querySelector('img')?.remove();
    host.prepend(picture);
    if (!first) { ready = true; size(); }
  }

  canvas.addEventListener('webglcontextlost', release, { signal });
  try {
    const [build] = await Promise.all([mesh('approach', signal), backplate()]);
    if (signal.aborted) return;
    device = renderer(canvas);
    coarse = build(device.gl);
    queue = frameQueue(device.gl);
  } catch { release(); return; }
  controls.hidden = false;
  ready = true;
  size();
  viewport.observe(root);
  resize.observe(root);
  pause(false);
  if (quality === 'ultra' || quality === 'balanced') void adapt();

  let narrow = small.matches;
  small.addEventListener('change', () => {
    requestAnimationFrame(() => {
      if (signal.aborted || narrow === small.matches) return;
      narrow = small.matches;
      void backplate().catch(release);
    });
  }, { signal });
  reduced.addEventListener('change', () => { if (reduced.matches) pause(true); }, { signal });
  document.addEventListener('visibilitychange', () => { last = 0; schedule(); }, { signal });
  window.addEventListener('pagehide', (event) => { if (!event.persisted) release(); }, { signal });
  window.addEventListener('pageshow', () => {
    course = undefined;
    root.style.removeProperty('transform');
    size();
    root.removeAttribute('data-departing');
    root.closest('.approach')?.removeAttribute('data-departing');
    last = 0;
    schedule();
  }, { signal });
  motion.addEventListener('click', () => {
    if (paused) {
      playRequested = true;
      sluggish = false;
      healthy = strained = samples = total = last = 0;
    }
    pause(!paused);
  }, { signal });
  for (const pin of pins) {
    const lock = () => { hold = true; };
    const unlock = () => { hold = false; reset(); schedule(); };
    pin.addEventListener('pointerenter', lock, { signal });
    pin.addEventListener('pointerleave', unlock, { signal });
    pin.addEventListener('focus', lock, { signal });
    pin.addEventListener('blur', unlock, { signal });
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (drag || course || e.button !== 0) return;
    hold = false;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: x, dy: y };
    root.toggleAttribute('data-drag', true);
    if (!paused) schedule();
  }, { signal });
  canvas.addEventListener('touchmove', (e) => {
    if (!drag || !e.cancelable || e.touches.length !== 1) return;
    const point = e.touches[0]!;
    const across = Math.abs(point.clientX - drag.x);
    if (across > 6 && across > Math.abs(point.clientY - drag.y)) e.preventDefault();
  }, { signal, passive: false });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id === e.pointerId) {
      const factor = 1.9 / root.clientWidth;
      dx = Math.max(limits.left, Math.min(.64, drag.dx - factor * (e.clientX - drag.x)));
      dy = clamp(drag.dy + factor * (e.clientY - drag.y), limits.pitch);
      schedule();
    } else if (!paused && !drag && e.pointerType === 'mouse') {
      const box = root.getBoundingClientRect();
      dx = clamp(((e.clientX - box.left) / box.width - .6) * .21, .095);
      dy = clamp((.5 - (e.clientY - box.top) / box.height) * .14, .065);
    }
  }, { signal });
  function reset() { if (!drag && !paused) dx = dy = 0; }
  canvas.addEventListener('pointerleave', reset, { signal });
  canvas.addEventListener('lostpointercapture', (e) => {
    if (drag?.id !== e.pointerId) return;
    drag = undefined;
    root.removeAttribute('data-drag');
    reset();
    if (!paused) schedule();
  }, { signal });

  return (to: Room) => {
    if (!now || paused || sluggish || !visible || !ready || signal.aborted || reduced.matches) return false;
    const section = root.closest('.approach')!;
    const rect = root.getBoundingClientRect();
    const matrix = getComputedStyle(root).transform;
    const zoom = Math.min(3.6, Math.max(1, innerWidth / rect.width, innerHeight / rect.height));
    section.setAttribute('data-departing', '');
    if (zoom > 1.5 && queue?.ready()) {
      const ratio = Math.min(1.62, zoom, 1780 / targetWidth);
      targetWidth = Math.round(targetWidth * ratio);
      targetHeight = Math.round(targetHeight * ratio);
    }
    course = { target: hatch(to), start: performance.now(), rect, base: matrix === 'none' ? '' : matrix, zoom };
    schedule();
    return true;
  };
}
