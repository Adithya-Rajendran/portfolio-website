// Tests of progressive room textures, staged GPU writes and interrupted requests.
import * as THREE from 'three';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { afterEach, expect, test, vi } from 'vitest';
import type { SceneInfo } from './info.ts';
import type { TextureQuality } from './streaming.ts';
import type { TextureIndex } from './bundles.ts';

function packets(names: string[]) {
  const bytes = new ArrayBuffer(240), view = new DataView(bytes), index: TextureIndex = {};
  view.setUint32(20, 8, true); view.setUint32(24, 8, true); view.setUint32(40, 4, true);
  for (let i = 0; i < 4; i++) {
    view.setBigUint64(80 + 24 * i, BigInt(224 - 16 * i), true);
    view.setBigUint64(88 + 24 * i, 16n, true);
  }
  const files: ArrayBuffer[] = [];
  for (const name of names) {
    index[name] = [files.push(bytes.slice(0, 208)) - 1, 0, 208, 2];
    index[name + '.mid'] = [files.push(bytes.slice(208, 224)) - 1, 0, 16, 1];
    index[name + '.tail'] = [files.push(bytes.slice(224)) - 1, 0, 16, 0];
  }
  return { index, files };
}

async function room(layer = false, choice: TextureQuality = 'economy', saveData = false, others: string[] = [], id = 'test', early = false) {
  vi.resetModules();
  const doc = { hidden: false, browse: false, documentElement: { hasAttribute: () => false, classList: { contains: () => doc.browse } } };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('location', { search: '', hostname: '' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { connection: { saveData } });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  class Handle {}
  vi.stubGlobal('WebGLTexture', Handle);
  const { setTextureQuality } = await import('./streaming.ts');
  const { RoomTextures } = await import('./textures.ts');
  const { Phases } = await import('./phases.ts');
  setTextureQuality(choice);
  const { files, index } = packets(layer ? ['wall_s0', 'wall_s1', 'wall_s5'] : ['wall', ...others]);
  if (early) {
    index['wall.start'] = [files.push(files[0].slice(0, 192)) - 1, 0, 192, 3];
    files[0] = files[0].slice(192);
    index.wall[2] = 16;
  }
  const fetched: number[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    const n = Number(url.match(/stream-(\d+)/)?.[1]);
    fetched.push(n);
    return Promise.resolve(new Response(files[n]));
  });
  const gl = { compressedTexSubImage3D: vi.fn(), compressedTexSubImage2D: vi.fn(), TEXTURE_MIN_LOD: 0x813a, texParameterf: vi.fn() };
  const renderer = {
    capabilities: { maxTextureSize: 8192 }, initTexture: vi.fn(), getContext: () => gl,
    state: { bindTexture: vi.fn() }, properties: { get: () => ({ __webglTexture: new Handle() }) },
  } as unknown as THREE.WebGLRenderer;
  const loader = {
    parse(bytes: ArrayBuffer, done: (texture: THREE.CompressedTexture) => void) {
      const view = new DataView(bytes), width = view.getUint32(20, true), count = view.getUint32(40, true);
      structuredClone(bytes, { transfer: [bytes] });
      const mips = Array.from({ length: count }, (_, i) => {
        const size = width >> i;
        return { width: size, height: size, data: new Uint8Array(size * size) };
      });
      done(new THREE.CompressedTexture(mips, width, width, THREE.RGBA_ASTC_4x4_Format));
    },
  } as unknown as KTX2Loader;
  const info: SceneInfo = {
    hdr_range: 8, cam: [0, 0, 0], tgt: [0, 1, 0], em: {}, floor: { ior: 1.5, rough: [0, 0.2], tile: 1 },
    spin: { phases: 6, axis: [0, 1, 0], period: 120 }, tex_layers: { wall_s: 6 }, tex_stream: index,
  };
  const scene = new THREE.Scene();
  const tex = new RoomTextures(id, 'assets/' + id, info, loader, renderer, new THREE.PerspectiveCamera(), 8, () => {}, new Phases(info));
  tex.glFormat = () => 1;
  const uniform = tex.request(layer ? 'wall_s' : 'wall');
  const extra = others.map((name) => tex.request(name));
  await tex.finish();
  const width = () => (uniform.value as THREE.CompressedTexture).image.width;
  let now = Math.ceil(performance.now());
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const tick = async (n = 1, dt = 45) => {
    for (let i = 0; i < n; i++) { now += dt; tex.tick(scene); await new Promise<void>((resolve) => setImmediate(resolve)); }
  };
  const settle = async () => {
    for (let i = 0; i < 20 && !tex.settled(); i++) await tick();
    expect(tex.settled()).toBe(true);
  };
  return { tex, scene, doc, gl, uniform, extra, width, fetched, tick, settle, choose: setTextureQuality };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function detail(search = '') {
  vi.resetModules();
  vi.stubGlobal('document', { documentElement: { hasAttribute: () => false } });
  vi.stubGlobal('location', { hostname: '', search });
  vi.stubGlobal('navigator', { deviceMemory: 8 });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('window', new EventTarget());
  const { roomDetail, compact } = await import('./textures.ts');
  const { setTextureQuality } = await import('./streaming.ts');
  const { createLook } = await import('./materials.ts');
  const { createMirror } = await import('../mirror.ts');
  const info: SceneInfo = {
    mobile_model: true, v: 7, hdr_range: 8, cam: [0, 0, 0], tgt: [0, 1, 0], em: {},
    floor: { ior: 1.5, rough: [0.1, 0.2], tile: 1 }, spin: { axis: [0, 1, 0], phases: 6 },
  };
  const load = (software: boolean) => {
    const { url, shadowSize } = roomDetail('assets/test', info, software);
    const k = createLook(info, { bake: () => ({ value: null }) }, createMirror(true), false, new THREE.Vector3(), shadowSize);
    const size = k.shadow!.rt.width;
    expect(k.shadow!.rt.height).toBe(size);
    expect(k.visibility).toContain(`const int resolution=${size};`);
    return { url, size };
  };
  return { load, info, compact, choose: setTextureQuality };
}

test('packed geometry can change versions without invalidating the baked textures', async () => {
  const { load, info, choose } = await detail();
  info.model_v = 'revision2';
  choose('balanced');
  expect(load(false).url).toBe('assets/test/room.glb?v=revision2');
  expect(load(true).url).toBe('assets/test/mobile.glb?v=revision2');
  expect(info.v).toBe(7);
});

test('software rendering limits mesh and shadow cost independently of desktop screen textures', async () => {
  const { load, info, compact, choose } = await detail();
  const full = { url: 'assets/test/room.glb?v=7', size: 2048 };
  const small = { url: 'assets/test/mobile.glb?v=7', size: 1024 };
  for (const quality of ['auto', 'balanced'] as const) {
    choose(quality);
    expect(load(false)).toEqual(full);
    expect(load(true)).toEqual(small);
    expect(compact()).toBe(false);
  }
  choose('ultra');
  expect(load(true)).toEqual(full);
  vi.stubGlobal('navigator', { deviceMemory: 2 });
  expect(load(true)).toEqual({ ...full, url: small.url });
  choose('economy');
  expect(load(false)).toEqual({ ...full, url: small.url });
  info.mobile_model = false;
  expect(load(true)).toEqual({ ...small, url: full.url });
});

test('developer model and shadow overrides take precedence over software defaults', async () => {
  const { load } = await detail('?compact=0&shadow=1536');
  expect(load(true)).toEqual({ url: 'assets/test/room.glb?v=7', size: 1536 });
});

test('a slow first view reaches Economy with Save-Data or a quality change and never downloads the same prefix twice', async () => {
  for (const next of ['auto', 'economy', 'balanced', 'ultra'] as const) {
    const { tex, width, fetched, settle, choose } = await room(false, 'auto', true, [], 'lobby', true);
    expect(fetched).toEqual([3]);
    expect(width()).toBe(1);
    expect(tex.state().quality.early).toBe(1);
    choose(next);
    await settle();
    expect(tex.state().quality.early).toBe(0);
    expect(width()).toBe(next === 'ultra' ? 8 : next === 'balanced' ? 4 : 2);
    expect(fetched).toEqual(next === 'ultra' ? [3, 0, 1, 2] : next === 'balanced' ? [3, 0, 1] : [3, 0]);
    tex.dispose();
  }
});

test('ordinary links open the full Economy map without a low resolution frame', async () => {
  const { tex, width, fetched, settle } = await room(false, 'economy', false, [], 'lobby', true);
  expect(width()).toBe(2);
  expect(tex.state().quality.early).toBe(0);
  await settle();
  expect(fetched.sort()).toEqual([0, 3]);
});

test('the cover lifts on coarse mips and detail becomes visible only after its upload', async () => {
  const { tex, width, fetched, settle, tick, choose } = await room();
  await settle();
  expect(width()).toBe(2);
  expect(fetched).toEqual([0]);
  choose('ultra');
  expect(tex.settled()).toBe(false);
  await tick();
  expect(tex.state().staged).toBe(1);
  expect(width()).toBe(2);
  await tick();
  expect(width()).toBe(4);
  expect(tex.state().small).toBe(1);
  await tick();
  expect(width()).toBe(8);
  expect(tex.state().small).toBe(0);
  choose('economy');
  await settle();
  expect(width()).toBe(2);
  expect(fetched).toEqual([0, 1, 2]);
});

test('detail starts on the exact resident mip and sharpens without extra uploads or old storage', async () => {
  const { tex, gl, width, uniform, settle, tick, choose } = await room();
  await settle();
  const released = vi.fn();
  uniform.value!.addEventListener('dispose', released);
  uniform.lodBias = { value: 0 };
  choose('balanced');
  await tick();
  expect(gl.texParameterf).not.toHaveBeenCalled();
  await tick();
  expect(width()).toBe(4);
  expect(released).toHaveBeenCalledOnce();
  expect(gl.texParameterf).toHaveBeenLastCalledWith(0x0de1, gl.TEXTURE_MIN_LOD, 1);
  expect(uniform.lodBias.value).toBe(1);
  expect(tex.settled()).toBe(false);
  const uploads = tex.uploads;
  await tick(4);
  expect(uniform.lodBias.value).toBeCloseTo(.5);
  await settle();
  const steps = gl.texParameterf.mock.calls.map((call) => call[2] as number);
  expect(steps.at(-1)).toBe(0);
  expect(steps.slice(1).every((level, i) => level < steps[i])).toBe(true);
  expect(uniform.lodBias.value).toBe(0);
  expect(tex.uploads).toBe(uploads);
  await tick(3);
  expect(gl.texParameterf).toHaveBeenCalledTimes(steps.length);
});

test('overlapping upgrades carry the visible fractional mip across textures and pause in reading mode', async () => {
  const { tex, gl, uniform, doc, settle, tick, choose } = await room();
  await settle();
  choose('ultra');
  await tick(2);
  const released = vi.fn();
  uniform.value!.addEventListener('dispose', released);
  await tick();
  const [before, after] = gl.texParameterf.mock.calls.slice(-2).map((call) => call[2] as number);
  expect(before).toBeLessThan(1);
  expect(after).toBeCloseTo(before + 1);
  expect(released).toHaveBeenCalledOnce();
  expect(tex.state().quality.blending).toBe(1);
  doc.browse = true;
  await tick(2, 3000);
  expect(gl.texParameterf.mock.lastCall?.[2]).toBe(after);
  doc.browse = false;
  await tick();
  expect(gl.texParameterf.mock.lastCall?.[2]).toBeGreaterThan(after - .1);
  const count = gl.texParameterf.mock.calls.length;
  tex.dispose();
  await tick();
  expect(tex.state().quality.blending).toBe(0);
  expect(gl.texParameterf).toHaveBeenCalledTimes(count);
});

test('direct uploads also blend and downgrades clear obsolete clamps', async () => {
  const { tex, gl, width, settle, tick, choose } = await room();
  await settle();
  tex.glFormat = () => null;
  choose('balanced');
  await tick();
  expect(width()).toBe(4);
  expect(gl.compressedTexSubImage2D).not.toHaveBeenCalled();
  expect(gl.texParameterf).toHaveBeenLastCalledWith(0x0de1, gl.TEXTURE_MIN_LOD, 1);
  choose('economy');
  await tick();
  expect(width()).toBe(2);
  expect(tex.state().quality.blending).toBe(0);
  expect(tex.settled()).toBe(true);
});

test('a rapid setting change cancels an outdated swap and retains the usable prefix', async () => {
  const { tex, uniform, width, fetched, settle, tick, choose } = await room();
  await settle();
  const original = uniform.value;
  choose('ultra');
  await tick();
  choose('economy');
  await settle();
  expect(uniform.value).toBe(original);
  choose('ultra');
  await tick(2);
  expect(width()).toBe(4);
  choose('balanced');
  await settle();
  expect(width()).toBe(4);
  expect(fetched).toEqual([0, 1, 2]);
  expect(tex.state().quality.resident).toEqual([0, 1, 0]);
});

test('a new view prioritizes the centered exhibit over the original wide shot', async () => {
  const { tex, scene, uniform, extra, fetched, settle, tick, choose } = await room(false, 'economy', false, ['deck', 'chart']);
  const show = (map: typeof uniform, x: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial({ uniforms: { map } }));
    mesh.position.set(x, 0, z);
    scene.add(mesh);
  };
  show(uniform, 0, -4);
  show(extra[0], -4, 0);
  show(extra[1], 4, 0);
  await settle();
  tex.camera.lookAt(4, 0, 0);
  choose('balanced');
  await tick();
  expect(fetched.slice(0, 4)).toEqual([0, 3, 6, 7]);
  await settle();
});

