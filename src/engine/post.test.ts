// Tests of bloom compilation, offscreen post passes and presentation.
import * as THREE from 'three';
import { expect, test, vi } from 'vitest';
import { Post, type PostOptions } from './post.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));

function fixture(options: PostOptions = {}) {
  const initial = new THREE.WebGLRenderTarget(16, 16);
  let target: THREE.WebGLRenderTarget | null = initial;
  const log: unknown[] = [];
  const compile = vi.fn(async (scene: THREE.Scene) => { log.push(target); return scene; });
  const render = vi.fn((mesh: THREE.Mesh) => { log.push([mesh.material, target, renderer.autoClear]); });
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; },
    compileAsync: compile, render, autoClear: true,
  } as unknown as THREE.WebGLRenderer;
  const post = new Post(renderer, {
    levels: 3,
    effects: { uniforms: {}, pars: '', compose: '', targets: () => ({}), bloom: () => log.push('bloom'), final: () => log.push('final') },
    ...options,
  });
  post.setSize(320, 180);
  return { post, renderer, log, compile, render, initial };
}

test('bloom compiles once on its offscreen target without blocking use of the previous target', async () => {
  const { renderer, initial, post, log, compile } = fixture();
  const built = Promise.withResolvers<THREE.Scene>();
  compile.mockImplementationOnce((scene) => { log.push(renderer.getRenderTarget()); return built.promise.then(() => scene); });
  const first = post.precompileBloom(), second = post.precompileBloom();
  expect(renderer.getRenderTarget()).toBe(initial);
  const scene = compile.mock.calls[0][0];
  expect(log).toEqual([post.bloom[0]]);
  expect(scene.children.map(q => (q as THREE.Mesh).material)).toEqual([post.mPre, post.mDown, post.mUp]);
  expect(scene.children.every(q => !q.frustumCulled)).toBe(true);
  built.resolve(scene);
  await Promise.all([first, second]);
  post.setSize(780, 400);
  await post.precompileBloom();
  expect(compile).toHaveBeenCalledTimes(1);
});

test('a failed bloom compile restores the previous target and a later room can retry', async () => {
  const { renderer, initial, post, compile } = fixture();
  compile.mockImplementationOnce(() => { throw new Error('link failed'); });
  await expect(post.precompileBloom()).rejects.toThrow('link failed');
  expect(renderer.getRenderTarget()).toBe(initial);
  compile.mockRejectedValueOnce(new Error('build failed'));
  await expect(post.precompileBloom()).rejects.toThrow('build failed');
  expect(renderer.getRenderTarget()).toBe(initial);
  await post.precompileBloom();
  expect(compile).toHaveBeenCalledTimes(3);
});

test.each([
  [true, true, THREE.UnsignedInt101111Type],
  [true, false, THREE.HalfFloatType],
  [false, false, THREE.UnsignedByteType],
] as const)('staged and synchronous frames use the same targets and draw order with HDR=%s and packed=%s', (hdr, packed, type) => {
  const { post, renderer, log } = fixture({ hdr, packed });
  const [a, b, c] = post.bloom;
  expect([post.scene, a, b, c].every(rt => rt.texture.type === type)).toBe(true);
  post.renderOffscreen(2.5);
  expect(log).toEqual([
    [post.mPre, a, false], [post.mDown, b, false], [post.mDown, c, false], 'bloom',
    [post.mUp, b, false], [post.mUp, a, false], 'final',
  ]);
  expect(renderer.getRenderTarget()).toBe(a);
  expect(renderer.autoClear).toBe(true);
  const u = post.mFinal.uniforms;
  expect(u.tScene.value).toBe(post.scene.texture);
  expect(post.mPre.uniforms.t.value).toBe(u.tScene.value);
  expect(u.tBloom.value).toBe(a.texture);
  expect(u.uTime.value).toBe(2.5);
  expect(u.uPx.value.toArray()).toEqual([1 / 320, 1 / 180]);
  post.present();
  expect(renderer.getRenderTarget()).toBeNull();
  expect(renderer.autoClear).toBe(true);
  expect(log.at(-1)).toEqual([post.mFinal, null, false]);
  const staged = log.splice(0);
  post.render(2.5);
  expect(log).toEqual(staged);
});

test('a frame without bloom retains its final effect and the renderer clear setting', () => {
  const { post, renderer, log } = fixture();
  renderer.autoClear = false;
  post.render(1, true);
  expect(log).toEqual(['final', [post.mFinal, null, false]]);
  expect(renderer.autoClear).toBe(false);
});

