// The room's textures: KTX2 requests, the head and tail halves, the streamed layers and the order of what loads after the cover.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { DEV } from '../dev.js';
import { B, num, uTime } from '../kit/index.ts';
import { smallKTX2 } from '../ktx2small.js';
import { CH_FIXED, type Phases } from './phases.ts';
import type { SceneInfo } from './info.ts';
import { UploadQueue, bands, type Staged, type Step } from './uploads.ts';

export type TexUniform = THREE.IUniform<THREE.Texture | null>;
type Levels = THREE.CompressedTextureMipmap['data'][];
interface LayerState { name: string; n: number; have: Set<number>; failed: Set<number>; whole: boolean; parts?: (Levels | undefined)[] | null }
interface TexEntry { u: TexUniform; aniso: number; panorama: boolean; dead?: boolean; split?: boolean; full?: boolean; head?: ArrayBuffer | null; rank?: number; layer?: LayerState; store?: THREE.CompressedTexture | null; cut?: number }
type LayerEntry = TexEntry & { layer: LayerState };
type Job = { entry: TexEntry; tail: string; rank?: number } | { entry: LayerEntry; k: number; rank?: number };
type Cover = { first: [number, number, number] | null; at: [number, number, number]; rechosen: number; ok: boolean };

const UPLOAD_BYTES = num('uploadkb', 1024) * 1024, TEXTURE_2D = 0x0de1, TEXTURE_2D_ARRAY = 0x8c1a;
const BLOCKS = new Set<number>([THREE.RGBA_ASTC_4x4_Format, THREE.RGBA_BPTC_Format, THREE.RGBA_ETC2_EAC_Format, THREE.RGB_ETC2_Format, THREE.RGB_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT3_Format, THREE.RGBA_S3TC_DXT5_Format]);

let ktx2: KTX2Loader | undefined;

export const why = (e: unknown): unknown => (typeof e === 'object' && e !== null && 'message' in e ? e.message : undefined) ?? e;

const drop = (m: THREE.CompressedTextureMipmap) => { Reflect.set(m, 'data', null); };

function saveData() {
  const c: unknown = Reflect.get(navigator, 'connection');
  return typeof c === 'object' && c !== null && 'saveData' in c && !!c.saveData;
}

export function startKTX2(renderer: THREE.WebGLRenderer) {
  ktx2 ??= new KTX2Loader().setTranscoderPath('vendor/basis/').setWorkerLimit(Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1))).detectSupport(renderer); void ktx2.init();
  return ktx2;
}

export function predictTextures(info: SceneInfo, live: boolean) {
  const list: [string, number, boolean][] = [];
  for (const g of info.groups || []) list.push([g, g.startsWith('floor') ? 2 : 4, false]);
  if (info.chand?.phases?.length === 3) {
    for (const g of info.chand.layered || []) list.push([`${g}_c`, 1, false]);
  }
  for (const g of info.spin?.layered || []) list.push([`${g}_a`, 4, false], [`${g}_s`, 1, false]);
  if (live) {
    for (const g of info.finish?.groups || []) {
      if (!g.startsWith('floor')) list.push([`${g}_f`, 2, false]);
    }
  }
  if (info.portal) list.push(['backdrop', 4, false]);
  if (info.probe) list.push(['probe_c', 1, true]);
  return list;
}

export class RoomTextures {
  readonly pending: Promise<void>[] = [];
  readonly cache = new Map<string, TexEntry>();
  readonly predicted = new Set<string>();
  readonly used = new Set<string>();
  readonly later: Job[] = [];
  readonly skyLayers: LayerEntry[] = [];
  readonly chandLayers: LayerEntry[] = [];
  readonly abort = new AbortController();
  readonly staged = new UploadQueue();
  readonly staging = new Set<string>();
  readonly save = saveData();
  error: Error | undefined;
  firstSky: [number, number, number] | null = null;
  coverSky: Cover | null = null;
  rechosen = 0;
  disposed = false;
  reserving = false;
  streaming = false;
  updates = 0;
  frames = 0;
  streamedAt = 0;
  uploads = 0;
  running = 0;
  arrived = 0;

