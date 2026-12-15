// The lamps a mesh can see: the exact cone and box test for each mesh, and the grid of lamps for each cell of the room.
import * as THREE from 'three';
import { Q, SKIP, num, V, B } from '../kit/index.ts';
import type { Lamp } from './info.ts';

export interface LampData { raw: Lamp; pos: THREE.Vector3; dir: THREE.Vector3 | null; cos: number }
export interface LampGrid { K: number; uniforms: Record<string, THREE.IUniform> }
interface GridStats { n: number[]; cells: number; lamps: number; K: number; mean: number; grid: boolean; cell?: number[]; lo?: number[]; lists?: number[][] }

const _box = new THREE.Box3();

export const lampData = (lamps: Lamp[]): LampData[] => lamps.map((l) => ({ raw: l, pos: B(l.pos), dir: l.dir ? B(l.dir).normalize() : null, cos: 'cos' in l ? l.cos : -2 }));

function exactMaxCosAABB(lp: THREE.Vector3, ld: THREE.Vector3, lo: THREE.Vector3, hi: THREE.Vector3) {
  const sx0 = lo.x - lp.x, sx1 = hi.x - lp.x;
  const sy0 = lo.y - lp.y, sy1 = hi.y - lp.y;
  const sz0 = lo.z - lp.z, sz1 = hi.z - lp.z;
  if (sx0 <= 0 && 0 <= sx1 && sy0 <= 0 && 0 <= sy1 && sz0 <= 0 && 0 <= sz1) return 1;
  const maxDot = (ld.x > 0 ? ld.x * sx1 : ld.x * sx0) + (ld.y > 0 ? ld.y * sy1 : ld.y * sy0) + (ld.z > 0 ? ld.z * sz1 : ld.z * sz0);
  if (maxDot <= 0) return -1;
  let t0 = 0, t1 = Infinity;
  const slab = (s0: number, s1: number, d: number) => {
    if (Math.abs(d) < 1e-12) return s0 <= 0 && 0 <= s1;
    const a = s0 / d, b = s1 / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    return t0 <= t1;
  };
  if (slab(sx0, sx1, ld.x) && slab(sy0, sy1, ld.y) && slab(sz0, sz1, ld.z) && t1 > 0) return 1;
  let best = -1;
  const test = (x: number, y: number, z: number) => { const n = Math.hypot(x, y, z); best = Math.max(best, n > 0 ? (x * ld.x + y * ld.y + z * ld.z) / n : 1); };
  for (const x of [sx0, sx1]) for (const y of [sy0, sy1]) for (const z of [sz0, sz1]) test(x, y, z);
  const edge = (c1: number, d1: number, c2: number, d2: number, k0: number, k1: number, dk: number, fn: (t: number) => void) => {
    const A = d1 * c1 + d2 * c2;
    if (A > 1e-12) { const t = dk * (c1 * c1 + c2 * c2) / A; if (t > k0 && t < k1) fn(t); }
  };
  for (const y of [sy0, sy1]) for (const z of [sz0, sz1]) edge(y, ld.y, z, ld.z, sx0, sx1, ld.x, (x) => test(x, y, z));
  for (const x of [sx0, sx1]) for (const z of [sz0, sz1]) edge(x, ld.x, z, ld.z, sy0, sy1, ld.y, (y) => test(x, y, z));
  for (const x of [sx0, sx1]) for (const y of [sy0, sy1]) edge(x, ld.x, y, ld.y, sz0, sz1, ld.z, (z) => test(x, y, z));
  const face0 = (a0: number, a1: number, da: number, b0: number, b1: number, db: number) => {
    const l2 = Math.hypot(da, db);
    if (l2 < 1e-12) return;
    let u0 = 0, u1 = Infinity;
    const s = (v0: number, v1: number, d: number) => { if (Math.abs(d) < 1e-12) return v0 <= 0 && 0 <= v1; const p = v0 / d, q = v1 / d; u0 = Math.max(u0, Math.min(p, q)); u1 = Math.min(u1, Math.max(p, q)); return u0 <= u1; };
    if (s(a0, a1, da) && s(b0, b1, db) && u1 > 0) best = Math.max(best, l2);
  };
  if (sx0 === 0 || sx1 === 0) face0(sy0, sy1, ld.y, sz0, sz1, ld.z);
  if (sy0 === 0 || sy1 === 0) face0(sx0, sx1, ld.x, sz0, sz1, ld.z);
  if (sz0 === 0 || sz1 === 0) face0(sx0, sx1, ld.x, sy0, sy1, ld.y);
  return best;
}

