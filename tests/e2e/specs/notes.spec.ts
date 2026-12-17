// Library catalogue, index loading, viewport changes and article navigation.
import { expect, test } from '../fixtures/site.ts';
import { expectClearTargets, pressMarker, viewPath } from '../helpers/browser.ts';

test('the catalogue fills in on the first picture and opens a note without waiting for the room', async ({ page, profile, siteData }, info) => {
  const phone = profile.phone;
  const sizes = phone ? [[320, 568], [568, 320], [390, 844]] : [[profile.width, profile.height]];
  const requested: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/article.json') || path.startsWith('/blog/media/')) requested.push(path);
  });
  const model = Promise.withResolvers<void>();
  const index = Promise.withResolvers<void>();
  await page.route('**/assets/writing/**', async (r) => { await model.promise; await r.continue().catch(() => {}); });
  await page.route('**/blog/index.json', async (r) => { await index.promise; await r.continue().catch(() => {}); });
  const guide = page.locator('#transit');
  const pins = guide.getByRole('navigation', { name: 'Explore this room' });
  const detail = guide.locator('.arrival-selection');
  const list = detail.getByRole('navigation', { name: 'Field notes' });
  const marker = pins.getByRole('button', { name: 'All notes' });
  const back = detail.getByRole('button', { name: /Back/ });
  try {
    await page.goto(viewPath('/blog/'), { waitUntil: 'domcontentloaded' });
    await expect(guide.locator('picture[data-ready]')).toHaveCSS('opacity', '1');
    await expect(pins.locator('[data-target]')).toHaveCount(1);
    await marker.press('Enter');
    await expect(list).toHaveAttribute('aria-busy', 'true');
    index.resolve();
    await expect(list.getByRole('link')).toHaveCount(siteData.posts.length);
    await expect(back).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(marker).toBeFocused();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      });
      await expectClearTargets(pins.locator('.point-name'));
      if (height > 500) {
        const shortcuts = pins.locator('.study-links a');
        await expect(shortcuts).toHaveCount(2);
        await expectClearTargets(shortcuts);
        await expect(shortcuts.first()).toHaveAttribute('href', '/blog/hidden-or-gone/');
        await expect(shortcuts.last()).toHaveAttribute('href', /\/blog\/my-homelab\//);
      }
      if (profile.still) await marker.press('Enter'); else await pressMarker(marker.locator('.point-name'), phone);
      await expect(detail.locator('.arrival-subject')).toHaveText('All notes');
      await expect(detail.getByRole('link', { name: /Reading list/ })).toHaveAttribute('href', viewPath('/blog/', { view: 'read' }));
      await expectClearTargets(detail.locator('.arrival-actions > *'));
      await expect(back).toBeFocused();
      for (const [i, post] of siteData.posts.entries()) {
        const link = list.getByRole('link').nth(i);
        await expect(link).toHaveAttribute('href', post.url);
        await expect(link).toContainText(post.title);
        await expect(link.locator('span')).toHaveText(post.minutes + ' min');
        await link.scrollIntoViewIfNeeded();
        await expect(link).toBeInViewport({ ratio: .96 });
        expect(await link.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const top = document.querySelector('#leave')!.getBoundingClientRect().bottom;
          const bottom = document.querySelector('.arrival-actions')!.getBoundingClientRect().top;
          const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return box.height >= 44 && box.top >= top && box.bottom <= bottom && el.contains(at) && el.scrollWidth <= el.clientWidth + 1;
        }), post.title + ' at ' + width + ' × ' + height).toBe(true);
      }
      await info.attach('Catalogue at ' + width + ' × ' + height, { body: await page.screenshot(), contentType: 'image/png' });
      if (phone) await back.tap(); else await page.keyboard.press('Escape');
      await expect(marker).toBeFocused();
    }
    expect(requested).toEqual([]);
    await marker.press('Enter');
    const note = siteData.posts[0];
    const first = list.getByRole('link').first();
    if (phone) await first.tap(); else await first.press('Enter');
    await expect(page).toHaveURL(viewPath(note.url));
    await expect(page.locator('#reader.open h1')).toHaveText(note.title);
    await expect(page.locator('#loader')).not.toHaveClass(/done/);
    model.resolve();
    await expect(page.locator('#loader')).toHaveClass(/done/, { timeout: 120_000 });
    await expect(page.locator('#reader.open h1')).toHaveText(note.title);
  } finally { model.resolve(); index.resolve(); }
});
