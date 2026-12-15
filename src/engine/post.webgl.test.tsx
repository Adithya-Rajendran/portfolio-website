// WebGL checks of nonfinite colors and finite HDR limits in the two scene sampling passes.
import * as THREE from 'three';
import { expect, test } from 'vitest';
import { Post } from './post.ts';

test('bloom and presentation discard nonfinite colors and keep valid HDR pixels', ({ skip }) => {
  const canvas = document.createElement('canvas'), context = canvas.getContext('webgl2');
  if (!context?.getExtension('EXT_color_buffer_float')) return skip('Floating-point WebGL 2 targets are unavailable.');
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  const post = new Post(renderer, { msaa: 0, levels: 1, look: { threshold: 0, bloom: 0, grain: 0, vignette: 0 } });
  const pixels = new Float32Array([
    0, 0, 0, 1, 2, 4, 8, 1, -1, 72, 3.4e38, 1,
    NaN, 4, 8, 1, 2, Infinity, 8, 1, 2, 4, -Infinity, 1,
  ]);
  const width = pixels.length / 4;
  const scene = new THREE.DataTexture(pixels, width, 1, THREE.RGBAFormat, THREE.FloatType);
  const target = new THREE.WebGLRenderTarget(width, 1, { type: THREE.FloatType, depthBuffer: false });
  try {
    scene.needsUpdate = true;
    post.mPre.uniforms.t.value = post.mFinal.uniforms.tScene.value = scene;
    post.mPre.uniforms.knee.value = 0;
    for (const pass of [post.mPre, post.mFinal]) {
      post._pass(pass, target);
      const output = new Float32Array(pixels.length);
      renderer.readRenderTargetPixels(target, 0, 0, width, 1, output);
      expect(context.getError()).toBe(context.NO_ERROR);
      expect(output.every(Number.isFinite)).toBe(true);
      expect(output[4]).toBeGreaterThan(0.1);
      for (let pixel = 3; pixel < width; pixel++) {
        for (let c = 0; c < 3; c++) expect(output[pixel * 4 + c]).toBeCloseTo(output[c], 2);
      }
      if (pass === post.mPre) {
        for (const [i, expected] of [2, 4, 8, 1, 0, 64, 64].entries()) expect(output[i + 4]).toBeCloseTo(expected, 3);
      }
    }
  } finally {
    scene.dispose(); target.dispose(); post.dispose(); renderer.dispose(); renderer.forceContextLoss();
  }
});
