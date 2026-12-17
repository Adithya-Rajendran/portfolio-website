// The Solid components of an article, for the plain pages at build time and for the reader: posts, projects, the lists and the profile pages
import { projectListAnchor } from '../../../content/locations.ts';
import type { El } from './parts.tsx';
import { blocks, inline, join, nested } from './parts.tsx';
import type { BlogView, Day, Img, LinkItem, PageView, Part, PortfolioView, PostView, ProjectMeta, ProjectPart, ProjectView, ShelfView, View } from './types.ts';

function time(d: Day): El {
  return <time datetime={d.iso}>{d.text}</time>;
}

function img(i: Img): El {
  return <img class={i.cls} sizes={i.sizes} srcset={i.srcset} src={i.src} width={i.width} height={i.height}
    alt={i.alt} loading={i.lazy ? 'lazy' : undefined} decoding="async" />;
}

function linksList(items: LinkItem[], indent: string): El {
  const lis = items.map((it) => {
    const link = inline([it.link]);
    const note = it.note ? [' ', <span class="post-note">{it.note}</span>] : null;
    return it.kind ? <li data-kind={it.kind}>{link}{note}</li> : <li>{link}{note}</li>;
  });
  return [indent, <ul class="post-links">{lis}</ul>];
}

function projectMeta(m: ProjectMeta): El {
  return join(' · ', [<span class="post-status">{m.status}</span>, ...(m.period ? [m.period] : []), m.types]);
}

function post(v: PostView): El {
  const revised = v.revised ? [' · ', <span class="post-revised">Revised {time(v.revised)}</span>] : null;
  const header: El[] = [
    ['    ', <p class="post-meta">{time(v.published)}{' · '}<span class="post-minutes">{v.minutes} min read</span>{revised}</p>],
    ['    ', <h1>{v.title}</h1>],
    ['    ', <p class="post-lede">{v.description}</p>],
  ];
  if (v.tags.length) header.push(['    ', <ul class="post-tags">{v.tags.map((t) => <li>{t}</li>)}</ul>]);
  const parts: El[] = [['  ', nested((c) => <header>{c}</header>, '  ', header)]];
  if (v.takeaways.length) {
    parts.push(['  ', <section class="post-takeaways"><h2>Takeaways</h2><ul>{v.takeaways.map((n) => <li>{inline(n)}</li>)}</ul></section>]);
  }
  parts.push(['  ', <div class="post-body">{'\n'}{blocks(v.body)}{'\n  '}</div>]);
  const foot: El[] = [];
  if (v.changelog.length) {
    foot.push(['    ', <section class="post-changelog"><h2>Changes</h2><ul>{v.changelog.map((c) => (
      <li>{time(c.date)}{' '}<b>{c.kind}</b>{' '}{inline(c.note)}</li>
    ))}</ul></section>]);
  }
  if (v.projects?.length) {
    foot.push(['    ', <section class="post-projects"><h2>Related projects</h2><ul class="post-links">{v.projects.map((p) => (
      <li><a href={'/portfolio/' + p.slug + '/'}>{p.title}<span aria-hidden="true"> →</span></a></li>
    ))}</ul></section>]);
  }
  if (v.next) {
    const reason = v.next.reason ? [' ', inline(v.next.reason)] : null;
    foot.push(['    ', <p class="post-next"><a href={'/blog/' + v.next.slug + '/'}><span>Next</span>{' '}{v.next.title}</a>{reason}</p>]);
  }
  if (foot.length) parts.push(['  ', nested((c) => <footer>{c}</footer>, '  ', foot)]);
  return nested((c) => <article class="post" data-slug={v.slug}>{c}</article>, '', parts);
}

function blog(v: BlogView): El {
  const lis = v.entries.map((e) => ['    ', <li><a href={e.url}>{e.title}</a>{' '}<p>{e.description}</p>{'\n        '}<p class="post-meta"><time datetime={e.published.iso}>{e.published.text}</time>{' · '}{e.minutes} min read</p></li>]);
  return nested((c) => <section class="post-list">{c}</section>, '', [
    ['  ', <h1>Writing</h1>], ['  ', <p class="post-lede">{v.about}</p>], ['  ', nested((c) => <ol>{c}</ol>, '  ', lis)],
  ]);
}

