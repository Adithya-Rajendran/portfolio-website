// Projection and focus moves for the two framing cameras above Earth.
import frames from './frames.json';

type V = readonly number[];
export type Frame = typeof frames.portal;
export type Room = keyof typeof frames.modules;
export const { portal, zenith, modules } = frames;
export const spin = Math.PI * frames.rpm / 30;
const origin = [0, 0, 0];
const length = (a: V) => Math.hypot(...a);
const scale = (a: V, k: number) => a.map((x) => x * k);
const unit = (a: V) => scale(a, 1 / length(a));
const add = (a: V, b: V, t = 1) => a.map((x, i) => x + t * b[i]!);
const cross = (a: V, b: V) => [
  a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!,
];
const dot = (a: V, b: V) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export function turn(a: V, rad: number) {
  const s = Math.sin(rad), c = Math.cos(rad);
  return [a[0]!, a[1]! * c - a[2]! * s, a[1]! * s + a[2]! * c];
}

function matrix(x: V, y: V, z: V, w: V, eye: V, near: number, distance: number) {
  return new Float32Array([
    x[0]!, y[0]!, z[0]!, w[0]!, x[1]!, y[1]!, z[1]!, w[1]!, x[2]!, y[2]!, z[2]!, w[2]!,
    -dot(eye, x), -dot(eye, y), -dot(eye, z) - near, distance - dot(eye, w),
  ]);
}

export function shadow(sun: V) {
  const tangent = unit(cross([0, 0, 1], sun));
  return matrix(scale(tangent, 1 / 250), scale(cross(sun, tangent), 1 / 250), scale(sun, -1 / 260), origin, origin, 0, 1);
}

export function orbitLimits(width: number) {
  const pitch = width < 350 ? .15 : width < 385 ? .24 : width < 425 ? .33 : .38;
  return { pitch, left: width < 440 ? -.42 : width < 640 ? -.51 : -.64 };
}

export function hatch(room: Room) {
  const [x, y, z] = modules[room];
  return [x + frames.hatch, y, z];
}

export function camera(frame: Frame, dx = 0, dy = 0, approach = 0, target: V = origin) {
  const out = unit(add(add(unit(frame.eye), frame.right, dx), frame.up, dy));
  const z = unit(add(scale(out, 1 - approach), [.92, -.19, .17], approach));
  const right = unit(cross(frame.up, z));
  const up = cross(z, right);
  const range = Math.exp(-2.94 * approach);
  const distance = length(frame.eye) * range;
  const eye = add(scale(target, 1 - (1 - approach) * range), z, distance);
  const f = frame.lens / (18 * frame.crop);
  const x = add(scale(right, f), z, 2 * frame.shift * (1 - approach));
  const y = scale(up, f * frame.crop * 16 / 9);
  const projection = matrix(x, y, scale(z, -1.0005), scale(z, -1), eye, 1.500375, 0);
  function project(point: V) {
    const d = add(point, eye, -1), depth = -dot(d, z);
    return { x: .5 + .5 * dot(x, d) / depth, y: .5 - .5 * dot(y, d) / depth, depth };
  }
  return { projection, eye, project };
}
