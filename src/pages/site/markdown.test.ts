// Tests of the posts that the page generator writes, carried over one for one from tools/test_site.py
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { html, inline, markdownHtml, renderInline } from './article.tsx';
import { RESERVED_PREFIXES, RUNTIME_IDS, outPath, writeOutputs } from './build.ts';
import { jsonLdText, humanDate } from './data.ts';
import { ContentError } from './errors.ts';
import { WEBP, imageInfo, mediaNames, orientPpm, run } from './images.ts';
import type { Inline } from './markdown.ts';
import { Doc, ESCAPABLE, InlineParser, renderMarkdown } from './markdown.ts';
import { DATA, ROOT, SHELL } from './paths.ts';
import { htmlEscape } from './py.ts';
import { Tree, files, generate, generateError, parsed, snapshot, tmp } from './testing.ts';

const FIXTURE = join(ROOT, 'tools', 'testdata', 'posts');
const RACK = '05754647a9226f0938def18645edaef5169c8aec-3000x4000.jpg';
const CARD = '5eeba53d61f7407b70834e8c7526f2a7d8b960a1-1200x630.png';
const EXPECTED_MAIN = "<main id=\"page\">\n<article class=\"post\" data-slug=\"every-construct\">\n  <header>\n    <p class=\"post-meta\"><time datetime=\"2026-01-15\">15 January 2026</time> · <span class=\"post-minutes\">1 min read</span> · <span class=\"post-revised\">Revised <time datetime=\"2026-02-01\">1 February 2026</time></span></p>\n    <h1>Every construct: a post that uses all of the Markdown the site accepts</h1>\n    <p class=\"post-lede\">A fixture for the renderer&#x27;s tests. It has a colon: here, &quot;quotes&quot;, an &lt;angle&gt; and an &amp; ampersand, which must all arrive intact.</p>\n    <ul class=\"post-tags\"><li>fixtures</li><li>markdown</li></ul>\n  </header>\n  <section class=\"post-takeaways\"><h2>Takeaways</h2><ul><li>The first takeaway, with <code>code</code> in it.</li><li>The second: it has a colon and a <a href=\"https://example.org/a?b=1&amp;c=2\" target=\"_blank\" rel=\"noopener\">link</a>.</li></ul></section>\n  <div class=\"post-body\">\n<p>An opening paragraph with <code>inline code</code>, <strong>strong text</strong>, <em>emphasis</em>, an <a href=\"https://example.org/path?x=1&amp;y=2#frag\" target=\"_blank\" rel=\"noopener\">external link</a> and an <a href=\"/blog/every-construct/\">internal link</a>. Characters that HTML cares about, &lt; &gt; &amp; &quot; &#x27;, must be escaped; a literal * and _ and ` stay as typed.</p>\n<p>A second paragraph\nthat is wrapped over two lines in the source and is still one paragraph.</p>\n<h2 id=\"lists\">Lists</h2>\n<ul>\n<li>A bullet.</li>\n<li>A bullet with <code>code</code> and a <a href=\"/portfolio/homelab/\">link</a>.<ul>\n<li>A nested bullet.</li>\n<li>Another nested bullet.</li>\n</ul></li>\n<li>A last bullet.</li>\n</ul>\n<ol>\n<li>First step.</li>\n<li>Second step.<ol>\n<li>A nested step.</li>\n</ol></li>\n<li>Third step.</li>\n</ol>\n<h3 id=\"a-third-level-heading-with-code-in-it\">A third-level heading with <code>code</code> in it</h3>\n<blockquote><p>A quotation, with <em>emphasis</em>.</p></blockquote>\n<h2 id=\"code\">Code</h2>\n<pre data-lang=\"bash\" tabindex=\"0\"><code># a comment with &lt;angle brackets&gt; &amp; an ampersand\nsudo sysctl -w vm.min_free_kbytes=1048576   # trailing spaces and tabs\tstay\necho &quot;a line with **stars** and _underscores_ that are not Markdown&quot;</code></pre>\n<pre data-lang=\"text\" tabindex=\"0\"><code>NVRM: GPU0 nvCheckOkFailedNoLog: Check failed: Out of memory [NV_ERR_NO_MEMORY]\n\na blank line above is part of the block</code></pre>\n<pre data-lang=\"yaml\" tabindex=\"0\"><code>devices:\n  x11:\n    type: proxy</code></pre>\n<h2 id=\"lists-2\">Lists</h2>\n<p>A second heading with the same text as an earlier one: its id must differ.</p>\n<figure><img RACK width=\"1200\" height=\"1600\" alt=\"A server rack with three small computers.\" loading=\"lazy\" decoding=\"async\"><figcaption>Inside the rack. The caption has &quot;quotes&quot; and a <a href=\"https://example.org\" target=\"_blank\" rel=\"noopener\">link</a>.</figcaption></figure>\n<figure><img CARDWEBP width=\"1200\" height=\"630\" alt=\"An image with no caption.\" loading=\"lazy\" decoding=\"async\"></figure>\n<p>A <a href=\"/blog/files/gui-lxd-profile.yaml\">file link</a> to something kept in data/assets/files, and a link that must be refused: bad.</p>\n  </div>\n  <footer>\n    <section class=\"post-changelog\"><h2>Changes</h2><ul><li><time datetime=\"2026-02-01\">1 February 2026</time> <b>Correction</b> Corrected a figure in the second section.</li><li><time datetime=\"2026-01-20\">20 January 2026</time> <b>Update</b> Added the section on lists.</li></ul></section>\n    <section class=\"post-projects\"><h2>Related projects</h2><ul class=\"post-links\"><li><a href=\"/portfolio/homelab/\">Rebuildable OpenStack homelab<span aria-hidden=\"true\"> &#8594;</span></a></li></ul></section>\n    <p class=\"post-next\"><a href=\"/blog/every-construct/\"><span>Next</span> Every construct: a post that uses all of the Markdown the site accepts</a> It is the only fixture, so it points at itself.</p>\n  </footer>\n</article>\n</main>";

