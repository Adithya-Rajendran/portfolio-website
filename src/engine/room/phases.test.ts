// Texture selection tests for the stabilized Earth, reduced motion and developer overrides.
import { afterEach, expect, test, vi } from 'vitest';
import type { SceneInfo } from './info.ts';

const scene: SceneInfo = { cam: [0, 0, 0], tgt: [0, 1, 0], em: {}, hdr_range: 8, floor: { ior: 1.5, rough: [.1, .2], tile: 1 },
  spin: { phases: 6, period: 120, axis: [0, 1, 0] } };

async function boot(search = '', still = false) {
  vi.resetModules();
  vi.stubGlobal('location', { search, hostname: '' });
  vi.stubGlobal('matchMedia', () => ({ matches: still }));
  vi.doMock('../dev.js', () => ({ params: () => new URLSearchParams(search) }));
  const { Phases } = await import('./phases.ts');
  return new Phases(structuredClone(scene));
}

afterEach(() => {
  vi.doUnmock('../dev.js');
  vi.unstubAllGlobals();
});

test('three texture layers span both signs of a small horizon correction', async () => {
  const layers = await boot();
  expect(layers.skySources).toEqual([0, 1, 5]);
  for (let t = 0; t < 240; t++) {
    const [a, b, mix] = layers.skyAt(t);
    const angle = layers.rollAt(t);
    expect(Math.abs(angle)).toBeLessThanOrEqual(Math.PI / 60);
    expect(a).toBe(0);
    expect(layers.skySources[b]).toBe(angle < 0 ? 5 : 1);
    expect(mix).toBeCloseTo(Math.abs(angle) * 3 / Math.PI);
  }
});

test('a stationary view only needs the nominal layer', async () => {
  const layers = await boot('', true);
  expect(layers.skySources).toEqual([0]);
  expect(layers.skyAt(94)).toEqual([0, 0, 0]);
  expect(layers.phi(35)).toBe(0);
});

test('a full revolution and a fixed review angle keep their original indices', async () => {
  const spin = await boot('?roll=120');
  expect(spin.skySources).toEqual([0, 1, 2, 3, 4, 5]);
  expect(spin.skyAt(70)).toEqual([3, 4, expect.closeTo(.5, 12)]);
  const fixed = await boot('?rollat=270');
  expect(fixed.skyAt(10)).toEqual([4, 5, .5]);
});