  constructor(readonly id: string, readonly base: string, readonly info: SceneInfo, readonly loader: KTX2Loader, readonly renderer: THREE.WebGLRenderer,
    readonly camera: THREE.PerspectiveCamera, readonly maxAniso: number, readonly onProgress: (fraction: number) => void, readonly phases: Phases) {}

  url(file: string) { return `${this.base}/tex/${file}.ktx2?v=${this.info.v || 0}`; }

  got() { this.onProgress(++this.arrived / this.pending.length); }

  fail(file: string, e: unknown) { this.error ??= new Error(`Cannot load ${this.id}/${file}.ktx2: ${why(e)}`, { cause: e }); }

  async fetchBytes(file: string) {
    for (let tries = 0; ; tries++) {
      try {
        const r = await fetch(this.url(file), { signal: this.abort.signal });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const buf = await r.arrayBuffer();
        if (this.disposed) throw new Error('the room was left');
        return buf;
      } catch (e) {
        if (this.disposed || tries >= 3) throw e;
        await new Promise((ok) => setTimeout(ok, 500 * 2 ** tries));
      }
    }
  }

  parse(buf: ArrayBuffer) { return new Promise<THREE.CompressedTexture>((ok, no) => this.loader.parse(buf, ok, no)); }

  async loadLayer(file: string) { return this.parse(await this.fetchBytes(file)); }

  put(entry: TexEntry, t: THREE.CompressedTexture) {
    if (this.disposed || entry.dead) return t.dispose();
    if (entry.panorama) t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = Math.min(entry.aniso, this.maxAniso);
    t.onUpdate = () => { for (const m of t.mipmaps) drop(m); };
    const old = entry.u.value; entry.u.value = t;
    this.renderer.initTexture(t); this.uploads++; old?.dispose();
  }

  glFormat(t: THREE.Texture) {
    const format: number = t.format;
    if (!BLOCKS.has(format)) return null;
    const f = new THREE.WebGLUtils(this.renderer.getContext(), this.renderer.extensions).convert(t.format, t.colorSpace);
    return typeof f === 'number' ? f : null;
  }

  handle(t: THREE.Texture): WebGLTexture | null {
    const state: unknown = this.renderer.properties.get(t);
    const h: unknown = typeof state === 'object' && state !== null ? Reflect.get(state, '__webglTexture') : null;
    return h instanceof WebGLTexture ? h : null;
  }

  rows(target: number, tex: WebGLTexture, level: number, { width, height, data }: { width: number; height: number; data: ArrayBufferView }, format: number, z = -1): Step[] {
    const gl = this.renderer.getContext(), bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    return bands(height, data.byteLength, this.staged.budget).map(({ y, rows: h, from, to }): Step => {
      const part = bytes.subarray(from, to);
      return { bytes: part.byteLength, run: () => {
        if (!('compressedTexSubImage3D' in gl)) return;
        this.renderer.state.bindTexture(target, tex);
        if (z < 0) gl.compressedTexSubImage2D(target, level, 0, y, width, h, format, part);
        else gl.compressedTexSubImage3D(target, level, 0, y, z, width, h, 1, format, part);
      } };
    });
  }

  reserve(entry: TexEntry, small: THREE.CompressedTexture, head: ArrayBuffer, cut: number) {
    const format = this.glFormat(small), gl = this.renderer.getContext(), dv = new DataView(head);
    if (format === null || cut < 1 || head.byteLength < 44 || !('compressedTexSubImage3D' in gl)) return;
    const W = dv.getUint32(20, true), H = Math.max(1, dv.getUint32(24, true)), n = dv.getUint32(40, true), m0 = small.mipmaps[0];
    const per = m0.data.byteLength / (Math.ceil(m0.width / 4) * Math.ceil(m0.height / 4));
    if (n !== small.mipmaps.length + cut || !Number.isInteger(per) || (W >> cut) !== m0.width) return;
    const t = new THREE.CompressedTexture(Array.from({ length: n }, (_, i) => ({ width: Math.max(1, W >> i), height: Math.max(1, H >> i), data: new Uint8Array(0) })), W, H, small.format, small.type);
    Object.assign(t, { minFilter: small.minFilter, magFilter: small.magFilter, colorSpace: small.colorSpace, premultiplyAlpha: small.premultiplyAlpha, generateMipmaps: false, anisotropy: Math.min(entry.aniso, this.maxAniso) });
    if (entry.panorama) t.wrapS = THREE.RepeatWrapping;
    t.source.dataReady = false; t.needsUpdate = true;
    this.renderer.initTexture(t);
    const tex = this.handle(t);
    if (!tex) { t.dispose(); return; }
    this.renderer.state.bindTexture(TEXTURE_2D, tex);
    for (let i = 0; i < cut; i++) gl.compressedTexSubImage2D(TEXTURE_2D, i, 0, 0, Math.min(4, Math.max(1, W >> i)), Math.min(4, Math.max(1, H >> i)), format, new Uint8Array(per));
    small.mipmaps.forEach((m, j) => { gl.compressedTexSubImage2D(TEXTURE_2D, cut + j, 0, 0, m.width, m.height, format, m.data); });
    entry.store = t; entry.cut = cut;
  }

