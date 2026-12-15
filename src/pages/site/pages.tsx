// The plain pages: the head tags of each page, the view of its article for the shared article components, and the page around it
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { escape } from '@solidjs/web';
import { article } from '../../app/components/article/Article.tsx';
import { study, projectLink } from '../../content/locations.ts';
import { configurations, detector } from '../../content/experiments.ts';
import type { BlogView, Comparison, Day, Img, LinkItem, PageView, Part, PortfolioView, PostView, ProjectMeta, ProjectPart, ProjectView, View } from '../../app/components/article/types.ts';
import type { El } from './article.tsx';
import { html, lines } from './article.tsx';
import { readerNav } from './reader-nav.tsx';
import { arrival, arrivalRoom, opening, preload } from './arrival.tsx';
import { approachAlt, approachPreload } from './approach.tsx';
import { home } from './home.tsx';
import type { Rec } from './data.ts';
import {
  STATUS, TYPES, contactLinks, credentialLd, employment, entryPeriod, humanDate, jsonLdText, linkAddress, listing,
  monthYear, person, projectPeriod,
} from './data.ts';
import { imageFile, imageInfo } from './images.ts';
import type { Block, Inline } from './markdown.ts';
import { ContentError, Doc, parseInline, renderMarkdown } from './markdown.ts';
import { ROOT, SITE } from './paths.ts';
import { share } from './share.ts';
import { viewPath } from './reading.ts';
import { VIEW_FILE } from '../../app/components/article/types.ts';
import { capitalize, quote, strip } from './py.ts';
import { Exit } from './errors.ts';

export type Site = { taken: Set<string>; posts: Map<string, Rec>; projects: Map<string, Rec>; resume: string | null };
export type Made = { text: string; view: View };
type Card = [url: string, width: number, height: number, alt?: string];

export const MARKS = ['<title>', '<!--site:head-->', '<!--site:page-->'];

export function page(shell: string, title: string, head: string, main: string): string {
  for (const mark of MARKS) {
    if (shell.split(mark).length !== 2) throw new Exit('the shell must contain ' + mark + ' exactly once');
  }
  const a = shell.indexOf('<title>') + '<title>'.length;
  const b = shell.indexOf('</title>', a);
  const titled = shell.slice(0, a) + (escape(title) as string) + shell.slice(b);
  return titled.split('<!--site:head-->').join(head).split('<!--site:page-->').join(main);
}

function meta(prop: string, content: unknown, attr: 'property' | 'name' = 'property'): El {
  const value = String(content);
  return attr === 'name' ? <meta name={prop} content={value} /> : <meta property={prop} content={value} />;
}

function rssLink(profile: Rec): El {
  return <link rel="alternate" type="application/rss+xml" title={profile.name + ' — Writing'} href="/feed.xml" />;
}

function jsonLd(data: Rec): El {
  return <script type="application/ld+json" innerHTML={'\n' + jsonLdText(data) + '\n'} />;
}

function canonical(url: string): El {
  return <link rel="canonical" href={url} />;
}

function headHtml(tags: El[]): string {
  return html(() => lines(tags));
}

export function articleHtml(view: View): string {
  return html(() => article(view));
}

export function formats(path: string, json = path === '/' ? '/profile.json' : path + VIEW_FILE): string {
  return headHtml([
    <link rel="alternate" type="text/markdown" title="Markdown" href={path + 'index.md'} />,
    <link rel="describedby" type="application/json" title="Page data" href={json} />,
    <link rel="help" type="text/plain" title="Reading guide" href="/llms.txt" />,
  ]);
}

function made(shell: string, profile: Rec, title: string, head: string, view: View): Made {
  const room = arrivalRoom(view);
  const main = html(() => lines([readerNav(profile, viewPath(view)), arrival(room, view.kind === 'project' ? view.slug : undefined), <main id="page">{'\n'}{article(view)}{'\n'}</main>]));
  const picture = room ? html(() => preload(room)) + '\n' : '';
  return { text: page(shell, title, picture + head + '\n' + formats(viewPath(view)), main), view };
}

