// Tests of the software scene scale and nonblocking frame queue.
import { expect, it, vi } from 'vitest';
import { drained, frameQueue, holdStudy, sceneScale } from './frame-pacing.ts';

function testGL(present?: () => void, depth?: number) {
  const sync = {};
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3, WAIT_FAILED: 4,
    fenceSync: vi.fn((): object | null => sync), deleteSync: vi.fn(),
    clientWaitSync: vi.fn(() => 2), flush: vi.fn(), isContextLost: vi.fn(() => false),
  };
  const context = gl as unknown as WebGL2RenderingContext;
  return { sync, gl, queue: frameQueue(context, present, depth), wait: (limit: number) => drained(context, limit) };
}

it('reserves the full software canvas for a settled view, leaving hardware scales unchanged', () => {
  for (const scale of [.5, .65, 1]) {
    expect(sceneScale(scale, true, false)).toBe(1);
    expect(sceneScale(scale, true, true)).toBe(.75);
    expect(sceneScale(scale, true, true, true)).toBe(.6);
    expect(sceneScale(scale, false, true, true)).toBe(scale);
    expect(sceneScale(scale, false, true)).toBe(scale);
    expect(sceneScale(scale, false, false)).toBe(scale);
  }
});

it('keeps the last study visible while streaming and shows each new batch and the final texture', () => {
  const stream = { settled: vi.fn(() => true), uploads: () => 7, pump: vi.fn(() => true) };
  const same = { complete: true, uploads: 7 }, changed = { complete: true, uploads: 6 };
  expect(holdStudy(stream, same, 900)).toBe(true);
  expect(holdStudy(stream, { ...same, complete: false }, 200)).toBe(false);
  expect(holdStudy(stream, changed, 120)).toBe(false);
  expect(stream.pump).not.toHaveBeenCalled();
  stream.settled.mockReturnValue(false);
  expect(holdStudy(stream, same, 1500)).toBe(true);
  expect(holdStudy(stream, changed, 120)).toBe(true);
  expect(holdStudy(stream, changed, 750)).toBe(false);
  stream.pump.mockReturnValue(false);
  expect(holdStudy(stream, same, 120)).toBe(false);
  expect(stream.pump).toHaveBeenCalledTimes(4);
});

it('polls the last submitted frame with zero wait and releases its marker once', () => {
  const { queue, gl, sync } = testGL();
  expect(queue.ready()).toBe(true);
  queue.finish();
  expect(gl.flush).not.toHaveBeenCalled();
  expect(queue.ready()).toBe(false);
  expect(gl.clientWaitSync).toHaveBeenCalledWith(sync, 0, 0);
  expect(gl.deleteSync).not.toHaveBeenCalled();
  gl.clientWaitSync.mockReturnValue(gl.ALREADY_SIGNALED);
  expect(queue.ready()).toBe(true);
  expect(queue.ready()).toBe(true);
  expect(gl.deleteSync).toHaveBeenCalledTimes(1);
});

it('bounds hardware work with a nonblocking poll of the oldest frame and releases every marker on departure', () => {
  const { queue, gl } = testGL(undefined, 2);
  const first = { index: 1 }, second = { index: 2 }, third = { index: 3 };
  gl.fenceSync.mockReturnValueOnce(first).mockReturnValueOnce(second).mockReturnValueOnce(third);
  queue.finish();
  expect(queue.ready()).toBe(true);
  expect(gl.clientWaitSync).not.toHaveBeenCalled();
  queue.finish();
  expect(queue.ready()).toBe(false);
  expect(gl.clientWaitSync).toHaveBeenLastCalledWith(first, 0, 0);
  gl.clientWaitSync.mockReturnValueOnce(gl.ALREADY_SIGNALED);
  expect(queue.ready()).toBe(true);
  queue.finish();
  expect(queue.ready()).toBe(false);
  expect(gl.clientWaitSync).toHaveBeenLastCalledWith(second, 0, 0);
  queue.clear();
  expect(gl.deleteSync.mock.calls).toEqual([[first], [second], [third]]);
  expect(queue.ready()).toBe(true);
  expect(gl.flush).not.toHaveBeenCalled();
});

it('recovers from an unavailable fence, a failure or a lost context', () => {
  const { queue, gl } = testGL();
  gl.fenceSync.mockReturnValueOnce(null);
  queue.finish();
  expect(queue.ready()).toBe(true);
  queue.finish();
  gl.clientWaitSync.mockReturnValueOnce(gl.WAIT_FAILED);
  expect(queue.ready()).toBe(true);
  queue.finish();
  queue.lost();
  expect(queue.ready()).toBe(true);
  queue.finish();
  queue.clear();
  expect(gl.deleteSync).toHaveBeenCalledTimes(2);
});

