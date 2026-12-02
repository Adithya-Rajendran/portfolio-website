// End-to-end spec of the agent bridge: reading, inspecting, choosing a volume, moving between rooms, a refused step, and the switch.
import { expect, test, ROOM_OF } from '../fixtures/site.ts';
import { StationPage } from '../pages/station.ts';

const BRIDGE = /\/app\/(Agent|agent)-[^/]*\.js$/;

type Act = { ok: boolean; error?: { step: number; message: string } };
type Steps = Array<{ ref: string; action: string; args?: unknown[] }>;

async function openRoom(ctx: import('@playwright/test').BrowserContext, path: string, errors: string[], requests: string[] = []) {
  ctx.on('request', (r) => { requests.push(r.url()); });
  const station = await StationPage.open(ctx, path, ROOM_OF[path], errors);
  expect(await station.until(() => (window as any).__lobby.ready() >= 1 && (window as any).__station.picks.get().length > 0, undefined, 90_000), 'the room is ready and has things').toBe(true);
  return station;
}

const act = (page: import('@playwright/test').Page, steps: Steps) =>
  page.evaluate((s) => (window as any).stationAgent.act({ steps: s }), steps) as Promise<Act>;

async function inspectList(station: StationPage): Promise<{ id: string; count: number }> {
  const page = station.page;
  const ids: string[] = await page.evaluate(() => (window as any).__station.picks.get().filter((p: any) => p.kind !== 'door').map((p: any) => p.id));
  for (const id of ids) {
    const r = await act(page, [{ ref: 'Room things', action: 'inspect', args: [id] }]);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    await station.until((pick) => (window as any).__station.focused.get()?.pick === pick, id, 30_000);
    const count: number = await page.evaluate(() => (window as any).__station.focused.get()?.options?.length ?? 0);
    if (count > 1) return { id, count };
  }
  return { id: '', count: 0 };
}

test('an agent reads the room, inspects the catalogue, chooses a volume, opens and closes the reading, and is refused a step that its rules do not allow', async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const requests: string[] = [];
  const station = await openRoom(context, '/blog/', errors, requests);
  const page = station.page;
  expect(await station.until(() => !!(window as any).stationAgent, undefined, 30_000), 'the bridge loads after the room is ready').toBe(true);
  expect(requests.some((u) => BRIDGE.test(u)), 'the bridge comes in its own file').toBe(true);

  const picks = await page.evaluate(() => (window as any).__station.picks.get().map((p: any) => ({ id: p.id, name: p.name, verb: p.verb })));
  const snap = await page.evaluate(() => (window as any).stationAgent.snapshot());
  const rooms = snap.find((c: any) => c.component === 'station');
  expect(rooms, 'the snapshot has the rooms').toMatchObject({ value: ROOM_OF['/blog/'], actions: ['enter', 'close'] });
  await expect(page.getByRole('group', { name: 'Rooms', exact: true }), 'the element of the bridge has no name and no role').toHaveCount(0);
  expect(await page.getByRole('navigation', { name: 'Rooms', exact: true }).count(), 'one nav of the rooms at most').toBeLessThanOrEqual(1);
  expect(rooms.items.map((i: any) => i.value)).toEqual(expect.arrayContaining(Object.values(ROOM_OF)));
  const things = snap.find((c: any) => c.component === 'scene-picks');
  expect(things, 'the snapshot has the things of the room').toMatchObject({ label: 'Room things' });
  expect(things.actions).toEqual(expect.arrayContaining(['inspect', 'read']));
  expect(things.items).toEqual(picks.map((p: any) => ({ value: p.id, label: `${p.name}: ${p.verb}` })));

  const list = await inspectList(station);
  expect(list.count, 'the room has a list of volumes').toBeGreaterThan(1);

  expect(await station.until(() => !!document.querySelector('[role="listbox"]'), undefined, 30_000), 'the list of volumes shows').toBe(true);
  const before = await page.evaluate(() => (window as any).__station.focused.get().current);
  const cleared = await act(page, [{ ref: 'Catalogue volumes', action: 'clear' }]);
  expect(cleared.ok, 'an action that the rules do not allow is refused').toBe(false);
  expect(cleared.error?.message, 'the agent is told that the page refused it').toContain('refused');
  expect(await page.evaluate(() => (window as any).__station.focused.get()?.current), 'the refused step changes nothing').toBe(before);
  const want = before === 1 ? 0 : 1;
  const chose = await act(page, [{ ref: 'Catalogue volumes', action: 'setValue', args: [String(want)] }]);
  expect(chose.ok, JSON.stringify(chose.error)).toBe(true);
  expect(await station.until((n) => (window as any).__station.focused.get()?.current === n, want, 30_000), 'the volume is chosen').toBe(true);
  expect(await station.until(() => (window as any).__station.focused.get()?.canRead === true, undefined, 30_000), 'the chosen volume can be read').toBe(true);

  const opened = await act(page, [{ ref: 'Room things', action: 'read', args: [list.id] }]);
  expect(opened.ok, JSON.stringify(opened.error)).toBe(true);
  expect(await station.until(() => (window as any).__station.reader.get().state === 'open', undefined, 60_000), 'read opens the reading').toBe(true);

  const shut = await act(page, [{ ref: 'station', action: 'close' }]);
  expect(shut.ok, JSON.stringify(shut.error)).toBe(true);
  expect(await station.until(() => (window as any).__station.reader.get().state === 'closed', undefined, 30_000), 'close closes the reading').toBe(true);
  expect(errors).toEqual([]);
});

