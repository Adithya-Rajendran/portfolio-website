// The place of the reader's frame on the screen: the frame is hidden when a corner is behind the eye or when it covers more than four windows.
import type { ReaderFrame } from '../../engine/types.ts';

export function offScreen(frame: ReaderFrame, width: number, height: number): boolean {
  const m = /^matrix3d\((.*)\)$/.exec(frame.transform);
  if (!m) return false;
  const e = m[1].split(',').map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of [[0, 0], [frame.width, 0], [0, frame.height], [frame.width, frame.height]]) {
    const q = e[3] * x + e[7] * y + e[15];
    if (!(q > 0)) return true;
    const sx = (e[0] * x + e[4] * y + e[12]) / q, sy = (e[1] * x + e[5] * y + e[13]) / q;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  return (x1 - x0) * (y1 - y0) > 4 * width * height;
}

export const clipOf = (reveal: number): string => (reveal < 1 ? `inset(0 0 ${((1 - reveal) * 100).toFixed(2)}% 0)` : '');
