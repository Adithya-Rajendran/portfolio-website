// CLI boundaries, room paths, cube edges and video integrity checks.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { Triangle, Vector3 } from 'three';
import { destination, options, root } from './config.mjs';
import { inspectFrame, motion } from './media.mjs';
import { seams } from './panorama.mjs';
import { distanceToFace, orbit, rooms, turn } from './paths.mjs';

test('room selection defaults to the station and preserves the requested order', () => {
  const all = options([]);
  assert.equal(all.quick, false);
  assert.deepEqual(all.keys, Object.keys(rooms));
  const subset = options(['--room', 'writing', '--quick', '--room', 'lobby', '--room', 'writing']);
  assert.equal(subset.quick, true);
  assert.deepEqual(subset.keys, ['writing', 'lobby']);
  for (const bad of ['unknown', '__proto__', '../', 'constructor']) assert.throws(() => options(['--room', bad]));
  assert.throws(() => options(['--rom', 'about']));
  assert.deepEqual(options(['--holograms']).keys, ['lobby', 'writing']);
  assert.throws(() => options(['--holograms', '--quick']));
  assert.throws(() => options(['--holograms', '--room', 'lobby']));
});

test('the ignored capture directory is the only valid destination inside the checkout', () => {
  const ignored = join(root, '.qa360');
  assert.equal(destination(options([]).out), ignored);
  assert.equal(destination(join(ignored, 'test')), join(ignored, 'test'));
  for (const path of ['.', 'public', 'dist', 'assets-src', '.git', '.qa360-new', '.qa360/../src']) {
    assert.throws(() => destination(join(root, path)), /outside the checkout/);
  }
});

test('all rooms have a closed, continuous orbit and a level, fixed-origin turn', () => {
  for (const key of Object.keys(rooms)) {
    for (const path of [turn, orbit]) {
      const first = path(key, 0);
      let previous = first;
      for (let i = 1; i <= 600; i++) {
        const point = path(key, i / 600);
        assert([...point.eye, ...point.at].every(Number.isFinite));
        assert(Math.hypot(...point.eye.map((n, j) => n - point.at[j])) > .99);
        for (const field of ['eye', 'at']) {
          const delta = Math.hypot(...point[field].map((n, j) => n - previous[field][j]));
          assert(delta < .09, key + ' jump at ' + i);
          if (i === 600) assert(Math.hypot(...point[field].map((n, j) => n - first[field][j])) < 1e-10);
        }
        if (path === turn) assert.deepEqual(point.eye, first.eye);
        else assert.deepEqual(point.at, first.at);
        previous = point;
      }
    }
  }
});

test('camera clearance handles faces collapsed to lines or points by mesh quantization', () => {
  const a = new Vector3(), b = new Vector3(0, 4, 0), p = new Vector3(2, 2, 0);
  for (const face of [new Triangle(a, a, b), new Triangle(b, a, b), new Triangle(a, b, b)]) {
    assert.equal(distanceToFace(face, p), 2);
  }
  assert.equal(distanceToFace(new Triangle(b, b, b), p), Math.sqrt(8));
  assert.equal(distanceToFace(new Triangle(a, b, new Vector3(5, 0, 0)), p), 0);
});

test('cube joins match in either orientation and flag a damaged side', () => {
  const a = [22, 12, 51, 255, 94, 27, 16, 255];
  const b = [...a.slice(4), ...a.slice(0, 4)];
  const cube = Array.from({ length: 6 }, () => [a, b, a, b]);
  assert.deepEqual(seams(cube), Array(12).fill(0));
  cube[4][1] = Array(8).fill(255);
  assert.deepEqual(seams(cube).filter((n) => n > 40).length, 1);
});

test('frame validation rejects truncated and stationary clips', () => {
  const pixels = 160 * 90;
  const one = Buffer.alloc(pixels, Buffer.from([12, 90, 130, 225]));
  const two = Buffer.alloc(pixels, Buffer.from([81, 72, 215, 175]));
  const pair = Buffer.concat([one, two]);
  assert.equal(motion(pair, 2).count, 2);
  assert.throws(() => inspectFrame(one), /Invalid JPEG/);
  assert.throws(() => motion(pair.subarray(1), 2), /frame count/);
  assert.throws(() => motion(Buffer.concat([one, one]), 2), /Frozen/);
  assert.throws(() => motion(Buffer.alloc(pair.length), 2), /flat/);
});
