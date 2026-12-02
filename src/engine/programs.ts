// ProgramLibrary: the compiled shader programs kept across room changes, each held by one retired material, up to a cap.
import * as THREE from 'three';

export const PROGRAM_CAP = 192;

type Kept = { material: THREE.Material; keys: string[]; used: number };
type Owner = { properties: { get(object: object): unknown } };

const stateOf = (owner: Owner, material: THREE.Material): Record<string, unknown> => {
  const state = owner.properties.get(material);
  return typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : {};
};

const HOOKS = ['onBeforeCompile', 'customProgramCacheKey', 'onBeforeRender', 'onBuild'];
const STATE = ['environment', 'envMap', 'fog'];
const PMREM = ['_blurMaterial', '_ggxMaterial', '_cubemapMaterial', '_equirectMaterial'];

const keysOf = (owner: Owner, material: THREE.Material): string[] => {
  const programs = stateOf(owner, material).programs;
  return programs instanceof Map ? [...programs.keys()].filter((k): k is string => typeof k === 'string') : [];
};

function strip(owner: Owner, material: THREE.Material) {
  for (const key of Object.keys(material)) if (Reflect.get(material, key) instanceof THREE.Texture) Reflect.set(material, key, null);
  material.userData = { retired: true };
  for (const key of HOOKS) if (Object.hasOwn(material, key)) Reflect.deleteProperty(material, key);
  const state = stateOf(owner, material), uniforms = state.uniforms;
  if ('uniforms' in material) { const none = {}; Reflect.set(material, 'uniforms', none); if ('uniforms' in state) state.uniforms = none; }
  else if (typeof uniforms === 'object' && uniforms !== null) {
    for (const [key, u] of Object.entries(uniforms)) if (typeof u === 'object' && u !== null && Reflect.get(u, 'value') instanceof THREE.Texture) Reflect.set(uniforms, key, { value: null });
  }
  for (const key of STATE) if (key in state) state[key] = null;
}

export class ProgramLibrary {
  private byKey = new Map<string, Kept>();
  private held = new Set<THREE.Material>();
  private clock = 0;

  constructor(private owner: Owner, readonly cap = PROGRAM_CAP) {}

  get size() { return this.byKey.size; }

  holds(material: THREE.Material) { return this.held.has(material); }

  adopt(scene: THREE.Object3D, strict = false) {
    const now = ++this.clock, seen = new Set<THREE.Material>();
    scene.traverse((o) => {
      const material: unknown = Reflect.get(o, 'material');
      for (const m of Array.isArray(material) ? material : [material]) {
        if (!(m instanceof THREE.Material) || seen.has(m)) continue;
        seen.add(m);
        if (strict && this.held.has(m)) throw new Error(`a retired material is in a live scene: ${m.type} on ${o.name || o.type}`);
        for (const k of keysOf(this.owner, m)) { const kept = this.byKey.get(k); if (kept) kept.used = now; }
      }
    });
  }

  retire(material: THREE.Material) {
    if (this.held.has(material)) return;
    const keys = keysOf(this.owner, material);
    const now = ++this.clock, fresh = keys.filter((k) => !this.byKey.has(k));
    for (const k of keys) { const kept = this.byKey.get(k); if (kept) kept.used = now; }
    if (!fresh.length) { material.dispose(); return; }
    strip(this.owner, material);
    const kept = { material, keys: fresh, used: now };
    for (const k of fresh) this.byKey.set(k, kept);
    this.held.add(material);
    this.trim();
  }

  private trim() {
    while (this.byKey.size > this.cap) {
      let old: Kept | null = null;
      for (const kept of this.byKey.values()) if (!old || kept.used < old.used) old = kept;
      if (!old) return;
      this.drop(old);
    }
  }

  private drop(kept: Kept) {
    for (const k of kept.keys) if (this.byKey.get(k) === kept) this.byKey.delete(k);
    this.held.delete(kept.material);
    kept.material.dispose();
  }

  retirePmrem(pmrem: THREE.PMREMGenerator) {
    for (const key of PMREM) {
      const material: unknown = Reflect.get(pmrem, key);
      if (material instanceof THREE.Material) { this.retire(material); Reflect.set(pmrem, key, null); }
    }
    pmrem.dispose();
  }

  dispose() {
    for (const material of this.held) material.dispose();
    this.held.clear(); this.byKey.clear();
  }
}

const libraries = new WeakMap<object, ProgramLibrary>();

export function programsOf(renderer: THREE.WebGLRenderer): ProgramLibrary {
  let library = libraries.get(renderer);
  if (!library) { library = new ProgramLibrary(renderer); libraries.set(renderer, library); }
  return library;
}
