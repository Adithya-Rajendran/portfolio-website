// Tests of the feed, sitemap, reading guide, cache rules, redirects and résumé.
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadData } from './build.ts';
import type { Rec } from './data.ts';
import { listing } from './data.ts';
import { ContentError } from './errors.ts';
import { absolute, buildExtras, esc, resume } from './extras.tsx';
import { fileNames } from './markdown.ts';
import { DATA, ROOT, SHELL, SITE } from './paths.ts';
import type { Node } from './testing.ts';
import { Tree, files, generate, snapshot, tmp, tokens } from './testing.ts';

const FIXTURE = join(ROOT, 'tools', 'testdata', 'posts');
const PUBLIC = join(ROOT, 'public');
const OLD = new Set(['/blog/tags/*', '/resume', '/resume/view', '/resume/download']);
const PAGES = new Set(['/about', '/about/', '/contact', '/contact/', '/portfolio', '/portfolio/', '/portfolio/*']);
const NASTY_TITLE = 'Tom & Jerry: <b>"bold"</b> [brackets] \\ and \'quotes\'';
const OTHER = '---\ntitle: ' + JSON.stringify(NASTY_TITLE) + '\ndescription: ' + JSON.stringify('Plain <angle> & "quoted"\nover two lines.')
  + '\npublished: 2026-03-01\ntags: ["a-tag", "b & c"]\n---\n'
  + 'Body with a [post link](/blog/every-construct/), [a project](/portfolio/homelab/) and <i>no html</i> & more.\n';

function read(out: string, rel: string): string {
  return readFileSync(join(out, rel), 'utf8');
}

function links(html: string): { urls: string[]; text: string } {
  const urls: string[] = [], text: string[] = [];
  for (const t of tokens(html)) {
    if (t.kind === 'start') for (const [k, v] of t.attrs) {
      if (k === 'href' || k === 'src') urls.push(v);
      if (k === 'srcset') for (const candidate of v.split(', ')) urls.push(candidate.split(' ')[0]!);
    }
    if (t.kind === 'text') text.push(t.text);
  }
  return { urls, text: text.join('') };
}

function xml(text: string | Buffer): Node {
  const t = new Tree(String(text), true);
  expect(t.errors).toEqual([]);
  return t.root;
}

const findText = (n: Node, tag: string) => n.findText(tag);
const loadPosts = (dir: string) => loadData(dir, join(DATA, 'projects'), join(DATA, 'profile.json')).posts;

let base = '', one = '', two = '', log = '', posts2 = '';
let profile: Rec = {};
let projects: Rec[] = [];
let allPosts: Record<string, Rec> = {};

beforeAll(() => {
  base = tmp('test-extras-');
  one = join(base, 'one');
  log = generate(['--posts', FIXTURE, '--out', one]);
  posts2 = join(base, 'posts2');
  mkdirSync(posts2);
  copyFileSync(join(FIXTURE, 'every-construct.md'), join(posts2, 'every-construct.md'));
  writeFileSync(join(posts2, 'other.md'), OTHER);
  two = join(base, 'two');
  cpSync(one, two, { recursive: true });
  generate(['--posts', posts2, '--out', two]);
  const data = loadData(posts2, join(DATA, 'projects'), join(DATA, 'profile.json'));
  profile = data.profile;
  projects = data.projects;
  allPosts = Object.fromEntries(data.posts.map((p) => [p.slug, p]));
}, 300_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

const fresh = () => {
  const d = mkdtempSync(join(base, 'fresh-'));
  cpSync(one, d, { recursive: true });
  return d;
};
const channel = (out: string) => xml(read(out, 'feed.xml')).one('rss').kids('channel')[0]!;
const items = (out: string) => channel(out).kids('item');
const sitemap = (out: string) => xml(read(out, 'sitemap.xml')).one('urlset').kids('url').map((u) => [findText(u, 'loc'), findText(u, 'lastmod')]);
const old = (source: string) => (source.endsWith('*') ? source : source.replace(/\/+$/, ''));
const rules = (out: string | null = null) => read(out ?? one, '_redirects').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split(' '));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

function headerRules(): [RegExp, string, Record<string, string>][] {
  const out: [RegExp, string, Record<string, string>][] = [];
  let cur: [RegExp, string, Record<string, string>] | null = null;
  for (const line of read(PUBLIC, '_headers').split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (line[0] !== ' ' && line[0] !== '\t') {
      const re = line.trim().split(/(:[a-z]+|\*)/).filter(Boolean).map((p) => (p.startsWith(':') ? '[^/]+' : p === '*' ? '.*' : escapeRe(p))).join('');
      cur = [new RegExp('^' + re + '$'), line.trim(), {}];
      out.push(cur);
    } else {
      const t = line.trim(), i = t.indexOf(':');
      cur![2][(i < 0 ? t : t.slice(0, i)).trim()] = i < 0 ? '' : t.slice(i + 1).trim();
    }
  }
  return out;
}

