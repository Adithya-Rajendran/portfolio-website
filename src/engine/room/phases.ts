// Angles, texture indices and loading state for the stabilized Earth display and counter-rotating orrery.
import { Q, num, uTime } from '../kit/index.ts';
import { reducedMotion } from '../kit/motion.ts';
import type { SceneInfo } from './info.ts';

export const CH_SPEED = (2 * Math.PI) / num('chandperiod', 30);
const DRIFT = Math.PI / 60;
const ROLL = num('roll', 0), ROLL_AT = num('rollat', NaN);
export const still = reducedMotion();
export const CH_FIXED = Number.isNaN(num('chand', NaN)) ? null : num('chand', 0) * Math.PI / 180;

export interface PhaseLayers {
  have: Set<number>;
  failed: Set<number>;
  n: number;
}

export class Phases {
  readonly period: number;
  readonly nsky: number;
  readonly skySources: number[];
  readonly stabilized: boolean;
  readonly CH_AT: number[];
  readonly CH0: number;
  chHold: number | null = null;
  chOff = 0;
  chIn = [true, true, true];

  constructor(info: SceneInfo) {
    this.period = Q.has('roll') ? ROLL : (info.spin?.period || 0);
    this.nsky = info.spin?.phases || 0;
    this.stabilized = !Q.has('roll') && Number.isNaN(ROLL_AT) && this.nsky >= 3 && this.nsky * DRIFT < Math.PI * 2;
    this.skySources = this.stabilized ? (!still && this.period ? [0, 1, this.nsky - 1] : [0]) : Array.from({ length: this.nsky }, (_, i) => i);
    const CH_AT = this.CH_AT = (info.chand?.phases || []).map((d) => d * Math.PI / 180), off = (p: number) => Math.abs(Math.atan2(Math.sin(uTime.value * CH_SPEED - p), Math.cos(uTime.value * CH_SPEED - p)));
    this.CH0 = CH_AT.reduce((best, p, k) => (off(p) < off(CH_AT[best]) ? k : best), 0);
    if (CH_FIXED == null && CH_AT.length === 3 && info.chand?.layered?.some((g) => info.tex_layers?.[`${g}_c`])) this.chHold = CH_AT[this.CH0];
  }

  rollAt(t: number) {
    if (!Number.isNaN(ROLL_AT)) return ROLL_AT * Math.PI / 180;
    if (!this.period || still) return 0;
    const angle = t * 2 * Math.PI / this.period;
    return this.stabilized ? DRIFT * Math.sin(angle) : angle;
  }

  skyAt(t: number): [number, number, number] {
    if (this.skySources.length < 2) return [0, 0, 0];
    if (this.stabilized) {
      const phase = this.rollAt(t) * this.nsky / (2 * Math.PI);
      return [0, phase < 0 ? 2 : 1, Math.abs(phase)];
    }
    const n = this.nsky, x = ((this.rollAt(t) / (2 * Math.PI)) % 1 + 1) % 1 * n, i = Math.floor(x) % n;
    return [i, (i + 1) % n, x - Math.floor(x)];
  }

  settle(live: PhaseLayers[]) {
    this.chIn = this.CH_AT.map((p, k) => live.every((e) => e.have.has(k)));
    if (this.chHold != null && live.every((e) => e.have.size + e.failed.size === e.n)) { this.chOff = this.chHold - uTime.value * CH_SPEED; this.chHold = null; }
  }

  phi(t: number) {
    return CH_FIXED ?? (still ? 0 : this.chHold ?? t * CH_SPEED + this.chOff);
  }
}
