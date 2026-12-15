// Atlas packing, probe orientation and the roughness ladder of the room environment.
import { expect, test } from 'vitest';
import { cubeLayout } from './cube-uv.ts';

const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];

test.each([128, 256, 512, 768, 1024])('the %i panorama fills each CubeUV cell exactly once', (pixels) => {
  const { geometry, width, height } = cubeLayout(pixels);
  const side = 2 ** Math.floor(Math.log2(pixels)) / 4;
  const levels = Math.log2(side) + 3;
  expect(height).toBe(4 * side);
  expect(width).toBe(Math.max(336, 3 * side));
  const { direction, position } = geometry.attributes;
  expect(direction.count).toBe(levels * 24);
  expect(geometry.index?.count).toBe(levels * 36);
  let roughness = -1;
  for (let level = 0; level < levels; level++) {
    const size = Math.max(16, side >> level);
    const x = Math.max(0, level - Math.log2(side / 16)) * 48;
    const y = height - 4 * size;
    const lod = direction.getW(level * 24);
    expect(lod).toBeGreaterThan(roughness);
    roughness = lod;
    for (let face = 0; face < 6; face++) {
      const i = (level * 6 + face) * 4;
      const u = x + size * (face % 3), v = y + size * (face >= 3 ? 1 : 0);
      expect((position.getX(i) + 1) * width / 2).toBeCloseTo(u, 3);
      expect((position.getX(i + 3) + 1) * width / 2).toBeCloseTo(u + size, 3);
      expect((position.getY(i) + 1) * height / 2).toBeCloseTo(v, 3);
      expect((position.getY(i + 3) + 1) * height / 2).toBeCloseTo(v + size, 3);
      for (const [j, axis] of axes[face].entries()) {
        const lo = direction.getComponent(i, j), hi = direction.getComponent(i + 3, j);
        expect((lo + hi) / 2).toBeCloseTo(axis);
        expect(Math.abs(lo)).toBeCloseTo(axis ? 1 : size / (size - 2));
      }
      for (let k = i; k < i + 4; k++) expect(direction.getW(k)).toBe(lod);
    }
  }
  expect(direction.getW(0)).toBe(0);
  expect(roughness).toBe(4);
  geometry.dispose();
});
