// Adaptive quality controller (tier and render scale from GPU timer samples, else frame intervals) and per-room mode storage.

export const STORAGE_PREFIX = 'arcadia:gov:v1:';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function median(values: readonly number[]) {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length & 1 ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;
}

export function storageKey(roomId: string) {
  return `${STORAGE_PREFIX}${roomId}`;
}

export const HELD_MS = 7 * 24 * 3600 * 1000;

export interface GovernorOptions { min?: number; max?: number; target?: number; pinned?: number | null; tierPinned?: boolean; tier?: number; scale?: number | null; hasGpuTimer?: boolean; fxPinned?: boolean }
export interface ResetOptions { tier?: number; scale?: number | null; warm?: number; held?: boolean; heldAt?: number | null; fx?: boolean; fxHeld?: boolean; fxAt?: number | null }
export interface RoomMode { tier: number; scale: number; held?: true; at?: number; fx?: false; fxHeld?: true; fxAt?: number }
export interface SavedRoomMode { tier?: number; scale?: number; held?: boolean; at?: number | null; bake?: unknown; fx?: boolean; fxHeld?: boolean; fxAt?: number | null }
type Storing = Pick<Storage, 'getItem' | 'setItem'>;

export function loadRoomMode(storage: Pick<Storing, 'getItem'> | null | undefined, roomId: string | null | undefined,
  { min = 0.5, max = 1, bake, now = Date.now() }: { min?: number; max?: number; bake?: unknown; now?: number } = {}): RoomMode | null {
  if (!storage || typeof storage.getItem !== 'function' || typeof roomId !== 'string' || !roomId) return null;
  try {
    const raw = storage.getItem(storageKey(roomId));
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !('v' in data) || data.v !== 1) return null;
    const tier = 'tier' in data ? data.tier : undefined, scale = 'scale' in data ? data.scale : undefined, at = 'at' in data ? data.at : undefined;
    if (tier !== 0 && tier !== 1) return null;
    if (typeof scale !== 'number' || !Number.isFinite(scale)) return null;
    if (scale < min || scale > max) return null;
    const held = 'held' in data && data.held === true && typeof at === 'number' && Number.isFinite(at) && at <= now && now - at <= HELD_MS
      && (bake === undefined || ('bake' in data ? data.bake : undefined) === bake);
    const fxAt = 'fxAt' in data ? data.fxAt : undefined;
    const fxOff = 'fx' in data && data.fx === false && typeof fxAt === 'number' && Number.isFinite(fxAt) && fxAt <= now && now - fxAt <= HELD_MS;
    const fx = fxOff ? { fx: false as const, fxAt, ...('fxHeld' in data && data.fxHeld === true && { fxHeld: true as const }) } : {};
    return held ? { tier, scale, held: true, at, ...fx } : { tier: 0, scale };
  } catch {
    return null;
  }
}

export function saveRoomMode(storage: Pick<Storing, 'setItem'> | null | undefined, roomId: string | null | undefined, mode: SavedRoomMode | null | undefined,
  { min = 0.5, max = 1 }: { min?: number; max?: number } = {}): boolean {
  if (!storage || typeof storage.setItem !== 'function' || typeof roomId !== 'string' || !roomId || !mode) return false;
  const tier = mode.tier === 1 ? 1 : mode.tier === 0 ? 0 : null;
  if (tier === null || typeof mode.scale !== 'number' || !Number.isFinite(mode.scale)) return false;
  const scale = Math.round(clamp(mode.scale, min, max) * 10000) / 10000;
  try {
    const held = mode.held === true && Number.isFinite(mode.at) ? { held: true, at: mode.at, ...(mode.bake !== undefined && { bake: mode.bake }) } : {};
    const fx = 'held' in held && mode.fx === false && typeof mode.fxAt === 'number' && Number.isFinite(mode.fxAt) ? { fx: false, fxAt: mode.fxAt, ...(mode.fxHeld === true && { fxHeld: true }) } : {};
    storage.setItem(storageKey(roomId), JSON.stringify({ v: 1, tier, scale, ...held, ...fx }));
    return true;
  } catch {
    return false;
  }
}

