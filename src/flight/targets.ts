// The cropped screen rectangles of the interactive objects in the Cycles arrival pictures.
import shots from './targets.json';

type Bounds = Record<string, number[]>;
type Frame = { fov: number; bounds: Bounds; crane?: Bounds };
export type ArrivalTarget = { key: string; x: number; y: number; width: number; height: number };

const frames: Record<string, Frame> = shots;
const span = (angle: number) => 2 * Math.tan(angle * Math.PI / 360);

export function arrivalTargets(room: string, w: number, h: number): ArrivalTarget[] {
  if (!Object.hasOwn(frames, room) || !(w > 0 && h > 0 && Number.isFinite(w + h))) return [];
  const frame = frames[room];
  const crane = w * 4 <= h * 3 && frame.crane;
  const focal = w * 9 >= h * 16
    ? Math.max(h, w / 2.56) / span(frame.fov)
    : Math.max(h / span(crane ? 108 : 96), w * 9 / 16 / span(frame.fov));
  const scale = focal / 100000;
  const visible: ArrivalTarget[] = [];
  for (const [key, [left, top, right, bottom]] of Object.entries(crane || frame.bounds)) {
    const x0 = Math.max(8, w / 2 + left * scale - 6), x1 = Math.min(w - 8, w / 2 + right * scale + 6);
    const y0 = Math.max(8, h / 2 + top * scale - 6), y1 = Math.min(h - 8, h / 2 + bottom * scale + 6);
    const width = x1 - x0, height = y1 - y0;
    if (width < 2 || height < 2 || width * height > .6 * w * h) continue;
    visible.push({ key, x: (x0 + x1) / 2, y: (y0 + y1) / 2, width, height });
  }
  return visible;
}