function projectPart(p: ProjectPart): El {
  if (p.kind === 'blocks') return blocks(p.blocks);
  let content: El;
  if (p.kind === 'p') content = <p>{p.text}</p>;
  else if (p.kind === 'list') content = <ul>{p.items.map((n) => <li>{inline(n)}</li>)}</ul>;
  else if (p.kind === 'comparison') content = <div class="post-comparison">
    <table aria-describedby={p.id + '-note'}>
      <caption>{p.caption}</caption>
      <thead><tr>
        <th scope="col">{p.heading}</th>
        {p.columns.map((c) => <th scope="col">{c.label}<span>{c.unit}</span></th>)}
      </tr></thead>
      <tbody>{p.rows.map((r) => <tr>
        <th scope="row">{r.name}{r.detail ? <span>{r.detail}</span> : null}</th>
        {r.values.map((v) => <td>{v}</td>)}
      </tr>)}</tbody>
    </table>
    <p id={p.id + '-note'}>{p.note}</p>
  </div>;
  else if (p.kind === 'facts') content = <dl class="post-facts">{p.rows.map((r) => [<dt>{r.term}</dt>, <dd>{r.value}</dd>, r.note ? <dd class="post-note">{r.note}</dd> : null])}</dl>;
  else content = linksList(p.items, '');
  return ['    ', <h2 id={p.id}>{p.title}</h2>, '\n    ', content];
}

function shelfPhotos(id: string, image: Img, views: ShelfView[], caption: string | null): El {
  return <figure class="post-cover shelf-photos" id={id}>
    <fieldset>
      <legend>Compare the shelf photos</legend>
      <div class="shelf-window">{img(image)}<i aria-hidden="true" /></div>
      <div class="shelf-switch">
        {views.map((view, i) => <details name="shelf-photo" open={i === 0}>
          <summary>{view.label}</summary>
          <p>{view.description}</p>
        </details>)}
        <p>Choose a change to compare it with this reference photo.</p>
      </div>
    </fieldset>
    <figcaption>{caption}{' '}<a href={image.src} target="_blank" rel="noopener">All four photos <span aria-hidden="true">↗</span></a></figcaption>
  </figure>;
}

function project(v: ProjectView): El {
  const head: El[] = [['    ', <p class="post-meta">{projectMeta(v.meta)}</p>], ['    ', <h1>{v.title}</h1>], ['    ', <p class="post-lede">{v.summary}</p>]];
  const context = v.context;
  if (context) head.push(['    ', <aside class="project-context">
    <strong>{context.heading}</strong>
    {context.detail && <p>{context.detail}</p>}
    <a href={context.url}>{context.label} <span aria-hidden="true">→</span></a>
  </aside>]);
  if (v.cover?.shelf) head.push(['    ', shelfPhotos(v.cover.id, v.cover.img, v.cover.shelf, v.cover.caption)]);
  if (v.role) head.push(['    ', <p class="post-role"><b>Role</b>{' '}{v.role}</p>]);
  if (v.statusNote) head.push(['    ', <p class="post-status-note">{v.statusNote}</p>]);
  if (v.technologies.length) head.push(['    ', <ul class="post-tags">{v.technologies.map((t) => <li>{t}</li>)}</ul>]);
  const art: El[] = [['  ', nested((c) => <header>{c}</header>, '  ', head)]];
  if (v.cover && !v.cover.shelf) {
    const cap = v.cover.caption ? <figcaption>{v.cover.caption}</figcaption> : null;
    art.push(['  ', <figure class="post-cover" id={v.cover.id}>{img(v.cover.img)}{cap}</figure>]);
  }
  if (v.parts.length) art.push(['  ', nested((c) => <div class="post-body">{c}</div>, '  ', v.parts.map(projectPart))]);
  if (v.next) {
    art.push(['  ', nested((c) => <footer>{c}</footer>, '  ', [
      ['    ', <p class="post-next"><a href={'/portfolio/' + v.next.slug + '/'}><span>Next</span>{' '}{v.next.title}</a></p>],
    ])]);
  }
  return nested((c) => <article class="post project" data-slug={v.slug}>{c}</article>, '', art);
}

