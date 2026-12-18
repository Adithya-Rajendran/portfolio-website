// End-to-end spec of the Library's drone: it brings a chosen volume, changes it for another and docks again
// @ts-nocheck
import { attachErrorCollector } from '../fixtures/events.ts';
import { viewPath } from '../helpers/browser.ts';
import { expect, measured as test } from '../fixtures/site.ts';
import { ORIGIN } from '../helpers/kit.ts';

test.use({ viewport: { width: 1600, height: 900 } });

test("drone: the Library's drone brings a volume, changes it and docks", async ({ context: ctx, profile }) => {
  test.skip(profile.name !== 'desktop', 'the errand of the drone runs once, on the desktop');
  test.setTimeout(600_000);
  const p = await ctx.newPage(), errors = [];
  attachErrorCollector(p, errors);
  await p.goto(viewPath(`${ORIGIN}/blog/`)); await p.waitForFunction(() => window.__lobby?.ready() >= 1, null, { timeout: 120000 }); await p.waitForTimeout(1500);
  const i = await p.evaluate(() => { const L = window.__lobby, i = L.picks.findIndex((q) => q.options); L.setFocus(L.picks[i]); return i; });
  console.log('terminal is pick', i, 'buttons', await p.$$eval('#ways button', (bs) => bs.map((x) => x.textContent)));
  const N = await p.evaluate(() => window.__lobby.volumes().length);
  expect(N, `the catalogue lists ${N} volumes`).toBeGreaterThanOrEqual(4);
  expect(await p.locator('#ways [data-option]').count()).toBe(N);
  await p.evaluate(() => { const root = window.__lobby.scene.getObjectByName('Catalogue drone'), dock = root.position.clone(), books = [];
    root.traverse((o) => { if (typeof o.userData.open === 'function') books.push(o); }); if (books.length !== window.__lobby.volumes().length) throw new Error(`Expected one bound volume per catalogue entry, found ${books.length}`);
    window.__volumeState = () => { const visible = books.filter((o) => o.visible); let pages = 0; root.traverseVisible((o) => { if (o.morphTargetInfluences?.[0] > 0.97) pages++; });
      return { volume: visible.length === 1 ? books.indexOf(visible[0]) : -1, count: visible.length, pages, dockError: root.position.distanceTo(dock) }; }; });
  const delivered = (k) => p.waitForFunction((which) => { const s = window.__volumeState(); return s.volume === which && s.count === 1 && s.pages === 2; }, k, { timeout: 90000 });
  await p.waitForTimeout(2500);
  await p.click('#ways [data-option="1"]');
  const now = () => p.evaluate(async () => (window.__modules?.kit.uTime ?? window.__qaClock()).value);
  const t0 = await now();
  for (const s of [1.0, 2.0]) await p.waitForFunction(async ([t0, s]) => (window.__modules?.kit.uTime ?? window.__qaClock()).value - t0 >= s, [t0, s], { timeout: 90000, polling: 100 });
  await delivered(1); console.log('Presented 02', ((await now()) - t0).toFixed(2), 's of the station', await p.evaluate(() => window.__volumeState()));
  const selected = p.locator('#ways.chosen [data-option="1"][aria-current]');
  await expect(selected).toBeVisible();
  await selected.click();
  const replacement = p.locator('#ways [data-option="3"]');
  await expect(replacement).toBeVisible();
  await replacement.click();
  await delivered(3); console.log('Replaced with 04', await p.evaluate(() => window.__volumeState()));
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => { const s = window.__volumeState(); return s.count === 0 && s.dockError < 0.006 && document.querySelector('#inspectbar').hidden; }, null, { timeout: 90000 });
  console.log('Back at cradle', await p.evaluate(() => window.__volumeState()));
  expect(errors).toEqual([]);
});
