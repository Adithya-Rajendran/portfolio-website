// Local graphics comparison files and browser checks.
import assert from 'node:assert/strict';
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rooms } from './paths.mjs';

export async function comparison(browser, out, keys, data) {
  const names = Object.fromEntries(keys.map((key) => [key, rooms[key].name]));
  for (const file of ['index.html', 'compare.css', 'compare.js']) {
    copyFileSync(join(import.meta.dirname, 'presets', file), join(out, file));
  }
  writeFileSync(join(out, 'presets.js'), 'window.presets=' + JSON.stringify({ names, data }) + ';\n');
  const page = await browser.newPage({ viewport: { width: 1220, height: 960 } });
  const failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
  try {
    const first = keys.includes('writing') ? 'writing' : keys[0];
    await page.goto(pathToFileURL(join(out, 'index.html')).href + '#' + first);
    assert.equal(await page.inputValue('#room'), first);
    for (const key of keys) {
      await page.selectOption('#room', key);
      for (const choice of ['economy', 'balanced', 'ultra']) {
        await page.selectOption('#left', choice);
        const size = await page.evaluate(async () => {
          const photos = [...document.images];
          await Promise.all(photos.map((el) => el.decode()));
          if (photos[0].src === photos[1].src) throw Error('Repeated preset');
          return [photos[1].naturalWidth, photos[1].naturalHeight];
        });
        const sample = data[key + '-' + choice];
        assert.deepEqual(size, sample.renderer.size);
        const rows = await page.locator('tbody').innerText();
        assert(rows.includes(sample.moving.frames.p95.toFixed(2) + ' ms'));
        if (sample.moving.gpu) assert(rows.includes(sample.moving.gpu.median.toFixed(2) + ' ms'));
        assert.equal(await page.locator('#rotation-note').isVisible(), !!sample.rotation);
        if (sample.rotation) {
          assert(rows.includes(sample.rotation.spikePixels.toLocaleString('en-US')));
          assert(rows.includes(sample.rotation.rms.toFixed(2)));
        }
      }
    }
    for (const width of [1220, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.locator('#split').press('ArrowRight');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(await page.inputValue('#split'), '530');
    assert.deepEqual(failures, []);
  } finally {
    await page.close();
  }
}