test.each(['rover', 'clock', 'compute', 'cloud', 'wheel'])('the selected %s leads each detail tier when atlas bounds overlap', async (key) => {
  const { tex, scene, uniform, extra, fetched, settle, choose } = await room(false, 'economy', false, ['center', 'center_f', 'props', 'props_f'], 'projects');
  for (const map of [uniform, ...extra]) scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.ShaderMaterial({ uniforms: { map } })));
  tex.focus(key);
  await settle();
  expect(fetched).toEqual([0, 3, 6, 9, 12]);
  choose('balanced');
  await settle();
  expect(fetched.slice(5, 7)).toEqual(key === 'wheel' ? [4, 7] : [10, 13]);
  choose('ultra');
  await settle();
  expect(fetched.slice(10, 12)).toEqual(key === 'wheel' ? [5, 8] : [11, 14]);
  expect(new Set(fetched).size).toBe(15);
});

test.each([undefined, 'camera'])('the open book gives its lighting and albedo priority until focus changes to %s', async (next) => {
  const { tex, fetched, settle, choose } = await room(false, 'economy', false, ['folio_f', 'folio', 'folio_a'], 'about');
  tex.focus('folio');
  await settle();
  choose('balanced');
  await settle();
  expect(fetched.slice(4)).toEqual([7, 10, 1, 4]);
  tex.focus(next);
  choose('ultra');
  await settle();
  expect(fetched.slice(8)).toEqual([2, 5, 8, 11]);
});

