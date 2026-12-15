// The camera path, lens shift and tracking brackets for the clock demonstration.
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { smooth01 } from '../kit/motion.ts';
import { toRect } from '../picking.ts';
import type { ClockView } from '../types.ts';
import { clockAim, clockEye, clockFov, visibility } from './clock-view.ts';

export { visibility };

const center = new Vector3(...clockAim);
const up = new Vector3(0, 1, 0);
const corners = Array.from({ length: 8 }, (_, i) =>
  new Vector3((i & 1 ? 1 : -1) * .256, (i & 2 ? 1 : -1) * .1805, (i & 4 ? 1 : -1) * .1095)
    .applyAxisAngle(up, MathUtils.degToRad(205)).add(center));

export class Observation {
  private readonly point = new Vector3();
  private readonly eye = new Vector3();
  private opened = false;
  private amount = 0;
  private at = 0;
  private goal = 0;
  private start = 0;
  private time = 1;
  private frame: ClockView | null = null;

  constructor(private readonly camera: PerspectiveCamera, private readonly still: boolean) {}

  prime() {
    this.set(0);
    this.amount = 1;
  }

  set(value: number | null, animate = false) {
    if (value === null) { this.opened = false; this.frame = null; return; }
    if (!Number.isFinite(value)) return;
    this.goal = MathUtils.clamp(value, 0, 1);
    this.start = this.at;
    this.time = this.opened && animate && !this.still ? 0 : 1;
    this.opened = true;
  }

  settled() { return this.opened ? this.amount === 1 && this.at === this.goal : this.amount === 0; }

  clear(fov: number) {
    this.opened = false;
    this.amount = 0;
    this.frame = null;
    if (!this.camera.view?.enabled) return false;
    this.camera.fov = fov;
    this.camera.clearViewOffset();
    return true;
  }

  place(look: Vector3, fov: number, w: number, h: number, dt: number): boolean {
    if (!this.opened && !this.amount) return false;
    const step = this.still ? 1 : dt / .56;
    this.amount = MathUtils.clamp(this.amount + (this.opened ? step : -step), 0, 1);
    if (this.amount === 0) return this.clear(fov);
    const k = smooth01(this.amount);
    this.time = Math.min(1, this.time + dt / 1.16);
    const t = MathUtils.lerp(this.start, this.goal, smooth01(this.time));
    if (t !== this.at) this.frame = null;
    this.at = t;
    const camera = this.camera;
    const lift = Math.max(0, 1.78 - camera.position.y);
    camera.position.lerp(this.eye.fromArray(clockEye(t)), k);
    camera.position.y += 4 * k * (1 - k) * lift;
    look.lerp(center, k);
    const side = h <= 540 && w >= 1.3 * h && w >= 550;
    const x = side ? Math.min(178, w * .205) * k : 0;
    const y = side ? 0 : Math.min(h * .148, w < 740 ? 104 : 78) * k;
    const lens = MathUtils.lerp(fov, clockFov(w / h), k);
    const v = camera.view;
    if (v?.enabled && v.width === w && v.height === h && v.offsetX === x && v.offsetY === y && lens === camera.fov) return false;
    this.frame = null;
    camera.fov = lens;
    camera.setViewOffset(w, h, x, y, w, h);
    return true;
  }

  read(w: number, h: number): ClockView | null {
    if (!this.opened || this.amount < 1) return null;
    if (this.frame) return this.frame;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const corner of corners) {
      const p = this.point.copy(corner).project(this.camera);
      const x = .5 * w * (p.x + 1), y = .5 * h * (1 - p.y);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    this.frame = { at: this.at, percent: visibility(this.at), rect: toRect(x0, y0, x1 - x0, y1 - y0) };
    return this.frame;
  }
}