test('an interruption in either stage restores automatic clearing', () => {
  const { post, renderer, render } = fixture();
  render.mockImplementationOnce(() => { throw new Error('offscreen'); });
  expect(() => post.renderOffscreen(1)).toThrow('offscreen');
  expect(renderer.autoClear).toBe(true);
  post.renderOffscreen(2);
  render.mockImplementationOnce(() => { throw new Error('present'); });
  expect(() => post.present()).toThrow('present');
  expect(renderer.autoClear).toBe(true);
});

test.each([0, 4])('the temporal filter alternates its targets and discards history after a cut or resize at %i samples', (msaa) => {
  const { post } = fixture({ msaa, temporal: true });
  const camera = new THREE.PerspectiveCamera(59, 16 / 9, .3, 3000);
  camera.position.set(1.2, 5, 4); camera.updateMatrixWorld();
  const u = post.temporal!.material.uniforms;
  expect(post.scene.depthTexture).toBeInstanceOf(THREE.DepthTexture);
  expect(post.scene.resolveDepthBuffer).toBe(true);
  post.render(0, false, camera);
  const first = post.mFinal.uniforms.tScene.value;
  expect(u.uBlend.value).toBe(0);
  expect(u.tLast.value).toBe(post.scene.texture);
  expect(u.tDepth.value).toBe(post.scene.depthTexture);
  expect(first).not.toBe(post.scene.texture);
  expect(post.mPre.uniforms.t.value).toBe(first);
  const world = new THREE.Vector3(.4, 1.5, -14);
  const old = world.clone().project(camera);
  camera.position.x += .23;
  camera.lookAt(0, 1, -8);
  camera.setViewOffset(320, 180, 1.4, -.6, 320, 180);
  camera.updateMatrixWorld();
  post.render(.016, false, camera);
  expect(u.uBlend.value).toBe(1);
  expect(u.tLast.value).toBe(first);
  expect(world.clone().project(camera).applyMatrix4(u.uPrevious.value).distanceTo(old)).toBeLessThan(1e-10);
  const second = post.mFinal.uniforms.tScene.value;
  expect(second).not.toBe(first);
  expect(post.mPre.uniforms.t.value).toBe(second);
  post.render(.032, false, camera);
  expect(u.tLast.value).toBe(second);
  expect(post.mFinal.uniforms.tScene.value).toBe(first);
  post.temporal!.reset();
  post.render(.048, false, camera);
  expect(u.uBlend.value).toBe(0);
  post.render(.064, false, camera);
  expect(u.uBlend.value).toBe(1);
  post.setSize(240, 460);
  post.render(.08, false, camera);
  expect(u.uBlend.value).toBe(0);
  expect(u.uPixel.value.toArray()).toEqual([1 / 240, 1 / 460]);
  post.render(.096, false, camera);
  post.setMSAA(msaa ? 0 : 4);
  post.render(.112, false, camera);
  expect(u.uBlend.value).toBe(0);
  const dispose = vi.spyOn(post.temporal!.material, 'dispose');
  post.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(u.tLast.value).toBeNull();
});

test('the post dither is anchored to the output pixel as time advances', () => {
  const { post } = fixture();
  const shader = post.mFinal.fragmentShader;
  expect(shader).toContain('dot(gl_FragCoord.xy');
  expect(shader.slice(shader.indexOf('void main()'))).not.toMatch(/\buTime\b/);
});

test('supersampling resolves at the display size and drops stale history when either grid changes', () => {
  const { post } = fixture({ temporal: true });
  const u = post.temporal!.material.uniforms;
  const camera = new THREE.PerspectiveCamera();
  function draw(w: number, h: number, outputW: number, outputH: number) {
    post.setSize(w, h, outputW, outputH);
    post.render(0, false, camera);
    expect(u.uBlend.value).toBe(0);
    const width = Math.min(w, outputW), height = Math.min(h, outputH);
    expect(u.uPixel.value.toArray()).toEqual([1 / width, 1 / height]);
    expect(post.mFinal.uniforms.uPx.value).toEqual(u.uPixel.value);
    expect(post.mFinal.uniforms.tScene.value.image).toMatchObject({ width, height });
    expect(u.tNow.value.image).toMatchObject({ width: w, height: h });
    post.setSize(w, h, outputW, outputH);
    post.render(.016, false, camera);
    expect(u.uBlend.value).toBe(1);
    return u.uTap.value.toArray();
  }
  expect(draw(480, 270, 320, 180)).toEqual([.28 / 320, .28 / 180]);
  expect(draw(480, 270, 240, 135)).toEqual([.28 / 240, .28 / 135]);
  expect(draw(250, 140, 240, 135)).toEqual([1 / 240 - 1 / 250, 1 / 135 - 1 / 140]);
  expect(draw(240, 135, 640, 360)).toEqual([0, 0]);
  post.dispose();
});
