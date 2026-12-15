// The Markdown reader of posts and projects: the link policy, the inline parser and the blocks that the page components draw
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './paths.ts';
import { ContentError } from './errors.ts';
import { RESERVED_PREFIXES } from './ids.ts';
import { displaySize, imageFile, mediaNames, pyRound } from './images.ts';
import { WS, bisectLeft, bisectRight, isSpace, lstrip, quote, startsWith, strip } from './py.ts';

export { ContentError };

export const LANGS = ['bash', 'yaml', 'python', 'text'] as const;
export const ESCAPABLE = '*_\\`[]';

import type { Block, ImageSource, Inline, Item, ListBlock, Target } from '../../app/components/article/types.ts';

export type { Block, Inline, Item, ListBlock, Target };

export type Section = { id: string; title: string; level: number };

export function fileNames(): Map<string, string> {
  const list = JSON.parse(readFileSync(join(DATA, 'assets', 'files.json'), 'utf8')) as { assetId: string; extension: string; originalFilename: string }[];
  return new Map(list.map((a) => [a.assetId + '.' + a.extension, a.originalFilename]));
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export class Doc {
  name: string;
  firstLine: number | null;
  ids: Set<string>;
  slugs: Set<string> | null;
  mediaUrl: string;
  projects: Set<string> | null;
  sections: Section[] = [];
  media = new Map<string, [src: string, size: [number, number]]>();
  files = new Map<string, string>();
  warnings: string[] = [];
  private names: Map<string, string> | null = null;

  constructor(name = 'post', firstLine: number | null = 1, taken: Iterable<string> = [], slugs: Set<string> | null = null,
    media = '/blog/media', projects: Set<string> | null = null) {
    this.name = name;
    this.firstLine = firstLine;
    this.ids = new Set(taken);
    this.slugs = slugs;
    this.mediaUrl = media;
    this.projects = projects;
  }

  part(what: string): Doc {
    const d = Object.create(Doc.prototype) as Doc;
    Object.assign(d, this);
    d.name = this.name + ', ' + what;
    d.firstLine = null;
    return d;
  }

  where(line: number | null | undefined): string {
    return line ? this.name + ', line ' + line : this.name;
  }

  error(line: number | null | undefined, msg: string): never {
    throw new ContentError(this.where(line) + ': ' + msg);
  }

  uniqueId(text: string): string {
    const plain = text.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-') || 'section';
    const base = RESERVED_PREFIXES.some((p) => plain.startsWith(p)) ? 'h-' + plain : plain;
    let id = base, n = 1;
    while (this.ids.has(id)) {
      n += 1;
      id = base + '-' + n;
    }
    this.ids.add(id);
    return id;
  }

  image(file: string, line: number | null, icon?: number): ImageSource {
    const src = imageFile(file);
    if (!src) this.error(line, 'image ' + file + ' is not in data/assets/images/');
    const [width, height] = displaySize(src)[1];
    const name = mediaNames(src);
    const add = (w: number) => {
      const filename = name(w === width ? undefined : w);
      this.media.set(this.mediaUrl.slice(1) + '/' + filename, [src, [w, Math.max(1, pyRound(w * height / width))]]);
      return this.mediaUrl + '/' + quote(filename);
    };
    const image: ImageSource = { src: add(width), width, height };
    const smaller = (icon ? [64, 112, 160] : [480, 800, 1120]).filter((w) => w < width * 0.9);
    if (smaller.length) {
      image.srcset = [...smaller.map((w) => add(w) + ' ' + w + 'w'), image.src + ' ' + width + 'w'].join(', ');
      image.sizes = icon ? icon + 'px' : '(max-width: 545px) 89vw, (max-width: 760px) calc(100vw - 60px), ' + Math.min(width, 700) + 'px';
    }
    return image;
  }

  link(url: string, line: number | null, checkOnly = false): Target {
    const warn = checkOnly ? () => {} : (w: string) => { this.warnings.push(w); };
    const low = url.toLowerCase();
    if (startsWith(low, ['http://', 'https://'])) return [url, true];
    if (low.startsWith('mailto:')) return [url, false];
    if (url.startsWith('/') && !url.startsWith('//') && !url.includes('\\')) {
      let m = /^\/portfolio(?:\/([a-z0-9-]+))?\/?$/.exec(url);
      if (m) {
        const slug = m[1];
        if (slug && !(this.projects !== null ? this.projects.has(slug) : isFile(join(DATA, 'projects', slug + '.md')))) {
          warn(this.where(line) + ': no project ' + slug + ' in data/projects/');
        }
        return [slug ? '/portfolio/' + slug + '/' : '/portfolio/', false];
      }
      m = /^\/blog\/([a-z0-9-]+)\//.exec(url);
      if (m && this.slugs !== null && !this.slugs.has(m[1]!) && m[1] !== 'media' && m[1] !== 'files') {
        warn(this.where(line) + ': no post ' + m[1] + ' for the link ' + url);
      }
      return [url, false];
    }
    if (url.startsWith('../assets/files/')) {
      const file = url.slice('../assets/files/'.length);
      if (this.names === null) this.names = fileNames();
      if (!this.names.has(file) || !isFile(join(DATA, 'assets', 'files', file))) {
        this.error(line, 'file ' + file + ' is not in data/assets/files/ (and files.json)');
      }
      const name = this.names.get(file)!;
      if (name.includes('/') || name.includes('\\') || name.startsWith('.')) {
        this.error(line, 'file ' + file + ' has an unusable original name: ' + name);
      }
      if (!checkOnly) this.files.set(name, join(DATA, 'assets', 'files', file));
      return ['/blog/files/' + quote(name), false];
    }
    warn(this.where(line) + ': link to ' + url + ' is not allowed; written as its text');
    return null;
  }
}

const SPECIAL = /[\\`*![]/g;

function runs(s: string, ch: string): number[] {
  const run = Array.from({ length: s.length + 1 }, () => 0);
  for (let a = 0; a < s.length;) {
    if (s[a] !== ch) { a++; continue; }
    let b = a;
    while (b < s.length && s[b] === ch) b++;
    for (let x = a; x < b; x++) run[x] = b - x;
    a = b;
  }
  return run;
}

type Ends = { '*': (number | ContentError | null)[]; '**': (number | ContentError | null)[] };
type AtOnce = { '*': boolean[]; '**': boolean[] };
type Step =
  | ['text', number, string]
  | ['code', number, [number, number]]
  | ['link', number, [string, Inline[]]]
  | ['open', number, '*' | '**']
  | ['close', number, null]
  | ['error', number, ContentError];
type Link = [number, string, Inline[]] | ContentError | null;

export class InlineParser {
  private s: string;
  private doc: Doc;
  private line: number | null;
  private star: number[];
  private tick: number[];
  private exact = new Map<number, number[]>();
  private nl: number[] | null = null;
  private close: Map<number, number | null> | null = null;
  private links = new Map<number, Link>();
  private depth: number[] = [];
  private depthAt = new Map<number, number[]>();
  private space: number[] = [];
  private solid: number[] = [];

  constructor(text: string, doc: Doc, line: number | null = null) {
    this.s = text;
    this.doc = doc;
    this.line = line;
    this.star = runs(text, '*');
    this.tick = runs(text, '`');
    for (const m of text.matchAll(/`+/g)) {
      const list = this.exact.get(m[0].length) ?? [];
      list.push(m.index);
      this.exact.set(m[0].length, list);
    }
  }

  parse(): Inline[] {
    return this.read(0, this.s.length, true);
  }

  at(i: number): number | null {
    if (!this.line) return null;
    if (this.nl === null) this.nl = [...this.s.matchAll(/\n/g)].map((m) => m.index);
    return this.line + bisectLeft(this.nl, i);
  }

  private err(i: number, msg: string): ContentError {
    try {
      this.doc.error(this.at(i), msg);
    } catch (e) {
      if (e instanceof ContentError) return e;
      throw e;
    }
  }

  private read(start: number, end: number, links: boolean): Inline[] {
    const [ends, atOnce] = this.endsOf(start, end, links);
    const stack: [string | null, Inline[], string[]][] = [[null, [], []]];
    let i = start;
    while (i < end) {
      const [closer, nodes, buf] = stack[stack.length - 1]!;
      const st = this.step(i, closer, end, links, ends, atOnce, start);
      if (st[0] === 'text') {
        buf.push(st[2]);
        i = st[1];
        continue;
      }
      if (buf.length) {
        nodes.push(['text', buf.join('')]);
        buf.length = 0;
      }
      if (st[0] === 'code') {
        let code = this.s.slice(st[2][0], st[2][1]).replace(/\n/g, ' ');
        if (code.length > 2 && code[0] === ' ' && code[code.length - 1] === ' ' && strip(code)) code = code.slice(1, -1);
        nodes.push(['code', code]);
      } else if (st[0] === 'link') {
        nodes.push(['link', this.doc.link(st[2][0], this.at(i)), st[2][1]]);
      } else if (st[0] === 'open') {
        stack.push([st[2], [], []]);
      } else if (st[0] === 'close') {
        stack.pop();
        stack[stack.length - 1]![1].push([closer === '**' ? 'strong' : 'em', nodes]);
      } else {
        throw st[2];
      }
      i = st[1];
    }
    if (stack.length !== 1) throw new Error('an emphasis the look-ahead said would close did not');
    const [, nodes, buf] = stack[0]!;
    if (buf.length) nodes.push(['text', buf.join('')]);
    return nodes;
  }

  private endsOf(start: number, end: number, links: boolean): [Ends, AtOnce] {
    const size = end - start + 1;
    const ends: Ends = { '*': Array.from({ length: size }, () => null), '**': Array.from({ length: size }, () => null) };
    const atOnce: AtOnce = { '*': Array.from({ length: size }, () => false), '**': Array.from({ length: size }, () => false) };
    let later = end;
    const at = [start - 1];
    const re = new RegExp(SPECIAL.source, 'g');
    re.lastIndex = start;
    for (let m = re.exec(this.s); m && m.index < end; m = re.exec(this.s)) at.push(m.index);
    for (let n = at.length - 1; n >= 0; n--) {
      const i = at[n]!;
      for (const d of ['*', '**'] as const) {
        const v = ends[d][later - start]!;
        for (let x = i + 1 - start; x < later - start; x++) ends[d][x] = v;
      }
      if (i < start) break;
      later = i;
      const same = this.s[i] === '*' ? null : this.step(i, null, end, links, ends, atOnce, start);
      for (const d of ['*', '**'] as const) {
        const st = same ?? this.step(i, d, end, links, ends, atOnce, start);
        if (st[0] === 'close') {
          ends[d][i - start] = st[1];
          atOnce[d][i - start] = true;
        } else if (st[0] === 'error') {
          ends[d][i - start] = st[2];
        } else if (st[0] === 'open') {
          ends[d][i - start] = ends[d][(ends[st[2]][st[1] - start] as number) - start]!;
        } else {
          ends[d][i - start] = ends[d][st[1] - start]!;
        }
      }
    }
    return [ends, atOnce];
  }

  private step(i: number, closer: string | null, end: number, links: boolean, ends: Ends, atOnce: AtOnce, base: number): Step {
    const s = this.s, c = s[i]!;
    if (c === '\\' && i + 1 < end && ESCAPABLE.includes(s[i + 1]!)) return ['text', i + 2, s[i + 1]!];
    if (c === '`') {
      const k = Math.min(this.tick[i]!, end - i);
      const list = this.exact.get(k) ?? [];
      const t = bisectLeft(list, i + k);
      if (t < list.length && list[t]! + k <= end) return ['code', list[t]! + k, [i + k, list[t]!]];
      return ['text', i + k, '`'.repeat(k)];
    }
    if (c === '*') {
      const k = Math.min(this.star[i]!, end - i);
      const prev = i ? s[i - 1]! : ' ', next = i + k < end ? s[i + k]! : ' ';
      const canClose = !isSpace(prev), canOpen = !isSpace(next);
      if (closer && canClose && ((closer === '*' && !(k >= 2 && canOpen)) || (closer === '**' && k >= 2))) {
        return ['close', i + closer.length, null];
      }
      if (canOpen) {
        const d = k >= 2 ? '**' : '*';
        const r = ends[d][i + d.length - base];
        if (r instanceof ContentError) return ['error', i, r];
        if ((r === null || r === undefined) && closer === '*' && canClose) return ['close', i + 1, null];
        if (r !== null && r !== undefined && !atOnce[d][i + d.length - base]) return ['open', i + d.length, d];
      }
      return ['text', i + k, '*'.repeat(k)];
    }
    if (c === '!' && s.startsWith('![', i)) {
      return ['error', i, this.err(i, 'an image must be alone in its paragraph: ![alt](../assets/images/<file> "caption")')];
    }
    if (c === '[' && links) {
      if (!this.links.has(i)) this.links.set(i, this.linkAt(i));
      const link = this.links.get(i)!;
      if (link instanceof ContentError) return ['error', i, link];
      if (link) return ['link', link[0], [link[1], link[2]]];
    }
    return ['text', i + 1, c];
  }

  private linkAt(i: number): Link {
    const s = this.s, n = s.length;
    if (this.close === null) this.tables();
    const j = this.close!.get(i);
    if (j === null || j === undefined || !s.startsWith('](', j)) return null;
    const ts = this.depthAt.get(this.depth[j + 2]! - 1) ?? [];
    const t = bisectRight(ts, j + 2);
    const k = Math.min(t < ts.length ? ts[t]! - 1 : n, this.space[j + 2]!);
    const url = s.slice(j + 2, k);
    if (k < n && isSpace(s[k])) {
      if (['"', "'", '('].includes(s.slice(this.solid[k]!, this.solid[k]! + 1))) {
        return this.err(i, 'links with a title are not supported: [text](url)');
      }
      return null;
    }
    if (k >= n || !url) return null;
    let label: Inline[];
    try {
      label = this.read(i + 1, j, false);
      this.doc.link(url, this.at(i), true);
    } catch (e) {
      if (e instanceof ContentError) return e;
      throw e;
    }
    return [k + 1, url, label];
  }

  private tables(): void {
    const s = this.s, n = s.length;
    const longer = new Map<number, number[]>();
    for (const m of s.matchAll(/`+/g)) {
      for (let k = 1; k <= m[0].length; k++) {
        const list = longer.get(k) ?? [];
        list.push(m.index);
        longer.set(k, list);
      }
    }
    const bracket = Array.from({ length: n + 2 }, () => n);
    for (let x = n - 1; x >= 0; x--) {
      const c = s[x]!;
      if (c === '[' || c === ']') {
        bracket[x] = x;
        continue;
      }
      let y: number;
      if (c === '\\') y = x + 2;
      else if (c === '`') {
        const k = this.tick[x]!;
        const list = longer.get(k)!;
        const t = bisectLeft(list, x + k);
        y = t < list.length ? list[t]! + k : x + k;
      } else y = x + 1;
      bracket[x] = bracket[Math.min(y, n)]!;
    }
    const close = new Map<number, number | null>();
    this.close = close;
    for (let x = n - 1; x >= 0; x--) {
      if (s[x] === '[') {
        let z = bracket[x + 1]!;
        while (z < n && s[z] === '[') {
          const c = close.get(z);
          z = c === null || c === undefined ? n : bracket[c + 1]!;
        }
        close.set(x, z < n ? z : null);
      }
    }
    this.depth = Array.from({ length: n + 1 }, () => 0);
    this.depthAt = new Map([[0, [0]]]);
    let d = 0;
    for (let t = 1; t <= n; t++) {
      const c = s[t - 1];
      d += (c === '(' ? 1 : 0) - (c === ')' ? 1 : 0);
      this.depth[t] = d;
      const list = this.depthAt.get(d) ?? [];
      list.push(t);
      this.depthAt.set(d, list);
    }
    this.space = Array.from({ length: n + 1 }, () => n);
    this.solid = Array.from({ length: n + 1 }, () => n);
    for (let x = n - 1; x >= 0; x--) {
      const sp = isSpace(s[x]);
      this.space[x] = sp ? x : this.space[x + 1]!;
      this.solid[x] = sp ? this.solid[x + 1]! : x;
    }
  }
}

export function toText(nodes: Inline[]): string {
  const out: string[] = [];
  const walk = (list: Inline[]) => {
    for (const n of list) {
      if (n[0] === 'text' || n[0] === 'code') out.push(n[1]);
      else walk(n[n.length - 1] as Inline[]);
    }
  };
  walk(nodes);
  return out.join('');
}

export function parseInline(text: string, doc?: Doc | null, line: number | null = null): Inline[] {
  return new InlineParser(text, doc ?? new Doc(), line).parse();
}

export function inlineText(text: string, doc?: Doc | null): string {
  return toText(parseInline(text, doc));
}

const FENCE = new RegExp('^```([^`' + WS + ']*)[ \\t]*$');
export const HEADING = /^(#{1,6})(?:[ \t]+([^\n]*?))?[ \t]*$/;
export const ITEM = /^( *)(-|\p{Nd}{1,9}\.)(?:[ \t]+([^\n]*))?$/u;
const RULE = /^ {0,3}(?:([-*_])[ \t]*(?:\1[ \t]*)+|=+[ \t]*)$/;
const IMAGE = new RegExp('^!\\[((?:[^\\]\\\\]|\\\\[^\\n])*)\\]\\(([^' + WS + ')]+)(?:[ \\t]+"((?:[^"\\\\]|\\\\[^\\n])*)")?\\)[ \\t]*$');

function digitValue(c: string): number {
  let cp = c.codePointAt(0)!;
  const start = cp;
  while (/\p{Nd}/u.test(String.fromCodePoint(cp - 1))) cp -= 1;
  return (start - cp) % 10;
}

function number(text: string): number {
  return Array.from(text).reduce((n, c) => n * 10 + digitValue(c), 0);
}

export function renderMarkdown(md: string, name = 'post', firstLine = 1, doc: Doc | null = null): [Block[], Doc] {
  const d: Doc = doc ?? new Doc(name, firstLine);
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: Block[] = [];
  const ln = (k: number) => (d.firstLine as number) + k;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    let m: RegExpExecArray | null;
    if (!strip(line)) {
      i += 1;
    } else if (startsWith(lstrip(line), ['```', '~~~'])) {
      const f = FENCE.exec(line);
      if (!f || !f[1]) d.error(ln(i), 'a code block starts at the line\'s beginning with ``` and a language: ' + LANGS.join(', '));
      if (!(LANGS as readonly string[]).includes(f[1])) d.error(ln(i), 'unknown code language ' + f[1] + '; use one of ' + LANGS.join(', '));
      let j = i + 1;
      while (j < lines.length && !/^```[ \t]*$/.test(lines[j]!)) j += 1;
      if (j === lines.length) d.error(ln(i), 'the code block is not closed with ```');
      out.push({ kind: 'pre', lang: f[1], code: lines.slice(i + 1, j).join('\n') });
      i = j + 1;
    } else if ((m = HEADING.exec(line))) {
      if (m[1]!.length !== 2 && m[1]!.length !== 3) d.error(ln(i), 'headings are ## and ### (the title is the page\'s only h1)');
      if (!m[2]) d.error(ln(i), 'empty heading');
      const nodes = new InlineParser(m[2], d, ln(i)).parse();
      const text = toText(nodes);
      const id = d.uniqueId(text);
      d.sections.push({ id, title: text, level: m[1]!.length });
      out.push({ kind: 'h', level: m[1]!.length, id, nodes });
      i += 1;
    } else if (RULE.test(line)) {
      d.error(ln(i), 'horizontal rules and underlined (---, ===) headings are not supported');
    } else if (line.startsWith('>')) {
      i = quoteBlock(lines, i, d, out);
    } else if ((m = ITEM.exec(line)) && !m[1]) {
      i = listBlock(lines, i, d, out);
    } else if (m && m[1]!.length < 4) {
      d.error(ln(i), 'a list starts at the beginning of the line');
    } else if (/^ {0,3}([*+][ \t]|\p{Nd}{1,9}\)[ \t])/u.test(line)) {
      d.error(ln(i), 'list items start with "- " or "1. "');
    } else if (/^ *\|/.test(line)) {
      d.error(ln(i), 'tables are not supported');
    } else if (/^ {0,3}\[[^\]]+\]:/.test(line)) {
      d.error(ln(i), 'reference links are not supported: write [text](url)');
    } else if (startsWith(line, ['    ', '\t'])) {
      d.error(ln(i), 'indented code is not supported: fence it with ``` and a language');
    } else {
      let j = i + 1;
      while (j < lines.length && strip(lines[j]!) && !interrupts(lines[j]!)) j += 1;
      const para = lines.slice(i, j).map(strip).join('\n');
      if (para.startsWith('![')) out.push(figure(para, d, ln(i)));
      else out.push({ kind: 'p', nodes: new InlineParser(para, d, ln(i)).parse() });
      i = j;
    }
  }
  return [out, d];
}

