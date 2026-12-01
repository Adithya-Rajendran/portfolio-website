// The Solid components of the plain pages: the head tags, a post, the lists, a project, About, Experience and Contact
import { escape } from '@solidjs/web';
import type { El } from './article.tsx';
import { blocks, html, inline, join, lines } from './article.tsx';
import type { Rec } from './data.ts';
import {
  STATUS, TYPES, contactLinks, credentialLd, employment, entryPeriod, humanDate, jsonLdText, linkAddress, listing,
  monthYear, person, projectPeriod,
} from './data.ts';
import { imageFile, imageInfo } from './images.ts';
import type { Block } from './markdown.ts';
import { ContentError, Doc, parseInline, renderMarkdown } from './markdown.ts';
import { SITE } from './paths.ts';
import { capitalize, quote, strip } from './py.ts';
import { Exit } from './errors.ts';

export type Site = { taken: Set<string>; posts: Map<string, Rec>; projects: Map<string, Rec>; resume: string | null };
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

function mainHtml(parts: El[]): string {
  return html(() => <main id="page">{'\n'}{lines(parts)}{'\n'}</main>);
}

function nested(open: (children: El) => El, indent: string, children: El[]): El {
  return open(['\n', lines(children), '\n' + indent]);
}

export function postPage(shell: string, post: Rec, doc: Doc, body: Block[], profile: Rec, postsBySlug: Map<string, Rec>): string {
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

  const revised = post.revised
    ? [' · ', <span class="post-revised">Revised <time datetime={post.revised}>{humanDate(post.revised)}</time></span>]
    : null;
  const header: El[] = [
    ['    ', <p class="post-meta"><time datetime={first}>{humanDate(first)}</time>{' · '}<span class="post-minutes">{post.minutes} min read</span>{revised}</p>],
    ['    ', <h1>{post.title}</h1>],
    ['    ', <p class="post-lede">{post.description}</p>],
  ];
  if (post.tags.length) header.push(['    ', <ul class="post-tags">{post.tags.map((t: string) => <li>{t}</li>)}</ul>]);
  const parts: El[] = [['  ', nested((c) => <header>{c}</header>, '  ', header)]];
  if (post.takeaways.length) {
    const tk = new Doc(doc.name + ', takeaways', null, [], doc.slugs);
    const items = post.takeaways.map((t: string) => parseInline(t, tk));
    for (const [k, v] of tk.files) doc.files.set(k, v);
    doc.warnings.push(...tk.warnings);
    parts.push(['  ', <section class="post-takeaways"><h2>Takeaways</h2><ul>{items.map((n: ReturnType<typeof parseInline>) => <li>{inline(n)}</li>)}</ul></section>]);
  }
  parts.push(['  ', <div class="post-body">{'\n'}{blocks(body)}{'\n  '}</div>]);
  const foot: El[] = [];
  const nd = new Doc(doc.name + ', header', null, [], doc.slugs);
  if (post.changelog.length) {
    const notes = post.changelog.map((c: Rec) => parseInline(c.note, nd));
    foot.push(['    ', <section class="post-changelog"><h2>Changes</h2><ul>{post.changelog.map((c: Rec, i: number) => (
      <li><time datetime={c.date}>{humanDate(c.date)}</time>{' '}<b>{capitalize(c.kind)}</b>{' '}{inline(notes[i])}</li>
    ))}</ul></section>]);
  }
  if (post.next) {
    const reason = post.next_reason ? [' ', inline(parseInline(post.next_reason, nd))] : null;
    const next = postsBySlug.get(post.next)!;
    foot.push(['    ', <p class="post-next"><a href={'/blog/' + post.next + '/'}><span>Next</span>{' '}{next.title}</a>{reason}</p>]);
  }
  for (const [k, v] of nd.files) doc.files.set(k, v);
  doc.warnings.push(...nd.warnings);
  if (foot.length) parts.push(['  ', nested((c) => <footer>{c}</footer>, '  ', foot)]);
  const main = mainHtml([nested((c) => <article class="post" data-slug={post.slug}>{c}</article>, '', parts)]);
  return page(shell, post.title + ' — ' + name, headHtml(head), main);
}

