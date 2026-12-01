// Test helpers of the page generator: an HTML and XML tree, a canonical form for comparing pages, and runs of the generator
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { main } from './build.ts';
import { Exit } from './errors.ts';

export const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: String.fromCharCode(160) };

export function decode(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (all, name: string) => {
    if (name[0] === '#') return String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10));
    return NAMED[name] ?? all;
  });
}

export class Node {
  tag: string;
  attrs: Record<string, string>;
  parent: Node | null;
  children: (Node | string)[] = [];

  constructor(tag: string, attrs: Record<string, string>, parent: Node | null = null) {
    this.tag = tag;
    this.attrs = attrs;
    this.parent = parent;
  }

  text(): string {
    return this.children.map((c) => (typeof c === 'string' ? c : c.text())).join('');
  }

  cls(): string[] {
    return (this.attrs.class ?? '').split(/\s+/).filter(Boolean);
  }

  *all(tag: string | null = null, cls: string | null = null): Generator<Node> {
    for (const c of this.children) {
      if (typeof c === 'string') continue;
      if ((tag === null || c.tag === tag) && (cls === null || c.cls().includes(cls))) yield c;
      yield* c.all(tag, cls);
    }
  }

  list(tag: string | null = null, cls: string | null = null): Node[] {
    return [...this.all(tag, cls)];
  }

  one(tag: string | null = null, cls: string | null = null): Node {
    const found = this.list(tag, cls);
    if (found.length !== 1) throw new Error(found.length + ' <' + tag + ' class=' + cls + '>');
    return found[0]!;
  }

  kids(tag: string | null = null): Node[] {
    return this.children.filter((c): c is Node => typeof c !== 'string' && (tag === null || c.tag === tag));
  }

  findText(tag: string): string | null {
    const n = this.kids(tag)[0];
    return n ? n.text() : null;
  }
}

type Token = { kind: 'start'; tag: string; attrs: [string, string][]; close: boolean } | { kind: 'end'; tag: string } | { kind: 'text'; text: string; raw: boolean };

const START = /<([a-zA-Z][^\s/>]*)((?:\s+[^\s=/>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/y;
const END = /<\/([a-zA-Z][^\s>/]*)\s*>/y;
const ATTR = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

export function tokens(text: string, xml = false): Token[] {
  const out: Token[] = [];
  let i = 0;
  const data = (s: string) => { if (s) out.push({ kind: 'text', text: decode(s), raw: false }); };
  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt < 0) {
      data(text.slice(i));
      break;
    }
    data(text.slice(i, lt));
    if (text.startsWith('<!--', lt)) {
      const e = text.indexOf('-->', lt + 4);
      i = e < 0 ? text.length : e + 3;
      continue;
    }
    if (text.startsWith('<!', lt) || text.startsWith('<?', lt)) {
      const e = text.indexOf('>', lt);
      i = e < 0 ? text.length : e + 1;
      continue;
    }
    END.lastIndex = lt;
    const end = END.exec(text);
    if (end) {
      out.push({ kind: 'end', tag: xml ? end[1]! : end[1]!.toLowerCase() });
      i = END.lastIndex;
      continue;
    }
    START.lastIndex = lt;
    const m = START.exec(text);
    if (!m) {
      data('<');
      i = lt + 1;
      continue;
    }
    const tag = xml ? m[1]! : m[1]!.toLowerCase();
    const attrs: [string, string][] = [...m[2]!.matchAll(ATTR)].map((a) => [xml ? a[1]! : a[1]!.toLowerCase(), decode(a[2] ?? a[3] ?? a[4] ?? '')]);
    out.push({ kind: 'start', tag, attrs, close: m[3] === '/' });
    i = START.lastIndex;
    if (!xml && (tag === 'script' || tag === 'style') && m[3] !== '/') {
      const close = text.toLowerCase().indexOf('</' + tag, i);
      const stop = close < 0 ? text.length : close;
      if (stop > i) out.push({ kind: 'text', text: text.slice(i, stop), raw: true });
      i = stop;
    }
  }
  return out;
}

export class Tree {
  root = new Node('#root', {});
  errors: string[] = [];
  ids: string[] = [];

  constructor(text: string, xml = false) {
    let cur = this.root;
    const voids = xml ? new Set<string>() : VOID;
    for (const t of tokens(text, xml)) {
      if (t.kind === 'text') {
        cur.children.push(t.text);
      } else if (t.kind === 'start') {
        const node = new Node(t.tag, Object.fromEntries(t.attrs), cur);
        cur.children.push(node);
        if ('id' in node.attrs) this.ids.push(node.attrs.id!);
        if (!voids.has(t.tag) && !t.close) cur = node;
      } else if (voids.has(t.tag) || cur.tag !== t.tag) {
        this.errors.push('</' + t.tag + '> closes <' + cur.tag + '>');
      } else {
        cur = cur.parent!;
      }
    }
    if (cur !== this.root) this.errors.push('not closed: <' + cur.tag + '>');
  }
}

export function squash(t: string): string {
  return t.split(/\s+/).filter(Boolean).join(' ');
}

export function canonical(html: string, xml = false, inner: (tag: string, text: string) => string | null = () => null, exact = false): string[] {
  const out: string[] = [];
  let pre = 0;
  const open: string[] = [];
  for (const t of tokens(html, xml)) {
    if (t.kind === 'start') {
      const attrs = [...t.attrs].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([k, v]) => ' ' + k + '=' + JSON.stringify(v)).join('');
      out.push('<' + t.tag + attrs + (t.close ? '/' : '') + '>');
      if (t.tag === 'pre') pre += 1;
      if (!t.close && !(VOID.has(t.tag) && !xml)) open.push(t.tag);
    } else if (t.kind === 'end') {
      out.push('</' + t.tag + '>');
      if (t.tag === 'pre') pre -= 1;
      open.pop();
    } else {
      const special = inner(open[open.length - 1] ?? '', t.text);
      if (special !== null) out.push(special);
      else if (t.raw || pre > 0 || exact) out.push(JSON.stringify(t.text));
      else if (squash(t.text)) out.push(JSON.stringify(squash(t.text)));
    }
  }
  return out;
}

export function parsed(html: string): string {
  return canonical(html, false, () => null, true).join('');
}

export function canonicalFile(rel: string, data: Buffer): string {
  if (rel.endsWith('.html')) return canonical(data.toString('utf8')).join('\n');
  if (rel === 'feed.xml') {
    return canonical(data.toString('utf8'), true, (tag, text) => (tag === 'content:encoded' ? canonical(text).join('\n') : null)).join('\n');
  }
  if (rel === '.generated-files' || rel === '_redirects') return data.toString('utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n');
  return data.toString('base64');
}

export function files(folder: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else out.push(relative(folder, join(d, e.name)).split(sep).join('/'));
    }
  };
  walk(folder);
  return out.sort();
}

export function snapshot(folder: string): Record<string, bigint> {
  const out: Record<string, bigint> = {};
  for (const rel of files(folder)) out[rel] = statSync(join(folder, rel), { bigint: true }).mtimeNs;
  return out;
}

export function generate(args: string[]): string {
  const said: string[] = [];
  main(args, (l) => { said.push(l); }, () => {});
  return said.map((l) => l + '\n').join('');
}

export function generateError(args: string[]): string {
  try {
    generate(args);
  } catch (e) {
    if (e instanceof Exit) return e.message;
    throw e;
  }
  throw new Error('the generator did not stop');
}

export function tmp(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function read(folder: string, rel: string): string {
  return readFileSync(join(folder, rel), 'utf8');
}