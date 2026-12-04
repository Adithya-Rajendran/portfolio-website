// Motion pieces: the visitor's reduced-motion setting and the smoothstep curve.
import * as THREE from 'three';

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const smooth01 = (x: number): number => x * x * (3 - 2 * x);
export const smoothstep = (a: number, b: number, t: number): number => smooth01(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1));