export function listPage(shell: string, entries: Rec[], profile: Rec): string {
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
  const head = [meta('description', about, 'name'), canonical(url), meta('og:type', 'website'), meta('og:site_name', name),
    meta('og:title', title), meta('og:description', about), meta('og:url', url), meta('twitter:card', 'summary', 'name'), rssLink(profile), jsonLd(ld)];
  const lis = entries.map((e) => ['    ', <li><a href={e.url}>{e.title}</a>{' '}<p>{e.description}</p>{'\n        '}<p class="post-meta"><time datetime={e.published}>{e.date}</time>{' · '}{e.minutes} min read</p></li>]);
  const main = mainHtml([nested((c) => <section class="post-list">{c}</section>, '', [
    ['  ', <h1>Writing</h1>], ['  ', <p class="post-lede">{about}</p>], ['  ', nested((c) => <ol>{c}</ol>, '  ', lis)],
  ])]);
  return page(shell, title, headHtml(head), main);
}

function pageHead(profile: Rec, title: string, description: string, path: string, ld: Rec, ogType = 'website', ogTitle: string | null = null,
  image: Card | null = null): string {
  const url = SITE + path;
  const head = [meta('description', description, 'name'), canonical(url), meta('og:type', ogType), meta('og:site_name', profile.name),
    meta('og:title', ogTitle || title), meta('og:description', description), meta('og:url', url)];
  if (image) head.push(meta('og:image', image[0]), meta('og:image:width', image[1]), meta('og:image:height', image[2]), meta('og:image:alt', image[3]));
  head.push(meta('twitter:card', image ? 'summary_large_image' : 'summary', 'name'), rssLink(profile),
    jsonLd({ '@context': 'https://schema.org', ...ld, url }));
  return headHtml(head);
}

function anchor(doc: Doc, address: string, text: El, newTab = false): El {
  const to = doc.link(address, null);
  if (to === null) return text;
  return to[1] || newTab ? <a href={to[0]} target="_blank" rel="noopener">{text}</a> : <a href={to[0]}>{text}</a>;
}

type LinkItem = [address: string, text: string, kind: string | null];

function linksList(doc: Doc, items: LinkItem[], indent = '    ', newTab = false, firstNote: string | null = null): El {
  const lis = items.map(([a, t, k], i) => {
    const link = anchor(doc, a, t, newTab);
    const note = i === 0 && firstNote ? [' ', <span class="post-note">{firstNote}</span>] : null;
    return k ? <li data-kind={k}>{link}{note}</li> : <li>{link}{note}</li>;
  });
  return [indent, <ul class="post-links">{lis}</ul>];
}

function h2(doc: Doc, title: string, base: string, indent = '    '): El {
  const id = doc.uniqueId(base);
  return [indent, <h2 id={id}>{title}</h2>];
}

function img(src: string, size: [number, number], alt: string | null, cls: string, lazy = true): El {
  return <img class={cls} src={src} width={size[0]} height={size[1]} alt={alt || ''} loading={lazy ? 'lazy' : undefined} decoding="async" />;
}

function projectMeta(p: Rec): El {
  const per = projectPeriod(p);
  return join(' · ', [<span class="post-status">{STATUS[p.status]}</span>, ...(per ? [per] : []), p.types.map((t: string) => TYPES[t]).join(', ')]);
}

function pageDoc(name: string, site: Site): Doc {
  return new Doc(name, null, site.taken, new Set(site.posts.keys()), '/media', new Set(site.projects.keys()));
}