  unreserve(entry: TexEntry) { entry.store?.dispose(); entry.store = null; }

  paced() { return Number.isFinite(this.staged.budget) && this.frames > this.streamedAt; }

  queue(s: Staged) {
    if (this.paced()) { this.staged.add(s); return; }
    for (const step of s.steps) step.run();
    s.done();
  }

  place(entry: TexEntry, t: THREE.CompressedTexture) {
    const format = this.glFormat(t);
    if (format === null || this.disposed || entry.dead) { this.unreserve(entry); this.put(entry, t); return Promise.resolve(); }
    const store = entry.store, cut = entry.cut ?? 0, held = store ? this.handle(store) : null;
    if (store && held && store.format === t.format && store.image.width === t.image.width && store.image.height === t.image.height && store.mipmaps.length === t.mipmaps.length) {
      const steps = t.mipmaps.slice(0, cut).flatMap((l, i) => this.rows(TEXTURE_2D, held, i, l, format));
      for (const m of t.mipmaps) drop(m);
      return new Promise<void>((ok) => {
        this.queue({ steps, dead: () => !!entry.dead, drop: () => { this.unreserve(entry); ok(); },
          done: () => { const old = entry.u.value; entry.u.value = store; entry.store = null; entry.full = true; this.uploads++; old?.dispose(); ok(); } });
      });
    }
    this.unreserve(entry);
    if (!this.paced()) { this.put(entry, t); return Promise.resolve(); }
    if (entry.panorama) t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = Math.min(entry.aniso, this.maxAniso);
    const levels = t.mipmaps.map(({ width, height, data }) => ({ width, height, data }));
    t.source.dataReady = false;
    this.renderer.initTexture(t);
    for (const m of t.mipmaps) drop(m);
    const tex = this.handle(t);
    if (!tex) { t.dispose(); return Promise.reject(new Error('the texture has no storage')); }
    return new Promise<void>((ok) => {
      this.staged.add({ steps: levels.flatMap((l, i) => this.rows(TEXTURE_2D, tex, i, l, format)), dead: () => !!entry.dead, drop: () => { t.dispose(); ok(); },
        done: () => { const old = entry.u.value; entry.u.value = t; entry.full = true; this.uploads++; old?.dispose(); ok(); } });
    });
  }

  placeLayer(entry: LayerEntry, k: number, lt: THREE.CompressedTexture) {
    const t = entry.u.value, layer = entry.layer, key = layer.name + k;
    const format = this.paced() && t instanceof THREE.CompressedArrayTexture && !layer.whole ? this.glFormat(lt) : null, tex = format !== null && t ? this.handle(t) : null;
    if (format === null || !tex || this.disposed || entry.dead) { this.putLayer(entry, k, lt); return Promise.resolve(); }
    if (layer.have.has(k) || this.staging.has(key)) return Promise.resolve();
    this.staging.add(key);
    const steps = lt.mipmaps.flatMap((m, i) => this.rows(TEXTURE_2D_ARRAY, tex, i, m, format, k));
    return new Promise<void>((ok) => {
      this.staged.add({ steps, dead: () => !!entry.dead, drop: () => { this.staging.delete(key); ok(); },
        done: () => {
          this.staging.delete(key); layer.have.add(k); this.uploads++;
          if (layer.have.size + layer.failed.size === layer.n) layer.parts = null;
          this.settle(); ok();
        } });
    });
  }

