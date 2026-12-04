// End-to-end spec of the words of the page and of the wall screens that are not picks
import { expect, test } from '../fixtures/site.ts';
import { sleep, StationPage } from '../pages/station.ts';

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

const CLOCK = () => {
  const raf = window.requestAnimationFrame.bind(window);
  const c = ((window as any).__clock = { frames: 0, sim: 0, last: null as number | null });
  window.requestAnimationFrame = (cb) => raf((t) => { if (t !== c.last) { if (c.last !== null) c.sim += Math.min(t - c.last, 50); c.last = t; c.frames++; } return cb(t); });
};

const settle = (st: StationPage, seconds = 2.5, timeout = 120_000) =>
  st.page.evaluate(() => (window as any).__clock.sim).then((from: number) => st.until((end) => (window as any).__clock.sim >= end, from + seconds * 1000, timeout));

const hero = (st: StationPage) =>
  st.page.evaluate(() => {
    const s = document.querySelector<HTMLElement>('.sub')!;
    const shown = (e: Element) => !(e as HTMLElement).hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
    return {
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

const wallPoints = (st: StationPage) =>
  st.page.evaluate(() => {
    const THREE = (window as any).__modules.THREE;
    const l = (window as any).__lobby;
    const ray = new THREE.Raycaster();
    const out: Array<{ screen: unknown; name: string; at: { x: number; y: number; d: number } | null }> = [];
    const meshes: any[] = [];
    const all: any[] = [];
    l.camera.updateMatrixWorld(true);
    l.scene.traverse((o: any) => { if (o.isMesh && o.userData.screen !== undefined) meshes.push(o); });
    l.scene.traverse((o: any) => { if (o.isMesh) all.push(o); });
    for (const m of meshes) {
      m.updateWorldMatrix(true, false);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const { min, max } = m.geometry.boundingBox;
      let best: { x: number; y: number; d: number } | null = null;
      for (const u of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const v of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const pt = new THREE.Vector3(min.x + (max.x - min.x) * u, min.y + (max.y - min.y) * v, (min.z + max.z) / 2).applyMatrix4(m.matrixWorld);
        const s = pt.clone().project(l.camera);
        const x = (s.x * 0.5 + 0.5) * innerWidth;
        const y = (-s.y * 0.5 + 0.5) * innerHeight;
        if (s.z > 1 || x < 12 || x > innerWidth - 12 || y < 12 || y > innerHeight - 12 || document.elementFromPoint(x, y)?.id !== 'scene') continue;
        ray.setFromCamera(new THREE.Vector2(s.x, s.y), l.camera);
        if (ray.intersectObjects(all, false)[0]?.object !== m) continue;
        if (ray.intersectObjects(l.picks.filter((q: any) => !q.live || q.live()).map((q: any) => q.mesh), false).length) continue;
        const d = Math.hypot(u - 0.5, v - 0.5);
        if (!best || d < best.d) best = { x, y, d };
      }
      out.push({ screen: m.userData.screen, name: m.name, at: best });
    }
    return out;
  });

test.describe('rooms.text: the words of the page and the wall screens', () => {
  test('each room says only its kicker, headline, line and button, and its wall screens do nothing', async ({ context, profile, siteData }) => {
    test.setTimeout(900_000);
    const R = siteData.content.rooms as any;
    const P = siteData.profile as any;
    const phone = profile.phone;
    expect(['projects', 'experience'].every((k) => R[k].screens.inspect === false && R[k].screens.list.every((c: any) => !('cta' in c)))).toBe(true);
    expect(Object.entries(R).filter(([k, r]: [string, any]) => !(Array.isArray(r.sub) && (k === 'lobby' || k === 'about' ? r.sub.length === 1 : r.sub.length === 0))).map(([k]) => k)).toEqual([]);
    await context.addInitScript(CLOCK);
    const errs: string[] = [];
    const st = await StationPage.open(context, '/', 'lobby', errs);
    const p = st.page;
    await st.until(() => (window as any).__lobby.ready() >= 1 && (window as any).__lobby.picks.length > 0);
    const want: Record<string, string> = { lobby: norm(`${P.name}  ·  ${P.headline}`), about: norm(`${P.headline}  ·  ${P.location}`) };
    for (const id of ['lobby', 'about', 'projects', 'experience', 'writing', 'comms']) {
      if (id !== 'lobby') expect(await goRoom(st, id), id + ' opens').toBe(true);
      await p.waitForTimeout(600);
      const h = await hero(st);
      if (want[id]) expect(!h.hidden && h.takes && norm(h.sub) === want[id] && h.live === 0, id + ': the line under the headline ' + JSON.stringify(h)).toBe(true);
      else expect(h.hidden && !h.takes && h.sub === '', id + ': nothing under the headline ' + JSON.stringify(h)).toBe(true);
      expect(h.kids.filter((k) => !/^(kicker|headline|sub|cta)$/.test(k)), id + ': the hero holds only its words').toEqual([]);
      if (id !== 'projects' && id !== 'experience') continue;
      await st.camStill();
      const walls = await wallPoints(st);
      const reach = walls.filter((w) => w.at);
      expect(walls.length, id + ': wall screens').toBeGreaterThanOrEqual(2);
      expect(await p.evaluate(() => (window as any).__lobby.picks.every((q: any) => q.mesh.userData?.screen === undefined)), id + ': no pick is a wall screen').toBe(true);
      for (const w0 of reach.slice(0, phone ? 2 : 4)) {
        let at = w0.at!;
        if (!phone) {
          let last: { x: number; y: number } | null = null;
          for (let i = 0; i < 10; i++) {
            const now = (await wallPoints(st)).find((q) => q.screen === w0.screen)?.at;
            if (!now) break;
            at = now;
            if (last && Math.hypot(now.x - last.x, now.y - last.y) < 3) {
              await p.mouse.move(now.x + 2, now.y);
              await sleep(120);
              await p.mouse.move(now.x, now.y);
              await settle(st, 0.5);
              break;
            }
            await p.mouse.move(now.x, now.y, { steps: 4 });
            await settle(st);
            last = now;
          }
        }
        const eye0: number[] = await p.evaluate(() => (window as any).__lobby.camera.position.toArray());
        if (!phone) {
          await sleep(600);
          const s = await st.dstate();
          const cur = await p.evaluate(() => (document.querySelector('#scene') as HTMLElement).style.cursor);
          expect(!s.lock && cur !== 'pointer', `${id}: the pointer on wall screen ${w0.screen} brings no lock and no pointer cursor`).toBe(true);
          await p.mouse.down();
          await p.mouse.up();
        } else await p.touchscreen.tap(at.x, at.y);
        await sleep(2000);
        const s = await p.evaluate(() => ({
          named: (window as any).__lobby.display.state().named,
          count: document.querySelector('#count')?.textContent ?? '',
          bar: !(document.querySelector('#inspectbar') as HTMLElement).hidden,
          gliding: (window as any).__lobby.display.state().gliding,
          eye: (window as any).__lobby.camera.position.toArray() as number[],
          reader: (window as any).__lobby.reader.state(),
        }));
        const moved = Math.hypot(s.eye[0] - eye0[0], s.eye[1] - eye0[1], s.eye[2] - eye0[2]);
        expect(s.named === '' && s.count === '' && !s.bar && !s.gliding && s.reader === 'closed' && moved < 0.6, `${id}: a press on wall screen ${w0.screen} does nothing ${JSON.stringify(s)}`).toBe(true);
      }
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
