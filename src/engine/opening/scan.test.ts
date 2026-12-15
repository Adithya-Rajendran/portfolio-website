// Optical scan placement, cancellation and reduced motion in the 3D reader.
import { PerspectiveCamera, Quaternion, Scene } from 'three';
import { expect, test, vi } from 'vitest';
import { dispose, uTime, V } from '../kit/index.ts';
import { createReader } from '../reader3d.ts';
import type { ReadSource } from '../types-f4c.d.ts';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('../kit/motion.ts', async (load) => ({ ...await load<typeof import('../kit/motion.ts')>(), reducedMotion: () => false }));
vi.mock('../kit/canvas.ts', async (load) => ({
  ...await load<typeof import('../kit/canvas.ts')>(),
  canvas2d: (width: number, height: number) => ({
    canvas: { width, height }, measureText: (value: string) => ({ width: value.length * 23 }),
    fillRect() {}, fillText() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
  }),
}));

function scan(w: number, h: number, prop = false) {
  const scene = new Scene(), camera = new PerspectiveCamera(70, w / h, .05, 100);
  camera.position.set(0, .15, 3);
  camera.updateMatrixWorld();
  const reader = createReader({ scene, camera, view: () => [w, h], text: { read: 'Read', scanning: 'Scanning' }, pointer: () => null, titleOf: () => null });
  const source: ReadSource = {
    url: '/portfolio/personal-website/', facing: V(0, 0, 1), foot: () => V(0, -.3, .6),
    sheet: { parent: null, position: V(0, .47, .25), size: [2.48, 2.6], quaternion: new Quaternion() },
    bodies: prop ? [{ size: [1, 1, 1], position: V(), quaternion: new Quaternion() }] : undefined,
  };
  reader.offer(() => source);
  const field = reader.root.getObjectByName('ScanField')!;
  const glyph = reader.root.getObjectByName('ReadGlyph')!;
  const step = (t: number) => {
    reader.update(uTime.value = t);
    scene.updateMatrixWorld();
  };
  uTime.value = 0;
  reader.pose();
  return { camera, field, glyph, reader, step, close: () => { reader.dispose(); dispose(scene); } };
}

test.each([[320, 568], [390, 844], [844, 390], [1440, 900]])('the scanning label and its optics fit a %i × %i view and release on cancel', (w, h) => {
  const { camera, field, glyph, reader, step, close } = scan(w, h);
  expect(field.visible).toBe(false);
  expect(reader.read()).toBe(true);
  step(.2);
  expect(field.visible).toBe(true);
  expect(glyph.visible).toBe(true);
  expect(reader.root.getObjectByName('ScanSheet')?.visible).toBe(true);
  const p = V();
  for (const x of [-1.5, 1.5]) for (const y of [-.5, .5]) {
    glyph.localToWorld(p.set(x, y, 0)).project(camera);
    expect(Math.abs(p.x)).toBeLessThan(.94);
    expect(Math.abs(p.y)).toBeLessThan(.97);
  }
  reader.close();
  for (let i = 1; i < 12; i++) step(.2 + i * .1);
  expect(field.visible).toBe(false);
  expect(reader.root.getObjectByName('ScanFan')?.visible).toBe(false);
  close();
});

test('a prop keeps its own scan geometry and an immediate reveal skips the optical field', () => {
  const { field, glyph, reader, step, close } = scan(1280, 720, true);
  reader.read();
  step(.32);
  expect(field.visible).toBe(true);
  expect(glyph.visible).toBe(false);
  expect(reader.root.getObjectByName('ScanBody')?.visible).toBe(true);
  expect(reader.root.getObjectByName('ScanSheet')?.visible).toBe(false);
  reader.close();
  reader.offer(null);
  step(.5);
  expect(field.visible).toBe(false);
  close();
  const instant = scan(390, 844);
  instant.reader.read();
  instant.reader.revealNow();
  instant.reader.content(true);
  instant.step(.016);
  expect(instant.field.visible).toBe(false);
  expect(instant.reader.state()).toBe('open');
  instant.close();
});