  requestSplit(name: string, entry: TexEntry, cut: number) {
    entry.split = true;
    this.pending.push(this.fetchBytes(`${name}.head`).then(async (head) => {
      const small = await this.parse(smallKTX2(head, cut));
      if (this.reserving && !this.save && !this.disposed && !entry.dead) this.reserve(entry, small, head, cut);
      this.put(entry, small);
      if (!this.save) { entry.head = head; this.later.push({ entry, tail: name }); }
    }).catch((e: unknown) => { this.fail(`${name}.head`, e); }).then(() => this.got()));
  }

  async loadWhole(entry: TexEntry, name: string) {
    const tail = await this.fetchBytes(`${name}.tail`), head = entry.head;
    if (!head) throw new Error(`${name}: the head is gone`);
    const whole = new Uint8Array(head.byteLength + tail.byteLength);
    whole.set(new Uint8Array(head)); whole.set(new Uint8Array(tail), head.byteLength); entry.head = null;
    return this.parse(whole.buffer);
  }

  request(name: string, aniso = 4, panorama = false): TexUniform {
    const hit = this.cache.get(name);
    if (hit) return this.recheck(name, hit, aniso, panorama);
    const entry: TexEntry = { u: { value: null }, aniso, panorama };
    this.cache.set(name, entry);
    const layers = this.info.tex_layers?.[name], split = this.info.tex_split;
    if (layers) { this.requestLayers(name, entry, layers); return entry.u; }
    if (split?.cut?.[name]) { this.requestSplit(name, entry, split.drop); return entry.u; }
    this.pending.push(new Promise<void>((done) => this.loader.load(this.url(name), (t) => {
      this.put(entry, t);
      done();
    }, undefined, (e) => {
      this.fail(name, e);
      done();
    })).then(() => this.got()));
    return entry.u;
  }

  recheck(name: string, hit: TexEntry, aniso: number, panorama: boolean) {
    if (hit.aniso !== aniso || hit.panorama !== panorama) {
      const msg = `${this.id}: texture sampler mismatch for ${name} (predicted aniso=${hit.aniso}, panorama=${hit.panorama}; got aniso=${aniso}, panorama=${panorama})`;
      if (DEV) { console.error(msg); throw new Error(msg); }
      hit.aniso = aniso; hit.panorama = panorama;
      const t = hit.u.value;
      if (t && !hit.layer) {
        t.wrapS = panorama ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        t.anisotropy = Math.min(aniso, this.maxAniso);
        t.needsUpdate = true; this.uploads++;
      }
    }
    return hit.u;
  }

  bake(name: string, aniso = 4, panorama = false) {
    this.used.add(name);
    return this.request(name, aniso, panorama);
  }

  predict(live: boolean) {
    for (const [name, aniso, panorama] of predictTextures(this.info, live)) {
      this.predicted.add(name);
      this.request(name, aniso, panorama);
    }
  }

  firstLayers(name: string, n: number): [number[], (k: number) => number] {
    const { CH_AT, CH0 } = this.phases;
    if (name.endsWith('_s')) { const [i, j, f] = this.phases.skyAt(uTime.value); this.firstSky ??= [i, j, f]; return [f ? [i, j] : [i], (k) => (k - i + n) % n]; }
    if (CH_FIXED != null) { const fixed = CH_FIXED; return [CH_AT.map((p, k) => k).filter((k) => Math.abs(1 + 2 * Math.cos(fixed - CH_AT[k])) > 1e-6), (k) => k]; }
    return [[CH0], (k) => (k - CH0 + n) % n];
  }

  requestLayers(name: string, base: TexEntry, n: number) {
    const entry: LayerEntry = Object.assign(base, { layer: { name, n, have: new Set<number>(), failed: new Set<number>(), whole: false } });
    (name.endsWith('_s') ? this.skyLayers : this.chandLayers).push(entry);
    const [first, rank] = this.firstLayers(name, n);
    for (let k = 0; k < n; k++) {
      if (first.includes(k)) void this.needLayer(entry, k); else { const d = rank(k); this.later.push({ rank: d === 1 ? 1.5 : 2.5 + d, entry, k }); }
    }
  }

