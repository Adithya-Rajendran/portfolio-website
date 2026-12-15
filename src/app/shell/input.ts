// The input of the visitor for the Station: the pointer, a tap, the tilt of a phone, the window size, a hidden page, and the turn of the route map.
import type { Station, TurnApi } from '../../engine/types.ts';
import { reducedMotion } from '../../engine/kit/motion.ts';

const CLICK = 6;

export interface Input {
  size(): void;
  turning(turn: TurnApi): () => void;
}

export function wireInput(station: Station, canvas: HTMLCanvasElement, can: { tap(): boolean; plain(): boolean }): Input {
  let downAt: [number, number] | null = null;
  let hand: { id: number; x: number; y: number; on: boolean; held: boolean; a0: number; per: number; trail: Array<[number, number]> } | null = null;
  let swept = false;
  const still = reducedMotion();
  const turnable = (turn: TurnApi) => turn.usable() && !can.plain();

  function turning(turn: TurnApi): () => void {
    const TURN = turn.feel, ac = new AbortController();
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => canvas.addEventListener(type, fn, { ...o, signal: ac.signal });
    let idle = 0, banked = 0;
    canvas.classList.add('turns');
    function letGo(e: PointerEvent) {
      const h = hand;
      hand = null;
      if (!h?.on && !h?.held) return;
      const tr = h.trail, a = tr[0], b = tr[tr.length - 1], span = b && (b[0] - a[0]) / 1000;
      turn.release(b && span > 0.008 && e.timeStamp - b[0] < TURN.FLING * 1000 ? (b[1] - a[1]) / span : 0);
    }
    on('pointerdown', (e) => {
      if (hand) letGo(e);
      swept = false;
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button) || !turnable(turn)) return;
      const held = swept = turn.moving() && (turn.grab(), true);
      hand = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, held, a0: turn.angle(), per: turn.grip(), trail: [] };
    });
    on('pointermove', (e) => {
      if (!hand || e.pointerId !== hand.id) return;
      if (!e.buttons || !turnable(turn)) return letGo(e);
      const dx = e.clientX - hand.x, dy = e.clientY - hand.y;
      if (!hand.on) {
        if (Math.hypot(dx, dy) <= CLICK) return;
        if (Math.abs(dx) < Math.abs(dy) * TURN.SLOPE) return letGo(e);
        hand.on = swept = true;
        const a = turn.angle();
        hand.a0 = a === hand.a0 ? turn.grab() : turn.grab() - dx / hand.per;
        try { canvas.setPointerCapture(e.pointerId); } catch {}
      }
      turn.drag(hand.a0 + dx / hand.per);
      const tr = hand.trail;
      tr.push([e.timeStamp, turn.angle()]);
      while (tr.length > 2 && e.timeStamp - tr[1][0] > TURN.FLING * 1000) tr.shift();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) on(type, (e) => { if (hand && e.pointerId === hand.id) letGo(e); });
    on('wheel', (e) => {
      if (can.plain()) return;
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey || TURN.VERTICAL ? e.deltaY : 0) * (e.deltaMode === 1 ? TURN.LINE : e.deltaMode === 2 ? innerWidth : 1);
      if (!d) return;
      e.preventDefault();
      if (!turnable(turn) || hand?.on) return;
      clearTimeout(idle);
      if (still) {
        banked += d;
        const n = Math.trunc(banked / TURN.STEP);
        banked -= n * TURN.STEP;
        if (n) turn.step(Math.sign(n));
        idle = setTimeout(() => { banked = 0; }, TURN.IDLE);
        return;
      }
      turn.drag(turn.angle() - d * TURN.WHEEL);
      idle = setTimeout(() => { if (!hand?.on) turn.release(0, -Math.sign(d) * TURN.LEAN); }, TURN.IDLE);
    }, { passive: false });
    return () => { ac.abort(); clearTimeout(idle); canvas.classList.remove('turns'); hand = null; swept = false; };
  }

  let orbit: { id: number; x: number; y: number; moved: boolean } | null = null;
  function endOrbit() {
    if (orbit?.moved) swept = true;
    orbit = null;
    canvas.classList.remove('revolving');
  }
  station.focused.subscribe((pick) => {
    endOrbit();
    canvas.classList.toggle('rotatable', !!pick?.rotatable);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button || !can.tap() || !station.focused.get()?.rotatable) return;
    swept = false;
    orbit = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!orbit || e.pointerId !== orbit.id) return;
    if (!e.buttons || !can.tap()) return endOrbit();
    const dx = e.clientX - orbit.x, dy = e.clientY - orbit.y;
    if (!orbit.moved) {
      if (Math.hypot(dx, dy) <= CLICK) return;
      orbit.moved = true;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      canvas.classList.add('revolving');
    }
    orbit.x = e.clientX; orbit.y = e.clientY;
    const speed = 3 / Math.max(320, Math.min(innerWidth, innerHeight));
    station.orbit?.(-dx * speed, dy * speed * .58);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, (e) => { if (orbit && orbit.id === e.pointerId) endOrbit(); });
  }
  const size = () => station.resize(innerWidth, innerHeight, devicePixelRatio);
  addEventListener('resize', size);
  addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; if (!hand && !orbit) swept = false; station.pointerGone(); });
  addEventListener('pointerout', (e) => { if (!e.relatedTarget) station.pointerGone(); });
  addEventListener('blur', () => { endOrbit(); station.pointerGone(); });
  document.addEventListener('visibilitychange', () => { station.setHidden(document.hidden); });
  if (document.hidden) station.setHidden(true);
  addEventListener('pointermove', (e) => {
    if (orbit?.moved) return;
    station.pointer(e.clientX, e.clientY, e.pointerType, { scene: e.target === canvas, steer: !hand?.on && e.target === canvas, at: e.timeStamp });
  });
  addEventListener('deviceorientation', (e) => {
    if (e.gamma != null && e.beta != null && !hand?.on) station.tilt(e.gamma, e.beta);
  });
  addEventListener('click', (e) => {
    if (!can.tap() || !(e.target instanceof Element) || !e.target.isConnected || e.target.closest('#hud nav, dialog, #inspectbar, #reader, a, button')) return;
    if (swept || (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > CLICK)) return;
    station.tap(e.clientX, e.clientY);
  });
  return { size, turning };
}