function day(iso: string): Day {
  return { iso, text: humanDate(iso) };
}

function text(s: string): Inline[] {
  return [['text', s]];
}

export function postPage(shell: string, post: Rec, doc: Doc, body: Block[], profile: Rec, site: Site): Made {
  const url = SITE + '/blog/' + post.slug + '/', name = profile.name;
  const first = post.published, last = post.revised || post.published;
  let card: Card | null = null;
  if (post.image) {
    const [w, h] = imageInfo(imageFile(post.image)!);
    card = [SITE + '/blog/media/' + quote(post.image), w, h];
  }
  const head: El[] = [meta('description', post.description, 'name'), canonical(url), meta('og:type', 'article'), meta('og:site_name', name),
    meta('og:title', post.title), meta('og:description', post.description), meta('og:url', url)];
  if (card) {
    head.push(meta('og:image', card[0]), meta('og:image:width', card[1]), meta('og:image:height', card[2]),
      meta('og:image:alt', post.image_alt || post.title));
  }
  head.push(meta('article:published_time', first));
  if (post.revised) head.push(meta('article:modified_time', post.revised));
  for (const t of post.tags) head.push(meta('article:tag', t));
  head.push(meta('twitter:card', card ? 'summary_large_image' : 'summary', 'name'), rssLink(profile));
  const ld: Rec = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.description,
    datePublished: first, dateModified: last, author: { '@type': 'Person', name, url: SITE + '/' }, url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url }, wordCount: post.words, keywords: post.tags.join(', '),
  };
  if (card) ld.image = card[0];
  head.push(jsonLd(ld));

  let takeaways: Inline[][] = [];
  if (post.takeaways.length) {
    const tk = new Doc(doc.name + ', takeaways', null, [], doc.slugs);
    takeaways = post.takeaways.map((t: string) => parseInline(t, tk));
    for (const [k, v] of tk.files) doc.files.set(k, v);
    doc.warnings.push(...tk.warnings);
  }
  const nd = new Doc(doc.name + ', header', null, [], doc.slugs);
  const changelog = post.changelog.map((c: Rec) => ({ date: day(c.date), kind: capitalize(c.kind), note: parseInline(c.note, nd) }));
  let next: PostView['next'] = null;
  if (post.next) {
    const reason = post.next_reason ? parseInline(post.next_reason, nd) : null;
    next = { slug: post.next, title: site.posts.get(post.next)!.title, reason };
  }
  for (const [k, v] of nd.files) doc.files.set(k, v);
  doc.warnings.push(...nd.warnings);
  const projects = (post.projects as string[]).flatMap((slug) => {
    const project = site.projects.get(slug);
    return project ? [{ slug, title: project.title }] : [];
  });
  const view: PostView = {
    kind: 'post', slug: post.slug, title: post.title, description: post.description, published: day(first), minutes: post.minutes,
    revised: post.revised ? day(post.revised) : null, tags: post.tags, takeaways, body, changelog, next,
    ...(projects.length ? { projects } : {}),
  };
  return made(shell, profile, post.title + ' — ' + name, headHtml(head), view);
}

export function listPage(shell: string, entries: Rec[], profile: Rec): Made {
  const name = profile.name, url = SITE + '/blog/', about = profile.writing_description ?? '';
  const title = 'Writing — ' + name;
  const ld = {
    '@context': 'https://schema.org', '@type': 'Blog', name: title, description: about, url,
    author: { '@type': 'Person', name, url: SITE + '/' },
    blogPost: entries.map((e) => ({
      '@type': 'BlogPosting', headline: e.title, description: e.description, url: SITE + e.url,
      datePublished: e.published, dateModified: e.revised || e.published,
    })),
  };
  const view: BlogView = {
    kind: 'blog', about,
    entries: entries.map((e) => ({ url: e.url, title: e.title, description: e.description, published: { iso: e.published, text: e.date }, minutes: e.minutes })),
  };
  return made(shell, profile, title, pageHead(profile, title, about, '/blog/', ld), view);
}

