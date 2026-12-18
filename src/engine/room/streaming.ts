// Room texture detail preferences and adaptive streaming limits.
export type TextureQuality = 'auto' | 'economy' | 'balanced' | 'ultra';
const storageKey = 'arcadia.quality';
let preference: TextureQuality | undefined;

export function isTextureQuality(value: unknown): value is TextureQuality {
  return value === 'auto' || value === 'economy' || value === 'balanced' || value === 'ultra';
}

export function getTextureQuality(): TextureQuality {
  if (preference) return preference;
  if (typeof window === 'undefined') return 'auto';
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (isTextureQuality(saved)) return preference = saved;
  } catch {}
  return preference = 'auto';
}

export function setTextureQuality(choice: TextureQuality) {
  if (!isTextureQuality(choice) || typeof window === 'undefined') return;
  preference = choice;
  try { window.localStorage.setItem(storageKey, choice); } catch {}
  window.dispatchEvent(new CustomEvent('arcadia:quality', { detail: choice }));
}

export type Detail = 0 | 1 | 2;
const levels = ['economy', 'balanced', 'ultra'] as const;
export type TransferOrigin = 'network' | 'cache' | 'unknown';
type Link = { saveData?: boolean; effectiveType?: string; downlink?: number };
type Hints = { handheld: boolean; maxSize: number; deviceMemory?: number; hardwareConcurrency?: number; connection?: Link };

export function streamHints(maxSize = Infinity): Hints {
  const { connection, deviceMemory, hardwareConcurrency } = navigator as Navigator & Pick<Hints, 'connection' | 'deviceMemory'>;
  return { handheld: document.documentElement.hasAttribute('data-handheld'), maxSize, deviceMemory, hardwareConcurrency, connection };
}

type Transfer = Pick<PerformanceResourceTiming, 'responseStart' | 'responseEnd' | 'transferSize'>;

export function startSmall(connection: Link | undefined, choice: TextureQuality, recent: readonly Transfer[], now: number) {
  if (choice === 'ultra' || choice === 'balanced') return false;
  if (connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '') || (connection?.downlink ?? Infinity) < 4) return true;
  return recent.some(({ responseStart, responseEnd, transferSize }) => {
    const ms = responseEnd - responseStart;
    return responseStart > 0 && now - responseEnd < 10_000 && transferSize >= 96 * 1024 && ms >= 650 && transferSize * .008 / ms < 3;
  });
}

export class StreamingPolicy {
  private automatic: Detail = 0;
  private fast = 0;
  private slow = 0;
  private elapsed = 0;
  private frames = 0;
  private gpuTime = 0;
  private samples = 0;
  private frameMs: number | null = null;
  private gpuMs: number | null = null;
  private transfers = 0;
  private start = 0;
  private bytes = 0;
  private unverifiedBytes = 0;
  private mbps: number | null = null;
  private bandwidth: Detail = 2;
  private possibleCache = false;
  private downlink?: number;
  private network?: string;
  rgba = false;

  constructor(readonly hints: Hints) {}

  begin(now = performance.now()) {
    if (!this.transfers++) this.start = now;
  }

  end(bytes: number, now = performance.now(), origin: TransferOrigin = 'network') {
    if (origin === 'cache') this.possibleCache = true;
    else if (origin === 'unknown') this.unverifiedBytes += bytes;
    else this.bytes += bytes;
    if (--this.transfers) return;
    const elapsed = now - this.start;
    const total = this.bytes || this.unverifiedBytes;
    if (total >= 64 * 1024 && elapsed > 0) {
      const rate = Math.min(150, total * 0.008 / elapsed);
      if (this.bytes || rate < 10) this.measure(rate);
      else this.possibleCache = true;
    }
    this.bytes = this.unverifiedBytes = 0;
  }

  private measure(rate: number) {
    this.possibleCache = false;
    const initial = this.mbps === null;
    this.mbps = this.mbps === null ? rate : 0.6 * this.mbps + 0.4 * rate;
    const low = initial ? 1.5 : this.bandwidth === 0 ? 2 : 1.2;
    const high = initial ? 10 : this.bandwidth === 2 ? 8 : 11;
    this.bandwidth = this.mbps < low ? 0 : this.mbps < high ? 1 : 2;
    this.downlink = this.hints.connection?.downlink;
    this.network = this.hints.connection?.effectiveType;
  }

