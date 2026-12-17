// Camera framing and movement tests for the five fabrication exhibits.
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import lenses from '../../../blender/studies.json';
import { crane, study } from './showcase.ts';

const exhibits = [
  ['driving-detection-evaluation', 'rover'],
  ['robot-scene-memory', 'clock'],
  ['local-coding-agent-benchmarks', 'compute'],
  ['homelab', 'cloud'],
  ['personal-website', 'wheel'],
] as const;

const fromBlender = ([x, y, z]: number[]) => new Vector3(x, z, -y);

for (const [slug, key] of exhibits) {
  test(`${key} starts on its Cycles camera axis and fits the target after a resize`, () => {
    const lens = lenses[key];
    const camera = new PerspectiveCamera(56.5, 16 / 9, .3, 3000);
    const item = study('/portfolio/' + slug + '/', camera)!;
    expect(item.target).toEqual(fromBlender(lens.aim));
    const direction = fromBlender(lens.eye).sub(item.target).normalize();
    const start = item.pose();
    expect(start.pos.clone().sub(item.target).normalize().dot(direction)).toBeCloseTo(1, 7);
    for (const [w, h] of [[1920, 1080], [1024, 768], [390, 844], [320, 568], [844, 390]]) {
      camera.aspect = w / h;
      camera.fov = Math.min(108, MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(56.5 / 2)) * Math.max(1, 16 / 9 / camera.aspect))));
      camera.updateProjectionMatrix();
      const pose = item.pose();
      camera.position.copy(pose.pos);
      camera.lookAt(pose.tgt);
      camera.updateMatrixWorld();
      const at = item.target.clone().project(camera);
      expect(Math.abs(at.x)).toBeLessThan(.05);
      expect(Math.abs(at.y)).toBeLessThan(.2);
      expect(at.z).toBeGreaterThan(-1);
      expect(at.z).toBeLessThan(1);
    }
  });

  test(`${key} orbits within its bounds and resets after repeated inputs`, () => {
    for (const [fov, aspect] of [[56.5, 16 / 9], [108, 390 / 844]]) {
      const camera = new PerspectiveCamera(fov, aspect, .3, 3000);
      const item = study('/portfolio/' + slug + '/', camera)!;
      const first = item.pose();
      const radius = first.pos.distanceTo(item.target);
      for (const step of [-1, 1]) {
        for (const pitch of [-1, 1]) {
          item.move(step * 1200, pitch * 500);
          expect(item.settled()).toBe(false);
          const end = item.place(new Vector3(), 1);
          expect(item.settled()).toBe(true);
          expect(end.distanceTo(item.target)).toBeCloseTo(radius, 6);
          expect(end.distanceTo(first.pos)).toBeGreaterThan(.6);
          expect(Math.abs(end.x)).toBeLessThan(7);
          expect(-end.z).toBeGreaterThan(-7);
          expect(-end.z).toBeLessThan(25);
          expect(end.y).toBeGreaterThanOrEqual(1.2);
          expect(end.y).toBeLessThan(6.5);
          item.move(step * 100, pitch * 500);
          expect(item.place(new Vector3(), 1).distanceTo(end)).toBeCloseTo(0, 6);
          item.reset();
          expect(item.pose().pos).toEqual(first.pos);
        }
      }
    }
  });
}

test('the live station model lines up with the four rendered arrival views', () => {
  const camera = new PerspectiveCamera();
  const model = study('/portfolio/personal-website/', camera)!;
  const span = Math.tan(MathUtils.degToRad(56.5 / 2)) * 16 / 9;
  for (const [aspect, x, y, z, aim] of [
    [16 / 9, 2.6627534, 12.3187620, 3.1765317, 2.6724296],
    [1.56, 2.3365661, 13.1372137, 3.1720565, 2.6724296],
    [1, 2.1583707, 13.5843321, 3.1696118, 2.8332453],
    [390 / 844, 2.2107600, 13.4528796, 3.1703305, 2.8332453],
  ]) {
    camera.aspect = aspect;
    camera.fov = Math.min(aspect <= .75 ? crane.fov : 96, MathUtils.radToDeg(2 * Math.atan(span / aspect)));
    const { pos, tgt } = model.pose();
    expect(pos.distanceTo(fromBlender([x, y, z]))).toBeLessThan(.000001);
    expect(tgt.distanceTo(fromBlender([0, 19, aim]))).toBeLessThan(.000001);
  }
});

test('portrait crane starts inside the bay, above the exhibits, and points down the aisle', () => {
  expect(crane.pos.toArray()).toEqual([0, 5.25, 6.35]);
  expect(crane.tgt.toArray()).toEqual([0, 1.25, -8.2]);
  expect(crane.fov).toBe(108);
});

test('ordinary screens and unrelated links do not pick up exhibit camera controls', () => {
  const camera = new PerspectiveCamera();
  for (const url of [undefined, '', '/portfolio/', '/portfolio/gb10-memory-guard/', '/portfolio/constructor/', '/about/', '/blog/my-homelab/', '/blog/homelab/']) {
    expect(study(url, camera)).toBeUndefined();
  }
});
