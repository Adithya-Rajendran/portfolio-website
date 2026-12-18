// Tests of the project, profile and other pages that the page generator writes, carried over one for one from tools/test_site_pages.py
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { study } from '../../content/locations.ts';
import { renderInline } from './article.tsx';
import { RECORD, RUNTIME_IDS, loadData } from './build.ts';
import type { Rec } from './data.ts';
import { STATUS, TYPES, contactLinks, listing, projectPeriod } from './data.ts';
import { imageInfo } from './images.ts';
import { Doc } from './markdown.ts';
import { DATA, PYTHON, ROOT, SHELL, SITE } from './paths.ts';
import type { Node } from './testing.ts';
import { Tree, files, generate, generateError, parsed, snapshot, squash, tmp } from './testing.ts';

const FIX = join(ROOT, 'tools', 'testdata', 'site');
const POSTS = join(FIX, 'posts'), PROJECTS = join(FIX, 'projects'), PROFILE = join(FIX, 'profile.json');
const MINIMAL = join(FIX, 'profile-minimal.json');
const PAGES = ['about/index.html', 'portfolio/index.html', 'experience/index.html', 'contact/index.html'];
const URL_PART = String.raw`\((?:[^()\s]|\([^()\s]*\))*\)`;

function read(out: string, rel: string): string {
  return readFileSync(join(out, rel), 'utf8');
}

function mdText(t: string): string {
  const s = t.replace(new RegExp(String.raw`\[((?:[^\]\\]|\\.)*)\]` + URL_PART, 'g'), '$1');
  return squash(s.split('**').join('').split('`').join('').split('*').join('').replace(/\\(.)/g, '$1'));
}

function words(t: string): string[] {
  return t.match(/[A-Za-z0-9]+/g) ?? [];
}

