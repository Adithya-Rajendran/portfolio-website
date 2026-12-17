// Browser checks of the Atrium hologram, the doors and the numbered tour with the pointer, keys and touch.
import { openDirectory, expectClearTargets, pressMarker, setLabels, viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, loadJson, test } from '../fixtures/site.ts';

type Pick = { door?: { label: string } };

test('the Lobby doors cover every destination and the top left logo returns from each room', async ({ page, profile, siteData }) => {
  test.setTimeout(420_000);
  const errors = attachErrorCollector(page);
  const arrive = async (id: string) => {
    await page.waitForFunction((r) => window.__lobby?.mode().room === r && window.__lobby.ready() >= 1
      && window.__station?.wideAtRest.get() && !!document.querySelector('#loader.done'), id, { timeout: 120_000 });
    await expect(page).toHaveURL(viewPath(siteData.content.rooms[id].path!));
  };
  await page.goto(viewPath('/'));
  await arrive('lobby');
  const start = await page.evaluate(() => performance.timeOrigin);
  const signs = page.locator('.picks [data-pin="name"] [data-kind="door"] .point-name, .picks .door-links a');
  const destinations = [['About', 'about'], ['Experience', 'experience'], ['Contact', 'comms'], ['Projects', 'projects'], ['Writing', 'writing']];
  for (const [label, room] of destinations) {
    await expect(signs).toHaveCount(5);
    await pressMarker(signs.filter({ hasText: label }), profile.phone);
    await arrive(room);
    const home = page.locator('#hud .brand');
    await expect(home).toHaveAccessibleName(/Lobby/);
    if (profile.phone) await home.tap(); else await home.click();
    await arrive('lobby');
    await expect(page.locator('#hud nav [aria-current="page"]')).toHaveAttribute('data-room', 'lobby');
  }
  await setLabels(page, false);
  await expect(page.locator('.picks .door-links a:visible')).toHaveCount(0);
  const directory = await openDirectory(page, 'All rooms', profile.phone);
  const list = directory.locator('.cabins a:not(.here)');
  await expect(list).toHaveCount(5);
  await list.filter({ hasText: 'Experience' }).click();
  await arrive('experience');
  await page.goBack();
  await arrive('lobby');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(start);
  expect(errors).toEqual([]);
});

