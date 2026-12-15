// Extent, fallback and per-camera visibility tests for packed rooms and their index blocks.
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { expect, test } from 'vitest';
import { bounds } from '../../../tools/pack-visibility.mjs';
import { roomVisibility } from './visibility.ts';

function fixture() {
  const scene = new THREE.Scene(), g = new THREE.BufferGeometry();
  const source = new THREE.InterleavedBuffer(new Uint16Array([
    255, 256, 0, 0, 256, 511, 1, 0, 511, 290, 5, 0,
    50240, 0, 65535, 0, 50000, 512, 0, 0, 50500, 1024, 65534, 0,
  ]), 4);
  const p = new THREE.InterleavedBufferAttribute(source, 3, 0);
  const index = new THREE.Uint16BufferAttribute(Array.from({ length: 10 * 768 + 3 }, (_, i) => i % 3 + (i >= 768 && i < 10 * 768 ? 3 : 0)), 1);
  g.setAttribute('position', p);
  g.setIndex(index);
  const mat = new THREE.ShaderMaterial(), mesh: THREE.Mesh = new THREE.Mesh(g, mat);
  const depth: THREE.Mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ colorWrite: false }));
  depth.userData.depthCopy = true;
  mesh.userData.cull = bounds(index, p);
  mesh.add(depth);
  scene.add(mesh);
  scene.updateMatrixWorld(true);
  return { scene, mesh, mat, depth, g, index, p };
}

function checkBounds(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute, packed: ReturnType<typeof bounds>) {
  const bytes = Buffer.from(packed.data, 'base64');
  expect(bytes.length).toBe(Math.ceil(index.count / packed.size) * 6);
  expect(packed.count).toBe(index.count);
  for (let i = 0; i < index.count; i++) {
    const k = Math.floor(i / packed.size) * 6;
    for (let axis = 0; axis < 3; axis++) {
      const at = p.getComponent(index.getX(i), axis);
      if (at < bytes[k + axis] * 256 || at >= (bytes[k + axis + 3] + 1) * 256) throw Error('Outside block at index ' + i);
    }
  }
}

test('every vertex stays inside the packed bounds, including the incomplete last block', () => {
  const { mesh, index, p } = fixture();
  checkBounds(p, index, mesh.userData.cull);
});

test('color and depth use the same ordered ranges and recompute them for every camera', () => {
  const { scene, mesh, mat, depth, g } = fixture();
  roomVisibility(scene, [[mesh, mat]]);
  expect(mesh.material).toEqual([mat]);
  expect(Array.isArray(depth.material)).toBe(true);
  expect(depth.geometry).toBe(g);
  function seen(x: number) {
    const camera = new THREE.OrthographicCamera(-800, 800, 1200, -1200, .1, 100000);
    camera.position.set(x, 0, 70000);
    camera.updateMatrixWorld();
    scene.onBeforeRender(null!, scene, camera, null!, null!, null!);
    return g.groups.map(r => [r.start, r.count]);
  }
  expect(seen(0)).toEqual([[0, 768], [7680, 3]]);
  expect(seen(50000)).toEqual([[768, 6912]]);
  expect(seen(25000)).toEqual([]);
  expect(seen(0)).toEqual([[0, 768], [7680, 3]]);
  expect(g.index!.count).toBe(7683);
});

test('old models and invalid bounds retain their full, single-material draw', () => {
  for (const bad of [undefined, { count: 12 }, { size: 0 }, { data: '?' }, { data: '' }]) {
    const { scene, mesh, mat, depth, g } = fixture();
    mesh.userData.cull = bad && { ...mesh.userData.cull, ...bad };
    roomVisibility(scene, [[mesh, mat]]);
    expect(mesh.material).toBe(mat);
    expect(Array.isArray(depth.material)).toBe(false);
    expect(g.groups).toHaveLength(0);
  }
});

for (const room of ['writing', 'projects']) for (const name of ['room', 'mobile']) {
  const file = new URL('../../../public/assets/' + room + '/' + name + '.glb', import.meta.url);
  test.skipIf(!existsSync(file))(room + ' ' + name + ' contains every vertex in its installed packed ranges', async () => {
    const bytes = readFileSync(file);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    let checked = 0;
    scene.traverse(o => {
      if (!(o instanceof THREE.Mesh) || !o.parent?.userData.grp || !o.geometry.index) return;
      const { index, attributes: { position } } = o.geometry;
      const expected = bounds(index, position);
      if (o.parent.userData.cull) expect(o.parent.userData.cull).toEqual(expected);
      checkBounds(position, index, expected);
      checked += index.count;
    });
    expect(checked).toBeGreaterThan(0);
  });
}
