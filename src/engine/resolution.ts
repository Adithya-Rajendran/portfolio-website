// Resolution limits for the station and its floor reflections.
import type { TextureQuality } from './room/streaming.ts';

export function automaticResolution(query: URLSearchParams) {
  return !['tier', 'msaa', 'scale', 'fx', 'dpr'].some((key) => query.has(key));
}

export function softwareRenderer(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  if (!ext) return false;
  const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  return /swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver/i.test(renderer);
}

interface ScreenLimits { mobile?: boolean; software?: boolean; stressed?: boolean; economy?: 'desktop' | 'handheld' }

export function screenRatio(width: number, height: number, dpr: number, { mobile, software, stressed, economy }: ScreenLimits) {
  const compact = economy === 'handheld';
  const cap = software ? 580_000 : compact ? 720_000 : stressed || economy ? 810_000 : mobile ? 1_048_576 : 8_294_400;
  const ratio = Math.sqrt(cap / Math.max(1, width * height));
  return Math.min(compact ? 1.5 : 2, dpr, ratio);
}

export function samplingLimit(width: number, height: number, edge: number, handheld: boolean, memory?: number, timed = false) {
  const budget = handheld ? 2_097_152 : memory && memory <= 4 ? 4_147_200 : 8_294_400;
  const pixels = Math.max(1, width * height);
  const extra = timed && !handheld && (memory ?? 0) >= 8 ? Math.min(1.25, Math.sqrt(12_960_000 / pixels)) : 1;
  const factor = Math.min(handheld ? 1.4 : 2, Math.max(extra, Math.sqrt(budget / pixels)), edge / Math.max(1, width, height));
  return Math.max(1, Math.floor(factor * 1000) / 1000);
}

export function scaleRange(ratio: number, reduced: number) {
  const span = ratio > 0 ? Math.min(1, reduced / ratio) : 1;
  return { min: Math.round(5000 * span) / 10000, temporalFloor: Math.min(.65, span * .75) };
}

export function canvasRatio(ratio: number, reduced: number, scale: number) {
  return Math.min(ratio, Math.max(reduced, ratio * scale / .65));
}

export function modeKey(room: string, quality: TextureQuality) {
  return quality === 'auto' ? room : room + ':' + quality;
}

export function reflectionRatio(factor: number, tier: number, scale: number, effects: boolean) {
  if (!tier) return factor;
  const peak = Math.min(1, factor * 1.3);
  const mid = Math.min(.54, peak);
  const low = effects ? mid : Math.min(.39, mid);
  if (scale < .65) return low + (mid - low) * Math.max(0, (scale - .5) / .15);
  return mid + (peak - mid) * Math.min(1, (scale - .65) / .2);
}
