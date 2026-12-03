// Measurement of the frames after a room change: the longest frame in the first second after the cover lifts, the WebGL calls and the browser tasks inside it
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const base = ((process.argv[2] !== '-' && process.argv[2]) || process.env.ORIGIN || 'http://127.0.0.1:8080').replace(/\/?$/, '/');
const RUNS = +(process.argv[3] || 3), TRACE = process.argv[4] === 'trace', ONLY = (process.argv[5] || '').split(',').filter(Boolean);
const STEADY_AT = 3000, STEADY_FOR = 2000, QUERY = '?shot=hero&scale=1&tier=0';
const ROOMS = ['about', 'projects', 'experience', 'writing', 'comms'];
const args = ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
function hooks() {
  const W = window, P = WebGL2RenderingContext.prototype;
  W.__frames = []; W.__calls = []; W.__gl = 0; W.__raf = 0;
  const big = new Set(['texImage2D', 'texImage3D', 'texSubImage2D', 'texSubImage3D', 'compressedTexImage2D', 'compressedTexImage3D', 'compressedTexSubImage2D', 'compressedTexSubImage3D', 'texStorage2D', 'texStorage3D', 'renderbufferStorage', 'renderbufferStorageMultisample', 'linkProgram', 'compileShader', 'generateMipmap', 'bufferData', 'readPixels', 'getProgramParameter', 'getShaderParameter', 'blitFramebuffer']);
  const bytes = (name, a) => {
    const last = a[a.length - 1];
    if (ArrayBuffer.isView(last)) return last.byteLength;
    if (name === 'bufferData' && ArrayBuffer.isView(a[1])) return a[1].byteLength;
    if (last && typeof last === 'object' && 'width' in last) return last.width * last.height * 4;
    if (name === 'texStorage2D') return a[3] * a[4] * 4;
    if (name === 'texStorage3D') return a[3] * a[4] * a[5] * 4;
    if (name === 'renderbufferStorage') return a[2] * a[3] * 4;
    if (name === 'renderbufferStorageMultisample') return a[1] * a[3] * a[4] * 4;
    return 0;
  };
  for (const name of Object.getOwnPropertyNames(P)) {
    const d = Object.getOwnPropertyDescriptor(P, name);
    if (!d || typeof d.value !== 'function' || name === 'constructor') continue;
    const f = d.value;
    P[name] = function (...a) {
      const t = performance.now(), r = f.apply(this, a), dt = performance.now() - t;
      W.__gl += dt;
      if (dt > 0.25 || big.has(name)) { W.__calls.push([t, name, dt, bytes(name, a), a[0] === this.TEXTURE_2D_ARRAY || a[0] === this.TEXTURE_3D ? 3 : 2]); if (W.__calls.length > 200000) W.__calls.splice(0, 100000); }
      return r;
    };
  }
  const raf = W.requestAnimationFrame.bind(W);
  W.requestAnimationFrame = (cb) => raf((ts) => { const t = performance.now(); try { cb(ts); } finally { W.__raf += performance.now() - t; } });
  const tick = () => {
    const L = W.__lobby;
    W.__frames.push([performance.now(), L?.mode?.().room ?? null, L?.renderer?.info.render.frame ?? 0, W.__gl, W.__raf, !!document.querySelector('#loader.done')]);
    if (W.__frames.length > 20000) W.__frames.splice(0, 10000);
    raf(tick);
  };
  raf(tick);
}
async function traced(p, cdp, fn) {
  if (!cdp) return [await fn(), null];
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,toplevel,gpu,disabled-by-default-gpu.service,v8.execute', transferMode: 'ReturnAsStream' });
  const r = await fn();
  const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok));
  await cdp.send('Tracing.end');
  const { stream } = await done;
  let text = '';
  for (;;) { const c = await cdp.send('IO.read', { handle: stream, size: 1 << 22 }); text += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data; if (c.eof) break; }
  await cdp.send('IO.close', { handle: stream });
  const j = JSON.parse(text);
  return [r, Array.isArray(j) ? j : j.traceEvents];
}
const GENERIC = /^(RunTask|ThreadControllerImpl::RunTask|Scheduler::RunTask|ThreadPool_RunTask|RunMicrotasks|HandlePostMessage|GPUTask|GpuChannel::ExecuteDeferredRequest|TaskGraphRunner::RunTask|SequenceManager.*|ThreadController.*)$/;
function inTrace(events, mark, a, b) {
  const stamp = events.find((e) => e.name === 'TimeStamp' && e.args?.data?.message === mark.label);
  if (!stamp) return null;
  const off = stamp.ts / 1000 - mark.at, threads = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads.set(e.pid + ':' + e.tid, e.args.name);
  const by = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur) continue;
    const s = e.ts / 1000 - off, t = s + e.dur / 1000;
    if (t < a || s > b) continue;
    const th = threads.get(e.pid + ':' + e.tid) || '?';
    if (!/CrRendererMain|CrGpuMain|VizCompositor|DedicatedWorker/.test(th) || GENERIC.test(e.name)) continue;
    const name = e.name === 'FunctionCall' ? 'FunctionCall ' + (e.args?.data?.functionName || '') + ' ' + String(e.args?.data?.url || '').split('/').pop() + ':' + (e.args?.data?.lineNumber ?? '') : e.name;
    const k = th.replace(/\d+$/, '') + ' | ' + name, ms = Math.min(t, b) - Math.max(s, a);
    by.set(k, (by.get(k) || 0) + ms);
  }
  return [...by].sort((x, y) => y[1] - x[1]).slice(0, 18).map(([k, ms]) => k + ' ' + ms.toFixed(1));
}
async function visit(p, cdp, id, kind) {
  const label = 'arrival:' + id + ':' + kind;
  const [r, events] = await traced(p, cdp, async () => {
    const t0 = await p.evaluate(([r, label]) => { const t = performance.now(); console.timeStamp(label); window.__mark = t; window.__lobby.enter(r); return t; }, [id, label]);
    await p.waitForFunction((r) => window.__lobby?.mode().room === r && window.__lobby.ready() >= 0 && document.querySelector('#loader.done'), id, { timeout: 150000, polling: 100 });
    await p.waitForTimeout(STEADY_AT + STEADY_FOR + 300);
    return p.evaluate((t) => ({ t0: t, f: window.__frames.filter((x) => x[0] >= t - 50), c: window.__calls.filter((x) => x[0] >= t - 50) }), t0);
  });
  const { t0, f, c } = r;
  let first = -1;
  for (let i = 1; i < f.length; i++) if (f[i][1] === id && f[i][5] && f[i][2] > f[i - 1][2]) { first = i; break; }
  const tf = f[first][0], ivals = [];
  for (let i = first + 1; i < f.length; i++) if (f[i - 1][0] < tf + 1000) ivals.push([f[i - 1][0], f[i][0], f[i][3] - f[i - 1][3], f[i][4] - f[i - 1][4], i - first]);
  const steady = [];
  for (let i = 1; i < f.length; i++) if (f[i - 1][0] >= tf + STEADY_AT && f[i][0] <= tf + STEADY_AT + STEADY_FOR) steady.push(f[i][0] - f[i - 1][0]);
  const worst = ivals.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m), ivals[0]);
  const [a, b] = worst, sum = new Map();
  for (const x of c) if (x[0] >= a && x[0] < b) { const k = x[1] + (x[4] === 3 ? '3' : ''); const s = sum.get(k) || [0, 0, 0]; s[0] += x[2]; s[1]++; s[2] += x[3]; sum.set(k, s); }
  const gl = [...sum].sort((x, y) => y[1][0] - x[1][0]).slice(0, 8).map(([k, s]) => k + ' ' + s[0].toFixed(1) + 'ms x' + s[1] + ' ' + Math.round(s[2] / 1024) + 'KB');
  const uploads = c.filter((x) => x[0] >= tf && x[0] <= tf + 1000 && /^(compressedT|texI|texSubI|texS)/.test(x[1]));
  const out = { id, kind, toFirst: +(tf - t0).toFixed(1), longest1s: +(b - a).toFixed(1), at: worst[4], steady: +median(steady).toFixed(1), glMs: +worst[2].toFixed(1), rafMs: +worst[3].toFixed(1), gl,
    uploads1s: uploads.length, uploadKB1s: Math.round(uploads.reduce((s, x) => s + x[3], 0) / 1024), uploadMs1s: +uploads.reduce((s, x) => s + x[2], 0).toFixed(1),
    top: ivals.map((x) => [x[4], +(x[1] - x[0]).toFixed(1)]).sort((x, y) => y[1] - x[1]).slice(0, 4) };
  out.ratio = +(out.longest1s / out.steady).toFixed(2);
  if (events) out.trace = inTrace(events, { label, at: t0 }, a, b);
  console.log(JSON.stringify(out));
  return out;
}
async function page(b, path) {
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { process.exitCode = 1; console.error('[pageerror]', e.message); });
  await p.addInitScript(hooks);
  await p.goto(base + path + QUERY);
  await p.waitForFunction(() => window.__lobby?.ready?.() >= 1 && document.querySelector('#loader.done'), null, { timeout: 150000 });
  await p.waitForTimeout(2000);
  return { ctx, p, cdp: TRACE ? await ctx.newCDPSession(p) : null };
}
const want = (id) => !ONLY.length || ONLY.includes(id);
const all = [];
for (let run = 1; run <= RUNS; run++) {
  const b = await chromium.launch({ args });
  if (want('lobby')) {
    const { ctx, p, cdp } = await page(b, 'about/');
    all.push({ run, ...(await visit(p, cdp, 'lobby', 'first')) });
    await ctx.close();
  }
  const { ctx, p, cdp } = await page(b, '');
  for (const id of ROOMS) all.push({ run, ...(await visit(p, want(id) ? cdp : null, id, 'first')) });
  all.push({ run, ...(await visit(p, want('lobby') ? cdp : null, 'lobby', 'revisit')) });
  for (const id of ROOMS) all.push({ run, ...(await visit(p, want(id) ? cdp : null, id, 'revisit')) });
  await ctx.close(); await b.close();
}
console.log('arrival: room kind toFirst longest1s steady ratio uploads1s uploadKB1s runs(longest@frame/steady)');
const rows = [];
for (const id of ['lobby', ...ROOMS]) for (const kind of ['first', 'revisit']) {
  const xs = all.filter((x) => x.id === id && x.kind === kind);
  if (!xs.length) continue;
  const m = (k) => median(xs.map((x) => x[k]));
  const row = { id, kind, toFirst: m('toFirst'), longest1s: m('longest1s'), steady: m('steady'), ratio: +(m('longest1s') / m('steady')).toFixed(2), uploads1s: m('uploads1s'), uploadKB1s: m('uploadKB1s'), runs: xs.map((x) => x.longest1s + '@' + x.at + '/' + x.steady).join(' ') };
  rows.push(row);
  console.log('arrival:', id, kind, row.toFirst, row.longest1s, row.steady, row.ratio, row.uploads1s, row.uploadKB1s, row.runs);
}
const fit = rows.filter((r) => r.ratio <= 1.5).length;
console.log('arrival: ' + fit + ' of ' + rows.length + ' arrivals have the longest frame at most 1.5 times the steady frame');
writeFileSync('/out/arrival.json', JSON.stringify({ all, rows }, null, 1) + '\n');