function imageAttrs(file: string): string {
  const name = mediaNames(join(DATA, 'assets', 'images', file));
  const url = (w?: number) => '/blog/media/' + name(w);
  return 'sizes="(max-width: 545px) 89vw, (max-width: 760px) calc(100vw - 60px), 700px" srcset="'
    + url(480) + ' 480w, ' + url(800) + ' 800w, ' + url() + ' 1200w" src="' + url() + '"';
}

function same(got: string, want: string): void {
  expect(parsed(got)).toBe(parsed(want));
}

const roots: string[] = [];
function scratch(prefix: string): string {
  const d = tmp(prefix);
  roots.push(d);
  return d;
}
afterAll(() => { for (const d of roots) rmSync(d, { recursive: true, force: true }); });

describe('Shell', () => {
  const source = readFileSync(SHELL, 'utf8');
  const runWith = (text: string) => {
    const dir = scratch('test-shell-');
    const shell = join(dir, 'index.html'), out = join(dir, 'out');
    writeFileSync(shell, text);
    generate(['--posts', FIXTURE, '--shell', shell, '--out', out]);
    return out;
  };

  test('test_default_shell_is_the_source_shell', () => {
    expect(SHELL).toBe(join(ROOT, 'index.html'));
    expect(source).toContain('<script type="module" src="/src/main.js"></script>');
  });

  test('test_pages_come_from_the_given_shell', () => {
    const built = source.replace('<script type="module" src="/src/main.js"></script>', '<script type="module" crossorigin src="/app/index-test.js"></script>');
    expect(built).not.toBe(source);
    const out = runWith(built);
    const page = readFileSync(join(out, 'blog', 'every-construct', 'index.html'), 'utf8');
    expect(page).toContain('<script type="module" crossorigin src="/app/index-test.js"></script>');
    expect(page).not.toContain('/src/main.js');
  }, 120_000);

  test('test_a_shell_without_a_mark_writes_nothing', () => {
    const dir = scratch('test-shell-');
    const shell = join(dir, 'index.html');
    writeFileSync(shell, source.replace('<!--site:page-->', ''));
    expect(generateError(['--posts', FIXTURE, '--shell', shell, '--out', join(dir, 'out')])).toContain('<!--site:page-->');
    expect(existsSync(join(dir, 'out'))).toBe(false);
  }, 120_000);
});

