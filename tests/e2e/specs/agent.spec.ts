// End-to-end spec of the agent bridge: reading, inspecting, choosing a volume, moving between rooms, a refused step, and the switch.
import { attachErrorCollector, expect, test, ROOM_OF } from '../fixtures/site.ts';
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

  const picks = await page.evaluate(() => (window as any).__station.picks.get().map((p: any) => ({ id: p.id, name: p.name, verb: p.verb, kind: p.kind })));
  const snap = await page.evaluate(() => (window as any).stationAgent.snapshot());
  const rooms = snap.find((c: any) => c.component === 'station');
  expect(rooms, 'the snapshot has the rooms').toMatchObject({ value: ROOM_OF['/blog/'], actions: ['enter', 'close'] });
  await expect(page.getByRole('group', { name: 'Rooms', exact: true }), 'the element of the bridge has no name and no role').toHaveCount(0);
  expect(await page.getByRole('navigation', { name: 'Rooms', exact: true }).count(), 'one nav of the rooms at most').toBeLessThanOrEqual(1);
  expect(rooms.items.map((i: any) => i.value)).toEqual(expect.arrayContaining(Object.values(ROOM_OF)));
  const things = snap.find((c: any) => c.component === 'scene-picks');
  expect(things, 'the snapshot has the things of the room').toMatchObject({ label: 'Room things' });
  expect(things.actions).toEqual(expect.arrayContaining(['inspect', 'read']));
  const names = picks.map((p: any) => ({ value: p.id, label: (p.kind === 'terminal' ? 'All notes · ' : p.name === 'ATRIUM' ? 'Lobby · ' : '') + p.name + ': ' + p.verb }));
  expect(things.items).toEqual(names);
  const buttons = page.locator('[data-slot="scene-picks"] button');
  expect(await buttons.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))).toEqual(names.map((p: any) => p.label));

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

