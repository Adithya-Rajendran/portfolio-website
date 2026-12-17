// Offline room navigation, image decoding, keyboard controls and viewport checks.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function verifyViewer(browser, out, results) {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } });
  const failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
  page.on('request', (r) => {
    if (!['file:', 'data:'].includes(new URL(r.url()).protocol)) failures.push('External dependency');
  });
  const lens = page.locator('#lens');
  const open = (key) => page.waitForFunction((key) => {
    const faces = [...document.querySelectorAll('#world .face')];
    return document.querySelector('#busy').hidden && faces.length === 6 &&
      faces.every((face) => face.complete && face.naturalWidth && face.src.includes('/' + key + '-'));
  }, key, { timeout: 15_000 });
  try {
    await page.goto(pathToFileURL(join(out, 'index.html')).href);
    assert.equal(await page.locator('#tour').isVisible(), !results.quick);
    assert.equal(await page.locator('#rooms button').count(), results.rooms.length);
    for (const [i, room] of results.rooms.entries()) {
      if (i) await page.locator('#next').click();
      await open(room.key);
      assert.equal(await page.locator('#name').textContent(), room.name);
      const images = await page.locator('#stills img').evaluateAll(async (images) => {
        for (const image of images) image.loading = 'eager';
        await Promise.all(images.map((image) => image.decode()));
        return images.map((image) => [image.naturalWidth, image.naturalHeight]);
      });
      assert.equal(images.length, 16);
      for (const size of images) assert.deepEqual(size, [results.width, results.height]);
      await lens.press('Shift+ArrowRight');
      assert.equal(await page.locator('#degrees').textContent(), '045°');
      await lens.press('Home');
      assert.equal(await page.locator('#degrees').textContent(), '000°');
      for (const [width, height] of [[320, 568], [844, 390], [1280, 720]]) {
        await page.setViewportSize({ width, height });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(overflow <= 1, room.key + ' horizontal overflow at ' + width + 'px');
      }
    }
    if (results.rooms.length > 1) {
      await page.locator('#next').click();
      await open(results.rooms[0].key);
    }
    assert.deepEqual(failures, []);
  } finally { await page.close(); }
}
