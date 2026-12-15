// End-to-end spec of the waits of a room change: shader builds that never end or that fail still let the room become ready
import { viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

test.describe('waits: a room change does not hang on its shader builds', () => {
  test.beforeEach(({ profile }) => {
    test.skip(profile.name !== 'desktop', 'the engine is the same in every profile');
  });

  for (const kind of ['never', 'reject'] as const) {
    test('shader builds that ' + (kind === 'never' ? 'never end' : 'fail') + ' still let About become ready', async ({ page }) => {
      test.setTimeout(240_000);
      const errors = attachErrorCollector(page);
      await page.goto(viewPath('/?shot=hero&rollat=20'));
      await page.waitForFunction(() => (window as any).__lobby?.mode().room === 'lobby' && !!document.querySelector('#loader.done'), null, { timeout: 150_000, polling: 250 });
      await page.evaluate((k) => {
        const r = (window as any).__lobby.renderer;
        r.compileAsync = k === 'never' ? () => new Promise(() => {}) : () => Promise.reject(new Error('the context is lost'));
        (window as any).__lobby.enter('about');
      }, kind);
      await page.waitForFunction(() => (window as any).__station.room.get().id === null, null, { timeout: 20_000, polling: 20 });
      await page.waitForFunction(() => {
        const l = (window as any).__lobby;
        return l.mode().room === 'about' && l.ready() > 0 && !!document.querySelector('#loader.done') && (window as any).__station.room.get().status === 'ready';
      }, null, { timeout: 120_000, polling: 100 });
      expect(errors).toEqual([]);
    });
  }
});