export function pageHead(profile: Rec, title: string, description: string, path: string, ld: Rec, ogType = 'website', ogTitle: string | null = null,
  image: Card | null = null): string {
  const url = SITE + path;
  const preview = share(path, profile.name, ogTitle ?? '');
  if (existsSync(join(ROOT, 'public', 'arrival', 'cards', preview.file))) {
    image = [SITE + '/arrival/cards/' + preview.file, 1200, 630, preview.title + '. ' + preview.alt];
  }
  const head = [meta('description', description, 'name'), canonical(url), meta('og:type', ogType), meta('og:site_name', profile.name),
    meta('og:title', ogTitle || title), meta('og:description', description), meta('og:url', url)];
  if (image) head.push(meta('og:image', image[0]), meta('og:image:width', image[1]), meta('og:image:height', image[2]), meta('og:image:alt', image[3]));
  head.push(meta('twitter:card', image ? 'summary_large_image' : 'summary', 'name'), rssLink(profile),
    jsonLd({ '@context': 'https://schema.org', ...(image ? { image: image[0] } : {}), ...ld, url }));
  return headHtml(head);
}

export function homePage(shell: string, profile: Rec, projects: Rec[], posts: Rec[], resume: string | null): string {
  const title = profile.name + ' — ' + profile.headline;
  const description = 'Explore ' + profile.name + '’s 3D robotics portfolio. Move a camera to find a hidden clock, compare local coding agents and inspect the plans for Arcadia Station.';
  const image = SITE + '/arrival/portal-1440.webp';
  const author = person(profile, { description: profile.tagline, sameAs: profile.social_links.map((link: Rec) => link.url) });
  const ld = { '@type': 'WebSite', name: profile.name, description, author, about: { '@id': author['@id'] }, image };
  const head = html(() => <>{approachPreload(true)}{opening('lobby', profile)}</>) + '\n' + pageHead(profile, title, description, '/', ld, 'website', title, [image, 1440, 810, approachAlt]);
  const main = html(() => lines([readerNav(profile, '/'), home(profile, projects, posts, resume)]));
  return page(shell, title, head + '\n' + formats('/'), main);
}

function anchor(doc: Doc, address: string, label: string, newTab = false): Inline {
  const to = doc.link(address, null);
  return ['link', to === null ? null : [to[0], to[1] || newTab], text(label)];
}

type Link = [address: string, text: string, kind: string | null];

function linkItems(doc: Doc, items: Link[], newTab = false, firstNote: string | null = null): LinkItem[] {
  return items.map(([a, t, k], i) => ({ kind: k, link: anchor(doc, a, t, newTab), note: i === 0 && firstNote ? firstNote : null }));
}

function h2(doc: Doc, title: string, base: string): Part & { kind: 'h2' } {
  return { kind: 'h2', id: doc.uniqueId(base), title };
}

function picture(doc: Doc, file: string, alt: string | null, cls: string, icon?: number): Img {
  return { ...doc.image(file, null, icon), alt: alt || '', cls, lazy: !!icon };
}

function projectMeta(p: Rec): ProjectMeta {
  return { status: STATUS[p.status]!, period: projectPeriod(p), types: p.types.map((t: string) => TYPES[t]).join(', ') };
}

function pageDoc(name: string, site: Site): Doc {
  return new Doc(name, null, site.taken, new Set(site.posts.keys()), '/media', new Set(site.projects.keys()));
}

