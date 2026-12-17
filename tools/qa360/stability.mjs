// Fixed camera sweeps, motion-compensated luminance and frame-to-frame lighting changes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4 } from 'three';
import { withRoom } from './capture.mjs';
import { rooms } from './paths.mjs';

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
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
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
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      for (let row = 0, p = 0; row < height; row++) {
        const start = i * size + (height - row - 1) * width;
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

export async function stability(browser, origin, out, keys, compare, bearings = false) {
  const prior = compare && JSON.parse(readFileSync(join(compare, 'stability.json'), 'utf8'));
  const results = {};
  for (const key of keys) for (const tier of [0, 1]) {
    const id = key + '-' + tier;
    const result = await withRoom(browser, origin, key, 960, 540, async (page, scene) => {
      const initial = await sweep(page, initialView(scene));
      if (!bearings) return initial;
      if (prior) assert(prior[id]?.turns, 'Run the earlier build with --bearings for ' + id);
      const report = await turns(page, key, prior?.[id]?.turns);
      return { ...initial, turns: report };
    }, { tier, fx: 'all', skip: 'dust', chand: 0 });
    if (prior) {
      const last = prior[id];
      assert.equal(last?.path, result.path, 'Different camera path for ' + id);
      assert.deepEqual(last.renderer.mode, result.renderer.mode, 'Different renderer for ' + id);
      result.changePercent = Number((100 * (result.rms / last.rms - 1)).toFixed(2));
    }
    results[id] = result;
    console.log(id, 'RMS', result.rms, 'spike pixels', result.spikePixels, prior ? result.changePercent + '%' : '');
    for (const [speed, turn] of Object.entries(result.turns ?? {})) {
      console.log(id, speed, 'RMS', turn.rms, 'spike pixels', turn.spikePixels, prior ? turn.changePercent + '%' : '');
    }
    writeFileSync(join(out, 'stability.json'), JSON.stringify(results, null, 2));
  }
}