test('an agent moves to another room', async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const station = await openRoom(context, '/blog/', errors);
  const page = station.page;
  expect(await station.until(() => !!(window as any).stationAgent, undefined, 30_000)).toBe(true);
  const moved = await act(page, [{ ref: 'station', action: 'enter', args: ['HOME'] }]);
  expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
  expect(await station.inRoom('lobby'), 'the agent moves to the lobby').toBe(true);
  expect(new URL(page.url()).pathname).toBe('/');
  expect(await station.until(() => (window as any).stationAgent.snapshot().find((c: any) => c.component === 'station')?.value === 'lobby', undefined, 30_000), 'the snapshot shows the new room').toBe(true);
  expect(errors).toEqual([]);
});

test('each link that leaves the site waits for a person', async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const station = await openRoom(context, '/contact/', errors);
  const page = station.page;
  expect(await station.until(() => !!(window as any).stationAgent, undefined, 30_000)).toBe(true);
  expect(await station.until(() => document.querySelectorAll('section#comms a').length === 3, undefined, 30_000), 'Contact has its links').toBe(true);
  const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => {
    const url = new URL(a.getAttribute('href')!, location.href);
    return { href: url.href, away: url.origin !== location.origin, marked: !!a.closest('[data-agent-confirm]') };
  }));
  expect(links.filter((l) => l.away).length, 'Contact has links that leave the site').toBeGreaterThan(0);
  expect(links.filter((l) => l.away && !l.marked), 'every link that leaves the site is marked for a person').toEqual([]);
  expect(links.filter((l) => !l.away && l.marked), 'no link of the site is marked').toEqual([]);
  expect(errors).toEqual([]);
});

test('with the switch off, none of the bridge loads', async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  await context.route('**/content.json', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    json.agent = { enabled: false };
    await route.fulfill({ response: res, json });
  });
  const errors: string[] = [];
  const requests: string[] = [];
  const station = await openRoom(context, '/', errors, requests);
  await station.page.waitForTimeout(6000);
  expect(requests.filter((u) => BRIDGE.test(u)), 'no file of the bridge is fetched').toEqual([]);
  expect(await station.page.evaluate(() => (window as any).stationAgent), 'no bridge is made').toBeUndefined();
  expect(await station.page.evaluate(() => document.querySelector('[data-agent-station]')), 'no element of the bridge').toBe(null);
  expect(errors).toEqual([]);
});