function comparison(slug: string): Comparison | null {
  if (slug === 'local-coding-agent-benchmarks') {
    return {
      title: 'One GX10, seven setups',
      caption: 'Two setups solved 13 of the same 18 tasks. The fastest one solved 8.',
      heading: 'Model',
      columns: [
        { label: 'Fixed', unit: 'of 18' }, { label: 'Time', unit: 'min' },
        { label: 'GPU', unit: 'Wh' }, { label: 'Free', unit: 'GiB' },
      ],
      rows: configurations.map((r) => ({
        name: r.name, detail: r.engine, values: [String(r.fixes), r.minutes.toFixed(1), String(r.energy), String(r.free)],
      })),
      note: 'Fresh PRs, October 25, 2026. Time is median agent time per task. GPU energy covers all 18 tasks. Free memory is the lowest reading. Most tasks had one attempt per setup.',
    };
  }
  if (slug === 'driving-detection-evaluation') {
    const row = (name: string, ap: number) => {
      const change = ap - detector.reference;
      return { name, values: [ap.toFixed(2), change ? (change > 0 ? '+' : '') + change.toFixed(2) : '0.00'] };
    };
    return {
      title: 'How the ranking changed',
      caption: 'I evaluated all three settings on the same 3,769 KITTI validation frames at 640 px.',
      heading: 'YOLO26m',
      columns: [{ label: 'AP', unit: 'points' }, { label: 'Change', unit: 'points' }],
      rows: [row('Single-label NMS', detector.single), row('NMS-free head', detector.reference), row('Multi-label NMS', detector.multi)],
      note: 'Change in average precision relative to the NMS-free head, across four mapped classes.',
    };
  }
  return null;
}

function projectContext(slug: string, site: Site, doc?: Doc): ProjectView['context'] {
  if (slug === 'driving-detection-evaluation' && doc?.ids.has('what-ran-faster-on-the-jetson')) return {
    heading: '+1.60 AP on 3,769 KITTI frames',
    detail: 'I built the evaluator and held the checkpoint and image size fixed. Median latency on the Jetson was 15.6 ms per frame for the NMS-free head and 18.0 ms for single-label NMS. I haven’t timed multi-label NMS.',
    label: 'See the latency test', url: '/portfolio/' + slug + '/#what-ran-faster-on-the-jetson',
  };
  if (slug === 'robot-scene-memory' && doc?.ids.has('what-the-first-pilot-changed')) return {
    heading: '45/48 → 48/48 on the same 12 photos',
    detail: 'I fixed two false removals and one uncertain call. The camera stayed fixed. Testing on new shelf arrangements is next.',
    label: 'See what went wrong', url: '/portfolio/' + slug + '/#what-the-first-pilot-changed',
  };
  const link = projectLink(slug);
  if (!link) return;
  if (link.url.startsWith('/blog/') && !site.posts.has(link.url.split('/')[2])) return;
  return { heading: link.url === '/station/' ? 'Design study' : 'Field note', label: link.label, url: link.url };
}