export class Governor {
  min: number;
  max: number;
  target: number;
  scalePinned: boolean;
  pinned: boolean;
  tierPinned: boolean;
  tier: number;
  scale: number;
  hasGpuTimer: boolean;
  frameBudget: number;
  gpuSlow: number;
  gpuHoldSlow: number;
  gpuAim: number;
  gpuFast: number;
  gpuRoom: number;
  gpuReach: number;
  slow: number;
  fast: number;
  dtAim: number;
  windowMs: number;
  gpuStaleMs: number;
  dtGraceMs: number;
  fitMs: number;
  gpuUpCoolMs: number;
  tierProbeMs: number;
  tierCost: number;
  cpuFloor: number;
  uploadShare: number;
  dtShare: number;
  baseBackoffMs: number;
  maxBackoffMs: number;
  backoffMs: number;
  downgradeCool: number;
  upgradeCool: number;
  settledMs: number;
  capScale: number | null;
  capMs: number;
  _goodMs: number;
  _sinceUpgrade: number;
  _slowDtStreak: number;
  _slowGpuStreak: number;
  private stalledFrames = 0;
  _dtWins: [number, number][];
  _sinceCap: number;
  _gpuSeen: boolean;
  _sinceGpu: number;
  tierHeld: boolean;
  heldAt: number | null;
  excluded: boolean;
  _startTier: number;
  _recentGpu: number | null;
  _upWins: [number, boolean][];
  _upSpan: number;
  _upMs: number;
  _tierByDt: boolean;
  _tierTried: boolean;
  _tier0Gpu: number | null;
  _lastGpu: number | null;
  _probeMs: number;
  _fitMs = 0;
  _fitMeds: number[] = [];
  _winMs = 0;
  _dtSum = 0;
  _dtCount = 0;
  _hadHitch = false;
  _gpuSamples: number[] = [];
  warm = 0;
  fx = true;
  fxPinned: boolean;
  fxHeld = false;
  fxAt: number | null = null;
  fxCost = 1.12;
  temporalFloor: number | null = null;
  _fxTried = false;
  _fxProbeMs = 0;

  constructor({
    min = 0.5,
    max = 1,
    target = 60,
    pinned = null,
    tierPinned = false,
    tier = 0,
    scale = null,
    hasGpuTimer = false,
    fxPinned = false,
  }: GovernorOptions = {}) {
    this.fxPinned = fxPinned;
    this.min = min;
    this.max = max;
    this.target = target;
    this.scalePinned = pinned != null;
    this.pinned = this.scalePinned;
    this.tierPinned = !!tierPinned;
    this.tier = tier ? 1 : 0;
    this.scale = pinned != null ? pinned : clamp(scale ?? max, min, max);
    this.hasGpuTimer = !!hasGpuTimer;

    this.frameBudget = 1000 / target;
    this.gpuSlow = this.frameBudget * 0.86;
    this.gpuHoldSlow = this.frameBudget * 0.94;
    this.gpuAim = this.frameBudget * 0.66;
    this.gpuFast = this.frameBudget * 0.56;
    this.gpuRoom = this.frameBudget * 0.6;
    this.gpuReach = this.frameBudget * 0.78;
    this.slow = 1000 / (target * 0.86);
    this.fast = 1000 / (target * 0.95);
    this.dtAim = this.frameBudget * 0.80;

    this.windowMs = 250;
    this.gpuStaleMs = 1000;
    this.dtGraceMs = 3000;
    this.fitMs = 1000;
    this.gpuUpCoolMs = 1000;
    this.tierProbeMs = 3000;
    this.tierCost = 1.5;
    this.cpuFloor = 0.75;
    this.uploadShare = 0.5;
    this.dtShare = 0.6;
    this.baseBackoffMs = 28000;
    this.maxBackoffMs = 120000;
    this.backoffMs = this.baseBackoffMs;
    this.downgradeCool = 0;
    this.upgradeCool = 0;
    this.settledMs = 0;
    this.capScale = null;
    this.capMs = 0;
    this._goodMs = 0;
    this._sinceUpgrade = 1e9;
    this._slowDtStreak = 0;
    this._slowGpuStreak = 0;
    this._dtWins = [];
    this._sinceCap = 1e9;
    this._gpuSeen = false;
    this._sinceGpu = 0;
    this.tierHeld = false;
    this.heldAt = null;
    this.excluded = false;
    this._startTier = this.tier;
    this._recentGpu = null;
    this._upWins = [];
    this._upSpan = 0;
    this._upMs = 0;
    this._tierByDt = false;
    this._tierTried = false;
    this._tier0Gpu = null;
    this._lastGpu = null;
    this._probeMs = 0;
    this._resetFit();
    this._resetWindow();
    this.rest(250);
  }

