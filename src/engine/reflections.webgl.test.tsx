// Probe layout and reuse of the room's reflection shader when the filtered texture arrives.
import * as THREE from 'three';
import { expect, test, vi } from 'vitest';
import { prepareProbe, probeEnvironment } from './reflections.ts';
import { programsOf } from './programs.ts';

test('rooms without a fixed probe or a recipient keep their own environment', () => {
  const target = { setEnv: vi.fn() };
  expect(prepareProbe(undefined, target)).toBe(false);
  expect(prepareProbe({ width: 512 }, null, null)).toBe(false);
  expect(target.setEnv).not.toHaveBeenCalled();
});

test('both recipient slots use the same power-of-two CubeUV layout', () => {
  const a = { setEnv: vi.fn() }, b = { setEnv: vi.fn() };
  expect(prepareProbe({ width: 768 }, a, b)).toBe(true);
  const texture: THREE.Texture = a.setEnv.mock.calls[0][0];
  expect(texture.mapping).toBe(THREE.CubeUVReflectionMapping);
  expect(texture.image).toEqual({ height: 512 });
  expect(b.setEnv).toHaveBeenCalledWith(texture);
  expect(texture.version).toBe(0);
});

test('the actual CubeUV texture reuses the program compiled before uploading the probe', ({ skip }) => {
  const canvas = document.createElement('canvas'), context = canvas.getContext('webgl2');
  if (!context) return skip('WebGL 2 is unavailable.');
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, .01, 10);
  const material = new THREE.MeshStandardMaterial(), geometry = new THREE.BoxGeometry();
  const target = { setEnv(texture: THREE.Texture) { material.envMap = texture; material.needsUpdate = true; } };
  const atlas = new THREE.WebGLRenderTarget(384, 512, { depthBuffer: false });
  atlas.texture.mapping = THREE.CubeUVReflectionMapping;
  try {
    camera.position.z = 2;
    scene.add(new THREE.Mesh(geometry, material));
    expect(prepareProbe({ width: 512 }, null, target)).toBe(true);
    renderer.compile(scene, camera);
    const programs = renderer.info.programs?.slice();
    expect(programs).toHaveLength(1);
    expect(renderer.info.memory.textures).toBe(0);
    renderer.initRenderTarget(atlas);
    target.setEnv(atlas.texture);
    renderer.render(scene, camera);
    expect(renderer.info.programs).toHaveLength(1);
    expect(renderer.info.programs?.[0]).toBe(programs?.[0]);
    expect(renderer.info.render.calls).toBe(1);
    expect(context.getError()).toBe(context.NO_ERROR);
  } finally {
    atlas.dispose(); material.dispose(); geometry.dispose(); renderer.dispose(); renderer.forceContextLoss();
  }
});

test('one draw transfers the first probe into the atlas with the correct poles, seam and radiance', ({ skip }) => {
  const canvas = document.createElement('canvas'), context = canvas.getContext('webgl2');
  if (!context || !context.getExtension('EXT_color_buffer_float')) return skip('Floating-point WebGL 2 targets are unavailable.');
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  const width = 512, height = 256;
  const pixels = new Uint8Array(4 * width * height * 2);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    pixels.set([x >> 1, y, 128, 255], 4 * (y * width + x));
  }
  const map = new THREE.DataArrayTexture(pixels, width, height, 2);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true; map.needsUpdate = true;
  const previous = new THREE.WebGLRenderTarget(4, 4);
  renderer.setRenderTarget(previous);
  const atlas = probeEnvironment(renderer, { tRoomSpec: { value: map }, uProbeRange: { value: 4 } }, { width, height });
  try {
    expect(renderer.getRenderTarget()).toBe(previous);
    expect(renderer.info.render.calls).toBe(1);
    expect(atlas.texture.mapping).toBe(THREE.CubeUVReflectionMapping);
    const read = (x: number, y: number) => {
      const pixel = new Uint16Array(4);
      renderer.readRenderTargetPixels(atlas, x, y, 1, 1, pixel);
      return Array.from(pixel, (n) => THREE.DataUtils.fromHalfFloat(n));
    };
    expect(read(64, 64)[0]).toBeCloseTo(2.25, 1);
    expect(read(192, 64)[1]).toBeCloseTo(0, 1);
    expect(read(313, 64)[0]).toBeGreaterThan(3.8);
    expect(read(327, 64)[0]).toBeLessThan(.01);
    expect(read(64, 192)[0]).toBeCloseTo(.25, 1);
    expect(read(192, 192)[1]).toBeCloseTo(4, 1);
    expect(read(320, 192)[0]).toBeCloseTo(1, 1);
    for (const x of [8, 56, 104, 152, 200, 248, 296]) expect(read(x, 456)[2]).toBeCloseTo(1, 1);
    expect(context.getError()).toBe(context.NO_ERROR);
  } finally {
    renderer.setRenderTarget(null);
    previous.dispose(); atlas.dispose(); map.dispose(); programsOf(renderer).dispose();
    renderer.dispose(); renderer.forceContextLoss();
  }
});
