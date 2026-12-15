// Tests of the published page search and the read-only tools.
import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import type { Content } from '../engine/types.ts';
import { registerPortfolio, search, type PublishedPage } from './portfolio.ts';

const content: Content = JSON.parse(readFileSync(new URL('../../public/content.json', import.meta.url), 'utf8'));
const pages: PublishedPage[] = [
  { kind: 'home', title: 'Overview', path: '/', url: '/', markdown: '# Overview\n\nSee [robot memory](/portfolio/memory/).' },
  { kind: 'project', title: 'Robot memory', path: '/portfolio/memory/', url: '/portfolio/memory/',
    markdown: '# Robot memory\n\n[Original page](/portfolio/memory/)\n\nOne test in San José with two cameras.' },
  { kind: 'post', title: 'Storage', path: '/blog/storage/', url: '/blog/storage/', markdown: '# Storage\n\nOne storage test.' },
];

const names = [
  'search_portfolio', 'read_portfolio_page', 'inspect_clock_view', 'compare_detector_settings',
  'query_coding_benchmarks', 'simulate_homelab', 'calculate_station',
];

type Registry = Parameters<typeof registerPortfolio>[0];
type Tool = Parameters<Registry['registerTool']>[0];

async function registry(enabled = true, read = vi.fn(async () => pages)) {
  const tools = new Map<string, Tool>();
  const controller = new AbortController();
  const context: Registry = {
    registerTool(tool, { signal }) {
      tools.set(tool.name, tool);
      signal.addEventListener('abort', () => tools.delete(tool.name));
    },
  };
  await registerPortfolio(context, { ...content, agent: { enabled } }, controller.signal, read);
  return { tools, read, controller };
}

test('terms must appear together on one page and accents and case do not block a match', () => {
  expect(search(pages, 'JOSE cameras').map((r) => r.path)).toEqual(['/portfolio/memory/']);
  expect(search(pages, 'cameras storage')).toEqual([]);
  expect(search(pages, 'robot memory').map((r) => r.path)).toEqual(['/portfolio/memory/', '/']);
  expect(search(pages, '')).toHaveLength(3);
  expect(search(pages, 'cameras')[0]?.excerpt).toContain('San José');
});

test('the project path is searchable even when the heading uses different words', () => {
  const pilot = { ...pages[1]!, title: 'Looking again', path: '/portfolio/robot-scene-memory/', markdown: 'A robot checks an object.' };
  expect(search([pages[0]!, pilot], 'robot memory')[0]?.path).toBe(pilot.path);
});

test('the reader registers immediately while search acknowledgement is pending', async () => {
  let release!: () => void;
  const gate = new Promise<void>(done => { release = done; });
  const registered: string[] = [];
  const read = vi.fn(async () => pages);
  const pending = registerPortfolio({
    registerTool(tool) {
      registered.push(tool.name);
      if (tool.name === 'search_portfolio') return gate;
    },
  }, { ...content, agent: { enabled: true } }, new AbortController().signal, read);
  expect(registered).toEqual(names);
  expect(read).not.toHaveBeenCalled();
  release();
  await pending;
});

test('a disabled bridge registers no tools and sends no requests', async () => {
  const { tools, read } = await registry(false);
  expect(tools.size).toBe(0);
  expect(read).not.toHaveBeenCalled();
});

test('read-only tools share a lazy index and cannot follow unlisted paths', async () => {
  const { tools, read, controller } = await registry();
  expect([...tools.keys()]).toEqual(names);
  expect([...tools.values()].every((tool) => tool.annotations.readOnlyHint && tool.annotations.untrustedContentHint)).toBe(true);
  const find = tools.get('search_portfolio')!, page = tools.get('read_portfolio_page')!;
  expect(read).not.toHaveBeenCalled();
  expect(await find.execute({ query: 'q'.repeat(161) })).toHaveProperty('error');
  expect(await page.execute({ path: [] })).toHaveProperty('error');
  expect(read).not.toHaveBeenCalled();
  const [matches, found] = await Promise.all([find.execute({ query: 'cameras' }), page.execute({ path: pages[1]!.path })]);
  expect(matches).toMatchObject({ results: [{ title: pages[1]!.title }] });
  expect(found).toEqual(pages[1]);
  expect(await page.execute({ path: '/unlisted/' })).toHaveProperty('error');
  for (const name of names.slice(2)) expect(await tools.get(name)!.execute({}), name).toHaveProperty('error');
  expect(await page.execute({ path: 'data:text/plain,Hello' })).toHaveProperty('error');
  expect(read).toHaveBeenCalledOnce();
  controller.abort();
  expect(tools.size).toBe(0);
});