function interrupts(line: string): boolean {
  const m = ITEM.exec(line);
  return startsWith(line, ['```', '~~~', '>']) || HEADING.test(line) || RULE.test(line)
    || Boolean(m && !m[1] && m[3] && (m[2] === '-' || m[2] === '1.'));
}

function figure(para: string, doc: Doc, line: number): Block {
  const m = IMAGE.exec(para);
  if (!m) doc.error(line, 'an image is one line alone: ![alt](../assets/images/<file> "caption")');
  if (!m[2]!.startsWith('../assets/images/')) doc.error(line, 'an image\'s path is ../assets/images/<file>');
  const image = doc.image(m[2]!.slice('../assets/images/'.length), line);
  const alt = m[1]!.replace(/\\([^\n])/g, '$1');
  const caption = m[3] ? new InlineParser(m[3].split('\\"').join('"'), doc, line).parse() : null;
  return { kind: 'figure', ...image, alt, caption };
}

function quoteBlock(lines: string[], start: number, doc: Doc, out: Block[]): number {
  const paras: [number, string][][] = [];
  let cur: [number, string][] = [];
  let i = start;
  const first = doc.firstLine as number;
  while (i < lines.length && lines[i]!.startsWith('>')) {
    const text = lines[i]!.startsWith('> ') ? lines[i]!.slice(2) : lines[i]!.slice(1);
    if (!strip(text)) {
      if (cur.length) paras.push(cur);
      cur = [];
    } else if (startsWith(text, ['>', '```', '~~~', '    ', '![']) || HEADING.test(text) || ITEM.test(text) || RULE.test(text)) {
      doc.error(first + i, 'a quotation holds paragraphs only');
    } else {
      cur.push([first + i, strip(text)]);
    }
    i += 1;
  }
  if (cur.length) paras.push(cur);
  if (i < lines.length && strip(lines[i]!)) doc.error(first + i, 'start every line of a quotation with >, and end it with a blank line');
  out.push({ kind: 'quote', paras: paras.map((p) => new InlineParser(p.map(([, t]) => t).join('\n'), doc, p[0]![0]).parse()) });
  return i;
}

