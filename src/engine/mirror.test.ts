// The floor reflection preserves hidden overlays, mesh visibility and lighting uniforms.
import * as THREE from 'three';
import { expect, test, vi } from 'vitest';
import { uMirror, uPx } from './kit/index.ts';
import { createMirror, renderMirror, setFloors } from './mirror.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));

test('the mirror never reopens an inactive telescope or reader, including on an interrupted frame', () => {
  const floor = new THREE.Mesh(new THREE.BoxGeometry(4, .1, 4));
  const lens = new THREE.Mesh(), reader = new THREE.Group(), window = new THREE.Mesh();
  const room: Parameters<typeof renderMirror>[2] = { scene: new THREE.Scene(), info: { floor: { rough: [.1, .2] } }, floors: [floor], hidden: [lens, reader, window] };
  room.scene.add(floor, lens, reader, window);
  setFloors(room.floors);
  const camera = new THREE.PerspectiveCamera(60, 1, .1, 100);
  camera.position.set(0, 2, 4); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const mirror = createMirror(true), px = uPx.value;
  lens.visible = false; reader.visible = false;
  let passes = 0;
  const renderer = { setRenderTarget() {}, render() {
    passes++;
    expect([floor, lens, reader, window].every((o) => !o.visible)).toBe(true);
    if (passes === 2) throw new Error('interrupted');
  } } as unknown as THREE.WebGLRenderer;
  renderMirror(renderer, mirror, room, camera);
  expect(passes).toBe(1);
  expect([floor.visible, lens.visible, reader.visible, window.visible]).toEqual([true, false, false, true]);
  lens.visible = true;
  expect(() => renderMirror(renderer, mirror, room, camera)).toThrow('interrupted');
  expect([floor.visible, lens.visible, reader.visible, window.visible]).toEqual([true, true, false, true]);
  expect(uMirror.value).toBe(0);
  expect(uPx.value).toBe(px);
  expect(mirror.restore).toHaveLength(0);
  mirror.rt.dispose();
  floor.geometry.dispose();
});
