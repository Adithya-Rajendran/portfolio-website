// Fixed camera sweeps, motion-compensated luminance and frame-to-frame lighting changes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4 } from 'three';
import { withRoom } from './capture.mjs';
import { rooms } from './paths.mjs';
import { comparison } from './comparison.mjs';

export function measureSweep(pixels, { width, height, poses, focal }) {
  const size = width * height;
  assert(poses.length >= 3 && pixels.length === size * poses.length && focal > 0);
  const center = new Matrix4().fromArray(poses[Math.floor(poses.length / 2)]);
  const cx = (width - 1) / 2, cy = (height - 1) / 2;
  const left = Math.floor(width * .08), top = Math.floor(height * .07);
  const prev = new Float32Array(size), delta = new Float32Array(size), spikes = new Uint8Array(size);
  let power = 0, samples = 0, brightness = 0;
  for (const [index, pose] of poses.entries()) {
    assert.deepEqual(pose.slice(12, 15), center.elements.slice(12, 15), 'Expected a stationary camera position');
    const m = new Matrix4().fromArray(pose).invert().multiply(center).elements;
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
  assert(Number.isFinite(power) && samples);
  const round = (x) => Number(x.toFixed(5));
  return { rms: round(Math.sqrt(power / samples)), spikePixels: spikes.reduce((a, b) => a + b, 0), mean: round(brightness / samples) };
}

function initialView({ cam, tgt }) {
  const eye = [cam[0], cam[2], -cam[1]];
  const yaw = Math.atan2(tgt[0] - cam[0], tgt[1] - cam[1]);
  const pitch = Math.atan2(tgt[2] - cam[2], Math.hypot(tgt[0] - cam[0], tgt[1] - cam[1])) - Math.PI / 36;
  return { eye, yaw, pitch };
}

async function sweep(page, view) {
  const { data, ...path } = await page.evaluate(async ({ eye, yaw, pitch, step, fov }) => {
    const d = window.__station.debug, camera = d.camera, gl = d.renderer.getContext();
    const width = innerWidth, height = innerHeight;
    const scaled = gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height;
    const layer = scaled && new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    if (scaled && !layer) throw Error('Cannot normalize the display resolution');
    const size = width * height, count = step ? 13 : 80, poses = [];
    const pixels = new Uint8Array(size * 4), levels = new Uint8Array(size * count);
    if (camera.view?.enabled) camera.clearViewOffset();
    if (fov) {
      camera.aspect = width / height;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    d.post.temporal?.reset();
    const focal = camera.projectionMatrix.elements[5] * height / 2;
    for (let i = -8; i < count; i++) {
      const frame = Math.max(0, i), t = .5 - frame / count;
      const y = step ? yaw + (frame - (count - 1) / 2) * step : yaw + t * .08;
      const a = step ? pitch : pitch + t * .037;
      d.lightFrame(eye, [eye[0] + Math.sin(y) * Math.cos(a), eye[1] + Math.sin(a), eye[2] - Math.cos(y) * Math.cos(a)], 6);
      if (i < 0) continue;
      poses.push(camera.matrixWorld.toArray());
      if (layer) {
        layer.drawImage(d.renderer.domElement, 0, 0, width, height);
        pixels.set(layer.getImageData(0, 0, width, height).data);
      } else gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      for (let row = 0, p = 0; row < height; row++) {
        const start = i * size + (layer ? row : height - row - 1) * width;
        for (let x = 0; x < width; x++, p += 4) levels[start + x] = (54 * pixels[p] + 183 * pixels[p + 1] + 19 * pixels[p + 2] + 128) >> 8;
      }
    }
    if (gl.isContextLost() || gl.getError()) throw Error('Failed to read the lighting sweep');
    const blob = new Blob([levels]);
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(blob);
    });
    return { poses, width, height, focal, data };
  }, view);
  assert.notDeepEqual(path.poses[0], path.poses.at(-1), 'Camera stayed still');
  const metrics = measureSweep(Buffer.from(data, 'base64'), path);
  assert(metrics.mean > 1 && metrics.mean < 254 && metrics.rms > 0, 'Blank or static lighting sweep');
  return { ...metrics, path: createHash('sha256').update(JSON.stringify(path)).digest('hex') };
}

export function turnSummary(steps, previous) {
  assert.equal(steps.length, 8);
  const sum = (select) => steps.reduce((n, row) => n + select(row), 0);
  const fixed = (n) => Number(n.toFixed(5));
  const rms = fixed(Math.sqrt(sum((row) => row.rms ** 2) / steps.length));
  const report = { rms, mean: fixed(sum((row) => row.mean) / steps.length), spikePixels: sum((row) => row.spikePixels), steps };
  if (previous) {
    assert.deepEqual(steps.map((s) => s.path), previous.steps.map((s) => s.path), 'Different camera bearings');
    assert(previous.rms > 0);
    report.changePercent = Number((100 * (rms / previous.rms - 1)).toFixed(2));
  }
  return report;
}

async function turns(page, key, previous) {
  const { eye, pitch } = rooms[key];
  const reports = {};
  for (const [speed, step] of [['slow', .001], ['fast', Math.PI / 360]]) {
    const steps = [];
    for (let angle = 0; angle < 360; angle += 45) {
      const pass = await sweep(page, { eye, pitch: pitch * Math.PI / 180, yaw: angle * Math.PI / 180, step, fov: key === 'experience' ? 66 : 60 });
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

export async function stability(browser, origin, out, keys, compare, bearings = false, presets = false, screen = 'desktop') {
  const file = presets ? 'presets.json' : 'stability.json';
  const prior = compare && JSON.parse(readFileSync(join(compare, file), 'utf8'));
  const results = {};
  const modes = presets ? [{ preset: 'economy' }, { preset: 'balanced' }, { preset: 'ultra' }] : [{ tier: 0, fx: 'all' }, { tier: 1, fx: 'all' }];
  const [width, height] = !presets ? [960, 540] : screen === 'phone' ? [390, 844] : screen === 'uhd' ? [1920, 1080] : [1280, 720];
  for (const key of keys) for (const mode of modes) {
    const id = key + '-' + (mode.preset ?? mode.tier);
    const result = await withRoom(browser, origin, key, width, height, async (page, scene) => {
      const view = initialView(scene);
      const detail = presets ? await snapshot(page, view, join(out, id + '.png')) : {};
      const initial = { ...detail, ...await sweep(page, view) };
      if (!bearings) return initial;
      if (prior) assert(prior[id]?.turns, 'Run the earlier build with --bearings for ' + id);
      const report = await turns(page, key, prior?.[id]?.turns);
      return { ...initial, turns: report };
    }, { ...mode, screen, skip: 'dust', chand: 0 });
    if (presets) {
      const { size, mirror } = result.renderer.mode;
      const first = results[key + '-economy'];
      if (first) assert.equal(result.path, first.path, 'Different camera path for ' + id);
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
    for (const [speed, turn] of Object.entries(result.turns ?? {})) {
      console.log(id, speed, 'RMS', turn.rms, 'spike pixels', turn.spikePixels, prior ? turn.changePercent + '%' : '');
    }
    writeFileSync(join(out, file), JSON.stringify(results, null, 2));
  }
  if (presets) await comparison(browser, out, keys, results);
}