type RawItem = [line: number, texts: string[], nested: [kind: 'ul' | 'ol', marker: string, items: RawItem[]][]];

function listBlock(lines: string[], start: number, doc: Doc, out: Block[]): number {
  const kind = (m: RegExpExecArray) => (m[2] === '-' ? 'ul' : 'ol');
  const top: RawItem[] = [];
  const n = lines.length;
  const first = ITEM.exec(lines[start]!)!;
  const tkind = kind(first), marker = first[2]!;
  const base = doc.firstLine as number;
  let last: RawItem | null = null;
  let i = start;
  while (i < n) {
    const line = lines[i]!;
    if (!strip(line)) {
      let j = i;
      while (j < n && !strip(lines[j]!)) j += 1;
      const m = j < n ? ITEM.exec(lines[j]!) : null;
      if (m && (m[1] === '    ' || (m[1] === '' && kind(m) === tkind))) {
        i = j;
        continue;
      }
      if (j < n && startsWith(lines[j]!, [' ', '\t'])) {
        doc.error(base + j, 'a list item is one paragraph; nest items with 4 spaces and "- " or "1. "');
      }
      break;
    }
    const m = ITEM.exec(line);
    if (m && m[1] !== '' && m[1] !== '    ') doc.error(base + i, 'nest a list item by exactly 4 spaces; only one nested level is supported');
    if (m && !m[3]) doc.error(base + i, 'empty list item');
    if (m && m[1] === '') {
      if (kind(m) !== tkind) break;
      last = [base + i, [m[3]!], []];
      top.push(last);
    } else if (m) {
      const item: RawItem = [base + i, [m[3]!], []];
      const nested = top[top.length - 1]![2];
      if (!nested.length || nested[nested.length - 1]![0] !== kind(m)) nested.push([kind(m), m[2]!, []]);
      nested[nested.length - 1]![2].push(item);
      last = item;
    } else if (startsWith(lstrip(line), ['```', '~~~']) && startsWith(line, [' ', '\t'])) {
      doc.error(base + i, 'code in a list item is not supported');
    } else if (!startsWith(line, [' ', '\t']) && interrupts(line)) {
      break;
    } else {
      last![1].push(strip(line));
    }
    i += 1;
  }
  const startOf = (k: 'ul' | 'ol', firstMarker: string) => (k === 'ol' ? number(firstMarker.slice(0, -1)) : 1);
  const items = (its: RawItem[]): Item[] => its.map(([l, t, nested]) => {
    const nodes = new InlineParser(t.join('\n'), doc, l).parse();
    return { nodes, lists: nested.map(([k, st, sub]) => ({ tag: k, start: startOf(k, st), items: items(sub) })) };
  });
  out.push({ kind: 'list', tag: tkind, start: startOf(tkind, marker), items: items(top) });
  return i;
}
