// Room transfer progress under chunked delivery, interrupted requests and retries.
import { expect, test } from 'vitest';
import { RoomProgress } from './progress.ts';

function log() {
  const values: number[] = [];
  const room = new RoomProgress((p) => values.push(p));
  return { values, room };
}

test('the packed byte count works without a Content-Length header and leaves the texture intact', async () => {
  const { room, values } = log();
  const read = room.download(131072);
  const packet = new Uint8Array(65536);
  packet[3] = 26;
  const received = await read(new Response(new ReadableStream({
    start(c) { c.enqueue(packet); c.enqueue(packet); c.close(); },
  })));
  expect(received.byteLength).toBe(131072);
  expect(new Uint8Array(received)[65539]).toBe(26);
  expect(values).toContain(.38);
  expect(values.at(-1)).toBe(.68);
  room.images(1);
  room.modelReady();
  expect(values.at(-1)).toBe(.96);
});

test('one interrupted stream and a retry count once, and a late lighting request does not reverse the bar', async () => {
  const { room, values } = log();
  const read = room.download(), other = room.download();
  const options = { headers: { 'content-length': '131072' } };
  let sent = false;
  await expect(read(new Response(new ReadableStream({
    pull(c) {
      if (sent) c.error(new Error('transfer ended'));
      else { c.enqueue(new Uint8Array(65536)); sent = true; }
    },
  }), options))).rejects.toThrow('transfer ended');
  expect(values.at(-1)).toBe(.23);
  await read(new Response(new Uint8Array(131072), options));
  expect(values.at(-1)).toBe(.38);
  await other(new Response('other'));
  room.modelReady();
  room.images(1);
  const extra = room.download();
  room.images(.5);
  await extra(new Response('late layer'));
  room.images(1);
  expect([...new Set(values)].sort((a, b) => a - b)).toEqual(values);
  expect(values.at(-1)).toBe(.96);
});

test('small and encoded files keep the normal buffer path, with the ready state left to the room', async () => {
  const { room, values } = log();
  const small = room.download(), encoded = room.download();
  await small(new Response(new Uint8Array(30), { headers: { 'content-length': '30' } }));
  await encoded(new Response(new Uint8Array(65536), { headers: { 'content-length': '96000', 'content-encoding': 'br' } }));
  expect(values).toEqual([.08, .38, .68]);
});
