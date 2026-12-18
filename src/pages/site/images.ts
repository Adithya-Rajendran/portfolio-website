// The images of the pages: their sizes from the file headers, their names, and their WebP encoding with cwebp
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { IMAGES, ROOT } from './paths.ts';
import { ContentError, Exit } from './errors.ts';

export const WEBP = join(process.env.ARCADIA_OPT || join(homedir(), '.local/opt'), 'webp/bin');
export const MAX_SIDE = 1600;
export const ENCODING = 'v1: photos -q 82; PNG the smaller of -lossless and -q 85; EXIF orientation applied; -metadata none';

type Size = [number, number];

function big(d: Uint8Array, a: number, b: number): number {
  let n = 0;
  for (let i = a; i < Math.min(b, d.length); i++) n = n * 256 + d[i]!;
  return n;
}

function little(d: Uint8Array, a: number, b: number): number {
  let n = 0;
  for (let i = Math.min(b, d.length) - 1; i >= a; i--) n = n * 256 + d[i]!;
  return n;
}

function same(d: Uint8Array, at: number, bytes: number[]): boolean {
  return bytes.every((b, i) => d[at + i] === b);
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

function exifOrientation(t: Uint8Array): number | null {
  const read = same(t, 0, ascii('II')) ? little : big;
  const ifd = read(t, 4, 8);
  const count = read(t, ifd, ifd + 2);
  for (let k = 0; k < count; k++) {
    const a = ifd + 2 + 12 * k;
    const entry = t.subarray(Math.min(a, t.length), Math.min(a + 12, t.length));
    if (read(entry, 0, 2) === 0x112) return read(entry, 8, 10);
  }
  return null;
}

export function imageInfo(path: string): [number, number, number] {
  const d = readFileSync(path);
  if (same(d, 0, PNG)) return [big(d, 16, 20), big(d, 20, 24), 1];
  if (same(d, 0, ascii('RIFF')) && same(d, 8, ascii('WEBP'))) {
    if (same(d, 12, ascii('VP8 '))) return [little(d, 26, 28) & 0x3fff, little(d, 28, 30) & 0x3fff, 1];
    if (same(d, 12, ascii('VP8L'))) {
      const b = little(d, 21, 25);
      return [(b & 0x3fff) + 1, (Math.floor(b / 16384) & 0x3fff) + 1, 1];
    }
    if (same(d, 12, ascii('VP8X'))) return [little(d, 24, 27) + 1, little(d, 27, 30) + 1, 1];
  }
  if (d[0] === 0xff && d[1] === 0xd8) {
    let i = 2, orientation = 1;
    let size: Size | null = null;
    while (i + 4 <= d.length && d[i] === 0xff) {
      const marker = d[i + 1]!, length = big(d, i + 2, i + 4);
      const seg = d.subarray(i + 4, Math.max(i + 4, i + 2 + length));
      if (marker === 0xe1 && same(seg, 0, [...ascii('Exif'), 0, 0])) {
        orientation = exifOrientation(seg.subarray(6)) || 1;
      } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        size = [big(seg, 3, 5), big(seg, 1, 3)];
        break;
      }
      i += 2 + length;
    }
    if (size) return [size[0], size[1], orientation];
  }
  throw new ContentError(relative(ROOT, path) + ': not a PNG, JPEG or WebP image this tool can read');
}

