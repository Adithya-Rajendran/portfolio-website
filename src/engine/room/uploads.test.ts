// Unit tests of the upload queue: the bands of block rows and the byte budget for each frame.
import { expect, test } from 'vitest';
import { UploadQueue, bands, type Step } from './uploads.ts';

test('a level is cut into bands of whole block rows that fit the budget', () => {
  expect(bands(16, 64, 32)).toEqual([{ y: 0, rows: 8, from: 0, to: 32 }, { y: 8, rows: 8, from: 32, to: 64 }]);
  expect(bands(10, 48, 16)).toEqual([{ y: 0, rows: 4, from: 0, to: 16 }, { y: 4, rows: 4, from: 16, to: 32 }, { y: 8, rows: 2, from: 32, to: 48 }]);
});

test('a level with no budget, or bytes that do not divide into block rows, is one band', () => {
  expect(bands(16, 64, Infinity)).toEqual([{ y: 0, rows: 16, from: 0, to: 64 }]);
  expect(bands(12, 50, 10)).toEqual([{ y: 0, rows: 12, from: 0, to: 50 }]);
  expect(bands(2, 16, 4)).toEqual([{ y: 0, rows: 2, from: 0, to: 16 }]);
});

test('the queue runs steps up to the budget in each frame and calls done after the last step', () => {
  const q = new UploadQueue(), ran: number[] = [], done: string[] = [];
  const steps = (n: number, bytes: number, base: number): Step[] => Array.from({ length: n }, (_, i) => ({ bytes, run: () => ran.push(base + i) }));
  q.budget = 20;
  q.add({ steps: steps(3, 10, 0), dead: () => false, done: () => done.push('a'), drop: () => done.push('a dropped') });
  q.add({ steps: steps(1, 10, 10), dead: () => false, done: () => done.push('b'), drop: () => done.push('b dropped') });
  expect(q.waitingBytes).toBe(40);
  q.pump();
  expect(q.waitingBytes).toBe(20);
  expect(ran).toEqual([0, 1]);
  q.pump();
  expect(ran).toEqual([0, 1, 2, 10]);
  expect(done).toEqual(['a', 'b']);
  expect(q.waitingBytes).toBe(0);
  expect(q.size).toBe(0);
});

test('a step larger than the budget runs alone in a frame', () => {
  const q = new UploadQueue(), ran: number[] = [];
  q.budget = 10;
  q.add({ steps: [{ bytes: 4, run: () => ran.push(1) }, { bytes: 30, run: () => ran.push(2) }, { bytes: 4, run: () => ran.push(3) }], dead: () => false, done: () => {}, drop: () => {} });
  q.pump();
  expect(ran).toEqual([1]);
  q.pump();
  expect(ran).toEqual([1, 2]);
  q.pump();
  expect(ran).toEqual([1, 2, 3]);
});

test('an upload error discards the incomplete texture and the next job can still finish', () => {
  const q = new UploadQueue(), log: unknown[] = [], error = new Error('upload failed');
  q.budget = 8;
  q.add({ steps: [{ bytes: 4, run: () => { throw error; } }, { bytes: 8, run: () => log.push('partial') }],
    dead: () => false, done: () => log.push('swapped'), drop: (reason) => log.push(reason) });
  q.add({ steps: [{ bytes: 4, run: () => log.push('next') }], dead: () => false, done: () => log.push('done'), drop: () => log.push('dropped') });
  q.pump();
  expect(log).toEqual([error, 'next', 'done']);
  expect(q.waitingBytes).toBe(0);
  expect(q.size).toBe(0);
});

test('a dead upload is dropped without its steps, and clear drops what is left', () => {
  const q = new UploadQueue(), ran: number[] = [], log: string[] = [];
  let dead = false;
  q.budget = 10;
  q.add({ steps: [{ bytes: 10, run: () => ran.push(1) }, { bytes: 10, run: () => ran.push(2) }], dead: () => dead, done: () => log.push('done'), drop: () => log.push('dropped') });
  q.add({ steps: [{ bytes: 10, run: () => ran.push(3) }], dead: () => false, done: () => log.push('done 2'), drop: () => log.push('dropped 2') });
  q.pump();
  dead = true;
  q.pump();
  expect(ran).toEqual([1, 3]);
  expect(log).toEqual(['dropped', 'done 2']);
  expect(q.waitingBytes).toBe(0);
  q.add({ steps: [{ bytes: 10, run: () => ran.push(4) }], dead: () => false, done: () => log.push('done 3'), drop: () => log.push('dropped 3') });
  q.clear();
  expect(q.waitingBytes).toBe(0);
  expect(log).toEqual(['dropped', 'done 2', 'dropped 3']);
  expect(ran).toEqual([1, 3]);
});
