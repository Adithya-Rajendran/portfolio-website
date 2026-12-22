// Published HTML, structured data, links, page Markdown and the full-text edition.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { PostView } from '../../app/components/article/types.ts';
import type { PublishedPage } from '../../content/portfolio.ts';
import { html } from './article.tsx';
import { home } from './home.tsx';
import { ROOT, SITE } from './paths.ts';
import { articleText, homeText } from './reading.ts';
import { files, generate, tmp, Tree } from './testing.ts';

const base = tmp('published-');
const read = (rel: string) => readFileSync(join(base, rel), 'utf8');
const source = join(ROOT, 'tools', 'testdata');
const fixture = join(source, 'site');

beforeAll(() => {
  generate(['--home', '--posts', join(source, 'posts'), '--projects', join(fixture, 'projects'),
    '--profile', join(fixture, 'profile.json'), '--out', base]);
}, 120_000);
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('the published portfolio', () => {
  test('the home page has a name, a WebSite author, a real project list and an optional station', () => {
    const tree = new Tree(read('index.html')), root = tree.root;
    const profile = JSON.parse(read('profile.json'));
    expect(tree.errors).toEqual([]);
    expect(root.one('h1').text()).toBe(profile.name);
    expect(root.one('main').text()).toContain(profile.tagline);
    expect(root.list('script').length).toBe(3);
    const ld = JSON.parse(root.list('script').find((s) => s.attrs.type === 'application/ld+json')!.text());
    expect(ld).toMatchObject({ '@type': 'WebSite', url: SITE + '/', author: { '@type': 'Person', name: profile.name } });
    expect(ld.author['@id']).toBe(ld.about['@id']);
    expect(ld.description).toContain('Arcadia Station');
    const entrance = root.one('template');
    expect(entrance.attrs.id).toBe('arrival-set');
    const lobby = entrance.one('picture');
    expect(lobby.attrs['data-room']).toBe('lobby');
    const preview = readFileSync(join(ROOT, 'public', 'arrival', 'lobby-entry-preview.webp'));
    expect(preview.length).toBeLessThan(2304);
    const scope = readFileSync(join(ROOT, 'public', 'arrival', 'lobby-scope-preview.webp'));
    expect(preview.length + scope.length).toBeLessThan(3072);
    expect(lobby.attrs.style).toContain('--scope:url(data:image/webp;base64,' + scope.toString('base64') + ')');
    expect(lobby.attrs.style).toContain('--first:url(data:image/webp;base64,' + preview.toString('base64') + ')');
    expect(root.one('picture', 'orbit-picture').list('source').map((s) => s.attrs.type)).toEqual(['image/avif', 'image/webp', 'image/avif']);
    const links = root.one('main').list('a').map((a) => a.attrs.href);
    expect(links.some((url) => /^\/portfolio\/[^/]+\/$/.test(url ?? ''))).toBe(true);
    expect(links).toContain('/blog/every-construct/');
    expect(links).toContain(profile.resume);
    expect(read('index.md')).not.toContain('</script>');
  });

  test('the first frame matches both orbital crops and adds no image request', () => {
    const picture = new Tree(read('index.html')).root.one('picture', 'orbit-picture');
    const style = picture.attrs.style ?? '';
    expect(picture.list('img')).toHaveLength(1);
    expect(picture.one('img').attrs.fetchpriority).toBe('high');
    let bytes = 0;
    for (const angle of ['portal', 'zenith']) {
      const file = readFileSync(join(ROOT, 'public', 'arrival', angle + '-preview.webp'));
      bytes += file.length;
      expect(style).toContain('--' + angle + ':url(data:image/webp;base64,' + file.toString('base64') + ')');
    }
    expect(bytes).toBeLessThan(3072);
    expect(read('index.md')).not.toContain('data:image');
  });

  test('one of the two orbital preloads applies at every window width', () => {
    const root = new Tree(read('index.html')).root;
    const portrait = root.one('picture', 'orbit-picture').list('source')[0].attrs.media;
    const covers = root.list('link').filter((link) => link.attrs.rel === 'preload' && /\/(?:portal|zenith)-/.test(link.attrs.imagesrcset ?? ''));
    expect(portrait).toBeTruthy();
    expect(covers.map((link) => link.attrs['data-cover'])).toEqual([portrait, 'not all and ' + portrait]);
  });

  test('HTML and Markdown share project outcomes, exhibit links and the four most recent notes', () => {
    const profile = JSON.parse(read('profile.json'));
    const projects = ['driving-detection-evaluation', 'robot-scene-memory', 'local-coding-agent-benchmarks']
      .map((slug, i) => ({ slug, title: 'Project ' + i, summary: 'Catalogue summary', order: i, featured: i + 1 }));
    const posts = Array.from({ length: 5 }, (_, i) => ({ slug: 'note-' + i, title: 'Note ' + i, minutes: 1, published: '2026-01-0' + (5 - i) }));
    const page = new Tree(html(() => home(profile, projects, posts, null))).root;
    const md = homeText(profile, projects, posts, null);
    const sample = page.one('span', 'play-pilot');
    const play = sample.one('a', 'inspect-link');
    expect(play.attrs.href).toBe('/portfolio/?view=3d&model=robot-scene-memory&try=1');
    expect(sample.one('a', 'pilot-article').attrs.href).toBe('/portfolio/robot-scene-memory/');
    expect(md).toContain('[Find the clock in 3D](' + SITE + play.attrs.href + ')');
    expect(html(() => home(profile, [], [], null))).not.toContain('play-pilot');
    const cards = page.one('section', 'project-deck').list('li');
    expect(cards).toHaveLength(3);
    for (const [i, card] of cards.entries()) {
      const result = card.one('p').text();
      expect(result).toContain(['26.9', 'same 12 images', '8 to 13'][i]);
      if (i === 1) expect(result).toContain('hidden object');
      expect(md).toContain(result);
      const path = '/portfolio/?view=3d&model=' + projects[i]!.slug;
      expect(card.one('a', 'inspect-link').attrs.href).toBe(path);
      expect(md).toContain('[Inspect in 3D](' + SITE + path + ')');
    }
    const links = page.one('section', 'dispatches').one('ol').list('a');
    expect(links).toHaveLength(4);
    for (const a of links) expect(md).toContain('(' + SITE + a.attrs.href + ')');
    expect(md).not.toContain('/blog/note-4/');
    const other = homeText(profile, [{ slug: 'new', title: 'New', summary: 'Fresh [note]' }], [], null);
    expect(other).toContain('Fresh \\[note\\]');
    expect(other).not.toContain('?view=3d&model=');
  });

  test('each page has one canonical URL and working Markdown and JSON alternatives', () => {
    const paths = files(base).filter((p) => p.endsWith('index.html'));
    const full = read('llms-full.txt');
    const records: PublishedPage[] = JSON.parse(read('pages.json'));
    expect(records).toHaveLength(paths.length);
    expect(paths.length).toBeGreaterThan(6);
    for (const path of paths) {
      const dir = path.slice(0, -'index.html'.length), tree = new Tree(read(path));
      const nav = tree.root.list('nav').find(n => n.attrs.id === 'pagenav')!;
      expect(nav.list('a').map(a => a.attrs.href).sort()).toEqual(['/', '/about/', '/blog/', '/contact/', '/experience/', '/portfolio/', '/station/']);
      const links = tree.root.list('link');
      const markdown = dir + 'index.md';
      expect(tree.errors, path).toEqual([]);
      expect(links.filter((l) => l.attrs.rel === 'canonical').map((l) => l.attrs.href)).toEqual([SITE + '/' + dir]);
      expect(links.filter((l) => l.attrs.type === 'text/markdown').map((l) => l.attrs.href)).toEqual(['/' + markdown]);
      expect(links.find((l) => l.attrs.rel === 'help')?.attrs.href).toBe('/llms.txt');
      const json = links.find((l) => l.attrs.rel === 'describedby')?.attrs.href;
      const guide = dir === 'station/';
      expect(json).toBe(guide ? '/station/model.json' : dir ? '/' + dir + 'article.json' : '/profile.json');
      const data = guide ? readFileSync(join(ROOT, 'public', json!), 'utf8') : read(json!.slice(1));
      expect(JSON.parse(data)).toBeTruthy();
      const md = read(markdown);
      const entry = records.find((p) => p.path === '/' + dir);
      expect(entry).toMatchObject({ url: SITE + '/' + dir, markdown: md });
      expect(entry?.title).toBeTruthy();
      if (entry?.kind === 'project') expect(['active', 'completed']).toContain(entry.status);
      else expect(entry).not.toHaveProperty('status');
      expect(md).toContain('[Original page](' + SITE + '/' + dir + ')');
      expect(full.split(md), path).toHaveLength(2);
      if (dir === '') {
        expect(tree.root.one('div', 'home-actions').one('a', 'launch').attrs.href).toBe('/?view=3d');
        expect(tree.root.one('nav', 'orbit-links').list('a').map((a) => a.attrs.href))
          .toEqual(['/?view=3d', '/portfolio/?view=3d', '/blog/?view=3d']);
        continue;
      }
      const buttons = tree.root.list('button').filter((button) => 'data-enter' in button.attrs);
      const entryButtons = guide ? tree.root.list('button').filter((b) => 'data-inspect' in b.attrs) : buttons;
      expect(entryButtons).toHaveLength(1);
      expect(entryButtons[0]!.attrs).toHaveProperty('hidden');
    }
    expect((full.match(/\[Original page\]/g) ?? []).length).toBe(paths.length);
  });

  test('the project list offers the same experiments in HTML and Markdown with a compact room preview', () => {
    const root = new Tree(read('portfolio/index.html')).root;
    const md = read('portfolio/index.md');
    const links = root.one('section', 'post-list').list('a').filter((a) => a.cls().includes('inspect-link'));
    expect(links.map((a) => a.attrs['aria-label'])).toEqual(['Boot the lab in 3D', 'Find the clock in 3D']);
    for (const a of links) expect(md).toContain('[' + a.attrs['aria-label'] + '](' + SITE + a.attrs.href + ')');
    const preview = root.one('header', 'arrival').one('picture').attrs.style;
    const file = readFileSync(join(ROOT, 'public', 'arrival', 'projects-preview.webp'));
    expect(file.length).toBeLessThan(512);
    expect(preview).toContain('url(data:image/webp;base64,' + file.toString('base64') + ')');
    expect(md).not.toContain('data:image');
  });

  test('only exhibits have a working experiment in their project header and Markdown', () => {
    const records: PublishedPage[] = JSON.parse(read('pages.json'));
    for (const [slug, action] of [['robot-scene-memory', 'Find the clock'], ['homelab', 'Boot the lab'], ['unranked', null]]) {
      const root = new Tree(read('portfolio/' + slug + '/index.html')).root;
      const md = read('portfolio/' + slug + '/index.md');
      const entry = records.find((p) => p.path === '/portfolio/' + slug + '/');
      const cards = root.one('header', 'story-entry').list('a', 'inspect-link');
      expect(cards).toHaveLength(action ? 1 : 0);
      if (action) {
        const path = '/portfolio/?view=3d&model=' + slug + '&try=1';
        expect(entry?.demo).toEqual({ label: action, url: SITE + path });
        expect(cards[0]!.attrs.href).toEqual(path);
        expect(cards[0]!.text()).toContain(action);
        expect(md).toContain('[' + action + ' in 3D](' + SITE + path + ')');
      } else {
        expect(entry).not.toHaveProperty('demo');
        expect(md).not.toContain('&try=1');
      }
    }
  });

  test('static records and the reading guide expose only published experiments and station estimates', () => {
    const guide = read('llms.txt');
    const records: PublishedPage[] = JSON.parse(read('pages.json'));
    const tools = records.flatMap((p) => p.experiment ? [p.experiment.tool] : []);
    expect(tools.sort()).toEqual(['calculate_station', 'inspect_clock_view', 'simulate_homelab']);
    for (const tool of tools) expect(guide).toContain(tool);
    for (const other of ['query_coding_benchmarks', 'compare_detector_settings']) expect(guide).not.toContain(other);
    const camera = records.find((p) => p.experiment?.model === 'clock')?.experiment;
    expect(camera).toMatchObject({ evidence: 'simulation', visiblePercentByCameraPercent: expect.arrayContaining([0, 51, 100]) });
    const station = records.find((p) => p.path === '/station/')?.experiment;
    expect(station).toMatchObject({
      tool: 'calculate_station', evidence: 'design estimate', modelData: '/station/model.json',
      nominal: { inputs: { wingOut: false, extraKW: 0 } }, wingLossExample: { inputs: { wingOut: true, extraKW: 100 } },
    });
    const root = new Tree(read('station/index.html')).root;
    expect(station?.model === 'station' && station.design).toEqual(JSON.parse(root.list('section').find((s) => s.attrs.id === 'systems')!.attrs['data-design']!));
  });

  test('the guide points to public, downloadable pages and files', () => {
    for (const m of read('llms.txt').matchAll(/\]\(([^)]+)\)/g)) {
      const url = new URL(m[1]!);
      expect(url.origin).toBe(SITE);
      const path = decodeURIComponent(url.pathname);
      const root = path === '/robots.txt' ? join(ROOT, 'public') : base;
      expect(existsSync(join(root, path, path.endsWith('/') ? 'index.html' : '')), path).toBe(true);
    }
  });

  test('the published post keeps its code, dates, nested lists, captions and safe link targets', () => {
    const post = read('blog/every-construct/index.md');
    expect(post).toContain('Published 2026-01-15 · Revised 2026-02-01');
    expect(post).toContain('## Takeaways');
    expect(post).toContain('  - A nested bullet.');
    expect(post).toContain('   1. A nested step.');
    expect(post).toContain('![A server rack with three small computers.](' + SITE + '/blog/media/');
    expect(post).toContain('Inside the rack.');
    expect(post).toContain('[file link](' + SITE + '/blog/files/gui-lxd-profile.yaml)');
    expect(post).toContain('a link that must be refused: bad.');
    expect(post).not.toContain('javascript:');
    expect(post).toContain('## Changes');
    const view = JSON.parse(read('blog/every-construct/article.json')) as PostView;
    for (const b of view.body) if (b.kind === 'pre') expect(post).toContain('```' + b.lang + '\n' + b.code + '\n```');
    view.body = [{ kind: 'pre', lang: 'text', code: 'example\n```\nend' },
      { kind: 'p', nodes: [['link', ['/blog/a(b)/', false], [['text', 'a [label]']]], ['code', '`example`']] }];
    const special = articleText(view, 'Writer');
    expect(special).toContain('````text\nexample\n```\nend\n````');
    expect(special).toContain('[a \\[label\\]](' + SITE + '/blog/a%28b%29/)');
    expect(special).toContain('`` `example` ``');
  });
});