test('an agent enters the Atrium using the same room name as the station navigation', async ({ context, siteData }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const station = await openRoom(context, '/blog/', errors);
  const page = station.page;
  expect(await station.until(() => !!(window as any).stationAgent, undefined, 30_000)).toBe(true);
  const rooms = await page.evaluate(() => (window as any).stationAgent.snapshot().find((c: any) => c.component === 'station')?.items);
  expect(rooms).toEqual(Object.entries(siteData.content.rooms).map(([value, room]) => ({ value, label: room.nav })));
  const moved = await act(page, [{ ref: 'station', action: 'enter', args: [siteData.content.rooms.lobby.nav] }]);
  expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
  expect(await station.inRoom('lobby'), 'the agent moves to the lobby').toBe(true);
  expect(new URL(page.url()).pathname).toBe('/');
  expect(new URL(page.url()).searchParams.get('view')).toBe('3d');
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

test('the station and its bridge stay when the tool interface of the browser gives no promise', async ({ context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the bridge does not depend on the viewport');
  test.setTimeout(300_000);
  await context.addInitScript(() => Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool() {} } }));
  const errors: string[] = [];
  const station = await openRoom(context, '/contact/', errors);
  const page = station.page;
  expect(await station.until(() => !!(window as any).stationAgent, undefined, 30_000), 'the bridge loads after the room is ready').toBe(true);
  const moved = await act(page, [{ ref: 'station', action: 'enter', args: ['about'] }]);
  expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
  expect(await station.inRoom('about'), 'the agent moves to the next room').toBe(true);
  await expect(page.locator('#loader')).not.toHaveAttribute('data-failed');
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

test('read-only portfolio tools search, read and replay the published experiments without entering a room', async ({ page, request, siteData, profile }) => {
  test.skip(profile.name !== 'desktop', 'the document registry is independent of viewport size');
  const errors = attachErrorCollector(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.addInitScript(() => {
    const tools = new Map();
    Reflect.set(window, '__registry', tools);
    Object.defineProperty(document, 'modelContext', { configurable: true, value: {
      registerTool(tool: { name: string }, { signal }: { signal: AbortSignal }) {
        tools.set(tool.name, tool);
        signal.addEventListener('abort', () => tools.delete(tool.name));
      },
    } });
  });
  const article = siteData.posts[0];
  const address = article.url + '?view=read';
  await page.goto(address);
  await page.waitForFunction(() => Reflect.get(window, '__registry').size === 7);
  expect(requests).not.toContain('/pages.json');
  const exhibits = siteData.content.rooms.projects.exhibits;
  const data = await page.evaluate(async ({ author, exhibits }) => {
    const tools = Reflect.get(window, '__registry');
    const search = tools.get('search_portfolio'), read = tools.get('read_portfolio_page');
    const [current, clock, detector, bench, cloud, stationResult] = await Promise.all([
      read.execute({}),
      tools.get('inspect_clock_view').execute({ cameraPercent: 50 }),
      tools.get('compare_detector_settings').execute({ nms: 'multi' }),
      tools.get('query_coding_benchmarks').execute({ minFixes: 13 }),
      tools.get('simulate_homelab').execute({ sequence: ['3 Pis', 'Juju', 'OpenStack'] }),
      tools.get('calculate_station').execute({ extraKW: 100, wingOut: true }),
    ]);
    const entries = (await search.execute({})).results;
    const paths = entries.map(({ path }: { path: string }) => path);
    const station = (await search.execute({ query: 'Arcadia Station' })).results[0];
    const plans = await read.execute({ path: station.path });
    const results = (await search.execute({ query: 'KITTI' })).results;
    const project = await read.execute({ path: results[0].url });
    const cv = (await search.execute({ query: author + ' CV' })).results[0];
    const drawings = (await search.execute({ query: 'station blueprints' })).results[0];
    const sheet = await read.execute({ path: '/station/index.html#ar-202' });
    const models = await Promise.all(exhibits.map((slug) => read.execute({ path: '/portfolio/?view=3d&model=' + slug })));
    const original = await read.execute({ path: current.path + 'index.md' });
    const missing = await read.execute({ path: '/missing/' });
    return {
      current, paths, station, plans, project, missing, cv, drawings, sheet, models, original,
      clock, detector, bench, cloud, stationResult, annotations: [...tools.values()].map((tool) => tool.annotations),
    };
  }, { author: siteData.profile.name, exhibits });
  expect(data.current).toMatchObject({ path: article.url, title: article.title });
  expect(data.current.markdown).toContain('[Original page](' + data.current.url + ')');
  const expected = [...Object.keys(ROOM_OF), '/station/', ...siteData.posts.map((p) => p.url), ...siteData.projects.map((p) => p.url)];
  expect(data.paths.sort()).toEqual(expected.sort());
  expect(data.station).toMatchObject({ path: '/station/', title: 'Arcadia Station', kind: 'page' });
  expect(data.station.excerpt).toContain('Arcadia Station');
  expect(data.plans.markdown).toContain(data.plans.experiment.scope);
  expect(data.plans.experiment.scope).toContain('independent design study');
  expect(data.clock).toMatchObject({ evidence: 'simulation', visiblePercent: 51 });
  expect(data.detector).toMatchObject({ evidence: 'measurement', vsNmsFreeAP: .9 });
  expect(data.bench.results.map((row: { fixes: number }) => row.fixes)).toEqual([13, 13]);
  expect(data.cloud).toMatchObject({ evidence: 'simulation', online: 7 });
  expect(data.stationResult).toMatchObject(data.plans.experiment.wingLossExample);
  expect(data.stationResult.limits.orbitEnergy.delta).toBeLessThan(0);
  for (const file of ['arcadia-a.pdf', 'arcadia-a-cad.zip', 'model.json', 'clearances.json'])
    expect(data.plans.markdown).toContain('/station/' + file);
  expect(data.project).toMatchObject({ path: '/portfolio/driving-detection-evaluation/', kind: 'project' });
  expect(data.project.markdown).toContain('KITTI');
  expect(data.cv.path).toBe('/contact/');
  expect(data.drawings.path).toBe('/station/');
  expect(data.sheet).toEqual(data.plans);
  expect(data.original).toEqual(data.current);
  for (const [index, slug] of exhibits.entries()) {
    const project = siteData.projects.find((p) => p.slug === slug)!;
    const model = data.models[index];
    expect(model).toMatchObject({ path: project.url, title: project.title, kind: 'project' });
    const source = await request.get(project.url + 'index.md');
    expect(source.status()).toBe(200);
    expect(model.markdown, slug).toBe(await source.text());
  }
  expect(data.missing.error).toBeTruthy();
  for (const annotation of data.annotations) expect(annotation).toMatchObject({ readOnlyHint: true, untrustedContentHint: true });
  expect(requests.filter((path) => path === '/pages.json')).toHaveLength(1);
  expect(requests.filter((path) => path.startsWith('/assets/') || path.endsWith('/index.md'))).toEqual([]);
  await expect(page.locator('#page h1')).toHaveText(article.title);
  await expect(page).toHaveURL(address);
  expect(errors).toEqual([]);
});
