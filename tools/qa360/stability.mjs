// Fixed camera sweeps, motion-compensated luminance and frame-to-frame lighting changes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4 } from 'three';
import { withRoom } from './capture.mjs';
import { rooms, turn } from './paths.mjs';
import { comparison } from './comparison.mjs';

function meter() {
  return (pixels, { width, height, poses, focal }, Matrix) => {
    const size = width * height;
    if (poses.length < 3 || pixels.length !== size * poses.length || !(focal > 0)) throw Error('Invalid lighting sweep');
    const center = new Matrix().fromArray(poses[Math.floor(poses.length / 2)]);
    const cx = (width - 1) / 2, cy = (height - 1) / 2;
    const transforms = poses.map((pose) => {
      if ([12, 13, 14].some(i => pose[i] !== center.elements[i])) throw Error('Expected a stationary camera position');
      return new Matrix().fromArray(pose).invert().multiply(center).elements;
    });
    const top = Math.floor(height * .07);
    let left = Math.floor(width * .08);
    const covers = (m) => {
      for (const x of [left, width - 1 - left]) for (const y of [top, height - 1 - top]) {
        const dx = (x - cx) / focal, dy = (cy - y) / focal;
        const depth = m[10] - m[2] * dx - m[6] * dy;
        const u = cx + focal / depth * (m[0] * dx + m[4] * dy - m[8]);
        if (depth <= 0 || u < 0 || u >= width - 1) return false;
      }
      return true;
    };
    for (const m of transforms) while (!covers(m)) {
      if (++left >= width / 4) throw Error('Camera exceeded the common view');
    }
    const prev = new Float32Array(size), delta = new Float32Array(size), spikes = new Uint8Array(size);
    let power = 0, samples = 0, brightness = 0;
    for (const [index, m] of transforms.entries()) {
      const offset = index * size;
      for (let y = top; y < height - top; y++) {
        const dy = (cy - y) / focal;
        for (let x = left; x < width - left; x++) {
          const dx = (x - cx) / focal, scale = focal / (m[10] - m[2] * dx - m[6] * dy);
          const u = cx + scale * (m[0] * dx + m[4] * dy - m[8]);
          const v = cy - scale * (m[1] * dx + m[5] * dy - m[9]);
          if (u < 0 || v < 0 || u >= width - 1 || v >= height - 1) throw Error('Camera exceeded the common view');
          const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
          const p = offset + j * width + i, q = p + width, k = y * width + x;
          const level = (1 - g) * ((1 - f) * pixels[p] + f * pixels[p + 1]) + g * ((1 - f) * pixels[q] + f * pixels[q + 1]);
          const change = level - prev[k];
          if (index > 1) {
            const flash = .5 * (change - delta[k]);
            if (Math.abs(flash) >= 24) spikes[k] = 1;
            power += flash * flash;
            brightness += prev[k];
            samples++;
          }
          delta[k] = change;
          prev[k] = level;
        }
      }
    }
    if (!Number.isFinite(power) || !samples) throw Error('Empty lighting sweep');
    const round = (x) => Number(x.toFixed(5));
    return { rms: round(Math.sqrt(power / samples)), spikePixels: spikes.reduce((a, b) => a + b, 0), mean: round(brightness / samples) };
  };
}

const read = meter();

export function measureSweep(pixels, path) {
  return read(pixels, path, Matrix4);
}

function initialView({ cam, tgt }) {
  const eye = [cam[0], cam[2], -cam[1]];
  const yaw = Math.atan2(tgt[0] - cam[0], tgt[1] - cam[1]);
  const pitch = Math.atan2(tgt[2] - cam[2], Math.hypot(tgt[0] - cam[0], tgt[1] - cam[1])) - Math.PI / 36;
  return { eye, yaw, pitch };
}

