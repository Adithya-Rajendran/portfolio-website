// Fabrication Bay camera paths and gaze interpolation between exhibit views.
import { MathUtils, type Vector3 } from 'three';
import survey from '../../../blender/surveyors.json' with { type: 'json' };
import fleet from './machines.json';

const PLINTHS = [[-4.6, -2.5], [4.6, -2.5], [-4.6, -12.5], [4.6, -12.5]] as const;
let workspaces: number[][] | undefined;
function machinePositions() {
  return workspaces ??= [[survey.projects[0], -survey.projects[1]], ...fleet.projects.map(({ foot }) => [foot[0], -foot[1]])];
}
const { clamp, lerp, smoothstep } = MathUtils;

function liftWeight(from: Vector3, to: Vector3, span: number) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const span2 = Math.max(.00001, span * span);
  const clearance = (obstacles: readonly (readonly number[])[], inner: number) => {
    let distance = Infinity;
    for (const [x, z] of obstacles) {
      const t = clamp(((x - from.x) * dx + (z - from.z) * dz) / span2, 0, 1);
      distance = Math.min(distance, Math.hypot(from.x + t * dx - x, from.z + t * dz - z));
    }
    return 1 - smoothstep(distance,inner,inner+.8);
  };
  const low = 1 - smoothstep(Math.min(from.y, to.y), 1.3, 1.75);
  return Math.max(low, clearance(PLINTHS,2.06), clearance(machinePositions(),1.02));
}

function shortTurn(angle: number) {
  return Math.abs(angle) > Math.PI ? angle - Math.sign(angle) * 2 * Math.PI : angle;
}

export function flyby(outPos: Vector3, outTgt: Vector3, fromPos: Vector3, fromTgt: Vector3,
  toPos: Vector3, toTgt: Vector3, t: number, anchor: Vector3 | 'overview' = toPos) {
  if (t <= 0) { outPos.copy(fromPos); outTgt.copy(fromTgt); return; }
  if (t >= 1) { outPos.copy(toPos); outTgt.copy(toTgt); return; }
  const span = Math.hypot(toPos.x - fromPos.x, toPos.z - fromPos.z);
  const weight = liftWeight(fromPos, toPos, span);
  const overhead = clamp((Math.max(fromPos.y, toPos.y) - 4.5) / 1.2, 0, 1);
  const travel = lerp(t, smoothstep(t, 0, 1), Math.max(.22, weight, overhead));
  const crest = 3.4 + Math.min(span * .07, 1);
  const rise = crest - (fromPos.y + toPos.y) / 2;
  const lift = 4 * t * (1 - t) * rise * (rise < 0 ? 1 : lerp(.18, 1, weight)) * smoothstep(span, 0, 3.35);

  const ax = fromTgt.x - fromPos.x, ay = fromTgt.y - fromPos.y, az = fromTgt.z - fromPos.z;
  const bx = toTgt.x - toPos.x, by = toTgt.y - toPos.y, bz = toTgt.z - toPos.z;
  const start = Math.atan2(ax, -az), end = Math.atan2(bx, -bz);
  const arrival = anchor === 'overview' ? 0 : anchor === toPos ? end : Math.atan2(toTgt.x - anchor.x, anchor.z - toTgt.z);
  const yaw = start + (shortTurn(arrival - start) + shortTurn(end - arrival)) * t;
  const pitch = lerp(Math.atan2(ay, Math.hypot(ax, az)), Math.atan2(by, Math.hypot(bx, bz)), t) - .11 * Math.max(lift, 0);
  const range = lerp(Math.hypot(ax, ay, az), Math.hypot(bx, by, bz), t);
  const reach = range * Math.cos(pitch);
  outPos.set(lerp(fromPos.x, toPos.x, travel), lerp(fromPos.y, toPos.y, t) + lift, lerp(fromPos.z, toPos.z, travel));
  outTgt.set(outPos.x + reach * Math.sin(yaw), outPos.y + range * Math.sin(pitch), outPos.z - reach * Math.cos(yaw));
}
