// Room KTX2 requests, progressive detail, animation layers and GPU uploads.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { DEV } from '../dev.js';
import { B, num, uTime } from '../kit/index.ts';
import { smallKTX2 } from '../ktx2small.js';
import { CH_FIXED, type Phases } from './phases.ts';
import type { SceneInfo } from './info.ts';
import { RoomProgress } from './progress.ts';
import { TextureBundles, TextureSource } from './bundles.ts';
import { UploadQueue, bands, type Step } from './uploads.ts';
import { getTextureQuality, startSmall, streamHints, StreamingPolicy, type Detail, type TextureQuality, type TransferOrigin } from './streaming.ts';
import { compact } from './model.ts';

export type TexUniform = THREE.IUniform<THREE.Texture | null> & { lodBias?: THREE.IUniform<number> };
type MipBlend = { handle: WebGLTexture; target: number; from: number; level: number; last: number; elapsed: number };
type Levels = THREE.CompressedTextureMipmap['data'][];
interface LayerState { name: string; n: number; have: Set<number>; failed: Set<number>; whole: boolean; parts?: (Levels | undefined)[] | null }
interface Stream { sources: TextureSource[]; at: -1 | Detail; busy: boolean; failed?: Detail }
interface TexEntry { u: TexUniform; aniso: number; panorama: boolean; dead?: boolean; split?: boolean; full?: boolean; head?: ArrayBuffer | null; rank?: number; focus?: number; layer?: LayerState; stream?: Stream }
type LayerEntry = TexEntry & { layer: LayerState };
type Job = { entry: TexEntry; tail: string; rank?: number } | { entry: LayerEntry; k: number; rank?: number };
type Refinement = { entry: TexEntry; stream: Stream; detail: Detail };
type Cover = { first: [number, number, number] | null; at: [number, number, number]; rechosen: number; ok: boolean };

const UPLOAD_BYTES = num('uploadkb', 0) * 1024, TEXTURE_2D = 0x0de1, TEXTURE_2D_ARRAY = 0x8c1a;
const BLOCKS = new Set<number>([THREE.RGBA_ASTC_4x4_Format, THREE.RGBA_BPTC_Format, THREE.RGBA_ETC2_EAC_Format, THREE.RGB_ETC2_Format, THREE.RGB_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT3_Format, THREE.RGBA_S3TC_DXT5_Format]);

let ktx2: KTX2Loader | undefined;

export const why = (e: unknown): unknown => (typeof e === 'object' && e !== null && 'message' in e ? e.message : undefined) ?? e;

const drop = (m: THREE.CompressedTextureMipmap) => { Reflect.set(m, 'data', null); };

function transferOrigin(url: string, bytes: number, start: number): TransferOrigin {
  try {
    const timing = performance.getEntriesByName?.(url, 'resource').at(-1) as PerformanceResourceTiming | undefined;
    if (timing && timing.startTime >= start && timing.decodedBodySize === bytes && timing.transferSize >= 0) {
      return timing.transferSize === 0 ? 'cache' : 'network';
    }
  } catch {}
  return 'unknown';
}

export function saveData() {
  const c: unknown = Reflect.get(navigator, 'connection');
  return typeof c === 'object' && c !== null && 'saveData' in c && !!c.saveData;
}

export { compact, roomDetail } from './model.ts';

