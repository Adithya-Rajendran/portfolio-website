// Placement of the interactive labels over the objects in the camera view.
import type { Rect, Station, StationPick } from '../../engine/types.ts';
import { reducedMotion, smoothstep } from '../../engine/kit/motion.ts';
import { placeLabels, roomMargins, signalRay } from '../../flight/labels.ts';
import type { Point } from '../../station/layoutPins.ts';
import { importance } from './points.ts';

type Handle = { links?: HTMLElement; key: string; slug: string; el: HTMLElement; weight: number; rank: number; contact: boolean; label?: Point; held?: { from: Point; time: number }; at?: Point };
type Visible = Handle & { box: Rect; x: number; y: number };

const put = (el: HTMLElement, name: string, value: string) => {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
};

function doorPosition(handle: Handle, target: Point, time: number): Point {
  if (handle.label && (handle.el.matches(':hover, :focus-visible') || handle.links?.matches(':hover, :focus-within'))) {
    handle.held = { from: handle.label, time };
    return handle.label;
  }
  if (handle.held && time - handle.held.time < .18 && !reducedMotion()) {
    const { from, time: start } = handle.held;
    const t = smoothstep(0, .18, time - start);
    return { x: from.x + (target.x - from.x) * t, y: from.y + (target.y - from.y) * t };
  }
  handle.held = undefined;
  return target;
}

export function pinboard(station: Station) {
  const html = document.documentElement;
  const anchorFor = (item: Handle) => handles.find((p) => p.el === item.el)!;
  let width = 0, height = 0, prev = '', clock = -1;
  let handles: Handle[] = [];
  function visible(item: Handle): Visible | undefined {
    const box = station.rectOf(item.key);
    if (!box || box.width < 12 || box.height < 12) return;
    return { ...item, x: item.contact ? box.left : box.left + box.width / 2, y: box.top + box.height / 2, box };
  }
  function attach(picks: StationPick[], buttons: NodeListOf<HTMLElement>) {
    const lookup = new Map(picks.map((item) => [item.id, item]));
    handles = [];
    for (const el of buttons) {
      const key = el.dataset.pick!;
      const pick = lookup.get(key);
      if (!pick) continue;
      const weight = importance(pick);
      const rank = weight + (pick.name.startsWith('NOW') ? .1 : 0);
      const next = el.nextElementSibling;
      const links = next instanceof HTMLElement && next.classList.contains('door-links') ? next : undefined;
      handles.push({ key, el, links, weight, rank, contact: pick.kind === 'contact', slug: pick.path?.split('/')[2] ?? '' });
    }
    handles.sort((a, b) => b.rank - a.rank);
  }
  return (time: number) => {
    const current = station.room.get();
    const show = current.status === 'ready' && !!current.id && !station.focused.get() && !station.gliding.get()
      && html.classList.contains('station') && !html.hasAttribute('data-no-labels');
    if (!show) {
      if (prev) for (const { el } of handles) el.removeAttribute('data-pin');
      prev = '';
      return;
    }
    const room = current.id!;
    const w = window.innerWidth, h = window.innerHeight;
    const id = room + '/' + station.view.get();
    const rebuild = id !== prev || width !== w || height !== h || !handles.length || !handles[0].el.isConnected;
    if (rebuild) {
      attach(station.picks.get(), document.querySelectorAll<HTMLElement>('.picks [data-pick]'));
      width = w; height = h; prev = id;
    } else if (clock === time) return;
    clock = time;
    const { small, flat, top, foot, pinW, pinH } = roomMargins(room, w, h);
    const count = room === 'lobby' ? 3 : room === 'experience' ? 4 : room === 'about' ? 2 : 5;
    const screen = handles.map(visible).filter((a): a is Visible => !!a && a.y >= top - 21 && a.y < h - 47);
    const main = screen.filter((p) => p.weight > 1).slice(0, count);
    const named = placeLabels(room, w, h, station.view.get() === 'wide', main);
    const hidden = new Set(handles.map((handle) => handle.el));
    const dots: Point[] = [];
    const blocked = (at: Visible) => {
      const gap = at.el.dataset.pin === 'dot' ? 22 : 28;
      return dots.some((p) => Math.hypot(at.x - p.x, at.y - p.y) < gap * 2)
        || named.some((p) => Math.abs(p.x - at.x) < pinW / 2 + gap && Math.abs(p.y - at.y) < pinH / 2 + gap);
    };
    for (const point of screen) {
      const anchor = anchorFor(point);
      const { el, x, y } = point;
      const index = main.indexOf(point);
      let spot = named[index];
      if (spot && point.links) {
        spot = doorPosition(anchor, spot, time);
        anchor.label = named[index] = spot;
      }
      if (!spot && (small || flat || y > h - foot || x < 25 || x > w - 25 || blocked(point))) continue;
      const dx = spot ? spot.x - x : 0, dy = spot ? spot.y - y : 0;
      hidden.delete(el);
      dots.push(point);
      const pin = spot ? 'name' : 'dot';
      if (el.dataset.pin !== pin) el.dataset.pin = pin;
      if (spot && point.links) put(point.links, 'transform', `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`);
      const tolerance = point.links ? .05 : .32;
      if (anchor.at && Math.abs(anchor.at.x - dx) < tolerance && Math.abs(anchor.at.y - dy) < tolerance) continue;
      anchor.at = { x: dx, y: dy };
      put(el, '--mx', dx.toFixed(1) + 'px');
      put(el, '--my', dy.toFixed(1) + 'px');
      const ray = signalRay(dx, dy, point.links?.childElementCount ?? 0, flat);
      put(el, '--arm', ray.arm.toFixed(1) + 'px');
      put(el, '--slope', ray.slope.toFixed(3) + 'rad');
    }
    for (const el of hidden) el.removeAttribute('data-pin');
  };
}
