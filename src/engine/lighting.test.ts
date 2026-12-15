// Tests of lens image loading, shader selection, program reuse and the depth pass of the lighting effects.
import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { Lighting, type FxName } from './lighting.ts';
import { Post, postFormat } from './post.ts';
import { createMirror } from './mirror.ts';
import { dressModel } from './room/graph.ts';
import { createLook } from './room/materials.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));

function fixture(effects: FxName[] = ['shafts', 'haze', 'streaks', 'lens']) {
  const decode = Promise.withResolvers<void>();
  const images: ImageStub[] = [];
  class ImageStub {
    src = '';
    decoding = '';
    fetchPriority = '';
    constructor() { images.push(this); }
    decode() { return decode.promise; }
  }
  vi.stubGlobal('Image', ImageStub);
  const initial = new THREE.WebGLRenderTarget(8, 8);
  let target: THREE.WebGLRenderTarget | null = initial;
  const compile = vi.fn(async (scene: THREE.Scene) => scene);
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; },
    compileAsync: compile,
  } as unknown as THREE.WebGLRenderer;
  const lighting = new Lighting(postFormat(true, true), new Set(effects));
  const post = new Post(renderer, { effects: lighting, msaa: 0 });
  post.setFXAA(true);
  lighting.use(new THREE.PerspectiveCamera());
  const pass = vi.spyOn(post, '_pass').mockImplementation(() => {});
  function lens() {
    pass.mockClear();
    lighting.final(post);
    expect(pass).toHaveBeenCalledTimes(1);
    const combine = pass.mock.calls[0][0] as THREE.ShaderMaterial;
    return combine.uniforms.tDirt.value as THREE.Texture | null;
  }
  const shaders = (index: number) => compile.mock.calls[index][0].children.map(mesh => (mesh as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>).material);
  return { lighting, post, renderer, compile, shaders, initial, images, decode, lens };
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test.each([true, false])('the lighting pass draws one copy of a baked surface for parent depthWrite=%s', writesDepth => {
  const { lighting, post, renderer } = fixture(['haze']);
  const scene = new THREE.Scene(), model = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1), new THREE.ShaderMaterial());
  wall.userData.grp = 'wall';
  wall.position.z = -4;
  model.add(wall);
  const look = createLook({
    cam: [0, 0, 0], tgt: [0, 1, 0], hdr_range: 8, em: {}, floor: { ior: 1.5, rough: [0.1, 0.3], tile: 1 },
  }, { bake: () => ({ value: null }) }, createMirror(false), false, new THREE.Vector3());
  dressModel('test', look, model, scene, { materials: [], update() {}, dispose() {} }, new THREE.ShaderMaterial(), [], []);
  const copy = wall.children[0] as THREE.Mesh;
  const other = new THREE.Mesh(wall.geometry, new THREE.MeshBasicMaterial({ colorWrite: false }));
  wall.add(other);
  wall.material.depthWrite = writesDepth;
  scene.updateMatrixWorld(true);
  post.setSize(960, 540);
  lighting.setLevel('full', post);
  const drawn: number[] = [];
  renderer.render = (root, camera) => {
    root.traverseVisible(o => { if (o instanceof THREE.Mesh && o.layers.test(camera.layers)) drawn.push(o.id); });
  };
  lighting.prepass(renderer, scene, post);
  expect(drawn).toEqual([writesDepth ? wall.id : copy.id, other.id]);
  expect(copy.layers.isEnabled(0)).toBe(true);
  expect(copy.renderOrder).toBe(-1);
  expect(copy.geometry).toBe(wall.geometry);
  expect(wall.material.depthWrite).toBe(writesDepth);
});