async function capturePath(page, sample, frames, fov, group = frames.length - 2, warm = Array(8).fill(frames[0])) {
  assert(group > 0 && (frames.length - 2) % group === 0);
  const { readings, ...path } = await page.evaluate(({ sample, frames, fov, group, warm }) => {
    const d = window.__station.debug, camera = d.camera, gl = d.renderer.getContext();
    const width = innerWidth, height = innerHeight;
    const scaled = gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height;
    const layer = scaled && new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    if (scaled && !layer) throw Error('Cannot normalize the display resolution');
    const size = width * height, poses = [], readings = [];
    const pixels = new Uint8Array(size * 4), levels = new Uint8Array(size * (group + 2));
    if (camera.view?.enabled) camera.clearViewOffset();
    if (fov) {
      camera.aspect = width / height;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    d.post.temporal?.reset();
    const focal = camera.projectionMatrix.elements[5] * height / 2;
    for (const { eye, at } of warm) d.lightFrame(eye, at, 6);
    let used = 0;
    for (const { eye, at } of frames) {
      d.lightFrame(eye, at, 6);
      poses.push(camera.matrixWorld.toArray());
      if (layer) {
        layer.drawImage(d.renderer.domElement, 0, 0, width, height);
        pixels.set(layer.getImageData(0, 0, width, height).data);
      } else gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      for (let row = 0, p = 0; row < height; row++) {
        const start = used * size + (layer ? row : height - row - 1) * width;
        for (let x = 0; x < width; x++, p += 4) levels[start + x] = (54 * pixels[p] + 183 * pixels[p + 1] + 19 * pixels[p + 2] + 128) >> 8;
      }
      if (++used === group + 2) {
        readings.push(sample(levels, { width, height, poses: poses.slice(-used), focal }, camera.matrixWorld.constructor));
        levels.copyWithin(0, group * size);
        used = 2;
      }
    }
    if (gl.isContextLost() || gl.getError()) throw Error('Failed to read the lighting sweep');
    return { poses, width, height, focal, readings };
  }, { sample, frames, fov, group, warm });
  assert.equal(readings.length * group, frames.length - 2);
  assert.notDeepEqual(path.poses[0], path.poses.at(-1), 'Camera stayed still');
  return { readings, path: createHash('sha256').update(JSON.stringify(path)).digest('hex') };
}

async function sweep(page, sample, view) {
  const frames = await page.evaluate(({ eye, yaw, pitch, step }) => {
    const count = step ? 13 : 80;
    return Array.from({ length: count }, (_, i) => {
      const t = .5 - i / count;
      const y = step ? yaw + (i - (count - 1) / 2) * step : yaw + t * .08;
      const a = step ? pitch : pitch + t * .037;
      return { eye, at: [eye[0] + Math.sin(y) * Math.cos(a), eye[1] + Math.sin(a), eye[2] - Math.cos(y) * Math.cos(a)] };
    });
  }, view);
  const { readings: [metrics], path } = await capturePath(page, sample, frames, view.fov);
  assert(metrics.mean > 1 && metrics.mean < 254 && metrics.rms > 0, 'Blank or static lighting sweep');
  return { ...metrics, path };
}

function totals(steps) {
  const sum = (select) => steps.reduce((n, row) => n + select(row), 0);
  const fixed = (n) => Number(n.toFixed(5));
  const rms = fixed(Math.sqrt(sum((row) => row.rms ** 2) / steps.length));
  return { rms, mean: fixed(sum((row) => row.mean) / steps.length), spikePixels: sum((row) => row.spikePixels) };
}

export function turnSummary(steps, previous) {
  assert.equal(steps.length, 8);
  const report = { ...totals(steps), steps };
  if (previous) {
    assert.deepEqual(steps.map((s) => s.path), previous.steps.map((s) => s.path), 'Different camera bearings');
    assert(previous.rms > 0);
    report.changePercent = Number((100 * (report.rms / previous.rms - 1)).toFixed(2));
  }
  return report;
}

const fieldOfView = key => key === 'experience' ? 66 : 60;

export function rotationSummary({ readings, path }, previous) {
  assert.equal(readings.length, 90);
  const sectors = readings.map((reading, i) => ({ angle: 4 * i, ...reading }));
  const report = { ...totals(sectors), path, frames: 720, sectors };
  assert(report.mean > 1 && report.mean < 254 && report.rms > 0, 'Blank or static camera turn');
  if (previous) {
    assert.equal(previous.path, path, 'Different full rotation paths');
    assert(previous.rms > 0);
    report.changePercent = Number((100 * (report.rms / previous.rms - 1)).toFixed(2));
  }
  return report;
}

async function rotation(page, sample, key, previous) {
  const pose = index => turn(key, index / 720);
  const warm = Array.from({ length: 11 }, (_, i) => pose(i - 12));
  const frames = Array.from({ length: 722 }, (_, i) => pose(i - 1));
  return rotationSummary(await capturePath(page, sample, frames, fieldOfView(key), 8, warm), previous);
}

async function turns(page, sample, key, previous) {
  const { eye, pitch } = rooms[key];
  const reports = {};
  for (const [speed, step] of [['slow', .001], ['fast', Math.PI / 360]]) {
    const steps = [];
    for (let angle = 0; angle < 360; angle += 45) {
      const pass = await sweep(page, sample, { eye, pitch: pitch * Math.PI / 180, yaw: angle * Math.PI / 180, step, fov: fieldOfView(key) });
      steps.push({ angle, ...pass });
    }
    if (previous) assert(previous[speed], 'Missing ' + speed + ' turns for ' + key);
    reports[speed] = turnSummary(steps, previous?.[speed]);
  }
  return reports;
}

async function snapshot(page, view, file) {
  const { png, wall, gpu } = await page.evaluate(async ({ eye, pitch, yaw }) => {
    const d = window.__station.debug, gl = d.renderer.getContext();
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const draw = (angle) => d.lightFrame(eye, [eye[0] + Math.sin(angle) * Math.cos(pitch), eye[1] + Math.sin(pitch), eye[2] - Math.cos(angle) * Math.cos(pitch)], 6);
    const pixel = new Uint8Array(4), wall = [], gpu = [], queries = [];
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    d.post.temporal?.reset();
    for (let i = 0; i < 12; i++) draw(yaw);
    const png = d.renderer.domElement.toDataURL().split(',')[1];
    sync();
    for (let i = 0; i < 11; i++) {
      const q = timer && gl.createQuery();
      const start = performance.now();
      if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
      for (let j = 0; j < 4; j++) draw(yaw + .001 * (4 * i + j));
      if (q) { gl.endQuery(timer.TIME_ELAPSED_EXT); queries.push(q); }
      sync();
      wall.push((performance.now() - start) / 4);
    }
    if (queries.length) {
      for (let i = 0; i < 30 && !gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE); i++) {
        await new Promise((done) => setTimeout(done, 5));
      }
      if (gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        for (const q of queries) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 4e6);
      }
      for (const q of queries) gl.deleteQuery(q);
    }
    if (gl.isContextLost() || gl.getError()) throw Error('Failed to time the graphics preset');
    return { png, wall, gpu };
  }, view);
  writeFileSync(file, Buffer.from(png, 'base64'));
  const median = (v) => v.length ? Number(v.sort((a, b) => a - b)[v.length >> 1].toFixed(3)) : null;
  return { frameMs: median(wall), gpuMs: median(gpu) };
}

