// Safe areas, priorities and callout positions shared by the arrival picture and the live room.
import { layoutPins, type Point } from '../station/layoutPins.ts';

type Target = Point & { slug: string; weight: number; offset?: Point; box: { height: number } };

export function roomMargins(room: string, w: number, h: number) {
  const small = w < 715, flat = h <= 500;
  const top = flat ? 50 : small ? 66 : 79;
  let foot = small ? Math.min(180, h * .28) : Math.min(162, h * .24);
  if (room === 'lobby' && h >= 546) foot = Math.min(small ? 228 : 198, h * .36);
  if (room === 'projects') {
    const reserve = w <= 720 ? (h < 750 ? 186 : 236) : w <= 950 ? 207 : 226;
    foot = Math.min(reserve, h * .34);
  }
  if (flat) foot = 60;
  const usable = h - top - foot;
  const key = room === 'projects' || room === 'lobby';
  const pinW = room === 'experience' ? (small ? 140 : 177) : small ? (key ? 130 : 116) : (key ? 163 : 145);
  const pinH = flat ? 37 : 44;
  return { top, foot, pinW, pinH, usable, small, flat };
}

export function placeLabels(room: string, w: number, h: number, wide: boolean, main: Target[]) {
  const { top, pinW, pinH, usable, small, flat } = roomMargins(room, w, h);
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