test('the first frame and shader preparation do not wait for the optional lens image', async () => {
  const { lighting, post, renderer, images, decode, lens } = fixture();
  expect(images).toHaveLength(0);
  lighting.setLevel('cheap', post);
  await Promise.all([post.precompile(), lighting.precompile(renderer)]);
  expect(images).toHaveLength(1);
  expect(images[0]).toMatchObject({ decoding: 'async', fetchPriority: 'low' });
  expect(images[0].src).toMatch(/\/lens\.webp$/);
  expect(lens()).toBeNull();
  decode.resolve();
  await decode.promise;
  const texture = lens()!;
  expect(texture.image).toBe(images[0]);
  expect(texture.flipY).toBe(false);
  expect(texture.colorSpace).toBe(THREE.NoColorSpace);
  expect(texture.generateMipmaps).toBe(false);
  expect(texture.minFilter).toBe(THREE.LinearFilter);
  expect(texture.magFilter).toBe(THREE.LinearFilter);
  const dispose = vi.spyOn(texture, 'dispose');
  lighting.setLevel('off', post);
  lighting.setLevel('full', post);
  expect(lens()).toBe(texture);
  expect(images).toHaveLength(1);
  lighting.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

test('an opaque eyepiece suppresses the room effects until the lens opens again', () => {
  const { lighting, post, renderer, lens } = fixture(['haze']);
  const scene = new THREE.Scene();
  lighting.setLevel('cheap', post);
  const passes = vi.spyOn(post, '_pass');
  lighting.prepass(renderer, scene, post, 1);
  lighting.final(post);
  expect(lighting.uniforms.uRoom.value).toBe(0);
  expect(passes).not.toHaveBeenCalled();
  lighting.prepass(renderer, scene, post, .4);
  expect(lighting.uniforms.uRoom.value).toBeCloseTo(.6);
  expect(lens()).toBeNull();
  lighting.prepass(renderer, scene, post);
  expect(lighting.uniforms.uRoom.value).toBe(1);
  lighting.dispose();
});

test('a failed lens decode leaves the other effects active and the lens sampler neutral', async () => {
  const { lighting, post, images, decode, lens } = fixture();
  lighting.setLevel('cheap', post);
  decode.reject(new Error('decoder unavailable'));
  await Promise.resolve();
  expect(lens()).toBeNull();
  lighting.setLevel('full', post);
  expect(lens()).toBeNull();
  expect(images).toHaveLength(1);
  expect(post.mFinal.defines).toHaveProperty('FX_STREAKS');
});

test('a late decode cannot attach a lens texture to a disposed station', async () => {
  const { lighting, post, decode } = fixture();
  lighting.setLevel('full', post);
  const { combine } = lighting.warmSet(false);
  lighting.dispose();
  decode.resolve();
  await decode.promise;
  expect(combine.uniforms.tDirt.value).toBeNull();
});

test('the disabled effects and a room without a window skip unnecessary work', async () => {
  const { lighting, post, renderer, compile, images } = fixture(['shafts']);
  lighting.setLevel('off', post);
  await lighting.precompile(renderer);
  lighting.setLevel('cheap', post);
  await lighting.precompile(renderer);
  expect(compile).not.toHaveBeenCalled();
  expect(images).toHaveLength(0);
  expect(post.sceneDepth).toBe(false);
});

test('a lower lighting level releases the separate depth pass and unused streaks even at the same resolution', () => {
  const { lighting, post } = fixture();
  post.setSize(1280, 720);
  lighting.setLevel('full', post);
  lighting.bloom(post);
  const targets = lighting.targets();
  const depth = vi.spyOn(targets['fx-depth'][0], 'dispose');
  const streak = targets['fx-streaks'].map((target) => vi.spyOn(target, 'dispose'));
  const counts = () => streak.map((s) => s.mock.calls.length);
  lighting.setLevel('cheap', post);
  lighting.bloom(post);
  expect(depth).toHaveBeenCalledTimes(1);
  expect(counts()).toEqual([0, 0, 0, 0, 1]);
  post.setSize(1120, 630);
  lighting.bloom(post);
  expect(counts()).toEqual([1, 1, 1, 1, 1]);
  expect(depth).toHaveBeenCalledTimes(1);
  lighting.setLevel('full', post);
  lighting.bloom(post);
  expect(targets['fx-depth'][0].width).toBe(560);
  expect(targets['fx-streaks'][4].width).toBe(17);
});

test('the active lighting passes compile once per variant and reuse programs across rooms', async () => {
  const { lighting, post, renderer, initial, compile, shaders } = fixture(['shafts', 'haze', 'streaks']);
  lighting.setLevel('cheap', post);
  const first = lighting.precompile(renderer);
  expect(renderer.getRenderTarget()).toBe(initial);
  await first;
  expect(shaders(0)).toHaveLength(3);
  expect(shaders(0)[0].defines).toEqual({ FX_HAZE: 1 });
  lighting.setLevel('full', post);
  await lighting.precompile(renderer);
  expect(compile).toHaveBeenCalledTimes(1);
  lighting.setRoom({ shadow: new THREE.Texture(), density: 1, reach: 5, dust: 0.5, readSun() {}, showCone() {}, litDust() {} }, post);
  await lighting.precompile(renderer);
  expect(shaders(1)).toHaveLength(2);
  expect(shaders(1)[1].defines).toEqual({ FX_SHAFTS: 1, FX_HAZE: 1 });
  lighting.setRoom(null, post);
  await lighting.precompile(renderer);
  expect(compile).toHaveBeenCalledTimes(2);
});

test('only the current final shader compiles on entry, with other variants available for hidden preparation', async () => {
  const { lighting, post, renderer, initial, compile, shaders } = fixture();
  lighting.setLevel('cheap', post);
  const active = { FXAA: 1, FX_BUFFER: 1, FX_LENS: 1, FX_STREAKS: 1 };
  post.mFinal.uniforms.tScene.value = post.scene.texture;
  const work = post.precompile();
  expect(renderer.getRenderTarget()).toBe(initial);
  await work;
  expect(shaders(0)).toHaveLength(1);
  expect(shaders(0)[0].defines).toEqual(active);
  expect(shaders(0)[0].uniforms).toEqual({});
  const { variants } = lighting.warmSet(true);
  expect(variants).toHaveLength(4);
  await post.precompile(variants);
  expect(shaders(1)).toHaveLength(3);
  expect(post.mFinal.defines).toEqual(active);
  expect(lighting.level).toBe('cheap');
  post.setFXAA(false);
  lighting.setLevel('full', post);
  await post.precompile();
  expect(compile).toHaveBeenCalledTimes(2);
});

test('the cheap lighting fallback compiles once and leaves the visible pass alone', async () => {
  const { lighting, post, renderer, initial, compile, shaders } = fixture();
  lighting.setLevel('cheap', post);
  await post.precompile();
  const current = { ...post.mFinal.defines };
  await post.precompile([lighting.fallbackVariant()]);
  expect(shaders(1)).toHaveLength(1);
  expect(shaders(1)[0].defines).toEqual({ FXAA: 1 });
  expect(post.mFinal.defines).toEqual(current);
  expect(lighting.level).toBe('cheap');
  expect(renderer.getRenderTarget()).toBe(initial);
  lighting.setLevel('off', post);
  expect(post.mFinal.defines).toEqual({ FXAA: 1 });
  await post.precompile();
  expect(compile).toHaveBeenCalledTimes(2);
});

test('a failed shader build restores the previous target and can be retried', async () => {
  const { lighting, post, renderer, initial, compile } = fixture(['streaks']);
  lighting.setLevel('cheap', post);
  compile.mockImplementationOnce(() => { throw new Error('link failed'); });
  await expect(post.precompile()).rejects.toThrow('link failed');
  expect(renderer.getRenderTarget()).toBe(initial);
  await post.precompile();
  compile.mockRejectedValueOnce(new Error('compile failed'));
  await expect(lighting.precompile(renderer)).rejects.toThrow('compile failed');
  expect(renderer.getRenderTarget()).toBe(initial);
  await lighting.precompile(renderer);
  expect(compile).toHaveBeenCalledTimes(4);
});
