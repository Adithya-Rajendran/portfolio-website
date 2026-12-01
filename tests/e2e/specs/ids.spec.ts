// End-to-end spec of the ids that the page adds at run time, against RUNTIME_IDS of tools/site.py.
import { readFileSync, readdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/site.ts';

const LONG = { timeout: 150_000 };
const site = readFileSync(new URL('../../../tools/site.py', import.meta.url), 'utf8');
const RUNTIME_IDS = [...site.match(/^RUNTIME_IDS = \(([^)]*)\)/m)![1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
const shell = [...readFileSync(new URL('../../../index.html', import.meta.url), 'utf8').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const post = readdirSync(new URL('../../../data/posts/', import.meta.url)).filter((f) => f.endsWith('.md')).sort()[0].slice(0, -3);

const recorder = () => {
  const seen = new Set<string>();
  const look = () => {
    for (const el of document.querySelectorAll('[id]')) {
      if (el.closest('#page, #reader > *') || el.id.startsWith('ui-sdk-') || el.id === 'tmp-hide') continue;
      seen.add(el.id);
    }
  };
  (window as any).__ids = () => (look(), [...seen].sort());
  setInterval(look, 100);
};

async function made(p: Page, path: string, ready: (p: Page) => Promise<unknown>) {
  await p.addInitScript(recorder);
  await p.goto(path);
  await ready(p);
  await p.waitForTimeout(2000);
  return (await p.evaluate(() => (window as any).__ids())).filter((id: string) => !shell.includes(id)) as string[];
}

test.describe('runtime ids', () => {
  test.beforeEach(({ profile }) => test.skip(profile.name !== 'desktop', 'one browser is enough for the ids'));

  test('the ids that the page adds in a room, in the reader and in Comms are all in RUNTIME_IDS', async ({ browser }) => {
    test.setTimeout(400_000);
    const seen = new Set<string>();
    const visit = async (path: string, ready: (p: Page) => Promise<unknown>) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, baseURL: process.env.ORIGIN ?? `http://127.0.0.1:${process.env.PORT || 8080}` });
      const p = await ctx.newPage();
      for (const id of await made(p, path, ready)) seen.add(id);
      await ctx.close();
    };
    await visit('/', (p) => p.waitForFunction(() => (window as any).__lobby?.ready?.() >= 1, undefined, LONG));
    await visit(`/blog/${post}/`, (p) => p.waitForFunction(() => (window as any).__lobby?.reader.state() === 'open', undefined, LONG));
    await visit('/contact/', (p) => p.waitForSelector('section#comms', { state: 'attached', ...LONG }));
    const extra = [...seen].filter((id) => !RUNTIME_IDS.includes(id)).sort();
    expect(extra, 'ids that the page adds but RUNTIME_IDS does not list').toEqual([]);
    for (const id of ['hud', 'brand', 'inspectbar', 'named', 'reader', 'comms', 'cue']) expect(seen.has(id), id).toBe(true);
  });
});