// Checklist and page helpers that the specs ported from the browser scripts share
// @ts-nocheck
import { expect } from '@playwright/test';
import { ReaderPage, StationPage, sleep } from '../pages/station.ts';

export { sleep };
export const ORIGIN = (process.env.ORIGIN || `http://127.0.0.1:${process.env.PORT || '8080'}`).replace(/\/$/, '');
export const GPU_ARGS = ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];
export const streamAbort = (r) => r.failure()?.errorText === 'net::ERR_ABORTED' && /^\/assets\/[^/]+\/tex\/[^/]+\.ktx2$/.test(new URL(r.url()).pathname);
export const json = async (path) => (await fetch(`${ORIGIN}${path}`)).json();
export async function load() {
  const [portfolio, profile, content, blog] = await Promise.all([json('/portfolio/index.json'), json('/profile.json'), json('/content.json'), json('/blog/index.json')]);
  return { projects: portfolio.projects, profile, content, posts: blog.posts };
}

export function profileOf(profile) {
  return { viewport: { width: profile.width, height: profile.height }, phone: profile.phone, ...(profile.still ? { reducedMotion: 'reduce' } : {}) };
}

export function checklist(name) {
  const results = [];
  let profile = name;
  const show = (d) => (d === '' || d === undefined ? '' : ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)));
  const S = {
    results,
    profile: (n) => { profile = n; },
    chk(item, ok, what, detail = '') {
      results.push({ profile, item, ok: !!ok, what, detail });
      if (!ok) console.log(`  FAIL [${profile} ${item}] ${what}${show(detail)}`);
      return !!ok;
    },
    note: (m) => console.log(`  note: ${m}`),
    async guard(item, what, fn) {
      try { await fn(); } catch (e) { S.chk(item, false, `${what}: the test could not go on`, String(e.message).split('\n')[0]); }
    },
    finish() {
      const bad = results.filter((r) => !r.ok).map((r) => `[${r.profile} ${r.item}] ${r.what}${show(r.detail)}`);
      expect(bad, `${results.length - bad.length} of ${results.length} checks pass`).toEqual([]);
      expect(results.length, 'the spec made its checks').toBeGreaterThan(0);
    },
  };
  return S;
}

export const spy = () => {
  const P = CanvasRenderingContext2D.prototype, ft = P.fillText, fr = P.fillRect, cr = P.clearRect;
  const reset = (c, x, y, w, h) => { if (x === 0 && y === 0 && w >= c.canvas.width && h >= c.canvas.height) c.canvas.__t = []; };
  P.fillText = function (s, x, y, ...r) { (this.canvas.__t ??= []).push([String(s), x, y]); return ft.call(this, s, x, y, ...r); };
  P.fillRect = function (x, y, w, h) { reset(this, x, y, w, h); return fr.call(this, x, y, w, h); };
  P.clearRect = function (x, y, w, h) { reset(this, x, y, w, h); return cr.call(this, x, y, w, h); };
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) { (window.__canvases ??= new Set()).add(this); return gc.apply(this, a); };
};

const st = (p) => new StationPage(p);
export const open = async (ctx, path, id, errs, opts = {}) => (await StationPage.open(ctx, path, id, errs, opts)).page;
export const inRoom = (p, id, timeout) => st(p).inRoom(id, timeout);
export const until = (p, fn, arg, timeout) => st(p).until(fn, arg, timeout);
export const poke = (p, sel, phone) => st(p).poke(sel, phone);
export const tapAt = (p, x, y, phone) => st(p).tapAt(x, y, phone);
export const snap = (p) => new ReaderPage(p).snap();
export const readBox = (p) => st(p).readBox();
export const settledBox = (p) => st(p).settledBox();
export const rayHits = (p, x, y) => st(p).rayHits(x, y);
export const readNow = (p, phone, how, timeout) => st(p).readNow(phone, how, timeout);
export const focus = (p, i) => st(p).focus(i);
export const sources = (p) => st(p).sources();
export const frameChecks = (p, W, H) => new ReaderPage(p).frameChecks(W, H);
export const leave = (p, phone) => st(p).leave(phone);
export const dstate = (p) => st(p).dstate();
export const camStill = (p, timeout) => st(p).camStill(timeout);

export async function readPick(p, phone, i, how) {
  await focus(p, i);
  const ready = await until(p, () => { const q = window.__lobby.picks.find((x) => x.reads); return q.live() && q.mesh.parent.visible; }, null, 20000);
  const box = await settledBox(p), before = await snap(p), reads = await p.evaluate(() => window.__lobby.picks.findIndex((q) => q.reads)), hits = await rayHits(p, box.cx, box.cy);
  let r = await readNow(p, phone, how), fell = false;
  if (!r.ok && how === 'glyph') { fell = true; await focus(p, i); await p.waitForTimeout(1500); r = await readNow(p, phone, 'button'); }
  return { ready, box, before, hits, reads, glyphOk: hits.some((h) => h[0] === reads), ok: r.ok, fell, how };
}
export async function leaveAndSnap(p, phone) { const ok = await leave(p, phone); await p.waitForTimeout(1000); return { ok, s: await snap(p) }; }
