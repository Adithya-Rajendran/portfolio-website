// The hashes of the shader sources of every material in each room, one line for each room and switch set
import { roomURL } from './roompath.mjs';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const origin = (process.env.ORIGIN || 'http://127.0.0.1:8080').replace(/\/$/, '');
const rooms = (await (await fetch(`${origin}/content.json`)).json()).rooms;
const sets = process.argv.slice(2).length ? process.argv.slice(2) : ['', 'skip=live', 'skip=lampgrid', 'skip=zpre,storms,dust,shaft'];
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const b = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const all = {};
let failed = 0;
try {
  for (const set of sets) {
    for (const [id, room] of Object.entries(rooms)) {
      const p = await b.newPage({ viewport: { width: 960, height: 540 } });
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(roomURL(`${origin}${room.path}${set ? `?${set}` : ''}`));
      await p.waitForFunction((want) => window.__lobby?.ready() > 0 && window.__lobby.mode().room === want, id, { polling: 100, timeout: 180000 });
      const mats = await p.evaluate(() => {
        const out = [], seen = new Set();
        window.__lobby.scene.traverse((o) => {
          for (const m of [o.material].flat()) {
            if (!m || seen.has(m)) continue;
            seen.add(m);
            out.push({ type: m.type, vs: m.vertexShader ?? '', fs: m.fragmentShader ?? '', uniforms: Object.keys(m.uniforms ?? {}).sort().join(',') });
          }
        });
        return out;
      });
      const lines = mats.map((m) => `${m.type} ${sha(m.vs)} ${sha(m.fs)} ${sha(m.uniforms)}`).sort();
      const key = `${set || 'default'} ${id}`;
      all[key] = lines;
      if (errors.length) { failed++; console.log(`FAIL ${key}: ${errors.join(' | ')}`); }
      console.log(`${key}: ${mats.length} materials, ${new Set(lines).size} distinct, sources ${sha(lines.join('\n'))}`);
      await p.close();
    }
  }
} finally { await b.close(); }
writeFileSync('/out/shaders.json', JSON.stringify(all, null, 1));
console.log(`all: ${sha(JSON.stringify(all))}`);
process.exitCode = failed ? 1 : 0;
