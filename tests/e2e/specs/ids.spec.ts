// End-to-end spec of the ids that the page adds at run time, against RUNTIME_IDS and the reserved prefixes of the page generator.
import { viewPath } from '../helpers/browser.ts';
import { readdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { RESERVED_PREFIXES, RUNTIME_IDS } from '../../../src/pages/site/ids.ts';
import { expect, test } from '../fixtures/site.ts';

const LONG = { timeout: 150_000 };
const post = readdirSync(new URL('../../../data/posts/', import.meta.url)).filter((f) => f.endsWith('.md')).sort()[0].slice(0, -3);

const recorder = (reserved: string[]) => {
  const seen = new Set<string>();
  const look = () => {
    for (const el of document.querySelectorAll('[id]')) {
      if (el.closest('#page, #reader > *') || reserved.some((p) => el.id.startsWith(p))) continue;
      seen.add(el.id);
    }
  };
  (window as any).__ids = () => (look(), [...seen].sort());
  setInterval(look, 100);
};

async function made(p: Page, path: string, ready: (p: Page) => Promise<unknown>) {
  const source = await (await p.request.get(path)).text();
  const shell = [...source.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  await p.addInitScript(recorder, RESERVED_PREFIXES);
  await p.goto(path, { waitUntil: 'domcontentloaded' });
  await ready(p);
  await p.waitForTimeout(2000);
  return (await p.evaluate(() => (window as any).__ids())).filter((id: string) => !shell.includes(id)) as string[];
}

test.describe('runtime ids', () => {
  test.beforeEach(({ profile }) => test.skip(profile.name !== 'desktop', 'one browser is enough for the ids'));

  test('runtime ids in the room, directory, model controls, reader and Comms are all reserved', async ({ browser, baseURL }) => {
    test.setTimeout(400_000);
    const seen = new Set<string>();
    const visit = async (path: string, ready: (p: Page) => Promise<unknown>) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, baseURL });
      const p = await ctx.newPage();
      for (const id of await made(p, path, ready)) seen.add(id);
      await ctx.close();
    };
    await visit(viewPath('/'), (p) => p.waitForFunction(() => (window as any).__lobby?.ready?.() >= 1, undefined, LONG));
    await visit(viewPath(`/blog/${post}/`), (p) => p.waitForFunction(() => (window as any).__lobby?.reader.state() === 'open', undefined, LONG));
    await visit(viewPath('/portfolio/'), async (p) => {
      await p.waitForFunction(() => window.__lobby?.ready() === 1 && !!document.querySelector('#loader.done'), undefined, LONG);
      await p.locator('.open-points').click(LONG);
      await expect(p.locator('#directory-title')).toBeVisible();
      await p.locator('#directory [data-object]').filter({ hasText: 'Object memory' }).first().click();
      await expect(p.locator('#angles .try-clock')).toBeVisible(LONG);
      await expect(p.locator('#enter')).toBeVisible(LONG);
      await p.evaluate(() => (window as any).__ids());
      await p.getByRole('button', { name: 'Next room stop', exact: true }).click(LONG);
      await p.locator('#angles .try-study').click(LONG);
      const experiment = p.locator('#experiment');
      await expect(experiment).toBeVisible();
      await expect(experiment).toHaveAttribute('aria-labelledby', 'study-title');
      await expect(experiment.locator('#study-title')).toBeVisible();
    });
    await visit(viewPath('/experience/'), async (p) => {
      await p.waitForFunction(() => window.__lobby?.ready() === 1 && !!document.querySelector('#loader.done'), undefined, LONG);
      await p.locator('.open-points').click(LONG);
      await p.locator('#directory [data-object]').filter({ hasText: /Canonical/i }).click(LONG);
      await expect(p.locator('#route-card canvas')).toBeVisible(LONG);
      await expect(p.locator('#route-card')).toHaveAccessibleName(/Canonical/i);
    });
    await visit(viewPath('/contact/'), (p) => p.waitForSelector('section#comms', { state: 'attached', ...LONG }));
    const extra = [...seen].filter((id) => !RUNTIME_IDS.includes(id)).sort();
    expect(extra, 'ids that the page adds but RUNTIME_IDS does not list').toEqual([]);
    for (const id of [
      'hud', 'brand', 'inspectbar', 'named', 'reader', 'comms', 'cue', 'enter', 'count', 'directory', 'directory-title',
      'angles', 'clock-test', 'clock-question', 'clock-note', 'experiment', 'study-title', 'route-card',
    ]) expect(seen.has(id), id).toBe(true);
  });
});
