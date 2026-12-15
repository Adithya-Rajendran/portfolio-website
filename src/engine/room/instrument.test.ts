// Projection and lifecycle checks for the fabrication instruments.
import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { toRect } from '../picking.ts';
import { displays, intervals } from './displays.ts';
import { Instrument } from './instrument.ts';

for (const model of Object.values(displays)) {
  test(model.key + ' keeps every annotation on its model when the panel moves', () => {
    const camera = new PerspectiveCamera(56, 1, .3, 3000);
    const lens = new Instrument(camera, true);
    for (const [w, h, x, y, width, height] of [
      [1440, 900, 546, 105, 842, 698],
      [390, 844, 10, 60, 370, 407],
      [320, 568, 8, 54, 304, 167],
      [844, 390, 20, 55, 402, 311],
      [568, 320, 10, 50, 239, 253],
      [1024, 768, 414, 60, 574, 653],
    ]) {
      const look = new Vector3();
      camera.position.set(0, 2, 5);
      camera.aspect = w / h;
      const rect = toRect(x, y, width, height);
      lens.show(model, rect);
      expect(lens.place(look, 56, w, h, .01)).toBe(true);
      expect(lens.settled()).toBe(true);
      camera.lookAt(look); camera.updateMatrixWorld();
      const center = new Vector3().fromArray(model.aim).project(camera);
      expect((center.x + 1) * w / 2).toBeCloseTo(x + width / 2);
      expect((1 - center.y) * h / 2).toBeCloseTo(y + height / 2);
      const points = lens.read(w, h)!;
      expect(points.length).toBe({ rover: 8, compute: 3, cloud: 7, wheel: intervals * 2 }[model.key]);
      expect(lens.read(w, h)).toBe(points);
      for (const p of points) {
        expect(p.x).toBeGreaterThan(rect.left);
        expect(p.x).toBeLessThan(rect.right);
        expect(p.y).toBeGreaterThan(rect.top);
        expect(p.y).toBeLessThan(rect.bottom);
      }
      if (model.key === 'cloud') expect(points[0].y).toBeLessThan(points[6].y);
    }
    lens.show(null);
    expect(lens.settled()).toBe(false);
    lens.place(new Vector3(), 56, 1024, 768, .1);
    expect(lens.settled()).toBe(true);
    expect(camera.view?.enabled).toBe(false);
    expect(camera.fov).toBe(56);
    expect(lens.read(1024, 768)).toBeNull();
  });
}

test('a visitor can reverse the camera in mid-flight, pause and change rooms', () => {
  const camera = new PerspectiveCamera(76, 1, .3, 3000);
  const lens = new Instrument(camera, false);
  const rect = toRect(8, 50, 304, 240);
  const tick = (dt: number) => {
    const look = new Vector3(3, 2, 2);
    camera.position.set(3, 2, 4);
    lens.place(look, 76, 320, 640, dt);
    camera.lookAt(look); camera.updateMatrixWorld();
    return lens.read(320, 640);
  };
  lens.show(displays.cloud, rect);
  expect(tick(.2)).toBeNull();
  lens.show(null);
  expect(tick(.3)).toBeNull();
  expect(camera.view?.enabled).toBe(false);
  lens.show(displays.cloud, rect);
  expect(tick(1)).toHaveLength(7);
  expect(lens.clear(76)).toBe(true);
  expect(tick(1)).toBeNull();
  expect(camera.fov).toBe(76);
});