test('the index can load after a temporary failure', async () => {
  const read = vi.fn(async () => pages).mockRejectedValueOnce(new Error('offline'));
  const { tools } = await registry(true, read);
  const page = tools.get('read_portfolio_page')!;
  await expect(page.execute({ path: '/' })).rejects.toThrow('offline');
  expect(await page.execute({ path: '/' })).toEqual(pages[0]);
  expect(read).toHaveBeenCalledTimes(2);
});

test('search separates abbreviations from longer words and omits the next article', () => {
  const contact = { ...pages[0]!, kind: 'page' as const, path: '/contact/', title: 'Contact', markdown: '[Résumé (PDF)](/resume/)' };
  const article = { ...pages[1]!, markdown: 'OpenCV pipeline. No train set. An application.\n\nNext project · [Juju tools](/portfolio/juju/)' };
  const works = [article, contact];
  for (const q of ['CV', 'resume', 'contact information']) expect(search(works, q).map((p) => p.path)).toEqual(['/contact/']);
  for (const q of ['ap', 'AI', 'juju', 'tools']) expect(search(works, q)).toEqual([]);
  expect(search(works, 'opencv')[0]?.path).toBe(article.path);
});

test('purpose and topic matches rank above incidental terms without hiding exact technical queries', () => {
  const profile = { ...pages[0]!, kind: 'page' as const, path: '/about/', title: 'About', markdown: 'University and research.' };
  const post = { ...pages[2]!, markdown: '## The profile\nManage your LXD profile. Edit the profile.' };
  const work = { ...pages[1]!, path: '/portfolio/robot-scene-memory/', markdown: 'ML and the camera.' };
  const all = [post, work, profile];
  expect(search(all, 'profile')[0]?.path).toBe(profile.path);
  expect(search(all, 'LXD profile')[0]?.path).toBe(post.path);
  expect(search(all, 'machine learning')[0]?.path).toBe(work.path);
  expect(search(all, 'computer vision')[0]?.path).toBe(work.path);
  expect(search(all, 'vision profile')).toEqual([]);
});

test('status searches filter by the project record and writing searches include the actual posts', () => {
  const active = { ...pages[1]!, status: 'active' as const, markdown: 'I completed this round of tests.' };
  const complete = { ...pages[1]!, path: '/portfolio/finished/', status: 'completed' as const };
  const article = { ...pages[2]!, markdown: 'My active project and completed projects.' };
  const all = [active, complete, article];
  expect(search(all, 'completed projects').map((p) => p.path)).toEqual([complete.path]);
  expect(search(all, 'active projects').map((p) => p.path)).toEqual([active.path]);
  expect(search(all, 'technical writing').map((p) => p.path)).toEqual([article.path]);
  expect(search(all, 'shipped projects')).toEqual([]);
  expect(search(all, 'active projects')[0]?.status).toBe('active');
});

test('demo searches give the actual project and experiment link ahead of incidental mentions', () => {
  const result = { ...pages[1]!, demo: { label: 'Find the clock', url: '/portfolio/?view=3d&model=robot-scene-memory&try=1' } };
  const list = [pages[0]!, { ...pages[2]!, markdown: 'I presented demos.' }, result];
  for (const query of ['demos', 'interactive demos', '3D experiments', 'robot demo', 'find the clock', 'clock demo']) {
    expect(search(list, query)[0]).toMatchObject({ path: result.path, demo: result.demo });
  }
  const all = search(list, '');
  expect(all.filter((p) => p.demo)).toHaveLength(1);
  expect(all[0]).not.toHaveProperty('demo');
  expect(search(list, 'interactive demos')).toHaveLength(1);
});

test('only listed pages can be read through a section, file name or model link', async () => {
  const root = { ...pages[0]!, path: '/portfolio/', url: '/portfolio/' };
  const work = { ...pages[1]!, path: '/portfolio/robot-scene-memory/' };
  const read = vi.fn(async () => [root, work]);
  const { tools } = await registry(true, read);
  const reader = tools.get('read_portfolio_page')!;
  for (const path of ['/portfolio', '/portfolio/#projects', '/portfolio/index.html', '/portfolio/index.md?view=read']) {
    expect(await reader.execute({ path })).toBe(root);
  }
  expect(await reader.execute({ path: '/portfolio/?model=robot-scene-memory&view=3d' })).toBe(work);
  for (const path of ['/portfolio/?model=homelab&view=3d', '/missing/index.md', '//portfolio/', 'data:text/plain,test', '/pages.json', '']) {
    expect(await reader.execute({ path })).toHaveProperty('error');
  }
  expect(read).toHaveBeenCalledOnce();
});
