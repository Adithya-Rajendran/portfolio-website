// Visitor camera movements, frame timing, graphics settings and half-speed playback files.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ROOM_PATH, roomURL } from '../docker/roompath.mjs';
import { streamAbort } from '../docker/reqfail.mjs';
import { encode, fps, inspectFrame } from './media.mjs';

export async function cameraMotion(browser, origin, out, keys) {
  const width = 1280, height = 720;
  mkdirSync(out, { recursive: true });
  for (const key of keys) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    const frames = [], samples = [], errors = [], failed = [];
    let start, last, received = 0, gap = 0;
    try {
      page.setDefaultTimeout(60_000);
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
      await page.mouse.move(width / 2, height * .36);
      await page.waitForTimeout(1000);
      await page.screencast.start({
        size: { width, height }, fps: fps * 2, quality: 96,
        onFrame({ data, timestamp }) {
          const now = timestamp / 1000;
          if (start === undefined) start = last = now;
          if (now < last || now - start > 35) return;
          gap = Math.max(gap, now - last);
          last = now;
          received++;
          const index = Math.round((now - start) * fps * 2);
          while (frames.length < index) frames.push(frames.at(-1));
          frames[index] = data;
        },
      });
      const time = performance.now();
      let next = 0;
      while (true) {
        const t = (performance.now() - time) / 1000;
        if (t >= 6.4) break;
        const a = Math.PI * 2 * t / 6.4;
        const x = width * (.5 + .416 * Math.sin(a));
        const y = height * (.36 + .2 * Math.sin(2 * a) + .25 * (1 - Math.cos(a)) / 2);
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
      const report = { key, width, height, received, gap, frames: frames.length, fps, rate: .5, samples, errors, failed };
      writeFileSync(join(out, key + '.json'), JSON.stringify(report, null, 2));
      console.log(key, received, frames.length, gap.toFixed(3), samples[0]?.size, errors, failed);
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
