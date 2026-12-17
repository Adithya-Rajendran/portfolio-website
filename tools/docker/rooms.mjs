// Check of room switching without a page load
import { roomURL } from './roompath.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { streamAbort } from './reqfail.mjs';
const base = (process.argv[2] || process.env.ORIGIN || 'http://127.0.0.1:8080').replace(/\/?$/, '/');
const b = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const fail=(...msg)=>{process.exitCode=1;console.error(...msg);};
p.on('pageerror',e=>fail('[pageerror]',e.message));p.on('requestfailed',r=>streamAbort(r) || fail('[failed]',r.url()));p.on('response',r=>{if(r.status()>=400)fail('[http]',r.status(),r.url());});
p.on('console',m=>{if(m.type()==='error')fail('[error]',m.text());});
const state = () => p.evaluate(() => { globalThis.gc?.(); const L = window.__lobby; return { room: L.mode().room, url: location.search, same: window.__marker === 1,
  geo: L.renderer.info.memory.geometries, tex: L.renderer.info.memory.textures, programs: L.renderer.info.programs.length, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6), title: document.title, h1: document.querySelector('#hud [role="heading"][aria-level="1"]')?.textContent ?? '' }; });
let marked=false;
const arrive = async (id) => { await p.waitForFunction((r) => window.__lobby?.mode().room === r && window.__lobby.ready() >= 1, id, { timeout: 120000 }); await p.waitForTimeout(1500); if(marked) assert(await p.evaluate(()=>window.__marker===1),'A room change reloaded the page'); };
await p.goto(roomURL(base + '?shot=hero&scale=1')); await arrive('lobby'); await p.evaluate(() => { window.__marker = 1; }); marked=true;
console.log('start        ', JSON.stringify(await state()));
await p.click('nav a[data-room="projects"]'); await arrive('projects'); console.log('nav link     ', JSON.stringify(await state()));
await p.goBack(); await arrive('lobby'); console.log('back button  ', JSON.stringify(await state()));
await p.goForward(); await arrive('projects'); console.log('forward      ', JSON.stringify(await state()));
async function throughDoor(label, to) {
  let x, y; const i = await p.evaluate((l) => window.__lobby.picks.findIndex((q) => q.door?.label === l), label);
  assert(i >= 0, `Missing the ${label} door`);
  for (let n = 0; n < 4; n++) {
    [x, y] = await p.evaluate((k) => {
      const l = window.__lobby, door = l.picks[k], [a, b, c, d] = door.bounds();
      const ray = new window.__modules.THREE.Raycaster();
      const meshes = l.picks.filter((q) => !q.live || q.live()).map((q) => q.mesh);
      for (const row of [.5, .25, .75, .1, .9]) for (const col of [.5, .25, .75, .1, .9]) {
        const pt = a.clone().lerp(b, col).lerp(c.clone().lerp(d, col), row).project(l.camera);
        const x = (pt.x + 1) * innerWidth / 2, y = (1 - pt.y) * innerHeight / 2;
        if (pt.z > 1 || document.elementFromPoint(x, y)?.id !== 'scene') continue;
        ray.setFromCamera(pt, l.camera);
        if (ray.intersectObjects(meshes, false)[0]?.object === door.mesh) return [x, y];
      }
      throw new Error('No visible point on the ' + door.name + ' door');
    }, i);
    await p.mouse.move(x, y); await p.waitForTimeout(1200);
  }
  await p.mouse.click(x, y); await p.waitForTimeout(1300);
  console.log(`  at the ${label} door:`, await p.evaluate(() => document.getElementById('ways').textContent));
  await arrive(to); console.log(`door ${label.padEnd(8)}`, JSON.stringify(await state()));
}
await p.evaluate(() => window.__lobby.enter('lobby')); await arrive('lobby');
const marker = p.locator('.picks [data-pin="name"] [data-kind="door"] .point-name').filter({ hasText: 'Projects' });
await marker.waitFor({ state: 'visible' });
const point = await marker.evaluate((el) => {
  const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
});
assert(point, 'Projects marker is covered');
await p.mouse.click(point.x, point.y);
await arrive('projects');
await p.locator('.room-toggle').click();
await p.getByRole('tab', { name: 'Settings' }).click();
await p.locator('.label-toggle').click();
await p.getByRole('button', { name: 'Close directory' }).click();
await throughDoor('ATRIUM', 'lobby');
await p.locator('.room-toggle').click();
await p.click('nav a[data-room="writing"]'); await arrive('writing'); await throughDoor('ATRIUM','lobby');
for (let round = 1; round <= 3; round++) for (const id of ['about', 'experience', 'projects', 'writing', 'comms', 'lobby']) {
  await p.evaluate((r) => window.__lobby.enter(r), id); await arrive(id);
  const s = await state(); console.log(`round ${round} ${id.padEnd(10)}`, JSON.stringify({ geo: s.geo, tex: s.tex, programs: s.programs, heapMB: s.heapMB, same: s.same }));
}
await p.screenshot({ path: '/out/rooms_end.png' });
await b.close();
