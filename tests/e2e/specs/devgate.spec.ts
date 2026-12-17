// End-to-end spec of the switches in the address: a public host ignores them, a local host obeys them
// @ts-nocheck
import { chromium } from '@playwright/test';
import { expect, test } from '../fixtures/site.ts';
import { GPU_ARGS, ORIGIN } from '../helpers/kit.ts';

test('devgate: the switches of the address work only off a public host', async ({ profile }) => {
  test.skip(profile.name !== 'desktop', 'the switches are checked once, on the desktop');
  test.setTimeout(600_000);
  const origin = new URL(ORIGIN), port = origin.port || '80';
  const PUBLIC_HOST = 'www.example.com';
  const QUERY = '?view=3d&bloom=0&tier=1&shot=hero&scale=1&skip=bloom&debug=1';
  const b = await chromium.launch({ args: [...GPU_ARGS, `--host-resolver-rules=MAP ${PUBLIC_HOST} 127.0.0.1`] });
  const bad = [];
  const look = async (host, path, query) => {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } });
    await p.goto(`http://${host}:${port}${path}${query}`);
    await p.waitForFunction(() => document.querySelector('#loader')?.dataset.failed || (window.__lobby?.mode().room && document.querySelector('#loader.done')), null, { timeout: 120000 });
    const r = await p.evaluate(() => {
      const { post, gov, mode } = window.__lobby;
      return {
        host: location.hostname, search: location.search, room: mode().room, uBloom: post.mFinal.uniforms.uBloom.value,
        fxaa: !!post.fxaa, temporal: !!post.temporal, msaa: post.msaa, tier: gov.tier, tierPinned: gov.tierPinned, scalePinned: gov.scalePinned,
      };
    });
    await p.close(); return r;
  };
  const check = (name, ok, got) => { if (!ok) bad.push(`${name} ${JSON.stringify(got)}`); console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(got)); };
  try {
    const prod = await look(PUBLIC_HOST, '/about/', QUERY), local = await look('127.0.0.1', '/about/', QUERY);
    check('public host: the path opens its room', prod.room === 'about', prod);
    check('public host: ?bloom=0 ignored (authored 0.0375)', prod.uBloom === 0.0375, prod);
    check('public host: the tier and scale stay automatic', prod.tierPinned === false && prod.scalePinned === false, prod);
    check('public host: the renderer follows the automatic tier', prod.tier === 0 ? !prod.fxaa && prod.msaa === 4 : prod.tier === 1 && prod.fxaa !== prod.temporal && prod.msaa === 0, prod);
    check('localhost: the path opens its room', local.room === 'about', local);
    check('localhost: ?bloom=0 honoured', local.uBloom === 0, local);
    check('localhost: the tier and scale are pinned', local.tierPinned === true && local.scalePinned === true, local);
    check('localhost: ?tier=1 honoured', local.tier === 1 && local.fxaa !== local.temporal && local.msaa === 0, local);
    const gone = `?${new URLSearchParams([['view', '3d'], ['room', 'about'], ['shot', 'hero'], ['scale', '1']])}`;
    for (const host of [PUBLIC_HOST, '127.0.0.1']) {
      const r = await look(host, '/', gone);
      check(`${host}: the room query opens the Atrium and the address stays`, r.room === 'lobby' && r.search === gone, r);
    }
  } finally { await b.close(); }
  expect(bad).toEqual([]);
});