test('switching exhibits puts the latest selection next without restarting active requests', async () => {
  const { tex, fetched, settle, tick, choose } = await room(false, 'economy', false, ['arch', 'props', 'props_f', 'center', 'center_f'], 'projects');
  await settle();
  const request = fetch;
  let resume!: () => void;
  const gate = new Promise<void>((done) => { resume = done; });
  vi.stubGlobal('fetch', async (url: string) => {
    const response = await request(url);
    await gate;
    return response;
  });
  choose('balanced');
  await tick();
  tex.focus('clock');
  tex.focus('wheel');
  expect(fetched.slice(6)).toEqual([1, 4]);
  resume();
  await settle();
  expect(fetched.slice(6)).toEqual([1, 4, 13, 16, 7, 10]);
  tex.focus();
  choose('ultra');
  await settle();
  expect(fetched.slice(12)).toEqual([2, 5, 8, 11, 14, 17]);
});

test('focusing a project respects automatic network limits and other rooms keep their ordering', async () => {
  const saved = await room(false, 'auto', true, ['props', 'props_f'], 'projects');
  saved.tex.focus('compute');
  for (let i = 0; i < 120; i++) saved.tex.frame(16, [9], 1, 0, false);
  await saved.settle();
  expect(saved.fetched).toEqual([0, 3, 6]);
  const other = await room(false, 'economy', false, ['props', 'props_f'], 'lobby');
  other.tex.focus('cloud');
  other.choose('balanced');
  await other.settle();
  expect(other.fetched).toEqual([0, 3, 6, 1, 4, 7]);
});

