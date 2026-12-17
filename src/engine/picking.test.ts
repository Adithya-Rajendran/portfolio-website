// Checks of the fabrication tour and the standard room order.
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Pick } from './types.ts';
import { pickHit, tourOrder } from './picking.ts';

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

test('only the delivered book opens the current article over the catalogue behind it', () => {
  const view = new PerspectiveCamera(50, 1, .1, 20);
  view.position.copy(camera);
  view.updateMatrixWorld();
  const terminal = pick(0), article = pick(4), book = new Group(), pages = new Group();
  pages.add(new Mesh(new BoxGeometry(1.2, .8, .08)));
  book.add(pages);
  book.position.z = 1;
  book.updateMatrixWorld();
  terminal.mesh.updateMatrixWorld();
  terminal.enterTarget = () => book;
  const hit = (x = 100) => pickHit([terminal], view, x, 100, 200, 200, terminal)?.pick;
  expect(hit()).toBe(terminal);
  terminal.enter = () => article;
  expect(hit(90)).toBe(article);
  expect(hit(110)).toBe(article);
  expect(hit(10)).toBeUndefined();
  book.visible = false;
  expect(hit()).toBe(terminal);
  book.visible = true;
  book.position.x = 2;
  book.updateMatrixWorld();
  expect(hit()).toBe(terminal);
});
