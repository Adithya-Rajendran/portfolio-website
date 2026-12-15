// Round trips from the in-station reader to the active project model or experiment and back.
import type { Locator } from '@playwright/test';
import { viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const long = { timeout: 120_000 };
test.use({ actionTimeout: process.env.SOFT === '1' ? 120_000 : 45_000 });

for (const [slug, action, dialog] of [
  ['robot-scene-memory', 'Find the clock', '#clock-test'],
  ['homelab', 'Boot the lab', '#experiment'],
] as const) {
  test('the reader opens ' + action + ' and Back restores the article', async ({ page, profile, siteData }, info) => {
    test.setTimeout(450_000);
    const project = siteData.projects.find((p) => p.slug === slug)!;
    const errors = attachErrorCollector(page);
    const room = slug === 'homelab' ? '/blog/dgx-spark-unified-memory-oom-hardening/' : project.url;
    const activate = (el: Locator) => profile.phone ? el.tap() : el.press('Enter');
    const link = page.locator('#reader.open .reader-study');
    const pane = page.locator('#reader.open .reader-scroll');
    const toProject = page.locator('#reader.open .post-projects a[href="' + project.url + '"]');
    await page.goto(viewPath(room));
    await expect(page.locator('#reader.open')).toBeVisible(long);
    if (room !== project.url) {
      await expect(page.locator('.reader-study')).toHaveCount(0);
      await toProject.scrollIntoViewIfNeeded();
      await activate(toProject);
    }
    await expect(link).toBeVisible(long);
    await expect(link).toHaveAccessibleName(action + ' in 3D');
    await expect(link).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#reader h1')).toHaveText(project.title, long);
    await expect(page).toHaveURL(viewPath(project.url));
    const before = await pane.evaluate((el) => {
      el.scrollTop = Math.min(380, el.scrollHeight / 2);
      return { top: el.scrollTop, entries: history.length };
    });
    expect(before.top).toBeGreaterThan(0);
    await info.attach('Project reader', { body: await page.screenshot(), contentType: 'image/png' });
    await activate(link);
    await expect(page.locator(dialog)).toBeVisible(long);
    await expect(page).toHaveURL('/portfolio/?view=3d&model=' + slug);
    await expect(page.locator('#named > span')).toHaveText(project.title);
    await expect(page.locator('#reader')).toBeHidden(long);
    expect(await page.evaluate(() => history.length)).toBe(before.entries + 1);
    await page.goBack();
    await expect(page.locator(dialog)).toBeHidden(long);
    await expect(page).toHaveURL(viewPath(project.url));
    await expect(link).toBeVisible(long);
    await expect(link).toBeFocused(long);
    await expect.poll(() => pane.evaluate((el) => el.scrollTop), long).toBeCloseTo(before.top, 0);
    if (room !== project.url) {
      await page.goBack();
      await expect(page).toHaveURL(viewPath(room));
      await expect(toProject).toBeFocused(long);
      await expect(toProject).toBeInViewport();
    }
    expect(errors).toEqual([]);
  });
}
