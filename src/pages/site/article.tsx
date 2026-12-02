// The render of the article parts to a string with no hydration, and the Markdown and inline text as HTML for the generator
import { NoHydration, renderToString } from '@solidjs/web';
import type { El } from '../../app/components/article/parts.tsx';
import { blocks, inline } from '../../app/components/article/parts.tsx';
import { Doc, parseInline, renderMarkdown } from './markdown.ts';

export type { El };
export { block, blocks, inline, join, lines, nested } from '../../app/components/article/parts.tsx';

const MARKS = /<!--(?:\$|\/|!\$)-->/g;

export function html(make: () => El): string {
  const part = make();
  return renderToString(() => <NoHydration>{part}</NoHydration>).replace(MARKS, '');
}

export function renderInline(text: string, doc?: Doc | null, line: number | null = null): string {
  const nodes = parseInline(text, doc ?? new Doc(), line);
  return html(() => inline(nodes));
}

export function markdownHtml(md: string, name = 'post', firstLine = 1, doc: Doc | null = null): [string, Doc] {
  const [list, d] = renderMarkdown(md, name, firstLine, doc);
  return [html(() => blocks(list)), d];
}
