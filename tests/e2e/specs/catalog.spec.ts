// Tests for direct project experiments, the Back button and the reading position in both views.
import type { Locator } from '@playwright/test';
import { viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const long = { timeout: 120_000 };
test.use({ actionTimeout: process.env.SOFT === '1' ? 120_000 : 45_000 });
const demos = [
  ['robot-scene-memory', 'Find the clock', '#clock-test'],
  ['driving-detection-evaluation', 'Flip the result', '#experiment'],
  ['local-coding-agent-benchmarks', 'Compare runs', '#experiment'],
  ['homelab', 'Boot the lab', '#experiment'],
  ['personal-website', 'Test gravity', '#experiment'],
] as const;

for (const station of [false, true]) {
  test('Back restores the projects list after a demo in the ' + (station ? 'station' : 'page'), async ({ page, profile, siteData }) => {
    test.setTimeout(560_000);
    const errors = attachErrorCollector(page);
    const press = (link: Locator) => profile.phone ? link.tap() : link.press('Enter');
    const list = viewPath('/portfolio/', { view: station ? '3d' : 'read' });
    await page.goto(list);
    if (station) {
      await page.waitForFunction(() => window.__lobby?.ready() === 1 && !!document.querySelector('#loader.done'), undefined, long);
      const show = page.locator('.hero .cta');
      await expect(show).toBeVisible(long);
      if (profile.phone) await show.tap(); else await show.click();
    }
    const pane = page.locator(station ? '#reader.open .reader-scroll' : 'html');
    const root = page.locator(station ? '#reader.open .post-list' : '#page .post-list');
    const top = () => pane.evaluate((el) => el.scrollTop);
    await expect(root.locator('.project-demo a')).toHaveCount(demos.length, long);
    for (const [slug, action, dialog] of demos) {
      const project = siteData.projects.find((p) => p.slug === slug)!;
      const url = '/portfolio/?view=3d&model=' + slug;
      const launch = root.getByRole('link', { name: action + ' in 3D' });
      await expect(launch).toHaveAttribute('href', url + '&try=1');
      await expect(root.locator('li > a[href="' + project.url + '"]')).toHaveText(project.title);
      if (!station && slug !== 'local-coding-agent-benchmarks') continue;
      await launch.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(launch).toBeInViewport({ ratio: 1 });
      const before = await top();
      await press(launch);
      await expect(page.locator(dialog)).toBeVisible(long);
      await expect(page).toHaveURL(url);
      await expect(page.locator('#named > span')).toHaveText(project.title);
      await expect(page.locator('#reader')).toBeHidden(long);
      await page.goBack();
      await expect(page).toHaveURL(list);
      await expect(launch).toBeVisible(long);
      await expect(launch).toBeInViewport({ ratio: 1, ...long });
      if (station || !profile.phone) await expect(launch).toBeFocused(long);
      await expect.poll(top, long).toBeCloseTo(before, 0);
    }
    expect(errors).toEqual([]);
  });
}
