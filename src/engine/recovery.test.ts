// Regression checks for room rendering, adaptive resolution and navigation.
import { expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { shadow } from '../station/surface.ts';
import { Governor } from './governor.ts';
import { same } from './readable.ts';
import { bands } from './room/uploads.ts';
import { createTurn } from './turn.js';
import { RoomFrame, type FrameParts } from './room/frame.ts';
import { chartReflection } from './reflections.ts';
import { uPx } from './kit/index.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));

test('slow frames at minimum resolution do not trigger another resize', () => {
  const min = .4393, g = new Governor({ min, max: 1, tier: 1 });
  g.reset({ tier: 1, scale: min, warm: 0, fx: false });
  for (let i = 0; i < 120; i++) {
    g.update(75);
    expect(g.scale).toBe(min);
  }
});

test('the last upload ends exactly at the byte length', () => {
  expect(bands(28, 488, 4096)).toEqual([{ y: 0, rows: 28, from: 0, to: 488 }]);
});

test('undefined properties still identify distinct states', () => {
  expect(same({ a: undefined }, { b: undefined })).toBe(false);
});

test('fractional route inputs cannot corrupt the heading', () => {
  const { turn } = createTurn({ points: [new THREE.Vector3(0,0,1), new THREE.Vector3(1,0,0)], center: new THREE.Vector3() });
  turn.to(.5, true);
  turn.step(.25);
  expect(turn.angle()).toBe(0);
  turn.step(1);
  expect(turn.heading()).toBe(1);
});

test.each(['bind', 'render'])('failed %s restores both offscreen passes', failure => {
  const scene = new THREE.Scene(), bg = new THREE.Color(), material = new THREE.MeshBasicMaterial();
  scene.background = bg;
  scene.overrideMaterial = material;
  const previous = new THREE.WebGLRenderTarget(), px = uPx.value;
  const setRenderTarget = vi.fn((target) => { if (target !== previous && failure === 'bind') throw Error('bind'); });
  const renderer = { getRenderTarget: () => previous, getActiveCubeFace: () => 3, getActiveMipmapLevel: () => 1,
    setRenderTarget, autoClearColor: true, render() { throw Error('render'); } } as unknown as THREE.WebGLRenderer;
  const frame = new RoomFrame({ scene, PORTAL: new THREE.Vector3(), sunNow: new THREE.Vector3(0,1,0),
    k: { shadow: { cam: new THREE.OrthographicCamera(), mat: null, rt: null }, shadowHalf: 2,
      uSunVP: { value: new THREE.Matrix4() } } } as unknown as FrameParts);
  expect(() => frame.prepass(renderer)).toThrow(failure);
  expect(scene.overrideMaterial).toBe(material);
  expect(renderer.autoClearColor).toBe(true);
  expect(setRenderTarget).toHaveBeenLastCalledWith(previous, 3, 1);
  setRenderTarget.mockClear();
  const chart = chartReflection(new THREE.Vector3(), 1, { rt: previous, size: new THREE.Vector2(640,480), pxPerRad: { value: 100 } });
  expect(() => chart.draw(renderer, scene, new THREE.PerspectiveCamera())).toThrow(failure);
  expect(scene.background).toBe(bg);
  expect(uPx.value).toBe(px);
  expect(setRenderTarget).toHaveBeenLastCalledWith(previous, 3, 1);
  chart.dispose();
});

test('a failed exterior shadow pass retries the same pose', () => {
  const scene = new THREE.Scene(), material = new THREE.MeshBasicMaterial();
  scene.overrideMaterial = material;
  const render = vi.fn().mockImplementationOnce(() => { throw Error('draw'); });
  const setRenderTarget = vi.fn();
  const pass = shadow({ getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    render, setRenderTarget } as unknown as THREE.WebGLRenderer, scene, 16);
  expect(() => pass.cast(0, 1)).toThrow('draw');
  expect(scene.overrideMaterial).toBe(material);
  expect(setRenderTarget).toHaveBeenLastCalledWith(null, 0, 0);
  pass.cast(0, 1);
  pass.cast(0, 1);
  expect(render).toHaveBeenCalledTimes(2);
  pass.dispose();
});