function portfolio(v: PortfolioView): El {
  const parts: El[] = [['  ', <h1 id={projectListAnchor}>Projects</h1>], ['  ', <p class="post-lede">{v.intro}</p>]];
  for (const g of v.groups) {
    const items = g.items.map((p) => ['    ', <li class={p.quiet ? 'quiet' : undefined}>
      <a href={'/portfolio/' + p.slug + '/'}>{p.title}</a>{' '}<p>{p.summary}</p>{'\n        '}
      <p class="post-meta">{projectMeta(p.meta)}</p>
      {p.demo && <span class="project-demo">
        <a class="inspect-link" href={p.demo.url} aria-label={p.demo.action + ' in 3D'}>
          <svg width="15" height="15" viewBox="0 0 14 14" aria-hidden="true"><path fill="currentColor" d="M3 1 13 7 3 13Z" /></svg>
          <span>{p.demo.action}</span>{' '}<small>in 3D</small>
        </a>
      </span>}
    </li>]);
    parts.push(['  ', <h2 id={g.id}>{g.title}</h2>], ['  ', nested((c) => <ol>{c}</ol>, '  ', items)]);
  }
  if (v.resources?.length) parts.push(['  ', <nav class="project-resources" aria-label="From the projects">
    {v.resources.map((link) => <a href={link.url}>{link.label} <span aria-hidden="true">→</span></a>)}
  </nav>]);
  return nested((c) => <section class="post-list">{c}</section>, '', parts);
}

function part(p: Part): El {
  switch (p.kind) {
    case 'p':
      return ['    ', <p>{p.text}</p>];
    case 'h2':
      return ['    ', <h2 id={p.id}>{p.title}</h2>];
    case 'h3':
      return ['    ', <h3 id={p.id}>{p.title}</h3>];
    case 'ul':
      return ['    ', <ul class={p.cls ?? undefined}>{p.items.map((s) => <li>{s}</li>)}</ul>];
    case 'updated':
      return ['    ', <p class="post-meta">Updated {time(p.date)}</p>];
    case 'curiosities':
      return ['    ', <ul class="post-curiosities">{p.items.map((c) => (
        <li><strong>{c.title}</strong>{c.note ? [' ', <p>{c.note}</p>] : null}{c.project ? [' ', <p class="post-meta">Project: {inline([c.project])}</p>] : null}</li>
      ))}</ul>];
    case 'availability': {
      const when = p.updated ? [' · updated ', time(p.updated)] : null;
      return ['    ', <p class="post-availability" data-status={p.status}><b>{p.label}</b>{when}</p>];
    }
    case 'cta':
      return ['    ', <p class="post-cta"><a href="/contact/">{p.text}</a></p>];
    case 'featured':
      return ['    ', <p class="post-featured"><a href={p.url}>{p.title}</a>{' '}{p.description}</p>];
    case 'links':
      return linksList(p.items, '    ');
    case 'entry': {
      const kids: El[] = [];
      if (p.logo) kids.push(['      ', img(p.logo)]);
      kids.push(['      ', <h2>{p.title}</h2>], ['      ', <p class="post-meta">{p.facts}</p>]);
      if (p.summary) kids.push(['      ', <p>{p.summary}</p>]);
      if (p.highlights.length) kids.push(['      ', <ul>{p.highlights.map((x) => <li>{x}</li>)}</ul>]);
      return ['    ', nested((c) => <section class="entry" id={p.id} data-kind={p.of}>{c}</section>, '    ', kids)];
    }
    case 'credentials':
      return ['    ', <ul class="post-credentials">{p.items.map((c) => (
        <li>{c.badge ? [img(c.badge), ' '] : null}{inline([c.name])}{' '}<span class="post-meta">{c.meta}</span></li>
      ))}</ul>];
    default:
      return ['    ', <ul class="post-talks">{p.items.map((t) => {
        const facts = join(' · ', [t.kind, time(t.date), ...t.extra]);
        const links = t.links.length ? [' ', linksList(t.links, '')] : null;
        return <li><strong>{t.title}</strong>{' '}<p class="post-meta">{facts}</p>{t.abstract ? [' ', <p>{t.abstract}</p>] : null}{links}</li>;
      })}</ul>];
  }
}

function page(v: PageView): El {
  const header: El[] = [];
  if (v.meta !== null) header.push(['    ', <p class="post-meta">{v.meta}</p>]);
  header.push(['    ', <h1>{v.title}</h1>], ['    ', <p class="post-lede">{v.lede}</p>]);
  return nested((c) => <article class="post page" data-slug={v.slug}>{c}</article>, '', [
    ['  ', nested((c) => <header>{c}</header>, '  ', header)],
    ['  ', nested((c) => <div class="post-body">{c}</div>, '  ', v.body.map(part))],
  ]);
}

export function article(v: View): El {
  switch (v.kind) {
    case 'post':
      return post(v);
    case 'blog':
      return blog(v);
    case 'project':
      return project(v);
    case 'portfolio':
      return portfolio(v);
    default:
      return page(v);
  }
}