test('doors and tour: Hub lift stops, a return door, a destination marker and a tour', async ({ context, profile, siteData }) => {
  test.skip(profile.name !== 'desktop', 'the pointer on the doors and the tour run on the desktop');
  test.setTimeout(600_000);
  const p = await context.newPage();
  const errors = attachErrorCollector(p);
  const arrive = async (id: string) => {
    await p.waitForFunction((r) => window.__lobby?.mode().room === r && window.__lobby.ready() >= 1
      && window.__station?.wideAtRest.get() && !!document.querySelector('#loader.done'), id, { timeout: 120_000 });
  };
  const clickDoor = async (label: string) => {
    const i: number = await p.evaluate((l) => window.__lobby.picks.findIndex((q: Pick) => q.door?.label === l), label);
    let x = 0, y = 0;
    expect(i, `the current room has the door ${label}`).toBeGreaterThanOrEqual(0);
    for (let n = 0; n < 4; n++) {
      [x, y] = await p.evaluate((k) => {
        const room = window.__lobby;
        const mesh = room.picks[k].mesh;
        const point = mesh.getWorldPosition(mesh.position.clone());
        if (room.mode().room === 'projects') { point.x += .077; point.y += 1.76; }
        const v = point.project(room.camera);
        return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
      }, i);
      await p.mouse.move(x, y);
      await p.waitForTimeout(1_200);
    }
    const cursor = await p.evaluate(() => document.getElementById('scene')!.style.cursor);
    await p.mouse.click(x, y);
    return cursor;
  };
  await p.goto(viewPath('/?shot=hero'));
  await arrive('lobby');
  const doors = await p.evaluate(() => window.__lobby.picks.filter((q: Pick) => q.door).map((q: Pick) => q.door!.label));
  expect(doors.sort()).toEqual(['HUB LIFT', 'LAB ROUTE']);
  await setLabels(p, false);
  const liftCursor = await clickDoor('HUB LIFT');
  expect(liftCursor, 'the pointer on a door shows a pointer cursor').toBe('pointer');
  await expect.poll(() => p.evaluate(() => window.__station?.focused.get()?.name), { message: 'a click on the Hub lift door focuses it' }).toBe('HUB LIFT');
  await p.click('#ways .stops'); await p.waitForSelector('#ways [role="menu"]');
  const stops = await p.evaluate(() => [...document.querySelectorAll('#ways [role="menuitem"]')].map((e) => [e.getAttribute('data-to'), e.getAttribute('aria-disabled') === 'true']));
  expect(stops.filter(([, disabled]) => !disabled).map(([id]) => id)).toEqual(['projects', 'writing', 'about', 'experience', 'comms']);
  expect(await p.evaluate(() => window.__lobby.mode().room), 'opening the stops does not leave the Atrium').toBe('lobby');
  await p.click('#ways [role="menuitem"][data-to="experience"]'); await arrive('experience');
  expect(new URL(p.url()).pathname, 'the stop NAVIGATION leads to its address').toBe('/experience/');
  await clickDoor('ATRIUM');
  await arrive('lobby');
  expect(new URL(p.url()).pathname).toBe('/');
  await setLabels(p, true);
  const marker = p.locator('.picks [data-pin="name"] [data-kind="door"] .point-name');
  await expect(marker).toHaveText(['About', 'Projects']);
  await pressMarker(marker.filter({ hasText: 'Projects' }));
  await expect(p).toHaveURL(/\/portfolio\//);
  await arrive('projects');
  expect(new URL(p.url()).pathname).toBe('/portfolio/');
  const exhibits = siteData.content.rooms.projects.exhibits.map((slug) => siteData.projects.find((project) => project.slug === slug)!);
  expect(exhibits).toHaveLength(5);
  expect(exhibits.every(Boolean)).toBe(true);
  const count = p.locator('#count');
  const title = p.locator('#named > span');
  const next = p.getByRole('button', { name: 'Next room stop', exact: true });
  for (const [i, project] of exhibits.entries()) {
    if (i < 2) await p.keyboard.press('ArrowRight');
    else await next.click();
    await expect(count).toHaveText(`${i + 1} / 5`);
    await expect(title).toHaveText(project.title);
    await expect(p.locator('#enter')).toHaveAccessibleName('Read project');
  }
  await next.click();
  await expect(count).toHaveText('1 / 5');
  await expect(title).toHaveText(exhibits[0].title);
  await p.getByRole('button', { name: 'Previous room stop', exact: true }).click();
  await expect(count).toHaveText('5 / 5');
  await expect(title).toHaveText(exhibits[4].title);
  await p.keyboard.press('Escape');
  await arrive('projects');
  await setLabels(p, false);
  await clickDoor('ATRIUM');
  await expect(p).toHaveURL(viewPath('/?shot=hero'));
  await arrive('lobby');
  expect(errors).toEqual([]);
});

type StationStudy = {
  inputs: {
    orbit: { altitudeKm: number };
    spin: { radius: number; rpm: number; rotors: Array<{ id: string; locations: string[] }> };
    habitat: { crew: number };
  };
  geometry: { rimDiameter: number };
  rotation: { floorG: number };
};

test('the Atrium hologram shows the published measurements and leads to the plans and the other rooms', async ({ page, request, siteData, profile }, info) => {
  test.setTimeout(360_000);
  const long = { timeout: 120_000 };
  const errors = attachErrorCollector(page);
  const study = await loadJson<StationStudy>(request, '/station/model.json');
  const { spin, orbit, habitat } = study.inputs;
  const { phone } = profile;
  const data = page.locator('.station-data');
  const modules = page.locator('.station-stops');
  const plans = page.locator('#ways .plans');
  const frame = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  await page.goto(viewPath('/'));
  await page.waitForFunction(() => window.__lobby?.ready() === 1 && !!document.querySelector('#loader.done'), undefined, long);
  const targets = await page.evaluate(() => window.__station!.picks.get().map((p) => [p.name, p.surface ?? p.kind]));
  expect(targets).toHaveLength(3);
  expect(targets).toEqual(expect.arrayContaining([['STATION DESIGN', 'projection'], ['HUB LIFT', 'door'], ['LAB ROUTE', 'door']]));
  await expect(page.locator('[data-slot="scene-picks"] button')).toHaveCount(3, long);
  const marker = page.locator('.picks [data-pin="name"] .point-name').filter({ hasText: 'Station design' });
  await expect(marker).toBeVisible(long);
  await expect(data).toBeHidden();
  await expect(modules).toBeHidden();
  await pressMarker(marker, phone);
  await expect(page.locator('#named > span')).toHaveText('Arcadia Station');
  await expect(data).toHaveAccessibleName('Station design');
  await expect(data).toHaveCSS('opacity', '1');
  await expect(plans).toHaveAttribute('href', '/station/');
  await expect(plans).toHaveAccessibleName(/plans/i);
  await expect(page.locator('#enter')).toHaveAccessibleName('Read project');
  await page.waitForFunction(() => !window.__station?.gliding.get(), undefined, long);
  const facts = async () => {
    const labels = ['Floor radius', 'Spin rate', 'Gravity'];
    const values = [`${spin.radius} m`, `±${spin.rpm} rpm`, `${study.rotation.floorG.toFixed(2)} g`];
    await expect(data).toBeInViewport({ ratio: .99 });
    await expect(data.locator('dt:visible')).toHaveText(phone ? labels : ['Orbit height', 'Ring diameter', ...labels, 'Crew']);
    await expect(data.locator('dd:visible')).toHaveText(phone ? values :
      [`${orbit.altitudeKm} km`, `${study.geometry.rimDiameter} m`, ...values, String(habitat.crew)]);
    await expectClearTargets(page.locator('#inspectbar button:visible, #inspectbar .plans:visible, .station-stops a:visible'));
  };
  await facts();
  await frame('Station design');
  const stops = spin.rotors.flatMap((rotor) => rotor.locations.map((room, i) => ({
    room, code: rotor.id + String(i + 1).padStart(2, '0'), path: viewPath(siteData.content.rooms[room].path!),
  })));
  const destination = stops.find((stop) => stop.room === 'experience')!;
  if (phone) {
    await expect(modules).toBeHidden();
    for (const [width, height] of [[320, 568], [568, 320], [844, 390], [profile.width, profile.height]]) {
      await page.setViewportSize({ width, height });
      await facts();
      await frame(`Station design ${width} x ${height}`);
    }
    await page.getByRole('button', { name: 'Rooms', exact: true }).tap(long);
    const menu = page.locator('#directory');
    await expect(menu).toBeVisible();
    await expect(menu.locator('.cabins a b')).toHaveText(stops.map((stop) => stop.code));
    await menu.locator(`a[href="${destination.path}"]`).tap(long);
  } else {
    await expect(modules).toHaveAccessibleName('Visit a module');
    await expect(modules.locator('[aria-current="location"]')).toContainText('Lobby');
    await expect(modules.locator('b')).toHaveText(stops.map((stop) => stop.code));
    const links = await modules.locator('a').evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')));
    expect(links).toEqual(stops.filter((stop) => stop.room !== 'lobby').map((stop) => stop.path));
    if (profile.still) {
      await plans.press('Enter');
      await expect(page).toHaveURL('/station/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arcadia Station');
      expect(errors).toEqual([]);
      return;
    }
    await modules.locator(`a[href="${destination.path}"]`).click(long);
  }
  await expect(page).toHaveURL(destination.path, long);
  await page.waitForFunction(() => window.__lobby?.mode().room === 'experience' && window.__lobby.ready() >= 1, undefined, long);
  await expect(data).toBeHidden();
  await expect(modules).toBeHidden();
  await expect(plans).toBeHidden();
  expect(errors).toEqual([]);
});
