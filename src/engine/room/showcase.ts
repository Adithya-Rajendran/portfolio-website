// Camera poses and drag limits for the five exhibits in the fabrication bay.
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { exhibit } from '../../content/locations.ts';
import lenses from '../../../blender/studies.json' with { type: 'json' };
import { tanHalf } from '../kit/view.ts';
import type { Pose } from '../types.ts';

const vector = ([x, y, z]: number[]) => new Vector3(x, z, -y);
export const crane = { pos: vector(lenses.crane.eye), tgt: vector(lenses.crane.aim), fov: lenses.crane.angle };
const landscapeWheel = { halfHeight: 3.864612676, drop: .467570423, far: 7.2 };
const limits = {
  rover: [69, 68, 1.24, 2.52, 3.42],
  clock: [78, 30, 1.28, 2.25, 2.31],
  compute: [82, 86, .96, 2.53, 3.37],
  cloud: [81, 80, .95, 2.51, 3.51],
  wheel: [71, 34, 1.04, 5.83, 6.46],
};
type Study = keyof typeof limits;

export class Inspection {
  rig?: { update(time: number): void; settled(): boolean };
  readonly target: Vector3;
  readonly direction: Vector3;
  private readonly bearing: number;
  private readonly elevation: number;
  private readonly span: number;
  private readonly limits: number[];
  private readonly floor: number;
  private yaw = 0;
  private tilt = 0;
  private goal = 0;
  private rise = 0;
  private radius = 0;

  constructor(readonly key: Study, private readonly camera: Pick<PerspectiveCamera, 'fov' | 'aspect'>) {
    const view = lenses[key];
    this.target = vector(view.aim);
    this.direction = vector(view.eye).sub(this.target);
    this.span = this.direction.length() * tanHalf(view.angle);
    this.direction.normalize();
    this.bearing = Math.atan2(this.direction.x, this.direction.z);
    this.elevation = Math.asin(this.direction.y);
    this.floor = key === 'wheel' ? 2.94 : 1.70;
    this.limits = limits[key];
  }

  reset() { this.yaw = this.goal = this.tilt = this.rise = 0; }

  move(dx: number, dy: number) {
    const [left, right] = this.limits;
    this.goal = MathUtils.clamp(this.goal + dx, -MathUtils.degToRad(left), MathUtils.degToRad(right));
    this.rise = MathUtils.clamp(this.rise + dy, -.36, .43);
  }

  settled() { return (this.rig?.settled() ?? true) && Math.abs(this.rise - this.tilt) + Math.abs(this.goal - this.yaw) < .0001; }

  pose(): Pose {
    const [, , width, near, far] = this.limits;
    const visible = tanHalf(this.camera.fov) * Math.min(1, this.camera.aspect / width);
    const landscape = this.key === 'wheel' ? MathUtils.smoothstep(this.camera.aspect, 1, 1.4) : 0;
    const halfHeight = MathUtils.lerp(1.25 * this.span, landscapeWheel.halfHeight, landscape);
    this.radius = MathUtils.clamp(halfHeight / visible, near, MathUtils.lerp(far, landscapeWheel.far, landscape));
    const tgt = this.target.clone();
    tgt.y -= MathUtils.lerp(this.span * .105, landscapeWheel.drop, landscape);
    return { pos: this.place(new Vector3(), 1), tgt };
  }

  place(pos: Vector3, alpha: number) {
    this.yaw += (this.goal - this.yaw) * alpha;
    this.tilt += (this.rise - this.tilt) * alpha;
    const theta = this.bearing + this.yaw;
    const dy = Math.max(this.floor - this.target.y, this.radius * Math.sin(this.elevation + this.tilt));
    const r = Math.sqrt(Math.max(0, this.radius ** 2 - dy ** 2));
    return pos.set(r * Math.sin(theta), dy, r * Math.cos(theta)).add(this.target);
  }
}

export function study(url: string | undefined, camera: PerspectiveCamera): Inspection | undefined {
  if (!url?.startsWith('/portfolio/')) return;
  const model = exhibit(url.split('/')[2]);
  if (model) return new Inspection(model, camera);
}
