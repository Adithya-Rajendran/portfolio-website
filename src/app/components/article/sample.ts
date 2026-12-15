// Sample views of every kind of article and the HTML that the article components draw for them, for the tests of the plain pages and of the reader
import type { View } from './types.ts';

export const SAMPLE: View[] = [
  {
    kind: 'post', slug: 'sample', title: 'A sample post', description: 'Its lede.', published: { iso: '2026-03-04', text: '4 March 2026' }, minutes: 5,
    revised: { iso: '2026-04-05', text: '5 April 2026' }, tags: ['one', 'two'], takeaways: [[['text', 'Take '], ['strong', [['text', 'this']]]]],
    body: [
      { kind: 'p', nodes: [['text', 'A '], ['code', 'x < y'], ['text', ' and '], ['em', [['text', 'more']]], ['text', ' with '], ['link', ['https://example.org/', true], [['text', 'a link']]]] },
      { kind: 'h', level: 2, id: 'first', nodes: [['text', 'First']] },
      { kind: 'h', level: 3, id: 'deeper', nodes: [['text', 'Deeper']] },
      { kind: 'pre', lang: 'bash', code: 'echo "one" && echo two' },
      { kind: 'figure', src: '/blog/media/a.webp', width: 640, height: 360, alt: 'A picture', caption: [['text', 'Its caption']] },
      { kind: 'quote', paras: [[['text', 'Said once.']], [['text', 'Said twice.']]] },
      { kind: 'list', tag: 'ol', start: 3, items: [{ nodes: [['text', 'Three']], lists: [{ tag: 'ul', start: 1, items: [{ nodes: [['text', 'Inner']], lists: [] }] }] }, { nodes: [['text', 'Four']], lists: [] }] },
    ],
    changelog: [{ date: { iso: '2026-04-05', text: '5 April 2026' }, kind: 'Fixed', note: [['text', 'A fix.']] }],
    next: { slug: 'other', title: 'The other post', reason: [['text', 'Because.']] },
  },
  {
    kind: 'blog', about: 'What is written here.',
    entries: [{ url: '/blog/sample/', title: 'A sample post', description: 'Its lede.', published: { iso: '2026-03-04', text: '4 March 2026' }, minutes: 5 }],
  },
  {
    kind: 'project', slug: 'thing', meta: { status: 'Active', period: 'Jan 2026 – now', types: 'Software, Research' }, title: 'A thing', summary: 'What it is.',
    role: 'Builder', statusNote: 'Still going.', technologies: ['Rust'],
    cover: { id: 'project-figure', img: { src: '/media/c.webp', width: 800, height: 450, alt: 'The cover', cls: 'post-cover-image', lazy: false }, caption: 'The caption' },
    parts: [
      { kind: 'p', id: 'problem', title: 'Problem', text: 'A problem.' },
      { kind: 'blocks', blocks: [{ kind: 'p', nodes: [['text', 'Body.']] }] },
      { kind: 'list', id: 'highlights', title: 'Highlights', items: [[['text', 'High']]] },
      { kind: 'facts', id: 'results', title: 'Results', rows: [{ term: 'Speed', value: '2x', note: 'Measured.' }, { term: 'Size', value: '1 MB', note: null }] },
      { kind: 'links', id: 'links', title: 'Links', items: [{ kind: 'code', link: ['link', ['https://example.org/code', true], [['text', 'Code']]], note: null }, { kind: null, link: ['link', null, [['text', 'Gone']]], note: null }] },
    ],
    next: { slug: 'other', title: 'Another thing' },
  },
  {
    kind: 'portfolio', intro: 'The things.',
    groups: [{ id: 'selected', title: 'Selected projects', items: [{ slug: 'thing', title: 'A thing', summary: 'What it is.', quiet: true, meta: { status: 'Complete', period: null, types: 'Hardware' } }] }],
  },
  {
    kind: 'page', slug: 'about', meta: 'Builder · Somewhere', title: 'A person', lede: 'The tagline.',
    body: [
      { kind: 'p', text: 'Hello.' }, { kind: 'h2', id: 'story', title: 'The story so far' }, { kind: 'h3', id: 'tools', title: 'Tools' },
      { kind: 'ul', cls: null, items: ['Focus'] }, { kind: 'ul', cls: 'post-tags', items: ['Tag'] },
      { kind: 'updated', date: { iso: '2026-05-06', text: '6 May 2026' } },
      { kind: 'curiosities', items: [{ title: 'Why?', note: 'A note.', project: ['link', ['/portfolio/thing/', false], [['text', 'Thing']]] }, { title: 'How?', note: null, project: null }] },
      { kind: 'availability', status: 'open', label: 'Open', updated: { iso: '2026-05-06', text: '6 May 2026' } },
      { kind: 'cta', text: 'Write to me' },
      { kind: 'featured', url: '/blog/sample/', title: 'A sample post', description: 'Its lede.' },
      { kind: 'links', items: [{ kind: null, link: ['link', ['https://example.org/', true], [['text', 'Elsewhere']]], note: 'Write to me' }] },
      { kind: 'entry', id: 'job', of: 'work', logo: { src: '/media/l.webp', width: 64, height: 64, alt: '', cls: 'entry-logo', lazy: true }, title: 'A job', facts: 'Org · 2020 – now', summary: 'Did things.', highlights: ['One thing'] },
      { kind: 'credentials', items: [{ badge: { src: '/media/b.webp', width: 48, height: 48, alt: 'Badge', cls: 'post-badge', lazy: true }, name: ['link', ['https://example.org/v', true], [['text', 'A credential']]], meta: 'Issuer · Jan 2025' }, { badge: null, name: ['text', 'Another'], meta: 'Feb 2025' }] },
      { kind: 'talks', items: [{ title: 'A talk', kind: 'Talk', date: { iso: '2025-06-01', text: 'Jun 2025' }, extra: ['A venue'], abstract: 'About it.', links: [{ kind: 'slides', link: ['link', ['https://example.org/s', true], [['text', 'Slides']]], note: null }] }, { title: 'A paper', kind: 'Paper', date: { iso: '2025-07-01', text: 'Jul 2025' }, extra: [], abstract: null, links: [] }] },
    ],
  },
];

