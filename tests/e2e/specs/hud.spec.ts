// End-to-end spec of the words of the head-up display: the nav, the view control, the hero, the hint, and the names and verbs of the picks
import { openDirectory } from '../helpers/browser.ts';
import { expect, measured as test } from '../fixtures/site.ts';
import { StationPage } from '../pages/station.ts';

const ROOMS: Array<[string, string]> = [['lobby', '/'], ['about', '/about/'], ['projects', '/portfolio/'], ['experience', '/experience/'], ['writing', '/blog/'], ['comms', '/contact/']];

const hintShown = (st: StationPage) =>
  st.page.evaluate(() => {
    const e = document.querySelector<HTMLElement>('#hud .hint');
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    const t = (e.querySelector('.how') ?? e).textContent!.trim();
    return !e.hidden && !!t && r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05;
  });

const goRoom = async (st: StationPage, id: string) => {
  await st.enter(id);
  return st.until((room) => (window as any).__lobby.mode().room === room && (window as any).__lobby.ready() >= 1 && (window as any).__lobby.picks.length > 0 && !!document.querySelector('#loader.done'), id, 150_000);
};

test.describe('hud: the words of the head-up display', () => {
  test('the nav, the view control and the hero follow the room', async ({ context, profile, siteData }) => {
    const errs: string[] = [];
    const C = siteData.content as any;
    const st = await StationPage.open(context, '/about/', 'about', errs);
    const p = st.page;
    const nav = () =>
      p.evaluate(() => ({
        hidden: document.getElementById('hud')!.classList.contains('hidden'),
        brand: document.querySelector('#hud .brand')?.getAttribute('aria-label') ?? null,
        home: document.querySelector('#hud .brand')?.getAttribute('href'),
        logo: document.querySelector('#hud .brand img[alt=""]')?.getAttribute('src'),
        links: [...document.querySelectorAll<HTMLAnchorElement>('#hud nav a[data-room]')].map((a) => [a.dataset.room, new URL(a.href).pathname, a.classList.contains('here'), a.getAttribute('aria-current')]),
        group: document.querySelector('#directory .views legend')?.firstChild?.textContent?.trim() ?? null,
        views: [...document.querySelectorAll<HTMLElement>('#directory [data-view]')].map((b) => [b.dataset.view, b.tagName.toLowerCase(), b.textContent, b.getAttribute('aria-pressed'), b.getAttribute('aria-keyshortcuts')]),
        heading: [...document.querySelectorAll('[role="heading"][aria-level="1"], h1')].filter((e) => e.closest('#hud')).length,
        kicker: document.querySelector('#hud .kicker')?.textContent ?? null,
        cta: document.querySelector('#hud .hero button.cta')?.textContent ?? null,
      }));
    await expect.poll(async () => (await nav()).views.length, { timeout: 30_000 }).toBe(2);
    let n = await nav();
    expect(n.hidden).toBe(false);
    expect(n.brand).toBe(C.brand + ' · Lobby');
    expect(n.home).toBe('/' + new URL(p.url()).search);
    expect(n.logo).toBe('/arcadia.svg');
    await expect(p.locator('#hud .brand')).toHaveAccessibleName(/Lobby/);
    const ids = ['lobby', 'projects', 'writing', 'about', 'experience', 'comms'];
    const sentence = (title: string) => title[0] + title.slice(1).toLowerCase();
    expect(n.links.map((l) => l[0])).toEqual(ids);
    expect(n.links.map((l) => l[1])).toEqual(ids.map((id) => C.rooms[id].path));
    expect(n.links.filter((l) => l[2]).map((l) => [l[0], l[3]])).toEqual([['about', 'page']]);
    expect(n.group).toBe('Camera view');
    expect(n.views).toEqual([['0', 'button', 'Wide', 'true', 'V'], ['1', 'button', sentence(C.rooms.about.close), 'false', 'V']]);
    expect(n.heading).toBe(1);
    expect(n.kicker).toBe(C.rooms.about.kicker);
    await expect.poll(async () => (await nav()).cta).toBe(C.rooms.about.cta);
    await expect(p.locator('#hud nav')).toBeHidden();
    await expect(p.locator('.picks [data-pin=name] .point-name').filter({ hasText: 'My story' })).toBeVisible();
    await expect(p.locator('#hud .hero .cta')).toBeHidden();
    await expect(p.locator('#hud button:visible')).toHaveCount(2);
    const menu = await openDirectory(p, 'All rooms', profile.phone);
    await expect(menu.getByRole('tab', { name: 'All rooms' })).toBeFocused();
    await expect(menu.locator('nav a[data-room]')).toContainText(ids.map((id) => sentence(C.rooms[id].nav)));
    await expect(menu.locator('nav a[aria-current="page"]')).toHaveAttribute('data-room', 'about');
    const controls = (selector: string) => menu.locator(selector).evaluateAll((elements) => elements.map((e) => {
      const rect = e.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const style = getComputedStyle(e);
      return { y, height: rect.height, font: style.font, background: style.backgroundColor, hit: e.contains(document.elementFromPoint(x, y)) };
    }));
    await expect.poll(async () => (await controls('nav a[data-room]'))[0].hit).toBe(true);
    const settings = menu.getByRole('tab', { name: 'Settings' });
    await settings.click();
    await expect(menu.locator('nav')).toBeHidden();
    const views = await controls('[data-view]');
    expect(views).toHaveLength(2);
    for (const v of views) {
      expect(v.hit, 'the camera controls are unobstructed').toBe(true);
      expect(v.y).toBeCloseTo(views[0].y, 0);
      expect(v.height).toBeGreaterThanOrEqual(44);
    }
    expect(views[0].font).toBe(views[1].font);
    expect(views[0].background).not.toBe(views[1].background);
    const view = () => p.evaluate(() => (window as any).__station.view.get());
    const checked = () => p.evaluate(() => document.querySelector('#directory [data-view][aria-pressed="true"]')?.getAttribute('data-view') ?? null);
    await menu.locator('[data-view="1"]').click();
    await expect(menu).toBeHidden();
    await expect.poll(view).toBe('close');
    await expect.poll(checked).toBe('1');
    await openDirectory(p, 'Settings', profile.phone);
    await menu.locator('[data-view="0"]').click();
    await expect.poll(view).toBe('wide');
    await expect.poll(checked).toBe('0');
    if (!profile.phone) {
      await p.locator('#scene').focus().catch(() => {});
      await p.keyboard.press('v');
      await expect.poll(view).toBe('close');
      await expect.poll(checked).toBe('1');
      await p.keyboard.press('V');
      await expect.poll(view).toBe('wide');
    }
    await openDirectory(p, 'All rooms', profile.phone);
    if (!profile.phone) {
      await p.focus('#hud nav a[data-room="about"]');
      await p.keyboard.press('ArrowDown');
      await expect(menu.locator('[data-room="experience"]')).toBeFocused();
      await p.keyboard.press('ArrowUp');
      await expect(menu.locator('[data-room="about"]')).toBeFocused();
      await menu.locator('[data-room="projects"]').click();
    } else await menu.locator('[data-room="projects"]').tap();
    expect(await st.inRoom('projects')).toBe(true);
    expect(new URL(p.url()).pathname).toBe('/portfolio/');
    await expect(menu).toBeHidden();
    await expect.poll(async () => (await nav()).links.filter((l) => l[2]).map((l) => l[0])).toEqual(['projects']);
    n = await nav();
    expect(n.views[1][2]).toBe(sentence(C.rooms.projects.close));
    expect(n.kicker).toBe(C.rooms.projects.kicker);
    expect(errs).toEqual([]);
  });

  test('a first inspection retires the general hint, the project hint waits for Object memory', async ({ context, profile, siteData }) => {
    const errs: string[] = [];
    const D = siteData.content.display as any;
    const want = D.hint[profile.kind];
    const st = await StationPage.open(context, '/blog/', 'writing', errs);
    const p = st.page;
    expect(want).toBeTruthy();
    expect((await st.dstate()).hint).toBe(want);
    expect(await p.evaluate(() => document.querySelector('#hud .hint .how')?.textContent)).toBe(want);
    expect(await hintShown(st)).toBe(false);
    const directory = await openDirectory(p, 'This room', profile.phone);
    expect(await hintShown(st)).toBe(true);
    const close = directory.getByRole('button', { name: 'Close directory' });
    if (profile.phone) await close.tap(); else await close.click();
    if (!profile.phone) {
      await p.mouse.move(profile.width * 0.5, profile.height * 0.35, { steps: 5 });
      await p.mouse.move(profile.width * 0.55, profile.height * 0.45, { steps: 5 });
      await p.waitForTimeout(800);
      expect((await st.dstate()).hint).toBe(want);
    }
    await p.evaluate(() => { const l = (window as any).__lobby; l.setFocus(l.picks.find((q: any) => q.options)); });
    await expect.poll(async () => (await st.dstate()).hint).toBe('');
    expect(await hintShown(st)).not.toBe(true);
    await st.clearFocus();
    expect(await goRoom(st, 'projects')).toBe(true);
    const project = (siteData.content as any).rooms.projects.hint;
    expect(project[profile.kind]).toContain('Object memory');
    await expect.poll(async () => (await st.dstate()).hint).toBe(project[profile.kind]);
    const activate = async (name: string) => {
      const sheet = await openDirectory(p, 'This room', profile.phone);
      const button = sheet.locator('[data-object]').filter({ hasText: name });
      if (profile.phone) await button.tap(); else await button.click();
      await expect(p.locator('#angles')).toBeVisible();
      await st.clearFocus();
    };
    await activate('Detection');
    expect((await st.dstate()).hint).toBe(project[profile.kind]);
    await activate('Object memory');
    await expect.poll(async () => (await st.dstate()).hint).toBe('');
    expect(await hintShown(st)).not.toBe(true);
    expect(errs).toEqual([]);
  });

  test('names and verbs of the picks, the hint of each room and the cue', async ({ context, siteData }) => {
    test.setTimeout(600_000);
    const errs: string[] = [];
    const C = siteData.content as any;
    const D = C.display;
    const need = ['read', 'inspect', 'catalogue', 'choose', 'open', 'write', 'enter', 'stops', 'sealed'];
    expect(need.filter((k) => typeof D?.[k] !== 'string' || !D[k])).toEqual([]);
    expect(!!D.hint?.pointer && !!D.hint?.touch).toBe(true);
    const verbs = new Set(need.filter((k) => k !== 'stops').map((k) => D[k]));
    const st = await StationPage.open(context, '/', 'lobby', errs);
    const p = st.page;
    const kind = await p.evaluate(() => (matchMedia('(hover: none)').matches ? 'touch' : 'pointer'));
    for (const [id, path] of ROOMS) {
      if (id !== 'lobby') expect(await goRoom(st, id), path + ' opens').toBe(true);
      await p.waitForTimeout(500);
      const picks: Array<{ i: number; reads: boolean; name: string | null; verb: string | null }> = await p.evaluate(() =>
        (window as any).__lobby.picks.map((q: any, i: number) => ({ i, reads: !!q.reads, name: q.name ?? null, verb: q.verb ?? null })),
      );
      const rest = picks.filter((q) => !q.reads);
      expect(rest.length, path).toBeGreaterThan(0);
      expect(rest.filter((q) => typeof q.name !== 'string' || !q.name.trim() || typeof q.verb !== 'string' || !q.verb.trim()), path + ': a name and a verb on each pick').toEqual([]);
      expect(rest.filter((q) => q.name !== q.name!.toUpperCase() || q.verb !== q.verb!.toUpperCase()), path + ': capitals').toEqual([]);
      if (id === 'about') expect(rest.filter((q) => q.name === 'TELESCOPE').map((q) => q.verb)).toEqual(['VIEW EARTH']);
      expect(rest.filter((q) => id === 'about' && q.name === 'TELESCOPE'
        ? q.verb !== 'VIEW EARTH'
        : !verbs.has(q.verb) && !/^\d+ /.test(q.verb!) && q.verb !== D.stops), path + ': display verbs').toEqual([]);
      for (const q of picks.filter((x) => x.reads)) expect(q.name, path + ': the reading pick has no name').toBe('');
      if (id === 'writing') {
        const label = p.locator('.picks [data-pin="name"] [data-kind="terminal"] .point-name');
        await expect(label).toBeVisible({ timeout: 30_000 });
        await expect(label).toHaveText('All notes');
      }
      const s = await st.dstate();
      const own = C.rooms[id].hint?.[kind];
      expect(s.hint, path + ': hint').toBe(own ?? D.hint[kind]);
      expect(s.cue, path + ': no duplicate cue').toBeNull();
    }
    expect(await goRoom(st, 'writing')).toBe(true);
    expect(await p.evaluate(() => { const q = (window as any).__lobby.picks.find((x: any) => x.options); return q ? [q.name, q.verb] : null; })).toEqual([D.catalogue, D.choose]);
    expect(await goRoom(st, 'comms')).toBe(true);
    expect(await p.evaluate(() => { const q = (window as any).__lobby.picks.find((x: any) => x.cta); return q ? [q.name, q.verb] : null; })).toEqual([C.rooms.comms.comms.title.toUpperCase(), D.open]);
    expect(await goRoom(st, 'lobby')).toBe(true);
    const doors: Array<[string, string, string, boolean, boolean]> = await p.evaluate(() =>
      (window as any).__lobby.picks.filter((q: any) => q.door).map((q: any) => [q.door.label, q.name, q.verb, !!q.door.stops, !!q.door.to]),
    );
    expect(doors.length).toBeGreaterThan(0);
    expect(doors.filter(([label, n, v, stops, to]) => !(n === label && (v === (stops ? D.stops.replace('{n}', '') : to ? D.enter : D.sealed) || (stops && /^\d+ /.test(v)))))).toEqual([]);
    expect(errs).toEqual([]);
  });
});