  needLayer(entry: LayerEntry, k: number) {
    const p = this.loadLayer(entry.layer.name + k).then((t) => this.putLayer(entry, k, t)).catch((e: unknown) => {
      this.fail(`${entry.layer.name}${k}`, e);
    }).then(() => this.got());
    this.pending.push(p);
    return p;
  }

  putLayer(entry: LayerEntry, k: number, lt: THREE.CompressedTexture) {
    const layer = entry.layer;
    if (this.disposed || entry.dead || layer.have.has(k)) return;
    const t = entry.u.value instanceof THREE.CompressedArrayTexture ? entry.u.value : this.layered(entry, lt);
    if (!layer.whole) {
      const data = lt.mipmaps.map((m) => m.data);
      t.mipmaps.forEach((m, i) => { Reflect.set(m, 'data', { BYTES_PER_ELEMENT: 1, subarray: () => data[i] }); });
      t.addLayerUpdate(k);
    } else {
      const parts = layer.parts ??= [];
      parts[k] = lt.mipmaps.map((m) => m.data);
      t.mipmaps.forEach((m, i) => {
        const size = lt.mipmaps[i].data.length, all = new Uint8Array(size * layer.n);
        parts.forEach((p, j) => p && all.set(p[i], j * size));
        m.data = all;
      });
    }
    t.source.dataReady = true; t.needsUpdate = true;
    this.renderer.initTexture(t); this.uploads++;
    t.source.dataReady = false; t.layerUpdates.clear(); for (const m of t.mipmaps) drop(m);
    layer.have.add(k);
    if (layer.have.size + layer.failed.size === layer.n) layer.parts = null;
    this.settle();
  }

  layered(entry: LayerEntry, lt: THREE.CompressedTexture) {
    const t = new THREE.CompressedArrayTexture(lt.mipmaps.map(({ width, height, data }) => ({ width, height, data })), lt.image.width, lt.image.height, entry.layer.n, lt.format, lt.type);
    for (const m of t.mipmaps) drop(m);
    Object.assign(t, { minFilter: lt.minFilter, magFilter: lt.magFilter, colorSpace: lt.colorSpace, premultiplyAlpha: lt.premultiplyAlpha, generateMipmaps: false, anisotropy: Math.min(entry.aniso, this.maxAniso) });
    if (entry.panorama) t.wrapS = THREE.RepeatWrapping;
    Object.assign(t, { clearLayerUpdates: () => {} });
    const format: number = lt.format;
    entry.layer.whole = format === THREE.RGBAFormat;
    entry.u.value = t;
    return t;
  }

  settle() {
    this.phases.settle(this.chandLayers.filter((e) => !e.dead).map((e) => e.layer));
  }

  skyIn(k: number) { return this.skyLayers.every((e) => e.dead || e.layer.have.has(k)); }

  tick(scene: THREE.Scene) {
    this.frames++;
    if (!this.streaming && ++this.updates > 1) { this.streaming = true; this.streamRest(scene); }
    if (!this.disposed) this.staged.pump();
  }

  streamRest(scene: THREE.Scene) {
    this.staged.budget = UPLOAD_BYTES; this.streamedAt = this.frames;
    this.viewRanks(scene);
    for (const job of this.later) job.rank ??= job.entry.rank ?? 2;
    this.later.sort((a, b) => (a.rank ?? 2) - (b.rank ?? 2));
    this.next();
  }

  next() {
    while (!this.disposed && this.running < 2 && this.later.length) {
      const job = this.later.shift();
      if (!job || job.entry.dead) continue;
      this.running++;
      this.work(job).finally(() => { this.running--; this.next(); });
    }
  }

  work(job: Job) {
    const { entry } = job;
    if (!('k' in job)) {
      return this.loadWhole(entry, job.tail).then((t) => { if (this.disposed || entry.dead) t.dispose(); else { entry.full = true; this.place(entry, t).catch((e: unknown) => { console.warn(`Cannot place ${this.id}/${job.tail}, the small levels stay`, e); }); } }).catch((e: unknown) => {
        this.unreserve(entry);
        if (this.disposed) return;
        entry.head = null; console.warn(`Cannot load ${this.id}/${job.tail}.tail.ktx2, the small levels stay`, e);
      });
    }
    const { k } = job, layer = job.entry.layer;
    return this.loadLayer(layer.name + k).then((t) => { void this.placeLayer(job.entry, k, t); }).catch((e: unknown) => {
      if (this.disposed) return;
      console.warn(`Cannot load ${this.id}/${layer.name}${k}.ktx2, given up`, e); layer.failed.add(k); if (layer.have.size + layer.failed.size === layer.n) layer.parts = null; this.settle();
    });
  }

