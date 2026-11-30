// End-to-end spec of the page layer: no page layer without its switch, and the demo that sets the camera view behind it
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

async function ready(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => (window as any).__lobby?.mode().room === 'lobby' && !!document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
}

test.describe('page layer', () => {
  test('stays out of the page without a drawn region or the demo switch', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const scripts: string[] = [];
    page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(new URL(r.url()).pathname); });
    await page.goto('/');
    await ready(page);
    expect(await page.locator('#app').evaluate((el) => el.childElementCount)).toBe(0);
    expect(scripts.filter((p) => /\/(main|Demo)(-[\w-]+)?\.(js|tsx)$/.test(p) || p.includes('/src/app/main'))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('draws the demo behind ?ui=demo and sets the view that the visitor picks', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/?ui=demo');
    await ready(page);
    const group = page.locator('#app').getByRole('radiogroup', { name: 'Camera view' });
    await expect(group).toBeVisible();
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    await group.getByRole('radio', { name: 'CLOSE' }).click();
    await page.waitForFunction(() => (window as any).__station.view.get() === 'close');
    await expect(group.getByRole('radio', { name: 'CLOSE' })).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => (window as any).__station.setView('wide'));
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    expect(errors).toEqual([]);
  });
});
