// End-to-end spec of memory across room changes: the heap, the DOM nodes and the GPU objects over six rounds of the six rooms
import { chooseRoom, viewPath } from '../helpers/browser.ts';
import type { CDPSession, Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

test.use({ trace: 'off' });

const ROOMS = ['about', 'projects', 'experience', 'writing', 'comms'];
const ROUNDS = 6;
const EARLY = 0.15;
const PROGRAM_LIMIT = 256;

interface Sample {
  round: number;
  heap: number;
  nodes: number;
  listeners: number;
  geometries: number;
  textures: number;
  fx: 'full' | 'cheap' | 'off';
  targets: number[];
  temporal: boolean;
  programs: number;
  links: number;
  retired: number;
}

const settled = (page: Page, id: string) =>
  page.waitForFunction(
    (r) => {
      const l = (window as any).__lobby;
      return l?.mode().room === r && !!document.querySelector('#loader.done') && l.scene?.userData.stream?.settled?.() !== false;
    },
    id,
    { timeout: 150_000, polling: 250 },
  );

async function go(page: Page, id: string): Promise<void> {
  await chooseRoom(page, id);
  await settled(page, id);
}

async function sample(page: Page, cdp: CDPSession, round: number): Promise<Sample> {
  await page.waitForTimeout(1500);
  for (let i = 0; i < 4; i++) {
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(150);
  }
  const snapshot = await page.waitForFunction(() => {
    const lobby = (window as any).__lobby, { memory, programs } = lobby.renderer.info;
    if (lobby.mode().room !== 'lobby' || !lobby.scene?.userData.stream?.settled()) return null;
    const post = lobby.post, buffers = post.effects?.targets();
    const resident = (texture: unknown) => Number(!!texture && !!lobby.renderer.properties.get(texture).__webglTexture);
    const temporal = !!post.temporal;
    const targets = [resident(post.scene.depthTexture), ...['fx-depth', 'fx-shafts', 'fx-combine', 'fx-streaks'].map((group) =>
      (buffers?.[group] ?? []).reduce((sum: number, rt: any) => sum + resident(rt.texture) + resident(rt.depthTexture), 0) as number)];
    let retired = 0;
    lobby.scene?.traverse((o: any) => { for (const m of [o.material].flat()) if (m?.userData?.retired) retired++; });
    return { temporal, geometries: memory.geometries as number, textures: memory.textures as number, fx: lobby.mode().fx as Sample['fx'], targets,
      programs: programs.length as number, links: (window as any).__links as number, retired };
  }, undefined, { polling: 150, timeout: 150_000 });
  const gpu = await snapshot.jsonValue();
  await snapshot.dispose();
  if (!gpu) throw new Error('The lobby texture sample was incomplete');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  return { round, heap: m.JSHeapUsedSize, nodes: m.Nodes, listeners: m.JSEventListeners, ...gpu };
}

const mb = (n: number) => (n / 1048576).toFixed(3);

test.describe('memory: nothing grows across room changes', () => {
  test.beforeEach(({ profile }) => {
    test.skip(profile.name !== 'desktop', 'one profile measures the memory');
  });

  test('six rounds over the six rooms keep the heap within its limit with no new DOM nodes, listeners or shader programs, no program linked again on a revisit, no retired material in the scene, and the lobby has the same GPU objects after each return', async ({ page }, testInfo) => {
    test.setTimeout(1_500_000);
    const errors = attachErrorCollector(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.addInitScript(() => {
      const link = WebGL2RenderingContext.prototype.linkProgram;
      (window as any).__links = 0;
      WebGL2RenderingContext.prototype.linkProgram = function (program) { (window as any).__links++; return link.call(this, program); };
    });
    await page.goto(viewPath('/?shot=hero&rollat=20'));
    await settled(page, 'lobby');
    const samples = [await sample(page, cdp, 0)];
    for (let round = 1; round <= ROUNDS; round++) {
      for (const id of ROOMS) await go(page, id);
      await go(page, 'lobby');
      samples.push(await sample(page, cdp, round));
    }
    const lines = samples.map((s) => `memory: round ${s.round} heap ${mb(s.heap)} MB, ${s.nodes} nodes, ${s.listeners} listeners, ${s.geometries} geometries, ${s.textures} textures (${s.fx} targets ${s.targets.join("/")}), ${s.programs} programs, ${s.links} program links, ${s.retired} retired materials in the scene`);
    const two = samples[2], last = samples[ROUNDS];
    const early = (last.heap - two.heap) / two.heap, grown = Math.max(...samples.slice(2).map((s) => s.nodes)) - two.nodes;
    const heard = Math.max(...samples.slice(2).map((s) => s.listeners)) - two.listeners;
    const programs = Math.max(...samples.slice(2).map((s) => s.programs)), newPrograms = programs - two.programs;
    lines.push(`memory: round ${ROUNDS} against round 2: heap ${(early * 100).toFixed(2)}%, nodes ${grown}, listeners ${heard}`);
    const relinked = last.links - samples[1].links, retired = Math.max(...samples.map((s) => s.retired));
    lines.push(`memory: programs at most ${programs} of ${PROGRAM_LIMIT}, ${newPrograms} new after round 2, ${relinked} program links in rounds 2 to ${ROUNDS}, ${retired} retired materials in the scene`);
    for (const line of lines) console.log(line);
    await testInfo.attach('memory.json', { body: JSON.stringify(samples, null, 1), contentType: 'application/json' });

    expect(errors).toEqual([]);
    expect(early, lines.join('\n')).toBeLessThanOrEqual(EARLY);
    expect(grown, lines.join('\n')).toBe(0);
    expect(heard, lines.join('\n')).toBe(0);
    expect(programs, lines.join('\n')).toBeLessThanOrEqual(PROGRAM_LIMIT);
    expect(newPrograms, lines.join('\n')).toBeLessThanOrEqual(0);
    expect(relinked, lines.join('\n')).toBe(0);
    expect(retired, lines.join('\n')).toBe(0);
    const required = samples[0].temporal
      ? { full: [1, 0, 1, 1, 5], cheap: [1, 0, 1, 1, 4], off: [1, 0, 0, 0, 0] }
      : { full: [0, 2, 1, 1, 5], cheap: [1, 0, 1, 1, 4], off: [0, 0, 0, 0, 0] };
    const lighting = (s: Sample) => required[s.fx].reduce((sum, count) => sum + count, 0);
    const base = samples[0].textures - lighting(samples[0]);
    for (const s of samples) {
      expect(s.temporal).toBe(samples[0].temporal);
      expect(s.targets, lines.join('\n')).toEqual(required[s.fx]);
      expect({ round: s.round, geometries: s.geometries, textures: s.textures }).toEqual({ round: s.round, geometries: samples[0].geometries, textures: base + lighting(s) });
    }
  });
});
