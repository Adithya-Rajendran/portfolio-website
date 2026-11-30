// The sky's roll and the orrery's three phases: their angles at a time, and the phases whose layers are in.
import { Q, num, uTime } from '../kit/index.ts';
import { reducedMotion } from '../kit/motion.ts';
import type { SceneInfo } from './info.ts';

export const CH_SPEED = (2 * Math.PI) / num('chandperiod', 48);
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
  readonly CH_AT: number[];
  readonly CH0: number;
  chHold: number | null = null;
  chOff = 0;
  chIn = [true, true, true];

  constructor(info: SceneInfo) {
    this.period = Q.has('roll') ? ROLL : (info.spin?.period || 0);
    this.nsky = info.spin?.phases || 0;
    const CH_AT = this.CH_AT = (info.chand?.phases || []).map((d) => d * Math.PI / 180), off = (p: number) => Math.abs(Math.atan2(Math.sin(uTime.value * CH_SPEED - p), Math.cos(uTime.value * CH_SPEED - p)));
    this.CH0 = CH_AT.reduce((best, p, k) => (off(p) < off(CH_AT[best]) ? k : best), 0);
    if (CH_FIXED == null && CH_AT.length === 3 && info.chand?.layered?.some((g) => info.tex_layers?.[`${g}_c`])) this.chHold = CH_AT[this.CH0];
  }

  rollAt(t: number) {
    return Number.isNaN(ROLL_AT) ? (this.period && !still ? t * 2 * Math.PI / this.period : 0) : ROLL_AT * Math.PI / 180;
  }

  skyAt(t: number): [number, number, number] {
    const n = this.nsky, x = ((this.rollAt(t) / (2 * Math.PI)) % 1 + 1) % 1 * n, i = Math.floor(x) % n;
    return [i, (i + 1) % n, x - Math.floor(x)];
  }

  settle(live: PhaseLayers[]) {
    this.chIn = this.CH_AT.map((p, k) => live.every((e) => e.have.has(k)));
    if (this.chHold != null && live.every((e) => e.have.size + e.failed.size === e.n)) { this.chOff = this.chHold - uTime.value * CH_SPEED; this.chHold = null; }
  }

  phi(t: number) {
    return CH_FIXED ?? this.chHold ?? t * CH_SPEED + this.chOff;
  }
}
