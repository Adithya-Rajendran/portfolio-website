// Scene sampling, resolution ceilings, manual graphics choices and stored room modes.
import { expect, test } from 'vitest';
import { Governor, loadRoomMode, saveRoomMode } from './governor.ts';
import { automaticResolution, canvasRatio, modeKey, reflectionRatio, samplingLimit, scaleRange, screenRatio } from './resolution.ts';

test('supersampling fits the frame budget and the texture and renderbuffer limits', () => {
  expect(samplingLimit(1440, 810, 8192, false, 8)).toBe(2);
  expect(samplingLimit(1920, 1080, 4096, false, 8)).toBe(2);
  expect(samplingLimit(2560, 1440, 8192, false, 8)).toBe(1.5);
  expect(samplingLimit(3840, 2160, 8192, false, 8)).toBe(1);
  expect(samplingLimit(4096, 720, 4096, false, 8)).toBe(1);
  expect(samplingLimit(1024, 8192, 8192, false, 8)).toBe(1);
  expect(samplingLimit(1920, 1080, 8192, false, 4)).toBeCloseTo(Math.SQRT2, 3);
  expect(samplingLimit(690, 1420, 4096, true)).toBe(1.4);
});

test('a fast GPU can increase scene detail on a large display after the first frames', () => {
  const initial = samplingLimit(3840, 2160, 8192, false, 8);
  const timed = samplingLimit(3840, 2160, 8192, false, 8, true);
  expect(initial).toBe(1);
  expect(timed).toBe(1.25);
  expect(samplingLimit(3840, 2160, 4096, false, 8, true)).toBe(1.066);
  expect(samplingLimit(3840, 2160, 8192, false, undefined, true)).toBe(1);
  expect(samplingLimit(3840, 2160, 8192, false, 4, true)).toBe(1);
  expect(samplingLimit(3840, 2160, 8192, true, 8, true)).toBe(1);
  expect(samplingLimit(2560, 1440, 8192, false, 8, true)).toBe(1.5);
  const gov = new Governor({ max: initial, target: 45, hasGpuTimer: true });
  gov.max = timed;
  for (let i = 0; i < 180; i++) gov.update(16, [16]);
  expect(gov.scale).toBe(initial);
  for (let i = 0; i < 180; i++) gov.update(16, [5]);
  expect(gov.scale).toBe(timed);
  for (let i = 0; i < 120 && gov.scale > initial; i++) gov.update(24, [31]);
  expect(gov.scale).toBe(initial);
  expect(gov.tier).toBe(0);
});

test('resolution overrides and adaptive fallbacks retain control of the output', () => {
  for (const key of ['tier', 'scale', 'msaa', 'fx', 'dpr']) {
    expect(automaticResolution(new URLSearchParams({ [key]: '1' }))).toBe(false);
  }
  expect(automaticResolution(new URLSearchParams('view=3d'))).toBe(true);
  expect(screenRatio(1440, 810, 1, {})).toBe(1);
  expect(screenRatio(1440, 810, 2, { software: true }) ** 2 * 1440 * 810).toBeCloseTo(580_000);
  expect(screenRatio(1440, 810, 2, { stressed: true }) ** 2 * 1440 * 810).toBeCloseTo(810_000);
  expect(screenRatio(1920, 1080, 1, { economy: 'desktop' })).toBe(.625);
  expect(screenRatio(1280, 720, 2, { economy: 'desktop' })).toBe(.9375);
  expect(screenRatio(1024, 600, 1, { economy: 'desktop' })).toBe(1);
  expect(screenRatio(390, 844, 3, { mobile: true, economy: 'handheld' }) ** 2 * 390 * 844).toBeCloseTo(720_000);
  expect(screenRatio(390, 844, 3, { mobile: true }) ** 2 * 390 * 844).toBeCloseTo(1_048_576);
  expect(screenRatio(390, 844, 1, { mobile: true, economy: 'handheld' })).toBe(1);
  expect(reflectionRatio(.82, 0, 2, true)).toBe(.82);
  expect(reflectionRatio(.66, 1, .50, false)).toBe(.39);
});

test('full detail adapts under load without affecting the other presets', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const gov = new Governor({ max: 2, hasGpuTimer: true });
  const key = modeKey('writing', 'ultra');
  expect(gov.scale).toBe(2);
  expect(saveRoomMode(storage, key, gov.savedMode(0), { max: 2 })).toBe(true);
  expect(loadRoomMode(storage, key, { max: 2 })?.scale).toBe(2);
  expect(modeKey('writing', 'auto')).toBe('writing');
  for (const choice of ['auto', 'economy', 'balanced'] as const) {
    expect(loadRoomMode(storage, modeKey('writing', choice), { max: 2 })).toBeNull();
  }
  for (let i = 0; i < 80 && gov.scale === 2; i++) gov.update(16, [18]);
  expect(gov.scale).toBeLessThan(2);
  expect(gov.scale).toBeGreaterThanOrEqual(1);
  expect(gov.tier).toBe(0);
});

test('overload removes supersampling before reducing native detail', () => {
  const gov = new Governor({ max: 2, target: 45, hasGpuTimer: true });
  gov.temporalFloor = .65;
  for (let i = 0; i < 90 && gov.scale === 2; i++) gov.update(16, [80]);
  expect(gov.scale).toBe(1);
  expect(gov.tier).toBe(0);
  for (let i = 0; i < 90; i++) gov.update(16, [17]);
  expect(gov.scale).toBe(1);
  expect(gov.tier).toBe(0);
  for (let i = 0; i < 90 && gov.tier === 0; i++) gov.update(30, [35]);
  expect(gov.tier).toBe(1);
  expect(gov.scale).toBeLessThanOrEqual(1);
});

test('a change of output resolution cannot apply scene scaling twice', () => {
  const ratio = screenRatio(1920, 1080, 1, {});
  const reduced = screenRatio(1920, 1080, 1, { stressed: true });
  const bounds = scaleRange(ratio, reduced);
  expect(bounds).toEqual({ min: .3125, temporalFloor: .46875 });
  expect(canvasRatio(ratio, reduced, .65)).toBe(1);
  expect(canvasRatio(ratio, reduced, .649)).toBeCloseTo(.99846, 5);
  expect(canvasRatio(ratio, reduced, .3125)).toBe(.625);
  expect(scaleRange(1, 1)).toEqual({ min: .5, temporalFloor: .65 });
  expect(scaleRange(2, .625).min).toBeCloseTo(.15625, 4);
  for (const effects of [true, false]) {
    let last = 0;
    for (let i = 300; i <= 1000; i++) {
      const scale = i / 1000;
      const current = reflectionRatio(.82, 1, scale, effects);
      expect(current).toBeGreaterThanOrEqual(last);
      if (last) expect(current - last).toBeLessThan(.003);
      last = current;
    }
  }
});

test('steady pressure preserves effects below the original full HD threshold', () => {
  const { min, temporalFloor } = scaleRange(1, .625);
  const gov = new Governor({ min, hasGpuTimer: true, tier: 1, scale: .65 });
  gov.temporalFloor = temporalFloor;
  const sizes = new Set<number>();
  for (let i = 0; i < 900; i++) {
    gov.update(16.7, [5 + 30 * gov.scale ** 2]);
    if (i > 300) sizes.add(Math.round(1920 * gov.scale));
  }
  expect(gov.fx).toBe(true);
  expect(gov.scale).toBeLessThan(.65);
  expect(gov.scale).toBeGreaterThanOrEqual(temporalFloor);
  expect(sizes.size).toBe(1);
});