describe('Site', () => {
  let base = '', out = '', log = '', page = '', shell = '';
  let tree: ReturnType<typeof Tree.prototype.root.one>;
  beforeAll(() => {
    base = scratch('test-site-');
    out = join(base, 'out');
    log = generate(['--posts', FIXTURE, '--out', out]);
    page = readFileSync(join(out, 'blog', 'every-construct', 'index.html'), 'utf8');
    shell = readFileSync(SHELL, 'utf8');
    tree = new Tree(page).root;
  }, 300_000);

  const freshOut = () => {
    const d = mkdtempSync(join(base, 'fresh-'));
    cpSync(out, d, { recursive: true });
    return d;
  };
  const postsDir = (extra: Record<string, string> = {}) => {
    const d = mkdtempSync(join(base, 'posts-'));
    copyFileSync(join(FIXTURE, 'every-construct.md'), join(d, 'every-construct.md'));
    for (const [slug, text] of Object.entries(extra)) writeFileSync(join(d, slug + '.md'), text);
    return d;
  };

  test('test_every_construct', () => {
    const main = page.slice(page.indexOf('<main id="page">'), page.indexOf('</main>') + 7);
    same(main, EXPECTED_MAIN.replace('RACK', imageAttrs(RACK)).replace('CARDWEBP', imageAttrs(CARD)));
  });

  test('test_head', () => {
    const head = page.slice(page.indexOf('<title>'), page.indexOf('<link rel="stylesheet"'));
    const title = 'Every construct: a post that uses all of the Markdown the site accepts';
    const url = 'https://adithya-rajendran.com/blog/every-construct/';
    const heads = parsed(head);
    expect(heads).toContain(parsed('<title>' + title + ' — Adithya Rajendran</title>'));
    for (const tag of ['<meta name="description" content="A fixture for the renderer&#x27;s tests. It has a colon: here, &quot;quotes&quot;, '
      + 'an &lt;angle&gt; and an &amp; ampersand, which must all arrive intact.">',
    '<link rel="canonical" href="' + url + '">', '<meta property="og:type" content="article">',
    '<meta property="og:title" content="' + title + '">', '<meta property="og:url" content="' + url + '">',
    '<meta property="og:image" content="https://adithya-rajendran.com/blog/media/' + CARD + '">',
    '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="A card with the post&#x27;s title.">',
    '<meta property="article:published_time" content="2026-01-15">',
    '<meta property="article:modified_time" content="2026-02-01">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="alternate" type="application/rss+xml" title="Adithya Rajendran — Writing" href="/feed.xml">']) {
      expect(heads).toContain(parsed(tag));
    }
    const ld = JSON.parse(tree.list('script').find((n) => n.attrs.type === 'application/ld+json')!.text());
    expect(ld['@type']).toBe('BlogPosting');
    expect([ld.headline, ld.datePublished, ld.dateModified, ld.author.name, ld.wordCount]).toEqual([title, '2026-01-15', '2026-02-01', 'Adithya Rajendran', 124]);
    expect([ld.mainEntityOfPage['@id'], ld.image, ld.keywords]).toEqual([url, 'https://adithya-rajendran.com/blog/media/' + CARD, 'fixtures, markdown']);
    expect(ld.description).toContain('an <angle>');
  });

  test('test_shell_unchanged_outside_the_three_replacements', () => {
    const a = shell.indexOf('<title>') + 7, b = shell.indexOf('</title>');
    const pieces = [shell.slice(0, a), shell.slice(b, shell.indexOf('<!--site:head-->')),
      shell.slice(shell.indexOf('<!--site:head-->') + 16, shell.indexOf('<!--site:page-->')), shell.slice(shell.indexOf('<!--site:page-->') + 16)];
    const pattern = new RegExp('^' + pieces.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)') + '$');
    for (const rel of ['every-construct/index.html', 'index.html']) {
      const m = pattern.exec(readFileSync(join(out, 'blog', rel), 'utf8'));
      expect(m, rel).toBeTruthy();
      expect(m![1]).not.toContain('<');
      expect(m![3]).toMatch(/^<nav id="pagenav"[^>]*>[\s\S]*<\/nav>\n<header class="(?:story-entry|arrival writing)">[\s\S]*<\/header>\n<main id="page">\n[\s\S]*\n<\/main>$/);
    }
  });

  test('test_well_formed_and_unique_ids', () => {
    for (const rel of files(join(out, 'blog')).filter((f) => f.endsWith('.html'))) {
      const t = new Tree(readFileSync(join(out, 'blog', rel), 'utf8'));
      expect(t.errors, rel).toEqual([]);
      expect(new Set(t.ids).size, rel).toBe(t.ids.length);
      const scripts = t.root.list('script').map((n) => n.attrs.type ?? '').sort();
      expect(scripts, rel).toEqual(['', 'application/ld+json', 'module']);
    }
  });

  test('test_heading_ids', () => {
    const body = tree.one('div', 'post-body');
    const ids = body.list().filter((h) => h.tag === 'h2' || h.tag === 'h3').map((h) => [h.tag, h.attrs.id]);
    expect(ids).toEqual([['h2', 'lists'], ['h3', 'a-third-level-heading-with-code-in-it'], ['h2', 'code'], ['h2', 'lists-2']]);
    const doc = new Doc('t.md', 1, ['next', 'page']);
    const [, d] = renderMarkdown('## Next\n\n## Lists 2\n\n## Lists\n\n## Lists\n\n## Lists 2\n\n## It\'s a *B*: `C`!', 'post', 1, doc);
    expect(d.sections.map((x) => x.id)).toEqual(['next-2', 'lists-2', 'lists', 'lists-3', 'lists-2-2', 'its-a-b-c']);
    expect(d.sections[d.sections.length - 1]).toEqual({ id: 'its-a-b-c', title: "It's a B: C!", level: 2 });
  });

  test('test_heading_ids_avoid_the_pages_ids', () => {
    const post = '---\ntitle: "Ids"\ndescription: "Headings named like parts of the page."\npublished: 2026-03-01\n---\n\n'
      + '## Reader\n\n## Step in\n\n## Stepin\n\n## Page\n\n## Reader\n\n## Hud\n\n## Brand\n\n## Back\n\n## Ways\n\n## UI SDK popover reset\n\n'
      + '## Route card\n\n## Experiment\n\n## Study title\n\n## Case title\n\n## Arrival notes\n\n## Room tab 0\n\n## Room panel 2\n';
    const o = freshOut();
    generate(['--posts', postsDir({ ids: post }), '--out', o]);
    const sections = JSON.parse(readFileSync(join(o, 'blog', 'index.json'), 'utf8')).posts.find((p: { slug: string }) => p.slug === 'ids').sections;
    expect(sections.map((x: { id: string }) => x.id)).toEqual([
      'reader-2', 'step-in', 'stepin-2', 'page-2', 'reader-3', 'hud-2', 'brand-2', 'back-2', 'ways-2', 'h-ui-sdk-popover-reset',
      'route-card-2', 'experiment-2', 'study-title-2', 'case-title-2', 'arrival-notes-2', 'h-room-tab-0', 'h-room-panel-2',
    ]);
    const t = new Tree(readFileSync(join(o, 'blog', 'ids', 'index.html'), 'utf8'));
    expect(new Set(t.ids).size).toBe(t.ids.length);
    expect(t.ids.filter((i) => RUNTIME_IDS.includes(i) || RESERVED_PREFIXES.some((p) => i.startsWith(p)))).toEqual([]);
    const made = new Set<string>();
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    for (const js of walk(join(ROOT, 'src')).filter((f) => /\.(js|ts|tsx)$/.test(f) && !f.includes('.test.') && !f.startsWith(join(ROOT, 'src', 'pages', 'site')))) {
      const text = readFileSync(js, 'utf8');
      if (js.endsWith('.tsx')) for (const m of text.matchAll(/<\w+(?: [^>]*?)? id="([a-z-]+)"/g)) made.add(m[1]!);
      for (const m of text.matchAll(/\.id = '([a-z-]+)'/g)) made.add(m[1]!);
      for (const m of text.matchAll(/(?:createElement|cloneNode)\([^)]*\), \{ id: '([^']+)'/g)) made.add(m[1]!);
      for (const m of text.matchAll(/`<\w+ id="([a-z-]+)"/g)) made.add(m[1]!);
    }
    const shellIds = new Set([...readFileSync(join(ROOT, 'index.html'), 'utf8').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]!));
    expect(new Set([...made].filter((i) => !shellIds.has(i)))).toEqual(new Set(RUNTIME_IDS));
  }, 120_000);

  test('test_nested_lists', () => {
    const body = tree.one('div', 'post-body');
    const ul = body.kids('ul')[0]!, ol = body.kids('ol')[0]!;
    expect(ul.kids('li').map((li) => li.children[0])).toEqual(['A bullet.', 'A bullet with ', 'A last bullet.']);
    expect(ul.kids('li')[1]!.kids('ul')[0]!.kids('li').map((li) => li.text())).toEqual(['A nested bullet.', 'Another nested bullet.']);
    expect(ol.kids('li')[1]!.kids('ol')[0]!.kids('li').map((li) => li.text())).toEqual(['A nested step.']);
    expect(ol.kids('li').length).toBe(3);
    expect(markdownHtml('- a\n    1. b\n    2. c\n- d')[0]).toBe('<ul>\n<li>a<ol>\n<li>b</li>\n<li>c</li>\n</ol></li>\n<li>d</li>\n</ul>');
  });

  test('test_code_byte_for_byte', () => {
    const src = readFileSync(join(FIXTURE, 'every-construct.md'), 'utf8');
    const fences = [...src.matchAll(/^```(\w+)\n([\s\S]*?)\n```$/gm)].map((m) => [m[1], m[2]]);
    const got = tree.list('pre').map((pre) => [pre.attrs['data-lang'], pre.one('code').text()]);
    expect(got).toEqual(fences);
    expect(got.length).toBe(3);
    for (const pre of tree.list('pre')) expect(pre.attrs.tabindex).toBe('0');
    expect(got[0]![1]).toContain('   # trailing spaces and tabs\tstay');
  });

  test('test_images', () => {
    const imgs = tree.one('div', 'post-body').list('img');
    expect(imgs.length).toBe(2);
    for (const img of imgs) {
      const [w, h] = imageInfo(join(out, img.attrs.src!.replace(/^\/+/, '')));
      expect([img.attrs.width, img.attrs.height]).toEqual([String(w), String(h)]);
      expect(Math.max(w, h)).toBeLessThanOrEqual(1600);
      expect(img.attrs.src!.endsWith('.webp')).toBe(true);
      const sources = img.attrs.srcset!.split(', ');
      expect(sources).toHaveLength(3);
      for (const candidate of sources) {
        const [url, width] = candidate.split(' ');
        const [smallW, smallH] = imageInfo(join(out, url!));
        expect(smallW + 'w').toBe(width);
        expect(smallW).toBeLessThanOrEqual(w);
        expect(Math.abs(smallH - smallW * h / w)).toBeLessThanOrEqual(0.5);
      }
    }
    expect([imgs[0]!.attrs.width, imgs[0]!.attrs.height]).toEqual(['1200', '1600']);
    const rack = join(out, 'blog', 'media', imgs[0]!.attrs.src!.split('/').pop()!);
    expect(readFileSync(rack).includes(Buffer.from('EXIF'))).toBe(false);
    const pixels = (...cmd: (string | number)[]) => {
      const ppm = join(base, 'thumb.ppm');
      run(join(WEBP, 'dwebp'), '-quiet', '-ppm', ...cmd, '-o', ppm);
      return ppm;
    };
    const read = (ppm: string) => {
      const d = readFileSync(ppm);
      return d.subarray(d.length - 30 * 40 * 3);
    };
    const via = (w: number, h: number, turn: boolean) => {
      const webp = join(base, 'thumb.webp');
      run(join(WEBP, 'cwebp'), '-quiet', '-lossless', '-resize', w, h, join(DATA, 'assets', 'images', RACK), '-o', webp);
      const ppm = pixels(webp);
      if (turn) orientPpm(ppm, 6);
      return read(ppm);
    };
    const got = read(pixels('-scale', 30, 40, rack));
    const diff = (a: Uint8Array, b: Uint8Array) => a.reduce((s, x, i) => s + Math.abs(x - b[i]!), 0) / a.length;
    expect(diff(got, via(40, 30, true)) * 3).toBeLessThan(diff(got, via(30, 40, false)));
    expect(readFileSync(join(DATA, 'assets', 'images', CARD)).equals(readFileSync(join(out, 'blog', 'media', CARD)))).toBe(true);
  }, 120_000);

  test('test_orient', () => {
    const ppm = join(base, 'o.ppm');
    const cases: Record<number, [number, number, number[]]> = {
      1: [3, 2, [1, 2, 3, 4, 5, 6]], 6: [2, 3, [4, 1, 5, 2, 6, 3]], 8: [2, 3, [3, 6, 2, 5, 1, 4]],
      3: [3, 2, [6, 5, 4, 3, 2, 1]], 2: [3, 2, [3, 2, 1, 6, 5, 4]], 4: [3, 2, [4, 5, 6, 1, 2, 3]],
      5: [2, 3, [1, 4, 2, 5, 3, 6]], 7: [2, 3, [6, 3, 5, 2, 4, 1]],
    };
    const triple = (list: number[]) => Buffer.from(list.flatMap((i) => [i, i, i]));
    for (const [o, want] of Object.entries(cases)) {
      writeFileSync(ppm, Buffer.concat([Buffer.from('P6\n3 2\n255\n'), triple([1, 2, 3, 4, 5, 6])]));
      orientPpm(ppm, Number(o));
      expect(readFileSync(ppm).equals(Buffer.concat([Buffer.from('P6\n' + want[0] + ' ' + want[1] + '\n255\n'), triple(want[2])])), o).toBe(true);
    }
  });

  test('test_escaping', () => {
    expect(htmlEscape('< > & " \'')).toBe('&lt; &gt; &amp; &quot; &#x27;');
    same(renderInline('< > & " \' <script>x</script> `<&>`'),
      '&lt; &gt; &amp; &quot; &#x27; &lt;script&gt;x&lt;/script&gt; <code>&lt;&amp;&gt;</code>');
    expect(renderInline('< > & " \' <script>x</script> `<&>`')).not.toMatch(/<script|<[^/ac]|<a /);
    same(renderInline('[a](https://x.org/?q="1"&r=\'<b>\')'),
      '<a href="https://x.org/?q=&quot;1&quot;&amp;r=&#x27;&lt;b&gt;&#x27;" target="_blank" rel="noopener">a</a>');
    expect(renderInline('[a](https://x.org/?q="1"&r=\'<b>\')')).toContain('href="https://x.org/?q=&quot;1&quot;&amp;r=\'&lt;b>\'"');
    same(markdownHtml('```text\n</code></pre><b>"&\'\n```')[0],
      '<pre data-lang="text" tabindex="0"><code>&lt;/code&gt;&lt;/pre&gt;&lt;b&gt;&quot;&amp;&#x27;</code></pre>');
    const fig = markdownHtml('![a "b" <c> & \'d\'](../assets/images/' + CARD + ' "x \\"<y>\\" & \'z\'")')[0];
    expect(new Tree(fig).root.one('img').attrs.alt).toBe('a "b" <c> & \'d\'');
    same(new Tree(fig).root.one('figcaption').text(), 'x "<y>" & \'z\'');
    expect(fig).toContain('<figcaption>x "&lt;y>" &amp; \'z\'</figcaption>');
    const ld = jsonLdText({ description: '</script><!-- <b> & "q" \'s\'' });
    expect(ld).not.toContain('<');
    expect(JSON.parse(ld).description).toBe('</script><!-- <b> & "q" \'s\'');
  });

  test('test_link_policy', () => {
    const d = new Doc('t.md', 1);
    const r = (md: string) => renderInline(md, d, 1);
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example',
      '/\\evil.example', 'relative/path', '#frag', 'ftp://x']) {
      expect(r('[bad](' + bad + ')'), bad).toBe('bad');
    }
    expect(d.warnings.length).toBe(9);
    expect(r('[x](https://e.org/a)')).toBe('<a href="https://e.org/a" target="_blank" rel="noopener">x</a>');
    expect(r('[x](http://e.org/)')).toBe('<a href="http://e.org/" target="_blank" rel="noopener">x</a>');
    expect(r('[x](mailto:a@b.c)')).toBe('<a href="mailto:a@b.c">x</a>');
    expect(r('[x](/blog/every-construct/)')).toBe('<a href="/blog/every-construct/">x</a>');
    expect(r('[x](/portfolio/homelab/)')).toBe('<a href="/portfolio/homelab/">x</a>');
    expect(r('[x](/portfolio/)')).toBe('<a href="/portfolio/">x</a>');
    expect(r('[x](../assets/files/8b46b93f83223a11d762796f2775bb697b0a94ce.yaml)')).toBe('<a href="/blog/files/gui-lxd-profile.yaml">x</a>');
    expect(page).toContain('<a href="/blog/files/gui-lxd-profile.yaml">file link</a>');
    expect(page).toContain('a link that must be refused: bad.</p>');
    expect(readFileSync(join(DATA, 'assets', 'files', '8b46b93f83223a11d762796f2775bb697b0a94ce.yaml'))
      .equals(readFileSync(join(out, 'blog', 'files', 'gui-lxd-profile.yaml')))).toBe(true);
    expect(page.toLowerCase()).not.toContain('javascript:');
  });

  test('test_errors_name_post_and_line', () => {
    const cases: [string, number, string][] = [['para\n\n# One', 3, 'only h1'], ['#### Four', 1, '## and ###'], ['```js\nx\n```', 1, 'unknown code language'],
      ['```bash\nx', 1, 'not closed'], ['- a\n        - b', 2, 'one nested level'], ['a\n\n---', 3, 'rules'],
      ['| a |', 1, 'tables'], ['    x = 1', 1, 'indented code'], ['* a', 1, 'list items'],
      ['a ![b](../assets/images/x.png)', 1, 'alone'], ['![b](../assets/images/missing.png)', 1, 'not in data'],
      ['x\n[a](../assets/files/missing.pdf)', 2, 'not in data'], ['[a](/x "t")', 1, 'title']];
    for (const [md, line, words] of cases) {
      let error: unknown = null;
      try {
        renderMarkdown(md, 'p.md', 20);
      } catch (e) {
        error = e;
      }
      expect(error, md).toBeInstanceOf(ContentError);
      expect(String((error as Error).message)).toContain('p.md, line ' + (line + 19) + ':');
      expect(String((error as Error).message)).toContain(words);
    }
  });

  test('test_human_date', () => {
    expect(['2026-03-30', '2026-02-01', '2025-12-09'].map(humanDate)).toEqual(['30 March 2026', '1 February 2026', '9 December 2025']);
  });

  test('test_index_json_and_list', () => {
    const idx = JSON.parse(readFileSync(join(out, 'blog', 'index.json'), 'utf8'));
    expect(idx.v).toMatch(/^[0-9a-f]{8}$/);
    expect(idx.posts.length).toBe(1);
    const p = idx.posts[0];
    expect(Object.keys(p)).toEqual(['slug', 'url', 'title', 'description', 'published', 'revised', 'date', 'minutes', 'words', 'tags', 'sections']);
    expect([p.url, p.date, p.revised, p.minutes, p.tags]).toEqual(['/blog/every-construct/', '15 January 2026', '2026-02-01', 1, ['fixtures', 'markdown']]);
    expect(p.sections[1]).toEqual({ id: 'a-third-level-heading-with-code-in-it', title: 'A third-level heading with code in it', level: 3 });
    const list = readFileSync(join(out, 'blog', 'index.html'), 'utf8');
    expect(list).toContain('<title>Writing — Adithya Rajendran</title>');
    const lede = 'I write about robot perception, GPU memory and running a private cloud at home.';
    expect(list).toContain('<meta name="description" content="' + lede);
    expect(list).toContain('"@type": "Blog"');
    expect(list).toContain('<section class="post-list">\n  <h1>Writing</h1>\n  <p class="post-lede">' + lede);
    expect(list).toContain('    <li><a href="/blog/every-construct/">Every construct: a post that uses all of the Markdown the site accepts</a> '
      + '<p>A fixture for the renderer\'s tests.');
    expect(list).toContain('\n        <p class="post-meta"><time datetime="2026-01-15">15 January 2026</time> · 1 min read</p></li>\n  </ol>');
  });

  test('test_no_posts', () => {
    const empty = mkdtempSync(join(base, 'empty-')), o = mkdtempSync(join(base, 'out-'));
    generate(['--posts', empty, '--out', o]);
    expect(readdirSync(join(o, 'blog')).filter((f) => f !== 'files').sort()).toEqual(['article.json', 'index.html', 'index.json', 'index.md']);
    expect(JSON.parse(readFileSync(join(o, 'blog', 'index.json'), 'utf8')).posts).toEqual([]);
  }, 120_000);

  test('test_second_run_writes_nothing', () => {
    const n = [...log.matchAll(/^wrote (?!feed|sitemap|llms\.txt|_redirects|resume\/)/gm)].length;
    expect(log).toContain(n + ' written, 0 unchanged, 0 removed');
    expect(n).toBeGreaterThan(7);
    const o = freshOut();
    const before = snapshot(o);
    const again = generate(['--posts', FIXTURE, '--out', o]);
    expect(again.trim().split('\n')).toEqual(['0 written, ' + n + ' unchanged, 0 removed']);
    expect(snapshot(o)).toEqual(before);
  }, 120_000);

  test('test_removed_post_is_removed', () => {
    const other = '---\ntitle: "Other"\ndescription: "Another post."\npublished: 2026-02-10\n---\n'
      + '![A photo.](../assets/images/b70060c0abca9a0239f186395795e2e8fb2538cb-3000x4000.jpg)\n\n'
      + 'A [CV](../assets/files/e70b01e95fdcf9f4e5d8ad06a0e32b28f62060c2.pdf).\n';
    const posts = postsDir({ other }), o = freshOut();
    generate(['--posts', posts, '--out', o]);
    const made = Object.keys(snapshot(o));
    const mine = made.filter((p) => !(p in snapshot(out)));
    expect(mine.length, mine.join(' ')).toBe(7);
    expect(mine.filter((p) => p.startsWith('blog/media/'))).toHaveLength(3);
    expect(mine).toContain('blog/other/index.html');
    expect(mine).toContain('blog/other/index.md');
    expect(mine).toContain('blog/other/article.json');
    expect(JSON.parse(readFileSync(join(o, 'blog', 'index.json'), 'utf8')).posts.map((p: { slug: string }) => p.slug)).toEqual(['other', 'every-construct']);
    unlinkSync(join(posts, 'other.md'));
    const again = generate(['--posts', posts, '--out', o]);
    for (const p of mine) {
      expect(again).toContain('removed ' + p);
      expect(existsSync(join(o, p)), p).toBe(false);
    }
    expect(existsSync(join(o, 'blog', 'other'))).toBe(false);
    expect(new Set(Object.keys(snapshot(o)))).toEqual(new Set(Object.keys(snapshot(out))));
  }, 120_000);

  test('test_writes_only_inside_out', () => {
    const top = mkdtempSync(join(base, 'top-'));
    const o = join(top, 'x', 'out');
    const bad = '---\ntitle: "Bad"\ndescription: "Escapes."\npublished: 2026-03-01\nimage: ../../../public/exhibit-review.png\n---\n\nText.\n';
    expect(generateError(['--posts', postsDir({ bad }), '--out', o])).toContain('nothing was written');
    expect(files(top)).toEqual([]);
    mkdirSync(o, { recursive: true });
    symlinkSync(top, join(o, 'up'));
    for (const rel of ['../x.txt', 'blog/../../x.txt', 'blog/media/../../../x.txt', '/tmp/x.txt', 'up/x.txt', '.', '']) {
      expect(() => outPath(o, rel), rel).toThrow(ContentError);
    }
    expect(outPath(o, 'blog/media/a.png')).toBe(join(resolve(o), 'blog', 'media', 'a.png'));
    expect(() => writeOutputs(o, new Map([['blog/index.json', Buffer.from('{}')], ['blog/../../escaped', Buffer.from('x')]]))).toThrow(ContentError);
    expect(readdirSync(o)).toEqual(['up']);
  }, 120_000);

  test('test_bad_post_writes_nothing', () => {
    const bad = '---\ntitle: "Bad"\ndescription: "Broken."\npublished: 2026-03-01\n---\n\nFine.\n\n#### Too deep\n';
    const posts = postsDir({ bad });
    for (const o of [mkdtempSync(join(base, 'out-')), freshOut()]) {
      const before = snapshot(o);
      const message = generateError(['--posts', posts, '--out', o]);
      expect(message).toContain('bad.md, line 9: headings are ## and ###');
      expect(message).toContain('nothing was written');
      expect(snapshot(o)).toEqual(before);
    }
  }, 120_000);
});