it('recovers if a driver never signals completion', () => {
  const { queue, gl } = testGL();
  const time = vi.spyOn(performance, 'now').mockReturnValue(0);
  try {
    queue.finish();
    time.mockReturnValue(3000);
    expect(queue.ready()).toBe(true);
    expect(gl.deleteSync).toHaveBeenCalledTimes(1);
  } finally { time.mockRestore(); }
});

it('lets the page respond until the software frame is ready and presents it once', () => {
  const present = vi.fn();
  const { queue, gl } = testGL(present);
  const time = vi.spyOn(performance, 'now').mockReturnValue(0);
  try {
    queue.finish();
    expect(gl.flush).toHaveBeenCalledOnce();
    time.mockReturnValue(3000);
    expect(queue.ready()).toBe(false);
    expect(present).not.toHaveBeenCalled();
    gl.clientWaitSync.mockReturnValueOnce(gl.ALREADY_SIGNALED);
    expect(queue.ready()).toBe(false);
    expect(present).toHaveBeenCalledOnce();
    expect(gl.flush).toHaveBeenCalledTimes(2);
    expect(queue.ready()).toBe(false);
    time.mockReturnValue(13000);
    expect(queue.ready()).toBe(true);
    expect(present).toHaveBeenCalledOnce();
    expect(gl.deleteSync).toHaveBeenCalledTimes(2);
  } finally { time.mockRestore(); }
});

it.each(['discard', 'clear', 'lost'] as const)('does not present an obsolete frame after %s', (action) => {
  const present = vi.fn();
  const { queue, gl } = testGL(present);
  queue.finish();
  queue[action]();
  expect(queue.ready()).toBe(action !== 'discard');
  gl.clientWaitSync.mockReturnValue(gl.ALREADY_SIGNALED);
  expect(queue.ready()).toBe(true);
  expect(present).not.toHaveBeenCalled();
  expect(gl.deleteSync).toHaveBeenCalledTimes(action === 'lost' ? 0 : 1);
  queue.finish();
  expect(queue.ready()).toBe(false);
  expect(present).toHaveBeenCalledOnce();
});

it('presents software frames when the driver has no sync objects', () => {
  const present = vi.fn();
  const { queue, gl } = testGL(present);
  gl.fenceSync.mockReturnValue(null);
  queue.finish();
  expect(queue.ready()).toBe(false);
  expect(queue.ready()).toBe(true);
  expect(present).toHaveBeenCalledOnce();
  expect(gl.clientWaitSync).not.toHaveBeenCalled();
});

it('submits a stage once and yields to other tasks between nonblocking GPU polls', async () => {
  const { gl, sync, wait } = testGL();
  vi.useFakeTimers();
  try {
    const done = vi.fn();
    const task = wait(100).then(done);
    expect(gl.fenceSync).toHaveBeenCalledWith(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    expect(gl.flush).toHaveBeenCalledOnce();
    expect(gl.clientWaitSync).toHaveBeenCalledWith(sync, 0, 0);
    await vi.advanceTimersByTimeAsync(4);
    expect(done).not.toHaveBeenCalled();
    gl.clientWaitSync.mockReturnValue(gl.ALREADY_SIGNALED);
    await vi.advanceTimersByTimeAsync(4);
    await task;
    expect(done).toHaveBeenCalledOnce();
    expect(gl.clientWaitSync).toHaveBeenCalledTimes(3);
    expect(gl.deleteSync).toHaveBeenCalledExactlyOnceWith(sync);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

it('skips a stage wait without a budget, a context or an available fence', async () => {
  const { gl, wait } = testGL();
  await wait(0);
  await wait(-1);
  gl.isContextLost.mockReturnValueOnce(true);
  await wait(100);
  expect(gl.fenceSync).not.toHaveBeenCalled();
  gl.fenceSync.mockReturnValueOnce(null);
  await wait(100);
  expect(gl.flush).not.toHaveBeenCalled();
  expect(gl.clientWaitSync).not.toHaveBeenCalled();
  expect(gl.deleteSync).not.toHaveBeenCalled();
});

it.each(['timeout', 'context loss', 'driver failure'])('releases the stage fence once on %s', async (event) => {
  const { gl, wait, sync } = testGL();
  vi.useFakeTimers();
  try {
    const task = wait(12);
    if (event === 'driver failure') gl.clientWaitSync.mockReturnValue(gl.WAIT_FAILED);
    if (event === 'context loss') gl.isContextLost.mockReturnValue(true);
    await vi.advanceTimersByTimeAsync(12);
    await task;
    expect(gl.deleteSync).toHaveBeenCalledExactlyOnceWith(sync);
    expect(gl.clientWaitSync).toHaveBeenCalledTimes(event === 'timeout' ? 3 : event === 'driver failure' ? 2 : 1);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
