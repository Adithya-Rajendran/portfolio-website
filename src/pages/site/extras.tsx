// The files beside the pages: the RSS feed, the sitemap, llms.txt, the redirects and the résumé
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootLayers } from '../../content/experiments.ts';
import { study } from '../../content/locations.ts';
import { blocks, html, inline } from './article.tsx';
import type { Rec } from './data.ts';
import { humanDate, ordered } from './data.ts';
import { ContentError } from './errors.ts';
import { Doc, fileNames, parseInline, renderMarkdown } from './markdown.ts';
import { DATA, SITE } from './paths.ts';
import { capitalize, oneLine, quote } from './py.ts';

export const REDIRECTS: [string, string][] = [
  ['/blog/tags/*', '/blog/'],
  ['/resume', 'RESUME'], ['/resume/', 'RESUME'],
  ['/resume/view', 'RESUME'], ['/resume/view/', 'RESUME'],
  ['/resume/download', 'RESUME'], ['/resume/download/', 'RESUME'],
];

const XML_ILLEGAL = new RegExp('[' + [[0, 8], [11, 12], [14, 31], [0xfffe, 0xffff]].map(([a, b]) => String.fromCharCode(a!) + '-' + String.fromCharCode(b!)).join('') + ']', 'gu');

export function esc(s: unknown): string {
  return String(s).replace(XML_ILLEGAL, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

export function rfc822(iso: string): string {
  return new Date(iso + 'T00:00:00Z').toUTCString();
}

function modified(post: Rec): string {
  return post.revised || post.published;
}

function newest(posts: Rec[]): string | null {
  return posts.length ? posts.map(modified).reduce((a, b) => (b > a ? b : a)) : null;
}

export function absolute(text: string): string {
  return text.replace(/<(?:a|img|source)\b[^>]*>/g, (tag) => tag
    .replace(/\b(href|src)="\/(?!\/)/g, '$1="' + SITE + '/')
    .replace(/\bsrcset="([^"]*)"/g, (_, value: string) => 'srcset="' + value.replace(/(^|,\s*)\/(?!\/)/g, '$1' + SITE + '/') + '"'));
}

function postUrl(post: Rec): string {
  return SITE + '/blog/' + post.slug + '/';
}

function projectUrl(project: Rec): string {
  return SITE + '/portfolio/' + project.slug + '/';
}

function isFile(path: string): boolean {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
}

export function resume(profile: Rec): [string, Buffer] | null {
  const key = profile.resume;
  if (!key) return null;
  if (typeof key !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]*\.pdf$/.test(key)) {
    throw new ContentError('profile.json: resume must be a PDF file name without a folder');
  }
  const archived = /^[0-9a-f]{40}\.pdf$/.test(key);
  const name = archived ? fileNames().get(key) : key;
  const path = archived ? join(DATA, 'assets', 'files', key) : join(DATA, 'resume', key);
  if (!name || !isFile(path)) throw new ContentError('profile.json: missing résumé ' + key);
  if (name.includes('/') || name.includes('\\') || name.startsWith('.') || !name.toLowerCase().endsWith('.pdf')) {
    throw new ContentError('profile.json: the résumé ' + key + ' has an unusable original name: ' + name);
  }
  const pdf = readFileSync(path);
  if (pdf.toString('ascii', 0, 5) !== '%PDF-') throw new ContentError('profile.json: invalid PDF ' + key);
  return [name, pdf];
}

export function articleHtml(post: Rec, slugs: Set<string>): string {
  const [body] = renderMarkdown(post.body, 'post', 1, new Doc(post.slug + '.md', 1, [], slugs));
  const parts = [html(() => blocks(body))];
  if (post.changelog.length) {
    const doc = new Doc(post.slug + '.md, changes', null, [], slugs);
    const notes = post.changelog.map((c: Rec) => parseInline(c.note, doc));
    parts.push(html(() => <section><h2>Changes</h2><ul>{post.changelog.map((c: Rec, i: number) => (
      <li><time datetime={c.date}>{humanDate(c.date)}</time>{' '}<b>{capitalize(c.kind)}</b>{' '}{inline(notes[i])}</li>
    ))}</ul></section>));
  }
  return absolute(parts.join('\n'));
}

export function feedXml(posts: Rec[], profile: Rec): string {
  const name = profile.name, slugs = new Set<string>(posts.map((p) => p.slug));
  const title = name + ' — Writing';
  const stamp = newest(posts);
  const channel = ['<title>' + esc(title) + '</title>', '<link>' + SITE + '/blog/</link>',
    '<description>' + esc(profile.writing_description || title) + '</description>', '<language>en-us</language>'];
  if (stamp) channel.push('<lastBuildDate>' + rfc822(stamp) + '</lastBuildDate>');
  channel.push('<atom:link href="' + SITE + '/feed.xml" rel="self" type="application/rss+xml"/>');
  for (const p of posts) {
    const url = postUrl(p);
    channel.push('<item>');
    channel.push('  <title>' + esc(p.title) + '</title>', '  <link>' + url + '</link>', '  <guid isPermaLink="true">' + url + '</guid>',
      '  <pubDate>' + rfc822(p.published) + '</pubDate>', '  <dc:creator>' + esc(name) + '</dc:creator>');
    for (const t of p.tags) channel.push('  <category>' + esc(t) + '</category>');
    channel.push('  <description>' + esc(p.description) + '</description>', '  <content:encoded>' + esc(articleHtml(p, slugs)) + '</content:encoded>',
      '</item>');
  }
  const body = channel.map((line) => (line ? '    ' + line : line)).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" '
    + 'xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">\n  <channel>\n'
    + body + '\n  </channel>\n</rss>\n';
}

export function sitemapXml(posts: Rec[], projects: Rec[] = []): string {
  const stamp = newest(posts);
  const pages: [string, string | null][] = [[SITE + '/', null], [SITE + '/blog/', stamp], ...posts.map((p): [string, string] => [postUrl(p), modified(p)])];
  pages.push([SITE + '/about/', null], [SITE + '/portfolio/', null], ...ordered(projects).map((p): [string, null] => [projectUrl(p), null]));
  pages.push([SITE + '/experience/', null], [SITE + '/contact/', null], [SITE + '/station/', null]);
  const urls = pages.map(([u, d]) => '  <url>\n    <loc>' + esc(u) + '</loc>\n' + (d ? '    <lastmod>' + d + '</lastmod>\n' : '') + '  </url>\n').join('');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '</urlset>\n';
}

export function mdLinkText(s: unknown): string {
  return oneLine(s).replace(/([\\[\]])/g, '\\$1');
}

export function llmsTxt(posts: Rec[], profile: Rec, resumeName: string | null, projects: Rec[] = []): string {
  const name = profile.name;
  const models = new Set(projects.map((p) => study(p.slug)?.model));
  const out = ['# ' + oneLine(name), ''];
  if (profile.work_summary || profile.headline) out.push('> ' + oneLine(profile.work_summary || profile.headline), '');
  out.push('This is the personal site of ' + oneLine(name)
    + (profile.headline && profile.location ? ' (' + oneLine(profile.headline) + ', ' + oneLine(profile.location) + ').' : '.'),
  'Every page includes readable HTML. The 3D station is optional. Append index.md to any page URL ending in / for Markdown with a link to the original page.',
  '', '## Reading options', '',
  '- [Overview](' + SITE + '/index.md) — Profile, selected projects and recent writing',
  '- [Full text](' + SITE + '/llms-full.txt) — All published pages, projects and posts in one file',
  '- [Pages as JSON](' + SITE + '/pages.json) — Each record lists the title, canonical URL, page type, Markdown text and any interactive demo',
  '- [Profile JSON](' + SITE + '/profile.json) — Focus areas, timeline, availability and contact links',
  '- [Project index JSON](' + SITE + '/portfolio/index.json) — Status, dates, technologies and project links',
  '- [Writing index JSON](' + SITE + '/blog/index.json) — Publication dates, revisions, tags and sections',
  '', '## Experiments and calculations', '',
  'The experiment field in pages.json gives the tool name, evidence, scope and results for each demo and the station design.',
  'WebMCP browsers offer search_portfolio and read_portfolio_page. These additional read-only tools accept new inputs without opening 3D or changing the page.', '');
  if (models.has('clock')) out.push('- inspect_clock_view — Set cameraPercent from 0 to 100 in the simulation. The real pilot used one fixed view. See shelfResults for the pilot counts, paired simulations and retests.');
  if (models.has('rover')) out.push('- compare_detector_settings — Set nms to single or multi for measured KITTI average precision and paired intervals.');
  if (models.has('compute')) out.push('- query_coding_benchmarks — Filter the GX10 results by model, engine or minFixes. GPU energy covers the whole run. allSetupPriorities gives the best configurations across all seven setups.');
  if (models.has('cloud')) {
    const layers = bootLayers.map((layer) => JSON.stringify(layer.label)).join(', ');
    out.push('- simulate_homelab — Pass a sequence such as [' + layers + '] to check dependencies offline. A successful boot includes the rebuild failure and the switch diagnosis.');
  }
  out.push('- calculate_station — Set rpm, extraKW, sinkK, wingOut or radiatorOut for gravity, energy and heat estimates. Omit all inputs for design values.',
    '', '## Writing');
  if (profile.writing_description) out.push(oneLine(profile.writing_description), '');
  out.push(...posts.map((p) => '- [' + mdLinkText(p.title) + '](' + postUrl(p) + 'index.md) — ' + oneLine(p.description)));
  out.push('', '## Projects');
  if (profile.projects_intro) out.push(oneLine(profile.projects_intro), '');
  out.push(...ordered(projects).map((p) => '- [' + mdLinkText(p.title) + '](' + projectUrl(p) + 'index.md) — ' + oneLine(p.summary)));
  out.push('', '## Site', '', '- [Home](' + SITE + '/)', '- [About](' + SITE + '/about/)',
    '- [Projects](' + SITE + '/portfolio/)', '- [Experience](' + SITE + '/experience/)',
    '- [Writing](' + SITE + '/blog/)', '- [Contact](' + SITE + '/contact/)',
    '- [Arcadia Station](' + SITE + '/station/) — Independent orbital laboratory concept, six rooms, drawings and engineering estimates',
    '- [Design study](' + SITE + '/station/index.md) — Model inputs, assumptions and file links');
  if (resumeName) out.push('- [Résumé (PDF)](' + SITE + '/resume/' + quote(resumeName) + ')');
  out.push('- [RSS feed](' + SITE + '/feed.xml) — Every post in full', '- [Sitemap](' + SITE + '/sitemap.xml)', '- [robots.txt](' + SITE + '/robots.txt)', '');
  return out.join('\n');
}

export function redirectsTxt(resumeName: string | null): string {
  const pdf = resumeName ? '/resume/' + quote(resumeName) : null;
  const rules = REDIRECTS.filter(([, t]) => t !== 'RESUME' || pdf).map(([s, t]) => [s, t === 'RESUME' ? pdf : t]);
  return '# Written by the page generator (src/pages/site/extras.tsx) from the table at its top. Old addresses (docs/reference/urls.md).\n'
    + rules.map(([s, t]) => s + ' ' + t + ' 301\n').join('');
}

export function buildExtras(posts: Rec[], profile: Rec, projects: Rec[] = []): Map<string, Buffer> {
  const text = new Map<string, string>([['feed.xml', feedXml(posts, profile)], ['sitemap.xml', sitemapXml(posts, projects)]]);
  const cv = resume(profile);
  text.set('llms.txt', llmsTxt(posts, profile, cv && cv[0], projects));
  text.set('_redirects', redirectsTxt(cv && cv[0]));
  const files = new Map<string, Buffer>([...text].map(([k, v]) => [k, Buffer.from(v, 'utf8')]));
  if (cv) files.set('resume/' + cv[0], cv[1]);
  return files;
}