export async function stability(browser, origin, out, keys, compare, { bearings, presets, screen = 'desktop', rotation: fullTurn } = {}) {
  const file = presets ? 'presets.json' : 'stability.json';
  const prior = compare && JSON.parse(readFileSync(join(compare, file), 'utf8'));
  const results = {};
  const modes = presets ? [{ preset: 'economy' }, { preset: 'balanced' }, { preset: 'ultra' }] : [{ tier: 0, fx: 'all' }, { tier: 1, fx: 'all' }];
  const [width, height] = !presets ? [960, 540] : screen === 'phone' ? [390, 844] : screen === 'uhd' ? [1920, 1080] : [1280, 720];
  for (const key of keys) for (const mode of modes) {
    const id = key + '-' + (mode.preset ?? mode.tier);
    if (prior && bearings) assert(prior[id]?.turns, 'Run the earlier build with --bearings for ' + id);
    if (prior && fullTurn) assert(prior[id]?.rotation, 'Run the earlier build with --rotation for ' + id);
    const result = await withRoom(browser, origin, key, width, height, async (page, scene) => {
      const view = initialView(scene);
      const detail = presets ? await snapshot(page, view, join(out, id + '.png')) : {};
      const sample = await page.evaluateHandle(meter);
      try {
        const result = { ...detail, ...await sweep(page, sample, view) };
        if (bearings) result.turns = await turns(page, sample, key, prior?.[id]?.turns);
        if (fullTurn) result.rotation = await rotation(page, sample, key, prior?.[id]?.rotation);
        return result;
      } finally {
        await sample.dispose();
      }
    }, { ...mode, screen, skip: 'dust', chand: 0 });
    if (presets) {
      const { size, mirror } = result.renderer.mode;
      const first = results[key + '-economy'];
      if (first) {
        assert.equal(result.path, first.path, 'Different camera path for ' + id);
        if (fullTurn) assert.equal(result.rotation.path, first.rotation.path, 'Different full rotation for ' + id);
      }
      console.log(id, size, 'reflections', mirror, 'frame ms', result.frameMs, 'GPU ms', result.gpuMs,
        'moving GPU ms', result.moving.gpu?.median, 'p95 interval', result.moving.frames.p95);
    }
    if (prior) {
      const last = prior[id];
      assert.equal(last?.path, result.path, 'Different camera path for ' + id);
      if (presets) assert.equal(last.renderer.screen ?? 'desktop', screen, 'Different display for ' + id);
      else assert.deepEqual(last.renderer.mode, result.renderer.mode, 'Different renderer for ' + id);
      result.changePercent = Number((100 * (result.rms / last.rms - 1)).toFixed(2));
    }
    results[id] = result;
    console.log(id, 'RMS', result.rms, 'spike pixels', result.spikePixels, prior ? result.changePercent + '%' : '');
    if (fullTurn) {
      const { rms, spikePixels, changePercent } = result.rotation;
      console.log(id, '360 degrees RMS', rms, 'spike pixels', spikePixels, prior ? changePercent + '%' : '');
    }
    for (const [speed, turn] of Object.entries(result.turns ?? {})) {
      console.log(id, speed, 'RMS', turn.rms, 'spike pixels', turn.spikePixels, prior ? turn.changePercent + '%' : '');
    }
    writeFileSync(join(out, file), JSON.stringify(results, null, 2));
  }
  if (presets) await comparison(browser, out, keys, results);
}
