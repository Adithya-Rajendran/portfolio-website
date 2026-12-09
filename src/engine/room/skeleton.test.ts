// Unit tests of the room.glb head: the read of the JSON chunk from room.head.json, with and without a range, and the copy with no vertex data.
import { afterEach, expect, test, vi } from 'vitest';
import { jsonLength, readHead, skeleton, type Gltf } from './skeleton.ts';

const source: Gltf = {
  asset: { version: '2.0' },
  extensionsUsed: ['KHR_mesh_quantization', 'EXT_meshopt_compression'], extensionsRequired: ['EXT_meshopt_compression'],
  accessors: [
    { count: 900, componentType: 5123, type: 'VEC3', bufferView: 4, byteOffset: 16, min: [0, 0, 0], max: [1, 2, 3] },
    { count: 900, componentType: 5121, type: 'VEC4', bufferView: 5, normalized: true },
    { count: 2, componentType: 5125, type: 'SCALAR', sparse: { count: 1 } },
  ],
  bufferViews: [{ buffer: 0, byteLength: 99, extensions: { EXT_meshopt_compression: {} } }], buffers: [{ byteLength: 99 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2 }] }], nodes: [{ mesh: 0, extras: { grp: 'wall' } }], images: [{ uri: 'a.png' }],
};

function glb(json: Gltf, tail: number) {
  const text = new TextEncoder().encode(JSON.stringify(json)), pad = Math.ceil(text.length / 4) * 4, out = new Uint8Array(20 + pad + tail), view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, out.length, true); view.setUint32(12, pad, true); view.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20); out.fill(0x20, 20 + text.length, 20 + pad);
  return out;
}

function parse(buffer: ArrayBuffer) {
  const view = new DataView(buffer), length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length))) as Gltf;
  return { json, total: view.getUint32(8, true), bin: view.getUint32(20 + length, true), kind: view.getUint32(24 + length, true) };
}

function serve(file: Uint8Array, ranges: boolean, sent: number[], shift = 0) {
  return vi.fn((_url: string, init?: RequestInit) => {
    const asked = new Headers(init?.headers).get('Range')?.match(/bytes=(\d+)-(\d+)/);
    if (ranges && asked && +asked[1] >= file.length) return Promise.resolve(new Response(null, { status: 416, headers: { 'content-range': `bytes */${file.length}` } }));
    const from = ranges && asked ? +asked[1] : 0, to = ranges && asked ? Math.min(+asked[2] + 1, file.length) : file.length;
    let at = from;
    const body = new ReadableStream<Uint8Array>({ pull(c) { if (at >= to) { c.close(); return; } const end = Math.min(at + 1000, to); c.enqueue(file.slice(at, end)); sent.push(end - at); at = end; } });
    const headers = ranges && asked ? { 'content-range': `bytes ${from + shift}-${to - 1 + shift}/${file.length}` } : undefined;
    return Promise.resolve(new Response(body, { status: ranges && asked ? 206 : 200, headers }));
  });
}

function withHead(file: Uint8Array, head: () => Response, sent: number[]) {
  const glb = serve(file, true, sent);
  return vi.fn((url: string, init?: RequestInit) => (url.startsWith('room.head.json') ? Promise.resolve(head()) : glb(url, init)));
}

const chunk = (file: Uint8Array) => file.slice(20, 20 + (jsonLength(file) ?? 0));

afterEach(() => { vi.unstubAllGlobals(); });

test('the copy keeps the nodes, the meshes and the bounds, and has at most three zero items for each accessor in one plain buffer', () => {
  const { json, total, bin, kind } = parse(skeleton(source));
  expect(json.extensionsUsed).toEqual(['KHR_mesh_quantization']);
  expect(json.extensionsRequired).toEqual([]);
  expect(json.images).toBeUndefined();
  expect(json.nodes).toEqual(source.nodes);
  expect(json.meshes).toEqual(source.meshes);
  expect(json.accessors?.map((a) => [a.count, a.bufferView, a.byteOffset, 'sparse' in a])).toEqual([[3, 0, 0, false], [3, 1, 0, false], [2, 2, 0, false]]);
  expect(json.accessors?.[0].max).toEqual([1, 2, 3]);
  expect(json.bufferViews).toEqual([{ buffer: 0, byteOffset: 0, byteLength: 20 }, { buffer: 0, byteOffset: 20, byteLength: 12 }, { buffer: 0, byteOffset: 32, byteLength: 8 }]);
  expect(json.buffers).toEqual([{ byteLength: 40 }]);
  expect([bin, kind]).toEqual([40, 0x004e4942]);
  expect(total % 4).toBe(0);
});

test('the head is read with one range when the JSON chunk fits in it', async () => {
  const file = glb(source, 50000), sent: number[] = [], fetch = serve(file, true, sent);
  vi.stubGlobal('fetch', fetch);
  const { json, bytes } = await readHead('room.glb');
  expect(json.nodes).toEqual(source.nodes);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(bytes).toBe(32768);
  expect(bytes).toBeGreaterThan(20 + (jsonLength(file) ?? 0));
});

test('a server that sends the whole file gives the same head from the whole file, and the read is not cut', async () => {
  const file = glb(source, 50000), sent: number[] = [];
  vi.stubGlobal('fetch', serve(file, false, sent));
  const { json, bytes } = await readHead('room.glb');
  expect(json.meshes).toEqual(source.meshes);
  expect(bytes).toBe(file.length);
});