export function projectPage(shell: string, p: Rec, doc: Doc, profile: Rec, site: Site, nextProject: Rec | null): [Made, Doc] {
  const figureId = p.cover ? doc.uniqueId('project-figure') : '';
  const listed = new Set(p.links.map((l: Rec) => l.post));
  const related = [...site.posts.values()].filter((q) => q.projects.includes(p.slug) && !listed.has(q.slug));
  const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : Boolean(v));
  const table = comparison(p.slug);
  const fixed = ([['problem', 'Problem', p.problem], ['approach', 'Approach', p.approach], ['outcome', 'Outcome', p.outcome],
    ['comparison', table?.title ?? '', table], ['highlights', 'Highlights', p.highlights], ['results', 'Results', p.results], ['parameters', 'Parameters', p.parameters],
    ['lessons', 'Lessons', p.lessons], ['next-steps', 'Next steps', p.next_steps], ['links', 'Links', p.links],
    ['related-writing', 'Related writing', related]] as [string, string, unknown][]).filter(([, , v]) => has(v)).map(([k, t]) => [k, t] as [string, string]);
  const titles = new Map(fixed);
  const ids = new Map(fixed.map(([k]) => [k, doc.uniqueId(k)]));
  const [body] = renderMarkdown(p.body, 'post', 1, doc);
  const sec = (k: string) => ({ id: ids.get(k)!, title: titles.get(k)! });
  const inlineList = (key: string) => (p[key] as string[]).map((t, i) => parseInline(t, doc.part('`' + key + '[' + i + ']`')));
  const parts: ProjectPart[] = [];
  for (const k of ['problem', 'approach', 'outcome']) if (p[k]) parts.push({ kind: 'p', ...sec(k), text: p[k] });
  if (table) parts.push({ kind: 'comparison', id: ids.get('comparison')!, ...table });
  if (body.length) parts.push({ kind: 'blocks', blocks: body });
  if (p.highlights.length) parts.push({ kind: 'list', ...sec('highlights'), items: inlineList('highlights') });
  if (p.results.length) {
    parts.push({ kind: 'facts', ...sec('results'), rows: p.results.map((r: Rec) => ({ term: r.metric, value: r.value, note: r.note || null })) });
  }
  if (p.parameters.length) {
    parts.push({ kind: 'facts', ...sec('parameters'), rows: p.parameters.map((r: Rec) => ({ term: r.label, value: r.value, note: null })) });
  }
  for (const k of ['lessons', 'next_steps']) if (p[k].length) parts.push({ kind: 'list', ...sec(k.replace('_', '-')), items: inlineList(k) });
  if (p.links.length) {
    parts.push({ kind: 'links', ...sec('links'), items: linkItems(doc.part('`links`'), p.links.map((l: Rec) => [linkAddress(l), l.label, l.kind] as Link)) });
  }
  if (related.length) {
    parts.push({ kind: 'links', ...sec('related-writing'), items: linkItems(doc, related.map((q) => ['/blog/' + q.slug + '/', q.title, null] as Link)) });
  }

  const path = '/portfolio/' + p.slug + '/';
  let cover: ProjectView['cover'] = null, card: Card | null = null;
  if (p.cover) {
    const img = picture(doc, p.cover, p.cover_alt, 'post-cover-image');
    cover = { id: figureId, img, caption: p.cover_caption || null };
    if (p.slug === 'robot-scene-memory' && p.cover === '12840419b409b9b20e54683e668a4d2a76e26f67-1536x864.jpg') {
      img.sizes = '(max-width: 610px) 250vw, 1536px';
      cover.shelf = [
        { label: 'All visible', description: 'The yellow boxes mark four targets. The chess clock sits on the upper left.' },
        { label: 'Cup hidden', description: 'The detector found the canister blocking the upper cup. The verifier correctly called the cup hidden.' },
        { label: 'Mug hidden', description: 'A book hides the mug. The detector missed the book, so my verifier first reported a removal.' },
        { label: 'Clock gone', description: 'I removed the clock and the canister together. That confused my sharpness check. The first answer was “unknown.”' },
      ];
    }
    card = [SITE + img.src, img.width, img.height, p.cover_alt || p.title];
  }
  const view: ProjectView = {
    kind: 'project', slug: p.slug, meta: projectMeta(p), title: p.title, summary: p.summary, role: p.role || null, statusNote: p.status_note || null,
    context: projectContext(p.slug, site, doc), technologies: p.technologies, cover, parts, next: nextProject ? { slug: nextProject.slug, title: nextProject.title } : null,
  };

  const ld: Rec = {
    '@type': 'CreativeWork', name: p.title, alternateName: p.name, description: p.summary,
    genre: p.types.map((t: string) => TYPES[t]).join(', '), creator: person(profile),
    isPartOf: { '@type': 'CollectionPage', '@id': SITE + '/portfolio/' },
  };
  if (p.technologies.length) ld.keywords = p.technologies.join(', ');
  if (card) ld.image = card[0];
  const citations = new Map<string, Rec>();
  for (const part of parts) {
    if (part.kind !== 'links') continue;
    for (const { kind, link } of part.items) {
      if (link[0] !== 'link' || !link[1]) continue;
      const [address, external] = link[1], label = link[2][0];
      const url = external ? address : SITE + address;
      if (citations.has(url)) continue;
      const repo = kind === 'repo' && external;
      const type = repo ? 'SoftwareSourceCode' : kind === 'dataset' ? 'Dataset' : 'CreativeWork';
      const reference: Rec = { '@type': type, url };
      if (label?.[0] === 'text') reference.name = label[1];
      if (repo) reference.codeRepository = url;
      citations.set(url, reference);
    }
  }
  if (citations.size) ld.citation = [...citations.values()];
  const title = p.title + ' — ' + profile.name;
  return [made(shell, profile, title, pageHead(profile, title, p.summary, path, ld, 'website', p.title, card), view), doc];
}

