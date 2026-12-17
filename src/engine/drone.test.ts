// The Library's book bindings, drone flight, moving joints and shadow geometry.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { approach, route, sample } from './courier.ts';
import { createDrone } from './drone.ts';
import { reducedMotion } from './kit/motion.ts';
import { B, dispose, V } from './kit/index.ts';
import { createLibrary } from './library.ts';
import type { ScreenCard } from './screens.ts';
import type { SceneInfo } from './room/info.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('./kit/motion.ts', async (load) => ({ ...await load<typeof import('./kit/motion.ts')>(), reducedMotion: vi.fn(() => false) }));
vi.mock('./kit/canvas.ts', async (load) => ({
  ...await load<typeof import('./kit/canvas.ts')>(),
  canvas2d: (width: number, height: number) => ({
    canvas: { width, height }, measureText: (value: string) => ({ width: value.length * 14 }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}),
    createImageData: () => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData() {},
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, moveTo() {}, lineTo() {}, closePath() {},
    beginPath() {}, stroke() {}, fill() {}, fillRect() {}, strokeRect() {}, fillText() {}, arc() {}, ellipse() {},
  }),
}));

afterEach(() => { vi.restoreAllMocks(); });

function drone(batch = true) {
  return createDrone({ scene: new THREE.Scene(), dock: V(-1, 1, 0), deliver: V(0, 1.5, 2), slots: [V(3, 2, -2)],
    volumes: [{ slug: 'test', url: '/test', title: 'A book', date: '', minutes: 5, description: '', sections: [], tags: [] }] }, batch);
}

function geometry(root: THREE.Group) {
  const surfaces = new Map<string, number[][]>(), point = V(), normal = V(), matrix = new THREE.Matrix3();
  let calls = 0, shadows = 0, indices = 0;
  root.updateMatrixWorld(true);
  root.traverseVisible((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    calls++;
    if (m.layers.isEnabled(1)) shadows++;
    indices += m.geometry.index.count;
    const key = [m.material.type, m.material.color.getHex(), m.material.opacity, m.layers.mask].join('/');
    const values = surfaces.get(key) ?? [[], [], [], [], [], []];
    surfaces.set(key, values);
    matrix.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < m.geometry.attributes.position.count; i++) {
      m.getVertexPosition(i, point).applyMatrix4(m.matrixWorld);
      normal.fromBufferAttribute(m.geometry.attributes.normal, i).applyNormalMatrix(matrix);
      values[0].push(point.x); values[1].push(point.y); values[2].push(point.z);
      values[3].push(normal.x); values[4].push(normal.y); values[5].push(normal.z);
    }
  });
  return { calls, shadows, indices, surfaces };
}

test('instant delivery positions both clickable pages before the next frame', () => {
  vi.mocked(reducedMotion).mockReturnValueOnce(true);
  const d = drone();
  d.root.updateMatrixWorld(true);
  d.fetch(0);
  expect(d.open()).toBe(0);
  const book = d.book()!;
  const pages = () => {
    const result: number[][] = [];
    book.traverseVisible((node) => {
      if (node instanceof THREE.Mesh && node.morphTargetInfluences) result.push(node.matrixWorld.toArray());
    });
    return result;
  };
  const first = pages();
  expect(first).toHaveLength(2);
  d.update(1 / 60);
  d.root.updateMatrixWorld(true);
  expect(pages()).toEqual(first);
  d.fetch(null);
  expect(d.book()).toBeNull();
  expect(d.root.position.toArray()).toEqual([-1, 1, 0]);
  dispose(d.root);
});

test('rigid batches keep the same surfaces through flight, delivery, page opening and return', () => {
  const joined = drone();
  const separate = drone(false);
  function compare() {
    const a = geometry(joined.root), b = geometry(separate.root);
    expect(a.calls).toBeLessThan(b.calls - 50);
    expect(a.shadows).toBeLessThan(b.shadows - 50);
    expect(a.indices).toBe(b.indices);
    expect(a.surfaces.size).toBe(b.surfaces.size);
    let error = 0;
    for (const [key, attributes] of a.surfaces) {
      attributes.forEach((values, i) => {
        const expected = b.surfaces.get(key)![i];
        expect(values.length).toBe(expected.length);
        values.sort((x, y) => x - y); expected.sort((x, y) => x - y);
        for (let j = 0; j < values.length; j++) error = Math.max(error, Math.abs(values[j] - expected[j]));
      });
    }
    expect(error).toBeLessThan(1e-6);
  }
  compare();
  joined.fetch(0); separate.fetch(0);
  for (let i = 1; i <= 100; i++) {
    joined.update(i / 10); separate.update(i / 10);
    if (i === 50) {
      expect(joined.open()).toBe(0);
      joined.fetch(null); separate.fetch(null);
    }
    if ([5, 24, 30, 50, 53, 100].includes(i)) compare();
  }
  expect(joined.held()).toBe(-1);
  dispose(joined.root); dispose(separate.root);
});