test('a file shorter than the first range is read in one request', async () => {
  const file = glb(source, 0), sent: number[] = [], fetch = serve(file, true, sent);
  vi.stubGlobal('fetch', fetch);
  const { json, bytes } = await readHead('room.glb');
  expect(json.nodes).toEqual(source.nodes);
  expect([bytes, fetch.mock.calls.length]).toEqual([file.length, 1]);
});

test('a JSON chunk longer than the first range is read with a second range', async () => {
  const big: Gltf = { ...source, extras: { pad: 'x'.repeat(70000) } }, file = glb(big, 100), sent: number[] = [], fetch = serve(file, true, sent);
  vi.stubGlobal('fetch', fetch);
  const { json, bytes } = await readHead('room.glb');
  expect(json.extras).toEqual(big.extras);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(bytes).toBe(20 + (jsonLength(file) ?? 0));
});

test('the head file is read with one request with no range, and gives the same head as the glb', async () => {
  const big: Gltf = { ...source, extras: { pad: 'x'.repeat(70000) } }, file = glb(big, 50000), head = chunk(file), sent: number[] = [];
  const fetch = withHead(file, () => new Response(head, { headers: { 'content-type': 'application/json' } }), sent);
  vi.stubGlobal('fetch', fetch);
  const between = vi.fn(() => Promise.resolve());
  const { json, bytes } = await readHead('room.glb', { head: 'room.head.json?v=3', between });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]?.[0]).toBe('room.head.json?v=3');
  expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('Range')).toBeNull();
  expect([bytes, between.mock.calls.length]).toEqual([head.length, 0]);
  vi.stubGlobal('fetch', serve(file, true, []));
  expect(json).toEqual((await readHead('room.glb')).json);
});

test('a missing head file falls back to ranges of the glb', async () => {
  const file = glb(source, 50000), sent: number[] = [], fetch = withHead(file, () => new Response('Not found', { status: 404 }), sent);
  vi.stubGlobal('fetch', fetch);
  const { json, bytes } = await readHead('room.glb', { head: 'room.head.json' });
  expect(json.nodes).toEqual(source.nodes);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(new Headers(fetch.mock.calls[1]?.[1]?.headers).get('Range')).toBe('bytes=0-32767');
  expect(bytes).toBe(32768);
});

test('a page sent in place of the head file falls back to ranges of the glb', async () => {
  const file = glb(source, 50000), fetch = withHead(file, () => new Response('<!doctype html><p>app</p>', { headers: { 'content-type': 'text/html; charset=utf-8' } }), []);
  vi.stubGlobal('fetch', fetch);
  const { json } = await readHead('room.glb', { head: 'room.head.json' });
  expect(json.meshes).toEqual(source.meshes);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('a head file that is not a JSON object is refused', async () => {
  const file = glb(source, 100);
  vi.stubGlobal('fetch', withHead(file, () => new Response('[1, 2]', { headers: { 'content-type': 'application/json' } }), []));
  await expect(readHead('room.glb', { head: 'room.head.json' })).rejects.toThrow('room.head.json: the JSON chunk is not an object');
});

test('the read of the head file stops when it is aborted', async () => {
  const stop = new AbortController(), fetch = vi.fn((_url: string, init?: RequestInit) => Promise.reject(init?.signal?.reason as Error));
  stop.abort(new Error('stopped'));
  vi.stubGlobal('fetch', fetch);
  await expect(readHead('room.glb', { head: 'room.head.json', signal: stop.signal })).rejects.toThrow('stopped');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a file that is not binary glTF is refused', async () => {
  vi.stubGlobal('fetch', serve(new TextEncoder().encode('not a model at all, just text'), true, []));
  await expect(readHead('room.glb')).rejects.toThrow('not a binary glTF file');
});

test('a range that does not start where the read stopped is refused', async () => {
  const file = glb({ ...source, extras: { pad: 'x'.repeat(70000) } }, 100), fetch = vi.fn(serve(file, true, []));
  fetch.mockImplementationOnce(serve(file, true, [])).mockImplementationOnce(serve(file, true, [], 7));
  vi.stubGlobal('fetch', fetch);
  await expect(readHead('room.glb')).rejects.toThrow('the range starts at 32775, not at 32768');
});

test('a JSON chunk longer than 4 MB is refused before it is read', async () => {
  const file = glb(source, 50000);
  new DataView(file.buffer).setUint32(12, 5 << 20, true);
  const fetch = serve(file, true, []);
  vi.stubGlobal('fetch', fetch);
  await expect(readHead('room.glb')).rejects.toThrow('more than 4194304');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a file that ends inside its JSON chunk is refused', async () => {
  const file = glb({ ...source, extras: { pad: 'x'.repeat(70000) } }, 0).slice(0, 40000);
  vi.stubGlobal('fetch', serve(file, true, []));
  await expect(readHead('room.glb')).rejects.toThrow('the file ends before its JSON chunk');
});

test('the read waits between ranges and stops when it is aborted', async () => {
  const file = glb({ ...source, extras: { pad: 'x'.repeat(70000) } }, 100), stop = new AbortController();
  vi.stubGlobal('fetch', serve(file, true, []));
  const between = vi.fn(() => { stop.abort(new Error('stopped')); return Promise.resolve(); });
  await expect(readHead('room.glb', { signal: stop.signal, between })).rejects.toThrow('stopped');
  expect(between).toHaveBeenCalledTimes(1);
});
