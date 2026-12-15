// Tests of shared texture downloads and progressive KTX2 bytes.
import { expect, test, vi } from 'vitest';
import { TextureBundles, TextureSource, type TextureIndex } from './bundles.ts';

const index: TextureIndex = {
  'arch.head': [0, 0, 4, 3],
  'arch.tail': [1, 0, 2, 2],
  'wall.head': [0, 4, 2, 2],
};

const read = (id: number) => Promise.resolve(new Uint8Array(id ? [11, 12] : [1, 2, 3, 4, 8, 9]).buffer);

test('coarse maps share one download and the detail file waits for a request', async () => {
  const fetch = vi.fn(read);
  const bundles = new TextureBundles(index, fetch);
  expect([bundles.fileSize(0), bundles.fileSize(1)]).toEqual([6, 2]);
  const [arch, wall] = await Promise.all([bundles.bytes('arch.head'), bundles.bytes('wall.head')]);
  expect(fetch.mock.calls).toEqual([[0]]);
  expect([...new Uint8Array(arch)]).toEqual([1, 2, 3, 4]);
  expect([...new Uint8Array(wall)]).toEqual([8, 9]);
  const detail = await bundles.bytes('arch.tail');
  expect([...new Uint8Array(detail)]).toEqual([11, 12]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
});

test('a worker can take a map before the next map in the same file is read', async () => {
  const fetch = vi.fn(read);
  const bundles = new TextureBundles(index, fetch);
  const bytes = await bundles.bytes('wall.head');
  structuredClone(bytes, { transfer: [bytes] });
  expect(bytes.byteLength).toBe(0);
  expect(new Uint8Array(await bundles.bytes('arch.head'))).toEqual(new Uint8Array([1, 2, 3, 4]));
  expect(fetch).toHaveBeenCalledOnce();
});

test('reading a span twice does not evict a sibling waiting in the same file', async () => {
  const fetch = vi.fn(read);
  const bundles = new TextureBundles(index, fetch);
  for (const name of ['arch.head', 'arch.head', 'wall.head']) await bundles.bytes(name);
  expect(fetch).toHaveBeenCalledOnce();
  for (const name of ['wall.head', 'arch.head']) await bundles.bytes(name);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('two workers receive independent merged textures from neighboring spans', async () => {
  const fetch = vi.fn(read), bundles = new TextureBundles(index, fetch);
  const first = new Uint8Array([25, 26]).buffer, second = new Uint8Array([31]).buffer;
  const [a, b] = await Promise.all([bundles.bytes('arch.head', first), bundles.bytes('wall.head', second)]);
  expect([...new Uint8Array(a)]).toEqual([25, 26, 1, 2, 3, 4]);
  structuredClone(a, { transfer: [a] });
  expect([...new Uint8Array(b)]).toEqual([31, 8, 9]);
  expect(first.byteLength).toBe(2);
  expect(second.byteLength).toBe(1);
  expect(fetch).toHaveBeenCalledOnce();
});

test('each upgrade adds only missing levels and donating the full file leaves the prefix intact', async () => {
  const fetch = vi.fn((id: number) => Promise.resolve(new Uint8Array([id + 1, id + 2]).buffer));
  const source = new TextureSource(new TextureBundles({
    wall: [0, 0, 2, 3], 'wall.mid': [1, 1, 1, 2], 'wall.tail': [2, 1, 1, 0],
  }, fetch), 'wall');
  expect(source.max).toBe(2);
  const [low, a] = await source.read(0);
  expect([a, ...new Uint8Array(low)]).toEqual([3, 1, 2]);
  expect(fetch.mock.calls).toEqual([[0]]);
  const [mid, b] = await source.read(1);
  expect([b, ...new Uint8Array(mid)]).toEqual([2, 1, 2, 3]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
  const [full, c] = await source.read(2);
  expect([c, ...new Uint8Array(full)]).toEqual([0, 1, 2, 3, 4]);
  structuredClone(full, { transfer: [full] });
  expect((await source.read(0))[1]).toBe(3);
  expect(await source.read(1)).toEqual([mid, 2]);
  expect(mid.byteLength).toBe(3);
  expect(fetch.mock.calls).toEqual([[0], [1], [2]]);
});

test('a small texture stops at its native size without a third file', async () => {
  const fetch = vi.fn(read);
  const bundles = new TextureBundles({ wall: [0, 0, 4, 1], 'wall.mid': [1, 0, 2, 0], panel: [0, 4, 2, 0] }, fetch);
  const wall = new TextureSource(bundles, 'wall'), panel = new TextureSource(bundles, 'panel');
  expect(wall.max).toBe(1);
  expect(panel.max).toBe(0);
  expect(new Uint8Array((await wall.read(2))[0])).toEqual(new Uint8Array([1, 2, 3, 4, 11, 12]));
  expect(new Uint8Array((await panel.read(2))[0])).toEqual(new Uint8Array([8, 9]));
  expect(fetch.mock.calls).toEqual([[0], [1]]);
});

test('an invalid range or short response fails before the transcoder sees it', async () => {
  for (const [start, length] of [[-2, 1], [0, 0], [2, 8], [1.5, 2], [0, NaN]]) {
    const bundles = new TextureBundles({ light: [0, start, length, 0] }, read);
    await expect(bundles.bytes('light')).rejects.toThrow('Invalid texture span for light');
  }
});

test('a failed download does not poison the next request or keep data after disposal', async () => {
  const fetch = vi.fn(read).mockRejectedValueOnce(new Error('offline'));
  const bundles = new TextureBundles(index, fetch);
  await expect(bundles.bytes('arch.head')).rejects.toThrow('offline');
  await expect(bundles.bytes('arch.head')).resolves.toHaveProperty('byteLength', 4);
  bundles.clear();
  await expect(bundles.bytes('wall.head')).resolves.toHaveProperty('byteLength', 2);
  expect(fetch).toHaveBeenCalledTimes(3);
});


const split: TextureIndex = {
  'book.start': [0, 1, 2, 4], book: [1, 0, 2, 3],
  'book.mid': [2, 0, 1, 2], 'book.tail': [3, 0, 2, 0],
};
const chunk = (id: number) => Promise.resolve(Uint8Array.from([[0, 1, 2], [3, 4], [5], [6, 7]][id]).buffer);
const unpack = ([bytes, drop]: [ArrayBuffer, number]) => [drop, ...new Uint8Array(bytes)];

test('the optional start span loads by itself and each subsequent tier only adds missing bytes', async () => {
  const fetch = vi.fn(chunk), book = new TextureSource(new TextureBundles(split, fetch), 'book');
  expect([book.hasStart, book.max]).toEqual([true, 2]);
  const start = await book.start();
  expect(unpack(start)).toEqual([4, 1, 2]);
  expect((await book.start())[0]).toBe(start[0]);
  expect(fetch.mock.calls).toEqual([[0]]);
  expect(unpack(await book.read(0))).toEqual([3, 1, 2, 3, 4]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
  const mid = await book.read(1);
  expect(unpack(mid)).toEqual([2, 1, 2, 3, 4, 5]);
  const full = await book.read(2);
  expect(unpack(full)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  structuredClone(full[0], { transfer: [full[0]] });
  expect(await book.read(0)).toEqual([mid[0], 3]);
  expect(await book.read(1)).toEqual(mid);
  expect(unpack(await book.start())).toEqual([4, 1, 2]);
  expect(fetch.mock.calls).toEqual([[0], [1], [2], [3]]);
});

test('a direct read launches both initial files together and shares them with overlapping requests', async () => {
  const first = Promise.withResolvers<ArrayBuffer>(), fetch = vi.fn((id: number) => id === 0 ? first.promise : chunk(id));
  const book = new TextureSource(new TextureBundles(split, fetch), 'book');
  const full = book.read(2);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
  const start = book.start(), mid = book.read(1), low = book.read(0);
  first.resolve(await chunk(0));
  expect(unpack(await start)).toEqual([4, 1, 2]);
  expect(unpack(await low)).toEqual([3, 1, 2, 3, 4]);
  expect(unpack(await mid)).toEqual([2, 1, 2, 3, 4, 5]);
  expect(unpack(await full)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(fetch.mock.calls).toEqual([[0], [1], [2], [3]]);
});

test('a start request can finish while the rest of Economy is still pending', async () => {
  const rest = Promise.withResolvers<ArrayBuffer>(), fetch = vi.fn((id: number) => id === 1 ? rest.promise : chunk(id));
  const book = new TextureSource(new TextureBundles(split, fetch), 'book');
  const low = book.read(0);
  expect(unpack(await book.start())).toEqual([4, 1, 2]);
  rest.resolve(await chunk(1));
  expect(unpack(await low)).toEqual([3, 1, 2, 3, 4]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
});

test('a native Economy texture keeps the start after donating the full file', async () => {
  const fetch = vi.fn(chunk), index: TextureIndex = { 'book.start': [0, 1, 2, 1], book: [1, 0, 2, 0] };
  const book = new TextureSource(new TextureBundles(index, fetch), 'book');
  expect([book.hasStart, book.max]).toEqual([true, 0]);
  const full = await book.read(2);
  expect(unpack(full)).toEqual([0, 1, 2, 3, 4]);
  structuredClone(full[0], { transfer: [full[0]] });
  expect(unpack(await book.start())).toEqual([1, 1, 2]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
});

test('without a separate start span the first request uses Economy and honors a lower maximum', async () => {
  const fetch = vi.fn(chunk);
  const book = new TextureSource(new TextureBundles({ book: [0, 1, 2, 1], 'book.mid': [1, 0, 2, 0] }, fetch), 'book');
  expect([book.hasStart, book.max]).toEqual([false, 1]);
  expect(unpack(await book.start())).toEqual([1, 1, 2]);
  expect(unpack(await book.read(0))).toEqual([1, 1, 2]);
  expect(unpack(await book.read(2))).toEqual([0, 1, 2, 3, 4]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
});

test('a failed remainder can retry without fetching the start prefix twice', async () => {
  const fetch = vi.fn(chunk).mockImplementationOnce(chunk).mockRejectedValueOnce(new Error('offline'));
  const book = new TextureSource(new TextureBundles(split, fetch), 'book');
  await expect(book.read(1)).rejects.toThrow('offline');
  expect(unpack(await book.read(1))).toEqual([2, 1, 2, 3, 4, 5]);
  expect(fetch.mock.calls).toEqual([[0], [1], [1], [2]]);
});

test('both errors from a skipped start are observed and neither failed request poisons the retry', async () => {
  const first = Promise.withResolvers<ArrayBuffer>();
  const fetch = vi.fn(chunk).mockReturnValueOnce(first.promise).mockImplementationOnce(() => { throw new Error('remainder failed'); });
  const book = new TextureSource(new TextureBundles(split, fetch), 'book');
  await expect(book.read(0)).rejects.toThrow('remainder failed');
  first.reject(new Error('start failed'));
  await expect(book.start()).rejects.toThrow('start failed');
  expect(unpack(await book.read(0))).toEqual([3, 1, 2, 3, 4]);
  expect(fetch.mock.calls).toEqual([[0], [1], [0], [1]]);
});

test('the start prefix must omit more mip levels than Economy', async () => {
  for (const drop of [0, 1, 3, 3.5, NaN]) {
    const book = new TextureSource(new TextureBundles({ ...split, 'book.start': [0, 1, 2, drop] }, chunk), 'book');
    await expect(book.start()).rejects.toThrow('Invalid KTX2 start for book');
  }
});

test('a retry during a failed assembly does not launch an unobserved start request', async () => {
  const fetch = vi.fn(chunk).mockRejectedValueOnce(new Error('start failed'));
  const book = new TextureSource(new TextureBundles(split, fetch), 'book');
  const low = book.read(0), overlap = book.start().catch(() => book.read(0));
  await Promise.all([expect(low).rejects.toThrow('start failed'), expect(overlap).rejects.toThrow('start failed')]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
  expect(unpack(await book.read(0))).toEqual([3, 1, 2, 3, 4]);
  expect(fetch.mock.calls).toEqual([[0], [1], [0], [1]]);
});

test('a shared start bundle serves neighboring textures without handing its storage to a worker', async () => {
  const fetch = vi.fn(read);
  const bundles = new TextureBundles({
    'wall.start': [0, 0, 2, 2], wall: [0, 2, 2, 1], 'wall.mid': [1, 0, 2, 0],
    'panel.start': [0, 4, 1, 1], panel: [0, 5, 1, 0],
  }, fetch);
  const wall = new TextureSource(bundles, 'wall'), panel = new TextureSource(bundles, 'panel');
  const [bytes] = await panel.read(0);
  expect([...new Uint8Array(bytes)]).toEqual([8, 9]);
  structuredClone(bytes, { transfer: [bytes] });
  expect(unpack(await wall.start())).toEqual([2, 1, 2]);
  expect(unpack(await wall.read(0))).toEqual([1, 1, 2, 3, 4]);
  expect(unpack(await wall.read(2))).toEqual([0, 1, 2, 3, 4, 11, 12]);
  expect(unpack(await panel.start())).toEqual([1, 8]);
  expect(fetch.mock.calls).toEqual([[0], [1]]);
});
