// CLI boundaries, room paths, cube edges and video integrity checks.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { measureSweep, turnSummary } from './stability.mjs';
import { Matrix4, Triangle, Vector3 } from 'three';
import { destination, options, root } from './config.mjs';
import { chapterTable, inspectFrame, motion, verifyChapters } from './media.mjs';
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
  assert.deepEqual(options(['--motion']).keys, Object.keys(rooms));
  assert.deepEqual(options(['--motion', '--room', 'projects']).keys, ['projects']);
  for (const option of ['--quick', '--interface', '--holograms']) assert.throws(() => options(['--motion', option]));
  assert.deepEqual(options(['--holograms']).keys, Object.keys(rooms));
  assert.throws(() => options(['--holograms', '--quick']));
  assert.throws(() => options(['--holograms', '--room', 'lobby']));
});

test('stability compares matching camera sweeps and distinguishes pulses from steady ramps', () => {
  assert.equal(options(['--stability', '--compare', 'previous', '--room', 'projects']).compare, 'previous');
  for (const flag of ['--quick', '--interface', '--holograms', '--motion']) assert.throws(() => options(['--stability', flag]));
  const poses = Array.from({ length: 5 }, () => new Matrix4().toArray());
  const path = { width: 32, height: 32, focal: 40, poses };
  const pixels = Uint8Array.from({ length: 5 * 1024 }, (_, i) => 30 + 10 * Math.floor(i / 1024));
  assert.deepEqual(measureSweep(pixels, path), { rms: 0, spikePixels: 0, mean: 50 });
  pixels[2 * 1024 + 16 * 32 + 16] += 60;
  const result = measureSweep(pixels, path);
  assert.equal(result.spikePixels, 1);
  assert(result.rms > 0);
  poses[0][12] += .1;
  assert.throws(() => measureSweep(pixels, path), /stationary/);
});

test('the two turn speeds compare the same eight cameras and combine their squared changes', () => {
  assert.throws(() => options(['--bearings']), /--stability/);
  assert.equal(options(['--stability', '--bearings']).bearings, true);
  const steps = Array.from({ length: 8 }, (_, i) => ({ path: String(i), rms: i % 2 ? 4 : 3, mean: i + 10, spikePixels: i }));
  const previous = turnSummary(steps);
  assert.equal(previous.rms, 3.53553);
  assert.equal(previous.mean, 13.5);
  assert.equal(previous.spikePixels, 28);
  assert.equal(turnSummary(steps.map((s) => ({ ...s, rms: s.rms / 2 })), previous).changePercent, -50);
  assert.throws(() => turnSummary(steps.slice(1)));
  assert.throws(() => turnSummary(steps.toReversed(), previous), /bearings/);
});

test('the interface review accepts only matching capture options', () => {
  assert.deepEqual(options(['--interface']).keys, Object.keys(rooms));
  assert.equal(options(['--interface', '--compare', 'previous']).compare, 'previous');
  assert.throws(() => options(['--compare', 'previous']));
  for (const mode of [['--holograms'], ['--quick'], ['--room', 'writing']]) {
    assert.throws(() => options(['--interface', ...mode]));
  }
});

test('the extended interface set keeps the default screen sizes and adds distinct viewports', () => {
  const { profiles } = options(['--interface']);
  const complete = options(['--interface', '--all-sizes', '--compare', 'earlier']).profiles;
  assert.equal(profiles.length, 3);
  assert.deepEqual(complete.slice(0, 3), profiles);
  assert.equal(complete.length, 8);
  assert.equal(new Set(complete.map(p => p.id)).size, complete.length);
  assert.equal(new Set(complete.map(p => [p.width, p.height].join('x'))).size, complete.length);
  assert.throws(() => options(['--all-sizes']));
  assert.throws(() => options(['--holograms', '--all-sizes']));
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

test('chapter metadata covers the film without gaps or empty chapters', () => {
  const start = { name: 'Entry', frame: 0 };
  const later = { name: 'Room #2', frame: 60 };
  const table = chapterTable([start, later], 160);
  assert.match(table, /START=0\nEND=60\ntitle=Entry\n/);
  assert.ok(table.endsWith('START=60\nEND=160\ntitle=Room \\#2\n'));
  for (const bad of [[], [later], [start, start], [start, later, start]]) assert.throws(() => chapterTable(bad, 160));
  assert.throws(() => chapterTable([start, later], 60));
});

test('the player index retains the chapter names and boundaries in the encoded timebase', () => {
  const stops = [{ name: 'Entry', frame: 0 }, { name: 'Room #2', frame: 60 }];
  const table = chapterTable(stops, 120).replaceAll('1/30', '1/15360').replaceAll('=60', '=30720').replace('=120', '=61440');
  verifyChapters(table, stops, 120);
  for (const bad of [table.replace('Entry', 'Other'), table.replace('30720', '30000'), table.slice(0, table.lastIndexOf('[CHAPTER]'))]) {
    assert.throws(() => verifyChapters(bad, stops, 120));
  }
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
