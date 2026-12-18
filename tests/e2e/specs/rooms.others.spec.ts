// End-to-end spec of the things that the visitor reads in Navigation and the Lounge, from the profile
import { setLabels, openDirectory, expectReadAction } from '../helpers/browser.ts';
import { expect, measured as test } from '../fixtures/site.ts';
import { canvasSpyInitScript } from '../fixtures/site.ts';
import { StationPage } from '../pages/station.ts';

const up = (s: string) => s.toUpperCase();
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const flat = (cv: Array<{ t: Array<[string, number, number]> }>) => norm(cv.flatMap((c) => c.t.map((x) => x[0])).join(' '));

test.describe('rooms.others: the stations of Navigation and the Lounge', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addInitScript(canvasSpyInitScript);
    const origin = new URL(baseURL!).origin;
    await context.route((u) => u.origin !== origin, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>external</title>' }));
  });

  test('Navigation: one station for each timeline entry, each read in the frame', async ({ context, profile, siteData }) => {
    test.setTimeout(900_000);
    const phone = profile.phone;
    const P = siteData.profile as any;
    const C = siteData.content as any;
    const errs: string[] = [];
    const st = await StationPage.open(context, '/experience/', 'experience', errs);
    const p = st.page;
    const src = await st.sources();
    const tl = P.timeline as any[];
    const N = tl.length;
    const stations = src.filter((q) => q.kind === 'sphere');
    const cards = src.filter((q) => q.kind === 'screen');
    expect(stations.length).toBe(N);
    expect(tl.every((e) => stations.filter((q) => q.url === e.url).length === 1)).toBe(true);
    expect(cards.length).toBe(0);
    expect(await p.evaluate(() => (window as any).__lobby.picks.every((q: any) => q.mesh.userData?.screen === undefined))).toBe(true);
    expect(C.rooms.experience.screens.list).toEqual([]);
    for (const [n, q] of stations.entries()) {
      const e = tl.find((x) => x.url === q.url);
      const tag = 'station ' + e.id;
      await st.clearFocus();
      await p.waitForTimeout(700);
      await st.focus(q.i);
      await expectReadAction(p, phone);
      const role = e.title.length > 44 ? e.title.split(' (')[0] : e.title;
      const fields = [role, e.organization, up(e.period), up(e.location || e.kind)];
      const card = () => p.evaluate((index) => {
        const item = (window as any).__station.debug.room.routeCard(index);
        if (!item) return null;
        const { left, right, top, bottom } = item.rect;
        return {
          label: item.label,
          text: item.image.__t ?? [],
          visible: left >= 0 && top >= 0 && right > left && bottom > top && right <= innerWidth && bottom <= innerHeight,
        };
      }, n);
      await expect.poll(async () => (await card())?.label, { timeout: 15_000 }).toBe(fields.join(' · '));
      const shown = await card();
      expect(shown?.visible, tag).toBe(true);
      const text = flat([{ t: shown!.text }]);
      for (const field of fields) expect(text, tag).toContain(norm(field));
      const before = await st.reader.snap();
      const r = await st.readNow(phone, 'button');
      expect(r.ok, tag + ': READ opens the article').toBe(true);
      if (!r.ok) continue;
      await p.waitForTimeout(1500);
      const s = await st.reader.snap();
      expect([s.url, s.path + s.hash], tag).toEqual([e.url, e.url]);
      expect(s.h1 === 'Experience' && s.title.includes('Experience'), tag + ': the h1 and the title').toBe(true);
      const g = await p.evaluate((id: string) => {
        const sc = document.querySelector('.reader-scroll')!;
        const rr = sc.getBoundingClientRect();
        const sec = document.querySelector(`#reader section.entry[id="${id}"]`);
        const h = sec?.querySelector('h2');
        return { have: !!sec, h2Top: h ? Math.round(h.getBoundingClientRect().top - rr.top) : null, h2: h?.textContent, scrollTop: Math.round(sc.scrollTop), max: Math.round(sc.scrollHeight - sc.clientHeight), frame: Math.round(rr.height) };
      }, e.id);
      expect(g.have && g.h2 === e.title, tag + ': the heading of the entry').toBe(true);
      const top = g.h2Top ?? -999;
      expect((g.scrollTop > 0 && top >= -2 && top <= 120) || (g.scrollTop >= g.max - 2 && top >= 0 && top < g.frame), tag + ': the heading is at the top of the frame ' + JSON.stringify(g)).toBe(true);
      for (const [ok, what, detail] of await st.reader.frameChecks(profile.width, profile.height)) if (n === 0 || !ok) expect(ok, `${tag}: ${what} ${JSON.stringify(detail)}`).toBe(true);
      if (n === 0) {
        const rail = await p.evaluate(() => ({ shown: getComputedStyle(document.querySelector('.reader-rail')!).display !== 'none', links: [...document.querySelectorAll('.reader-rail a')].map((a) => a.textContent) }));
        if (!phone) {
          expect(rail.shown).toBe(true);
          expect(rail.links.slice(0, N)).toEqual(tl.map((x) => x.title));
          expect(rail.links.length).toBeGreaterThan(N);
          for (const i of [0, N - 1]) {
            await st.poke(`.reader-rail li:nth-child(${i + 1}) a`, false);
            await p.waitForTimeout(1500);
            const t = await p.evaluate((id: string) => Math.round(document.querySelector(`#reader section.entry[id="${id}"] h2`)!.getBoundingClientRect().top - document.querySelector('.reader-scroll')!.getBoundingClientRect().top), tl[i].id);
            expect(t >= -2 && t <= 120, 'the rail link of ' + tl[i].id + ' brings its heading to the top').toBe(true);
          }
        } else expect(rail.shown).toBe(false);
      }
      const ok = await st.leave(phone);
      await p.waitForTimeout(1000);
      const b = await st.reader.snap();
      expect(ok && b.path === '/experience/' && b.hash === '' && b.count === before.count, tag + ': closed, back at /experience/ ' + JSON.stringify([b.path, b.hash, b.count, before.count])).toBe(true);
    }
    expect(errs).toEqual([]);
  });

  test("the Lounge introduction and the profile when labels are off", async ({ context, profile, siteData }) => {
    test.setTimeout(600_000);
    const phone = profile.phone;
    const P = siteData.profile as any;
    const C = siteData.content as any;
    const errs: string[] = [];
    const st = await StationPage.open(context, '/about/', 'about', errs);
    const p = st.page;
    await expect.poll(() => p.evaluate(() => document.querySelector('.hero .cta')?.textContent ?? null), { timeout: 30_000 }).toBe(C.rooms.about.cta);
    await expect(p.locator('.location .headline')).toHaveText(C.rooms.about.headline.join(''));
    const directory = await openDirectory(p, 'This room', phone);
    await expect(directory.locator('.sub')).toContainText(P.headline);
    await expect(directory.locator('.sub')).toContainText(P.location);
    await directory.getByRole('button', { name: 'Close directory' }).click();
    await expect(p.locator('.hero .cta')).toBeHidden();
    await setLabels(p, false);
    await expect(p.locator('.hero .cta')).toBeVisible();
    expect(await st.poke('.hero .cta', phone)).toBe(true);
    expect(await st.until(() => (window as any).__lobby.reader.state() === 'open')).toBe(true);
    await p.waitForTimeout(1500);
    const s = await st.reader.snap();
    expect([s.url, s.path, s.shown]).toEqual(['/about/', '/about/', 'about']);
    expect([s.h1, s.title]).toEqual([P.name, P.name]);
    const text = norm(await p.evaluate(() => document.querySelector('#reader article')!.textContent!));
    expect(text.includes(P.name) && text.includes(norm(P.introduction))).toBe(true);
    expect([P.headline, P.location, P.tagline].filter((x: string) => !text.includes(norm(x)))).toEqual([]);
    for (const item of P.curiosities) expect(text).toContain(norm(item.title));
    expect(P.focus.every((x: string) => text.includes(x)) && P.links.every((l: any) => text.includes(l.label))).toBe(true);
    for (const [ok, what, detail] of await st.reader.frameChecks(profile.width, profile.height)) expect(ok, `${what} ${JSON.stringify(detail)}`).toBe(true);
    const ok = await st.leave(phone);
    await p.waitForTimeout(1000);
    const b = await st.reader.snap();
    expect(ok && b.path === '/about/' && b.hash === '' && b.title === C.rooms.about.title, 'closed, back at /about/ ' + JSON.stringify([b.path, b.title])).toBe(true);
    expect(errs).toEqual([]);
  });
});
