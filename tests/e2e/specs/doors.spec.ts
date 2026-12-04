// End-to-end spec of the doors of the Atrium pressed with the pointer, and of the tour stepped with the keys and the bar
// @ts-nocheck
import { expect, test } from '../fixtures/site.ts';
import { ORIGIN } from '../helpers/kit.ts';

test('doors and tour: a door with stops, a door that leads through, and the steps of the tour', async ({ context, profile }) => {
  test.skip(profile.name !== 'desktop', 'the pointer on the doors and the tour run on the desktop');
  test.setTimeout(600_000);
  const p = await context.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const arrive = async (id) => { await p.waitForFunction((r) => window.__lobby?.mode().room === r && window.__lobby.ready() >= 1, id, { timeout: 120000 }); await p.waitForTimeout(1500); };
  const clickDoor = async (label) => {
    let x, y; const i = await p.evaluate((l) => window.__lobby.picks.findIndex((q) => q.door?.label === l), label);
    expect(i, `the Atrium has the door ${label}`).toBeGreaterThanOrEqual(0);
    for (let n = 0; n < 4; n++) {
      [x, y] = await p.evaluate((k) => { const L = window.__lobby, m = L.picks[k].mesh, v = m.getWorldPosition(m.position.clone()).project(L.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, i);
      await p.mouse.move(x, y); await p.waitForTimeout(1200);
    }
    const cursor = await p.evaluate(() => document.getElementById('scene').style.cursor);
    await p.mouse.click(x, y); await p.waitForTimeout(2600);
    return cursor;
  };
  await p.goto(`${ORIGIN}/?shot=hero`); await arrive('lobby');
  const labels = await p.evaluate(() => window.__lobby.picks.map((q) => q.door?.label || 'hologram'));
  expect(labels).toEqual(expect.arrayContaining(['RING LINE', 'LOUNGE']));
  const ringCursor = await clickDoor('RING LINE');
  expect(ringCursor, 'the pointer on a door shows a pointer cursor').toBe('pointer');
  expect(await p.evaluate(() => window.__station.focused.get()?.name), 'a click on the Ring Line door focuses it').toBe('RING LINE');
  await p.click('#ways .stops'); await p.waitForSelector('#ways [role="menu"]');
  const stops = await p.evaluate(() => [...document.querySelectorAll('#ways [role="menuitem"]')].map((e) => [e.getAttribute('data-to'), e.getAttribute('aria-disabled') === 'true']));
  expect(stops.length, 'the Ring Line offers its stops').toBeGreaterThan(1);
  expect(await p.evaluate(() => window.__lobby.mode().room), 'opening the stops does not leave the Atrium').toBe('lobby');
  await p.click('#ways [role="menuitem"][data-to="experience"]'); await arrive('experience');
  expect(new URL(p.url()).pathname, 'the stop NAVIGATION leads to its address').toBe('/experience/');
  await p.evaluate(() => window.__lobby.enter('lobby')); await arrive('lobby');
  await clickDoor('LOUNGE'); await arrive('about');
  expect(new URL(p.url()).pathname, 'the Lounge door leads straight through').toBe('/about/');
  await p.goto(`${ORIGIN}/portfolio/?shot=hero`); await arrive('projects');
  await p.evaluate(() => { const l = window.__lobby; l.setFocus(l.picks[0]); });
  const count = () => p.evaluate(() => document.getElementById('count').textContent.trim());
  await p.waitForFunction(() => /^\d+ \/ \d+$/.test(document.getElementById('count')?.textContent.trim() ?? ''), null, { timeout: 30000 });
  const seen = [await count()];
  for (let i = 1; i <= 2; i++) {
    if (i % 2) await p.keyboard.press('ArrowRight'); else await p.click('#next');
    await p.waitForFunction((t) => document.getElementById('count').textContent.trim() !== t, seen[seen.length - 1], { timeout: 30000 });
    await p.waitForTimeout(500); seen.push(await count());
  }
  const n = +seen[0].split(' / ')[1];
  expect(seen.map((s) => +s.split(' / ')[0]), 'Right and NEXT each take the tour one step on').toEqual([1, 2, 3].map((k) => ((+seen[0].split(' / ')[0] - 1 + k - 1) % n) + 1));
  expect(errors).toEqual([]);
});