export function portfolioPage(shell: string, profile: Rec, site: Site): [Made, Doc] {
  const doc = pageDoc('/portfolio/', site);
  const [selected, more] = listing(site.projects.values());
  const title = 'Projects — ' + profile.name;
  const groups: PortfolioView['groups'] = [];
  for (const [group, name, base] of [[selected, 'Selected projects', 'selected'], [more, 'Experiments & systems', 'more']] as [Rec[], string, string][]) {
    if (group.length) {
      groups.push({ id: doc.uniqueId(base), title: name,
        items: group.map((p) => ({ slug: p.slug, title: p.title, summary: p.summary, quiet: Boolean(p.quiet), meta: projectMeta(p), demo: study(p.slug) })) });
    }
  }
  const resources = ['gb10-memory-guard', 'personal-website'].flatMap((slug) => {
    const link = site.projects.has(slug) && projectContext(slug, site);
    return link ? [{ label: link.heading + ' · ' + link.label, url: link.url }] : [];
  });
  const view: PortfolioView = { kind: 'portfolio', intro: profile.projects_intro, groups, ...(resources.length && { resources }) };
  const ld = {
    '@type': 'CollectionPage', '@id': SITE + '/portfolio/', name: title, description: profile.projects_intro, author: person(profile),
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: [...selected, ...more].map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/portfolio/' + p.slug + '/', name: p.title })),
    },
  };
  return [made(shell, profile, title, pageHead(profile, title, profile.projects_intro, '/portfolio/', ld), view), doc];
}

function availability(doc: Doc, profile: Rec, here = false): Part[] {
  const a = profile.availability;
  const out: Part[] = [h2(doc, 'Availability', 'availability'),
    { kind: 'availability', status: a.status, label: capitalize(a.status), updated: a.updated_at ? day(a.updated_at) : null }];
  if (a.seeking.length) out.push({ kind: 'ul', cls: null, items: a.seeking });
  if (!here) out.push({ kind: 'cta', text: a.cta });
  return out;
}

function elsewhere(doc: Doc, profile: Rec, site: Site, links: Rec[] | null = null, newTab = false, firstNote: string | null = null): Part[] {
  const items: Link[] = (links ?? profile.social_links).map((l: Rec) => [l.url, l.label, null] as Link);
  if (site.resume) items.push([site.resume, 'Résumé (PDF)', null]);
  const heading = h2(doc, 'Elsewhere', 'elsewhere');
  return [heading, { kind: 'links', items: linkItems(doc.part('`social_links`'), items, newTab, firstNote) }];
}

function pageView(slug: string, meta: string | null, title: string, lede: string, body: Part[]): PageView {
  return { kind: 'page', slug, meta, title, lede, body };
}

