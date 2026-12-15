// Tests of the first frame, a paused scene and the idle work after the cover lifts.
import { afterEach, expect, test, vi } from 'vitest';
import { store } from '../../engine/readable.ts';
import { startRoom } from './opening.ts';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function scene(initial: 'wide' | 'close', draw = true) {
  vi.useFakeTimers();
  vi.stubGlobal('requestIdleCallback', undefined);
  const frames = store(0), view = store(initial), later = vi.fn();
  const start = () => { if (draw) frames.set(1); };
  startRoom({ onFrame: frames.subscribe, view, start }, later);
  return { frames, view, later };
}

test('an immediate first frame schedules the agent even if drawing pauses for reading', () => {
  const { frames, later } = scene('wide');
  expect(later).not.toHaveBeenCalled();
  vi.advanceTimersByTime(200);
  expect(later).toHaveBeenCalledOnce();
  frames.set(2);
  vi.runAllTimers();
  expect(later).toHaveBeenCalledOnce();
});

test('a delayed start cannot start the router before the first frame', () => {
  const { frames, later } = scene('wide', false);
  vi.advanceTimersByTime(15_000);
  expect(later).not.toHaveBeenCalled();
  const idle = vi.fn();
  vi.stubGlobal('requestIdleCallback', idle);
  frames.set(1);
  expect(idle).toHaveBeenCalledWith(later, { timeout: 1500 });
  expect(later).not.toHaveBeenCalled();
});

test('the opening view yields to the wide view once or times out on a frozen scene', () => {
  for (const move of [true, false]) {
    const { view, later } = scene('close');
    vi.advanceTimersByTime(700);
    if (move) view.set('wide');
    vi.advanceTimersByTime(200);
    expect(later).toHaveBeenCalledTimes(move ? 1 : 0);
    vi.advanceTimersByTime(3300);
    expect(later).toHaveBeenCalledOnce();
    view.set('close');
    view.set('wide');
    vi.runAllTimers();
    expect(later).toHaveBeenCalledOnce();
  }
});
