// The scripts that each page requests before the first draw into the canvas of the station, with their sizes in gzip
import { roomURL } from './roompath.mjs';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const origin = (process.env.ORIGIN || 'http://127.0.0.1:8080').replace(/\/$/, '');
const [site = '/site', ...pages] = process.argv.slice(2);
const sizes = new Map();
const gz = (path) => {
  if (!sizes.has(path)) {
    let n = null;
    try { n = gzipSync(readFileSync(site + path), { level: 9 }).length; } catch {}
    sizes.set(path, n);
  }
  return sizes.get(path);
};

const WATCH = () => {
  performance.setResourceTimingBufferSize(100_000);
  const P = WebGL2RenderingContext.prototype, bound = new WeakMap(), bind = P.bindFramebuffer;
  P.bindFramebuffer = function (target, fb) {
    if (target === this.FRAMEBUFFER || target === this.DRAW_FRAMEBUFFER) bound.set(this, fb);
    return bind.call(this, target, fb);
  };
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'blitFramebuffer']) {
    const draw = P[name];
    P[name] = function (...args) {
      if (window.__drawnAt === undefined && !bound.get(this) && this.canvas.id === 'scene') window.__drawnAt = performance.now();
      if (window.__introAt === undefined && window.__lobby?.ready() > 0) window.__introAt = performance.now();
      return draw.apply(this, args);
    };
  }
};

const b = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  for (const path of pages.length ? pages : ['/']) {
    const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => { failed = true; console.error('[pageerror] ' + path + ' ' + e.message); });
    await p.addInitScript(WATCH);
    await p.goto(roomURL(origin + path));
    await p.waitForFunction(() => window.__drawnAt !== undefined && window.__introAt !== undefined, null, { timeout: 300_000 });
    await p.waitForTimeout(1000);
    const r = await p.evaluate(() => ({
      drawn: window.__drawnAt, intro: window.__introAt,
      js: performance.getEntriesByType('resource').filter((e) => /\.m?js$/.test(new URL(e.name).pathname)).map((e) => [new URL(e.name).pathname, e.startTime]),
      marks: Object.fromEntries([['scripts', /\.m?js$/], ['content', /\/content\.json$/], ['scene', /\/scene\.json$/], ['glb', /\.glb(?:\.gz)?$/], ['ktx2', /\.ktx2$/]].map(([k, re]) => {
        const es = performance.getEntriesByType('resource').filter((e) => re.test(new URL(e.name).pathname) && e.startTime < window.__drawnAt);
        return [k, es.length ? [Math.round(Math.min(...es.map((e) => e.startTime))), Math.round(Math.max(...es.map((e) => e.responseEnd)))] : null];
      })),
    }));
    await ctx.close();
    const first = [...new Set(r.js.filter(([, at]) => at < r.drawn).map(([u]) => u))];
    const intro = [...new Set(r.js.filter(([, at]) => at < r.intro).map(([u]) => u))];
    const sum = (list) => list.reduce((a, u) => a + (gz(u) ?? 0), 0);
    const missing = first.filter((u) => gz(u) === null);
    if (missing.length) { failed = true; console.error('[missing] ' + path + ' ' + missing.join(' ')); }
    console.log(JSON.stringify({ path, drawnMs: Math.round(r.drawn), introMs: Math.round(r.intro), gzip: sum(first), files: first.length, introGzip: sum(intro), introFiles: intro.length, marks: r.marks, first: first.map((u) => [u, gz(u)]) }));
  }
} finally {
  await b.close();
}
if (failed) process.exitCode = 1;