class OldInline {
  s: string;
  doc: Doc;
  line: number | null;
  links: boolean;

  constructor(text: string, doc: Doc, line: number | null = null, links = true) {
    this.s = text;
    this.doc = doc;
    this.line = line;
    this.links = links;
  }

  at(i: number): number | null {
    return this.line ? this.line + this.s.slice(0, i).split('\n').length - 1 : null;
  }

  parse(start = 0, closer: string | null = null, endAt: number | null = null): [Inline[], number, boolean] {
    const s = this.s, end = endAt === null ? s.length : endAt;
    const nodes: Inline[] = [], buf: string[] = [];
    let i = start;
    const flush = () => {
      if (buf.length) {
        nodes.push(['text', buf.join('')]);
        buf.length = 0;
      }
    };
    while (i < end) {
      const c = s[i]!;
      if (c === '\\' && i + 1 < end && ESCAPABLE.includes(s[i + 1]!)) {
        buf.push(s[i + 1]!);
        i += 2;
      } else if (c === '`') {
        const k = this.run(i, '`', end);
        let j = i + k;
        for (;;) {
          j = s.indexOf('`', j);
          if (j >= end) j = -1;
          if (j < 0 || this.run(j, '`', end) === k) break;
          j += this.run(j, '`', end);
        }
        if (j < 0) {
          buf.push('`'.repeat(k));
          i += k;
          continue;
        }
        let code = s.slice(i + k, j).replace(/\n/g, ' ');
        if (code.length > 2 && code[0] === ' ' && code[code.length - 1] === ' ' && code.trim()) code = code.slice(1, -1);
        flush();
        nodes.push(['code', code]);
        i = j + k;
      } else if (c === '*') {
        const k = this.run(i, '*', end);
        const prev = i ? s[i - 1]! : ' ', next = i + k < end ? s[i + k]! : ' ';
        const canClose = !/\s/.test(prev), canOpen = !/\s/.test(next);
        if (closer && canClose && ((closer === '*' && !(k >= 2 && canOpen)) || (closer === '**' && k >= 2))) {
          flush();
          return [nodes, i + closer.length, true];
        }
        if (canOpen) {
          const d = k >= 2 ? '**' : '*';
          const [inner, j, closed] = this.parse(i + d.length, d, end);
          if (!closed && closer === '*' && canClose) {
            flush();
            return [nodes, i + 1, true];
          }
          if (closed && inner.length) {
            flush();
            nodes.push([d === '**' ? 'strong' : 'em', inner]);
            i = j;
            continue;
          }
        }
        buf.push(s.slice(i, i + k));
        i += k;
      } else if (c === '!' && s.startsWith('![', i)) {
        this.doc.error(this.at(i), 'an image must be alone in its paragraph: ![alt](../assets/images/<file> "caption")');
      } else {
        const link = c === '[' && this.links ? this.link(i, end) : null;
        if (link) {
          flush();
          nodes.push(link[0]);
          i = link[1];
        } else {
          buf.push(c);
          i += 1;
        }
      }
    }
    flush();
    return [nodes, i, closer === null];
  }

