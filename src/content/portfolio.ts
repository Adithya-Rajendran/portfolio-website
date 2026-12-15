// Read-only WebMCP tools for the published portfolio pages.
import type { Experiment } from './experiment-data.ts';
import { experimentTools } from './experiment-tools.ts';
import { linkedModel } from './locations.ts';
import { agentOn } from '../app/agent/later.ts';
import type { Content } from '../engine/types.ts';

export interface PublishedPage {
  path: string;
  url: string;
  title: string;
  kind: 'home' | 'page' | 'post' | 'project' | 'blog' | 'portfolio';
  markdown: string;
  status?: 'active' | 'completed';
  experiment?: Experiment;
  demo?: { label: string; url: string };
}

type Input = Record<string, unknown>;
type ExperimentTool = ReturnType<typeof experimentTools>[number];
type Reply = { results: ReturnType<typeof search> } | PublishedPage | { error: string } | Awaited<ReturnType<ExperimentTool['execute']>>;
type Tool = {
  name: string;
  description: string;
  inputSchema: Input;
  execute(input: Input): Promise<Reply>;
  annotations: { readOnlyHint: true; untrustedContentHint: true };
};
type Registry = { registerTool(tool: Tool, options: { signal: AbortSignal }): void | Promise<void> };

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const tokens = /[\p{L}\p{M}\d]+[+#]*/gu;
const aliases = new Map<string, string>([
  ['demos', 'demo'], ['completed', 'complete'], ['articles', 'article'], ['experiments', 'experiment'],
  ['cv', 'resume'], ['k8s', 'kubernetes'], ['availability', 'available'], ['bio', 'biography'],
  ['robots', 'robot'], ['robotic', 'robotics'], ['agents', 'agent'], ['detectors', 'detector'],
  ['occlusions', 'occlusion'], ['occluded', 'occlusion'], ['internships', 'internship'], ['projects', 'project'], ['posts', 'post'], ['benchmarks', 'benchmark'],
]);
const keyOf = (token: string) => aliases.get(token) ?? token;
const terms = (s: string) => new Set((fold(s).match(tokens) ?? []).map(keyOf));
const roles: Record<string, string> = {
  '/about/': 'profile biography education',
  '/experience/': 'work jobs employment history career education skills qualifications',
  '/contact/': 'contact information reach availability hiring internship GitHub LinkedIn résumé',
  '/station/': 'engineering drawings blueprints CAD plans station design',
  '/portfolio/': 'portfolio projects',
  '/blog/': 'technical writing articles posts notes',
  '/portfolio/robot-scene-memory/': 'robotic perception computer vision occlusion',
  '/portfolio/driving-detection-evaluation/': 'computer vision ML detection',
  '/portfolio/local-coding-agent-benchmarks/': 'local AI benchmark',
  '/portfolio/gmail-spam-filter/': 'ML classification',
};
const phrases = [
  ['machine learning', 'ml'], ['artificial intelligence', 'ai'], ['curriculum vitae', 'resume'],
] as const;
const words = (markdown: string) => markdown
  .replace(/^Next (?:project|post) · \[[\s\S]*$/m, '')
  .replace(/^.*\[Original page\].*$/gm, '')
  .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
  .replace(/^#+ /gm, '').replace(/[*_\x60\\]/g, ' ').replace(/\s+/g, ' ').trim();
const annotations = { readOnlyHint: true, untrustedContentHint: true } as const;

function indexPage(page: PublishedPage) {
  const source = words(page.markdown), body = fold(source);
  const hits = new Map<string, { at: number; count: number }>();
  for (const match of source.matchAll(tokens)) {
    const key = keyOf(fold(match[0])), hit = hits.get(key);
    if (hit) hit.count++;
    else hits.set(key, { at: match.index, count: 1 });
  }
  for (const [phrase, key] of phrases) {
    const at = body.indexOf(phrase);
    if (at >= 0 && !hits.has(key)) hits.set(key, { at, count: 1 });
  }
  const title = terms(page.title);
  const headings = terms([...page.markdown.matchAll(/^##+ (.*)$/gm)].map((m) => words(m[1]!)).join(' '));
  const slug = terms(page.path.split('/').at(-2) ?? '');
  const role = terms(roles[page.path] ?? '');
  if (page.kind === 'post') for (const term of ['technical', 'writing', 'article', 'blog']) role.add(term);
  if (page.path === '/experience/' && hits.has('canonical')) role.add('canonical');
  if (page.status) role.add(keyOf(page.status));
  if (page.demo) for (const term of terms('interactive 3D demo experiment ' + page.demo.label)) role.add(term);
  return { source, body, hits, title, headings, slug, role };
}

const cache = new WeakMap<PublishedPage, ReturnType<typeof indexPage>>();

function excerptAt(source: string, at: number) {
  const start = at > 70 ? source.lastIndexOf(' ', at - 55) + 1 : 0;
  const end = source.length > start + 240 ? source.lastIndexOf(' ', start + 240) : source.length;
  return (start ? '…' : '') + source.slice(start, end > start ? end : start + 240) + (end < source.length ? '…' : '');
}

export function search(pages: PublishedPage[], query: string) {
  let phrase = fold(query.trim());
  for (const [name, key] of phrases) phrase = phrase.replaceAll(name, key);
  const all = [...terms(phrase)];
  const author = terms(pages.find((p) => p.kind === 'home')?.title ?? '');
  const keys = all.every((word) => author.has(word)) ? all : all.filter((word) => !author.has(word));
  const filter = keys.includes('project') ? keys.find((k) => k === 'complete' || k === 'active') : undefined;
  return pages.flatMap((p) => {
    const { path, url, title, kind, demo, status } = p;
    if (filter && (!status || keyOf(status) !== filter)) return [];
    if (!keys.length) return [{ score: 0, path, url, title, kind, demo, status, excerpt: '' }];
    const entry = cache.get(p) ?? indexPage(p);
    cache.set(p, entry);
    let score = kind === 'page' && keys.every((k) => entry.role.has(k)) ? 13 : 0, at = Infinity;
    for (const key of keys) {
      const hit = entry.hits.get(key);
      const label = (entry.title.has(key) ? 16 : 0) + (entry.slug.has(key) ? 10 : 0)
        + (entry.role.has(key) ? 11 : 0) + (entry.headings.has(key) ? 5 : 0) + (kind === key ? 1 : 0);
      if (!label && !hit) return [];
      score += label + Math.min(3, hit?.count ?? 0);
      if (hit) at = Math.min(at, hit.at);
    }
    const exact = keys.length > 1 ? entry.body.indexOf(phrase) : -1;
    if (fold(title) === fold(query.trim())) score += 10;
    if (exact >= 0) { at = exact; score += 4; }
    if (at < 240) score += 4;
    score += kind === 'post' || kind === 'project' ? 2 : kind === 'page' ? 1 : 0;
    return [{ score, title, kind, path, url, demo, status, excerpt: excerptAt(entry.source, Number.isFinite(at) ? at : 0) }];
  }).sort((a, b) => b.score - a.score).slice(0, keys.length ? 8 : pages.length)
    .map(({ title, kind, path, url, demo, status, excerpt }) => ({ title, kind, path, url, ...(status && { status }), ...(demo && { demo }), ...(excerpt && { excerpt }) }));
}

function publication(pages: PublishedPage[], input: string) {
  const target = input.split('#', 1)[0]!;
  const path = target.split('?', 1)[0]!;
  if (!path) return;
  const page = path.replace(/\/index\.(?:html|md)$/, '/').replace(/([^/])$/, '$1/');
  const found = pages.find((p) => p.path === page || p.url === page);
  if (!found) return;
  const model = linkedModel(found.path, target.slice(path.length));
  return model ? pages.find((p) => p.path === '/portfolio/' + model + '/') : found;
}

export async function registerPortfolio(registry: Registry, content: Content, signal: AbortSignal,
  fetchPages = async (): Promise<PublishedPage[]> => {
    const response = await fetch('/pages.json', { signal });
    if (!response.ok) throw new Error('The published pages are unavailable.');
    return response.json();
  }) {
  if (signal.aborted || !agentOn(content)) return;
  let index: Promise<PublishedPage[]> | undefined;
  const pages = () => index ??= fetchPages().catch((error: unknown) => { index = undefined; throw error; });
  const tools: Tool[] = [
    {
      name: 'search_portfolio',
      description: 'Find the author’s projects, writing, station design, experience and contact information. Search for “interactive demos” for direct links to experiments. Omit the query for a list of published pages.',
      inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Keywords to look for in the title or text.', maxLength: 160 } }, additionalProperties: false },
      async execute({ query = '' }) {
        if (typeof query !== 'string' || query.length > 160) return { error: 'Use up to 160 characters for the search terms.' };
        return { results: search(await pages(), query.trim()) };
      },
      annotations,
    },
    {
      name: 'read_portfolio_page',
      description: 'Read a published portfolio page in Markdown with a link to its source. Defaults to the current page.',
      inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'A published URL or path such as /experience/ or /blog/index.md. Section links return the full page.', maxLength: 512 } }, additionalProperties: false },
      async execute({ path = location.pathname + location.search }) {
        if (typeof path !== 'string' || path.length > 512) return { error: 'Use a published page path.' };
        const found = publication(await pages(), path);
        return found ?? { error: 'No published page matches that path.' };
      },
      annotations,
    },
    ...experimentTools(pages).map((tool) => ({ ...tool, annotations })),
  ];
  await Promise.all(tools.map(async (tool) => registry.registerTool(tool, { signal })));
}
