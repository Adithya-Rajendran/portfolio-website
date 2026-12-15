// The display lock of the page and the cue made from it: their marks placed in each frame from the rectangles of the Station, and the state that the tests read.
import type { Focused, PickId, Rect, Station, StationPick } from '../../engine/types.ts';

const EDGE = 8, GAP = 6, CLEAR = 20;

type Box = [number, number, number, number];
type Zone = { left: number; top: number; right: number; bottom: number };

export interface LockState {
  name: string;
  verb: string;
  rect: Box;
}

export interface CueState {
  name: string;
  words: string;
  rect: Box;
}

export interface MarksState {
  lock: LockState | null;
  cue: CueState | null;
}

export interface Marks {
  state(): MarksState;
  dispose(): void;
}

const box4 = (r: Rect | null): Box | null => (r ? [r.x, r.y, r.width, r.height] : null);
const round = (r: Box): Box => r.map((x) => Math.round(x * 10) / 10) as Box;
const meets = ([x, y, w, h]: Box, b: Zone) => x < b.right && x + w > b.left && y < b.bottom && y + h > b.top;
const part = (root: HTMLElement, sel: string) => root.querySelector(sel) as HTMLElement;

export function createMarks(station: Station, lock: HTMLElement): Marks {
  const cue = Object.assign(lock.cloneNode(true), { id: 'cue', className: '', hidden: true }) as HTMLElement;
  lock.after(cue);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, html = document.documentElement;
  const box = part(lock, '.lock-box'), tag = part(lock, '.lock-tag'), nameEl = part(tag, '.lock-name'), verbEl = part(tag, '.lock-verb');
  const cBox = part(cue, '.lock-box'), cTag = part(cue, '.lock-tag'), cName = part(cTag, '.lock-name'), cVerb = part(cTag, '.lock-verb');
  let kind = matchMedia('(hover: none)').matches ? 'touch' : 'pointer';
  let hot: PickId | null = null, attached: HTMLElement | null = null;
  let on: StationPick | null = null, rect: Box | null = null, size = [0, 0], going = 0;
  let behind: [HTMLElement, DOMRect][] = [], active: PickId | null = null;
  let cued: StationPick | null = null, cRect: Box | null = null, cSize = [0, 0], cSide = 0, cGone = 0, zones: DOMRect[] = [];
  const spent = new Set<PickId>(), met = new Set<PickId>(), range = document.createRange();

  const frameOf = (pick: StationPick) => box4(station.rectOf(pick.id));
  function measure() {
    size = [tag.offsetWidth, tag.offsetHeight];
    behind = [...document.querySelectorAll<HTMLElement>('#hud .hero, #hud > footer')].map((el) => [el, el.getBoundingClientRect()]);
  }
  function place(r: Box) {
    if (rect && r.every((x, i) => Math.abs(x - rect![i]) < 0.05)) return;
    rect = r; const [x, y, w, h] = r, [tw, th] = size;
    box.style.transform = `translate(${x}px, ${y}px)`; box.style.width = `${w}px`; box.style.height = `${h}px`;
    const under = y + h + GAP, top = under + th <= innerHeight - EDGE ? under : Math.max(EDGE, y - GAP - th);
    const left = Math.max(EDGE, Math.min(x, innerWidth - EDGE - tw));
    tag.style.transform = `translate(${left}px, ${top}px)`;
    for (const [el, b] of behind) el.classList.toggle('yield', meets(r, b) || meets([left, top, tw, th], b));
  }
  function show(pick: StationPick, r: Box) {
    on = pick; rect = null; clearTimeout(going);
    attached?.removeAttribute('data-over');
    attached = document.querySelector<HTMLElement>('.picks [data-pick="' + CSS.escape(pick.id) + '"]');
    attached?.toggleAttribute('data-over', true);
    lock.classList.toggle('pinned', attached?.dataset.pin === 'name');
    nameEl.textContent = pick.name; verbEl.textContent = pick.verb;
    lock.hidden = false; lock.classList.add('cut'); lock.classList.remove('on');
    measure(); place(r);
    lock.classList.remove('cut'); lock.classList.add('on');
  }
  function drop() {
    if (!on) return;
    attached?.removeAttribute('data-over'); attached = null;
    on = null; rect = null; lock.classList.remove('on'); clearTimeout(going);
    for (const [el] of behind) el.classList.remove('yield');
    if (still) lock.hidden = true; else going = window.setTimeout(() => { if (!on) lock.hidden = true; }, 150);
  }

  function wordZones() {
    const out: DOMRect[] = [];
    for (const el of document.querySelectorAll('#hud .hero > *, #hud > header > *, #hud > footer > *')) {
      let b = el.getBoundingClientRect();
      if (el.matches('p') && b.width) { range.selectNodeContents(el); b = range.getBoundingClientRect(); }
      if (b.width && b.height) out.push(b);
    }
    return out;
  }
  function sides([x, y, w, h]: Box): [number, number][] {
    const [tw, th] = cSize, inX = (v: number) => Math.max(EDGE, Math.min(v, innerWidth - EDGE - tw)), inY = (v: number) => Math.max(EDGE, Math.min(v, innerHeight - EDGE - th));
    const lx = x + tw <= innerWidth - EDGE ? x : inX(x + (w - tw) / 2);
    return [[lx, inY(y + h + GAP)], [inX(x + w + GAP), inY(y + (h - th) / 2)], [inX(x - GAP - tw), inY(y + (h - th) / 2)], [lx, inY(y - GAP - th)]];
  }
  const free = (p: [number, number], r: Box, room: number) => !meets([p[0], p[1], cSize[0], cSize[1]], { left: r[0], right: r[0] + r[2], top: r[1], bottom: r[1] + r[3] })
    && !zones.some((b) => meets([p[0] - room, p[1] - room, cSize[0] + 2 * room, cSize[1] + 2 * room], b));
  function cuePlace(r: Box) {
    if (cRect && r.every((x, i) => Math.abs(x - cRect![i]) < 0.05)) return;
    cRect = r; const [x, y, w, h] = r, at = sides(r);
    if (!free(at[cSide], r, 0)) { const i = at.findIndex((p) => free(p, r, CLEAR)), j = i < 0 ? at.findIndex((p) => free(p, r, 0)) : i; if (j >= 0) cSide = j; }
    cBox.style.transform = `translate(${x}px, ${y}px)`; cBox.style.width = `${w}px`; cBox.style.height = `${h}px`;
    cTag.style.transform = `translate(${at[cSide][0]}px, ${at[cSide][1]}px)`;
  }
  function cueShow(pick: StationPick, r: Box, again = false) {
    cued = pick; cRect = null; clearTimeout(cGone);
    cName.textContent = pick.name; cVerb.textContent = pick.cue?.[kind] ?? pick.cue?.pointer ?? '';
    cue.hidden = false; cue.classList.add('cut');
    if (!again) { cue.classList.remove('on'); cue.classList.toggle('first', !met.has(pick.id)); met.add(pick.id); }
    cSize = [cTag.offsetWidth, cTag.offsetHeight]; zones = wordZones();
    const at = sides(r), i = at.findIndex((p) => free(p, r, CLEAR)); cSide = i < 0 ? Math.max(0, at.findIndex((p) => free(p, r, 0))) : i;
    cuePlace(r);
    cue.classList.remove('cut'); cue.classList.add('on');
  }
  function cueDrop() {
    if (!cued) return;
    cued = null; cRect = null; cue.classList.remove('on', 'first'); clearTimeout(cGone);
    if (still) cue.hidden = true; else cGone = window.setTimeout(() => { if (!cued) cue.hidden = true; }, 150);
  }

  const ready = () => { const s = station.room.get(); return !!s.id && s.status === 'ready' && html.classList.contains('station'); };
  function frame() {
    const f: Focused | null = station.focused.get(), id = ready() ? active ?? hot ?? station.pointed.get() : null;
    const over = id ? station.picks.get().find((p) => p.id === id) : undefined;
    const pick = over && id !== f?.pick && !f?.reads && over.name ? over : null, r = pick && frameOf(pick);
    if (!pick || !r) drop();
    else if (pick.id === on?.id && lock.classList.contains('pinned') === (attached?.dataset.pin === 'name')) place(r);
    else show(pick, r);
    const wide = ready() && station.wideAtRest.get();
    const c = wide && !on && !html.hasAttribute('data-no-labels') ? station.picks.get().find((q) => q.cue && !spent.has(q.id)) : undefined;
    const cr = c && !document.querySelector('.picks [data-pin][data-pick="' + CSS.escape(c.id) + '"]') && frameOf(c);
    if (!c || !cr) cueDrop(); else if (c.id === cued?.id) cuePlace(cr); else cueShow(c, cr);
  }
  function pointing(type: string) {
    const k = type === 'touch' ? 'touch' : type ? 'pointer' : kind;
    if (k !== kind) { kind = k; if (cued && cRect) cueShow(cued, cRect, true); }
  }

  let now: PickId | null = station.focused.get()?.pick ?? null, room: string | null = null;
  const offs = [
    station.onFrame(frame),
    station.focused.subscribe((f) => {
      const pick = f?.pick ?? null;
      if (pick === now) return;
      now = pick; drop(); cueDrop(); if (pick) spent.add(pick);
    }),
    station.room.subscribe((s) => {
      if (s.status !== 'ready' || !s.id || s.id === room) return;
      room = s.id; hot = null; cueDrop(); spent.clear(); met.clear();
    }),
  ];
  const ac = new AbortController(), opts = { signal: ac.signal, passive: true };
  addEventListener('pointerover', (e) => {
    const pick = e.pointerType !== 'touch' && e.target instanceof Element ? e.target.closest<HTMLElement>('[data-pin]') : null;
    hot = pick?.dataset.pick ?? null;
  }, opts);
  addEventListener('pointerout', (e) => { if (!e.relatedTarget) hot = null; }, opts);
  addEventListener('pointermove', (e) => pointing(e.pointerType), opts);
  addEventListener('pointerdown', (e) => pointing(e.pointerType), opts);
  addEventListener('resize', () => { if (on) { measure(); rect = null; } if (cued && cRect) cueShow(cued, cRect, true); }, opts);
  document.addEventListener('focusin', (e) => {
    const el = e.target instanceof HTMLElement ? e.target : null;
    active = el?.dataset.pick && el.closest('[data-slot="scene-picks"]') ? el.dataset.pick : null;
  }, opts);
  document.addEventListener('focusout', () => { active = null; }, opts);
  cTag.addEventListener('click', (e) => {
    e.stopPropagation();
    if (cued && ready()) station.focus(cued.id, { travel: false });
  }, { signal: ac.signal });

  return {
    state: () => ({
      lock: on && rect ? { name: on.name, verb: on.verb, rect: round(rect) } : null,
      cue: cued && cRect ? { name: cued.name, words: cVerb.textContent ?? '', rect: round(cRect) } : null,
    }),
    dispose() {
      for (const off of offs) off();
      ac.abort(); clearTimeout(going); clearTimeout(cGone);
      lock.hidden = true; lock.classList.remove('on', 'cut', 'pinned'); attached?.removeAttribute('data-over'); cue.remove();
    },
  };
}
