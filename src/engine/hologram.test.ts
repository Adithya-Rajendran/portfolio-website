// Framing and reader handoff of the Atrium projection on desktop and narrow displays.
import { BufferGeometry, Mesh, PerspectiveCamera, Scene, ShaderMaterial } from 'three';
import { expect, test, vi } from 'vitest';
import { createHologram, stationFrame } from './hologram.ts';
import { dispose, V } from './kit/index.ts';
import { tanHalf } from './kit/view.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('./kit/motion.ts', async (load) => ({ ...await load<typeof import('./kit/motion.ts')>(), reducedMotion: () => false }));
vi.mock('./kit/canvas.ts', async (load) => ({
  ...await load<typeof import('./kit/canvas.ts')>(),
  canvas2d: (width: number, height: number) => ({
    canvas: { width, height }, measureText: (value: string) => ({ width: value.length * 15 }), fillRect() {}, fillText() {},
  }),
}));

function table() {
  const scene = new Scene(), camera = new PerspectiveCamera();
  let size: [number, number] = [1440, 900];
  const holo = createHologram({ scene, view: () => size, position: V(0, 1.65, -7.5), text: { title: 'Station design', station: ['Arcadia', 'Laboratory'] } });
  const model = scene.getObjectByName('Arcadia')!, field = scene.getObjectByName('StationField')!;
  const frame = (w: number, h: number) => {
    size = [w, h];
    camera.aspect = w / h;
    camera.fov = Math.min(96, 360 / Math.PI * Math.atan(tanHalf(59) * Math.max(1, 16 / 9 / camera.aspect)));
    const target = V();
    holo.frameCamera(camera.position, target, camera);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return stationFrame(w, h, camera.fov, .92);
  };
  return { scene, holo, model, camera, field, frame };
}

test('both rotors and all four utility wing pairs fit the dial through a full counter-rotation', () => {
  const { camera, holo, scene, model, frame } = table();
  holo.setExpanded(true);
  let time = 0;
  for (let i = 0; i < 30; i++) holo.update(time += .1);
  const p = V();
  for (const [w, h] of [[320, 568], [390, 844], [568, 320], [844, 390], [768, 1024], [1024, 625], [1280, 720], [1280, 800], [1440, 900], [1920, 1080]]) {
    const { y, r } = frame(w, h);
    let dx = 0, dy = 0;
    for (let i = 0; i < 12; i++) {
      holo.update(time += 2.5);
      scene.updateMatrixWorld();
      model.traverse((item) => {
        if (!(item instanceof Mesh) || !(item.geometry instanceof BufferGeometry) || !(item.material instanceof ShaderMaterial) || !item.material.vertexColors) return;
        const positions = item.geometry.attributes.position;
        for (let j = 0; j < positions.count; j++) {
          p.fromBufferAttribute(positions, j).applyMatrix4(item.matrixWorld).project(camera);
          dx = Math.max(dx, Math.abs(p.x) * w / 2);
          dy = Math.max(dy, Math.abs((1 - p.y) * h / 2 - y));
        }
      });
    }
    const label = w + ' × ' + h;
    expect(Math.max(dx, dy), label).toBeLessThanOrEqual(r + .1);
    expect(Math.min(dx, dy), label).toBeGreaterThan(r * .73);
    expect(y - dy, label).toBeGreaterThan(51);
    const panels = w >= 920 && h >= 625;
    expect(h - y - dy, label).toBeGreaterThanOrEqual(h <= 500 ? 63 : panels ? (h < 800 ? 52 : 60) : 168);
    if (panels) expect(w / 2 - dx, label).toBeGreaterThan(Math.min(275, Math.max(201, w * .18)) + Math.min(w * .03, 40));
    if (w / h < .8 || h >= 720 && w / h >= 1.6) {
      const fraction = 2 * Math.max(dx, dy) / Math.min(w, h);
      expect(fraction, label).toBeGreaterThanOrEqual(.85);
      expect(fraction, label).toBeLessThanOrEqual(.90);
    }
  }
  dispose(scene);
});

test('the field stays lit through the scan and releases on close or cancellation', () => {
  const { holo, field, frame, scene } = table();
  frame(390, 844);
  expect(field.visible).toBe(false);
  holo.setExpanded(true);
  for (let i = 1; i <= 20; i++) holo.update(i / 10);
  expect(field.visible).toBe(true);
  expect(holo.cover.value).toBeCloseTo(1);
  holo.setExpanded(false, { reads: true });
  for (let i = 1; i <= 4; i++) holo.update(2 + i / 10);
  expect(field.visible).toBe(true);
  for (let i = 5; i <= 24; i++) holo.update(2 + i / 10);
  expect(field.visible).toBe(false);
  holo.setExpanded(true);
  holo.update(4.5);
  expect(field.visible).toBe(true);
  holo.setExpanded(false);
  for (let i = 1; i <= 24; i++) holo.update(4.5 + i / 10);
  expect(field.visible).toBe(false);
  expect(holo.cover.value).toBeCloseTo(0);
  dispose(scene);
});