export function projectPage(shell: string, p: Rec, doc: Doc, profile: Rec, site: Site, nextProject: Rec | null): [string, Doc] {
  const related = [...site.posts.values()].filter((q) => q.projects.includes(p.slug));
  const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : Boolean(v));
  const fixed = ([['problem', 'Problem', p.problem], ['approach', 'Approach', p.approach], ['outcome', 'Outcome', p.outcome],
    ['highlights', 'Highlights', p.highlights], ['results', 'Results', p.results], ['parameters', 'Parameters', p.parameters],
    ['lessons', 'Lessons', p.lessons], ['next-steps', 'Next steps', p.next_steps], ['links', 'Links', p.links],
    ['related-writing', 'Related writing', related]] as [string, string, unknown][]).filter(([, , v]) => has(v)).map(([k, t]) => [k, t] as [string, string]);
  const titles = new Map(fixed);
  const ids = new Map(fixed.map(([k]) => [k, doc.uniqueId(k)]));
  const [body] = renderMarkdown(p.body, 'post', 1, doc);
  const sec = (k: string, content: El): El => ['    ', <h2 id={ids.get(k)}>{titles.get(k)}</h2>, '\n    ', content];
  const inlineList = (key: string) => {
    const items = (p[key] as string[]).map((t, i) => parseInline(t, doc.part('`' + key + '[' + i + ']`')));
    return <ul>{items.map((n) => <li>{inline(n)}</li>)}</ul>;
  };
  const parts: El[] = [];
  for (const k of ['problem', 'approach', 'outcome']) if (p[k]) parts.push(sec(k, <p>{p[k]}</p>));
  if (body.length) parts.push(blocks(body));
  if (p.highlights.length) parts.push(sec('highlights', inlineList('highlights')));
  if (p.results.length) {
    parts.push(sec('results', <dl class="post-facts">{p.results.map((r: Rec) => [<dt>{r.metric}</dt>, <dd>{r.value}</dd>, r.note ? <dd class="post-note">{r.note}</dd> : null])}</dl>));
  }
  if (p.parameters.length) {
    parts.push(sec('parameters', <dl class="post-facts">{p.parameters.map((r: Rec) => [<dt>{r.label}</dt>, <dd>{r.value}</dd>])}</dl>));
  }
  for (const k of ['lessons', 'next_steps']) if (p[k].length) parts.push(sec(k.replace('_', '-'), inlineList(k)));
  if (p.links.length) {
    parts.push(sec('links', linksList(doc.part('`links`'), p.links.map((l: Rec) => [linkAddress(l), l.label, l.kind] as LinkItem), '')));
  }
  if (related.length) {
    parts.push(sec('related-writing', linksList(doc, related.map((q) => ['/blog/' + q.slug + '/', q.title, null] as LinkItem), '')));
  }

  const path = '/portfolio/' + p.slug + '/';
  let cover: El = null, card: Card | null = null;
  if (p.cover) {
    const [src, size] = doc.image(p.cover, null);
    const cap = p.cover_caption ? <figcaption>{p.cover_caption}</figcaption> : null;
    cover = ['  ', <figure class="post-cover">{img(src, size, p.cover_alt, 'post-cover-image', false)}{cap}</figure>];
    card = [SITE + src, size[0], size[1], p.cover_alt || p.title];
  }
  const head: El[] = [['    ', <p class="post-meta">{projectMeta(p)}</p>], ['    ', <h1>{p.title}</h1>], ['    ', <p class="post-lede">{p.summary}</p>]];
  if (p.role) head.push(['    ', <p class="post-role"><b>Role</b>{' '}{p.role}</p>]);
  if (p.status_note) head.push(['    ', <p class="post-status-note">{p.status_note}</p>]);
  if (p.technologies.length) head.push(['    ', <ul class="post-tags">{p.technologies.map((t: string) => <li>{t}</li>)}</ul>]);
  const art: El[] = [['  ', nested((c) => <header>{c}</header>, '  ', head)]];
  if (cover) art.push(cover);
  if (parts.length) art.push(['  ', nested((c) => <div class="post-body">{c}</div>, '  ', parts)]);
  if (nextProject) {
    art.push(['  ', nested((c) => <footer>{c}</footer>, '  ', [
      ['    ', <p class="post-next"><a href={'/portfolio/' + nextProject.slug + '/'}><span>Next</span>{' '}{nextProject.title}</a></p>],
    ])]);
  }
  const main = mainHtml([nested((c) => <article class="post project" data-slug={p.slug}>{c}</article>, '', art)]);

  const ld: Rec = {
    '@type': 'CreativeWork', name: p.title, alternateName: p.name, description: p.summary,
    genre: p.types.map((t: string) => TYPES[t]).join(', '), creator: person(profile),
    isPartOf: { '@type': 'CollectionPage', '@id': SITE + '/portfolio/' },
  };
  if (p.technologies.length) ld.keywords = p.technologies.join(', ');
  if (card) ld.image = card[0];
  const same = p.links.filter((l: Rec) => l.url).map((l: Rec) => l.url);
  if (same.length) ld.sameAs = same;
  const title = p.title + ' — ' + profile.name;
  return [page(shell, title, pageHead(profile, title, p.summary, path, ld, 'website', p.title, card), main), doc];
}