const cache = (path: string) => headerRules().filter((r) => r[0].test(path) && 'Cache-Control' in r[2]).map((r) => r[2]['Cache-Control']);

describe('Extras', () => {
  test('test_feed_items_in_order', () => {
    expect(items(two).map((i) => findText(i, 'title'))).toEqual([NASTY_TITLE, allPosts['every-construct']!.title]);
    expect(items(two).map((i) => findText(i, 'link'))).toEqual([SITE + '/blog/other/', SITE + '/blog/every-construct/']);
  });

  test('test_feed_channel_and_item_fields', () => {
    const ch = channel(two);
    expect(findText(ch, 'title')).toBe('Adithya Rajendran — Writing');
    expect(findText(ch, 'description')).toBe(profile.writing_description);
    expect(findText(ch, 'link')).toBe(SITE + '/blog/');
    const me = ch.kids('atom:link')[0]!;
    expect([me.attrs.rel, me.attrs.href, me.attrs.type]).toEqual(['self', SITE + '/feed.xml', 'application/rss+xml']);
    const [other, fixture] = ch.kids('item');
    expect(findText(ch, 'lastBuildDate')).toBe('Sun, 01 Mar 2026 00:00:00 GMT');
    expect(findText(other!, 'pubDate')).toBe('Sun, 01 Mar 2026 00:00:00 GMT');
    expect(findText(fixture!, 'pubDate')).toBe('Thu, 15 Jan 2026 00:00:00 GMT');
    for (const item of [other!, fixture!]) {
      const g = item.kids('guid')[0]!;
      expect([g.attrs.isPermaLink, g.text()]).toEqual(['true', findText(item, 'link')]);
      expect(findText(item, 'dc:creator')).toBe('Adithya Rajendran');
    }
    expect(other!.kids('category').map((c) => c.text())).toEqual(['a-tag', 'b & c']);
    expect(fixture!.kids('category').map((c) => c.text())).toEqual(['fixtures', 'markdown']);
    expect(findText(fixture!, 'description')).toBe(allPosts['every-construct']!.description);
  });

  test('test_last_build_date_is_the_newest_revision', () => {
    const ch = channel(one);
    expect(findText(ch, 'lastBuildDate')).toBe('Sun, 01 Feb 2026 00:00:00 GMT');
    expect(findText(ch.kids('item')[0]!, 'pubDate')).toBe('Thu, 15 Jan 2026 00:00:00 GMT');
  });

  test('test_content_encoded_has_the_article_with_absolute_urls', () => {
    for (const item of items(two)) {
      const html = findText(item, 'content:encoded');
      expect(html && html.includes('<p>')).toBe(true);
      const urls = links(html!).urls;
      expect(urls.length).toBeGreaterThan(0);
      for (const u of urls) expect(u, 'relative URL in content:encoded: ' + u).toMatch(/^(https?:\/\/|mailto:)/);
    }
    const fixture = findText(items(two)[1]!, 'content:encoded')!;
    const urls = links(fixture).urls;
    expect(urls).toContain(SITE + '/blog/every-construct/');
    expect(urls).toContain(SITE + '/portfolio/homelab/');
    expect(urls).toContain('https://example.org/path?x=1&y=2#frag');
    expect(urls).toContain(SITE + '/blog/files/gui-lxd-profile.yaml');
    expect(urls.some((u) => u.startsWith(SITE + '/blog/media/') && u.endsWith('.webp'))).toBe(true);
    expect(fixture).toContain('<h2 id="lists">Lists</h2>');
    expect(fixture).toContain('Corrected a figure in the second section.');
    expect(fixture).toContain('<b>Correction</b>');
  });

  test('the feed resolves each image candidate and keeps code examples intact', () => {
    const code = '<pre><code>href="/sample" srcset="/a 1x, /b 2x"</code></pre>';
    const image = '<img src="/large" srcset="/small 480w, /large 960w">';
    expect(absolute(image + code)).toBe('<img src="' + SITE + '/large" srcset="' + SITE + '/small 480w, ' + SITE + '/large 960w">' + code);
  });

  test('test_special_characters_survive', () => {
    const item = items(two)[0]!;
    expect(findText(item, 'title')).toBe(NASTY_TITLE);
    expect(findText(item, 'description')).toBe('Plain <angle> & "quoted"\nover two lines.');
    expect(links(findText(item, 'content:encoded')!).text).toContain('<i>no html</i> & more.');
    const fixture = items(one)[0]!;
    expect(findText(fixture, 'description')).toBe(allPosts['every-construct']!.description);
    expect(links(findText(fixture, 'content:encoded')!).text).toContain('< > & " \'');
  });

  test('test_xml_forbids_control_characters', () => {
    expect(esc('a' + String.fromCharCode(0) + 'b' + String.fromCharCode(11) + 'c' + String.fromCharCode(31) + 'd' + String.fromCharCode(0xfffe) + 'e')).toBe('abcde');
    expect(esc('<&>"\'')).toBe('&lt;&amp;&gt;&quot;&#x27;');
  });

  test('test_sitemap_pages_and_dates_in_order', () => {
    const listed = listing(projects).flat().map((p) => p.slug);
    expect([...listed].sort()).toEqual(projects.map((p) => p.slug).sort());
    expect(sitemap(two)).toEqual([
      [SITE + '/', null], [SITE + '/blog/', '2026-03-01'],
      [SITE + '/blog/other/', '2026-03-01'], [SITE + '/blog/every-construct/', '2026-02-01'],
      [SITE + '/about/', null], [SITE + '/portfolio/', null], ...listed.map((p) => [SITE + '/portfolio/' + p + '/', null]),
      [SITE + '/experience/', null], [SITE + '/contact/', null], [SITE + '/station/', null]]);
  });

  test('test_sitemap_lists_exactly_the_pages_that_exist', () => {
    for (const out of [one, two]) {
      const pages = new Set(files(out).filter((r) => r.split('/').pop() === 'index.html').map((r) => (dirname(r) === '.' ? '/' : '/' + dirname(r) + '/')));
      pages.add('/');
      expect(statSync(SHELL).isFile()).toBe(true);
      const locs = sitemap(out).map(([loc]) => loc!);
      expect([...locs].sort()).toEqual([...pages].map((p) => SITE + p).sort());
      expect(new Set(locs).size).toBe(locs.length);
    }
  });

  test('test_llms_txt', () => {
    const text = read(two, 'llms.txt');
    const lines = text.split('\n');
    expect(lines[0]).toBe('# Adithya Rajendran');
    expect(lines[2]).toBe('> ' + profile.work_summary);
    expect(lines).toContain('## Writing');
    const postLinks = lines.filter((l) => l.startsWith('- [') && l.includes('/blog/') && l.includes('/index.md)'));
    const ec = allPosts['every-construct']!;
    expect(postLinks).toEqual([
      '- [Tom & Jerry: <b>"bold"</b> \\[brackets\\] \\\\ and \'quotes\'](' + SITE + '/blog/other/index.md) — Plain <angle> & "quoted" over two lines.',
      '- [' + ec.title + '](' + SITE + '/blog/every-construct/index.md) — ' + ec.description]);
    const cv = readdirSync(join(two, 'resume'));
    expect(lines).toContain('- [Résumé (PDF)](' + SITE + '/resume/' + cv[0] + ')');
    const a = lines.indexOf('## Projects'), b = lines.indexOf('## Site');
    expect(lines.slice(a + 1, a + 3)).toEqual([profile.projects_intro, '']);
    expect(lines.slice(a + 3, b - 1)).toEqual(listing(projects).flat().map((p) => '- [' + p.title + '](' + SITE + '/portfolio/' + p.slug + '/index.md) — ' + p.summary));
    for (const page of ['about/', 'portfolio/', 'experience/', 'blog/', 'contact/']) {
      expect(lines.slice(b).filter((l) => l.startsWith('- [') && (l.split('](')[1] ?? '').startsWith(SITE + '/' + page + ')')).length, page).toBe(1);
    }
    expect(lines).toContain('- [RSS feed](' + SITE + '/feed.xml) — Every post in full');
    for (const path of ['/index.md', '/llms-full.txt', '/profile.json', '/blog/index.json', '/portfolio/index.json']) expect(text).toContain('](' + SITE + path + ')');
    expect(text.split('\n\n\n').length - 1).toBe(0);
    expect(text.endsWith('\n') && !text.endsWith('\n\n')).toBe(true);
  });

  test('test_robots_txt', () => {
    const text = read(PUBLIC, 'robots.txt');
    const ruleLines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
    expect(ruleLines).toEqual(['User-agent: *', 'Allow: /', 'Sitemap: ' + SITE + '/sitemap.xml']);
    expect(text.match(/https?:\/\/\S+/g)).toEqual([SITE + '/llms.txt', SITE + '/sitemap.xml']);
  });

  test('test_resume_is_the_file_the_profile_points_to', () => {
    const name = profile.resume;
    expect(readdirSync(join(one, 'resume'))).toEqual([name]);
    const got = readFileSync(join(one, 'resume', name));
    expect(got.equals(readFileSync(join(DATA, 'resume', name)))).toBe(true);
    expect(got.subarray(0, 5).toString()).toBe('%PDF-');
  });

  test('archived profiles still use the original file name and bytes', () => {
    const archived = JSON.parse(readFileSync(join(ROOT, 'tools/testdata/site/profile.json'), 'utf8'));
    const [name, pdf] = resume(archived)!;
    expect(name).toBe(fileNames().get(archived.resume));
    expect(pdf.equals(readFileSync(join(DATA, 'assets', 'files', archived.resume)))).toBe(true);
  });

  test('a résumé cannot refer to another directory or a different file type', () => {
    for (const key of ['../resume/' + profile.resume, '..\\resume\\' + profile.resume, 'profile.json', 'missing.pdf']) {
      expect(() => resume({ resume: key })).toThrow(ContentError);
    }
  });

  test('test_stale_resume_is_removed', () => {
    const out = fresh();
    writeFileSync(join(out, 'resume', 'Old-Name.pdf'), '%PDF old');
    expect(generate(['--posts', FIXTURE, '--out', out])).toContain('removed resume/Old-Name.pdf');
    expect(readdirSync(join(out, 'resume')).length).toBe(1);
  }, 120_000);

  test('test_no_resume_in_the_profile', () => {
    const p = { ...profile };
    delete p.resume;
    const made = buildExtras(loadPosts(FIXTURE), p);
    expect([...made.keys()].sort()).toEqual(['_redirects', 'feed.xml', 'llms.txt', 'sitemap.xml']);
    expect(made.get('_redirects')!.includes('/resume')).toBe(false);
    expect(made.get('llms.txt')!.toString('utf8')).not.toContain('Résumé');
  });

  test('test_redirects_syntax_and_sources', () => {
    const rs = rules();
    expect(new Set(rs.map((r) => r[0])).size).toBe(rs.length);
    for (const r of rs) {
      expect(r.length, r.join(' ')).toBe(3);
      expect(r[2]).toBe('301');
      expect(r[0]!.startsWith('/') && r[1]!.startsWith('/'), r.join(' ')).toBe(true);
      expect(OLD.has(old(r[0]!)), r.join(' ')).toBe(true);
    }
    expect(new Set(rs.map((r) => old(r[0]!)))).toEqual(OLD);
    expect(rs.filter((r) => PAGES.has(r[0]!))).toEqual([]);
    const contract = read(ROOT, 'docs/reference/urls.md');
    for (const o of OLD) expect(contract).toContain('`' + o + '`');
  });

  test('test_redirect_targets_exist', () => {
    for (const [, target] of rules()) {
      const path = decodeURIComponent(target!);
      const file = path.endsWith('/') ? join(one, path.replace(/^\/+/, ''), 'index.html') : join(one, path.replace(/^\/+/, ''));
      expect(statSync(file, { throwIfNoEntry: false })?.isFile(), target).toBe(true);
    }
    expect(Object.fromEntries(rules().map(([a, b]) => [a, b]))['/resume/view']).toBe('/resume/' + readdirSync(join(one, 'resume'))[0]);
  });

  test('test_every_url_is_absolute', () => {
    for (const out of [one, two]) {
      const root = xml(read(out, 'feed.xml'));
      let urls = root.list().filter((e) => e.tag === 'link' || e.tag === 'guid').map((e) => e.text());
      urls.push(...root.list('atom:link').map((e) => e.attrs.href!));
      urls.push(...xml(read(out, 'sitemap.xml')).list('loc').map((e) => e.text()));
      urls.push(...[...read(out, 'llms.txt').matchAll(/\]\(([^)]*)\)/g)].map((m) => m[1]!));
      urls.push(...(read(PUBLIC, 'robots.txt').match(/https?:\/\/\S+/g) ?? []));
      urls = urls.filter((u) => u !== undefined);
      expect(urls.length).toBeGreaterThan(10);
      for (const u of urls) expect(u.startsWith(SITE + '/'), u).toBe(true);
    }
  });

  test('test_headers', () => {
    const media = readdirSync(join(one, 'blog', 'media'));
    const webp = media.filter((m) => m.endsWith('.webp'));
    expect(webp.length > 0 && webp.length < media.length).toBe(true);
    for (const m of webp) expect(m).toMatch(/^.+\.[0-9a-f]{8}\.webp$/);
    for (const m of media) expect(cache('/blog/media/' + m), m).toEqual(m.endsWith('.webp') ? ['public, max-age=31536000, immutable'] : []);
    expect(cache('/blog/files/gui-lxd-profile.yaml')).toEqual([]);
    for (const page of ['/blog/', '/blog/every-construct/', '/blog/index.json', '/portfolio/', '/portfolio/homelab/', '/portfolio/index.json', '/about/',
      '/experience/', '/contact/', '/station/', '/profile.json', '/blog/article.json', '/blog/every-construct/article.json', '/portfolio/article.json',
      '/portfolio/homelab/article.json', '/about/article.json', '/experience/article.json', '/contact/article.json']) {
      expect(cache(page), page).toEqual(['no-cache']);
    }
    const shared = readdirSync(join(one, 'media'));
    expect(shared.length).toBeGreaterThan(0);
    for (const m of shared) {
      expect(m).toMatch(/^.+\.[0-9a-f]{8}\.webp$/);
      expect(cache('/media/' + m), m).toEqual(['public, max-age=31536000, immutable']);
    }
    for (const path of ['/about', '/portfolio', '/portfolio/homelab', '/media/', '/media/x.png', '/profile.json.bak']) expect(cache(path), path).toEqual([]);
    for (const path of ['/feed.xml', '/sitemap.xml', '/llms.txt', '/robots.txt']) expect(cache(path), path).toEqual(['public, max-age=3600']);
    for (const path of ['/', '/index.md', '/about/index.md', '/blog/slug/index.md', '/llms-full.txt']) expect(cache(path), path).toEqual(['no-cache']);
    expect(cache('/arrival/lobby-800.avif')).toEqual(['public, max-age=604800']);
    expect(cache('/resume/Adithya-Rajendran-Research-CV.pdf')).toEqual(['no-cache']);
    expect(cache('/assets/lobby/scene.glb')).toEqual(['public, max-age=31536000, immutable']);
    for (const path of ['/blog/media/x.1234abcd.webp', '/blog/media/']) expect(cache(path).length, path).toBeLessThanOrEqual(1);
  });

  test('test_second_run_writes_nothing', () => {
    const out = fresh();
    const before = snapshot(out);
    expect(log).toContain('wrote feed.xml');
    expect(generate(['--posts', FIXTURE, '--out', out])).toMatch(/^0 written, \d+ unchanged, 0 removed\n$/);
    expect(snapshot(out)).toEqual(before);
  }, 120_000);

  test('test_the_same_bytes_wherever_and_whenever', () => {
    const posts = loadPosts(FIXTURE);
    const a = buildExtras(posts, profile, projects), b = buildExtras(posts, profile, projects);
    expect(a).toEqual(b);
    for (const name of ['feed.xml', 'sitemap.xml', 'llms.txt', '_redirects']) expect(a.get(name)!.equals(readFileSync(join(one, name))), name).toBe(true);
    expect(new Set(a.get('sitemap.xml')!.toString().match(/\d{4}-\d\d-\d\d/g))).toEqual(new Set(['2026-02-01']));
    expect(new Set(a.get('feed.xml')!.toString().match(/\d\d \w{3} \d{4} [\d:]+ GMT/g))).toEqual(new Set(['15 Jan 2026 00:00:00 GMT', '01 Feb 2026 00:00:00 GMT']));
  });

  test('test_no_posts', () => {
    const made = buildExtras([], profile);
    const ch = xml(made.get('feed.xml')!).one('rss').kids('channel')[0]!;
    expect([ch.kids('item'), ch.kids('lastBuildDate')]).toEqual([[], []]);
    expect(xml(made.get('sitemap.xml')!).one('urlset').kids('url').map((u) => findText(u, 'lastmod'))).toEqual(Array(7).fill(null));
    expect(made.get('llms.txt')!.includes('## Writing')).toBe(true);
  });

  test('test_bad_data_writes_nothing', () => {
    const out = mkdtempSync(join(base, 'out-'));
    expect(() => buildExtras(loadPosts(FIXTURE), { ...profile, resume: '0'.repeat(40) + '.pdf' })).toThrow(ContentError);
    expect(readdirSync(out)).toEqual([]);
  });
});
