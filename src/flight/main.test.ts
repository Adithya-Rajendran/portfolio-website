// Tests for orbital frame pacing, resolution, gestures and entry to a room.
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('./assembly.ts', () => ({ mesh: async (key: string) => () => ({ key, dispose() {} }) }));
vi.mock('./renderer.ts', () => ({ renderer: (canvas: unknown) => canvas }));

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  vi.unstubAllGlobals();
});

async function orbit() {
  let t = 1000, raf: FrameRequestCallback | undefined, paused = false, resize!: () => void;
  const target = <T extends object>(data: T) => Object.assign(new EventTarget(), data);
  const observe = class { observe() {} disconnect() {} };
  vi.stubGlobal('ResizeObserver', class extends observe {
    constructor(callback: () => void) { super(); resize = callback; }
  });
  vi.stubGlobal('IntersectionObserver', observe);
  vi.stubGlobal('window', target({ localStorage: { getItem: () => null } }));
  vi.stubGlobal('document', target({ hidden: false }));
  vi.stubGlobal('navigator', { connection: { downlink: 8 } });
  vi.stubGlobal('matchMedia', (q: string) => target({ matches: q.includes('max-width') }));
  vi.stubGlobal('Image', class { async decode() {} });
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  vi.stubGlobal('getComputedStyle', () => ({ transform: 'none' }));
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => { raf = next; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { raf = undefined; });
  const gl = {
    TIMEOUT_EXPIRED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3,
    fenceSync: vi.fn(() => ({})), deleteSync: vi.fn(), clientWaitSync: vi.fn(() => 1),
  };
  const canvas = target({
    width: 0, height: 0, gl, render: vi.fn(), setPointerCapture() {}, dispose() {},
    parentElement: { querySelector: () => null, prepend() {} },
  });
  const button = target({
    getAttribute: () => '', setAttribute() {},
    toggleAttribute: (_name: string, value: boolean) => { paused = value; },
  });
  const pin = target({ dataset: { dock: 'projects' }, style: { left: '', removeProperty() {} } });
  const root = {
    clientWidth: 390, dataset: {} as { model?: string }, style: {}, toggleAttribute() {}, removeAttribute() {},
    hasAttribute: () => false, setAttribute() {}, closest: () => root,
    getBoundingClientRect: () => ({ width: 390, height: 292 }),
    querySelectorAll: () => [pin],
    querySelector: (q: string) => q === 'canvas' ? canvas : q === '.orbit-controls' ? { querySelector: () => button } : { src: 'data:image/avif,' },
  };
  const { fly } = await import('./main.ts');
  const depart = await fly(root as unknown as HTMLElement);
  function step(dt = 33) {
    const frame = raf;
    raf = undefined;
    if (!frame) throw new Error('No orbital frame requested');
    frame(t += dt);
  }
  step();
  return { gl, canvas, root, step, pin, button, resize, depart: depart!, paused: () => paused, scheduled: () => !!raf };
}

it('keeps a fast camera moving, upgrades the mesh and stops fencing steady frames', async () => {
  const { gl, step, canvas, root } = await orbit();
  expect(root.dataset.model).toBe('light');
  for (let i = 0; i < 32; i++) step();
  expect(gl.fenceSync).toHaveBeenCalledTimes(4);
  await Promise.resolve();
  for (let i = 0; i < 12; i++) step();
  expect(root.dataset.model).toBe('full');
  expect(canvas.render).toHaveBeenCalledTimes(45);
  expect(canvas.render.mock.lastCall?.[4]).toBe(1024);
  expect(gl.fenceSync).toHaveBeenCalledTimes(8);
  expect(gl.deleteSync).toHaveBeenCalledTimes(8);
});

it('waits without drawing over a pending frame and keeps moving after an isolated stall', async () => {
  const { gl, step, canvas, paused } = await orbit();
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED);
  step();
  expect(gl.clientWaitSync).toHaveBeenCalledWith(expect.anything(), 0, 0);
  expect(canvas.render).toHaveBeenCalledOnce();
  step(980);
  for (let i = 0; i < 8; i++) step();
  expect(paused()).toBe(false);
  expect(canvas.width).toBe(780);
  expect(canvas.render).toHaveBeenCalledTimes(10);
});

it('paints the new backing store after a resize between two delayed frames', async () => {
  const { canvas, root, step, resize, paused } = await orbit();
  step(200);
  root.clientWidth = 430;
  resize();
  step(200);
  expect(canvas.width).toBe(860);
  expect(canvas.render).toHaveBeenCalledTimes(3);
  expect(paused()).toBe(false);
});

it('keeps the last frame through consecutive resizes until the GPU accepts a new frame', async () => {
  const { gl, canvas, root, step, resize } = await orbit();
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED);
  root.clientWidth = 360;
  resize();
  step();
  expect([canvas.width, canvas.height]).toEqual([780, 585]);
  expect(canvas.render).toHaveBeenCalledOnce();
  root.clientWidth = 420;
  resize();
  expect([canvas.width, canvas.height]).toEqual([780, 585]);
  step();
  expect([canvas.width, canvas.height]).toEqual([840, 630]);
  expect(canvas.render).toHaveBeenCalledTimes(2);
});

it('reserves horizontal swipes for the orbit and leaves vertical scroll and pinch zoom to the browser', async () => {
  const { canvas } = await orbit();
  const point = (clientX: number, clientY: number) => ({ clientX, clientY });
  const move = (...touches: ReturnType<typeof point>[]) =>
    canvas.dispatchEvent(Object.assign(new Event('touchmove', { cancelable: true }), { touches }));
  expect(move(point(100, 150))).toBe(true);
  canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 1, button: 0, ...point(200, 150) }));
  expect(move(point(204, 149))).toBe(true);
  expect(move(point(206, 208))).toBe(true);
  expect(move(point(100, 150), point(300, 150))).toBe(true);
  expect(move(point(230, 160))).toBe(false);
  expect(move(point(121, 156))).toBe(false);
  canvas.dispatchEvent(Object.assign(new Event('lostpointercapture'), { pointerId: 1 }));
  expect(move(point(120, 150))).toBe(true);
});

it('pauses a stalled orbit at native resolution and applies a drag on the next frame', async () => {
  const { gl, step, canvas, paused, scheduled, pin, button, depart } = await orbit();
  step(200);
  step(200);
  expect(paused()).toBe(true);
  expect(scheduled()).toBe(false);
  expect(canvas.render).toHaveBeenCalledTimes(2);
  expect(gl.deleteSync).toHaveBeenCalledTimes(2);
  expect(depart('projects')).toBe(false);
  const start = pin.style.left;
  const send = (type: string, clientX: number) => canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, button: 0, clientX, clientY: 150 }));
  send('pointerdown', 200);
  expect(scheduled()).toBe(false);
  send('pointermove', 160);
  send('pointermove', 130);
  send('lostpointercapture', 130);
  step();
  expect(pin.style.left).not.toBe(start);
  expect(scheduled()).toBe(false);
  button.dispatchEvent(new Event('click'));
  expect(canvas.width).toBe(780);
  step();
  step(200);
  step(200);
  expect(paused()).toBe(false);
  expect(scheduled()).toBe(true);
});

it.each([true, false])('keeps room entry available when the last frame is pending: %s', async (pending) => {
  const { canvas, gl, depart, step } = await orbit();
  if (pending) gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED);
  expect(depart('projects')).toBe(true);
  expect(canvas.width).toBe(780);
  step();
  expect(canvas.width).toBe(pending ? 780 : 1264);
});