function bodyWords(md: string): string[] {
  let s = md.replace(/^!\[.*$/gm, ' ');
  s = s.replace(/^```.*$/gm, ' ');
  s = s.replace(new RegExp(String.raw`\]` + URL_PART, 'g'), ']');
  return words(s);
}

function gen(out: string, posts = POSTS, projects = PROJECTS, profile = PROFILE): string {
  return generate(['--posts', posts, '--projects', projects, '--profile', profile, '--out', out]);
}

function loadProjects(folder: string | null = null): Rec[] {
  return loadData(join(DATA, 'posts'), folder ?? join(DATA, 'projects'), join(DATA, 'profile.json')).projects;
}

function loadProfile(path: string | null = null): Rec {
  return loadData(join(DATA, 'posts'), join(DATA, 'projects'), path ?? join(DATA, 'profile.json')).profile;
}

function pyVersion(doc: Rec): string {
  const script = 'import hashlib, json, sys\nd = json.load(sys.stdin)\ndel d["v"]\nv = d["projects"] if list(d) == ["projects"] else d\n'
    + 'print(hashlib.sha256(json.dumps(v, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:8])';
  return execFileSync(PYTHON, ['-I', '-X', 'utf8', '-c', script], { input: JSON.stringify(doc), encoding: 'utf8' }).trim();
}

let base = '', out = '', minimal = '', real = '', minProjects = '', shell = '';
let profile: Rec = {};
let projects: Record<string, Rec> = {};

beforeAll(() => {
  base = tmp('test-pages-');
  out = join(base, 'out');
  gen(out);
  minProjects = join(base, 'one-project');
  mkdirSync(minProjects);
  copyFileSync(join(PROJECTS, 'robot-scene-memory.md'), join(minProjects, 'robot-scene-memory.md'));
  const minPosts = join(base, 'no-posts');
  mkdirSync(minPosts);
  minimal = join(base, 'minimal');
  gen(minimal, minPosts, minProjects, MINIMAL);
  real = join(base, 'real');
  gen(real, join(DATA, 'posts'), join(DATA, 'projects'), join(DATA, 'profile.json'));
  profile = loadProfile(PROFILE);
  projects = Object.fromEntries(loadProjects(PROJECTS).map((p) => [p.slug, p]));
  shell = readFileSync(SHELL, 'utf8');
}, 600_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

const tree = (rel: string, o: string | null = null) => new Tree(read(o ?? out, rel)).root;
const mainOf = (rel: string, o: string | null = null) => tree(rel, o).one('main');
const fresh = () => {
  const d = mkdtempSync(join(base, 'fresh-'));
  cpSync(out, d, { recursive: true });
  return d;
};
const allPages = (o: string | null = null) => files(o ?? out).filter((r) => r.endsWith('/index.html') && !r.startsWith('blog') && !r.startsWith('station/'));
const ld = (rel: string, o: string | null = null) => JSON.parse(tree(rel, o).list('script').find((n) => n.attrs.type === 'application/ld+json')!.text());
const metasOf = (t: Node) => Object.fromEntries(t.list('meta').filter((m) => 'content' in m.attrs).map((m) => [m.attrs.property ?? m.attrs.name, m.attrs.content]));
const tagCls = (c: Node) => c.tag + '.' + c.cls().join('.');

describe('Pages', () => {
  test('test_the_pages', () => {
    expect(allPages().sort()).toEqual([...PAGES, ...Object.keys(projects).map((p) => 'portfolio/' + p + '/index.html')].sort());
  });

  test('test_shell_unchanged_outside_the_three_replacements', () => {
    const a = shell.indexOf('<title>') + 7, b = shell.indexOf('</title>');
    const pieces = [shell.slice(0, a), shell.slice(b, shell.indexOf('<!--site:head-->')),
      shell.slice(shell.indexOf('<!--site:head-->') + 16, shell.indexOf('<!--site:page-->')), shell.slice(shell.indexOf('<!--site:page-->') + 16)];
    const pattern = new RegExp('^' + pieces.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)') + '$');
    for (const o of [out, minimal, real]) {
      for (const rel of allPages(o)) {
        const m = pattern.exec(read(o, rel));
        expect(m, rel).toBeTruthy();
        expect(m![1], rel).not.toContain('<');
        expect(m![3], rel).toMatch(/^<nav id="pagenav"[^>]*>[\s\S]*<\/nav>\n<header class="(?:story-entry|arrival [a-z]+)">[\s\S]*<\/header>\n<main id="page">\n[\s\S]*\n<\/main>$/);
      }
    }
  });

  test('test_well_formed_unique_ids_and_no_scripts', () => {
    const shellIds = new Set(new Tree(shell).ids);
    for (const o of [out, minimal, real]) {
      for (const rel of allPages(o)) {
        const t = new Tree(read(o, rel));
        expect(t.errors, rel).toEqual([]);
        expect(new Set(t.ids).size, rel).toBe(t.ids.length);
        const mainIds = t.root.one('main').list().filter((n) => 'id' in n.attrs).map((n) => n.attrs.id!);
        expect(mainIds.filter((i) => shellIds.has(i) || RUNTIME_IDS.includes(i)), rel).toEqual([]);
        expect(t.root.list('script').map((n) => n.attrs.type ?? '').sort(), rel).toEqual(['', 'application/ld+json', 'module']);
        expect(t.root.one('main').list('script'), rel).toEqual([]);
        for (const tag of ['form', 'input', 'textarea', 'button', 'iframe', 'style']) expect(t.root.one('main').list(tag), rel + ' ' + tag).toEqual([]);
      }
    }
  });

  test('test_head', () => {
    const name = profile.name;
    const want: Record<string, [string, string, string, string, string]> = {
      'about/index.html': ['About', 'profile', 'ProfilePage', profile.seo_description, '/about/'],
      'portfolio/index.html': ['Projects', 'website', 'CollectionPage', profile.projects_intro, '/portfolio/'],
      'experience/index.html': ['Experience', 'website', 'WebPage', profile.work_summary, '/experience/'],
      'contact/index.html': ['Contact', 'website', 'ContactPage', profile.contact_invitation, '/contact/'],
    };
    for (const p of Object.values(projects)) want['portfolio/' + p.slug + '/index.html'] = [p.title, 'website', 'CreativeWork', p.summary, '/portfolio/' + p.slug + '/'];
    for (const [rel, [what, og, kind, desc, path]] of Object.entries(want)) {
      const head = tree(rel).one('head');
      const metas = metasOf(head);
      expect(head.one('title').text(), rel).toBe(what + ' — ' + name);
      expect([metas.description, metas['og:description'], metas['og:type']], rel).toEqual([desc, desc, og]);
      expect(metas['og:url']).toBe(SITE + path);
      expect(head.list('link').filter((l) => l.attrs.rel === 'canonical').map((l) => l.attrs.href)).toEqual([SITE + path]);
      expect(metas['og:site_name']).toBe(name);
      const data = ld(rel);
      expect([data['@context'], data['@type'], data.url], rel).toEqual(['https://schema.org', kind, SITE + path]);
      const raw = read(out, rel);
      const inner = raw.slice(raw.indexOf('<script type="application/ld+json">') + 35);
      expect(inner.slice(0, inner.indexOf('</script>')), rel).not.toContain('<');
    }
    expect(ld('portfolio/index.html').mainEntity.itemListElement.map((i: Rec) => i.url))
      .toEqual(listing(Object.values(projects)).flat().map((p) => SITE + '/portfolio/' + p.slug + '/'));
    const home = ld('portfolio/homelab/index.html');
    expect([home.name, home.alternateName, home.creator.name]).toEqual([projects.homelab!.title, projects.homelab!.name, name]);
    const repo = projects.homelab!.links[0];
    expect(home).not.toHaveProperty('sameAs');
    expect(home.citation).toEqual([
      { '@type': 'SoftwareSourceCode', name: repo.label, url: repo.url, codeRepository: repo.url },
      { '@type': 'CreativeWork', name: 'The write-up', url: SITE + '/blog/my-homelab/' },
      { '@type': 'CreativeWork', name: 'A related project', url: SITE + '/portfolio/robot-scene-memory/' },
      { '@type': 'Dataset', name: 'A file, as uploaded', url: SITE + '/blog/files/gui-lxd-profile.yaml' },
    ]);
    expect(home.image.startsWith(SITE + '/media/') && home.image.endsWith('.webp')).toBe(true);
    const about = ld('about/index.html').mainEntity;
    expect([about['@type'], about.name, about.description]).toEqual(['Person', name, profile.seo_description]);
    expect(about.homeLocation.address).toEqual({ '@type': 'PostalAddress', addressLocality: 'Santa Cruz', addressRegion: 'California' });
    expect(about.jobTitle).toBe('Engineer <lead> (promoted & more)');
    expect(about.hasCredential.map((c: Rec) => c.name)).toEqual(profile.credentials.map((c: Rec) => c.title));
    expect(about.sameAs).toEqual(profile.social_links.map((l: Rec) => l.url));
    expect(ld('contact/index.html').about.sameAs).toEqual(profile.social_links.map((l: Rec) => l.url));
    let metas = metasOf(tree('portfolio/homelab/index.html'));
    expect([metas['og:title'], metas['og:image:alt'], metas['twitter:card']]).toEqual([projects.homelab!.title, projects.homelab!.cover_alt, 'summary_large_image']);
    const [w, h] = imageInfo(join(out, metas['og:image']!.slice(SITE.length + 1)));
    expect([metas['og:image:width'], metas['og:image:height']]).toEqual([String(w), String(h)]);
    metas = metasOf(tree('portfolio/quiet-featured/index.html'));
    expect(metas['og:image:alt']).toBe('Quiet, though featured');
    expect(tree('portfolio/robot-scene-memory/index.html').list('meta').map((m) => m.attrs.property)).not.toContain('og:image');
  });

  test('each published room and project has a share image with dimensions and an accessible description', () => {
    const previews = new Set<string>();
    const pages = [...allPages(real), 'blog/index.html', 'station/index.html'];
    for (const rel of pages) {
      const m = metasOf(tree(rel, real));
      const file = m['og:image']?.slice(SITE.length + 1) ?? '';
      expect(file, rel).toMatch(/^arrival\/cards\/[a-f0-9]{16}\.jpg$/);
      expect(m['og:image'], rel).toBe(SITE + '/' + file);
      expect(m['twitter:card'], rel).toBe('summary_large_image');
      expect(m['og:image:alt']?.trim().length, rel).toBeGreaterThan(15);
      expect(imageInfo(join(ROOT, 'public', file))).toEqual([1200, 630, 1]);
      expect([m['og:image:width'], m['og:image:height']]).toEqual(['1200', '630']);
      expect(ld(rel, real).image, rel).toBeTruthy();
      previews.add(file);
    }
    expect(previews.size).toBe(pages.length);
  });

  test('the shelf comparison uses one original photograph sheet with the same four descriptions in Markdown', () => {
    const base = 'portfolio/robot-scene-memory/';
    const figure = mainOf(base + 'index.html', real).one('figure', 'shelf-photos');
    expect(figure.list('img')).toHaveLength(1);
    expect(figure.one('a').attrs.href).toBe(figure.one('img').attrs.src);
    expect(figure.list('summary').map((item) => item.text())).toEqual(['All visible', 'Cup hidden', 'Mug hidden', 'Clock gone']);
    const views = figure.list('details');
    expect(views.map((item) => 'open' in item.attrs)).toEqual([true, false, false, false]);
    const markdown = read(real, base + 'index.md');
    for (const item of views) {
      expect(item.attrs.name).toBe('shelf-photo');
      expect(markdown).toContain(item.one('p').text());
    }
  });

  test('the project references point to public sources and preserve separate deployments', () => {
    const home = ld('portfolio/homelab/index.html', real);
    const links = mainOf('portfolio/homelab/index.html', real).list('a');
    const talos = links.filter((a) => a.text().includes('Talos'));
    expect(talos).toHaveLength(1);
    expect(talos[0]!.attrs.href).toMatch(/\/homelab-talos$/);
    expect(home.citation.some((ref: Rec) => ref.url === talos[0]!.attrs.href)).toBe(false);
    expect(new Set(home.citation.map((ref: Rec) => ref.url)).size).toBe(home.citation.length);
    const study = ld('portfolio/driving-detection-evaluation/index.html', real);
    expect(study.citation).toContainEqual(expect.objectContaining({ url: SITE + '/blog/files/Driving-Detection-Course-Report.pdf' }));
    const benchmark = ld('portfolio/local-coding-agent-benchmarks/index.html', real);
    expect(benchmark.citation).toContainEqual(expect.objectContaining({ '@type': 'Dataset', url: expect.stringContaining('/10.5281/') }));
    expect(ld('portfolio/robot-scene-memory/index.html', minimal)).not.toHaveProperty('citation');
  });

  test('test_escaping', () => {
    const p = projects.homelab!, prof = profile;
    let t = tree('portfolio/homelab/index.html');
    expect(t.one('h1').text()).toBe(p.title);
    expect(t.one('p', 'post-lede').text()).toBe(p.summary);
    expect(t.one('img', 'post-cover-image').attrs.alt).toBe(p.cover_alt);
    expect(t.list('figcaption').length === 1 ? t.one('figcaption').text() : t.one('figure', 'post-cover').one('figcaption').text()).toBe(p.cover_caption);
    expect(t.one('ul', 'post-tags').kids('li').map((li) => li.text())).toEqual(p.technologies);
    expect(ld('portfolio/homelab/index.html').name).toBe(p.title);
    expect(t.one('main').list('b').length > 0 && t.one('main').list('b').filter((b) => b.text() === 'not bold').length > 0).toBe(false);
    let raw = read(out, 'portfolio/homelab/index.html');
    let main = raw.slice(raw.indexOf('<main id="page">'), raw.indexOf('</main>'));
    expect(main).not.toContain('</script>');
    expect(main).not.toContain('<!--');
    expect(main.toLowerCase()).not.toContain('javascript:');
    t = tree('about/index.html');
    expect(t.one('h1').text()).toBe(prof.name);
    expect(t.one('p', 'post-lede').text()).toBe(prof.tagline);
    expect(t.one('head').one('title').text()).toBe('About — ' + prof.name);
    expect(ld('about/index.html').description).toBe(prof.seo_description);
    for (const rel of PAGES) {
      raw = read(out, rel);
      main = raw.slice(raw.indexOf('<main id="page">'), raw.indexOf('</main>'));
      expect(main, rel).not.toContain('</script>');
      expect(main, rel).not.toContain('<b>not bold');
      expect(main, rel).not.toContain('<script>');
    }
  });

  test('a post names the related project and links back to its page in both editions', () => {
    const group = mainOf('blog/my-homelab/index.html').one('section', 'post-projects');
    expect(group.one('h2').text()).toBe('Related projects');
    expect(group.one('a').attrs.href).toBe('/portfolio/homelab/');
    expect(group.one('a').text()).toContain(projects.homelab!.title);
    expect(read(out, 'blog/my-homelab/index.md')).toContain('](' + SITE + '/portfolio/homelab/)');
    const links = new Tree(read(real, 'portfolio/homelab/index.html')).root.one('div', 'post-body');
    const remaining = links.kids('h2').find((h) => h.attrs.id === 'related-writing');
    expect(remaining).toBeDefined();
    const urls = links.kids()[links.kids().indexOf(remaining!) + 1]!.list('a').map((a) => a.attrs.href);
    expect(urls).toContain('/blog/running-gui-apps-in-lxc-containers/');
    expect(urls).not.toContain('/blog/my-homelab/');
  });

  test('test_project_every_part', () => {
    const p = projects.homelab!;
    const art = mainOf('portfolio/homelab/index.html').one('article');
    expect([art.cls(), art.attrs['data-slug']]).toEqual([['post', 'project'], 'homelab']);
    expect(art.kids().map(tagCls)).toEqual(['header.', 'figure.post-cover', 'div.post-body', 'footer.']);
    const head = art.one('header');
    expect(head.kids().map(tagCls)).toEqual(['p.post-meta', 'h1.', 'p.post-lede', 'aside.project-context', 'p.post-role', 'p.post-status-note', 'ul.post-tags']);
    expect(head.one('aside', 'project-context').one('a').attrs.href).toBe('/blog/my-homelab/');
    expect(squash(head.one('p', 'post-meta').text())).toBe('Complete · c. Dec 2022 – Mar 2023 · Infrastructure, Hardware');
    expect(head.one('span', 'post-status').text()).toBe('Complete');
    expect(head.one('p', 'post-role').text()).toBe('Role ' + p.role);
    expect(head.one('p', 'post-status-note').text()).toBe(p.status_note);
    const img = art.one('figure', 'post-cover').one('img');
    const [w, h] = imageInfo(join(out, img.attrs.src!.replace(/^\/+/, '')));
    expect([img.attrs.width, img.attrs.height]).toEqual([String(w), String(h)]);
    expect(img.attrs.src).toMatch(/^\/media\/12840419b409b9b20e54683e668a4d2a76e26f67-1536x864\.[0-9a-f]{8}\.webp$/);
    const body = art.one('div', 'post-body');
    expect(body.list('h2').map((x) => x.attrs.id)).toEqual(['problem', 'approach', 'outcome', 'problem-2', 'links-2', 'page-2', 'highlights', 'results',
      'parameters', 'lessons', 'next-steps', 'links']);
    const h2 = Object.fromEntries(body.kids('h2').map((x) => [x.attrs.id, x]));
    const after = (id: string) => body.kids()[body.kids().indexOf(h2[id]!) + 1]!;
    expect(after('problem').text()).toBe(p.problem);
    expect(after('outcome').text()).toBe(p.outcome);
    const res = after('results');
    expect([res.tag, res.cls()]).toEqual(['dl', ['post-facts']]);
    expect(res.kids().map((c) => [c.tag, c.text()])).toEqual([['dt', 'Rebuild time <cold>'], ['dd', '42 min & change'], ['dd', 'Measured "once", by hand.'],
      ['dt', 'Nodes'], ['dd', '7']]);
    expect(res.kids()[2]!.cls()).toEqual(['post-note']);
    expect(after('parameters').kids().map((c) => [c.tag, c.text()])).toEqual([['dt', 'Racks <U>'], ['dd', '1 & a half'], ['dt', 'Power'], ['dd', '195.1 W']]);
    const links = after('links');
    expect(links.cls()).toEqual(['post-links']);
    expect(links.kids('li').map((li) => [li.attrs['data-kind'], li.one('a').attrs.href, li.text()])).toEqual([
      ['repo', 'https://example.org/repo?x=1&y="2"', 'Repository <code> & "more"'], ['article', '/blog/my-homelab/', 'The write-up'],
      ['other', '/portfolio/robot-scene-memory/', 'A related project'], ['dataset', '/blog/files/gui-lxd-profile.yaml', 'A file, as uploaded']]);
    expect([links.kids('li')[0]!.one('a').attrs.target, links.kids('li')[0]!.one('a').attrs.rel]).toEqual(['_blank', 'noopener']);
    expect(h2['related-writing']).toBeUndefined();
    const hl = after('highlights');
    expect(hl.kids('li').map((li) => mdText(li.text()))).toEqual(p.highlights.map(mdText));
    expect(hl.list('a').map((a) => a.attrs.href)).toEqual(['https://example.org/?a=1&b=2', '/blog/my-homelab/', '/portfolio/robot-scene-memory/',
      '/blog/files/gui-lxd-profile.yaml']);
    expect(hl.kids('li')[0]!.kids().map((n) => n.tag)).toEqual(['strong', 'code', 'a']);
    const nxt = art.one('footer').one('p', 'post-next');
    const order = listing(Object.values(projects)).flat();
    const i = order.map((q) => q.slug).indexOf('homelab');
    expect(nxt.one('a').attrs.href).toBe('/portfolio/' + order[i + 1]!.slug + '/');
    expect(nxt.one('a').text()).toBe('Next ' + order[i + 1]!.title);
    expect(read(join(DATA, 'assets', 'files'), '8b46b93f83223a11d762796f2775bb697b0a94ce.yaml')).toBe(read(out, 'blog/files/gui-lxd-profile.yaml'));
  });

  test('test_project_with_only_what_is_required', () => {
    let art = mainOf('portfolio/robot-scene-memory/index.html').one('article');
    expect(art.kids().map((c) => c.tag)).toEqual(['header', 'footer']);
    expect(art.one('header').kids().map(tagCls)).toEqual(['p.post-meta', 'h1.', 'p.post-lede']);
    expect(squash(art.one('p', 'post-meta').text())).toBe('Active · Hardware');
    art = mainOf('portfolio/robot-scene-memory/index.html', minimal).one('article');
    expect(art.kids().map((c) => c.tag)).toEqual(['header']);
    art = mainOf('portfolio/quiet-featured/index.html').one('article');
    expect(art.one('img').attrs.alt).toBe('');
    expect(art.list('figcaption')).toEqual([]);
    expect(art.list('h2').map((x) => x.attrs.id)).toEqual(['problem', 'approach']);
    expect(squash(art.one('p', 'post-meta').text())).toBe('Active · 2024 – now · Infrastructure, Software');
    expect(squash(mainOf('portfolio/featured-two/index.html').one('p', 'post-meta').text())).toBe('Complete · 2026 · Research, Software');
  });

  test('test_periods', () => {
    const P = (k: Rec) => projectPeriod({ started: null, ended: null, date_precision: null, status: 'completed', dates_approximate: null, ...k });
    expect(P({ started: '2022-12-01', ended: '2026-10-03', date_precision: 'month' })).toBe('Dec 2022 – Oct 2026');
    expect(P({ started: '2026-01-01', ended: '2026-01-01', date_precision: 'year' })).toBe('2026');
    expect(P({ started: '2022-01-01', date_precision: 'year', status: 'active' })).toBe('2022 – now');
    expect(P({ started: '2024-01-01', ended: '2025-12-31', date_precision: 'year', dates_approximate: true })).toBe('c. 2024 – 2025');
    expect(P({ started: '2024-03-01', date_precision: 'month' })).toBe('Mar 2024');
    expect(P({ status: 'active' })).toBeNull();
  });

  test('test_portfolio_list', () => {
    const sec = mainOf('portfolio/index.html').one('section', 'post-list');
    expect(sec.one('h1').attrs.id).toBe('project-list');
    expect(sec.kids().map((c) => c.tag)).toEqual(['h1', 'p', 'h2', 'ol', 'h2', 'ol']);
    expect([sec.one('h1').text(), sec.one('p', 'post-lede').text()]).toEqual(['Projects', profile.projects_intro]);
    expect(sec.kids('h2').map((x) => [x.attrs.id, x.text()])).toEqual([['selected', 'Selected projects'], ['more', 'Experiments & systems']]);
    const groups = sec.kids('ol').map((ol) => ol.kids('li').map((li) => li.kids('a')[0]!.attrs.href!.split('/')[2]));
    expect(groups).toEqual([['homelab', 'featured-two', 'robot-scene-memory'], ['quiet-featured', 'unranked']]);
    const lis = new Map(sec.kids('ol').flatMap((ol) => ol.kids('li')).map((li) => [li.kids('a')[0]!.attrs.href!.split('/')[2]!, li]));
    expect([...lis].filter(([, li]) => li.cls().includes('quiet')).map(([k]) => k)).toEqual(['quiet-featured']);
    for (const [slug, li] of lis) {
      const p = projects[slug]!;
      const demo = slug === 'robot-scene-memory' || slug === 'homelab';
      expect(li.kids().map((c) => c.tag)).toEqual(demo ? ['a', 'p', 'p', 'span'] : ['a', 'p', 'p']);
      if (demo) {
        const play = li.one('span', 'project-demo').one('a', 'inspect-link');
        expect(play.attrs.href).toBe('/portfolio/?view=3d&model=' + slug + '&try=1');
        expect(play.attrs['aria-label']).toBe(slug === 'homelab' ? 'Boot the lab in 3D' : 'Find the clock in 3D');
      }
      expect([li.kids('a')[0]!.text(), li.kids('p')[0]!.text()]).toEqual([p.title, p.summary]);
      const per = projectPeriod(p);
      expect(squash(li.one('p', 'post-meta').text())).toBe([STATUS[p.status], ...(per ? [per] : []), p.types.map((t: string) => TYPES[t]).join(', ')].join(' · '));
    }
    const one = mainOf('portfolio/index.html', minimal).one('section', 'post-list');
    expect(one.kids().map((c) => c.tag)).toEqual(['h1', 'p', 'h2', 'ol']);
  });

  test('test_listing_when_all_are_quiet', () => {
    const mk = (slug: string, order: number, k: Rec = {}) => ({ slug, order, featured: null, quiet: true, ...k });
    const [sel, more] = listing([mk('a', 1), mk('b', 2, { featured: 1 }), mk('c', 3)]);
    expect([sel.map((p) => p.slug), more.map((p) => p.slug)]).toEqual([['b', 'a', 'c'], []]);
    expect(listing([])).toEqual([[], []]);
  });

  test('test_about', () => {
    const prof = profile;
    const art = mainOf('about/index.html').one('article');
    expect([art.cls(), art.attrs['data-slug']]).toEqual([['post', 'page'], 'about']);
    const head = art.one('header');
    expect(head.kids().map(tagCls)).toEqual(['p.post-meta', 'h1.', 'p.post-lede']);
    expect(head.one('p', 'post-meta').text()).toBe(prof.headline + ' · ' + prof.location);
    const body = art.one('div', 'post-body');
    expect(body.list('h2').map((x) => x.attrs.id)).toEqual(['story', 'focus', 'curiosities', 'availability', 'featured-writing', 'elsewhere']);
    const paras = body.kids('p').map((p) => p.text());
    expect(paras[0]).toBe(prof.introduction);
    for (const para of prof.bio.split('\n\n')) expect(paras).toContain(para);
    expect(body.kids('ul')[0]!.kids('li').map((li) => li.text())).toEqual(prof.focus_areas);
    const cur = body.one('ul', 'post-curiosities').kids('li');
    expect(cur.map((li) => li.one('strong').text())).toEqual(prof.current_curiosities.map((c: Rec) => c.title));
    expect(cur[0]!.one('a').attrs.href).toBe('/portfolio/homelab/');
    expect(cur[0]!.one('a').text()).toBe(projects.homelab!.name);
    expect(cur.map((li) => li.list('p').length)).toEqual([2, 0, 1]);
    const metaP = body.kids('p')[body.kids('p').map((p) => p.cls().join(' ')).indexOf('post-meta')]!;
    expect(metaP.one('time').attrs.datetime).toBe('2026-10-26');
    const av = body.one('p', 'post-availability');
    expect([av.attrs['data-status'], av.one('b').text(), av.one('time').attrs.datetime]).toEqual(['selective', 'Selective', '2026-09-29']);
    const cta = body.one('p', 'post-cta').one('a');
    expect([cta.attrs.href, cta.text()]).toEqual(['/contact/', prof.availability.cta]);
    const feat = body.one('p', 'post-featured').one('a');
    expect([feat.attrs.href, feat.text()]).toEqual(['/blog/my-homelab/', loadData(POSTS, PROJECTS, PROFILE).posts[0]!.title]);
    const links = body.kids('ul')[body.kids('ul').length - 1]!;
    expect(links.cls()).toEqual(['post-links']);
    expect(links.list('a').map((a) => [a.attrs.href, a.text()]))
      .toEqual([...prof.social_links.map((l: Rec) => [l.url, l.label]), ['/resume/Adithya-Rajendran-Research-CV.pdf', 'Résumé (PDF)']]);
  });

  test('test_about_with_only_what_is_required', () => {
    const body = mainOf('about/index.html', minimal).one('div', 'post-body');
    expect(body.list('h2').map((x) => x.attrs.id)).toEqual(['story', 'availability', 'elsewhere']);
    expect(body.one('p', 'post-availability').text()).toBe('Closed');
    expect(body.one('p', 'post-cta').one('a').attrs.href).toBe('/contact/');
    expect(mainOf('contact/index.html', minimal).list('p', 'post-cta')).toEqual([]);
    expect(body.one('ul', 'post-links').list('a').map((a) => a.attrs.href)).toEqual(['https://github.com/example']);
    expect(existsSync(join(minimal, 'resume'))).toBe(false);
  });

  test('test_experience', () => {
    const prof = profile;
    const art = mainOf('experience/index.html').one('article');
    expect([art.cls(), art.attrs['data-slug']]).toEqual([['post', 'page'], 'experience']);
    expect(art.one('p', 'post-lede').text()).toBe(prof.work_summary);
    let body = art.one('div', 'post-body');
    const entries = body.kids('section');
    expect(entries.map((e) => [e.cls(), e.attrs.id, e.attrs['data-kind']])).toEqual(prof.timeline.map((t: Rec) => [['entry'], t.id, t.kind]));
    expect(entries.map((e) => e.kids().map((c) => c.tag))).toEqual([['img', 'h2', 'p', 'p', 'ul'], ['img', 'h2', 'p'], ['h2', 'p']]);
    expect(entries.map((e) => e.one('h2').text())).toEqual(prof.timeline.map((t: Rec) => t.title));
    expect(entries.map((e) => e.one('p', 'post-meta').text())).toEqual([
      'Org <&> "Co" · Aug 2026 – now (expected 2028) · Remote & <home> · Full-time', 'Acme · May 2024 – Jul 2025', 'A University · 2019 – 2023']);
    expect(entries.slice(0, 2).map((e) => e.one('img').attrs.alt)).toEqual(['A logo <alt>', '']);
    expect(entries[0]!.one('ul').kids('li').map((li) => li.text())).toEqual(prof.timeline[0].highlights);
    expect(body.kids().filter((x) => x.tag === 'h2' || x.tag === 'h3').map((x) => [x.tag, x.attrs.id])).toEqual([['h2', 'skills-2'], ['h3', 'programming-languages'],
      ['h3', 'skills-3'], ['h2', 'credentials'], ['h2', 'talks-and-papers'], ['h2', 'resume']]);
    expect(body.kids('ul').filter((ul) => ul.cls().includes('post-tags')).map((ul) => ul.kids('li').map((li) => li.text())))
      .toEqual(prof.skill_groups.map((g: Rec) => g.skills));
    const creds = body.one('ul', 'post-credentials').kids('li');
    expect(creds.map((li) => squash(li.text()))).toEqual(['Cert <one> & "full" Issuer & Co · Sep 2023 – Sep 2026', 'Lifetime cert Lifelong · May 2018',
      'AWS Certified Minimal Jan 2020']);
    expect(creds.map((li) => li.list('img').map((i) => i.attrs.alt))).toEqual([['A badge <alt> & "text"'], [''], []]);
    expect(creds.map((li) => li.list('a').map((a) => a.attrs.href))).toEqual([['https://example.org/verify?id=1&x="y"'], [], []]);
    const talks = body.one('ul', 'post-talks').kids('li');
    expect(talks.map((li) => li.one('strong').text())).toEqual(prof.talks_and_papers.map((t: Rec) => t.title));
    expect(talks[0]!.one('p', 'post-meta').text()).toBe('Report · Oct 2026 · A venue <somewhere> · Ada & Bob');
    expect(talks[1]!.one('p', 'post-meta').text()).toBe('Talk · Mar 2024');
    expect(talks[0]!.one('ul', 'post-links').list('a').map((a) => [a.attrs.href, a.text()])).toEqual([
      ['/blog/files/Driving-Detection-Course-Report.pdf', 'Read <it> (PDF)'], ['https://example.org/source', 'Source'],
      ['/blog/my-homelab/', 'The post'], ['/portfolio/robot-scene-memory/', 'The project'], ['/portfolio/homelab/', 'Project: ' + projects.homelab!.name]]);
    expect(body.kids('ul')[body.kids('ul').length - 1]!.list('a').map((a) => a.attrs.href)).toEqual(['/resume/Adithya-Rajendran-Research-CV.pdf']);
    body = mainOf('experience/index.html', minimal).one('div', 'post-body');
    expect(body.list().filter((x) => (x.tag === 'h2' || x.tag === 'h3') && 'id' in x.attrs).map((x) => x.attrs.id)).toEqual(['skills', 'tools']);
    expect(body.one('section', 'entry').one('p', 'post-meta').text()).toBe('School · Sep 2020');
  });

  test('test_contact', () => {
    const prof = profile;
    const art = mainOf('contact/index.html').one('article');
    expect([art.cls(), art.attrs['data-slug']]).toEqual([['post', 'page'], 'contact']);
    expect([art.one('h1').text(), art.one('p', 'post-lede').text()]).toEqual(['Contact', prof.contact_intro]);
    let body = art.one('div', 'post-body');
    expect(body.kids('p')[0]!.text()).toBe(prof.contact_invitation);
    expect(body.kids('section')).toEqual([]);
    expect(body.kids('h2').map((x) => x.attrs.id)).toEqual(['elsewhere', 'availability']);
    const lis = body.one('ul', 'post-links').kids('li');
    expect(lis[0]!.text()).toContain('Write to me');
    const links = body.one('ul', 'post-links').list('a');
    expect(links.map((a) => [a.attrs.href, a.text(), a.attrs.target, a.attrs.rel])).toEqual([
      ...contactLinks(prof).map((l) => [l.url, l.label, '_blank', 'noopener']), ['/resume/Adithya-Rajendran-Research-CV.pdf', 'Résumé (PDF)', '_blank', 'noopener']]);
    expect(read(out, 'contact/index.html')).not.toContain('Credly');
    expect(read(out, 'contact/index.html')).not.toContain('mailto:');
    const realContact = mainOf('contact/index.html', real).one('div', 'post-body');
    expect(realContact.kids('h2').map((x) => x.attrs.id)).toEqual(['elsewhere', 'availability']);
    expect(realContact.one('ul', 'post-links').list('a').map((a) => [a.text(), a.attrs.target, a.attrs.rel])).toEqual([
      ['LinkedIn', '_blank', 'noopener'], ['GitHub', '_blank', 'noopener'], ['Résumé (PDF)', '_blank', 'noopener']]);
    expect(mainOf('about/index.html', real).one('ul', 'post-links').list('a').map((a) => a.text())).toContain('Credly');
    body = mainOf('contact/index.html', minimal).one('div', 'post-body');
    expect(body.kids('section')).toEqual([]);
    expect(body.one('ul', 'post-links').list('a').map((a) => a.attrs.href)).toEqual(['https://github.com/example']);
  });

  test('test_every_link_is_allowed_and_leads_somewhere', () => {
    for (const o of [out, minimal, real]) {
      const pages = new Map<string, string[]>();
      for (const rel of [...allPages(o), 'blog/index.html']) {
        for (const a of mainOf(rel, o).list()) {
          for (const attr of ['href', 'src']) {
            if (!(attr in a.attrs)) continue;
            const u = a.attrs[attr]!;
            if (u.startsWith('http://') || u.startsWith('https://')) {
              if (attr === 'href') expect([a.attrs.target, a.attrs.rel], u).toEqual(['_blank', 'noopener']);
              continue;
            }
            expect(u.startsWith('/') && !u.startsWith('//'), rel + ' ' + u).toBe(true);
            const { pathname: path, search, hash } = new URL(u, SITE);
            const frag = hash.slice(1);
            if (a.cls().includes('inspect-link')) {
              const slug = new URLSearchParams(search).get('model')!;
              expect([rel, attr, u]).toEqual(['portfolio/index.html', 'href', study(slug)?.url]);
              expect(existsSync(join(o, 'portfolio', slug, 'index.html'))).toBe(true);
            } else expect(u.split('#')[0], rel + ' ' + u).not.toContain('?');
            const target = join(o, path.replace(/^\/+/, ''), path.endsWith('/') ? 'index.html' : '');
            expect(existsSync(target.replace(/\/+$/, '')), rel + ' ' + u).toBe(true);
            if (frag) {
              if (!pages.has(target)) pages.set(target, new Tree(read(o, relative(o, target))).ids);
              expect(pages.get(target), rel + ' ' + u).toContain(frag);
            }
          }
        }
      }
    }
  });

  test('test_link_policy_on_these_pages', () => {
    const d = new Doc('t', 1, [], null, '/media', new Set(['homelab']));
    expect(parsed(renderInline('[x](/portfolio/homelab/) [y](/portfolio/) [z](/portfolio/nope/)', d)))
      .toBe(parsed('<a href="/portfolio/homelab/">x</a> <a href="/portfolio/">y</a> <a href="/portfolio/nope/">z</a>'));
    expect(d.warnings.length).toBe(1);
    expect(d.warnings[0]).toContain('no project nope');
    expect(renderInline('[x](/portfolio/homelab/)', new Doc('t', 1))).toBe('<a href="/portfolio/homelab/">x</a>');
  });

  type Shape = 'str' | 'int' | 'bool' | 'str?' | 'int?' | Shape[] | { [k: string]: Shape };
  const checkShape = (value: unknown, shape: Shape, where: string): void => {
    if (Array.isArray(shape)) {
      expect(Array.isArray(value), where).toBe(true);
      (value as unknown[]).forEach((v, i) => checkShape(v, shape[0]!, where + '[' + i + ']'));
    } else if (typeof shape === 'object') {
      expect(value !== null && typeof value === 'object' && !Array.isArray(value), where).toBe(true);
      expect(Object.keys(value as object), where).toEqual(Object.keys(shape));
      for (const [k, sh] of Object.entries(shape)) checkShape((value as Rec)[k], sh, where + '.' + k);
    } else {
      const optional = shape.endsWith('?');
      if (optional && value === null) return;
      const kind = shape.replace('?', '');
      if (kind === 'str') expect(typeof value, where).toBe('string');
      if (kind === 'bool') expect(typeof value, where).toBe('boolean');
      if (kind === 'int') expect(Number.isInteger(value), where).toBe(true);
    }
  };
  const PROJECT: Shape = { slug: 'str', url: 'str', name: 'str', title: 'str', summary: 'str', status: 'str', status_label: 'str', period: 'str?', year: 'str?',
    types: ['str'], role: 'str?', technologies: ['str'], featured: 'int?', quiet: 'bool' };
  const PROFILE_SHAPE: Shape = {
    v: 'str', name: 'str', headline: 'str', tagline: 'str', location: 'str', introduction: 'str', focus: ['str'],
    availability: { status: 'str', label: 'str', seeking: ['str'] },
    curiosities: [{ kind: 'str?', title: 'str', note: 'str?', url: 'str?' }],
    timeline: [{ id: 'str', url: 'str', kind: 'str', title: 'str', organization: 'str', org_short: 'str', period: 'str', year: 'str', current: 'bool',
      location: 'str?', employment: 'str?', summary: 'str?' }],
    links: [{ label: 'str', url: 'str' }],
    contact: { intro: 'str', invitation: 'str', links: [{ label: 'str', url: 'str' }], routes: [{ id: 'str', title: 'str', prompt: 'str' }] },
    resume: 'str?',
  };

  test('test_portfolio_json', () => {
    for (const [o, folder] of [[out, PROJECTS], [minimal, minProjects], [real, null]] as [string, string | null][]) {
      const doc = JSON.parse(read(o, 'portfolio/index.json'));
      checkShape(doc, { v: 'str', projects: [PROJECT] }, 'portfolio/index.json');
      expect(doc.v).toMatch(/^[0-9a-f]{8}$/);
      expect(doc.v).toBe(pyVersion(doc));
      const src = loadProjects(folder);
      expect(doc.projects.map((p: Rec) => p.slug)).toEqual(src.map((p) => p.slug));
      doc.projects.forEach((j: Rec, i: number) => {
        const p = src[i]!;
        expect([j.url, j.name, j.title, j.summary, j.status, j.types, j.role, j.technologies, j.featured, j.quiet])
          .toEqual(['/portfolio/' + p.slug + '/', p.name, p.title, p.summary, p.status, p.types, p.role, p.technologies, p.featured, Boolean(p.quiet)]);
        expect(j.year).toBe(p.started ? p.started.slice(0, 4) : null);
        expect(['Active', 'Complete']).toContain(j.status_label);
        expect(existsSync(join(o, j.url.replace(/^\/+/, ''), 'index.html'))).toBe(true);
      });
    }
    const j = Object.fromEntries(JSON.parse(read(out, 'portfolio/index.json')).projects.map((p: Rec) => [p.slug, p]));
    expect([j.homelab.period, j['robot-scene-memory'].period, j['quiet-featured'].period]).toEqual(['c. Dec 2022 – Mar 2023', null, '2024 – now']);
    const r = Object.fromEntries(JSON.parse(read(real, 'portfolio/index.json')).projects.map((p: Rec) => [p.slug, p]));
    expect([r['gmail-spam-filter'].period, r['driving-detection-evaluation'].period, r.homelab.period]).toEqual(['Dec 2022 – Oct 2026', '2026', '2022 – now']);
  });

  test('test_profile_json', () => {
    for (const [o, path] of [[out, PROFILE], [minimal, MINIMAL], [real, null]] as [string, string | null][]) {
      const doc = JSON.parse(read(o, 'profile.json'));
      checkShape(doc, PROFILE_SHAPE, 'profile.json');
      expect(doc.v).toBe(pyVersion(doc));
      const prof = loadProfile(path);
      expect(['name', 'headline', 'tagline', 'location', 'introduction', 'focus'].map((k) => doc[k]))
        .toEqual(['name', 'headline', 'tagline', 'location', 'introduction', 'focus_areas'].map((k) => prof[k]));
      const a = prof.availability;
      expect(doc.availability).toEqual({ status: a.status, label: a.cta, seeking: a.seeking });
      expect(doc.curiosities.map((c: Rec) => [c.title, c.note, c.url]))
        .toEqual(prof.current_curiosities.map((c: Rec) => [c.title, c.note, c.project && '/portfolio/' + c.project + '/']));
      expect(doc.timeline.map((t: Rec) => t.id)).toEqual(prof.timeline.map((t: Rec) => t.id));
      doc.timeline.forEach((t: Rec, i: number) => {
        const e = prof.timeline[i];
        expect([t.url, t.title, t.organization, t.org_short, t.kind, t.year, t.current, t.location, t.employment, t.summary])
          .toEqual(['/experience/#' + e.id, e.title, e.organization, e.org_short, e.kind, e.start_date.slice(0, 4), Boolean(e.is_current), e.location, e.employment, e.summary]);
      });
      expect(doc.links).toEqual(prof.social_links.map((l: Rec) => ({ label: l.label, url: l.url })));
      expect(doc.contact).toEqual({
        intro: prof.contact_intro, invitation: prof.contact_invitation, links: contactLinks(prof).map((l) => ({ label: l.label, url: l.url })),
        routes: Object.entries(prof.contact_routes as Record<string, Rec>).map(([k, v]) => ({ id: k, ...v })),
      });
      if (doc.resume) expect(existsSync(join(o, doc.resume.replace(/^\/+/, '')))).toBe(true);
    }
    const doc = JSON.parse(read(out, 'profile.json'));
    expect(doc.curiosities.map((c: Rec) => c.kind)).toEqual(['question', 'question', null]);
    expect(doc.timeline.map((t: Rec) => t.period)).toEqual(['Aug 2026 – now', 'May 2024 – Jul 2025', '2019 – 2023']);
    expect(doc.resume).toBe('/resume/Adithya-Rajendran-Research-CV.pdf');
    expect(JSON.parse(read(minimal, 'profile.json')).resume).toBeNull();
    const r = JSON.parse(read(real, 'profile.json'));
    expect(Object.fromEntries(r.timeline.map((t: Rec) => [t.id, t.period]))['canonical-2024']).toBe('May 2024 – Jul 2026');
  });

  test('test_faithful_to_the_data', () => {
    for (const [o, posts, projs, prof] of [[real, null, null, null], [out, POSTS, PROJECTS, PROFILE]] as [string, string | null, string | null, string | null][]) {
      const data = loadData(posts ?? join(DATA, 'posts'), projs ?? join(DATA, 'projects'), prof ?? join(DATA, 'profile.json'));
      for (const p of data.projects) {
        const t = mainOf('portfolio/' + p.slug + '/index.html', o);
        const text = squash(t.text());
        for (const k of ['title', 'summary', 'problem', 'approach', 'outcome', 'role', 'status_note', 'cover_caption']) if (p[k]) expect(text, p.slug + ' ' + k).toContain(squash(p[k]));
        for (const k of ['highlights', 'lessons', 'next_steps']) for (const x of p[k]) expect(text, p.slug + ' ' + k).toContain(mdText(x));
        for (const r of p.results) for (const x of [r.metric, r.value, r.note]) if (x) expect(text, p.slug + ' results').toContain(squash(x));
        for (const r of p.parameters) {
          expect(text).toContain(squash(r.label));
          expect(text).toContain(squash(r.value));
        }
        for (const l of p.links) expect(text, p.slug + ' links').toContain(squash(l.label));
        for (const x of p.technologies) expect(text).toContain(x);
        const have = new Set(words(text));
        expect(new Set(bodyWords(p.body).filter((w) => !have.has(w))), p.slug).toEqual(new Set());
        if (p.cover) expect(t.list('figure', 'post-cover').length).toBeGreaterThan(0);
      }
      const pr = data.profile;
      const about = squash(mainOf('about/index.html', o).text());
      for (const x of [...['name', 'tagline', 'headline', 'location', 'introduction'].map((k) => pr[k]), ...pr.bio.split('\n\n'), ...pr.focus_areas,
        ...pr.social_links.map((l: Rec) => l.label), ...pr.availability.seeking, pr.availability.cta,
        ...pr.current_curiosities.flatMap((c: Rec) => [c.title, c.note].filter((y) => y))]) {
        expect(about).toContain(squash(x));
      }
      const exp = mainOf('experience/index.html', o);
      const text = squash(exp.text());
      expect(text).toContain(pr.work_summary);
      for (const e of pr.timeline) {
        const sec = exp.list('section', 'entry').find((n) => n.attrs.id === e.id)!;
        const st = squash(sec.text());
        for (const x of [e.title, e.organization, ...e.highlights, e.summary, e.location]) if (x) expect(st, e.id).toContain(squash(x));
      }
      for (const g of pr.skill_groups) {
        expect(text).toContain(g.title);
        for (const x of g.skills) expect(text).toContain(x);
      }
      for (const c of pr.credentials) expect(text).toContain(c.title);
      for (const x of pr.talks_and_papers) for (const y of [x.title, x.venue, x.authors, x.abstract, ...x.links.map((l: Rec) => l.label)]) if (y) expect(text).toContain(squash(y));
      const contact = squash(mainOf('contact/index.html', o).text());
      for (const x of [pr.contact_intro, pr.contact_invitation, ...contactLinks(pr).map((l) => l.label)]) expect(contact).toContain(squash(x));
      const list = squash(mainOf('portfolio/index.html', o).text());
      for (const p of data.projects) {
        expect(list).toContain(squash(p.title));
        expect(list).toContain(squash(p.summary));
      }
    }
  });

  test('test_second_run_writes_nothing', () => {
    const o = fresh();
    const before = snapshot(o);
    expect(gen(o)).toMatch(/^0 written, \d+ unchanged, 0 removed\n$/);
    expect(snapshot(o)).toEqual(before);
  }, 120_000);

  test('test_nothing_outside_out', () => {
    const top = mkdtempSync(join(base, 'top-'));
    const o = join(top, 'out');
    gen(o);
    expect(readdirSync(top)).toEqual(['out']);
    expect(new Set(files(o).map((r) => r.split('/')[0]))).toEqual(new Set(['.generated-files', 'about', 'blog', 'contact', 'experience', 'media', 'portfolio',
      'profile.json', 'pages.json', 'station', 'resume', 'feed.xml', 'sitemap.xml', 'index.md', 'llms.txt', 'llms-full.txt', '_redirects']));
  }, 120_000);

  test('test_a_removed_project_is_removed_and_nothing_else', () => {
    const projs = mkdtempSync(join(base, 'projects-'));
    for (const f of readdirSync(PROJECTS)) if (f !== 'quiet-featured.md') copyFileSync(join(PROJECTS, f), join(projs, f));
    const o = fresh();
    const cover = readdirSync(join(o, 'media')).filter((m) => m.startsWith('0f0e342e'));
    expect(cover).toHaveLength(3);
    expect(cover.some((m) => m.includes('.480w.'))).toBe(true);
    expect(cover.some((m) => m.includes('.800w.'))).toBe(true);
    const mine = ['index.html', 'js/hand-written.js', 'media/hand-placed.webp', 'portfolio/notes.txt', 'about/extra.txt'];
    for (const rel of mine) {
      mkdirSync(dirname(join(o, rel)), { recursive: true });
      writeFileSync(join(o, rel), 'kept');
    }
    appendFileSync(join(o, RECORD), 'index.html\njs/hand-written.js\n../outside.txt\n/etc/passwd\n'
      + 'blog/../index.html\nmedia/../js/hand-written.js\nportfolio/../index.html\nprofile.jsonx\nabout/./../index.html\n');
    const log = gen(o, POSTS, projs);
    expect(log.split('\n').filter((l) => l.startsWith('removed')).sort()).toEqual([...cover.sort().map((m) => 'removed media/' + m),
      'removed portfolio/quiet-featured/article.json', 'removed portfolio/quiet-featured/index.html', 'removed portfolio/quiet-featured/index.md']);
    expect(existsSync(join(o, 'portfolio', 'quiet-featured'))).toBe(false);
    for (const rel of mine) expect(existsSync(join(o, rel)), rel).toBe(true);
    expect(read(o, RECORD).split('\n')).not.toContain('index.html');
    expect(gen(o, POSTS, projs)).toMatch(/^0 written, \d+ unchanged, 0 removed\n$/);
  }, 120_000);

  test('test_an_error_anywhere_writes_nothing', () => {
    const badProfile = join(base, 'bad-profile.json');
    const prof = JSON.parse(read(FIX, 'profile.json'));
    prof.contact_links = ['NoSuchLink'];
    writeFileSync(badProfile, JSON.stringify(prof));
    const badProjects = mkdtempSync(join(base, 'bad-projects-'));
    for (const f of readdirSync(PROJECTS)) copyFileSync(join(PROJECTS, f), join(badProjects, f));
    appendFileSync(join(badProjects, 'unranked.md'), '\n#### Too deep\n');
    const timeline = JSON.parse(read(FIX, 'profile.json'));
    timeline.timeline[0].id = 'loader';
    const badTimeline = join(base, 'bad-timeline.json');
    writeFileSync(badTimeline, JSON.stringify(timeline));
    const broken = join(base, 'broken.json');
    writeFileSync(broken, '{"name": ');
    for (const [kw, wordsWanted] of [[{ profile: badProfile }, 'there is no social link NoSuchLink'],
      [{ projects: badProjects }, 'unranked.md, line 12: headings are ## and ###'],
      [{ profile: badTimeline }, 'timeline id loader is already an id of the page'],
      [{ profile: broken }, 'not valid JSON']] as [Rec, string][]) {
      for (const o of [mkdtempSync(join(base, 'out-')), fresh()]) {
        const before = snapshot(o);
        const message = generateError(['--posts', POSTS, '--projects', kw.projects ?? PROJECTS, '--profile', kw.profile ?? PROFILE, '--out', o]);
        expect(message, wordsWanted).toContain(wordsWanted);
        expect(message).toContain('nothing was written');
        expect(snapshot(o)).toEqual(before);
      }
    }
  }, 300_000);
});
