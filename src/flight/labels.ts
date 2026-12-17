// Safe areas, priorities and callout positions shared by the arrival picture and the live room.
import { layoutPins, type Point } from '../station/layoutPins.ts';

type Target = Point & { slug: string; weight: number; offset?: Point; box: { height: number } };

export function roomMargins(room: string, w: number, h: number) {
  const small = w < 715, flat = h <= 500;
  const top = flat ? 60 : small ? 65 : 78;
  const reserve = room === 'lobby' ? (small ? 110 : 128) : room === 'writing' || room === 'comms' ? 28 : 86;
  const foot = flat ? 60 : Math.min(reserve, h * .21);
  const usable = h - top - foot;
  const key = room === 'projects' || room === 'lobby';
  const pinW = room === 'experience' ? (small ? 140 : 177) : small ? (key ? 130 : 116) : (key ? 163 : 145);
  const pinH = flat ? 37 : 44;
  return { top, foot, pinW, pinH, usable, small, flat };
}

export function signalRay(dx: number, dy: number, rows: number, flat: boolean) {
  const height = flat ? 37 : 44;
  const y = dy + rows * height / 2;
  return { arm: Math.hypot(dx, y), slope: Math.atan2(y, dx) };
}

export function placeLabels(room: string, w: number, h: number, wide: boolean, main: Target[]) {
  const { top, pinW, pinH, usable, small, flat } = roomMargins(room, w, h);
  if (room === 'writing' && wide && main.length === 1) {
    const y = Math.max(top + pinH / 2, Math.min(h * .65, h * .48 + w * .09, top + usable - pinH / 2, main[0].y - 48));
    return [{ x: w / 2, y }];
  }
  if (room === 'lobby' && main.some((p) => p.weight === 6)) {
    const doors = main.filter((p) => p.weight === 6);
    const beside = w >= (flat ? 520 : 550) && w >= h * (small ? .85 : .7);
    const base = Math.max(...doors.map((p) => p.y));
    const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
    const start = beside ? base - 1.5 * pinH : Math.min(...doors.map((p) => p.y)) - 3 * pinH - Math.min(82, Math.max(34, h * .087));
    const y = clamp(start, top, top + usable - 3 * pinH);
    return main.map((p) => {
      if (p.weight === 5) {
        const plinth = base + Math.max(9, (base - h / 2) * .4) + pinH * .6;
        const low = beside ? top : y + 3 * pinH + 6;
        return { x: clamp(p.x, pinW / 2, w - pinW / 2), y: clamp(plinth, low + pinH / 2, top + usable - pinH / 2) };
      }
      const left = p.x < w / 2;
      const gap = beside ? pinW / 2 + Math.min(64, w * .05) : 18;
      const x = clamp(p.x + (left ? -gap : gap), pinW / 2 + 9, w - pinW / 2 - 9);
      return { x, y: y + pinH / 2 + (left ? pinH * (beside ? .5 : 1) : 0) };
    });
  }
  const spots = layoutPins(main.map((p) => {
    const base = { x: p.x, y: p.y - top, offset: p.offset };
    if (room === 'comms') return { ...base, direction: { x: -1, y: 0 }, clearance: 24 };
    if (!wide || flat) return base;
    if (room === 'projects') {
      const center = p.slug === 'personal-website', front = p.slug === 'robot-scene-memory' || p.slug === 'driving-detection-evaluation';
      const side = p.x > w / 2 ? 1 : -1;
      const crane = w * 4 <= h * 3;
      const direction = { x: center ? 0 : front ? 0 : side * (crane ? 1 : .35), y: front ? 1 : -1 };
      const clearance = Math.min(h * .13, Math.max(28, p.box.height * .49) + (crane ? 22 : 12));
      return { ...base, direction, clearance };
    }
    if (room === 'lobby' && p.weight === 5 && w < h) {
      return { ...base, direction: { x: 0, y: -1 }, clearance: Math.max(54, Math.min(.146*h, 180)) };
    }
    if (room === 'lobby') return { ...base, direction: { x: p.weight === 5 ? 0 : p.x > w / 2 ? .65 : -.65, y: 1 }, clearance: 28 };
    if (room === 'about') return { ...base, direction: { x: p.x < w / 2 ? -1 : 1, y: small ? .55 : -.36 }, clearance: 23 };
    return { ...base, clearance: room === 'experience' ? 31 : 25 };
  }), w, usable, pinW, pinH);
  return spots.map(({ x, y }) => ({ x, y: y + top }));
}
