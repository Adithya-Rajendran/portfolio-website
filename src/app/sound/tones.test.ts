// Audio buffer lengths, repeatability, safe peaks and fades of the control sounds.
import { expect, it } from 'vitest';
import { lengths, renderCue, sampleRate, type Cue } from './tones.ts';

it.each(Object.keys(lengths) as Cue[])('renders a quiet, finite %s cue with silent boundaries', (name) => {
  const samples = renderCue(name);
  expect(samples.length).toBe(Math.ceil(sampleRate * lengths[name]));
  expect(samples.length).toBeLessThan(sampleRate);
  expect(Math.abs(samples[0]) + Math.abs(samples[samples.length - 1])).toBe(0);
  const copy = renderCue(name);
  expect(samples.every((x, i) => Number.isFinite(x) && Math.abs(x) < .22 && x === copy[i])).toBe(true);
  const power = samples.reduce((sum, x) => sum + x * x, 0) / samples.length;
  expect(Math.sqrt(power)).toBeGreaterThan(.008);
  expect(Math.sqrt(power)).toBeLessThan(.04);
  expect(Math.abs(samples.reduce((sum, x) => sum + x, 0) / samples.length)).toBeLessThan(.0005);
});
