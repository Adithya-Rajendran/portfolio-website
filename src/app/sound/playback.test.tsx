// Browser renders of the six room scores, positional cues, camera tracking and idle fades.
import { expect, it, vi } from 'vitest';
import { fakeStation } from '../test/fake-station.ts';
import { playback } from './playback.ts';
import { idleSeconds } from './score.ts';

const rate = 24000;

function rms(samples: Float32Array, from: number, to: number, sampleRate = rate) {
  const slice = samples.subarray(Math.round(from * sampleRate), Math.round(to * sampleRate));
  return Math.sqrt(slice.reduce((sum, x) => sum + x * x, 0) / slice.length);
}

it.each(['lobby', 'projects', 'writing', 'about', 'experience', 'comms'])('renders a quiet stereo score that fades before idle in %s', async room => {
  const { station } = fakeStation();
  const audio = new OfflineAudioContext(2, rate * idleSeconds, rate);
  const mix = playback(audio, station, room, new Map(), true);
  mix.play('online');
  const result = await audio.startRendering();
  const left = result.getChannelData(0), right = result.getChannelData(1);
  for (const channel of [left, right]) {
    expect(channel.every(sample => Number.isFinite(sample) && Math.abs(sample) < .2)).toBe(true);
    const music = rms(channel, 1.4, 4.5);
    expect(music).toBeGreaterThan(.003);
    expect(music).toBeLessThan(.021);
    expect(rms(channel, idleSeconds - .35, idleSeconds)).toBeLessThan(.00003);
  }
  const difference = left.map((value, i) => value - right[i]);
  expect(rms(difference, 1.4, 4.5)).toBeGreaterThan(.001);
  expect(station.onFrame).not.toHaveBeenCalled();
  mix.stop();
});

it.each([[-1, rate], [1, rate], [-1, 48000], [1, 48000]])('places an object on the correct side of the camera (%i at %i Hz)', async (side, sampleRate) => {
  const { station } = fakeStation();
  station.soundPoint = () => [side * 5.8, 0, -3];
  const audio = new OfflineAudioContext(2, sampleRate, sampleRate);
  const mix = playback(audio, station, 'projects', new Map(), false);
  mix.play('inspect', { pick: 'model' });
  const result = await audio.startRendering();
  const near = result.getChannelData(side < 0 ? 0 : 1);
  const far = result.getChannelData(side < 0 ? 1 : 0);
  expect(rms(near, 0, .23, sampleRate)).toBeGreaterThan(1.08 * rms(far, 0, .23, sampleRate));
  mix.stop();
});

it('follows the camera and drone only while active and reuses each cue buffer', () => {
  const { station, frame } = fakeStation();
  const point = vi.fn((): [number, number, number] => [2, 1, -4]);
  station.soundPoint = point;
  const buffers = new Map();
  const audio = new OfflineAudioContext(2, rate, rate);
  const mix = playback(audio, station, 'writing', buffers, false);
  mix.play('inspect', { pick: 'book' });
  mix.play('inspect', { pick: 'catalogue' });
  expect(buffers.size).toBe(1);
  point.mockClear();
  frame();
  expect(point).toHaveBeenCalledWith('catalogue');
  expect(point).toHaveBeenCalledWith(null);
  mix.stop();
  point.mockClear();
  frame();
  expect(point).not.toHaveBeenCalled();
});
