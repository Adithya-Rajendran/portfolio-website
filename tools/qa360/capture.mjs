// Room readiness, streamed textures, WebGL camera frames and camera sweeps.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOM_PATH } from '../docker/roompath.mjs';
import { streamAbort } from '../docker/reqfail.mjs';
import { site } from './config.mjs';
import { encode, fps, inspectFrame, inspectMovie } from './media.mjs';
import { movingCost } from './timing.mjs';
import { orbit, rooms, turn } from './paths.mjs';

export async function withRoom(browser, origin, key, width, height, capture, { preset, screen = 'desktop', ...tuning } = {}) {
  const phone = screen === 'phone', deviceScaleFactor = phone ? 3 : screen === 'desktop' ? 1 : 2;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, isMobile: phone, hasTouch: phone, reducedMotion: 'no-preference' });
  const failures = [], streams = new Set();
  await page.addInitScript((choice) => localStorage.setItem('arcadia.quality', choice), preset ?? 'ultra');
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /INVALID_OPERATION|CONTEXT_LOST|shader error|link failed/i.test(message.text())) {
      failures.push(message.text());
    }
  });
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  page.on('requestfailed', (r) => {
    if (!streamAbort(r)) failures.push(new URL(r.url()).pathname + ' ' + r.failure()?.errorText);
  });
  page.on('requestfinished', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/assets/' + key + '/')) streams.add(path.split('/').at(-1));
  });
  const url = new URL(ROOM_PATH[key], origin);
  const fixed = preset ? {} : { tier: '0', scale: '1', uploadkb: '4096', dpr: '1' };
  url.search = new URLSearchParams({ view: '3d', lightcheck: '1', shot: 'hero', rollat: '20', grain: '0', ...fixed, ...tuning });
  try {
    await page.goto(url.href, { timeout: 60_000 });
    await page.waitForFunction((key) => {
      const l = window.__station?.debug;
      return l?.mode().room === key && l.ready() === 1 && document.querySelector('#loader.done') && l.room.scene.userData.stream.settled();
    }, key, { timeout: 90_000 });
    if (preset) {
      await page.evaluate(async () => {
        const start = performance.now(), l = window.__station.debug;
        while (performance.now() - start < 8000) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          if (l.gov.warm <= 0 && l.gov.settledMs >= 2000 && l.room.scene.userData.stream.settled()) break;
        }
      });
    }
    const moving = preset ? await movingCost(page) : undefined;
    const info = await page.evaluate(async (choice) => {
      const tick = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = () => 0;
      await new Promise((done) => tick(() => tick(done)));
      const l = window.__station.debug, gl = l.renderer.getContext();
      if (!l.lightFrame || gl.isContextLost() || gl.getError()) throw Error('Renderer unavailable');
      const { quality, small, layers } = l.room.scene.userData.stream.state();
      const ceiling = ['economy', 'balanced', 'ultra'].indexOf(choice);
      if (quality.choice !== choice || quality.target !== choice || !quality.resident[ceiling] || quality.resident.slice(ceiling + 1).some(Boolean)
        || (choice === 'ultra' && small) || quality.early || Object.values(layers).some((layer) => layer.failed.length)) {
        throw Error('Incomplete room textures');
      }
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      const adapter = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
      const assets = performance.getEntriesByType('resource').filter((r) => new URL(r.name).pathname.startsWith('/assets/'));
      return { mode: l.mode(), adapter, resident: quality.resident, size: [gl.drawingBufferWidth, gl.drawingBufferHeight], picks: l.room.picks.length,
        bytes: assets.reduce((n, asset) => n + asset.encodedBodySize, 0) };
    }, preset ?? 'ultra');
    info.screen = screen;
    info.viewport = [width, height];
    info.deviceScaleFactor = deviceScaleFactor;
    if (preset === 'economy') {
      const ratio = Math.min(deviceScaleFactor, phone ? 1.5 : 2, Math.sqrt((phone ? 720_000 : 810_000) / (width * height)));
      assert.deepEqual(info.size, info.viewport.map((pixel) => Math.floor(pixel * ratio)));
    } else if (screen === 'desktop') assert.deepEqual(info.size, info.viewport);
    else {
      const minRatio = Math.min(1, Math.sqrt(810_000 / (width * height)));
      assert(info.size.every((n, i) => n >= Math.floor(info.viewport[i] * minRatio) && n <= info.viewport[i] * deviceScaleFactor), 'Unexpected output dimensions ' + info.size.join('x'));
      assert(Math.abs(info.size[0] / info.size[1] - width / height) < .003);
    }
    if (!preset) {
      assert.equal(info.mode.tier, tuning.tier ?? 0);
      assert.equal(info.mode.fx, tuning.tier === 1 ? 'cheap' : 'full');
    }
    assert(info.mode.hdr && info.picks > 0, key + ' renderer unavailable');
    const scene = JSON.parse(readFileSync(join(site, 'assets', key, 'scene.json'), 'utf8'));
    if (!preset || preset === 'ultra') {
      const required = new Set(Object.entries(scene.tex_stream ?? {}).filter(([name]) => !name.endsWith('.start')).map(([, [id]]) => 'stream-' + id + '.ktx2'));
      assert.deepEqual([...required].filter((file) => !streams.has(file)), [], key + ' missing textures');
    }
    assert.deepEqual(failures, []);
    const result = await capture(page, scene);
    assert.deepEqual(failures, []);
    return { ...result, moving, renderer: { ...info, textures: streams.size } };
  } finally {
    await page.close();
  }
}

