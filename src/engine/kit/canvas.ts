// Canvas 2D pieces: the font stacks, a canvas with its context, the texture of a canvas, letter spacing, word wrapping and text cut to a width.
import * as THREE from 'three';

export const SANS = '"Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif';
export const SANS_LABEL = '"Space Grotesk", "Helvetica Neue", "Segoe UI", Arial, sans-serif';
export const SERIF = 'Georgia, "Times New Roman", serif';
export const MONO = '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export function canvas2d(width = 300, height = 150): CanvasRenderingContext2D {
  const c = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
  if (!c) throw new Error('no 2D canvas');
  return c;
}

export function canvasTexture(canvas: HTMLCanvasElement, { srgb = false, anisotropy = 1 }: { srgb?: boolean; anisotropy?: number } = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

export function spacing(c: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in c) c.letterSpacing = `${px}px`;
}

export function wrapWords(c: CanvasRenderingContext2D, words: readonly string[], width: number, gap = ' '): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    if (c.measureText(line + word).width > width && line) { out.push(line); line = ''; }
    line += word + gap;
  }
  out.push(line);
  return out;
}

export const wrap = (c: CanvasRenderingContext2D, text: string, width: number): string[] => wrapWords(c, text.split(' '), width).map((line) => line.trim());

export function ellipsize(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  while (text.length > 1 && c.measureText(text + '…').width > width) text = text.slice(0, -1);
  return text.trimEnd() + '…';
}
