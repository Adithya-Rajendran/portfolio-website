// End-to-end spec that loads the Atrium and checks a WebGL frame in each browser engine
import { viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

test.use({ viewport: { width: 960, height: 540 } });

test('view: an explicit Atrium link renders a wide WebGL frame across browser engines', async ({ page }, testInfo) => {
  test.setTimeout(360_000);
  const errors = attachErrorCollector(page);
  const lite = testInfo.project.name === 'smoke-firefox' ? '/?tier=1&scale=0.5' : '/';
  await page.goto(viewPath(lite), { waitUntil: 'load', timeout: 60_000 });

  const t0 = Date.now();
  let state: {
    lobby: boolean;
    intro: number;
    mode: unknown;
    label: string | null;
    pct: string | null;
    loaderDone: boolean;
  } | null = null;

  while (Date.now() - t0 < 300_000) {
    state = await page.evaluate(() => ({
      lobby: !!(window as any).__lobby,
      intro: (window as any).__lobby ? (window as any).__lobby.ready() : -1,
      mode: (window as any).__lobby?.mode(),
      label: document.querySelector('#loader .label')?.textContent ?? null,
      pct: document.getElementById('pct')?.textContent ?? null,
      loaderDone: document.getElementById('loader')?.classList.contains('done') ?? false,
    }));
    if (state.intro >= 1) break;
    await page.waitForTimeout(3000);
  }

  await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}.png`), timeout: 120_000 });

  expect(state?.intro ?? -1, `WebGL scene reached ready() >= 1 (${JSON.stringify(state)})`).toBeGreaterThanOrEqual(1);
  await expect(page.locator('#hud button[data-view="0"]')).toHaveAttribute('aria-pressed', 'true');
  expect(state?.mode).toMatchObject({ room: 'lobby' });
  expect(errors, `errors in ${testInfo.project.name}`).toEqual([]);
});
