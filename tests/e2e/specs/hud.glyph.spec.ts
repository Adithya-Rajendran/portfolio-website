// End-to-end spec of the visitor's display in the Library and Fabrication: the READ glyph at rest, the scan, the bar, the names, the verbs and the hint
// @ts-nocheck
import { expectReadAction, openDirectory, setLabels, viewPath } from '../helpers/browser.ts';
import { test } from '../fixtures/site.ts';
import { ORIGIN, checklist, profileOf, streamAbort } from '../helpers/kit.ts';

const ROOMS = [['lobby', '/'], ['about', '/about/'], ['projects', '/portfolio/'], ['experience', '/experience/'], ['writing', '/blog/'], ['comms', '/contact/']];

const until = (p, fn, arg, timeout = 90000) => p.waitForFunction(fn, arg, { timeout, polling: 150 }).then(() => true, () => false);

const INSTALL = () => {
  const L = () => window.__lobby;
  const T = window.__t = {
    reads: () => L()?.picks?.find((q) => q.reads) ?? null,
    glyph: () => T.reads()?.mesh?.parent ?? null,
    uni() { const u = T.glyph()?.material?.uniforms; if (!u) return null; const o = {}; for (const k of ['uShow', 'uWord', 'uHover', 'uProgress']) o[k] = typeof u[k]?.value === 'number' ? u[k].value : null; return o; },
    shaders() { const m = T.glyph()?.material; return m ? { keys: Object.keys(m.uniforms ?? {}), frag: m.fragmentShader ?? '', vert: m.vertexShader ?? '' } : null; },
    ds: () => { try { return L()?.display?.state?.() ?? null; } catch { return null; } },
    obj: (n) => L()?.scene?.getObjectByName(n) ?? null,
    rec: null,
    mark() { const r = T.rec; T.rec = fresh(); return r; },
    async watch(ms) {
      const lo = {}, hi = {}, s0 = JSON.stringify(T.ds()); let changed = false, n = 0;
      await new Promise((res) => { const t0 = performance.now(), iv = setInterval(() => { n++; const u = T.uni() ?? {}; for (const k in u) { if (u[k] === null) continue; lo[k] = Math.min(lo[k] ?? 1e9, u[k]); hi[k] = Math.max(hi[k] ?? -1e9, u[k]); } if (JSON.stringify(T.ds()) !== s0) changed = true; if (performance.now() - t0 > ms) { clearInterval(iv); res(); } }, 30); });
      return { lo, hi, changed, n };
    },
  };
  const fresh = () => ({ states: [], fanSeen: false, sheetSeen: false, fanFound: false, sheetFound: false, both: false, maxUp: null, maxUw: null, n: 0 });
  T.rec = fresh();
  setInterval(() => {
    const r = T.rec, l = L(); if (!l) return; r.n++;
    const st = l.reader?.state?.() ?? 'closed', fan = T.obj('ScanFan'), sheet = T.obj('ScanSheet'), u = T.uni();
    if (r.states[r.states.length - 1] !== st) r.states.push(st);
    if (fan) r.fanFound = true; if (sheet) r.sheetFound = true;
    if (fan?.visible) r.fanSeen = true; if (sheet?.visible) r.sheetSeen = true;
    if (st === 'scanning') { if (fan?.visible && sheet?.visible) r.both = true; if (u?.uProgress != null) r.maxUp = Math.max(r.maxUp ?? 0, u.uProgress); if (u?.uWord != null) r.maxUw = Math.max(r.maxUw ?? 0, u.uWord); }
  }, 8);
};

