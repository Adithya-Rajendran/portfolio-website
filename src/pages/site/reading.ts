// Markdown for people and agents from the published portfolio and article views.
import type { Block, Inline, LinkItem, ListBlock, Part, ProjectMeta, ProjectPart, View } from '../../app/components/article/types.ts';
import type { Rec } from './data.ts';
import { study } from '../../content/locations.ts';
import { homeSelection } from './data.ts';
import { SITE } from './paths.ts';
import { oneLine } from './py.ts';

const join = (items: (string | null | undefined)[], separator = '\n\n') => items.filter(Boolean).join(separator);
const facts = (...items: (string | null)[]) => join(items, ' · ');
const bullet = (items: string[]) => items.map((item) => '- ' + item).join('\n');
const text = (s: string) => s.replace(/([\\*_[\]<>`])/g, '\\$1').replace(/^([#+-])(?=\s)/gm, '\\$1');
const line = (s: string) => text(oneLine(s));
const href = (url: string) => new URL(url, SITE).href.replaceAll('(', '%28').replaceAll(')', '%29');
const link = (label: string, url: string) => '[' + line(label) + '](' + href(url) + ')';
const projectUrl = (slug: string) => '/portfolio/' + slug + '/';
const postUrl = (slug: string) => '/blog/' + slug + '/';
const meta = (m: ProjectMeta) => facts(m.status, m.period, m.types);
const fence = (s: string, min: number) => '`'.repeat(Math.max(min, ...(s.match(/`+/g) ?? []).map((run) => run.length + 1)));

export function viewPath(view: View): string {
  switch (view.kind) {
    case 'page': return '/' + view.slug + '/';
    case 'project': return projectUrl(view.slug);
    case 'post': return postUrl(view.slug);
    case 'blog': return '/blog/';
    case 'portfolio': return '/portfolio/';
  }
}

export function heading(title: string, path: string, by?: string): string {
  return '# ' + line(title) + '\n\n' + facts(by ? link(by, '/') : null, link('Original page', path));
}

function inline(nodes: Inline[]): string {
  return nodes.map((node): string => {
    switch (node[0]) {
      case 'text': return text(node[1]);
      case 'strong': return '**' + inline(node[1]) + '**';
      case 'em': return '*' + inline(node[1]) + '*';
      case 'code': {
        const s = node[1], mark = fence(s, 1);
        const pad = /^`|`$|^ .* $/s.test(s) ? ' ' : '';
        return mark + pad + s + pad + mark;
      }
      case 'link': {
        const label = inline(node[2]);
        return node[1] ? '[' + label + '](' + href(node[1][0]) + ')' : label;
      }
    }
  }).join('');
}

function list(block: ListBlock, indent = ''): string {
  return block.items.map(({ nodes, lists }, i) => {
    const mark = block.tag === 'ol' ? (block.start + i) + '. ' : '- ';
    const more = indent + ' '.repeat(mark.length);
    return join([indent + mark + inline(nodes).replaceAll('\n', '\n' + more), ...lists.map((l) => list(l, more))], '\n');
  }).join('\n');
}

function block(b: Block): string {
  switch (b.kind) {
    case 'p': return inline(b.nodes);
    case 'h': return '#'.repeat(b.level) + ' ' + inline(b.nodes);
    case 'list': return list(b);
    case 'pre': {
      const mark = fence(b.code, 3);
      return mark + b.lang + '\n' + b.code + '\n' + mark;
    }
    case 'figure': return join(['!' + link(b.alt, b.src), b.caption && inline(b.caption)]);
    case 'quote': return join(b.paras.map(inline)).split('\n').map((s) => s ? '> ' + s : '>').join('\n');
  }
}

function links(items: LinkItem[]): string {
  return bullet(items.map((i) => join([inline([i.link]), i.note && line(i.note)], ' ')));
}

function projectPart(p: ProjectPart): string {
  if (p.kind === 'blocks') return join(p.blocks.map(block));
  const title = '## ' + line(p.title);
  switch (p.kind) {
    case 'p': return join([title, text(p.text)]);
    case 'list': return join([title, bullet(p.items.map(inline))]);
    case 'comparison': {
      const row = (cells: string[]) => '| ' + cells.map((s) => line(s).replaceAll('|', '\\|')).join(' | ') + ' |';
      const table = [
        row([p.heading, ...p.columns.map((c) => c.label + ' (' + c.unit + ')')]),
        row(['---', ...p.columns.map(() => '---:')]),
        ...p.rows.map((r) => row([r.name + (r.detail ? ' · ' + r.detail : ''), ...r.values])),
      ].join('\n');
      return join([title, text(p.caption), table, text(p.note)]);
    }
    case 'facts': return join([title, bullet(p.rows.map((r) => facts('**' + line(r.term) + '**', line(r.value), r.note && line(r.note))))]);
    case 'links': return join([title, links(p.items)]);
  }
}

function part(p: Part): string {
  switch (p.kind) {
    case 'p': return text(p.text);
    case 'h2': return '## ' + line(p.title);
    case 'h3': return '### ' + line(p.title);
    case 'ul': return bullet(p.items.map(line));
    case 'updated': return 'Updated ' + p.date.iso;
    case 'curiosities': return bullet(p.items.map((c) => join(['**' + line(c.title) + '**', c.note && line(c.note), c.project && inline([c.project])], ' ')));
    case 'availability': return facts(line(p.label), p.updated && 'Updated ' + p.updated.iso);
    case 'cta': return link(p.text, '/contact/');
    case 'featured': return join([link(p.title, p.url), text(p.description)]);
    case 'links': return links(p.items);
    case 'entry': return join(['## ' + line(p.title), line(p.facts), p.summary && text(p.summary), bullet(p.highlights.map(line))]);
    case 'credentials': return bullet(p.items.map((c) => facts(inline([c.name]), line(c.meta))));
    case 'talks': return join(p.items.map((t) => join(['### ' + line(t.title), facts(line(t.kind), t.date.iso, ...t.extra.map(line)),
      t.abstract && text(t.abstract), links(t.links)])));
  }
}

export function articleText(view: View, author: string): string {
  const title = (name: string) => heading(name, viewPath(view), author);
  switch (view.kind) {
    case 'blog':
      return join([title('Writing'), text(view.about), ...view.entries.map((e) =>
        join(['## ' + link(e.title, e.url), facts(e.published.iso, e.minutes + ' min read'), text(e.description)]))]) + '\n';
    case 'portfolio':
      return join([title('Projects'), text(view.intro), ...view.groups.map((g) =>
        join(['## ' + line(g.title), ...g.items.map((p) => join(['### ' + link(p.title, projectUrl(p.slug)), meta(p.meta), text(p.summary),
          p.demo && link(p.demo.action + ' in 3D', p.demo.url)]))])),
        view.resources && bullet(view.resources.map((r) => link(r.label, r.url)))]) + '\n';
    case 'page':
      return join([title(view.title), view.meta && line(view.meta), text(view.lede), ...view.body.map(part)]) + '\n';
    case 'project': {
      const trial = study(view.slug);
      return join([title(view.title), meta(view.meta), text(view.summary), trial && link(trial.action + ' in 3D', trial.url),
        view.context && join(['**' + line(view.context.heading) + '**', view.context.detail && text(view.context.detail),
          link(view.context.label, view.context.url)]),
        view.role && '**Role** ' + line(view.role),
        view.statusNote && text(view.statusNote), view.technologies.map(line).join(' · '),
        view.cover && '!' + link(view.cover.img.alt, view.cover.img.src), view.cover?.caption && text(view.cover.caption),
        view.cover?.shelf && bullet(view.cover.shelf.map((s) => '**' + line(s.label) + '** ' + text(s.description))),
        ...view.parts.map(projectPart), view.next && 'Next project · ' + link(view.next.title, projectUrl(view.next.slug))]) + '\n';
    }
    case 'post':
      return join([title(view.title), facts('Published ' + view.published.iso, view.revised && 'Revised ' + view.revised.iso, view.minutes + ' min read'),
        text(view.description), view.tags.map(line).join(' · '),
        view.takeaways.length ? '## Takeaways\n\n' + bullet(view.takeaways.map(inline)) : null,
        ...view.body.map(block),
        view.changelog.length ? '## Changes\n\n' + bullet(view.changelog.map((c) => facts(c.date.iso, line(c.kind), inline(c.note)))) : null,
        view.projects?.length ? '## Related projects\n\n' + bullet(view.projects.map((p) => link(p.title, projectUrl(p.slug)))) : null,
        view.next && join(['Next post · ' + link(view.next.title, postUrl(view.next.slug)), view.next.reason && inline(view.next.reason)])]) + '\n';
  }
}

export function homeText(profile: Rec, projects: Rec[], posts: Rec[], resume: string | null): string {
  const { featured, recent, pilot } = homeSelection(projects, posts);
  return join([heading(profile.name, '/'), facts(line(profile.headline), line(profile.location)), text(profile.tagline),
    pilot && facts(link(pilot.action + ' in 3D', pilot.url), link('Read the camera pilot', pilot.path)),
    facts(link('About', '/about/'), link('Experience', '/experience/'), link('Contact', '/contact/'), resume && link('Résumé', resume)),
    featured.length ? '## Selected projects' : null, ...featured.map((p) => join([
      '### ' + link(p.title, p.url), text(p.result), p.inspect && link('Inspect in 3D', p.inspect)])),
    link('All projects', '/portfolio/'), recent.length ? '## Recent writing' : null,
    ...recent.map((p) => facts(p.published, link(p.title, postUrl(p.slug)))), link('All writing', '/blog/'),
    facts(link('Arcadia Station', '/station/'), link('Reading guide', '/llms.txt'), link('RSS', '/feed.xml'))]) + '\n';
}
