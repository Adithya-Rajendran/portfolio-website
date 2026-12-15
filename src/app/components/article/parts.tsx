// The Solid parts that draw Markdown and the plain text around it: the joins, the inline nodes and the blocks
import type { JSX } from '@solidjs/web';
import type { Block, Inline, ListBlock } from './types.ts';

export type El = JSX.Element;

export function join(sep: El, parts: El[]): El[] {
  const out: El[] = [];
  parts.forEach((p, i) => {
    if (i) out.push(sep);
    out.push(p);
  });
  return out;
}

export function lines(parts: El[]): El[] {
  return join('\n', parts);
}

export function nested(open: (children: El) => El, indent: string, children: El[]): El {
  return open(['\n', lines(children), '\n' + indent]);
}

export function inline(nodes: Inline[]): El[] {
  return nodes.map((n): El => {
    switch (n[0]) {
      case 'text':
        return n[1];
      case 'code':
        return <code>{n[1]}</code>;
      case 'strong':
        return <strong>{inline(n[1])}</strong>;
      case 'em':
        return <em>{inline(n[1])}</em>;
      default: {
        const label = inline(n[2]);
        if (!n[1]) return label;
        return n[1][1] ? <a href={n[1][0]} target="_blank" rel="noopener">{label}</a> : <a href={n[1][0]}>{label}</a>;
      }
    }
  });
}

function list(l: ListBlock): El {
  const items = lines(l.items.map((it) => <li>{inline(it.nodes)}{it.lists.map(list)}</li>));
  if (l.tag === 'ul') return <ul>{'\n'}{items}{'\n'}</ul>;
  return <ol start={l.start !== 1 ? l.start : undefined}>{'\n'}{items}{'\n'}</ol>;
}

export function block(b: Block): El {
  switch (b.kind) {
    case 'p':
      return <p>{inline(b.nodes)}</p>;
    case 'h':
      return b.level === 2 ? <h2 id={b.id}>{inline(b.nodes)}</h2> : <h3 id={b.id}>{inline(b.nodes)}</h3>;
    case 'pre':
      return <pre data-lang={b.lang} tabindex="0"><code>{b.code}</code></pre>;
    case 'figure':
      return (
        <figure><img sizes={b.sizes} srcset={b.srcset} src={b.src} width={b.width} height={b.height} alt={b.alt}
          loading="lazy" decoding="async" />{b.caption ? <figcaption>{inline(b.caption)}</figcaption> : null}</figure>
      );
    case 'quote':
      return <blockquote>{lines(b.paras.map((p) => <p>{inline(p)}</p>))}</blockquote>;
    default:
      return list(b);
  }
}

export function blocks(list: Block[]): El[] {
  return lines(list.map(block));
}
