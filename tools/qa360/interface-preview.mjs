// Offline image validation, viewport navigation and slider checks.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function verifyGallery(browser, out, report) {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (!['file:', 'data:'].includes(new URL(request.url()).protocol)) errors.push('Remote dependency');
  });
  const useProfile = async profile => {
    if (report.profiles.length > 3) {
      const selector = page.getByRole('combobox', { name: 'Viewport size' });
      await selector.selectOption(profile.id);
      assert.equal(await selector.inputValue(), profile.id);
    } else await page.locator('[data-id="' + profile.id + '"]').click();
    await page.waitForFunction(id => location.hash.startsWith('#' + id + '/'), profile.id);
  };
  const fits = async () => {
    const frame = await page.locator('#frame').boundingBox();
    const { width, height } = page.viewportSize();
    assert(frame && Math.min(frame.width, frame.height) > 80 && frame.x >= -1 && frame.y >= -1);
    assert(frame.x + frame.width <= width + 1 && frame.y + frame.height <= height + 1);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight));
  };
  try {
    await page.goto(pathToFileURL(join(out, 'index.html')).href);
    assert.deepEqual(errors, []);
    const before = page.locator('#before'), after = page.locator('#after');
    for (const profile of report.profiles) {
      await useProfile(profile);
      const items = report.views.filter(view => view.profile === profile.id);
      assert.equal(await page.locator('#views button').count(), items.length);
      const first = items.find(view => view.before) ?? items[0];
      await page.locator('[data-key="' + first.key + '"]').click();
      await fits();
      if (first.before) {
        await page.locator('[data-mode=old]').click();
        assert(await before.isVisible() && !await after.isVisible());
        await page.locator('[data-mode=split]').click();
        await page.locator('#split').press('End');
        assert.equal(await page.locator('#split').inputValue(), '100');
        assert(await before.isVisible() && await after.isVisible());
        await page.locator('[data-mode=new]').click();
      }
      await page.keyboard.press('ArrowRight');
      assert.notEqual(await page.locator('#choose').inputValue(), first.key);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#choose').inputValue(), first.key);
      await page.evaluate(async id => {
        const { profiles, views } = window.gallery;
        const { width, height } = profiles.find(item => item.id === id);
        for (const view of views.filter(item => item.profile === id)) {
          for (const file of [view.file, view.before].filter(Boolean)) {
            const img = new Image();
            img.src = file;
            await img.decode();
            if (img.naturalWidth !== width || img.naturalHeight !== height) throw Error(file);
          }
        }
      }, profile.id);
    }
    for (const [width, height] of [[1280, 720], [390, 844], [320, 568], [568, 320]]) {
      await page.setViewportSize({ width, height });
      for (const profile of report.profiles) {
        await useProfile(profile);
        await fits();
      }
    }
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