test('replaced and retained geometry is released once, including the hidden book', () => {
  const release = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose'), { root } = drone();
  const replaced = release.mock.calls.length, retained = new Set<THREE.BufferGeometry>();
  root.traverse((o) => { if (o instanceof THREE.Mesh) retained.add(o.geometry); });
  expect(replaced).toBeGreaterThan(50);
  dispose(root);
  expect(release).toHaveBeenCalledTimes(replaced + retained.size);
  expect(new Set(release.mock.contexts).size).toBe(release.mock.calls.length);
  expect(new Set(release.mock.contexts.slice(replaced))).toEqual(retained);
});

test('every shelf route clears the gallery and the reader in both directions', () => {
  const info: SceneInfo = JSON.parse(readFileSync(new URL('../../assets-src/writing/scene.json', import.meta.url), 'utf8'));
  const { dock, deliver, slots } = info.drone!;
  const shelves = slots.map(B).map(approach);
  const positions = [...shelves, B(dock), B(deliver)];
  for (const from of positions) for (const to of positions) {
    if (from === to) continue;
    const q = route(from, to), p = V();
    let nearRail = 0, nearReader = Infinity;
    for (let i = 0; i <= 120; i++) {
      sample(q, i / 120, p);
      if (p.y > 2.87 && p.y < 5.02) nearRail = Math.max(nearRail, Math.abs(p.x));
      if (p.y < 2.15) nearReader = Math.min(nearReader, Math.hypot(p.x - 3.21, p.z + 2.31));
    }
    expect(nearRail).toBeLessThan(4.54);
    expect(nearReader).toBeGreaterThan(1.02);
    expect(p.distanceTo(to)).toBeLessThan(1e-6);
  }
});

test.each([20, 60])('the departing drone clears the reader promptly and returns each book at %i fps', (fps) => {
  const info: SceneInfo = JSON.parse(readFileSync(new URL('../../assets-src/writing/scene.json', import.meta.url), 'utf8'));
  const { dock, deliver, slots } = info.drone!;
  const volumes = slots.slice(0, 4).map((_, i) => ({ slug: String(i), url: '/test', title: 'A book', date: '', minutes: 5, description: '', sections: [], tags: [] }));
  const d = createDrone({ scene: new THREE.Scene(), dock: B(dock), deliver: B(deliver), slots: slots.map(B), volumes });
  let frame = 0;
  function advance(seconds: number) {
    for (let i = 0; i < seconds * fps; i++) d.update(++frame / fps);
  }
  for (let i = 0; i < volumes.length; i++) {
    d.fetch(i);
    advance(3.5);
    expect(d.open()).toBe(i);
    d.fetch(null);
    advance(.3);
    expect(d.root.position.distanceTo(B(deliver))).toBeGreaterThan(.55);
    expect(d.open()).toBe(-1);
    advance(3.5);
    expect(d.held()).toBe(-1);
    expect(d.root.position.distanceTo(B(dock))).toBeLessThan(.006);
  }
  dispose(d.root);
});

test('the pickup carriage completes its stroke before a new request takes effect', () => {
  const d = drone();
  let t = 0;
  d.fetch(0);
  while (!d.book() && t < 2) d.update(t += 1/90);
  const tray = d.book()!.parent!;
  expect(tray.position.z).toBeCloseTo(-.35);
  expect(d.book()!.position.z).toBeLessThan(-.46);
  d.fetch(null);
  for (let i = 0; i < 5; i++) d.update(t += 1/90);
  expect(d.held()).toBe(0);
  for (let i = 0; i < 210; i++) d.update(t += 1/90);
  expect(tray.position.z).toBeCloseTo(0);
  expect(d.held()).toBe(-1);
  expect(d.root.position.distanceTo(V(-1,1,0))).toBeLessThan(.006);
  dispose(d.root);
});

test('the Library releases its cover canvases after compiled materials surrender their uniforms', () => {
  const list = ['catalogue', 'memory', 'homelab', 'lxc', 'kubernetes'].map(name => ({ name, url: '/' + name })) as ScreenCard[];
  const books = createLibrary({ list, footer: '' }, 4, .9, .75);
  const textures = books.materials.map(m => m.uniforms.map.value as THREE.CanvasTexture);
  const freed = textures.map(tex => vi.spyOn(tex, 'dispose'));
  expect(new Set(textures).size).toBe(5);
  for (const tex of textures) {
    expect(tex.flipY).toBe(false);
    expect(tex.image.width / tex.image.height).toBeCloseTo(.336 / .466);
    expect(tex.userData.canvas).toBe(tex.image);
  }
  textures[0].dispose();
  for (const material of books.materials) material.uniforms = {};
  books.dispose();
  for (const release of freed) expect(release).toHaveBeenCalledTimes(1);
  for (const tex of textures) expect(tex.image.width * tex.image.height).toBe(1);
});
