// Geometry, rotor synchronization, deployment, reduced motion and cleanup of the Arcadia model.
import * as THREE from 'three';
import { expect, test, vi } from 'vitest';
import design from '../../../station/design.json';
import { dispose } from '../kit/index.ts';
import { displays, intervals } from './displays.ts';
import { Instrument, wheelControls } from './instrument.ts';
import { maquette } from './maquette.ts';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));

function setup(still = false) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const lens = new Instrument(camera, still), rig = maquette(scene, camera, still);
  const drive = { rpm: 2, angle: 0, spread: 0, split: false, fold: false };
  const parts = design.spin.rotors.map(({ id }) => scene.getObjectByName('Rotor ' + id) as THREE.Mesh);
  const body = scene.getObjectByName('Fixed spine')!;
  const wings = ['Solar arrays', 'Radiators'].map(name => scene.getObjectByName(name)!.children[0] as THREE.InstancedMesh);
  const start = () => lens.show({ ...displays.wheel, drive }, { left: 0, top: 0, right: 640, bottom: 640, x: 0, y: 0, width: 640, height: 640 });
  let time = 2;
  rig.update(time);
  const advance = (frames = 1) => { for (let j = 0; j < frames; j++) rig.update(time += .05); };
  return { scene, camera, lens, rig, drive, parts, body, wings, start, advance };
}

test('the two independently driven rotors share the same shell, stay on their tracks and leave the spine stationary', () => {
  const { scene, parts, body, drive, start, advance } = setup();
  const point = new THREE.Vector3(0, design.structure.rimOuter / 100, 0);
  const startAngles = parts.map(p => p.rotation.x), axis = body.getWorldPosition(new THREE.Vector3());
  expect(parts[0].geometry).toBe(parts[1].geometry);
  parts.forEach((mesh, index) => {
    const marker = displays.wheel.marks[index * intervals];
    expect(mesh.localToWorld(point.clone()).distanceTo(new THREE.Vector3().fromArray(marker))).toBeLessThan(.0001);
  });
  start();
  advance(20);
  expect(drive.angle).toBeCloseTo(Math.PI / 15);
  parts.forEach((mesh, i) => expect(mesh.rotation.x - startAngles[i]).toBeCloseTo(design.spin.rotors[i].sign * drive.angle));
  drive.rpm = 0;
  advance(5);
  expect(drive.angle).toBeCloseTo(Math.PI / 15);
  expect(body.getWorldPosition(new THREE.Vector3())).toEqual(axis);
  const batches: THREE.Mesh[] = [];
  scene.traverse(obj => { if (obj instanceof THREE.Mesh) batches.push(obj); });
  expect(batches).toHaveLength(7);
  for (const { geometry } of batches) {
    geometry.computeBoundingSphere();
    expect(Number.isFinite(geometry.boundingSphere!.radius)).toBe(true);
    expect(geometry.attributes.position.count).toBeLessThan(65535);
  }
});

test('the rings slide out, the wing hinges fold and closing the instrument restores the model', () => {
  const { camera, parts, wings, lens, rig, drive, start, advance } = setup();
  const span = () => wings.map((panels) => {
    const matrix = new THREE.Matrix4();
    panels.getMatrixAt(5, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix).setX(0).length();
  });
  const open = span();
  start();
  drive.rpm = 0;
  drive.split = drive.fold = true;
  advance();
  expect(rig.settled()).toBe(false);
  expect(drive.spread).toBeGreaterThan(0);
  expect(drive.spread).toBeLessThan(1);
  advance(30);
  expect(rig.settled()).toBe(true);
  expect(drive.spread).toBe(1);
  span().forEach((r, i) => expect(r).toBeLessThan(open[i] / 2));
  expect(parts[0].position.x - parts[1].position.x).toBeGreaterThan(2);
  lens.show(null);
  advance(30);
  expect(wheelControls.has(camera)).toBe(false);
  expect(span()).toEqual(open);
  expect(parts[0].position.x - parts[1].position.x).toBeCloseTo(.84);
});

test('reduced motion stays stationary until playback and skips assembly motion, including on cleanup', () => {
  const { scene, camera, wings, parts, lens, drive, start, advance } = setup(true);
  const angle = parts[0].rotation.x;
  advance(20);
  expect(parts[0].rotation.x).toBe(angle);
  start();
  drive.split = true;
  advance();
  expect(drive.spread).toBe(1);
  expect(parts[0].rotation.x).toBeGreaterThan(angle);
  lens.clear(50);
  advance();
  expect(wheelControls.has(camera)).toBe(false);
  expect(parts[0].position.x).toBeCloseTo(.42);
  const release = vi.fn();
  wings.forEach(o => o.addEventListener('dispose', release));
  dispose(scene);
  expect(release).toHaveBeenCalledTimes(2);
});