export function portfolioPage(shell: string, profile: Rec, site: Site): [string, Doc] {
  const doc = pageDoc('/portfolio/', site);
  const [selected, more] = listing(site.projects.values());
  const title = 'Projects — ' + profile.name;
  const item = (p: Rec): El => ['    ', <li class={p.quiet ? 'quiet' : undefined}><a href={'/portfolio/' + p.slug + '/'}>{p.title}</a>{' '}<p>{p.summary}</p>{'\n        '}<p class="post-meta">{projectMeta(p)}</p></li>];
  const parts: El[] = [['  ', <h1>Projects</h1>], ['  ', <p class="post-lede">{profile.projects_intro}</p>]];
  for (const [group, name, base] of [[selected, 'Selected projects', 'selected'], [more, 'Experiments & systems', 'more']] as [Rec[], string, string][]) {
    if (group.length) parts.push(h2(doc, name, base, '  '), ['  ', nested((c) => <ol>{c}</ol>, '  ', group.map(item))]);
  }
  const main = mainHtml([nested((c) => <section class="post-list">{c}</section>, '', parts)]);
  const ld = {
    '@type': 'CollectionPage', '@id': SITE + '/portfolio/', name: title, description: profile.projects_intro, author: person(profile),
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: [...selected, ...more].map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/portfolio/' + p.slug + '/', name: p.title })),
    },
  };
  return [page(shell, title, pageHead(profile, title, profile.projects_intro, '/portfolio/', ld), main), doc];
}

function availability(doc: Doc, profile: Rec, here = false): El[] {
  const a = profile.availability;
  const when = a.updated_at ? [' · updated ', <time datetime={a.updated_at}>{humanDate(a.updated_at)}</time>] : null;
  const out: El[] = [h2(doc, 'Availability', 'availability'), ['    ', <p class="post-availability" data-status={a.status}><b>{capitalize(a.status)}</b>{when}</p>]];
  if (a.seeking.length) out.push(['    ', <ul>{a.seeking.map((s: string) => <li>{s}</li>)}</ul>]);
  if (!here) out.push(['    ', <p class="post-cta"><a href="/contact/">{a.cta}</a></p>]);
  return out;
}

function elsewhere(doc: Doc, profile: Rec, site: Site, links: Rec[] | null = null, newTab = false, firstNote: string | null = null): El[] {
  const items: LinkItem[] = (links ?? profile.social_links).map((l: Rec) => [l.url, l.label, null] as LinkItem);
  if (site.resume) items.push([site.resume, 'Résumé (PDF)', null]);
  const heading = h2(doc, 'Elsewhere', 'elsewhere');
  return [heading, linksList(doc.part('`social_links`'), items, '    ', newTab, firstNote)];
}

function articlePage(shell: string, slug: string, title: string, header: El[], body: El[], head: string): string {
  const main = mainHtml([nested((c) => <article class="post page" data-slug={slug}>{c}</article>, '', [
    ['  ', nested((c) => <header>{c}</header>, '  ', header)],
    ['  ', nested((c) => <div class="post-body">{c}</div>, '  ', body)],
  ])]);
  return page(shell, title, head, main);
}