  run(i: number, ch: string, end: number): number {
    let j = i;
    while (j < end && this.s[j] === ch) j++;
    return j - i;
  }

  link(i: number, end: number): [Inline, number] | null {
    const s = this.s;
    let depth = 0, j = i;
    while (j < end) {
      const c = s[j]!;
      if (c === '\\') {
        j += 2;
        continue;
      }
      if (c === '`') {
        const k = this.run(j, '`', end);
        let close = s.indexOf('`'.repeat(k), j + k);
        if (close + k > end) close = -1;
        j = close >= 0 ? close + k : j + k;
        continue;
      }
      depth += (c === '[' ? 1 : 0) - (c === ']' ? 1 : 0);
      if (depth === 0) break;
      j += 1;
    }
    if (j >= end || !s.startsWith('](', j)) return null;
    let k = j + 2;
    depth = 0;
    while (k < end && !/\s/.test(s[k]!)) {
      depth += (s[k] === '(' ? 1 : 0) - (s[k] === ')' ? 1 : 0);
      if (depth < 0) break;
      k += 1;
    }
    const url = s.slice(j + 2, k);
    if (k < end && /\s/.test(s[k]!)) {
      const rest = s.slice(k, end).trimStart();
      if (['"', "'", '('].some((q) => rest.startsWith(q))) this.doc.error(this.at(i), 'links with a title are not supported: [text](url)');
      return null;
    }
    if (k >= end || !url) return null;
    const label = new OldInline(s.slice(0, j), this.doc, this.line, false).parse(i + 1, null, j)[0];
    const target = this.doc.link(url, this.at(i));
    return [['link', target, label], k + 1];
  }
}

