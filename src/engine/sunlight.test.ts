// Tests of the window shadow pass for fixed and moving objects.
import * as THREE from 'three';
import { expect, test, vi } from 'vitest';
import { windowShadowPass } from './sunlight.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));

function setup(fixed: boolean) {
  const target = new THREE.WebGLRenderTarget(32, 32, { depthTexture: new THREE.DepthTexture(32, 32) });
  const sun = new THREE.Vector3(0.1, 0.4, -1).normalize();
  const renderer = {} as THREE.WebGLRenderer, draw = vi.fn();
  const pass = windowShadowPass(target, sun, fixed, draw);
  return { target, sun, renderer, draw, pass };
}

test('a fixed room keeps its map only while the sun direction matches exactly', () => {
  const { renderer, sun, draw, pass } = setup(true);
  const original = sun.clone();
  for (let i = 0; i < 120; i++) pass(renderer);
  expect(draw).toHaveBeenCalledTimes(1);
  sun.x += Number.EPSILON;
  pass(renderer);
  pass(renderer);
  expect(draw).toHaveBeenCalledTimes(2);
  sun.copy(original);
  pass(renderer);
  expect(draw).toHaveBeenCalledTimes(3);
});

test('a moving object needs a new map on every frame, even with fixed sunlight', () => {
  const { renderer, draw, pass } = setup(false);
  expect(pass).toBe(draw);
  for (let i = 0; i < 5; i++) pass(renderer);
  expect(draw).toHaveBeenCalledTimes(5);
});

test('a different renderer, a target resize and target disposal each require a fresh draw', () => {
  const { renderer, target, draw, pass } = setup(true);
  const other = {} as THREE.WebGLRenderer;
  pass(renderer);
  pass(other);
  pass(other);
  target.setSize(64, 64);
  pass(other);
  target.dispose();
  pass(other);
  expect(draw.mock.calls).toEqual([[renderer], [other], [other], [other]]);
});

test('a failed draw cannot leave a valid map for the previous sun direction', () => {
  const { renderer, sun, draw, pass } = setup(true);
  const original = sun.clone();
  pass(renderer);
  sun.set(0, 1, 0);
  draw.mockImplementationOnce(() => { throw new Error('draw failed'); });
  expect(() => pass(renderer)).toThrow('draw failed');
  sun.copy(original);
  pass(renderer);
  pass(renderer);
  expect(draw).toHaveBeenCalledTimes(3);
});