export function aboutPage(shell: string, profile: Rec, site: Site): [string, Doc] {
  const doc = pageDoc('data/profile.json', site), name = profile.name;
  const header: El[] = [['    ', <p class="post-meta">{profile.headline + ' · ' + profile.location}</p>], ['    ', <h1>{name}</h1>],
    ['    ', <p class="post-lede">{profile.tagline}</p>]];
  const body: El[] = [['    ', <p>{profile.introduction}</p>], h2(doc, 'The story so far', 'story'),
    ...profile.bio.split('\n\n').map((para: string) => ['    ', <p>{para}</p>])];
  if (profile.focus_areas.length) body.push(h2(doc, 'Current focus', 'focus'), ['    ', <ul>{profile.focus_areas.map((f: string) => <li>{f}</li>)}</ul>]);
  if (profile.current_curiosities.length) {
    body.push(h2(doc, 'Curiosities', 'curiosities'));
    if (profile.curiosities_updated_at) {
      const d = profile.curiosities_updated_at;
      body.push(['    ', <p class="post-meta">Updated <time datetime={d}>{humanDate(d)}</time></p>]);
    }
    const lis = profile.current_curiosities.map((c: Rec, i: number) => {
      let project: El = null;
      if (c.project) {
        const pr = site.projects.get(c.project);
        const link = anchor(doc.part('`current_curiosities[' + i + '].project`'), '/portfolio/' + c.project + '/', pr ? pr.name : c.project);
        project = [' ', <p class="post-meta">Project: {link}</p>];
      }
      return <li><strong>{c.title}</strong>{c.note ? [' ', <p>{c.note}</p>] : null}{project}</li>;
    });
    body.push(['    ', <ul class="post-curiosities">{lis}</ul>]);
  }
  body.push(...availability(doc, profile));
  if (profile.featured_post) {
    const post = site.posts.get(profile.featured_post);
    if (post) {
      body.push(h2(doc, 'Featured writing', 'featured-writing'),
        ['    ', <p class="post-featured"><a href={'/blog/' + post.slug + '/'}>{post.title}</a>{' '}{post.description}</p>]);
    } else {
      doc.warnings.push(doc.name + ': `featured_post` ' + profile.featured_post + ' is not among the posts; /about/ leaves it out');
    }
  }
  body.push(...elsewhere(doc, profile, site));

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
  return [articlePage(shell, 'about', title, header, body, pageHead(profile, title, profile.seo_description, '/about/', ld, 'profile')), doc];
}

function reserve(doc: Doc, ids: string[], what: string): void {
  for (const i of ids) {
    if (doc.ids.has(i)) throw new ContentError(doc.name + ': ' + what + ' id ' + i + ' is already an id of the page (the shell\'s, or another ' + what + ')');
    doc.ids.add(i);
  }
}