  get allPinned() {
    return this.scalePinned && this.tierPinned;
  }

  get gpuTimed() {
    return this._gpuSeen ? this._sinceGpu < this.gpuStaleMs : this.hasGpuTimer && this.settledMs < this.gpuStaleMs;
  }

  _resetWindow() {
    this._winMs = 0;
    this._dtSum = 0;
    this._dtCount = 0;
    this._hadHitch = false;
    this._gpuSamples = [];
  }

  _resetFit() {
    this._fitMs = 0;
    this._fitMeds = [];
  }

  rest(ms: number) {
    this.warm = Math.max(0, ms);
    this.stalledFrames = 0;
    this.excluded = false;
    this._slowDtStreak = 0;
    this._slowGpuStreak = 0;
    this._dtWins = [];
    this._upWins = [];
    this._upMs = this._upSpan = 0;
    this._probeMs = 0;
    this._fxProbeMs = 0;
    this._resetFit();
    this._resetWindow();
  }

  reset({ tier = 0, scale = this.max, warm = 250, held = false, heldAt = null, fx = true, fxHeld = false, fxAt = null }: ResetOptions = {}) {
    if (!this.fxPinned) this.fx = fx;
    this.fxHeld = !this.fx && fxHeld;
    this.fxAt = this.fx ? null : fxAt;
    this._fxTried = false;
    this._fxProbeMs = 0;
    if (!this.tierPinned) this.tier = tier ? 1 : 0;
    if (!this.scalePinned) this.scale = clamp(scale ?? this.max, this.min, this.max);
    this.downgradeCool = 0;
    this.backoffMs = this.baseBackoffMs;
    const restoredBelowMax = (!this.scalePinned && this.scale < this.max) || (!this.tierPinned && this.tier > 0);
    this.upgradeCool = restoredBelowMax ? (this.hasGpuTimer ? this.gpuUpCoolMs : this.backoffMs) : 0;
    this.capScale = null;
    this.capMs = 0;
    this._sinceCap = 1e9;
    this.tierHeld = !!held;
    this.heldAt = held ? heldAt : null;
    this._startTier = this.tier;
    this._recentGpu = null;
    this._tierByDt = false;
    this._tierTried = false;
    this._tier0Gpu = null;
    this._lastGpu = null;
    this._goodMs = 0;
    this._sinceUpgrade = 1e9;
    this._sinceGpu = 0;
    this.settledMs = 0;
    this.rest(warm);
  }

  savedMode(now: number): RoomMode {
    const tier = this.tierHeld ? this.tier : Math.min(this.tier, this._startTier);
    if (!this.tierHeld || tier !== 1) return { tier, scale: this.scale };
    let fx = {};
    if (!this.fx && !this.fxPinned) {
      this.fxAt ??= now;
      fx = { fx: false, fxAt: this.fxAt, ...(this.fxHeld && { fxHeld: true }) };
    }
    this.heldAt ??= now;
    return { tier, scale: this.scale, held: true, at: this.heldAt, ...fx };
  }

  _uploadSkip(dtMs: number, upload: boolean) {
    const ms = Math.min(dtMs, 1000);
    this._upWins.push([ms, upload]);
    this._upSpan += ms;
    if (upload) this._upMs += ms;
    while (this._upWins.length > 1 && this._upSpan - this._upWins[0][0] >= this.dtGraceMs) {
      const first = this._upWins.shift();
      if (!first) break;
      const [m, u] = first;
      this._upSpan -= m;
      if (u) this._upMs -= m;
    }
    return upload && this._upMs <= Math.max(this._upSpan, this.dtGraceMs) * this.uploadShare;
  }

  _changed(cool: number) {
    this.stalledFrames = 0;
    this.downgradeCool = 50;
    this.upgradeCool = cool;
    this._goodMs = 0;
    this._slowGpuStreak = 0;
    this._dtWins = [];
    this._probeMs = 0;
    this._resetFit();
    return true;
  }