  viewRanks(scene: THREE.Scene) {
    const { info } = this;
    const byU = new Map([...this.cache.values()].map((e) => [e.u, e])), cam = this.camera.clone(), m = new THREE.Matrix4(), ball = new THREE.Sphere();
    const view = (pos: THREE.Vector3, tgt: THREE.Vector3) => { cam.position.copy(pos); cam.lookAt(tgt); cam.updateMatrixWorld(); return new THREE.Frustum().setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); };
    const views = [view(B(info.close || [0, 17.2, 2.15]), B(info.close_tgt || [0, 26, 2.6])), view(B(info.cam), B(info.tgt))];
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.ShaderMaterial)) return;
      if (o instanceof THREE.InstancedMesh) { o.computeBoundingSphere(); if (o.boundingSphere) ball.copy(o.boundingSphere); } else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere) ball.copy(o.geometry.boundingSphere); }
      o.updateWorldMatrix(true, false); ball.applyMatrix4(o.matrixWorld);
      const r = views.findIndex((f) => f.intersectsSphere(ball)), rank = r < 0 ? 2 : r;
      for (const u of Object.values(o.material.uniforms)) { const e = byU.get(u); if (e) e.rank = Math.min(e.rank ?? 2, rank); }
    });
  }

  check() {
    const unused = [...this.predicted].filter((n) => !this.used.has(n));
    const unpredicted = [...this.used].filter((n) => !this.predicted.has(n));
    if (DEV && (unused.length || unpredicted.length)) {
      const parts = [];
      if (unused.length) parts.push(`predicted but not used: ${unused.join(', ')}`);
      if (unpredicted.length) parts.push(`used but not predicted: ${unpredicted.join(', ')}`);
      const msg = `${this.id}: texture prediction mismatch (${parts.join('; ')})`;
      console.error(msg);
      throw new Error(msg);
    }
    return unused;
  }

  async finish() {
    await Promise.all(this.pending);
    const { phases, skyLayers } = this;
    for (let round = 0; round < 4 && skyLayers.length && !this.error; round++) {
      const [i, j, f] = phases.skyAt(uTime.value), more = [];
      for (const e of skyLayers) for (const k of f ? [i, j] : [i]) {
        if (e.layer.have.has(k)) continue;
        const q = this.later.findIndex((job) => job.entry === e && 'k' in job && job.k === k);
        if (q >= 0) this.later.splice(q, 1);
        more.push(this.needLayer(e, k)); this.rechosen++;
      }
      if (!more.length) break;
      await Promise.all(more);
    }
    if (skyLayers.length) {
      const [i, j, f] = phases.skyAt(uTime.value);
      this.coverSky = { first: this.firstSky, at: phases.skyAt(uTime.value), rechosen: this.rechosen, ok: skyLayers.every((e) => e.layer.have.has(i) && (!f || e.layer.have.has(j))) };
    }
    if (this.error) throw this.error;
  }

  forget(unused: string[]) {
    for (const n of unused) { const e = this.cache.get(n); if (e) { e.dead = true; e.head = null; if (e.layer) e.layer.parts = null; this.unreserve(e); } e?.u.value?.dispose(); }
    this.settle();
  }

  state() {
    const all = [...this.cache.values()];
    return {
      layers: Object.fromEntries([...this.cache].flatMap(([n, e]) => (e.layer ? [[n, { have: [...e.layer.have].sort(), failed: [...e.layer.failed].sort(), rgba: !!e.layer.whole, parts: !!e.layer.parts }]] : []))),
      cover: this.coverSky, queued: this.later.length, running: this.running, staged: this.staged.size, split: all.filter((e) => e.split).length, small: all.filter((e) => e.split && !e.full).length,
    };
  }

  settled() { return this.streaming && !this.later.length && !this.running && !this.staged.size; }

  dispose() { this.disposed = true; this.abort.abort(); this.later.length = 0; this.staged.clear(); for (const e of this.cache.values()) this.unreserve(e); }
}
