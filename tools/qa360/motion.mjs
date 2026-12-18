// Visitor camera movements, frame timing, graphics settings and half-speed playback files.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ROOM_PATH, roomURL } from '../docker/roompath.mjs';
import { streamAbort } from '../docker/reqfail.mjs';
import { cadence, cameraPoint, sweepSeconds } from './timing.mjs';
import { encode, fps, inspectFrame } from './media.mjs';

export async function cameraMotion(browser, origin, out, keys, choice = 'auto') {
  const width = 1280, height = 720;
  mkdirSync(out, { recursive: true });
  for (const key of keys) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    const frames = [], samples = [], errors = [], failed = [];
    try {
      page.setDefaultTimeout(60_000);
      if (choice !== 'auto') await page.addInitScript((value) => localStorage.setItem('arcadia.quality', value), choice);
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('requestfailed', (request) => {
        const url = new URL(request.url());
        if (url.origin === new URL(origin).origin && !streamAbort(request)) failed.push(url.pathname);
      });
      await page.goto(roomURL(new URL(ROOM_PATH[key], origin)), { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((id) => {
        const s = window.__station;
        return s?.room.get().id === id && s.wideAtRest.get() && s.debug.ready() === 1 &&
          document.querySelector('#loader.done') && s.debug.room.scene.userData.stream.settled();
      }, key);
      const quality = await page.evaluate(() => window.__station.debug.room.scene.userData.stream.state().quality);
      assert.equal(quality.choice, choice);
      await page.mouse.move(width / 2, height * .36);
      await page.waitForTimeout(1000);
      const captured = [];
      const clock = await page.evaluateHandle(() => {
        const times = [];
        const sample = (time) => {
          times.push(time);
          id = requestAnimationFrame(sample);
        };
        let id = requestAnimationFrame(sample);
        return () => { cancelAnimationFrame(id); return times; };
      });
      let start, last;
      await page.screencast.start({
        size: { width, height }, fps: fps * 2, quality: 96,
        onFrame({ data, timestamp }) {
          const now = timestamp / 1000;
          if (start === undefined) start = last = now;
          if (now < last || now - start > 35) return;
          last = now;
          captured.push(timestamp);
          const index = Math.round((now - start) * fps * 2);
          while (frames.length < index) frames.push(frames.at(-1));
          frames[index] = data;
        },
      });
      const time = performance.now();
      let next = 0;
      while (true) {
        const t = (performance.now() - time) / 1000;
        if (t >= sweepSeconds) break;
        const { x, y } = cameraPoint(t, width, height);
        await page.mouse.move(x, y);
        if (t >= next) {
          const view = await page.evaluate(() => {
            const d = window.__station.debug;
            return { ...d.mode(), eye: d.camera.position.toArray(), look: d.camera.quaternion.toArray(), temporal: !!d.post.temporal };
          });
          samples.push({ t, x, y, ...view });
          next += .2;
        }
        await delay(Math.max(0, 1000 / 65 - (performance.now() - time - t * 1000)));
      }
      await page.mouse.move(width / 2, height * .36);
      await page.waitForTimeout(1150);
      await page.screencast.stop();
      const animationMs = cadence(await clock.evaluate((finish) => finish()));
      await clock.dispose();
      const captureMs = cadence(captured), received = captured.length;
      assert(animationMs && captureMs, 'Missing camera timings');
      const gap = captureMs.max / 1000;
      const report = { key, width, height, quality, received, gap, frames: frames.length, fps, rate: .5,
        animationMs, captureMs, samples, errors, failed };
      writeFileSync(join(out, key + '.json'), JSON.stringify(report, null, 2));
      console.log(key, received, frames.length, gap.toFixed(3), 'animation max ms', animationMs.max, samples[0]?.size, errors, failed);
      assert(received > 50 && frames.length > 300 && samples.length >= 15, 'Incomplete camera recording');
      const first = samples[0].look;
      assert(samples.some(({ look }) => look.some((v, i) => Math.abs(v - first[i]) > .005)), 'Camera did not move');
      for (const frame of new Set(frames)) inspectFrame(frame);
      assert.deepEqual(errors, []);
      assert.deepEqual(failed, []);
    } finally {
      await page.close();
    }
    await encode(join(out, key + '-half.mp4'), frames);
  }
}