  private dropTier(hold: boolean, gpu: number | null) {
    this.tier = 1;
    if (hold || this._tierByDt || this._tierTried) {
      this.tierHeld = true;
      this.heldAt = null;
    } else {
      this._tierByDt = true;
      this._tier0Gpu = gpu;
    }
    this.capScale = null;
    this.capMs = 0;
  }

  private stopEffects() {
    this.fx = false;
    this.fxAt = null;
    if (this._fxTried) this.fxHeld = true;
  }

  private stalled(dtMs: number, gpuSamples: number | readonly unknown[] | null) {
    if (this.excluded || dtMs < Math.max(200, this.frameBudget * 4)) {
      this.stalledFrames = 0;
      return false;
    }
    const samples = typeof gpuSamples === 'number' ? [gpuSamples] : gpuSamples;
    if (Array.isArray(samples) && samples.some(ms => typeof ms === 'number' && ms > 0 && ms < this.gpuAim)) {
      this.stalledFrames = 0;
      return false;
    }
    if (++this.stalledFrames < 3) return false;
    this.stalledFrames = 0;
    if (this.tier === 0 && !this.tierPinned) this.dropTier(false, null);
    else if (this.tier === 1 && this.fx && !this.fxPinned) this.stopEffects();
    else if (this.scalePinned || this.scale <= this.min) return false;
    if (!this.scalePinned) this.scale = this.min;
    this.rest(0);
    return this._changed(this.gpuTimed ? this.gpuUpCoolMs : this.backoffMs);
  }

