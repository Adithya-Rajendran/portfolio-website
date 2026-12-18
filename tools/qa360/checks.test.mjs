// CLI boundaries, camera timing, room paths, cube edges and video integrity checks.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { measureSweep, rotationSummary, turnSummary } from './stability.mjs';
import { Matrix4, Triangle, Vector3 } from 'three';
import { destination, options, root } from './config.mjs';
import { chapterTable, inspectFrame, motion, verifyChapters } from './media.mjs';
import { cadence, cameraPoint, percentiles, sweepSeconds } from './timing.mjs';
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

test('camera recordings accept the four menu choices only in motion mode', () => {
  for (const [name, choice] of [['auto', 'auto'], ['performance', 'economy'], ['balanced', 'balanced'], ['quality', 'ultra']]) {
    assert.equal(options(['--motion', '--graphics', name]).graphics, choice);
    assert.throws(() => options(['--presets', '--graphics', name]));
  }
  for (const name of ['invalid', 'constructor', '__proto__']) assert.throws(() => options(['--motion', '--graphics', name]));
});

test('manual presets use the room list, turn checks and optional previous build', () => {
  const run = options(['--presets', '--room', 'writing', '--compare', 'earlier', '--bearings']);
  assert.equal(run.presets, true);
  assert.equal(run.gpu, 'system');
  assert.equal(options(['--presets', '--gpu', 'high']).gpu, 'high');
  assert.throws(() => options(['--gpu', 'invalid']));
  for (const screen of ['desktop', 'phone', 'hidpi', 'uhd']) {
    assert.equal(options(['--presets', '--screen', screen]).screen, screen);
    assert.throws(() => options(['--screen', screen]));
  }
  assert.throws(() => options(['--presets', '--screen', 'unknown']));
  assert.equal(run.bearings, true);
  assert.deepEqual(run.keys, ['writing']);
  assert.equal(run.compare, 'earlier');
  for (const flag of ['--quick', '--stability', '--interface', '--holograms', '--motion', '--all-sizes']) {
    assert.throws(() => options(['--presets', flag]));
  }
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

test('portrait turns compare only the shared view and retain flashes near the visible edge', () => {
  const width = 390, height = 844, size = width * height;
  const focal = height / (2 * Math.tan(Math.PI / 6));
  const poses = Array.from({ length: 13 }, (_, i) => new Matrix4().makeRotationY((i - 6) * Math.PI / 360).toArray());
  const path = { width, height, focal, poses };
  const pixels = new Uint8Array(poses.length * size).fill(64);
  assert.deepEqual(measureSweep(pixels, path), { rms: 0, spikePixels: 0, mean: 64 });
  pixels[6 * size + 420 * width + 46] = 255;
  assert.equal(measureSweep(pixels, path).spikePixels, 1);
  poses[0] = new Matrix4().makeRotationY(Math.PI / 4).toArray();
  assert.throws(() => measureSweep(pixels, path), /common view/);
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

test('full rotations accompany a lighting sweep or a preset comparison', () => {
  assert.equal(options(['--presets']).rotation, false);
  assert.equal(options(['--stability', '--rotation', '--bearings']).rotation, true);
  assert.equal(options(['--presets', '--rotation', '--screen', 'phone']).rotation, true);
  for (const mode of [[], ['--quick'], ['--holograms'], ['--interface'], ['--motion']]) {
    assert.throws(() => options(['--rotation', ...mode]), /--rotation/);
  }
});

test('a full turn covers every four-degree section once and compares matching paths', () => {
  const readings = Array.from({ length: 90 }, (_, i) => ({ rms: i % 2 ? 4 : 3, mean: i + 10, spikePixels: i }));
  const sample = { readings, path: 'path' };
  const previous = rotationSummary(sample);
  assert.equal(previous.frames, 720);
  assert.equal(previous.rms, 3.53553);
  assert.equal(previous.mean, 54.5);
  assert.equal(previous.spikePixels, 4005);
  assert.deepEqual(previous.sectors.map(s => s.angle), readings.map((_, i) => i * 4));
  const next = readings.map(s => ({ ...s, rms: s.rms / 2 }));
  assert.equal(rotationSummary({ ...sample, readings: next }, previous).changePercent, -50);
  assert.throws(() => rotationSummary({ ...sample, path: 'other' }, previous), /paths/);
  assert.throws(() => rotationSummary({ ...sample, readings: readings.slice(1) }));
  assert.throws(() => rotationSummary({ ...sample, readings: readings.map(s => ({ ...s, rms: 0 })) }), /static/);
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

test('camera timing locates the longest frame independently of the start time', () => {
  assert.equal(cadence([]), null);
  assert.equal(cadence([90]), null);
  assert.deepEqual(cadence([60, 76.7, 176.7, 193.4]), { count: 3, median: 16.7, p95: 100, max: 100, at: 16.7 });
});

test('the moving camera follows a full circuit and timings omit missing samples', () => {
  const start = cameraPoint(0, 1280, 720);
  const end = cameraPoint(sweepSeconds, 1280, 720);
  assert(Math.hypot(end.x - start.x, end.y - start.y) < 1e-8);
  assert(cameraPoint(sweepSeconds / 4, 1280, 720).x > 1100);
  assert(cameraPoint(sweepSeconds * .75, 1280, 720).x < 180);
  assert.equal(percentiles([null, NaN, 0, -1, Infinity]), null);
  assert.deepEqual(percentiles([7, 0, 3.12345, 2, null]), { count: 3, median: 3.123, p95: 7 });
  assert.deepEqual(percentiles(Array.from({ length: 100 }, (_, i) => 100 - i)), { count: 100, median: 50, p95: 95 });
});