export async function sweep(page, key, out, moving, quick) {
  const duration = moving ? 20 : 24, frames = quick ? 8 : fps * duration;
  const fov = moving ? rooms[key].fov : key === 'experience' ? 66 : 60;
  const path = moving ? orbit : turn, folder = moving ? 'orbits' : 'tours';
  const poses = Array.from({ length: frames }, (_, i) => path(key, i / frames));
  const video = join(out, folder, key + '.mp4');
  const hashes = new Set(), cards = [];
  const base = await page.evaluate(({ fov, pose }) => {
    const l = window.__station.debug, cam = l.camera;
    cam.aspect = 16 / 9;
    cam.fov = fov;
    cam.up.set(0, 1, 0);
    cam.updateProjectionMatrix();
    const start = Math.ceil(performance.now() / 1000) + 1;
    for (let i = 4; i > 0; i--) l.lightFrame(pose.eye, pose.at, start - i / 30);
    return start;
  }, { fov, pose: poses[0] });
  async function* capture() {
    for (let i = 0; i < frames; i += 4) {
      const batch = await page.evaluate(({ poses, time, step }) => {
        const l = window.__station.debug, gl = l.renderer.getContext();
        return poses.map(({ eye, at }, j) => {
          l.lightFrame(eye, at, time + j * step);
          if (gl.isContextLost() || gl.getError() || !Number.isFinite(l.camera.matrixWorld.determinant())) throw Error('Invalid WebGL frame');
          return l.renderer.domElement.toDataURL('image/jpeg', .975).split(',')[1];
        });
      }, { poses: poses.slice(i, i + 4), time: base + i * duration / frames, step: duration / frames });
      for (const [j, data] of batch.entries()) {
        const n = i + j, bytes = Buffer.from(data, 'base64'), hash = inspectFrame(bytes);
        assert(!hashes.has(hash), key + ' repeated frame ' + n);
        hashes.add(hash);
        if (n % (frames / 8) === 0) {
          const angle = n * 360 / frames;
          const file = 'frames/' + key + (moving ? '-orbit-' : '-') + angle + '.jpg';
          writeFileSync(join(out, file), bytes);
          cards.push({ angle, file, sha256: hash });
        }
        yield bytes;
      }
      if ((i + batch.length) % 120 === 0) console.log(key, folder, i + batch.length, '/', frames);
    }
  }
  if (quick) {
    for await (const frame of capture()) assert(frame.length > 0);
  } else await encode(video, capture());
  assert.equal(hashes.size, frames);
  assert.equal(cards.length, 8);
  writeFileSync(join(out, folder, key + '.sha256'), [...hashes].join('\n') + '\n');
  return { fov, frames, cards, movie: quick ? null : inspectMovie(video, frames) };
}