async function open(ctx, path, id, errs) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text().slice(0, 300)}`); });
  p.on('requestfailed', (r) => streamAbort(r) || errs.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));
  p.on('response', (r) => { if (r.status() >= 400) errs.push(`http ${r.status()}: ${r.url()}`); });
  await p.goto(viewPath(`${ORIGIN}${path}?shot=hero&rollat=20`, { animation: true }));
  await p.waitForFunction((id) => window.__lobby?.mode().room === id && document.querySelector('#loader.done'), id, { timeout: 150000, polling: 250 });
  await until(p, () => window.__lobby.ready() >= 1 && window.__lobby.picks.length > 0, null, 60000);
  return p;
}
async function goRoom(p, id) {
  await p.evaluate((id) => window.__lobby.enter(id), id);
  return until(p, (id) => window.__lobby.mode().room === id && window.__lobby.ready() >= 1 && window.__lobby.picks.length > 0, id, 120000);
}
async function settle(p, timeout = 90000) {
  let last = null, calm = 0; const end = Date.now() + timeout;
  while (Date.now() < end && calm < 3) {
    const s = await p.evaluate(() => ({ u: JSON.stringify(Object.values(window.__t.uni() ?? {}).map((x) => x === null ? null : +x.toFixed(3))), g: window.__t.ds()?.gliding ?? null, cam: window.__lobby.camera.position.toArray().map((x) => x.toFixed(4)).join() }));
    calm = last && s.u === last.u && s.cam === last.cam && s.g !== true ? calm + 1 : 0; last = s; await p.waitForTimeout(500);
  }
  return calm >= 3;
}
const state = (p) => p.evaluate(() => window.__t.ds());
const glyphLive = (p, t = 25000) => until(p, () => { const q = window.__t.reads(); return !!q && q.live() && q.mesh.parent.visible; }, null, t);

const cands = (p, projects) => p.evaluate((titles) => {
  const THREE = window.__modules.THREE, l = window.__lobby, ray = new THREE.Raycaster(), W = innerWidth, H = innerHeight, live = l.picks.filter((q) => !q.live || q.live());
  l.camera.updateMatrixWorld(true); for (const q of l.picks) q.mesh.updateWorldMatrix(true, false);
  const out = [];
  l.picks.forEach((q, i) => {
    if (q.reads || q.aside || q.surface !== 'model' || (q.live && !q.live())) return;
    const title = titles[q.source?.()?.url];
    const g = q.mesh.geometry; let pts;
    if (q.bounds) pts = q.bounds().map((v) => v.clone());
    else { if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox; pts = []; for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) pts.push(new THREE.Vector3(x, y, z).applyMatrix4(q.mesh.matrixWorld)); }
    const xs = [], ys = []; let behind = false;
    for (const v0 of pts) { const v = v0.clone().project(l.camera); if (v.z > 1 || v.z < -1) behind = true; xs.push((v.x * 0.5 + 0.5) * W); ys.push((-v.y * 0.5 + 0.5) * H); }
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2, w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    ray.setFromCamera(new THREE.Vector2(x / W * 2 - 1, -(y / H) * 2 + 1), l.camera);
    const hit = ray.intersectObjects(live.map((p) => p.mesh), false)[0], top = document.elementFromPoint(x, y);
    out.push({ i, title, x, y, w, h, behind, self: hit?.object === q.mesh, canvas: top?.id === 'scene', name: q.name ?? null, verb: q.verb ?? null, type: g.type,
      ok: !behind && x > 20 && x < W - 20 && y > 20 && y < H - 20 && hit?.object === q.mesh && top?.id === 'scene' && w * h < W * H * 0.4 });
  });
  return out;
}, Object.fromEntries(projects.map((q) => [q.url, q.title])));
const namedProject = (p, c) => until(p, ({ name, title }) => {
  const label = document.querySelector('#named');
  return !!title && window.__station.focused.get()?.name === name && label?.title === title &&
    label.querySelector('span')?.textContent === title && !!label.querySelector('small')?.textContent &&
    window.__lobby.display.state().named === label.textContent;
}, c, 30000);
const readBox = (p) => p.evaluate(async () => {
  const THREE = window.__modules.THREE, l = window.__lobby, m = window.__t.reads().mesh; l.camera.updateMatrixWorld(true); m.updateWorldMatrix(true, false);
  const g = m.geometry.parameters, v = new THREE.Vector3(0, 0, 0).applyMatrix4(m.matrixWorld).project(l.camera);
  return { cx: (v.x * 0.5 + 0.5) * innerWidth, cy: (-v.y * 0.5 + 0.5) * innerHeight, w: g.width, h: g.height };
});
const barBox = (p) => p.evaluate(() => { const o = {}, W = innerWidth, H = innerHeight;
  for (const id of ['back', 'prev', 'next', 'count', 'named', 'ways', 'enter', 'scroll']) { const e = id === 'scroll' ? document.querySelector('#inspectbar .holo-scroll') : document.getElementById(id); if (!e) { o[id] = null; continue; }
    const text = id === 'named' ? e.querySelector('span') ?? e : e;
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e); o[id] = { l: r.left, t: r.top, r: r.right, b: r.bottom, shown: !e.hidden && r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none',
      inside: r.left >= -0.5 && r.top >= -0.5 && r.right <= W + 0.5 && r.bottom <= H + 0.5, text: text.textContent.trim(), full: e.textContent.trim(), title: e.title ?? '', over: text.scrollWidth > text.clientWidth + 1 }; }
  return o; });
const hintShown = (p) => p.evaluate(() => { const e = document.querySelector('#hud .hint'); if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e), t = (e.querySelector('.how') ?? e).textContent.trim(); return !e.hidden && !!t && r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; });
const overlap = (a, b) => a && b && a.shown && b.shown && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;

test('hud: the READ glyph, the scan, the bar and the words of the display @timing', async ({ context, profile, siteData }) => {
  test.setTimeout(900_000);
  const S = checklist(profile.name), { chk, note, guard } = S, name = profile.name;
  const content = siteData.content;
  const P = profileOf(profile), phone = P.phone, W = P.viewport.width, H = P.viewport.height, errs = [];
  console.log(`\n=== ${name} ${W}x${H}${phone ? ' touch' : ''}${P.reducedMotion ? ' reduced-motion' : ''}`);
  const ctx = context;
  await ctx.addInitScript(INSTALL);
  const shot = async (_p, _n) => {};
  const poke = async (p, sel) => { try { await (phone ? p.tap(sel, { timeout: 15000 }) : p.click(sel, { timeout: 15000 })); return true; } catch (e) { return String(e.message).split('\n')[0]; } };
  const tapAt = (p, x, y) => (phone ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  const D = content.display ?? null, hintWords = { pointer: D?.hint?.pointer ?? null, touch: D?.hint?.touch ?? null };

  const p = await open(ctx, '/blog/', 'writing', errs);
  const inspectHint = async (words) => {
    const hidden = await hintShown(p);
    chk(7, hidden === false, 'the room view stays clear of the directory hint', hidden);
    const directory = await openDirectory(p, 'This room', phone);
    const text = directory.locator('.hint .how');
    await text.scrollIntoViewIfNeeded();
    const shown = await hintShown(p);
    const rendered = await text.innerText();
    chk(7, shown === true && await text.textContent() === words && rendered === words.replace(/\s+/g, ' '), 'This room shows the current hint', rendered);
    const close = directory.getByRole('button', { name: 'Close directory' });
    if (phone) await close.tap(); else await close.click();
    await directory.waitFor({ state: 'hidden' });
  };
  await shot(p, '0-library');

  await guard(7, 'the hint at the start', async () => {
    const want = phone ? hintWords.touch : hintWords.pointer;
    chk(7, !!want, `content.json has display.hint.${phone ? 'touch' : 'pointer'}`, want ?? 'content.display is missing');
    let st = await state(p);
    chk(7, !!st, 'display.state() exists (window.__lobby.display)', st === null ? 'no __lobby.display' : '');
    chk(7, !!want && st?.hint === want, `at the start the hint is the ${phone ? 'touch' : 'pointer'} words`, { hint: st?.hint ?? null, want });
    await inspectHint(want);
    if (!phone) {
      await p.mouse.move(W * 0.5, H * 0.35, { steps: 5 }); await p.mouse.move(W * 0.55, H * 0.45, { steps: 5 }); await p.waitForTimeout(800);
      st = await state(p); chk(7, !!want && st?.hint === want, 'moving the pointer about without inspecting does not take the hint away', st?.hint ?? null);
    }
  });

  await guard(1, 'the Library', async () => {
    const lockBefore = await p.evaluate(() => { const l = window.__lobby, q = l.picks.find((x) => x.options); l.setFocus(q); return q?.name ?? null; });
    const listed = await until(p, () => document.querySelectorAll('#ways.list [data-option]').length > 0, null, 30000);
    chk(3, listed, "focusing the Library's terminal lists the volumes");
    await p.waitForFunction(() => window.__lobby.display?.state().named && !window.__station.gliding.get(), null, { timeout: 15000 });
    await p.evaluate(() => Promise.all(document.querySelector('#inspectbar').getAnimations().map((animation) => animation.finished.catch(() => {}))));
    const bb = await barBox(p);
    const st = await state(p);
    chk(3, !!lockBefore && lockBefore === D?.catalogue, 'the terminal keeps its catalogue pick name', lockBefore);
    chk(3, st?.named === 'Catalogue', 'the display names the projection Catalogue', st?.named ?? null);
    chk(3, bb.named?.text === 'Catalogue' && bb.named?.shown === true, 'the bar shows Catalogue', bb.named);
    const parts = ['back', 'scroll', 'named', 'ways'];
    const missing = parts.filter((k) => !bb[k]?.shown || !bb[k].inside);
    const clash = parts.flatMap((k, i) => parts.slice(0, i).filter((j) => overlap(bb[k], bb[j])).map((j) => k + '/' + j));
    chk(3, !missing.length && !clash.length && !bb.count && !bb.prev && !bb.next, 'the projection fits the title, scroll controls, close button and notes without the room toolbar', { missing, clash });
    await shot(p, '1-list');
    const slug = await p.evaluate(() => window.__lobby.volumes()[0]?.slug);
    const folded = await p.evaluate(() => { const x = document.querySelector('#ways [data-option="0"]'); return !!x && x.getClientRects().length === 0; });
    if (folded) await poke(p, '#ways [data-option][aria-current]');
    const ok = await poke(p, '#ways [data-option="0"]');
    const held = ok === true && await until(p, (s) => window.__lobby.held() === s, slug, 150000);
    chk(1, held, `a volume is chosen and held (${slug})`, ok === true ? '' : ok);
    if (!held) return;
    chk(1, await glyphLive(p, 60000), 'the READ glyph is live and shown for the held volume');
    if (!P.reducedMotion) await p.mouse.move(W - 4, 4);
    const calm = await settle(p); chk(1, calm, 'the camera, the glyph and the display come to rest after choosing the volume');
    await shot(p, '2-held');

    const sh = await p.evaluate(() => window.__t.shaders());
    chk(1, !!sh, 'the READ glyph is the reading pick\'s mesh.parent and has a material with uniforms', sh ? '' : 'no glyph material');
    chk(1, await p.evaluate(() => window.__t.glyph()?.name === 'ReadGlyph'), "the glyph is named 'ReadGlyph'", await p.evaluate(() => window.__t.glyph()?.name ?? null));
    chk(1, !!sh && !sh.keys.includes('uTime') && !/uTime/.test(sh.frag) && !/uTime/.test(sh.vert), "the glyph's material takes no uTime (not in its uniforms, not in its shader text)", sh ? { uniforms: sh.keys, inShader: /uTime/.test(sh.frag + sh.vert) } : 'no glyph material');
    chk(1, !!sh && ['uShow', 'uWord', 'uHover', 'uProgress'].every((k) => sh.keys.includes(k)), 'the glyph has the uniforms uShow, uWord, uHover, uProgress', sh?.keys ?? 'no glyph material');
    const w = await p.evaluate(() => window.__t.watch(1500));
    for (const k of ['uShow', 'uWord', 'uHover', 'uProgress']) {
      const known = w.lo[k] !== undefined;
      chk(1, known && Math.abs(w.hi[k] - w.lo[k]) < 1e-3, `${k} is unchanged over 1.5 s once settled`, known ? { min: +w.lo[k].toFixed(4), max: +w.hi[k].toFixed(4), samples: w.n } : 'the uniform does not exist');
    }

    if (!P.reducedMotion) {
      await p.evaluate(() => window.__t.mark()); await p.waitForTimeout(3000); const idle = await p.evaluate(() => window.__t.mark());
      chk(2, idle.fanFound && idle.sheetFound, "'ScanFan' and 'ScanSheet' exist in the scene (so that \"not visible\" means something)", { fan: idle.fanFound, sheet: idle.sheetFound });
      chk(2, !idle.fanSeen && !idle.sheetSeen, 'standing 3 s with nothing asked: ScanFan and ScanSheet are not visible', { fanSeen: idle.fanSeen, sheetSeen: idle.sheetSeen, state: idle.states });
      if (!phone) {
      const r0 = await readBox(p); await p.mouse.move(r0.cx - 40, r0.cy - 60); await p.mouse.move(r0.cx, r0.cy, { steps: 6 });
      const hov = await until(p, () => (window.__t.uni()?.uHover ?? 0) > 0.5, null, 15000);
      chk(1, hov, 'the pointer over the glyph raises uHover', await p.evaluate(() => window.__t.uni()?.uHover ?? null));
      await p.waitForTimeout(1500); const w2 = await p.evaluate(() => window.__t.watch(1000));
      chk(1, w2.lo.uHover !== undefined && Math.abs(w2.hi.uHover - w2.lo.uHover) < 1e-3, 'uHover has stopped easing 1.5 s after the pointer arrived', w2.lo.uHover === undefined ? 'no uHover' : { min: +w2.lo.uHover.toFixed(4), max: +w2.hi.uHover.toFixed(4) });
      }
    }
    await p.evaluate(() => window.__t.mark());
    const r = await readBox(p); let how = 'click';
    await p.mouse.move(r.cx, r.cy); await p.waitForTimeout(150); await tapAt(p, r.cx, r.cy);
    if (!(await until(p, () => window.__lobby.reader.state() !== 'closed', null, 10000))) { how = 'hook'; note('the READ press did nothing; carrying on with setFocus(READ pick)'); await p.evaluate(() => { const l = window.__lobby; l.setFocus(window.__t.reads()); }); }
    const open_ = await until(p, () => window.__lobby.reader.state() === 'open', null, 90000);
    chk(1, open_, `READ (${how}) opens the article`);
    if (!open_) return;
    const scan = await p.evaluate(() => window.__t.mark());
    await shot(p, '3-open');
    if (P.reducedMotion) {
      chk(6, scan.fanFound, "'ScanFan' exists in the scene (so that \"never visible\" means something)", { fan: scan.fanFound, sheet: scan.sheetFound });
      chk(6, !scan.fanSeen && !scan.sheetSeen, 'READ opens without ScanFan or ScanSheet ever being visible', { fanSeen: scan.fanSeen, sheetSeen: scan.sheetSeen, states: scan.states, samples: scan.n });
    } else {
      chk(2, scan.states.includes('scanning'), 'after READ the reader is scanning, then open', scan.states);
      chk(2, scan.both, 'ScanFan and ScanSheet are both visible while reader.state() is scanning', { fanFound: scan.fanFound, sheetFound: scan.sheetFound, fanSeen: scan.fanSeen, sheetSeen: scan.sheetSeen });
      chk(2, scan.maxUw !== null && scan.maxUw > 0.5, 'the glyph says SCANNING during the scan (uWord rises)', { maxUWord: scan.maxUw });
      chk(2, scan.maxUp !== null && scan.maxUp > 0.5, 'the glyph shows the scan\'s progress (uProgress rises)', { maxUProgress: scan.maxUp });
      const calm = await until(p, () => !!window.__t.reads()?.calm?.(), null, 60000); await p.waitForTimeout(500);
      await p.evaluate(() => window.__t.mark()); await p.waitForTimeout(1500); const after = await p.evaluate(() => window.__t.mark());
      const bm = await p.evaluate(async () => { const m = window.__t.obj('ReadBeam')?.material?.uniforms; if (!m) return null; const g = () => [m.uK?.value, m.uFlow?.value]; const a = g(); await new Promise((r) => setTimeout(r, 1500)); return { before: a, after: g() }; });
      chk(2, !!bm && bm.before.every((x) => typeof x === 'number') && bm.before.every((x, i) => Math.abs(x - bm.after[i]) < 1e-4), "once open and calm, the beam's uK and uFlow (ReadBeam) are unchanged over 1.5 s", bm ?? "no 'ReadBeam' with uniforms");
      chk(2, calm && !after.fanSeen && !after.sheetSeen, 'once open and settled, ScanFan and ScanSheet are not visible', { settled: calm, fanSeen: after.fanSeen, sheetSeen: after.sheetSeen });
    }
    await p.keyboard.press('Escape'); if (phone) await poke(p, '.reader-close');
    await until(p, () => window.__lobby.reader.state() === 'closed', null, 20000); await p.waitForTimeout(500);
  });

  await guard(7, 'the hint after the first inspect', async () => {
    const st = await state(p), sh = await hintShown(p);
    chk(7, !!st && st.hint === '', 'after the first inspect display.state().hint is empty', st?.hint ?? 'no display.state()');
    chk(7, sh !== true, 'and the hint is not on the screen', sh === null ? 'no #hud .hint (gone)' : sh);
    const there = await goRoom(p, 'projects');
    chk(7, there, 'went on to Fabrication (no page load)');
    await p.waitForTimeout(1500); const s2 = await state(p);
    const task = content.rooms.projects.hint[phone ? 'touch' : 'pointer'];
    chk(7, !!task && s2?.hint === task && task.includes('Object memory'), 'Fabrication gives its own hint for the clock', s2?.hint ?? 'no display.state()');
    await inspectHint(task);
  });

  await guard(3, 'Fabrication', async () => {
    await p.evaluate(() => window.__lobby.setFocus(null)); await settle(p, 60000);
    await shot(p, '4-fab');
    await setLabels(p, false);
    const all = await cands(p, siteData.projects), good = all.filter((c) => c.ok);
    chk(3, all.every((c) => c.title), 'every model has a project title', all.map((c) => [c.name, c.title]));
    if (good.length < all.length) note(`Fabrication: ${all.length - good.length} of ${all.length} picks cannot be pointed at from the room's view (behind another pick, off screen or too big); they are skipped: ${all.filter((c) => !c.ok).map((c) => `#${c.i} ${c.type}${c.self ? '' : ' (covered)'}${c.behind ? ' (off view)' : ''}`).join(', ')}`);
    chk(3, good.length >= 2, 'at least two picks of Fabrication can be pointed at (the test can run)', { picks: all.length, pointable: good.length });
    if (phone) {
      const c = good[0]; if (!c) return;
      await p.evaluate(() => window.__t.mark()); await p.touchscreen.tap(c.x, c.y);
      const named = await namedProject(p, c);
      await p.waitForTimeout(1200); await p.evaluate(() => window.__t.mark()); const st = await state(p);
      chk(5, named, `the tap focused the pick and the bar names it (${c.name})`, st?.named ?? 'no display.state()');
      await settle(p, 60000); await shot(p, '5-tapped');
      const first = await barBox(p); const nextLeft = first.next?.l, prevLeft = first.prev?.l;
      chk(5, first.named?.shown === true && first.named?.inside === true, '#named is visible and inside the window', first.named);
      const seen = [];
      for (let k = 0; k < 6; k++) {
        const before = (await barBox(p)).count?.text;
        const ok = await poke(p, '#next'); if (ok !== true) { chk(5, false, 'the test could press #next', ok); break; }
        await until(p, (t) => document.querySelector('#count')?.textContent !== t, before, 30000); await p.waitForTimeout(500);
        const bx = await barBox(p), s = await state(p); seen.push({ k, next: bx.next?.l, prev: bx.prev?.l, named: bx.named, st: s?.named });
      }
      chk(5, seen.length > 0 && seen.every((q) => q.next !== undefined && Math.abs(q.next - nextLeft) < 0.5 && Math.abs(q.prev - prevLeft) < 0.5), '#next and #prev stay at the same x while the tour is stepped', { first: [prevLeft, nextLeft], steps: seen.map((q) => [q.prev, q.next]) });
      chk(5, seen.every((q) => q.named?.shown && q.named.inside), '#named is visible and inside the window at every stop', seen.filter((q) => !q.named?.shown || !q.named.inside).map((q) => ({ k: q.k, named: q.named })));
      chk(5, seen.every((q) => q.named?.text && q.named.title === q.named.text && q.named.full === q.st), '#named says the name of the pick in focus at every stop', seen.map((q) => [q.named?.text, q.st]));
      chk(5, seen.every((q) => !q.named?.over || (q.named.title && q.named.title.length >= q.named.text.length)), 'a name that is cut is carried whole in its title', seen.filter((q) => q.named?.over).map((q) => [q.named.text, q.named.title]));
      const lens = seen.map((q) => q.named?.text?.length ?? 0); note(`names met on the tour (${Math.max(0, ...lens)} characters at most): ${seen.map((q) => q.named?.text).join(' | ')}`);
      await shot(p, '6-bar');
      return;
    }
    const c = good[0]; if (!c) return;
    await p.mouse.move(c.x - 30, c.y - 30); await p.mouse.move(c.x, c.y, { steps: 6 }); await p.mouse.down(); await p.mouse.up();
    const named = await namedProject(p, c);
    chk(3, named, `the click focuses the pick: #named is its name (${c.name})`, await p.evaluate(() => document.getElementById('named')?.textContent ?? 'no #named'));
    const cnt = await p.evaluate(() => document.getElementById('count')?.textContent.trim()), mm = /^(\d+) \/ (\d+)$/.exec(cnt ?? '');
    chk(3, !!mm && +mm[1] >= 1 && +mm[1] <= +mm[2], '#count says "i / n"', cnt);
    await settle(p, 90000); await p.waitForTimeout(600);
    const resting = await state(p);
    chk(3, !!resting && resting.named.startsWith(c.title), 'with the pointer resting on the pick in focus the display still names it', resting);
    await shot(p, '8-clicked');
  });

  if (!phone && !P.reducedMotion) await guard(1, 'an exhibit in Fabrication', async () => {
    const i = await p.evaluate(() => window.__lobby.picks.findIndex((q) => q.source && !q.reads));
    chk(1, i >= 0, 'Fabrication has a pick that offers something to read', i);
    if (i < 0) return;
    await p.evaluate((i) => { const l = window.__lobby; l.setFocus(null); l.setFocus(l.picks[i]); }, i);
    await expectReadAction(p, false);
    chk(1, await p.locator('#enter').getAttribute('aria-label') === 'Read project', 'the active exhibit has one named read action');
    await p.mouse.move(W - 4, 4); const calm = await settle(p); chk(1, calm, 'an exhibit in focus: the display comes to rest');
    await shot(p, '9-exhibit');
    const sh = await p.evaluate(() => window.__t.shaders());
    chk(1, !!sh && !sh.keys.includes('uTime') && !/uTime/.test(sh.frag + sh.vert), "an exhibit in focus: the glyph's material takes no uTime", sh ? { uniforms: sh.keys } : 'no glyph material');
    const w = await p.evaluate(() => window.__t.watch(1500));
    for (const k of ['uShow', 'uWord', 'uHover', 'uProgress']) { const known = w.lo[k] !== undefined; chk(1, known && Math.abs(w.hi[k] - w.lo[k]) < 1e-3, `an exhibit in focus: ${k} is unchanged over 1.5 s`, known ? { min: +w.lo[k].toFixed(4), max: +w.hi[k].toFixed(4) } : 'the uniform does not exist'); }
    await p.evaluate(() => window.__t.mark()); await p.waitForTimeout(3000); const idle = await p.evaluate(() => window.__t.mark());
    chk(2, !idle.fanSeen && !idle.sheetSeen, 'an exhibit in focus 3 s with nothing asked: ScanFan and ScanSheet are not visible', { fanSeen: idle.fanSeen, sheetSeen: idle.sheetSeen });
  });

  if (!phone && !P.reducedMotion) await guard(4, 'names and verbs', async () => {
    await p.evaluate(() => window.__lobby.setFocus(null));
    await setLabels(p, true);
    const need = ['read', 'inspect', 'catalogue', 'choose', 'open', 'write', 'enter', 'stops', 'sealed'], missing = need.filter((k) => typeof D?.[k] !== 'string' || !D[k]);
    chk(4, !!D && missing.length === 0 && !!D.hint?.pointer && !!D.hint?.touch, 'content.json has a "display" object with the verbs, the catalogue name and the hint', D ? { missing } : 'no "display" in content.json');
    const verbs = new Set(need.filter((k) => k !== 'stops' && typeof D?.[k] === 'string').map((k) => D[k]));
    for (const [id, path] of ROOMS) {
      if (!(await goRoom(p, id))) { chk(4, false, `${path} opens (${id})`); continue; }
      await p.waitForTimeout(500);
      const picks = await p.evaluate(() => window.__lobby.picks.map((q, i) => ({ i, reads: !!q.reads, name: q.name ?? null, verb: q.verb ?? null, door: !!q.door, type: q.mesh?.geometry?.type ?? null })));
      const rest = picks.filter((q) => !q.reads), bad = rest.filter((q) => typeof q.name !== 'string' || !q.name.trim() || typeof q.verb !== 'string' || !q.verb.trim());
      chk(4, rest.length > 0 && bad.length === 0, `${path}: every pick (${rest.length}) has a non-empty name and verb`, bad.slice(0, 6).map((q) => `#${q.i} ${q.type} name=${JSON.stringify(q.name)} verb=${JSON.stringify(q.verb)}`));
      const loud = rest.filter((q) => q.name && q.verb && (q.name !== q.name.toUpperCase() || q.verb !== q.verb.toUpperCase()));
      chk(4, rest.length > 0 && loud.length === 0 && rest.every((q) => q.name), `${path}: names and verbs are in capitals, as shown`, loud.slice(0, 4).map((q) => [q.name, q.verb]));
      const odd = rest.filter((q) => id === 'about' && q.name === 'TELESCOPE'
        ? q.verb !== 'VIEW EARTH'
        : q.verb && !verbs.has(q.verb) && !/^\d+ /.test(q.verb) && !(D?.stops && q.verb === D.stops));
      chk(4, rest.length > 0 && D && odd.length === 0, `${path}: every pick uses a display verb, a stop count or the telescope's VIEW EARTH action`, odd.slice(0, 4).map((q) => [q.name, q.verb]));
      for (const q of picks.filter((x) => x.reads)) chk(4, q.name === '', `${path}: the reading pick has the name ''`, JSON.stringify(q.name));
      const hs = (await state(p))?.hint, own = content.rooms[id].hint?.pointer;
      chk(7, hs === (own ?? ''), own ? `${path}: the room's own hint stands (the map has not been turned by hand)` : `${path}: no hint (something has been inspected)`, hs);
      if (id === 'writing') {
        const named = await until(p, () => !!document.querySelector('.picks [data-pin="name"] [data-kind="terminal"]'), null, 30000);
        chk(4, named, 'the Library labels the catalogue');
      }
      const cue = (await state(p))?.cue;
      chk(4, cue === null, `${path}: no duplicate cue for a named pick`, cue);
    }
    await goRoom(p, 'writing'); const term = await p.evaluate(() => { const q = window.__lobby.picks.find((x) => x.options); return q ? [q.name, q.verb] : null; });
    chk(4, !!D && term?.[0] === D.catalogue && term?.[1] === D.choose, "the Library's terminal is the catalogue: it chooses a volume", term);
    await goRoom(p, 'comms'); const cm = await p.evaluate(() => { const q = window.__lobby.picks.find((x) => x.cta); return q ? [q.name, q.verb, document.querySelector('#comms')?.dataset.mode] : null; });
    chk(4, !!D && cm?.[0] === content.rooms?.comms?.comms?.title.toUpperCase() && cm?.[1] === (cm?.[2] === 'links' ? D.open : D.write), "Comms' field is named by comms.title (upper case) and says OPEN (links only) or WRITE (a message box: mail or send)", cm);
    await goRoom(p, 'lobby'); const dr = await p.evaluate(() => window.__lobby.picks.filter((q) => q.door).map((q) => [q.door.label, q.name, q.verb, !!q.door.stops, !!q.door.to]));
    chk(4, !!D && dr.length > 0 && dr.every(([label, n, v, st, to]) => n === label && (v === (st ? D.stops.replace('{n}', '') : to ? D.enter : D.sealed) || (st && /^\d+ /.test(v)))), "Atrium's doors are named by their label and say ENTER, n STOPS or sealed", dr);
    await shot(p, 'atrium');
  });

  chk(8, errs.length === 0, 'no console error, page error or failed request', errs.slice(0, 5));
  S.finish();
});
