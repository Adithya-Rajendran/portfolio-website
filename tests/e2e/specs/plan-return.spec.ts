// Return paths from the plan margins and direct visits to the guide.
import type { Page } from '@playwright/test';
import { openDirectory, viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

async function ready(page: Page) {
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done') && 'stationAgent' in window,
    undefined, { timeout: 120_000 });
}

async function margin(page: Page, touch: boolean) {
  const y = page.viewportSize()!.height / 3;
  if (touch) await page.touchscreen.tap(8, y);
  else await page.mouse.click(8, y);
}

test('the plans margin returns to the room selected in the directory', async ({ page, profile }) => {
  test.setTimeout(300_000);
  const errors = attachErrorCollector(page);
  const routes = profile.phone ? ['/blog/', '/contact/'] : profile.still ? ['/about/', '/experience/'] : ['/', '/portfolio/'];
  for (const path of routes) {
    const address = viewPath(path);
    await page.goto(address);
    await ready(page);
    const directory = await openDirectory(page, 'All rooms', profile.phone);
    const link = directory.getByRole('link', { name: 'Station plans' });
    if (profile.phone) await link.tap(); else await link.click();
    await expect(page.locator('#guide[data-return]')).toBeVisible();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(page).toHaveURL('/station/');
    await margin(page, profile.phone);
    await expect(page).toHaveURL(address);
    await ready(page);
  }
  expect(errors).toEqual([]);
});

test('the plan margin preserves a direct visit or a visit from a standard page', async ({ page, profile }) => {
  await page.goto('/station/');
  await margin(page, profile.phone);
  await expect(page).toHaveURL('/station/');
  await page.goto(viewPath('/blog/', { view: 'read' }));
  await page.locator('#pagenav summary').click();
  await page.locator('#pagenav').getByRole('link', { name: 'Station plans' }).click();
  const plans = viewPath('/station/', { view: 'read' });
  await expect(page).toHaveURL(plans);
  await expect(page.locator('#guide')).not.toHaveAttribute('data-return');
  await margin(page, profile.phone);
  await expect(page).toHaveURL(plans);
});