test('small completed downloads share a GPU frame within a bounded queue', async () => {
  const { tex, width, extra, settle, tick, choose } = await room(false, 'economy', false, ['deck', 'chart', 'panel']);
  await settle();
  choose('balanced');
  await tick();
  expect(tex.state()).toMatchObject({ staged: 4, running: 0 });
  expect(width()).toBe(2);
  await tick();
  expect(width()).toBe(4);
  expect(extra.every((map) => (map.value as THREE.CompressedTexture).image.width === 4)).toBe(true);
  expect(tex.state().quality.blending).toBe(4);
  await settle();
});

test('a burst of small maps stops at the queue limit and resumes after a frame', async () => {
  const names = Array.from({ length: 15 }, (_, i) => 'map' + i);
  const { tex, fetched, settle, tick, choose } = await room(false, 'economy', false, names);
  await settle();
  const request = fetch;
  let active = 0, peak = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    active++;
    peak = Math.max(active, peak);
    const response = await request(url);
    active--;
    return response;
  });
  choose('balanced');
  await tick();
  expect(tex.staged.size).toBeGreaterThanOrEqual(8);
  expect(tex.staged.size).toBeLessThanOrEqual(9);
  expect(peak).toBe(2);
  expect(tex.state().queued).toBeGreaterThan(0);
  await settle();
  expect(new Set(fetched).size).toBe(32);
  expect(fetched).toHaveLength(32);
  expect(tex.state().quality.resident).toEqual([0, 16, 0]);
});