  update(dtMs: number, gpuSamples: number | readonly unknown[] | null = null, upload = false) {
    if (!Number.isFinite(dtMs) || dtMs < 0) { this.stalledFrames = 0; return false; }
    const skip = this.excluded = this._uploadSkip(dtMs, upload);
    if (this.allPinned) return false;
    if (this.stalled(dtMs, gpuSamples)) return true;
    if (dtMs > 1000) {
      this._slowDtStreak = 0;
      this._slowGpuStreak = 0;
      this._dtWins = [];
      this._resetFit();
      this._resetWindow();
      return false;
    }
    if (this.warm > 0) {
      this.warm = Math.max(0, this.warm - dtMs);
      return false;
    }

    this.settledMs += dtMs;
    if (this.upgradeCool > 0) this.upgradeCool = Math.max(0, this.upgradeCool - dtMs);
    if (this._sinceUpgrade < 1e9) this._sinceUpgrade += dtMs;
    if (this.capMs > 0) {
      this.capMs = Math.max(0, this.capMs - dtMs);
      if (this.capMs <= 0) {
        this.capScale = null;
        this._sinceCap = 0;
      }
    } else if (this._sinceCap < 1e9) this._sinceCap += dtMs;

    if (this.downgradeCool > 0) {
      this.downgradeCool = Math.max(0, this.downgradeCool - dtMs);
      if (this.downgradeCool > 0) return false;
      this._resetWindow();
      return false;
    }

    if (!skip) {
      this._winMs += dtMs;
      this._dtSum += dtMs;
      this._dtCount++;
      if (dtMs > 150) this._hadHitch = true;
    }

    if (typeof gpuSamples === 'number') {
      if (Number.isFinite(gpuSamples) && gpuSamples > 0 && gpuSamples < 2000) this._gpuSamples.push(gpuSamples);
    } else if (Array.isArray(gpuSamples)) {
      for (const g of gpuSamples) {
        if (typeof g === 'number' && Number.isFinite(g) && g > 0 && g < 2000) this._gpuSamples.push(g);
      }
    }

    if (this._winMs < this.windowMs || this._dtCount < 3) return false;

    const winMs = this._winMs;
    const dtAvg = this._dtSum / this._dtCount;
    const hadHitch = this._hadHitch;
    const gpuMed = this._gpuSamples.length >= 2 ? median(this._gpuSamples) : null;
    this._resetWindow();

    if (gpuMed !== null) {
      this._gpuSeen = true;
      this._sinceGpu = 0;
      this._recentGpu = gpuMed;
      this._lastGpu = this.tier === 0 && this.scale >= this.max ? gpuMed : null;
    } else {
      this._sinceGpu += winMs;
    }
    const gpuTimed = this.gpuTimed;

    const settled = this.settledMs >= 4900;
    const dtDecayMs = settled ? 2500 : 5000;
    if (dtAvg > this.slow) this._slowDtStreak += 1;
    else this._slowDtStreak = Math.max(0, this._slowDtStreak - winMs / dtDecayMs);
    this._dtWins.push([winMs, dtAvg]);
    let spanMs = 0;
    for (const [ms] of this._dtWins) spanMs += ms;
    while (this._dtWins.length > 1 && spanMs - this._dtWins[0][0] >= this.dtGraceMs) {
      const first = this._dtWins.shift();
      if (!first) break;
      spanMs -= first[0];
    }
    let slowMs = 0, stalledMs = 0;
    for (const [ms, avg] of this._dtWins) {
      if (avg > this.slow) slowMs += ms;
      if (avg > this.frameBudget * 1.65) stalledMs += ms;
    }

    const sustainedDtOver = gpuTimed
      ? settled && spanMs >= this.dtGraceMs && slowMs >= spanMs * this.dtShare
      : (hadHitch || settled) ? this._slowDtStreak >= 1.5 : dtAvg > this.slow;
    const gpuLimit = settled ? this.gpuHoldSlow : this.gpuSlow;
    if (gpuMed !== null && gpuMed > gpuLimit) this._slowGpuStreak++;
    else this._slowGpuStreak = 0;
    const gpuOver = gpuMed !== null && this._slowGpuStreak >= 2;
    const overloaded = gpuOver || sustainedDtOver;

    if (overloaded) {
      const effectiveMs = gpuOver ? gpuMed : dtAvg;
      const aimMs = gpuOver ? this.gpuAim : this.dtAim;
      const fixedMs = this.frameBudget * 0.25;
      const factor = clamp(Math.sqrt(Math.max(0.1, (aimMs - fixedMs) / Math.max(1, effectiveMs - fixedMs))), 0.45, 0.88);
      let nextScale = Math.max(this.min, this.scale * factor);
      if (nextScale - this.min < 0.05) nextScale = this.min;
      const spare = !gpuOver && gpuTimed && this._recentGpu !== null && this._recentGpu < this.gpuAim;
      const keepPixels = spare && (this.tier === 0 && !this.tierPinned || stalledMs < spanMs * this.dtShare);
      if (spare) nextScale = Math.max(nextScale, Math.min(this.scale, this.cpuFloor));
      nextScale = clamp(Math.round(nextScale * 1000) / 1000, this.min, this.max);

      const floor = clamp(this.temporalFloor ?? .75, this.min, this.max);
      const ease = this.temporalFloor !== null && !this.scalePinned && this.fx && this.scale > floor;
      const fit = nextScale;
      if (ease) nextScale = Math.max(nextScale, floor);
      const overScale = this.scale;
      const recent = this._sinceUpgrade < 60000;
      let changed = false;
      let droppedTierOnly = false;
      if (!this.scalePinned && this.scale > 1) {
        this.scale = Math.max(1, nextScale);
        changed = true;
      } else if (this.tier === 0 && !this.tierPinned && (nextScale < 0.85 || this.scalePinned || keepPixels)) {
        this.dropTier(gpuOver && settled, gpuTimed ? this._lastGpu : null);
        if (!this.scalePinned) {
          if (gpuOver) {
            const estimate = Math.max(floor, Math.round(fit * Math.sqrt(this.tierCost) * 1000) / 1000);
            this.scale = ease ? Math.min(overScale, estimate) : this.max;
            droppedTierOnly = this.scale === this.max;
          } else if (!keepPixels) {
            this.scale = Math.min(this.scale, nextScale);
          }
        }
        changed = true;
      } else if (this.tier === 1 && this.fx && !this.fxPinned && (this.scale <= this.min + 1e-4 || this.scalePinned || nextScale < floor - 1e-4)) {
        this.stopEffects();
        changed = true;
      } else if (!keepPixels && !this.scalePinned && nextScale < this.scale - 1e-4) {
        this.scale = nextScale;
        changed = true;
      }

      if (changed) {
        if (recent) this.backoffMs = Math.min(this.maxBackoffMs, this.backoffMs * 2);
        if (gpuOver && recent && !droppedTierOnly) {
          this.capMs = this.capScale !== null || this.backoffMs >= this.maxBackoffMs ? Infinity : this.backoffMs;
          this.capScale = this.capScale === null ? overScale : Math.min(this.capScale, overScale);
        }
        const cool = spare && this.scale < overScale ? this.tierProbeMs * 2 : this.gpuUpCoolMs;
        this._changed(gpuOver || gpuTimed ? cool : this.backoffMs);
        this._slowDtStreak = droppedTierOnly && !gpuOver ? 1 : 0;
        return true;
      }
      return false;
    }

    if (gpuTimed) return this._gpuUpgrade(winMs, gpuMed, hadHitch || dtAvg > (this._tierByDt && this.scale >= this.max ? this.fast : this.slow));

    const hasHeadroom = gpuMed !== null
      ? (gpuMed < this.gpuFast && dtAvg < this.fast && !hadHitch)
      : (dtAvg < this.fast && !hadHitch);

    if (hasHeadroom) {
      this._goodMs += winMs;
      if (this._goodMs >= 60000) this.backoffMs = this.baseBackoffMs;
      if (this.upgradeCool <= 0 && !this.scalePinned && this.scale < this.max) {
        let nextScale = Math.min(this.max, this.scale * 1.07);
        if (this.max - nextScale < 0.015) nextScale = this.max;
        nextScale = clamp(Math.round(nextScale * 1000) / 1000, this.min, this.max);
        if (nextScale > this.scale + 1e-4) {
          this.scale = nextScale;
          this.upgradeCool = 2000;
          this._sinceUpgrade = 0;
          return true;
        }
      }
    }

    return false;
  }