describe('InlineParser', () => {
  const fast = (text: string, want: string, limit = 1.0) => {
    const t = performance.now();
    const got = renderInline(text, new Doc('t.md', 1), 1);
    const took = (performance.now() - t) / 1000;
    expect(took, JSON.stringify(text.slice(0, 30)) + '... took ' + took.toFixed(2) + ' s').toBeLessThan(limit);
    expect(parsed(got), JSON.stringify(text.slice(0, 30))).toBe(parsed(want));
  };

  test('test_unclosed_stars_are_text', () => {
    const globs = 'Copy ' + Array.from({ length: 500 }, (_, i) => '*.' + ['yaml', 'yml', 'json', 'toml', 'md'][i % 5] + i).join(', ') + ' files.';
    for (const text of ['*a '.repeat(5000), globs, '*' + 'a *'.repeat(5000), '*'.repeat(5000), '* a'.repeat(5000)]) fast(text, htmlEscape(text));
  });

  test('test_long_runs', () => {
    const ticks = Array.from({ length: 99 }, (_, k) => '`'.repeat(k + 1) + 'a').join('');
    for (const text of ['`'.repeat(5000), ticks, '['.repeat(5000), ']'.repeat(5000), '[]'.repeat(2500), '['.repeat(2500) + ']'.repeat(2500),
      '[a]('.repeat(2000), '[a](b '.repeat(2000), '(('.repeat(2500) + '[a](' + '('.repeat(5000)]) {
      fast(text, htmlEscape(text));
    }
    fast('\\\\'.repeat(2500) + '\\', '\\'.repeat(2501));
    fast('\\['.repeat(2000) + '](x'.repeat(2000), '['.repeat(2000) + '](x'.repeat(2000));
    fast('\\*'.repeat(2500), '*'.repeat(2500));
    fast('` '.repeat(2500), '<code> </code> '.repeat(1250));
    fast('[a](/b)'.repeat(2000), '<a href="/b">a</a>'.repeat(2000));
  });

  test('test_emphasis_at_scale', () => {
    fast('**a *b* c** '.repeat(2000), '<strong>a <em>b</em> c</strong> '.repeat(2000));
    fast('a*'.repeat(5000), 'a<em>a</em>'.repeat(2500));
    let text = 'x', want = 'x';
    for (let k = 0; k < 1000; k++) {
      const [d, tag] = k % 2 ? ['**', 'strong'] : ['*', 'em'];
      text = d + 'a ' + text + ' b' + d;
      want = '<' + tag + '>a ' + want + ' b</' + tag + '>';
    }
    fast(text, want);
  });

  test('test_same_as_the_recursive_parser', () => {
    const render = (make: (t: string, d: Doc) => Inline[], text: string): string => {
      const doc = new Doc('t.md', 1);
      let nodes: Inline[];
      try {
        nodes = make(text, doc);
      } catch (e) {
        if (e instanceof ContentError) return e.message;
        throw e;
      }
      return JSON.stringify([html(() => inline(nodes)), [...new Set(doc.warnings)].sort()]);
    };
    let seed = 20261122;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (const alphabet of ['*_`[]()\\ab ', '*_`[]()\\ab !/"\n']) {
      for (let n = 0; n < 2500; n++) {
        const length = Math.floor(random() * 15);
        const text = Array.from({ length }, () => alphabet[Math.floor(random() * alphabet.length)]).join('');
        expect(render((t, d) => new InlineParser(t, d, 1).parse(), text), JSON.stringify(text))
          .toBe(render((t, d) => new OldInline(t, d, 1).parse()[0], text));
      }
    }
  });
});
