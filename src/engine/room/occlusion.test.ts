// Tests of the two-view camera, tracking frame, return motion and clipping limits.
import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { clockAim, clockEye, clockFov, clockVisible } from './clock-view.ts';
import { Observation, visibility } from './occlusion.ts';

function room(w: number, h: number, still = false) {
  const fov = 56.5;
  const camera = new PerspectiveCamera(fov, w / h, .3, 3000);
  const observer = new Observation(camera, still);
  const draw = (dt = .16) => {
    const look = new Vector3(3, 1, -3);
    camera.position.set(6, 2, 1);
    observer.place(look, fov, w, h, dt);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    return observer.read(w, h);
  };
  return { camera, observer, draw, fov };
}

test('visibility follows each measured view and interpolates between measurements', () => {
  clockVisible.forEach((p, i) => expect(visibility(i / 20)).toBe(p));
  expect(visibility(.475)).toBe(46);
  expect(visibility(-1)).toBe(0);
  expect(visibility(2)).toBe(100);
  for (let i = 1; i <= 100; i++) expect(visibility(i / 100)).toBeGreaterThanOrEqual(visibility((i - 1) / 100));
});

for (const [w, h] of [[1440, 900], [1024, 768], [390, 844], [320, 568], [320, 880], [844, 390], [568, 320]]) {
  test('clock and controls fit at ' + w + ' × ' + h, () => {
    const { observer, draw, camera } = room(w, h, true);
    const side = h <= 540 && w >= 1.3 * h && w >= 550;
    for (let i = 0; i <= 20; i++) {
      observer.set(i / 20, true);
      const shot = draw()!;
      expect(shot.at).toBeCloseTo(i / 20);
      expect(shot.percent).toBe(clockVisible[i]);
      const { rect } = shot;
      expect(rect.left).toBeGreaterThan(0);
      expect(rect.right).toBeLessThan(side ? w * .54 : w);
      expect(rect.top).toBeGreaterThan(85);
      expect(rect.bottom).toBeLessThan(side ? h : h - (w < 740 ? 203 : 146));
      expect(rect.width).toBeGreaterThan(.3 * Math.min(w, h));
      const target = new Vector3(...clockAim).project(camera);
      expect((target.x + 1) * w / 2).toBeGreaterThan(rect.left);
      expect((1 - target.y) * h / 2).toBeLessThan(rect.bottom);
      expect(camera.fov).toBeCloseTo(clockFov(w / h));
      expect(camera.position.distanceTo(new Vector3(...clockEye(shot.at)))).toBeLessThan(1e-5);
    }
  });
}

test('the first frame after a direct link matches the prepared view without revealing the clock', () => {
  const { observer, draw, camera, fov } = room(390, 844);
  observer.set(1);
  expect(draw(1)?.percent).toBe(100);
  observer.clear(fov);
  observer.prime();
  const prepared = draw(0);
  const eye = camera.position.clone();
  expect(prepared?.percent).toBe(0);
  expect(observer.clear(fov)).toBe(true);
  expect(draw(0)).toBeNull();
  observer.prime();
  observer.set(0);
  expect(draw(0)).toEqual(prepared);
  expect(camera.position).toEqual(eye);
  observer.set(1, true);
  expect(draw(1.2)?.percent).toBe(100);
  observer.set(null);
  expect(draw(1)).toBeNull();
  expect(camera.fov).toBe(fov);
  expect(observer.settled()).toBe(true);
});

test('the toggle animates both ways and the slider can interrupt the motion', () => {
  const { observer, draw, camera, fov } = room(1024, 768);
  expect(draw()).toBeNull();
  observer.set(0);
  expect(draw()).toBeNull();
  expect(draw(.5)?.percent).toBe(0);
  observer.set(1, true);
  expect(draw(.58)?.percent).toBe(51);
  expect(observer.settled()).toBe(false);
  expect(draw(.58)?.percent).toBe(100);
  expect(observer.settled()).toBe(true);
  observer.set(0, true);
  expect(draw(.58)?.percent).toBe(51);
  observer.set(.35);
  expect(draw()?.percent).toBe(20);
  observer.set(NaN);
  expect(draw()?.percent).toBe(20);
  observer.set(null);
  expect(draw()).toBeNull();
  expect(draw(.5)).toBeNull();
  expect(camera.view?.enabled).toBeFalsy();
  expect(camera.fov).toBe(fov);
  expect(camera.position.toArray()).toEqual([6, 2, 1]);
});

test('a room change during entry resets the original lens', () => {
  const { camera, observer, draw, fov } = room(320, 568);
  const normal = camera.projectionMatrix.clone();
  observer.set(.5);
  draw();
  expect(camera.projectionMatrix.equals(normal)).toBe(false);
  expect(observer.clear(fov)).toBe(true);
  expect(camera.projectionMatrix.equals(normal)).toBe(true);
  expect(draw()).toBeNull();
  expect(observer.clear(fov)).toBe(false);
});