  _gpuUpgrade(winMs: number, gpuMed: number | null, slowFrames: boolean) {
    if (gpuMed === null || slowFrames) {
      this._resetFit();
      this._probeMs = 0;
      return false;
    }
    if (gpuMed < this.gpuRoom && this.capScale === null && this._sinceCap >= this.backoffMs) {
      this._goodMs += winMs;
      if (this._goodMs >= 60000) this.backoffMs = this.baseBackoffMs;
    }
    this._fitMs += winMs;
    this._fitMeds.push(gpuMed);
    if (this._fitMs < this.fitMs) return false;
    const g = median(this._fitMeds);
    this._resetFit();
    if (this.upgradeCool > 0) {
      this._probeMs = 0;
      return false;
    }

    if (!this.scalePinned && this.scale < this.max && g < this.gpuRoom) {
      let limit = this.max;
      if (this.capScale !== null) limit = Math.min(limit, this.capScale * 0.97);
      const fixedMs = this.frameBudget * 0.25;
      const grow = Math.min((this.gpuAim - fixedMs) / Math.max(0.5, g - fixedMs), this.gpuReach / g);
      let nextScale = Math.min(limit, this.scale * Math.sqrt(Math.max(1, grow)));
      if (limit === this.max && this.max - nextScale < 0.015) nextScale = this.max;
      nextScale = Math.floor(nextScale * 1000) / 1000;
      if (nextScale > this.scale + 0.01 || (nextScale === this.max && nextScale > this.scale)) {
        this.scale = nextScale;
        this._sinceUpgrade = 0;
        this._fxProbeMs = 0;
        return this._changed(this.gpuUpCoolMs);
      }
    }

    if (!this.fx) {
      if (this.fxPinned || this.fxHeld || g * this.fxCost >= this.gpuFast) { this._fxProbeMs = 0; return false; }
      this._fxProbeMs += this.fitMs;
      if (this._fxProbeMs < this.tierProbeMs) return false;
      this.fx = true;
      this.fxAt = null;
      this._fxTried = true;
      this._fxProbeMs = 0;
      return this._changed(this.gpuUpCoolMs);
    }

    if (this.tier === 1 && !this.tierPinned && !this.tierHeld && this.scale >= this.max && (this.fx || this.fxPinned)
      && (this._tier0Gpu !== null ? this._tier0Gpu < this.gpuSlow : g * this.tierCost < this.gpuFast)) {
      this._probeMs += this.fitMs;
      if (this._probeMs >= this.tierProbeMs) {
        this.tier = 0;
        this._tierTried = true;
        this._sinceUpgrade = 0;
        return this._changed(this.gpuUpCoolMs);
      }
    } else this._probeMs = 0;
    return false;
  }
}