test('animation keeps the original array until every replacement layer is present', async () => {
  const { tex, gl, uniform, width, settle, tick, choose } = await room(true);
  await settle();
  const original = uniform.value;
  const during: (THREE.Texture | null)[] = [];
  gl.compressedTexSubImage3D.mockImplementation(() => { during.push(uniform.value); });
  choose('balanced');
  await tick();
  expect(tex.staged.size).toBe(3);
  expect(uniform.value).toBe(original);
  expect(tex.skyIn(2)).toBe(true);
  expect(gl.texParameterf).not.toHaveBeenCalled();
  await settle();
  expect(during).toHaveLength(9);
  expect(gl.texParameterf).toHaveBeenNthCalledWith(1, 0x8c1a, gl.TEXTURE_MIN_LOD, 1);
  expect(gl.texParameterf).toHaveBeenLastCalledWith(0x8c1a, gl.TEXTURE_MIN_LOD, 0);
  expect(during.every((value) => value === original)).toBe(true);
  expect(width()).toBe(4);
  expect(uniform.value).not.toBe(original);
  expect(tex.state().layers.wall_s.have).toEqual([0, 1, 2]);
});

test('a failed upload in a later layer preserves the complete working array', async () => {
  const { tex, uniform, gl, width, settle, choose } = await room(true);
  await settle();
  const original = uniform.value;
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  gl.compressedTexSubImage3D.mockImplementation((target, level, x, y, z) => { if (z === 1) throw new Error('failed'); });
  choose('ultra');
  await settle();
  expect(uniform.value).toBe(original);
  expect(width()).toBe(2);
  expect(tex.state().layers.wall_s.have).toEqual([0, 1, 2]);
  expect(tex.state().small).toBe(1);
  expect(warn).toHaveBeenCalledOnce();
});

test('background tabs and reading views suspend requests and leaving aborts work in flight', async () => {
  const { tex, doc, width, fetched, settle, tick, choose } = await room();
  await settle();
  doc.hidden = true;
  choose('ultra');
  await tick(3);
  doc.hidden = false; doc.browse = true;
  await tick(3);
  expect(fetched).toEqual([0]);
  const aborted = vi.fn();
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => new Promise((_ok, no) => {
    init.signal?.addEventListener('abort', () => { aborted(); no(new Error('left')); });
  }));
  doc.browse = false;
  await tick();
  expect(tex.state().running).toBe(1);
  tex.dispose();
  await tick();
  expect(aborted).toHaveBeenCalledOnce();
  expect(tex.state()).toMatchObject({ running: 0, queued: 0, staged: 0 });
  expect(width()).toBe(2);
});

