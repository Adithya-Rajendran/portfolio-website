// Tests of the exterior GLB copy, the legacy download and cancellation of viewer requests.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { afterEach, expect, test, vi } from 'vitest';
import { readGLB } from './glb.ts';

const url = '/station/arcadia.glb';
const original = readFileSync(new URL('../public/station/arcadia.glb', import.meta.url));
const packed = readFileSync(new URL('../public/station/arcadia.glb.gz', import.meta.url));

afterEach(() => { vi.unstubAllGlobals(); });

test('the exterior viewer can decode the published gzip copy into the original download', async () => {
  const { signal } = new AbortController();
  const request = vi.fn(async () => new Response(new Uint8Array(packed), { headers: { 'Content-Type': 'application/gzip' } }));
  vi.stubGlobal('fetch', request);
  const bytes = await readGLB(url, signal);
  expect(Buffer.from(bytes).equals(original)).toBe(true);
  expect(packed.length).toBeLessThan(original.length);
  expect(request).toHaveBeenCalledExactlyOnceWith(url + '.gz', { signal });
});

test('a browser without gzip support starts with the regular model', async () => {
  const { signal } = new AbortController();
  vi.stubGlobal('DecompressionStream', undefined);
  const request = vi.fn(async () => new Response(new Uint8Array(original)));
  vi.stubGlobal('fetch', request);
  expect(Buffer.from(await readGLB(url, signal)).equals(original)).toBe(true);
  expect(request).toHaveBeenCalledExactlyOnceWith(url, { signal });
});

test.each(['missing', 'truncated', 'empty chunk', 'offline'])('the viewer reads the original after a %s gzip copy', async (failure) => {
  const { signal } = new AbortController();
  const request = vi.fn(async (path: string, _options: RequestInit) => {
    if (path === url) return new Response(new Uint8Array(original));
    if (failure === 'empty chunk') {
      const header = Buffer.alloc(20);
      original.copy(header, 0, 0, 8);
      header.writeUInt32LE(20, 8);
      return new Response(new Uint8Array(gzipSync(header)));
    }
    if (failure === 'offline') throw new Error('offline');
    if (failure === 'missing') return new Response(null, { status: 404 });
    return new Response(new Uint8Array(packed.subarray(0, 500)));
  });
  vi.stubGlobal('fetch', request);
  expect(Buffer.from(await readGLB(url, signal)).equals(original)).toBe(true);
  expect(request.mock.calls).toEqual([[url + '.gz', { signal }], [url, { signal }]]);
});

test('closing before the viewer starts prevents any model request', async () => {
  const controller = new AbortController(), request = vi.fn();
  vi.stubGlobal('fetch', request);
  controller.abort();
  await expect(readGLB(url, controller.signal)).rejects.toBe(controller.signal.reason);
  expect(request).not.toHaveBeenCalled();
});

test('closing during the gzip request prevents a fallback request', async () => {
  const controller = new AbortController(), { signal } = controller;
  const request = vi.fn(() => new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })));
  vi.stubGlobal('fetch', request);
  const model = readGLB(url, signal);
  controller.abort();
  await expect(model).rejects.toBe(signal.reason);
  expect(request).toHaveBeenCalledExactlyOnceWith(url + '.gz', { signal });
});

test('a failure of both models reaches the inspector', async () => {
  const request = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', request);
  await expect(readGLB(url, new AbortController().signal)).rejects.toThrow('HTTP 503');
  expect(request).toHaveBeenCalledTimes(2);
});