export const SAMPLE_HTML: string[] = [
  "<article class=\"post\" data-slug=\"sample\">\n  <header>\n    <p class=\"post-meta\"><time datetime=\"2026-03-04\">4 March 2026</time> · <span class=\"post-minutes\">5 min read</span> · <span class=\"post-revised\">Revised <time datetime=\"2026-04-05\">5 April 2026</time></span></p>\n    <h1>A sample post</h1>\n    <p class=\"post-lede\">Its lede.</p>\n    <ul class=\"post-tags\"><li>one</li><li>two</li></ul>\n  </header>\n  <section class=\"post-takeaways\"><h2>Takeaways</h2><ul><li>Take <strong>this</strong></li></ul></section>\n  <div class=\"post-body\">\n<p>A <code>x &lt; y</code> and <em>more</em> with <a href=\"https://example.org/\" target=\"_blank\" rel=\"noopener\">a link</a></p>\n<h2 id=\"first\">First</h2>\n<h3 id=\"deeper\">Deeper</h3>\n<pre data-lang=\"bash\" tabindex=\"0\"><code>echo \"one\" &amp;&amp; echo two</code></pre>\n<figure><img src=\"/blog/media/a.webp\" width=\"640\" height=\"360\" alt=\"A picture\" loading=\"lazy\" decoding=\"async\"><figcaption>Its caption</figcaption></figure>\n<blockquote><p>Said once.</p>\n<p>Said twice.</p></blockquote>\n<ol start=\"3\">\n<li>Three<ul>\n<li>Inner</li>\n</ul></li>\n<li>Four</li>\n</ol>\n  </div>\n  <footer>\n    <section class=\"post-changelog\"><h2>Changes</h2><ul><li><time datetime=\"2026-04-05\">5 April 2026</time> <b>Fixed</b> A fix.</li></ul></section>\n    <p class=\"post-next\"><a href=\"/blog/other/\"><span>Next</span> The other post</a> Because.</p>\n  </footer>\n</article>",
  "<section class=\"post-list\">\n  <h1>Writing</h1>\n  <p class=\"post-lede\">What is written here.</p>\n  <ol>\n    <li><a href=\"/blog/sample/\">A sample post</a> <p>Its lede.</p>\n        <p class=\"post-meta\"><time datetime=\"2026-03-04\">4 March 2026</time> · 5 min read</p></li>\n  </ol>\n</section>",
  "<article class=\"post project\" data-slug=\"thing\">\n  <header>\n    <p class=\"post-meta\"><span class=\"post-status\">Active</span> · Jan 2026 – now · Software, Research</p>\n    <h1>A thing</h1>\n    <p class=\"post-lede\">What it is.</p>\n    <p class=\"post-role\"><b>Role</b> Builder</p>\n    <p class=\"post-status-note\">Still going.</p>\n    <ul class=\"post-tags\"><li>Rust</li></ul>\n  </header>\n  <figure class=\"post-cover\" id=\"project-figure\"><img class=\"post-cover-image\" src=\"/media/c.webp\" width=\"800\" height=\"450\" alt=\"The cover\" decoding=\"async\"><figcaption>The caption</figcaption></figure>\n  <div class=\"post-body\">\n    <h2 id=\"problem\">Problem</h2>\n    <p>A problem.</p>\n<p>Body.</p>\n    <h2 id=\"highlights\">Highlights</h2>\n    <ul><li>High</li></ul>\n    <h2 id=\"results\">Results</h2>\n    <dl class=\"post-facts\"><dt>Speed</dt><dd>2x</dd><dd class=\"post-note\">Measured.</dd><dt>Size</dt><dd>1 MB</dd></dl>\n    <h2 id=\"links\">Links</h2>\n    <ul class=\"post-links\"><li data-kind=\"code\"><a href=\"https://example.org/code\" target=\"_blank\" rel=\"noopener\">Code</a></li><li>Gone</li></ul>\n  </div>\n  <footer>\n    <p class=\"post-next\"><a href=\"/portfolio/other/\"><span>Next</span> Another thing</a></p>\n  </footer>\n</article>",
  "<section class=\"post-list\">\n  <h1 id=\"project-list\">Projects</h1>\n  <p class=\"post-lede\">The things.</p>\n  <h2 id=\"selected\">Selected projects</h2>\n  <ol>\n    <li class=\"quiet\"><a href=\"/portfolio/thing/\">A thing</a> <p>What it is.</p>\n        <p class=\"post-meta\"><span class=\"post-status\">Complete</span> · Hardware</p></li>\n  </ol>\n</section>",
  "<article class=\"post page\" data-slug=\"about\">\n  <header>\n    <p class=\"post-meta\">Builder · Somewhere</p>\n    <h1>A person</h1>\n    <p class=\"post-lede\">The tagline.</p>\n  </header>\n  <div class=\"post-body\">\n    <p>Hello.</p>\n    <h2 id=\"story\">The story so far</h2>\n    <h3 id=\"tools\">Tools</h3>\n    <ul><li>Focus</li></ul>\n    <ul class=\"post-tags\"><li>Tag</li></ul>\n    <p class=\"post-meta\">Updated <time datetime=\"2026-05-06\">6 May 2026</time></p>\n    <ul class=\"post-curiosities\"><li><strong>Why?</strong> <p>A note.</p> <p class=\"post-meta\">Project: <a href=\"/portfolio/thing/\">Thing</a></p></li><li><strong>How?</strong></li></ul>\n    <p class=\"post-availability\" data-status=\"open\"><b>Open</b> · updated <time datetime=\"2026-05-06\">6 May 2026</time></p>\n    <p class=\"post-cta\"><a href=\"/contact/\">Write to me</a></p>\n    <p class=\"post-featured\"><a href=\"/blog/sample/\">A sample post</a> Its lede.</p>\n    <ul class=\"post-links\"><li><a href=\"https://example.org/\" target=\"_blank\" rel=\"noopener\">Elsewhere</a> <span class=\"post-note\">Write to me</span></li></ul>\n    <section class=\"entry\" id=\"job\" data-kind=\"work\">\n      <img class=\"entry-logo\" src=\"/media/l.webp\" width=\"64\" height=\"64\" alt=\"\" loading=\"lazy\" decoding=\"async\">\n      <h2>A job</h2>\n      <p class=\"post-meta\">Org · 2020 – now</p>\n      <p>Did things.</p>\n      <ul><li>One thing</li></ul>\n    </section>\n    <ul class=\"post-credentials\"><li><img class=\"post-badge\" src=\"/media/b.webp\" width=\"48\" height=\"48\" alt=\"Badge\" loading=\"lazy\" decoding=\"async\"> <a href=\"https://example.org/v\" target=\"_blank\" rel=\"noopener\">A credential</a> <span class=\"post-meta\">Issuer · Jan 2025</span></li><li>Another <span class=\"post-meta\">Feb 2025</span></li></ul>\n    <ul class=\"post-talks\"><li><strong>A talk</strong> <p class=\"post-meta\">Talk · <time datetime=\"2025-06-01\">Jun 2025</time> · A venue</p> <p>About it.</p> <ul class=\"post-links\"><li data-kind=\"slides\"><a href=\"https://example.org/s\" target=\"_blank\" rel=\"noopener\">Slides</a></li></ul></li><li><strong>A paper</strong> <p class=\"post-meta\">Paper · <time datetime=\"2025-07-01\">Jul 2025</time></p></li></ul>\n  </div>\n</article>",
];
