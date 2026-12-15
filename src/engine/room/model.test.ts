// Tests of room manifest requests, shared model transfers, version selection and GLB fallbacks.
import { gzipSync } from 'node:zlib';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, expect, test, vi } from 'vitest';

const base = 'assets/writing', manifest = base + '/scene.json';
const info = { mobile_model: true, model_gzip: true, model_v: 'revision', v: 13 };
const gl = { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => 'llvmpipe' } as unknown as WebGL2RenderingContext;
const bytes = new Uint8Array(24);
bytes.set(new Uint8Array(new Uint32Array([0x46546c67, 2, bytes.length, 4, 0x4e4f534a]).buffer));
bytes.set(new TextEncoder().encode('{}  '), 20);
const compressed = new Uint8Array(gzipSync(bytes));

async function fixture(search = '') {
  vi.resetModules();
  vi.stubGlobal('location', { hostname: '', search });
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => false } });
  vi.stubGlobal('navigator', { deviceMemory: 8 });
  vi.stubGlobal('window', new EventTarget());
  const request = vi.fn(async (url: string, _options: RequestInit) => url.endsWith('scene.json') ? Response.json(info) : new Response(compressed));
  vi.stubGlobal('fetch', request);
  const loader = { loadAsync: vi.fn<GLTFLoader['loadAsync']>(), parseAsync: vi.fn<GLTFLoader['parseAsync']>() };
  const { setTextureQuality: choose } = await import('./streaming.ts');
  const source = await import('./model.ts');
  const open = async (folder = base, software = true) => {
    const files = await source.roomFiles(folder, software);
    await source.loadModel(loader, files.model);
    return files;
  };
  return { request, loader, choose, open, ...source };
}

afterEach(() => { vi.unstubAllGlobals(); });

test('the first room uses exactly one manifest and one early compressed transfer', async () => {
  const { primeRoom, request, open, loader } = await fixture();
  primeRoom('writing', gl);
  primeRoom('writing', gl);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const { model } = await open();
  expect(model.url).toBe(base + '/mobile.glb?v=revision');
  const signal = request.mock.calls[0][1].signal;
  expect(signal).toBeInstanceOf(AbortSignal);
  expect(request.mock.calls).toEqual([[manifest, { cache: 'no-cache', signal }], [base + '/mobile.glb.gz?v=revision', { priority: 'low', signal }]]);
  expect(loader.parseAsync).toHaveBeenCalledWith(bytes.buffer, base + '/');
  expect(loader.loadAsync).not.toHaveBeenCalled();
  primeRoom('writing', gl);
  expect(request).toHaveBeenCalledTimes(2);
  await open();
  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[2]).toEqual([manifest, { cache: 'no-cache' }]);
});

test('a pending manifest belongs to the loader when the room opens immediately', async () => {
  const { request, primeRoom, open } = await fixture();
  const gate = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(gate.promise);
  primeRoom('writing', gl);
  const entry = open();
  expect(request).toHaveBeenCalledTimes(1);
  gate.resolve(Response.json({ ...info, model_v: undefined }));
  const { model } = await entry;
  expect(request.mock.calls[1]).toEqual([base + '/mobile.glb.gz?v=13', { priority: 'auto' }]);
  expect(model.url).toBe(base + '/mobile.glb?v=13');
  expect(request).toHaveBeenCalledTimes(2);
});

test('an abandoned room cancels the primed download without starting the uncompressed fallback', async () => {
  const { request, primeRoom, roomFiles, loadModel, loader } = await fixture();
  primeRoom('writing', gl);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const trip = new AbortController();
  const { model } = await roomFiles(base, true, trip.signal);
  trip.abort();
  await expect(loadModel(loader, model)).rejects.toMatchObject({ name: 'AbortError' });
  expect(request.mock.calls[1][1].signal?.aborted).toBe(true);
  expect(loader.loadAsync).not.toHaveBeenCalled();
  expect(loader.parseAsync).not.toHaveBeenCalled();
});

test('a different destination never consumes the first room manifest', async () => {
  const { request, primeRoom, open } = await fixture();
  const gate = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(gate.promise);
  primeRoom('writing', gl);
  const { model } = await open('assets/projects');
  gate.resolve(Response.json(info));
  await new Promise((resolve) => setImmediate(resolve));
  expect(model.url).toBe('assets/projects/mobile.glb?v=revision');
  expect(request.mock.calls.map(([url]) => url)).toEqual([manifest, 'assets/projects/scene.json', 'assets/projects/mobile.glb.gz?v=revision']);
});

test('a failed early manifest gets a fresh request at room entry', async () => {
  const { request, primeRoom, open } = await fixture();
  request.mockResolvedValueOnce(new Response(null, { status: 503 }));
  primeRoom('writing', gl);
  await open();
  expect(request.mock.calls.map(([url]) => url)).toEqual([manifest, manifest, base + '/mobile.glb.gz?v=revision']);
});

test.each(['tier', 'msaa', 'scale', 'fx', 'dpr'])('a pinned %s avoids automatic software geometry on both paths', async (key) => {
  const { request, primeRoom, open } = await fixture('?' + key + '=1');
  primeRoom('writing', gl);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const { model } = await open(base, false);
  expect(model.url).toBe(base + '/room.glb?v=revision');
  expect(request.mock.calls[1][0]).toBe(base + '/room.glb.gz?v=revision');
  expect(request).toHaveBeenCalledTimes(2);
});

test('a preference change before entry never reuses geometry from the wrong quality', async () => {
  const { request, primeRoom, open, choose } = await fixture();
  primeRoom('writing', gl);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  choose('ultra');
  const { model } = await open();
  expect(model.url).toBe(base + '/room.glb?v=revision');
  expect(request.mock.calls.map(([url]) => url)).toEqual([manifest, base + '/mobile.glb.gz?v=revision', base + '/room.glb.gz?v=revision']);
});

test.each(['legacy room', 'legacy browser'])('%s loads only the original GLB', async (mode) => {
  const { request, open, loader } = await fixture();
  if (mode === 'legacy browser') vi.stubGlobal('DecompressionStream', undefined);
  else request.mockResolvedValueOnce(Response.json({ ...info, model_gzip: undefined }));
  await open();
  expect(request).toHaveBeenCalledTimes(1);
  expect(loader.loadAsync).toHaveBeenCalledWith(base + '/mobile.glb?v=revision');
  expect(loader.parseAsync).not.toHaveBeenCalled();
});

test.each(['unavailable', 'offline', 'truncated', 'invalid', 'wrong size'])('an %s transfer falls back once to the same version of the original model', async (failure) => {
  const { request, loader, open, primeRoom } = await fixture();
  request.mockResolvedValueOnce(Response.json(info));
  if (failure === 'offline') request.mockRejectedValueOnce(new Error('offline'));
  if (failure === 'unavailable') request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  if (failure === 'truncated') request.mockResolvedValueOnce(new Response(compressed.slice(0, -2)));
  if (failure === 'invalid') request.mockResolvedValueOnce(new Response(new Uint8Array(gzipSync(new Uint8Array(24)))));
  if (failure === 'wrong size') request.mockResolvedValueOnce(new Response(new Uint8Array(gzipSync(bytes.slice(0, -1)))));
  primeRoom('writing', gl);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await open();
  expect(request).toHaveBeenCalledTimes(2);
  expect(loader.loadAsync).toHaveBeenCalledExactlyOnceWith(base + '/mobile.glb?v=revision');
  expect(loader.parseAsync).not.toHaveBeenCalled();
});
