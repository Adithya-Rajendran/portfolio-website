// Local build server, room QA, camera captures and review output.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { GPU_ARGS } from '../../tests/e2e/helpers/browser.ts';
import { options, prepare, site, usage } from './config.mjs';
import { withRoom, sweep } from './capture.mjs';
import { assemble, checkEncoder, fps } from './media.mjs';
import { panorama } from './panorama.mjs';
import { clearance, rooms } from './paths.mjs';
import { verifyViewer } from './preview.mjs';

async function review({ keys, gpu, screen, graphics, quick, motion, stability, presets, bearings, rotation, holograms, interface: ui, profiles, compare, out: parent }) {
  assert(existsSync(join(site, 'index.html')), 'Build the site with pnpm build first');
  for (const key of keys) assert(existsSync(join(site, 'assets', key, 'scene.json')), 'Missing built assets for ' + key);
  if (!quick && !ui && !stability && !presets) checkEncoder();
  const out = prepare(parent, ui ? ['screens'] : motion || stability || presets ? [] : undefined);
  const width = quick ? 960 : 1920, height = quick ? 540 : 1080;
  const size = quick ? 720 : 1800, overscan = size * 1.2;
  const results = { quick, width, height, fps: quick ? null : fps, rooms: [], failures: [] };
  console.log('Writing', out);
  process.env.SITE_DIR = site;
  process.env.ASSETS = join(site, 'assets');
  process.env.PORT = '0';
  const { server } = await import('../../tests/e2e/serve.mjs');
  let browser;
  try {
    if (!server.listening) await once(server, 'listening');
    const address = server.address();
    const origin = `http://${address.address}:${address.port}`;
    const args = [...GPU_ARGS];
    if (gpu === 'high') args.push('--force-high-performance-gpu');
    if (stability || presets) args.push('--js-flags=--random-seed=360');
    browser = await chromium.launch({ headless: true, args });
    if (ui) {
      const { reviewInterface } = await import('./interface.mjs');
      await reviewInterface(browser, origin, out, { profiles, compare });
      console.log('Review', join(out, 'index.html'));
      return;
    }
    if (stability || presets) {
      const { stability: measure } = await import('./stability.mjs');
      await measure(browser, origin, out, keys, compare, { bearings, rotation, presets, screen });
      console.log('Lighting measurements', join(out, presets ? 'presets.json' : 'stability.json'));
      if (presets) console.log('Compare', join(out, 'index.html'));
      return;
    }
    if (motion) {
      const { cameraMotion } = await import('./motion.mjs');
      await cameraMotion(browser, origin, out, keys, graphics);
      console.log('Half-speed clips and camera traces', out);
      return;
    }
    if (holograms) {
      const { walkthrough } = await import('./walkthrough.mjs');
      const video = await walkthrough(browser, origin, out);
      writeFileSync(join(out, 'results.json'), JSON.stringify(video, null, 2) + '\n');
      console.log('Review', join(out, video.file));
      return;
    }
    for (const key of keys) {
      try {
        const track = await clearance(key, site);
        if (existsSync(join(site, 'assets', key, 'mobile.glb'))) track.mobile = await clearance(key, site, true);
        console.log(key, track.metres.toFixed(3), 'm clearance', track.mobile ? track.mobile.metres.toFixed(3) + ' m mobile' : '');
        const cube = await withRoom(browser, origin, key, overscan, overscan, (page) => panorama(page, key, out, size));
        const wide = await withRoom(browser, origin, key, width, height, async (page) => ({
          turn: await sweep(page, key, out, false, quick),
          orbit: await sweep(page, key, out, true, quick),
        }));
        const { name, pitch } = rooms[key];
        results.rooms.push({ key, name, pitch, track, cube, ...wide });
        console.log(key, 'verified', wide.turn.frames + wide.orbit.frames, 'frames and six cube faces');
      } catch (error) {
        results.failures.push(key);
        console.error(key, error);
        process.exitCode = 1;
      }
      writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2) + '\n');
    }
    if (results.failures.length) return;
    if (!quick) results.film = assemble(out, results.rooms);
    writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2) + '\n');
    writeFileSync(join(out, 'results.js'), 'window.review = ' + JSON.stringify(results) + ';\n');
    for (const file of ['index.html', 'viewer.css', 'viewer.js']) {
      copyFileSync(new URL('./viewer/' + file, import.meta.url), join(out, file));
    }
    await verifyViewer(browser, out, results);
    console.log('Review', join(out, 'index.html'));
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}

const config = options(process.argv.slice(2));
if (config.help) console.log(usage);
else await review(config);
