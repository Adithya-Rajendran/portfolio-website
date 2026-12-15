// Library flight paths between the dock, reading position and high and low shelves.
import type { Vector3 } from 'three';
import { smoothstep } from './kit/motion.ts';

const cruise = 2.66, edge = 4.36, deck = 3.6;
export const speed = 9;

export function approach(shelf: Vector3) {
  const point = shelf.clone();
  point.x -= Math.sign(shelf.x)*.85;
  if (point.y > deck) point.y = Math.max(5.26,point.y);
  return point;
}

export function route(from: Vector3, to: Vector3) {
  const wall = Math.abs(from.x) > edge && Math.abs(to.x) > edge && from.x*to.x > 0;
  const turn = wall && (from.y > deck) !== (to.y > deck);
  const distance = from.distanceTo(to);
  const overhead = from.y > deck && to.y > deck;
  const middle = overhead ? Math.max(from.y,to.y) : cruise;
  const pull = turn ? Math.sign(from.x)*2.26 : 0;
  const duration = distance > .01 ? .24 + (distance + (turn ? 1.4 : 0))/speed : 0;
  return { from, to, middle, pull, duration };
}

function lift(end: Vector3, k: number, pull: number) {
  if (end.y > deck) return smoothstep(pull ? .36 : .322,pull ? .64 : .645,k);
  return smoothstep(.018, .357, k);
}

export function sample(q: ReturnType<typeof route>, t: number, point: Vector3) {
  const { from, to, middle, pull } = q;
  const fraction = smoothstep(.104,.896,t);
  point.lerpVectors(from,to,fraction);
  point.x -= pull*4*fraction*(1-fraction);
  point.y = middle + (from.y-middle)*(1-lift(from,t,pull)) + (to.y-middle)*(1-lift(to,1-t,pull));
  return point;
}
