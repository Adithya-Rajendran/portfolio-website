// Short project previews, portrait drawing links and compact room navigation.
import { expect, test } from '../fixtures/site.ts';
import { expectClearTargets, openDirectory, pressMarker, viewPath } from '../helpers/browser.ts';

test('project markers and shortcuts stay clear across the short screen breakpoints', async ({ page, profile }) => {
  const gate = Promise.withResolvers<void>();
  await page.route('**/assets/projects/**', async (route) => {
    await gate.promise;
    await route.continue().catch(() => {});
  });
  const pins = page.locator('#transit .arrival-pins');
  try {
    await page.goto(viewPath('/portfolio/'), { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#transit picture[data-ready]')).toHaveCSS('opacity', '1');
    await expect(pins.locator('.study-links a')).toHaveCount(2);
    for (const [width, height] of [[728, 548], [759, 558], [760, 558], [860, 527], [960, 540], [1024, 625]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      });
      await expectClearTargets(pins.locator('.point-name:visible, .study-links a:visible'));
    }
    await pressMarker(pins.locator('.point-name').filter({ hasText: 'Detection' }), profile.phone);
    const action = page.locator('#transit .arrival-selection .arrival-read');
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute('href', '/portfolio/driving-detection-evaluation/?view=read');
  } finally {
    gate.resolve();
  }
});

test('the drawing headings leave visible sheets reachable on a portrait tablet', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/station/#ar-202');
  const list = page.locator('.drawing-list');
  await expect(list.locator('[aria-current="true"]')).toHaveAttribute('data-code', '202');
  await list.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const targets = await list.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const blocked: string[] = [];
    let visible = 0;
    for (const link of el.querySelectorAll('a')) {
      const r = link.getBoundingClientRect();
      const y = r.top + r.height / 2;
      if (y < box.top + 1 || y > box.bottom - 1) continue;
      visible++;
      if (!link.contains(document.elementFromPoint(r.left + r.width / 2, y))) blocked.push(link.innerText);
    }
    return { visible, blocked };
  });
  expect(targets.visible).toBeGreaterThan(2);
  expect(targets.blocked).toEqual([]);
});

test('all six room links fit on a small phone without scrolling', async ({ page, profile }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(viewPath('/'));
  await expect(page.locator('#loader.done')).toBeAttached({ timeout: 120_000 });
  const menu = await openDirectory(page, 'All rooms', profile.phone);
  await expect(menu.locator('.holo-scroll')).toBeHidden();
  const links = menu.locator('.cabins a');
  await expect(links).toHaveCount(6);
  await expect.poll(() => links.evaluateAll((nodes) => Math.min(...nodes.map((el) => el.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
  await expectClearTargets(links);
  const tab = menu.getByRole('tab', { name: 'This room' });
  const top = await tab.evaluate((el) => el.getBoundingClientRect().top);
  const height = await menu.evaluate((el) => el.clientHeight);
  await openDirectory(page, 'This room', profile.phone);
  await expect.poll(() => menu.evaluate((el) => el.clientHeight)).toBeLessThan(height);
  expect(await tab.evaluate((el) => el.getBoundingClientRect().top)).toBeCloseTo(top, 0);
  await expectClearTargets(menu.locator('.objects button, .directory-links a'));
});
