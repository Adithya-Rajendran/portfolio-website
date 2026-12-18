// End-to-end checks for the room captions and the Library covers.
import { openDirectory } from '../helpers/browser.ts';
import { expect, measured as test } from '../fixtures/site.ts';
import { StationPage } from '../pages/station.ts';

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

const hero = (st: StationPage) =>
  st.page.evaluate(() => {
    const s = document.querySelector<HTMLElement>('#hud .facts .sub')!;
    const shown = (e: Element) => !(e as HTMLElement).hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
    return {
      title: document.querySelector('#hud .headline')?.textContent,
      sub: s.textContent ?? '',
      hidden: s.hidden,
      takes: shown(s) && s.getBoundingClientRect().height > 0,
      kids: [...document.querySelector('.hero')!.children].filter(shown).map((e) => (e.className as string) || e.tagName.toLowerCase()),
      live: s.querySelectorAll('[data-live]').length,
    };
  });

const goRoom = async (st: StationPage, id: string) => {
  await st.enter(id);
  return st.until((room) => (window as any).__lobby.mode().room === room && (window as any).__lobby.ready() >= 1 && (window as any).__lobby.picks.length > 0 && !!document.querySelector('#loader.done'), id, 240_000);
};

test.describe('room captions and props', () => {
  test('the Library catalogue offers every volume and no room has wall screens', async ({ context, profile, siteData }) => {
    test.setTimeout(900_000);
    const R = siteData.content.rooms as any;
    const P = siteData.profile as any;
    const phone = profile.phone;
    for (const id of Object.keys(R)) if (id !== 'writing') expect(R[id].screens.list).toEqual([]);
    for (const room of Object.values(R) as any[]) {
      expect(room.sub.length).toBeGreaterThan(0);
      expect(room.sub.length).toBeLessThanOrEqual(2);
    }
    const errs: string[] = [];
    const st = await StationPage.open(context, '/', 'lobby', errs);
    const p = st.page;
    await st.until(() => (window as any).__lobby.ready() >= 1 && (window as any).__lobby.picks.length > 0);
    expect(R.lobby.headline).toEqual([P.name]);
    for (const id of ['lobby', 'about', 'projects', 'experience', 'writing', 'comms']) {
      if (id !== 'lobby') expect(await goRoom(st, id), id + ' opens').toBe(true);
      await p.waitForTimeout(600);
      const idle = await hero(st);
      expect(idle.takes).toBe(false);
      const menu = await openDirectory(p, 'This room', phone);
      const h = await hero(st);
      const words = R[id].sub.map((line: string) => line.replace(/\{(\w+)\}/g, (_, key) => P[key])).join('');
      expect(h.title, id + ': headline').toBe(R[id].headline.join(''));
      expect(norm(h.sub), id + ': authored lines and profile values').toBe(norm(words));
      expect(h.hidden).toBe(false);
      expect(h.live).toBe(0);
      const shortcuts = id === 'projects' || id === 'writing';
      expect(h.takes, id + ': introduction in room details').toBe(true);
      if (shortcuts) {
        const links = p.locator('#hud .study-links a:visible');
        await expect(links).toHaveCount(2);
        const paths = await links.evaluateAll((list) => list.map((a) => (a as HTMLAnchorElement).pathname));
        expect(new Set(paths).size).toBe(2);
        expect(paths.every((path) => path.startsWith(R[id].path) && path.length > R[id].path.length)).toBe(true);
      }
      await menu.getByRole('button', { name: 'Close directory' }).click();
      expect(idle.kids.filter((k) => !/^(headline|specialty|cta|hint)( |$)/.test(k)), id + ': only the contextual action or identity stays in the room').toEqual([]);
      const props = await p.evaluate(() => {
        const room = (window as any).__lobby;
        const covers: number[] = [];
        room.scene.traverse((o: any) => {
          if (o.isMesh && o.userData.screen !== undefined) covers.push(o.userData.screen);
        });
        return {
          covers: covers.sort(),
          books: room.picks.filter((q: any) => q.mesh.userData.screen !== undefined).flatMap((q: any) => q.options.map(([name]: string[]) => name)),
          titles: room.volumes().map((v: any) => v.title),
          picks: room.picks.filter((q: any) => q.mesh.userData.screen !== undefined).map((q: any) => q.mesh.userData.screen).sort(),
        };
      });
      const expected = id === 'writing' ? [0] : [];
      if (id === 'writing') expect(props.titles.length).toBeGreaterThan(0);
      expect(props.books).toEqual(id === 'writing' ? props.titles : []);
      expect(props.covers, id + ' has only the expected screens').toEqual(expected);
      expect(props.picks, id + ' only has a catalogue in the Library').toEqual(expected);
    }
    expect(errs).toEqual([]);
  });

  test('with no profile, or a profile with no location, the rooms drop the line', async ({ context }) => {
    test.setTimeout(600_000);
    const errs: string[] = [];
    await context.route('**/profile.json', (r) => r.fulfill({ status: 404, body: 'not found' }));
    const st = await StationPage.open(context, '/about/', 'about', errs);
    let h = await hero(st);
    expect(h.hidden && !h.takes && h.sub === '', 'no profile: nothing under the headline of the Lounge ' + JSON.stringify(h)).toBe(true);
    expect(await goRoom(st, 'lobby')).toBe(true);
    h = await hero(st);
    expect(h.hidden && !h.takes && h.sub === '', 'and nothing under the headline of the Atrium ' + JSON.stringify(h)).toBe(true);
    await st.page.close();
    await context.unroute('**/profile.json');
    await context.route('**/profile.json', async (r) => {
      const res = await r.fetch();
      const j = await res.json();
      delete j.location;
      await r.fulfill({ response: res, json: j });
    });
    const q = await StationPage.open(context, '/about/', 'about', []);
    h = await hero(q);
    expect(!/undefined/.test(h.sub) && (h.hidden || !/·\s*$/.test(norm(h.sub))), 'a line whose place has no value is dropped ' + JSON.stringify(h)).toBe(true);
  });
});
