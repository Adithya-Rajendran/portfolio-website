// End-to-end spec of memory across room changes: the heap, the DOM nodes and the GPU objects over six rounds of the six rooms
import type { CDPSession, Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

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
  await page.click(`#hud nav a[data-room="${id}"]`);
  await settled(page, id);
}

async function sample(page: Page, cdp: CDPSession, round: number): Promise<Sample> {
  await page.waitForTimeout(1500);
  for (let i = 0; i < 4; i++) {
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(150);
  }
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const gpu = await page.evaluate(() => {
    const lobby = (window as any).__lobby, { memory, programs } = lobby.renderer.info;
    let retired = 0;
    lobby.scene?.traverse((o: any) => { for (const m of [o.material].flat()) if (m?.userData?.retired) retired++; });
    return { geometries: memory.geometries as number, textures: memory.textures as number, programs: programs.length as number, links: (window as any).__links as number, retired };
  });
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
    await page.goto('/?shot=hero&rollat=20');
    await settled(page, 'lobby');
    const samples = [await sample(page, cdp, 0)];
    for (let round = 1; round <= ROUNDS; round++) {
      for (const id of ROOMS) await go(page, id);
      await go(page, 'lobby');
      samples.push(await sample(page, cdp, round));
    }
    const lines = samples.map((s) => `memory: round ${s.round} heap ${mb(s.heap)} MB, ${s.nodes} nodes, ${s.listeners} listeners, ${s.geometries} geometries, ${s.textures} textures, ${s.programs} programs, ${s.links} program links, ${s.retired} retired materials in the scene`);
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
    for (const s of samples.slice(1)) {
      expect({ round: s.round, geometries: s.geometries, textures: s.textures }).toEqual({ round: s.round, geometries: samples[0].geometries, textures: samples[0].textures });
    }
  });
});