test('hiding mid-array defers the next layer and resumes without a duplicate download', async () => {
  const { tex, doc, fetched, width, settle, tick, choose } = await room(true);
  await settle();
  const request = fetch;
  vi.stubGlobal('fetch', async (url: string) => {
    const r = await request(url);
    if (fetched.length === 4) doc.hidden = true;
    return r;
  });
  choose('balanced');
  await tick(3);
  expect(fetched).toEqual([0, 3, 6, 1]);
  expect(tex.state()).toMatchObject({ running: 1, staged: 0 });
  expect(width()).toBe(2);
  doc.hidden = false;
  doc.browse = true;
  await tick();
  expect(fetched).toHaveLength(4);
  doc.browse = false;
  await settle();
  expect(fetched).toEqual([0, 3, 6, 1, 4, 7]);
  expect(width()).toBe(4);
});

test('leaving while a refinement waits for visibility releases the pending task', async () => {
  const { tex, doc, fetched, settle, tick, choose } = await room();
  await settle();
  const request = fetch;
  vi.stubGlobal('fetch', (url: string) => { doc.hidden = true; return request(url); });
  choose('ultra');
  await tick();
  expect(tex.state().running).toBe(1);
  tex.dispose();
  await tick();
  expect(fetched).toEqual([0, 1]);
  expect(tex.state()).toMatchObject({ running: 0, staged: 0, queued: 0 });
});

test('automatic improvements follow measured frame cost without discarding paid detail on a slow frame', async () => {
  const { tex, width, settle, tick } = await room(false, 'auto');
  await settle();
  for (let i = 0; i < 30; i++) tex.frame(16, [9], 1, 0, false);
  await tick(2);
  expect(width()).toBe(4);
  for (let i = 0; i < 100; i++) tex.frame(16, [9], 1, 0, false);
  await settle();
  expect(width()).toBe(8);
  for (let i = 0; i < 30; i++) tex.frame(55, [45], 0.5, 1, false);
  await settle();
  expect(tex.state().quality.target).toBe('economy');
  expect(width()).toBe(8);
});

test('data saver receives the necessary animation layers without detail traffic', async () => {
  const { tex, fetched, settle } = await room(true, 'auto', true);
  for (let i = 0; i < 120; i++) tex.frame(16, [9], 1, 0, false);
  await settle();
  expect(fetched).toEqual([0, 3, 6]);
  expect(tex.state().layers.wall_s.have).toEqual([0, 1, 2]);
  expect(tex.state().quality.target).toBe('economy');
});

test('only current timing records with the same response length confirm fast transfers', async () => {
  const { tex } = await room(false, 'auto');
  const url = tex.url('stream-9');
  const buf = new ArrayBuffer(250000);
  let now = 200;
  const timing = { startTime: now, decodedBodySize: buf.byteLength, transferSize: 0 };
  const read = vi.fn(() => [timing]);
  vi.stubGlobal('performance', { now: () => now, getEntriesByName: read });
  vi.stubGlobal('fetch', async () => {
    now += 100;
    return { ok: true, url, arrayBuffer: async () => buf };
  });
  await tex.fetchUrl(url);
  expect(read).toHaveBeenCalledWith(url, 'resource');
  expect(tex.policy.state().mbps).toBeNull();
  timing.transferSize = buf.byteLength + 300;
  await tex.fetchUrl(url);
  expect(tex.policy.state().mbps).toBeNull();
  timing.startTime = now;
  timing.decodedBodySize--;
  await tex.fetchUrl(url);
  expect(tex.policy.state().mbps).toBeNull();
  timing.startTime = now;
  timing.decodedBodySize++;
  await tex.fetchUrl(url);
  expect(tex.policy.state().mbps).toBe(20);
  vi.stubGlobal('performance', { now: () => now });
  expect(await tex.fetchUrl(url)).toBe(buf);
  vi.stubGlobal('performance', { now: () => now, getEntriesByName: () => { throw new Error('blocked'); } });
  expect(await tex.fetchUrl(url)).toBe(buf);
  expect(tex.policy.state().mbps).toBe(20);
  tex.dispose();
});