export function startKTX2(renderer: THREE.WebGLRenderer) {
  const workers = Math.max(1, Math.min(compact() ? 3 : 8, (navigator.hardwareConcurrency || 4) - 1));
  ktx2 ??= new KTX2Loader().setTranscoderPath('vendor/basis/').setWorkerLimit(workers).detectSupport(renderer); void ktx2.init();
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
  private readonly refinements: Refinement[] = [];
  private readonly blends = new Map<TexEntry, MipBlend>();
  private readonly failedFiles = new Set<number>();
  private readonly surfaces: { bounds: THREE.Sphere; maps: TexEntry[] }[] = [];
  private readonly view = new THREE.Frustum();
  private readonly sight = new THREE.Ray();
  private readonly projection = new THREE.Matrix4();
  private readonly waiters: (() => void)[] = [];
  private awaitingUpload = 0;
  private target = -1;
  private choice?: TextureQuality;
  private exhibit?: 'props' | 'center' | 'folio';
  readonly skyLayers: LayerEntry[] = [];
  readonly chandLayers: LayerEntry[] = [];
  readonly abort = new AbortController();
  readonly staged = new UploadQueue();
  readonly staging = new Set<string>();
  readonly save = saveData();
  readonly compact = compact();
  readonly bundles?: TextureBundles;
  readonly policy: StreamingPolicy;
  readonly progress: RoomProgress;
  private readonly early: boolean;
  error: Error | undefined;
  firstSky: [number, number, number] | null = null;
  coverSky: Cover | null = null;
  rechosen = 0;
  disposed = false;
  streaming = false;
  frames = 0;
  uploads = 0;
  running = 0;
  arrived = 0;

  constructor(readonly id: string, readonly base: string, readonly info: SceneInfo, readonly loader: KTX2Loader, readonly renderer: THREE.WebGLRenderer,
    readonly camera: THREE.PerspectiveCamera, readonly maxAniso: number, onProgress: (fraction: number) => void, readonly phases: Phases) {
    this.progress = new RoomProgress((value) => { if (!this.disposed) onProgress(value); });
    this.policy = new StreamingPolicy(streamHints(renderer.capabilities.maxTextureSize));
    const transfers = performance.getEntriesByType?.('resource') as PerformanceResourceTiming[] | undefined;
    this.early = startSmall(this.policy.hints.connection, getTextureQuality(), transfers ?? [], performance.now());
    if (info.tex_stream) {
      this.bundles = new TextureBundles(info.tex_stream, async (file) => {
        if (this.failedFiles.has(file)) throw new Error('Unavailable texture bundle ' + file);
        try { return await this.fetchUrl(this.url('stream-' + file), this.streaming ? undefined : this.bundles?.fileSize(file)); }
        catch (e) { this.failedFiles.add(file); throw e; }
      });
    } else if (info.tex_mobile && this.compact) {
      this.bundles = new TextureBundles(info.tex_mobile, (file) => this.fetchUrl(`${base}/tex/mobile-${file}.bin?v=${info.v || 0}`));
    }
  }

  url(file: string) { return `${this.base}/tex/${file}.ktx2?v=${this.info.v || 0}`; }

  got() { this.progress.images(++this.arrived / this.pending.length); }

  fail(file: string, e: unknown) { this.error ??= new Error(`Cannot load ${this.id}/${file}.ktx2: ${why(e)}`, { cause: e }); }

  async fetchUrl(url: string, size?: number) {
    const read = this.streaming ? null : this.progress.download(size);
    for (let tries = 0; ; tries++) {
      if (!this.disposed && this.streaming && this.suspended()) await this.pause();
      if (this.disposed) throw new Error('the room was left');
      const start = performance.now();
      this.policy.begin(start);
      let bytes = 0;
      let origin: TransferOrigin = 'unknown';
      try {
        const r = await fetch(url, { signal: this.abort.signal, priority: this.streaming ? 'low' : 'auto' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const buf = read ? await read(r) : await r.arrayBuffer();
        if (this.disposed) throw new Error('the room was left');
        bytes = buf.byteLength;
        origin = transferOrigin(r.url, bytes, start);
        return buf;
      } catch (e) {
        if (this.disposed || tries >= 3) throw e;
      } finally { this.policy.end(bytes, performance.now(), origin); }
      await new Promise<void>((ok) => {
        const resume = () => { clearTimeout(timer); this.abort.signal.removeEventListener('abort', resume); ok(); };
        const timer = setTimeout(resume, 500 * 2 ** tries);
        this.abort.signal.addEventListener('abort', resume);
      });
    }
  }

  fetchBytes(file: string) {
    return this.bundles?.index[file] ? this.bundles.bytes(file) : this.fetchUrl(this.url(file));
  }

  parse(buf: ArrayBuffer, levels = 0) {
    return new Promise<THREE.CompressedTexture>((ok, no) => {
      if (this.disposed) throw new Error('the room was left');
      this.loader.parse(levels ? smallKTX2(buf, levels) : buf, (t) => {
        const format: number = t.format;
        if (format === THREE.RGBAFormat) this.policy.rgba = true;
        ok(t);
      }, no);
    });
  }

  private prepare(entry: TexEntry, names: string[]) {
    const bundles = this.bundles;
    if (!this.info.tex_stream || !bundles || !bundles.index[names[0]]) return;
    const sources = names.map((n) => new TextureSource(bundles, n));
    if (!sources[0].max && !sources[0].hasStart) return;
    const early = this.early && names.length === 1 && sources[0].hasStart;
    entry.stream = { sources, at: early ? -1 : 0, busy: false };
    entry.split = true;
  }

  async loadLayer(entry: TexEntry, file: string, k = 0) {
    if (entry.stream) {
      const source = entry.stream.sources[k];
      return this.parse(...await (entry.stream.at === -1 ? source.start() : source.read(0)));
    }
    return this.parse(await this.fetchBytes(file), this.bundles?.index[file]?.[3]);
  }

  put(entry: TexEntry, t: THREE.CompressedTexture) {
    if (this.disposed || entry.dead) return t.dispose();
    if (entry.panorama) t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = Math.min(entry.aniso, this.maxAniso);
    t.onUpdate = () => { for (const m of t.mipmaps) drop(m); };
    try { this.renderer.initTexture(t); } catch (e) { t.dispose(); throw e; }
    this.install(entry, t);
    this.uploads++;
  }

  private install(entry: TexEntry, texture: THREE.Texture) {
    const old = entry.u.value;
    const remaining = this.blends.get(entry)?.level ?? 0;
    this.blends.delete(entry);
    if (entry.u.lodBias) entry.u.lodBias.value = 0;
    if (old instanceof THREE.CompressedTexture && texture instanceof THREE.CompressedTexture && texture.minFilter === THREE.LinearMipmapLinearFilter) {
      const from = texture.mipmaps.length - old.mipmaps.length + remaining;
      const handle = from > 0 && this.handle(texture);
      if (handle) {
        const target = entry.layer ? TEXTURE_2D_ARRAY : TEXTURE_2D;
        const blend = { handle, target, from, level: from, last: performance.now(), elapsed: 0 };
        this.setLod(entry, blend);
        this.blends.set(entry, blend);
      }
    }
    entry.u.value = texture;
    old?.dispose();
  }

  private setLod(entry: TexEntry, { target, handle, level }: MipBlend) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.renderer.state.bindTexture(target, handle);
    gl.texParameterf(target, gl.TEXTURE_MIN_LOD, level);
    if (entry.u.lodBias) entry.u.lodBias.value = level;
  }

  private advanceBlends() {
    const now = performance.now();
    for (const [entry, blend] of this.blends) {
      const dt = now - blend.last;
      if (dt <= 0) continue;
      blend.last = now;
      blend.elapsed += Math.min(dt, 50);
      const progress = Math.min(1, blend.elapsed / (220 + 140 * blend.from));
      blend.level = blend.from * (1 - THREE.MathUtils.smoothstep(progress, 0, 1));
      this.setLod(entry, blend);
      if (progress === 1) this.blends.delete(entry);
    }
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

  paced() { return this.streaming && Number.isFinite(this.staged.budget); }

  place(entry: TexEntry, t: THREE.CompressedTexture, stale?: () => boolean) {
    const format = this.glFormat(t);
    if (format === null || this.disposed || entry.dead || !this.paced()) { this.put(entry, t); return Promise.resolve(); }
    if (entry.panorama) t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = Math.min(entry.aniso, this.maxAniso);
    const levels = t.mipmaps.map(({ width, height, data }) => ({ width, height, data }));
    t.source.dataReady = false;
    try { this.renderer.initTexture(t); } catch (e) { t.dispose(); throw e; }
    for (const m of t.mipmaps) drop(m);
    const tex = this.handle(t);
    if (!tex) { t.dispose(); return Promise.reject(new Error('the texture has no storage')); }
    return new Promise<void>((ok, no) => {
      this.staged.add({ steps: levels.flatMap((l, i) => this.rows(TEXTURE_2D, tex, i, l, format)), dead: () => !!entry.dead || !!stale?.(), drop: (e) => { t.dispose(); if (e) no(e); else ok(); },
        done: () => { this.install(entry, t); this.uploads++; ok(); } });
    });
  }

  placeLayer(entry: LayerEntry, k: number, lt: THREE.CompressedTexture) {
    const layer = entry.layer, key = layer.name + k;
    if (this.disposed || entry.dead) return Promise.resolve();
    if (layer.have.has(k) || this.staging.has(key)) return Promise.resolve();
    const format = this.paced() && !layer.whole ? this.glFormat(lt) : null;
    if (format !== null && !entry.u.value) {
      const t = this.layered(entry, lt);
      t.source.dataReady = false; t.needsUpdate = true;
      this.renderer.initTexture(t);
    }
    const tex = format !== null && entry.u.value ? this.handle(entry.u.value) : null;
    if (format === null || !tex) { this.putLayer(entry, k, lt); return Promise.resolve(); }
    this.staging.add(key);
    const steps = lt.mipmaps.flatMap((m, i) => this.rows(TEXTURE_2D_ARRAY, tex, i, m, format, k));
    return new Promise<void>((ok, no) => {
      this.staged.add({ steps, dead: () => !!entry.dead, drop: (e) => { this.staging.delete(key); if (e) no(e); else ok(); },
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
      const small = await this.parse(head, cut);
      this.put(entry, small);
      if (!this.save && !this.disposed && !entry.dead) { entry.head = head; this.later.push({ entry, tail: name }); }
    }).catch((e: unknown) => { this.fail(`${name}.head`, e); }).then(() => this.got()));
  }

  async loadWhole(entry: TexEntry, name: string) {
    const tail = await this.fetchBytes(`${name}.tail`), head = entry.head;
    if (!head) throw new Error(`${name}: the head is gone`);
    const whole = new Uint8Array(head.byteLength + tail.byteLength);
    whole.set(new Uint8Array(head)); whole.set(new Uint8Array(tail), head.byteLength); entry.head = null;
    return this.parse(whole.buffer, this.bundles?.index[name + '.tail']?.[3]);
  }

  request(name: string, aniso = 4, panorama = false): TexUniform {
    const hit = this.cache.get(name);
    if (hit) return this.recheck(name, hit, aniso, panorama);
    const entry: TexEntry = { u: { value: null }, aniso, panorama };
    this.cache.set(name, entry);
    const layers = this.info.tex_layers?.[name], split = this.info.tex_split;
    if (layers) { this.requestLayers(name, entry, layers); return entry.u; }
    const mobile = this.bundles?.index;
    if (mobile?.[name + '.head']) { this.requestSplit(name, entry, mobile[name + '.head'][3]); return entry.u; }
    if (!mobile?.[name] && split?.cut?.[name]) { this.requestSplit(name, entry, split.drop); return entry.u; }
    this.prepare(entry, [name]);
    this.pending.push(this.loadLayer(entry, name).then((t) => this.put(entry, t)).catch((e: unknown) => this.fail(name, e)).then(() => this.got()));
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

  source(name: string, k: number) {
    return name + (name.endsWith('_s') ? this.phases.skySources[k] ?? k : k);
  }

  requestLayers(name: string, base: TexEntry, count: number) {
    const n = name.endsWith('_s') ? this.phases.skySources.length || count : count;
    const entry: LayerEntry = Object.assign(base, { layer: { name, n, have: new Set<number>(), failed: new Set<number>(), whole: false } });
    (name.endsWith('_s') ? this.skyLayers : this.chandLayers).push(entry);
    this.prepare(entry, Array.from({ length: n }, (_, k) => this.source(name, k)));
    const [first, rank] = this.firstLayers(name, n);
    for (let k = 0; k < n; k++) {
      if (first.includes(k)) void this.needLayer(entry, k); else { const d = rank(k); this.later.push({ rank: d === 1 ? 1.5 : 2.5 + d, entry, k }); }
    }
  }

  needLayer(entry: LayerEntry, k: number) {
    const p = this.loadLayer(entry, this.source(entry.layer.name, k), k).then((t) => this.putLayer(entry, k, t)).catch((e: unknown) => {
      this.fail(this.source(entry.layer.name, k), e);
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

  private suspended() { return document.hidden || document.documentElement.classList.contains('browse'); }

  private pause() { return new Promise<void>((resume) => { this.waiters.push(resume); }); }

  private resume() {
    if (this.waiters.length) for (const resolve of this.waiters.splice(0)) resolve();
  }

  frame(dtMs: number, gpuSamples: readonly number[] | null, scale: number, tier: number, excluded: boolean) {
    if (!this.disposed && !this.suspended()) this.policy.frame(dtMs, gpuSamples, scale, tier, excluded);
  }

  focus(key?: string) {
    let group: typeof this.exhibit;
    if (this.id === 'projects') group = key === 'wheel' ? 'center' : key ? 'props' : undefined;
    else if (this.id === 'about' && key === 'folio') group = 'folio';
    if (group === this.exhibit) return;
    this.exhibit = group;
    if (this.refinements.length > 1) this.plan();
  }

  tick(scene: THREE.Scene): boolean {
    if (this.disposed || this.suspended()) return false;
    this.resume();
    this.frames++;
    if (!this.streaming && this.frames > 1) { this.streaming = true; this.streamRest(scene); }
    if (!this.streaming) return false;
    if (this.blends.size) this.advanceBlends();
    if (this.target !== this.policy.target || this.choice !== getTextureQuality()) this.plan();
    if (!this.running && !this.later.length && !this.refinements.length && !this.staged.size) return false;
    this.staged.budget = UPLOAD_BYTES > 0 ? UPLOAD_BYTES : this.policy.uploadBytes;
    this.staged.pump();
    if (this.later.length || this.refinements.length) this.next();
    return true;
  }

  streamRest(scene: THREE.Scene) {
    this.viewRanks(scene);
    for (const job of this.later) job.rank ??= job.entry.rank ?? 2;
    this.later.sort((a, b) => (a.rank ?? 2) - (b.rank ?? 2));
    this.plan();
  }

  private plan() {
    const target = this.target = this.policy.target;
    this.choice = getTextureQuality();
    this.refinements.length = 0;
    if (!this.info.tex_stream) return;
    for (const entry of this.cache.values()) {
      const { stream, layer } = entry;
      if (!stream || stream.busy || entry.dead || (layer && layer.have.size !== layer.n)) continue;
      const max = stream.sources[0].max;
      const desired = target < max ? target : max;
      if (desired === stream.at || (desired < stream.at && this.choice === 'auto')) continue;
      const detail = stream.at === -1 ? 0 : desired === 2 && stream.at === 0 ? 1 : desired;
      if (stream.failed !== detail) this.refinements.push({ entry, stream, detail });
    }
    if (this.refinements.length > 1) {
      this.focusRanks();
      this.refinements.sort((a, b) => a.detail - b.detail || (a.entry.focus ?? 2) - (b.entry.focus ?? 2));
    }
  }

  private canStage() {
    return this.staged.waitingBytes < (this.compact ? 3 : 12) * 1024 * 1024 && this.staged.size < 8;
  }

  next() {
    if (this.disposed || this.suspended()) return;
    if (this.target !== this.policy.target || this.choice !== getTextureQuality()) this.plan();
    while (this.running - this.awaitingUpload < this.policy.parallel && this.canStage()) {
      const job = this.refinements[0]?.detail === 0 ? this.refinements.shift() : this.later.shift() ?? this.refinements.shift();
      if (!job) break;
      if (job.entry.dead) continue;
      if ('stream' in job) job.stream.busy = true;
      this.running++;
      const work = 'stream' in job ? this.refine(job) : this.work(job);
      void work.finally(() => {
        this.running--;
        if ('stream' in job) job.stream.busy = false;
        if (this.disposed) return;
        this.plan();
        this.next();
      });
    }
  }

  private afterDownload<T>(upload: Promise<T>) {
    if (!this.staged.size || this.disposed) return upload;
    this.awaitingUpload++;
    this.next();
    return upload.finally(() => { this.awaitingUpload--; });
  }

  private async readDetail(source: TextureSource, detail: Detail, stale: () => boolean) {
    if (!this.disposed && this.suspended()) await this.pause();
    if (stale()) return;
    const data = await source.read(detail);
    if (!this.disposed && this.suspended()) await this.pause();
    if (stale()) return;
    const t = await this.parse(...data);
    if (stale()) { t.dispose(); return; }
    return t;
  }

  private async refine({ entry, stream, detail }: Refinement) {
    const stale = () => {
      if (this.disposed || entry.dead) return true;
      if (stream.at === -1) return false;
      if (getTextureQuality() === 'auto') return detail < stream.at || !!this.policy.hints.connection?.saveData;
      return detail > stream.at ? this.policy.target < detail : this.policy.target > detail;
    };
    try {
      if (entry.layer) {
        const { name, n } = entry.layer;
        const replacement: LayerEntry = {
          u: { value: null }, aniso: entry.aniso, panorama: entry.panorama,
          layer: { name, n, have: new Set(), failed: new Set(), whole: false },
        };
        const uploads: Promise<void>[] = [];
        let failed: unknown;
        try {
          for (let k = 0; k < n; k++) {
            if (failed) throw failed;
            const t = await this.readDetail(stream.sources[k], detail, stale);
            if (!t) return;
            uploads.push(this.placeLayer(replacement, k, t).catch((error: unknown) => { failed = error; }));
            if (k + 1 < n && !this.canStage()) {
              await Promise.all(uploads);
              uploads.length = 0;
            }
          }
          await this.afterDownload(Promise.all(uploads));
          if (failed) throw failed;
          if (stale() || replacement.layer.have.size !== n || !replacement.u.value) return;
          this.install(entry, replacement.u.value);
          entry.layer.whole = replacement.layer.whole;
          replacement.u.value = null;
        } finally {
          replacement.dead = true;
          if (replacement.u.value) {
            await Promise.all(uploads);
            replacement.u.value.dispose();
          }
        }
      } else {
        const t = await this.readDetail(stream.sources[0], detail, stale);
        if (!t) return;
        await this.afterDownload(this.place(entry, t, stale));
        if (entry.u.value !== t) return;
      }
      stream.at = detail;
      entry.full = detail === stream.sources[0].max;
    } catch (e) {
      if (this.disposed) return;
      stream.failed = detail;
      console.warn(`Cannot refine ${this.id}/${stream.sources[0].name}, the current levels stay`, e);
    }
  }

  work(job: Job) {
    const { entry } = job;
    if (!('k' in job)) {
      return this.loadWhole(entry, job.tail).then(async (t) => {
        await this.afterDownload(this.place(entry, t));
        entry.full = entry.u.value === t;
      }).catch((e: unknown) => {
        if (this.disposed) return;
        entry.head = null; console.warn(`Cannot load ${this.id}/${job.tail}.tail.ktx2, the small levels stay`, e);
      });
    }
    const { k } = job, layer = job.entry.layer;
    return this.loadLayer(job.entry, this.source(layer.name, k), k).then((t) => this.afterDownload(this.placeLayer(job.entry, k, t))).catch((e: unknown) => {
      if (this.disposed) return;
      console.warn(`Cannot load ${this.id}/${this.source(layer.name, k)}.ktx2, given up`, e); layer.failed.add(k); if (layer.have.size + layer.failed.size === layer.n) layer.parts = null; this.settle();
    });
  }

  viewRanks(scene: THREE.Scene) {
    const { info } = this;
    const byU = new Map([...this.cache.values()].map((e) => [e.u, e])), cam = this.camera.clone(), m = new THREE.Matrix4(), ball = new THREE.Sphere();
    const view = (pos: THREE.Vector3, tgt: THREE.Vector3) => { cam.position.copy(pos); cam.lookAt(tgt); cam.updateMatrixWorld(); return new THREE.Frustum().setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); };
    const views = [view(B(info.close || [0, 17.2, 2.15]), B(info.close_tgt || [0, 26, 2.6])), view(B(info.cam), B(info.tgt))];
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!(material instanceof THREE.ShaderMaterial)) return;
      if (o instanceof THREE.InstancedMesh) { o.computeBoundingSphere(); if (o.boundingSphere) ball.copy(o.boundingSphere); } else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere) ball.copy(o.geometry.boundingSphere); }
      o.updateWorldMatrix(true, false); ball.applyMatrix4(o.matrixWorld);
      const r = views.findIndex((f) => f.intersectsSphere(ball)), rank = r < 0 ? 2 : r;
      const maps: TexEntry[] = [];
      for (const u of Object.values(material.uniforms)) {
        const e = byU.get(u);
        if (!e) continue;
        e.rank = Math.min(e.rank ?? 2, rank);
        if (e.stream) maps.push(e);
      }
      if (maps.length) this.surfaces.push({ bounds: ball.clone(), maps });
    });
  }

  private focusRanks() {
    const { camera, sight, view } = this;
    sight.origin.copy(camera.position);
    camera.getWorldDirection(sight.direction);
    view.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const e of this.cache.values()) e.focus = e.rank;
    for (const { bounds, maps } of this.surfaces) {
      if (!view.intersectsSphere(bounds)) continue;
      const rank = sight.intersectsSphere(bounds) ? -2 : -1;
      for (const e of maps) e.focus = Math.min(e.focus ?? 2, rank);
    }
    if (this.exhibit) {
      const map = this.cache.get(this.exhibit);
      const detail = this.cache.get(this.exhibit === 'folio' ? 'folio_a' : this.exhibit + '_f');
      if (map) map.focus = -4;
      if (detail) detail.focus = -3;
    }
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
    for (const n of unused) { const e = this.cache.get(n); if (e) { this.blends.delete(e); e.dead = true; e.head = null; e.stream = undefined; if (e.layer) e.layer.parts = null; } e?.u.value?.dispose(); }
    this.settle();
  }

  state() {
    const all = [...this.cache.values()];
    return {
      quality: { ...this.policy.state(), blending: this.blends.size, early: all.filter((e) => e.stream?.at === -1).length, resident: [0, 1, 2].map((level) => all.filter((e) => e.stream?.at === level).length) },
      layers: Object.fromEntries([...this.cache].flatMap(([n, e]) => (e.layer ? [[n, { have: [...e.layer.have].sort(), failed: [...e.layer.failed].sort(), rgba: !!e.layer.whole, parts: !!e.layer.parts }]] : []))),
      compact: this.compact, cover: this.coverSky, queued: this.later.length + this.refinements.length, running: this.running - this.awaitingUpload, staged: this.staged.size, split: all.filter((e) => e.split).length, small: all.filter((e) => e.split && !e.full).length,
    };
  }

  settled() {
    return this.streaming && !this.later.length && !this.refinements.length && !this.running && !this.staged.size && !this.blends.size
      && (!this.info.tex_stream || (this.choice === getTextureQuality() && this.target === this.policy.target && !this.policy.assessing));
  }

  dispose() {
    this.disposed = true;
    this.resume();
    this.abort.abort();
    this.bundles?.clear();
    this.later.length = this.refinements.length = 0;
    this.surfaces.length = 0;
    this.staged.clear();
    this.blends.clear();
    for (const e of this.cache.values()) { e.head = null; e.stream = undefined; if (e.layer) e.layer.parts = null; }
  }
}
