// End-to-end spec of the agent bridge: an agent reads the room, inspects a thing, opens a reading, chooses a volume, moves between rooms and is refused, and the switch that keeps the bridge out
import { expect, test, ROOM_OF } from '../fixtures/site.ts';
import { StationPage } from '../pages/station.ts';

const BRIDGE = /\/app\/(Agent|agent)-[^/]*\.js$/;

type Act = { ok: boolean; error?: { step: number; message: string } };

async function openRoom(ctx: import('@playwright/test').BrowserContext, path: string, errors: string[], requests: string[] = []) {
  ctx.on('request', (r) => { requests.push(r.url()); });
  const station = await StationPage.open(ctx, path, ROOM_OF[path], errors);
  expect(await station.until(() => (window as any).__lobby.ready() >= 1 && (window as any).__station.picks.get().length > 0, undefined, 90_000), 'the room is ready and has things').toBe(true);
  return station;
}

const act = (page: import('@playwright/test').Page, steps: Array<{ ref: string; action: string; args?: unknown[] }>) =>
  page.evaluate((s) => (window as any).stationAgent.act({ steps: s }), steps) as Promise<Act>;

test('an agent reads the room, inspects a thing, opens a reading and closes it, and is refused a link that leaves the site', async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const requests: string[] = [];
  const station = await openRoom(context, '/blog/', errors, requests);
  const page = station.page;
  expect(await station.until(() => !!(window as any).stationAgent, undefined, 30_000), 'the bridge loads after the room is ready').toBe(true);
  expect(requests.some((u) => BRIDGE.test(u)), 'the bridge comes in its own file').toBe(true);

  const picks = await page.evaluate(() => (window as any).__station.picks.get().map((p: any) => ({ id: p.id, name: p.name, verb: p.verb, canRead: p.canRead })));
  const snap = await page.evaluate(() => (window as any).stationAgent.snapshot());
  const rooms = snap.find((c: any) => c.component === 'station');
  expect(rooms, 'the snapshot has the rooms').toMatchObject({ label: 'Rooms', value: ROOM_OF['/blog/'], actions: ['enter', 'close'] });
  expect(rooms.items.map((i: any) => i.value)).toEqual(expect.arrayContaining(Object.values(ROOM_OF)));
  const things = snap.find((c: any) => c.component === 'scene-picks');
  expect(things, 'the snapshot has the things of the room').toMatchObject({ label: 'Room things' });
  expect(things.actions).toEqual(expect.arrayContaining(['inspect', 'read']));
  expect(things.items).toEqual(picks.map((p: any) => ({ value: p.id, label: `${p.name}: ${p.verb}` })));

  const readable = picks.find((p: any) => p.canRead);
  expect(readable, 'the room has a thing that can be read').toBeTruthy();
  const seen = await act(page, [{ ref: 'Room things', action: 'inspect', args: [`${readable.name}: ${readable.verb}`] }]);
  expect(seen.ok, JSON.stringify(seen.error)).toBe(true);
  expect(await station.until((id) => (window as any).__station.focused.get()?.pick === id, readable.id, 30_000), 'inspect focuses the thing').toBe(true);

  const asked: string[] = [];
  page.on('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  const away = await act(page, [{ ref: 'Inspect controls', action: 'press', args: ['https://elsewhere.example/'] }]);
  expect(away.ok, 'a link that leaves the site is refused when the person says no').toBe(false);
  expect(away.error?.message, 'the agent is told why').toBeTruthy();
  expect(asked.join('\n'), 'a person is asked first').toContain('https://elsewhere.example/');
  expect(page.url()).toContain('/blog/');

  const opened = await act(page, [{ ref: 'Room things', action: 'read', args: [readable.id] }]);
  expect(opened.ok, JSON.stringify(opened.error)).toBe(true);
  expect(await station.until(() => (window as any).__station.reader.get().state === 'open', undefined, 60_000), 'read opens the reading').toBe(true);

  const shut = await act(page, [{ ref: 'Rooms', action: 'close' }]);
  expect(shut.ok, JSON.stringify(shut.error)).toBe(true);
  expect(await station.until(() => (window as any).__station.reader.get().state === 'closed', undefined, 30_000), 'close closes the reading').toBe(true);
  expect(errors).toEqual([]);
});

test('an agent chooses a volume and moves to another room', async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const station = await openRoom(context, '/blog/', errors);
  const page = station.page;
  expect(await station.until(() => !!(window as any).stationAgent, undefined, 30_000)).toBe(true);
  const picks = await page.evaluate(() => (window as any).__station.picks.get().filter((p: any) => p.kind !== 'door').map((p: any) => p.id));
  let options: Array<{ label: string }> | null = null;
  for (const id of picks) {
    const r = await act(page, [{ ref: 'Room things', action: 'inspect', args: [id] }]);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    await station.until((pick) => (window as any).__station.focused.get()?.pick === pick, id, 30_000);
    options = await page.evaluate(() => (window as any).__station.focused.get()?.options ?? null);
    if (options && options.length > 1) break;
  }
  expect(options && options.length > 1, 'the room has a list of volumes').toBe(true);
  expect(await station.until(() => !!document.querySelector('[role="listbox"]'), undefined, 30_000), 'the list of volumes shows').toBe(true);
  const before = await page.evaluate(() => (window as any).__station.focused.get().current);
  const want = before === 1 ? 0 : 1;
  const chose = await act(page, [{ ref: 'Catalogue volumes', action: 'setValue', args: [String(want)] }]);
  expect(chose.ok, JSON.stringify(chose.error)).toBe(true);
  expect(await station.until((n) => (window as any).__station.focused.get()?.current === n, want, 30_000), 'the volume is chosen').toBe(true);

  const moved = await act(page, [{ ref: 'Rooms', action: 'enter', args: ['HOME'] }]);
  expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
  expect(await station.inRoom('lobby'), 'the agent moves to the lobby').toBe(true);
  expect(new URL(page.url()).pathname).toBe('/');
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