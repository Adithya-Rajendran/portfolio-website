// Round trips from the in-station reader to the active project model or experiment and back.
import type { Locator } from '@playwright/test';
import { pressMarker, viewPath } from '../helpers/browser.ts';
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

test('Project room restores the room on Forward and returns to the right control on Back', async ({ page, profile, siteData }) => {
  test.setTimeout(300_000);
  const errors = attachErrorCollector(page);
  const article = siteData.projects.find((p) => p.slug === 'driving-detection-evaluation')!;
  const activate = (el: Locator) => profile.phone ? el.tap() : el.press('Enter');
  const pane = page.locator('#reader.open .reader-scroll');
  const link = page.locator('#reader.open').getByRole('link', { name: 'Project room' });
  const study = page.locator('#reader.open .reader-study');
  const marker = page.locator('.picks [data-pin="name"] .point-name').filter({ hasText: 'Detection' });
  const bay = async () => {
    await expect(page).toHaveURL('/portfolio/');
    await expect(page.locator('#reader')).toBeHidden(long);
    await expect(page.locator('#experiment')).toBeHidden(long);
    await expect(marker).toBeVisible(long);
    await page.waitForFunction(() => window.__station?.focused.get() === null && !window.__station.gliding.get(), undefined, long);
  };
  await page.goto(article.url);
  await expect(page.locator('#loader.done')).toBeAttached(long);
  await expect(link).toBeVisible(long);
  const initial = await pane.evaluate((el) => { el.scrollTop = 590; return { top: el.scrollTop, count: history.length }; });
  expect(initial.top).toBeGreaterThan(250);
  for (const experiment of [false, true]) {
    if (experiment) {
      await activate(study);
      await activate(page.locator('#experiment[open]').getByRole('button', { name: 'Project room' }));
    } else await activate(link);
    await bay();
    expect(await page.evaluate(() => history.length)).toBe(initial.count + 1);
    await page.goBack();
    await expect(page).toHaveURL(article.url);
    await expect(experiment ? study : link).toBeFocused(long);
    await expect.poll(() => pane.evaluate((el) => el.scrollTop), long).toBeCloseTo(initial.top, 0);
    await page.goForward();
    await bay();
    if (!experiment) {
      await page.goBack();
      await expect(link).toBeFocused(long);
    }
  }
  await pressMarker(marker, profile.phone);
  await expect(page.locator('#named > span')).toHaveText(article.title, long);
  await activate(page.locator('#enter'));
  await expect(link).toBeVisible(long);
  await page.goBack();
  await expect(page).toHaveURL('/portfolio/');
  await expect(page.locator('#reader')).toBeHidden(long);
  await expect(page.locator('#named > span')).toHaveText(article.title, long);
  expect(errors).toEqual([]);
});

test('All projects opens the full catalogue and Back restores each reading place', async ({ page, profile, siteData }) => {
  test.setTimeout(300_000);
  const errors = attachErrorCollector(page);
  const activate = (el: Locator) => profile.phone ? el.tap() : el.press('Enter');
  const first = siteData.projects.find((p) => p.slug === 'driving-detection-evaluation')!;
  const next = siteData.projects.find((p) => p.slug === 'homelab')!;
  const catalogue = '/portfolio/#project-list';
  const reader = page.locator('#reader.open');
  const all = reader.getByRole('link', { name: 'All projects', exact: true });
  const list = reader.locator('.post-list');
  const pane = reader.locator('.reader-scroll');
  const project = list.locator('a[href="' + next.url + '"]');
  await page.goto(first.url);
  await expect(page.locator('#loader.done')).toBeAttached(long);
  await expect(all).toBeVisible(long);
  await expect(all).toHaveAttribute('href', catalogue);
  const original = await pane.evaluate((el) => { el.scrollTop = 510; return { top: el.scrollTop, start: performance.timeOrigin }; });
  expect(original.top).toBeGreaterThan(250);
  await activate(all);
  const fullList = async () => {
    await expect(page).toHaveURL(catalogue, long);
    await expect(list.locator('#project-list')).toHaveText('Projects', long);
    await expect(all).toHaveCount(0);
    const links = await list.locator('ol li > a').evaluateAll((items) => items.map((el) => el.getAttribute('href')).sort());
    expect(links).toEqual(siteData.projects.map((p) => p.url).sort());
  };
  await fullList();
  await project.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const top = await pane.evaluate((el) => el.scrollTop);
  await activate(project);
  await expect(reader.locator('h1')).toHaveText(next.title, long);
  await expect(page).toHaveURL(next.url);
  await page.goBack();
  await fullList();
  await expect(project).toBeFocused(long);
  await expect.poll(() => pane.evaluate((el) => el.scrollTop), long).toBeCloseTo(top, 0);
  await page.goBack();
  await expect(page).toHaveURL(first.url);
  await expect(all).toBeFocused(long);
  await expect.poll(() => pane.evaluate((el) => el.scrollTop), long).toBeCloseTo(original.top, 0);
  for (let visit = 0; visit < 2; visit++) {
    await page.goForward();
    await fullList();
    await expect(project).toBeFocused(long);
    await expect.poll(() => pane.evaluate((el) => el.scrollTop), long).toBeCloseTo(top, 0);
    if (visit === 0) {
      await page.goBack();
      await expect(all).toBeFocused(long);
      await expect.poll(() => pane.evaluate((el) => el.scrollTop), long).toBeCloseTo(original.top, 0);
    }
  }
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(original.start);
  await page.reload();
  await fullList();
  await activate(reader.getByRole('link', { name: 'Project room' }));
  await expect(reader).toBeHidden(long);
  await expect(page).toHaveURL('/portfolio/');
  await expect(page.locator('#hud .hero .cta')).toBeVisible(long);
  expect(errors).toEqual([]);
});