export function aboutPage(shell: string, profile: Rec, site: Site): [Made, Doc] {
  const doc = pageDoc('data/profile.json', site), name = profile.name;
  const body: Part[] = [{ kind: 'p', text: profile.introduction }, h2(doc, 'The story so far', 'story'),
    ...profile.bio.split('\n\n').map((para: string): Part => ({ kind: 'p', text: para }))];
  if (profile.focus_areas.length) body.push(h2(doc, 'Current focus', 'focus'), { kind: 'ul', cls: null, items: profile.focus_areas });
  if (profile.current_curiosities.length) {
    body.push(h2(doc, 'Curiosities', 'curiosities'));
    if (profile.curiosities_updated_at) body.push({ kind: 'updated', date: day(profile.curiosities_updated_at) });
    const items = profile.current_curiosities.map((c: Rec, i: number) => {
      let project: Inline | null = null;
      if (c.project) {
        const pr = site.projects.get(c.project);
        project = anchor(doc.part('`current_curiosities[' + i + '].project`'), '/portfolio/' + c.project + '/', pr ? pr.name : c.project);
      }
      return { title: c.title, note: c.note || null, project };
    });
    body.push({ kind: 'curiosities', items });
  }
  body.push(...availability(doc, profile));
  if (profile.featured_post) {
    const post = site.posts.get(profile.featured_post);
    if (post) {
      body.push(h2(doc, 'Featured writing', 'featured-writing'), { kind: 'featured', url: '/blog/' + post.slug + '/', title: post.title, description: post.description });
    } else {
      doc.warnings.push(doc.name + ': `featured_post` ' + profile.featured_post + ' is not among the posts; /about/ leaves it out');
    }
  }
  body.push(...elsewhere(doc, profile, site));
  const view = pageView('about', profile.headline + ' · ' + profile.location, name, profile.tagline, body);

  const title = 'About — ' + name;
  const work = profile.timeline.find((e: Rec) => e.kind === 'work' && e.is_current) ?? null;
  const studies = (now: boolean) => [...new Set<string>(profile.timeline
    .filter((e: Rec) => e.kind === 'education' && Boolean(e.is_current) === now).map((e: Rec) => e.organization))]
    .map((n) => ({ '@type': 'CollegeOrUniversity', name: n }));
  const parts = profile.location.split(',').slice(0, 2).map(strip);
  const place: Rec = {};
  ['addressLocality', 'addressRegion'].forEach((k, i) => { if (i < parts.length) place[k] = parts[i]; });
  const who = person(profile, { description: profile.seo_description });
  if (work) Object.assign(who, { jobTitle: work.title, worksFor: { '@type': 'Organization', name: work.organization } });
  who.homeLocation = { '@type': 'Place', address: { '@type': 'PostalAddress', ...place } };
  const extra: [string, Rec[] | string[]][] = [['alumniOf', studies(false)], ['affiliation', studies(true)],
    ['knowsAbout', [...new Set<string>(profile.skill_groups.flatMap((g: Rec) => g.skills))]],
    ['hasCredential', profile.credentials.map(credentialLd)]];
  for (const [k, v] of extra) if (v.length) who[k] = v;
  who.sameAs = profile.social_links.map((l: Rec) => l.url);
  const ld = { '@type': 'ProfilePage', name: title, description: profile.seo_description, mainEntity: who };
  return [made(shell, profile, title, pageHead(profile, title, profile.seo_description, '/about/', ld, 'profile'), view), doc];
}

function reserve(doc: Doc, ids: string[], what: string): void {
  for (const i of ids) {
    if (doc.ids.has(i)) throw new ContentError(doc.name + ': ' + what + ' id ' + i + ' is already an id of the page (the shell\'s, or another ' + what + ')');
    doc.ids.add(i);
  }
}

