// The exhibit camera and screen projections for the interactive experiments.
import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three';
import { smooth01 } from '../kit/motion.ts';
import type { ExhibitCamera, OverlayPoints, Rect, WheelDrive } from '../types.ts';

export const wheelControls = new WeakMap<PerspectiveCamera, WheelDrive>();

export class Instrument {
  private readonly center = new Vector3();
  private readonly point = new Vector3();
  private readonly from = new Spherical();
  private readonly to = new Spherical();
  private model?: ExhibitCamera;
  private frame: OverlayPoints | null = null;
  private rect?: Rect;
  private open = false;
  private amount = 0;

  constructor(private readonly camera: PerspectiveCamera, private readonly still: boolean) {}

  show(model: ExhibitCamera | null, rect?: Rect) {
    this.frame = null;
    this.open = !!model;
    if (model?.drive) wheelControls.set(this.camera, model.drive);
    else wheelControls.delete(this.camera);
    if (!model || !rect || rect.width < 1 || rect.height < 1) return;
    this.model = model;
    this.rect = rect;
    this.center.fromArray(model.aim);
    this.to.setFromVector3(this.point.fromArray(model.eye).sub(this.center));
  }

  settled() { return this.amount === (this.open ? 1 : 0); }

  clear(fov: number) {
    wheelControls.delete(this.camera);
    if (!this.model) return false;
    this.open = false;
    this.amount = 0;
    this.model = undefined;
    this.frame = null;
    if (!this.camera.view?.enabled) return false;
    this.camera.fov = fov;
    this.camera.clearViewOffset();
    return true;
  }

  place(look: Vector3, fov: number, w: number, h: number, dt: number) {
    const { model, rect, center, camera, from, to } = this;
    if (!model || !rect) return false;
    const step = this.still ? 1 : dt / .68;
    this.amount = MathUtils.clamp(this.amount + (this.open ? step : -step), 0, 1);
    if (!this.amount) return this.clear(fov);
    const k = smooth01(this.amount);
    from.setFromVector3(this.point.copy(camera.position).sub(center));
    const d = to.theta - from.theta;
    from.theta += Math.atan2(Math.sin(d), Math.cos(d)) * k;
    from.radius = MathUtils.lerp(from.radius, to.radius, k);
    from.phi = MathUtils.lerp(from.phi, to.phi, k);
    camera.position.setFromSpherical(from).add(center);
    look.lerp(center, k);
    const x = (.5 * (w - rect.width) - rect.left) * k;
    const y = (.5 * (h - rect.height) - rect.top) * k;
    const fit = h * Math.max(model.span[0] / rect.width, model.span[1] / rect.height);
    const lens = MathUtils.lerp(fov, MathUtils.radToDeg(2 * Math.atan2(fit, 2 * to.radius)), k);
    const v = camera.view;
    if (v?.enabled && v.width === w && v.height === h && v.offsetX === x && v.offsetY === y && camera.fov === lens) return false;
    this.frame = null;
    camera.fov = lens;
    camera.setViewOffset(w, h, x, y, w, h);
    return true;
  }

  read(w: number, h: number): OverlayPoints | null {
    if (!this.open || !this.model || this.amount < 1) return null;
    this.frame ??= this.model.marks.map((mark) => {
      const p = this.point.fromArray(mark).project(this.camera);
      return { x: .5 * w * (p.x + 1), y: .5 * h * (1 - p.y) };
    });
    return this.frame;
  }
}
