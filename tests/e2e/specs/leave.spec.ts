// End-to-end spec of a room change while the old room's picks are still called: focus, step and read during the change
import { viewPath } from '../helpers/browser.ts';
import type { Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const settled = (page: Page, id: string) =>
  page.waitForFunction(
    (r) => (window as any).__lobby?.mode().room === r && !!document.querySelector('#loader.done'),
    id,
    { timeout: 150_000, polling: 250 },
  );

test.describe('leave: calls on the old room during a room change', () => {
  test.beforeEach(({ profile }) => {
    test.skip(profile.name !== 'desktop', 'the engine is the same in every profile');
  });

  test('a lobby pick focused, stepped and read while the station goes to About leaves no error and no stale focus', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto(viewPath('/?shot=hero&rollat=20'));
    await settled(page, 'lobby');
    const old = await page.evaluate(() => (window as any).__station.picks.get()[0]?.id as string);
    expect(old).toBeTruthy();
    await page.evaluate((id) => {
      const s = (window as any).__station;
      (window as any).__lobby.enter('about');
      setTimeout(() => s.focus(id, { travel: false }), 200);
      setTimeout(() => s.step(1), 300);
      setTimeout(() => s.read(id), 400);
    }, old);
    await page.waitForFunction(() => (window as any).__station.room.get().id === null, null, { timeout: 20_000, polling: 20 });
    const during = await page.evaluate((id) => {
      const s = (window as any).__station;
      s.focus(id, { travel: false });
      s.step(1);
      return { focused: s.focused.get()?.pick ?? null, read: s.read(id) };
    }, old);
    expect(during).toEqual({ focused: null, read: false });
    await settled(page, 'about');
    await page.waitForTimeout(1000);
    const after = await page.evaluate(() => {
      const s = (window as any).__station, f = s.focused.get();
      return {
        status: s.room.get().status,
        failed: document.querySelector('#loader')?.getAttribute('data-failed') ?? null,
        stale: !!f && !s.picks.get().some((p: { id: string }) => p.id === f.pick),
      };
    });
    expect(after).toEqual({ status: 'ready', failed: null, stale: false });
    expect(errors).toEqual([]);
  });
});
