// The Library's field notes on the loading picture and the direct link to each article.
import { expect, test } from '../fixtures/site.ts';
import { expectClearTargets, pressMarker, viewPath } from '../helpers/browser.ts';

test('a field note shows its own title, summary and reading time before the Library arrives', async ({ page, profile, siteData }, info) => {
  const phone = profile.phone;
  const sizes = phone ? [[320, 568], [568, 320]] : [[profile.width, profile.height]];
  const requested: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/article.json') || path.startsWith('/blog/media/') || /^\/app\/(Reader|views)-/.test(path)) requested.push(path);
  });
  await page.route('**/assets/writing/**', () => {});
  await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
  await page.goto(viewPath('/blog/'), { waitUntil: 'domcontentloaded' });
  const guide = page.locator('#transit');
  const pins = guide.getByRole('navigation', { name: 'Explore this room' });
  const detail = guide.locator('.arrival-selection');
  const back = detail.getByRole('button', { name: /Back/ });
  const read = detail.getByRole('link', { name: /Read note/ });
  const marker = (slug: string) => pins.locator(`button[data-target="${slug}"]`);
  const notes = siteData.posts.slice(0, 4);
  await expect(guide.locator('picture[data-ready]')).toHaveCSS('opacity', '1');
  await expect(pins).toBeVisible();
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await expectClearTargets(pins.locator('.point-name'));
    for (const post of notes) {
      const pin = marker(post.slug);
      if (profile.still) await pin.press('Enter');
      else await pressMarker(pin.locator('.point-name'), phone);
      const source = page.locator('#page .post-list li').filter({ has: page.locator(`a[href="${post.url}"]`) });
      const meta = (await source.locator('.post-meta').textContent())!.trim();
      await expect(detail.getByRole('heading', { name: post.title, exact: true })).toBeVisible();
      await expect(detail.locator('.arrival-finding')).toHaveText(post.description);
      await expect(detail.locator('.arrival-meta')).toHaveText(meta);
      await expect(read).toHaveAttribute('href', viewPath(post.url, { view: 'read' }));
      await expect(back).toBeFocused();
      await expectClearTargets(detail.locator('button, a'));
      const bounds = await detail.evaluate((root) => {
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const text = root.querySelector<HTMLElement>('.arrival-abstract')!;
        const controls = [...root.querySelectorAll('button, a')];
        return {
          belowHeader: text.getBoundingClientRect().top > Math.max(box('#leave').bottom, box('#transit .destination').bottom),
          aboveLoader: box('.arrival-actions').bottom < box('#loader .label').top,
          fits: text.scrollHeight <= text.clientHeight + 1 && text.scrollWidth <= text.clientWidth + 1,
          touch: controls.every((el) => el.getBoundingClientRect().height >= 44),
        };
      });
      expect(bounds, post.slug + ' at ' + width + ' × ' + height).toEqual({ belowHeader: true, aboveLoader: true, fits: true, touch: true });
      if (post === notes[0]) await info.attach('Field note at ' + width + ' × ' + height, { body: await page.screenshot(), contentType: 'image/png' });
      if (phone) await back.tap();
      else {
        await page.keyboard.press('Tab');
        await expect(read).toBeFocused();
        await page.keyboard.press('Escape');
      }
      await expect(pin).toBeFocused();
      await expect(detail).toBeHidden();
    }
  }
  await marker('CATALOGUE').press('Enter');
  await expect(detail.locator('.arrival-subject')).toHaveText('All notes');
  await expect(detail.locator('.arrival-finding')).toHaveCount(0);
  await expect(detail.getByRole('link', { name: /All notes/ })).toHaveAttribute('href', viewPath('/blog/', { view: 'read' }));
  await page.keyboard.press('Escape');
  await pressMarker(marker(notes[0].slug).locator('.point-name'), phone);
  await expect(page.locator('#loader')).not.toHaveClass(/done/);
  expect(requested).toEqual([]);
  if (phone) await read.tap(); else await read.click();
  await expect(page).toHaveURL(viewPath(notes[0].url, { view: 'read' }));
  await expect(page.locator('#page article h1')).toHaveText(notes[0].title);
});
