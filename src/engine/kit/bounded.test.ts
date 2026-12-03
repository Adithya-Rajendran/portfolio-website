// Unit tests of bounded(): a promise that resolves, one that rejects and one that never settles all end the wait.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bounded } from './bounded.ts';

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

test('a promise that resolves ends the wait with true', async () => {
  await expect(bounded(Promise.resolve(1), 1000)).resolves.toBe(true);
});

test('no promise ends the wait at once', async () => {
  await expect(bounded(null, 1000)).resolves.toBe(true);
});

test('a promise that rejects ends the wait with false and does not throw', async () => {
  await expect(bounded(Promise.reject(new Error('context lost')), 1000)).resolves.toBe(false);
});

test('a promise that never settles ends the wait with false when the time is up', async () => {
  let ended: boolean | null = null;
  void bounded(new Promise(() => {}), 1000).then((v) => { ended = v; });
  await vi.advanceTimersByTimeAsync(999);
  expect(ended).toBeNull();
  await vi.advanceTimersByTimeAsync(1);
  expect(ended).toBe(false);
});
