// Screen coordinates and pointer rays while the canvas shows the previous frame.
import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { aimRay, coverView } from './view.ts';

it.each([[390, 844, 844, 390], [844, 390, 390, 844], [390, 844, 390, 735], [820, 800, 820, 800]])(
  'matches a cover crop from %d × %d to %d × %d for a shifted camera',
  (width, height, w, h) => {
    const camera = new PerspectiveCamera(65, width / height, .3, 3000);
    camera.position.set(3, 4, -9);
    camera.lookAt(8, 5, 4);
    camera.setViewOffset(width, height, 14, 12, width, height);
    camera.updateMatrixWorld();
    const before = camera.projectionMatrix.clone();
    const display = coverView(camera, width / height, w / h);
    const scale = Math.max(w / width, h / height);
    for (const point of [new Vector3(8, 5, 4), new Vector3(7.6, 5.1, 4.2)]) {
      const image = point.clone().project(camera);
      const x = (w + image.x * width * scale) / 2;
      const y = (h - image.y * height * scale) / 2;
      const target = point.clone().project(display);
      expect((1 + target.x) * w / 2).toBeCloseTo(x, 6);
      expect((1 - target.y) * h / 2).toBeCloseTo(y, 6);
      expect(aimRay(new Raycaster(), display, x, y, w, h).ray.distanceToPoint(point)).toBeLessThan(.00001);
    }
    expect(camera.projectionMatrix.equals(before)).toBe(true);
  },
);