export function experiencePage(shell: string, profile: Rec, site: Site): [Made, Doc] {
  const doc = pageDoc('data/profile.json', site);
  reserve(doc, profile.timeline.map((e: Rec) => e.id), 'timeline');
  const body: Part[] = [];
  for (const e of profile.timeline as Rec[]) {
    const when = entryPeriod(e) + (e.expected_end_year && !e.end_date ? ' (expected ' + e.expected_end_year + ')' : '');
    const facts = [e.organization, when, e.location, employment(e)].filter((x) => x).join(' · ');
    const logo = e.logo ? picture(doc, e.logo, e.logo_alt, 'entry-logo', 44) : null;
    body.push({ kind: 'entry', id: e.id, of: e.kind, logo, title: e.title, facts, summary: e.summary || null, highlights: e.highlights });
  }
  body.push(h2(doc, 'Skills', 'skills'));
  for (const g of profile.skill_groups as Rec[]) {
    const id = doc.uniqueId(g.title.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-') || 'skills');
    body.push({ kind: 'h3', id, title: g.title }, { kind: 'ul', cls: 'post-tags', items: g.skills });
  }
  if (profile.credentials.length) {
    const items = profile.credentials.map((c: Rec, i: number) => {
      const badge = c.badge ? picture(doc, c.badge, c.badge_alt, 'post-badge', 52) : null;
      const name: Inline = c.verification_url ? anchor(doc.part('`credentials[' + i + '].verification_url`'), c.verification_url, c.title) : ['text', c.title];
      const issued = monthYear(c.issued_on, 'month');
      const dates = c.expires_on && !c.lifetime ? issued + ' – ' + monthYear(c.expires_on, 'month') : issued;
      const said = c.title.toLowerCase().includes(c.issuer.toLowerCase());
      return { badge, name, meta: [...(said ? [] : [c.issuer]), dates].join(' · ') };
    });
    body.push(h2(doc, 'Credentials', 'credentials'), { kind: 'credentials', items });
  }
  if (profile.talks_and_papers.length) {
    const items = profile.talks_and_papers.map((t: Rec, i: number) => {
      const kind = t.kind.slice(0, 1).toUpperCase() + t.kind.slice(1);
      const links: Link[] = t.links.map((l: Rec) => [linkAddress(l), l.label, l.kind] as Link);
      if (t.project) {
        const pr = site.projects.get(t.project);
        links.push(['/portfolio/' + t.project + '/', 'Project: ' + (pr ? pr.name : t.project), null]);
      }
      return {
        title: t.title, kind, date: { iso: t.date, text: monthYear(t.date, 'month') }, extra: [t.venue, t.authors].filter((x) => x) as string[],
        abstract: t.abstract || null, links: links.length ? linkItems(doc.part('`talks_and_papers[' + i + ']`'), links) : [],
      };
    });
    body.push(h2(doc, 'Talks and papers', 'talks-and-papers'), { kind: 'talks', items });
  }
  if (site.resume) body.push(h2(doc, 'Résumé', 'resume'), { kind: 'links', items: linkItems(doc, [[site.resume, 'Résumé (PDF)', null]]) });
  const view = pageView('experience', null, 'Experience', profile.work_summary, body);

  const title = 'Experience — ' + profile.name;
  const ld = { '@type': 'WebPage', name: title, description: profile.work_summary, about: person(profile) };
  return [made(shell, profile, title, pageHead(profile, title, profile.work_summary, '/experience/', ld), view), doc];
}

export function contactPage(shell: string, profile: Rec, site: Site): [Made, Doc] {
  const doc = pageDoc('data/profile.json', site);
  const body: Part[] = [{ kind: 'p', text: profile.contact_invitation }];
  body.push(...elsewhere(doc, profile, site, contactLinks(profile), true, 'Write to me'));
  body.push(...availability(doc, profile, true));
  const view = pageView('contact', null, 'Contact', profile.contact_intro, body);
  const title = 'Contact — ' + profile.name;
  const ld = {
    '@type': 'ContactPage', name: title, description: profile.contact_invitation,
    about: person(profile, { sameAs: profile.social_links.map((l: Rec) => l.url) }),
  };
  return [made(shell, profile, title, pageHead(profile, title, profile.contact_invitation, '/contact/', ld), view), doc];
}
