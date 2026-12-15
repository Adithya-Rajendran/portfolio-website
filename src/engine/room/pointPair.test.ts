// Point-lamp shader selection for clear-coated surfaces and spotlights.
import { Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import { createMirror } from '../mirror.ts';
import type { Lamp } from './info.ts';
import { createLook, liveMat } from './materials.ts';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));

const bulb: Lamp = { pos: [1, 2, 3], radius: .12, intensity: [1, 2, 3] };
const spot: Lamp = { ...bulb, dir: [0, 1, 0], cos: .8, smooth: .12 };

function shader(lights: Lamp[], grid = false) {
  const k = createLook({
    cam: [0, 0, 0], tgt: [0, 1, 0], hdr_range: 8, em: {}, floor: { ior: 1.5, rough: [.2, .24], tile: 2 },
    probe: { origin: [0, 0, 0], bounds: { min: [-4, -4, 0], max: [4, 4, 4] }, width: 512, height: 256, range: 16 },
    lights,
  }, { bake: () => ({ value: null }) }, createMirror(true), true, new Vector3());
  if (grid) k.setLampGrid({ K: 1, uniforms: {} });
  return liveMat(k, { value: null }, 'props', 1).fragmentShader;
}

test('omnidirectional lights share their computations for the base and coat', () => {
  const code = shader(Array(8).fill(bulb));
  expect(code).toContain('pointPair(vW');
  expect(code).toContain('coatLight*(coatW*fin.b)');
  expect(code).not.toContain('lampLobe(vW');
});

test('directional lights and grids retain their cone and cell lookups', () => {
  for (const code of [shader([bulb, spot]), shader([bulb, bulb], true)]) {
    expect(code).not.toContain('pointPair(vW');
    expect(code).toContain('lampLobe(vW');
  }
  expect(shader([])).not.toContain('pointPair(vW');
});
