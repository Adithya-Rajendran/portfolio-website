// Python-compatible text helpers that keep the page generator's output equal to the earlier Python generator's
const WS_CODES = [9, 10, 11, 12, 13, 32, 0x1c, 0x1d, 0x1e, 0x1f, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005,
  0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000];
const WS_SET = new Set(WS_CODES);
export const WS = WS_CODES.map((c) => '\\x' + (c < 256 ? c.toString(16).padStart(2, '0') : '')).map((x, i) => (WS_CODES[i]! < 256 ? x : String.fromCharCode(WS_CODES[i]!))).join('');
const LEFT = new RegExp('^[' + WS + ']+');
const RIGHT = new RegExp('[' + WS + ']+$');
const RUNS = new RegExp('[' + WS + ']+');

export function isSpace(c: string | undefined): boolean {
  return c !== undefined && c.length === 1 && WS_SET.has(c.charCodeAt(0));
}

export function strip(s: string): string {
  return s.replace(LEFT, '').replace(RIGHT, '');
}

export function lstrip(s: string): string {
  return s.replace(LEFT, '');
}

export function words(s: string): string[] {
  return s.split(RUNS).filter((w) => w !== '');
}

export function oneLine(s: unknown): string {
  return words(String(s)).join(' ');
}

export function capitalize(s: string): string {
  return s.slice(0, 1).toUpperCase() + s.slice(1).toLowerCase();
}

export function startsWith(s: string, prefixes: readonly string[], at = 0): boolean {
  return prefixes.some((p) => s.startsWith(p, at));
}

export function codePointCompare(a: string, b: string): number {
  const x = Array.from(a), y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i]!.codePointAt(0)! - y[i]!.codePointAt(0)!;
    if (d) return d;
  }
  return x.length - y.length;
}

export function bisectLeft(a: readonly number[], x: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function bisectRight(a: readonly number[], x: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (x < a[mid]!) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export function quote(s: string): string {
  return encodeURIComponent(s).replace(/%2F/g, '/').replace(/[!'()*~]/g, (c) => (c === '~' ? c : '%' + c.charCodeAt(0).toString(16).toUpperCase()));
}

export function htmlEscape(s: unknown): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

export function dumps(value: unknown, options: { indent?: number; sortKeys?: boolean } = {}): string {
  const { indent, sortKeys } = options;
  const walk = (v: unknown, depth: number): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'string') return JSON.stringify(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return String(v);
    const pad = indent === undefined ? '' : '\n' + ' '.repeat(indent * (depth + 1));
    const end = indent === undefined ? '' : '\n' + ' '.repeat(indent * depth);
    const sep = indent === undefined ? ', ' : ',';
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      return '[' + v.map((x) => pad + walk(x, depth + 1)).join(sep) + end + ']';
    }
    let keys = Object.keys(v as object);
    if (!keys.length) return '{}';
    if (sortKeys) keys = keys.sort(codePointCompare);
    return '{' + keys.map((k) => pad + JSON.stringify(k) + ': ' + walk((v as Record<string, unknown>)[k], depth + 1)).join(sep) + end + '}';
  };
  return walk(value, 0);
}