export function pyRound(x: number): number {
  const f = Math.floor(x), d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

export function displaySize(path: string): [Size, Size, number] {
  let [w, h, o] = imageInfo(path);
  if (o >= 5) [w, h] = [h, w];
  const s = Math.min(1, MAX_SIDE / Math.max(w, h));
  return [[w, h], [Math.max(1, pyRound(w * s)), Math.max(1, pyRound(h * s))], o];
}

export function splitext(name: string): [string, string] {
  const dot = name.lastIndexOf('.');
  let lead = 0;
  while (name[lead] === '.') lead++;
  return dot > lead - 1 && dot >= lead ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

export function mediaNames(path: string): (width?: number) => string {
  const hash = createHash('sha1').update(readFileSync(path)).update(ENCODING, 'utf8');
  const base = splitext(basename(path))[0];
  return (width) => {
    const suffix = width ? '.' + width + 'w' : '';
    const key = hash.copy().update(suffix).digest('hex').slice(0, 8);
    return base + suffix + '.' + key + '.webp';
  };
}

export function imageFile(name: unknown): string | null {
  if (typeof name !== 'string' || !name || name.includes('/') || name.includes('\\') || name === '.' || name === '..' || name.includes('\0')) return null;
  const path = join(IMAGES, name);
  try {
    return lstatSync(path).isFile() ? path : null;
  } catch {
    return null;
  }
}

export function run(...cmd: (string | number)[]): void {
  const args = cmd.map(String);
  try {
    execFileSync(args[0]!, args.slice(1), { stdio: 'pipe', encoding: 'utf8' });
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string };
    throw new Exit('FAILED ' + args.join(' ') + '\n' + (err.stdout ?? '') + (err.stderr ?? ''));
  }
}

export function orientPpm(path: string, o: number): void {
  const d = readFileSync(path);
  const head = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(d.subarray(0, 64).toString('latin1'))!;
  let w = Number(head[1]), h = Number(head[2]);
  const px = d.subarray(head[0].length);
  let planes = [0, 1, 2].map((c) => {
    const p = Buffer.alloc(w * h);
    for (let i = 0; i < w * h; i++) p[i] = px[3 * i + c]!;
    return p;
  });
  const ops = ({ 2: 'h', 3: 'hv', 4: 'v', 5: 't', 6: 'th', 7: 'thv', 8: 'tv' } as Record<number, string>)[o] ?? '';
  for (const op of ops) {
    if (op === 't') {
      planes = planes.map((p) => {
        const q = Buffer.alloc(w * h);
        let k = 0;
        for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) q[k++] = p[y * w + x]!;
        return q;
      });
      [w, h] = [h, w];
    } else if (op === 'h') {
      planes = planes.map((p) => {
        const q = Buffer.alloc(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) q[y * w + x] = p[y * w + (w - 1 - x)]!;
        return q;
      });
    } else {
      planes = planes.map((p) => {
        const q = Buffer.alloc(w * h);
        for (let y = 0; y < h; y++) p.copy(q, y * w, (h - 1 - y) * w, (h - y) * w);
        return q;
      });
    }
  }
  const out = Buffer.alloc(3 * w * h);
  for (let c = 0; c < 3; c++) for (let i = 0; i < w * h; i++) out[3 * i + c] = planes[c]![i]!;
  writeFileSync(path, Buffer.concat([Buffer.from('P6\n' + w + ' ' + h + '\n255\n', 'latin1'), out]));
}

export function encode(src: string, size: Size, tmp: string): Buffer {
  const [[w, h], , o] = displaySize(src);
  const [ow, oh] = size;
  const out = join(tmp, 'out.webp');
  const args: (string | number)[] = ['-quiet', '-metadata', 'none'];
  if (o !== 1) {
    const [sw, sh] = o >= 5 ? [oh, ow] : [ow, oh];
    run(join(WEBP, 'cwebp'), ...args, '-lossless', '-z', '0', '-resize', sw, sh, src, '-o', join(tmp, 'scaled.webp'));
    run(join(WEBP, 'dwebp'), '-quiet', '-ppm', join(tmp, 'scaled.webp'), '-o', join(tmp, 'turned.ppm'));
    orientPpm(join(tmp, 'turned.ppm'), o);
    src = join(tmp, 'turned.ppm');
  } else if (ow !== w || oh !== h) {
    args.push('-resize', ow, oh);
  }
  if (src.endsWith('.png')) {
    run(join(WEBP, 'cwebp'), ...args, '-lossless', src, '-o', join(tmp, 'lossless.webp'));
    run(join(WEBP, 'cwebp'), ...args, '-q', 85, src, '-o', out);
    if (statSync(join(tmp, 'lossless.webp')).size <= statSync(out).size) renameSync(join(tmp, 'lossless.webp'), out);
  } else {
    if (process.platform === 'win32' && src.endsWith('.ppm')) {
      const png = join(tmp, 'turned.png');
      run('ffmpeg', '-nostdin', '-loglevel', 'error', '-y', '-i', src, '-pix_fmt', 'rgb24', '-frames:v', '1', png);
      src = png;
    }
    run(join(WEBP, 'cwebp'), ...args, '-q', 82, src, '-o', out);
  }
  const got = imageInfo(out);
  if (got[0] !== size[0] || got[1] !== size[1]) throw new Exit(src + ': encoded at (' + got[0] + ', ' + got[1] + '), expected (' + size[0] + ', ' + size[1] + ')');
  return readFileSync(out);
}
