// Checks of the fabrication tour and the standard room order.
import { BoxGeometry, Mesh, Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Pick } from './types.ts';
import { tourOrder } from './picking.ts';

const camera = new Vector3(0, 0, 5);

function pick(x: number, key?: string): Pick {
  const mesh = new Mesh(new BoxGeometry());
  mesh.position.x = x;
  return {
    mesh, pose: () => ({ pos: camera.clone(), tgt: mesh.position }),
    inspection: key ? { key, reset() {}, settled: () => true, move() {}, place: (p) => p } : undefined,
  };
}

test('the project tour wraps around numbered exhibits while other rooms include doors', () => {
  const ordered = [pick(-4, 'rover'), pick(4, 'clock'), pick(-4, 'compute'), pick(4, 'cloud'), pick(0, 'wheel')];
  const door = Object.assign(pick(1), { door: { label: 'Return' } });
  expect(tourOrder([door, ...ordered, { ...pick(-1), aside: true }], camera, 'projects')).toEqual(ordered);
  expect(tourOrder([door, ...ordered, { ...pick(-1), aside: true }], camera)).toEqual([...ordered, door]);
});

test('other tours keep stations in sequence and the other points in view order', () => {
  const others = [pick(-2), pick(3)], stations = [0, 1, 2].map((station) => ({ ...pick(2 - station), station }));
  expect(tourOrder([others[1], ...[...stations].reverse(), others[0]], camera)).toEqual([...stations, ...others]);
});
