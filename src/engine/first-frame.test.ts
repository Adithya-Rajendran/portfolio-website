// Tests of the nonblocking first frame brightness probe and its WebGL resources.
import { expect, test, vi } from 'vitest';
import { firstFrame } from './first-frame.ts';

function device() {
  const context = {
    PIXEL_PACK_BUFFER: 1, STREAM_READ: 2, RGBA: 3, UNSIGNED_BYTE: 4,
    SYNC_GPU_COMMANDS_COMPLETE: 5, TIMEOUT_EXPIRED: 6, WAIT_FAILED: 7, ALREADY_SIGNALED: 8,
    drawingBufferWidth: 400, drawingBufferHeight: 600,
    createBuffer: vi.fn((): object | null => ({})), bindBuffer: vi.fn(), bufferData: vi.fn(),
    readPixels: vi.fn(), deleteBuffer: vi.fn(), fenceSync: vi.fn((): object | null => ({})),
    clientWaitSync: vi.fn(() => 6), deleteSync: vi.fn(), isContextLost: vi.fn(() => false),
    getBufferSubData: vi.fn((_target: number, _offset: number, data: Uint8Array) => {
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
    }),
  };
  return { context, begin: () => firstFrame(context as unknown as WebGL2RenderingContext) };
}

test('gathers nine spaced samples and never waits on a pending frame', () => {
  const { context: g, begin } = device();
  const sample = begin()!;
  expect(g.bufferData).toHaveBeenCalledWith(g.PIXEL_PACK_BUFFER, 36, g.STREAM_READ);
  expect(g.readPixels).toHaveBeenCalledTimes(9);
  expect(g.readPixels).toHaveBeenNthCalledWith(1, 100, 150, 1, 1, g.RGBA, g.UNSIGNED_BYTE, 0);
  expect(g.readPixels).toHaveBeenLastCalledWith(300, 450, 1, 1, g.RGBA, g.UNSIGNED_BYTE, 32);
  expect(sample.black()).toBeUndefined();
  expect(g.clientWaitSync).toHaveBeenCalledWith(expect.anything(), 0, 0);
  expect(g.getBufferSubData).not.toHaveBeenCalled();
  g.clientWaitSync.mockReturnValue(g.ALREADY_SIGNALED);
  expect(sample.black()).toBe(true);
  expect(g.bindBuffer).toHaveBeenLastCalledWith(g.PIXEL_PACK_BUFFER, null);
  sample.dispose();
  sample.dispose();
  expect(g.deleteSync).toHaveBeenCalledTimes(1);
  expect(g.deleteBuffer).toHaveBeenCalledTimes(1);
});

test('a visible first frame and a lost context both keep the current settings', () => {
  const { context: g, begin } = device();
  g.clientWaitSync.mockReturnValue(g.ALREADY_SIGNALED);
  g.getBufferSubData.mockImplementation((_t, _o, data) => { data[0] = 80; });
  const sample = begin()!;
  expect(sample.black()).toBe(false);
  g.isContextLost.mockReturnValue(true);
  expect(sample.black()).toBe(false);
  sample.dispose();
});

test('failed allocations and failed waits never read uninitialized data', () => {
  const { context: g, begin } = device();
  g.createBuffer.mockReturnValueOnce(null);
  expect(begin()).toBeNull();
  g.fenceSync.mockReturnValueOnce(null);
  expect(begin()).toBeNull();
  expect(g.deleteBuffer).toHaveBeenCalledTimes(1);
  g.clientWaitSync.mockReturnValue(g.WAIT_FAILED);
  const sample = begin()!;
  expect(sample.black()).toBe(false);
  expect(g.getBufferSubData).not.toHaveBeenCalled();
  sample.dispose();
});