export function lampsForMesh(LAMP_DATA: LampData[], mesh: THREE.Mesh, isFloor: boolean) {
  if (!LAMP_DATA.length) return [];
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  if (mesh.geometry.boundingBox) _box.copy(mesh.geometry.boundingBox);
  _box.applyMatrix4(mesh.matrixWorld);
  const lo = _box.min, hi = _box.max, out: Lamp[] = [];
  for (const l of LAMP_DATA) {
    if (isFloor && lo.y === hi.y && l.pos.y <= lo.y) continue;
    if (!l.dir || l.cos <= 0 || exactMaxCosAABB(l.pos, l.dir, lo, hi) >= l.cos - 1e-4) out.push(l.raw);
  }
  return out;
}

export function buildLampGrid(LAMP_DATA: LampData[], usable: boolean, scene: THREE.Scene, bounds: THREE.Box3): LampGrid | null {
  if (!usable || !LAMP_DATA.length || SKIP.has('lampgrid')) return null;
  const CELL = num('lampcell', 1), lo = bounds.min.clone().subScalar(CELL / 2), size = bounds.max.clone().addScalar(CELL / 2).sub(lo);
  const n = [size.x, size.y, size.z].map((s) => Math.max(1, Math.min(64, Math.ceil(s / CELL))));
  const cell = V(size.x / n[0], size.y / n[1], size.z / n[2]), r = cell.length() / 2 + 0.01, c = V(), v = V(), lists: number[][] = [];
  let K = 0, total = 0;
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) {
    c.set(lo.x + (x + .5) * cell.x, lo.y + (y + .5) * cell.y, lo.z + (z + .5) * cell.z);
    const list: number[] = [];
    LAMP_DATA.forEach((l, i) => {
      if (!l.dir) { list.push(i); return; }
      const d = v.copy(c).sub(l.pos).length();
      if (d <= r || Math.acos(THREE.MathUtils.clamp(v.dot(l.dir) / d, -1, 1)) <= Math.acos(THREE.MathUtils.clamp(l.cos, -1, 1)) + Math.asin(Math.min(1, r / d)) + 1e-3) list.push(i);
    });
    lists.push(list); K = Math.max(K, list.length); total += list.length;
  }
  const stats: GridStats = { n, cells: lists.length, lamps: LAMP_DATA.length, K, mean: total / lists.length, grid: K < LAMP_DATA.length && K <= 8 };
  if (Q.has('debug')) Object.assign(stats, { cell: cell.toArray(), lo: lo.toArray(), lists });
  scene.userData.lampGrid = stats;
  if (!stats.grid) return null;
  const NONE = 255, uniforms: Record<string, THREE.IUniform> = { uGridLo: { value: lo }, uGridInv: { value: V(1 / size.x, 1 / size.y, 1 / size.z) } };
  for (let t = 0; t < Math.ceil(K / 4); t++) {
    const data = new Uint8Array(lists.length * 4).fill(NONE);
    lists.forEach((list, j) => { for (let k = 0; k < 4 && t * 4 + k < list.length; k++) data[j * 4 + k] = list[t * 4 + k]; });
    const tex = new THREE.Data3DTexture(data, n[0], n[1], n[2]);
    tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
    uniforms['tLampGrid' + t] = { value: tex };
  }
  return { K, uniforms };
}