  frame(dtMs: number, gpuSamples: readonly number[] | null, scale: number, tier: number, excluded: boolean) {
    const link = this.hints.connection;
    if (this.mbps !== null && (link?.downlink !== this.downlink || link?.effectiveType !== this.network)) this.mbps = null;
    if (excluded || !Number.isFinite(dtMs) || dtMs <= 0) return;
    if (dtMs > 1000) {
      this.elapsed = this.frames = this.gpuTime = this.samples = this.fast = this.slow = 0;
      return;
    }
    this.elapsed += dtMs;
    this.frames++;
    if (gpuSamples) for (const ms of gpuSamples) {
      if (Number.isFinite(ms) && ms > 0) { this.gpuTime += ms; this.samples++; }
    }
    if (this.elapsed < 450) return;
    const dt = this.frameMs = this.elapsed / this.frames;
    const gpu = this.gpuMs = this.samples ? this.gpuTime / this.samples : null;
    this.elapsed = this.frames = this.gpuTime = this.samples = 0;
    const smooth = (dt < 21 || (dt < 35 && gpu !== null && gpu < 12)) && (gpu === null || gpu < 15) && scale >= 0.9 && tier === 0;
    const stressed = dt > 40 || (gpu !== null && gpu > 32) || scale < 0.6;
    this.fast = smooth ? Math.min(4, this.fast + 1) : 0;
    this.slow = stressed ? Math.min(2, this.slow + 1) : 0;
    if (this.slow >= 2) this.automatic = 0;
    else if (this.fast >= 4) this.automatic = 2;
    else if (!stressed && (this.automatic === 0 || dt > 26 || (gpu !== null && gpu > 19) || scale < 0.8 || tier !== 0)) this.automatic = 1;
  }

  private ceiling(choice: TextureQuality): Detail {
    const { handheld, deviceMemory, hardwareConcurrency, connection, maxSize } = this.hints;
    if (choice === 'economy' || maxSize < 2048) return 0;
    const limited = !!deviceMemory && deviceMemory <= 2;
    if (this.rgba && (handheld || limited)) return 0;
    const balanced = this.rgba || maxSize < 4096 || limited;
    if (choice !== 'auto') return choice === 'balanced' || balanced ? 1 : 2;
    const type = connection?.effectiveType;
    const speed = connection?.downlink ?? Infinity;
    const bandwidth = this.mbps !== null ? this.bandwidth : speed < 1.5 ? 0 : speed < (this.possibleCache ? 8 : 10) ? 1 : 2;
    if (connection?.saveData || type === 'slow-2g' || type === '2g' || bandwidth === 0) return 0;
    if (balanced || type === '3g' || bandwidth === 1) return 1;
    if ((handheld && (deviceMemory ?? 0) < 6) || (hardwareConcurrency ?? 4) < 4) return 1;
    return 2;
  }

  get target(): Detail {
    const choice = getTextureQuality(), max = this.ceiling(choice);
    return choice === 'auto' && this.automatic < max ? this.automatic : max;
  }

  get assessing() {
    if (getTextureQuality() !== 'auto') return false;
    const max = this.ceiling('auto');
    return (max > 0 && this.frameMs === null && this.frames > 0) || (max === 2 && this.automatic < 2 && this.fast > 0);
  }

  get parallel() {
    const target = this.target;
    const ready = this.mbps === null
      ? !this.possibleCache || getTextureQuality() !== 'auto' || (target === 1 && (this.hints.connection?.downlink ?? 0) >= 5)
      : this.mbps >= 5;
    return !this.slow && (this.frameMs ?? 0) < 26 && target && ready ? 2 : 1;
  }
  get uploadBytes() {
    const target = this.target;
    if (target === 2 && getTextureQuality() === 'ultra' && !this.hints.handheld && (this.hints.deviceMemory ?? 0) >= 8
      && this.frameMs !== null && this.frameMs < 20 && this.gpuMs !== null && this.gpuMs < 18) {
      return (this.fast >= 2 && this.gpuMs < 8 ? 2048 : 1024) * 1024;
    }
    return (this.slow || !target ? 256 : target === 2 && this.fast >= 2 ? 1024 : 512) * 1024;
  }

  state() {
    return { choice: getTextureQuality(), target: levels[this.target], mbps: this.mbps, frameMs: this.frameMs, gpuMs: this.gpuMs };
  }
}