export function experiencePage(shell: string, profile: Rec, site: Site): [string, Doc] {
  const doc = pageDoc('data/profile.json', site);
  reserve(doc, profile.timeline.map((e: Rec) => e.id), 'timeline');
  const body: El[] = [];
  for (const e of profile.timeline as Rec[]) {
    const when = entryPeriod(e) + (e.expected_end_year && !e.end_date ? ' (expected ' + e.expected_end_year + ')' : '');
    const facts = [e.organization, when, e.location, employment(e)].filter((x) => x).join(' · ');
    const kids: El[] = [];
    if (e.logo) {
      const [src, size] = doc.image(e.logo, null);
      kids.push(['      ', img(src, size, e.logo_alt, 'entry-logo')]);
    }
    kids.push(['      ', <h2>{e.title}</h2>], ['      ', <p class="post-meta">{facts}</p>]);
    if (e.summary) kids.push(['      ', <p>{e.summary}</p>]);
    if (e.highlights.length) kids.push(['      ', <ul>{e.highlights.map((x: string) => <li>{x}</li>)}</ul>]);
    body.push(['    ', nested((c) => <section class="entry" id={e.id} data-kind={e.kind}>{c}</section>, '    ', kids)]);
  }
  body.push(h2(doc, 'Skills', 'skills'));
  for (const g of profile.skill_groups as Rec[]) {
    const id = doc.uniqueId(g.title.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-') || 'skills');
    body.push(['    ', <h3 id={id}>{g.title}</h3>], ['    ', <ul class="post-tags">{g.skills.map((s: string) => <li>{s}</li>)}</ul>]);
  }
  if (profile.credentials.length) {
    const lis = profile.credentials.map((c: Rec, i: number) => {
      let badge: El = null;
      if (c.badge) {
        const [src, size] = doc.image(c.badge, null);
        badge = [img(src, size, c.badge_alt, 'post-badge'), ' '];
      }
      const name = c.verification_url ? anchor(doc.part('`credentials[' + i + '].verification_url`'), c.verification_url, c.title) : c.title;
      const issued = monthYear(c.issued_on, 'month');
      const dates = c.expires_on && !c.lifetime ? issued + ' – ' + monthYear(c.expires_on, 'month') : issued;
      const said = c.title.toLowerCase().includes(c.issuer.toLowerCase());
      return <li>{badge}{name}{' '}<span class="post-meta">{[...(said ? [] : [c.issuer]), dates].join(' · ')}</span></li>;
    });
    body.push(h2(doc, 'Credentials', 'credentials'), ['    ', <ul class="post-credentials">{lis}</ul>]);
  }
  if (profile.talks_and_papers.length) {
    const lis = profile.talks_and_papers.map((t: Rec, i: number) => {
      const kind = t.kind.slice(0, 1).toUpperCase() + t.kind.slice(1);
      const facts = join(' · ', [kind, <time datetime={t.date}>{monthYear(t.date, 'month')}</time>, ...[t.venue, t.authors].filter((x) => x)]);
      const items: LinkItem[] = t.links.map((l: Rec) => [linkAddress(l), l.label, l.kind] as LinkItem);
      if (t.project) {
        const pr = site.projects.get(t.project);
        items.push(['/portfolio/' + t.project + '/', 'Project: ' + (pr ? pr.name : t.project), null]);
      }
      const links = items.length ? [' ', linksList(doc.part('`talks_and_papers[' + i + ']`'), items, '')] : null;
      return <li><strong>{t.title}</strong>{' '}<p class="post-meta">{facts}</p>{t.abstract ? [' ', <p>{t.abstract}</p>] : null}{links}</li>;
    });
    body.push(h2(doc, 'Talks and papers', 'talks-and-papers'), ['    ', <ul class="post-talks">{lis}</ul>]);
  }
  if (site.resume) body.push(h2(doc, 'Résumé', 'resume'), linksList(doc, [[site.resume, 'Résumé (PDF)', null]]));

  const title = 'Experience — ' + profile.name;
  const ld = { '@type': 'WebPage', name: title, description: profile.work_summary, about: person(profile) };
  const header: El[] = [['    ', <h1>Experience</h1>], ['    ', <p class="post-lede">{profile.work_summary}</p>]];
  return [articlePage(shell, 'experience', title, header, body, pageHead(profile, title, profile.work_summary, '/experience/', ld)), doc];
}

export function contactPage(shell: string, profile: Rec, site: Site): [string, Doc] {
  const doc = pageDoc('data/profile.json', site);
  const header: El[] = [['    ', <h1>Contact</h1>], ['    ', <p class="post-lede">{profile.contact_intro}</p>]];
  const body: El[] = [['    ', <p>{profile.contact_invitation}</p>]];
  body.push(...elsewhere(doc, profile, site, contactLinks(profile), true, 'Write to me'));
  body.push(...availability(doc, profile, true));
  const title = 'Contact — ' + profile.name;
  const ld = {
    '@type': 'ContactPage', name: title, description: profile.contact_invitation,
    about: person(profile, { sameAs: profile.social_links.map((l: Rec) => l.url) }),
  };
  return [articlePage(shell, 'contact', title, header, body, pageHead(profile, title, profile.contact_invitation, '/contact/', ld)), doc];
}

