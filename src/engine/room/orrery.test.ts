// Tests of glare filtering, optional rotating reflections and the inspection cameras.
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { afterEach, expect, test, vi } from 'vitest';
import { Q, SKIP } from '../kit/index.ts';
import { createMirror } from '../mirror.ts';
import { RoomFrame, type FrameParts } from './frame.ts';
import { dressModel } from './graph.ts';
import type { SceneInfo } from './info.ts';
import { createLook, glassMat } from './materials.ts';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));
afterEach(() => { Q.delete('livecube'); SKIP.delete('liverefl'); SKIP.delete('cull'); });

function setup(id: 'lobby' | 'projects', model: THREE.Group, live = true, movingReflection = false) {
  const scene = new THREE.Scene();
  const info: SceneInfo = JSON.parse(readFileSync(new URL('../../../assets-src/' + id + '/scene.json', import.meta.url), 'utf8'));
  info.probe = JSON.parse(readFileSync(new URL('../../../assets-src/' + id + '/probe.json', import.meta.url), 'utf8'));
  if (movingReflection) info.chand = { pivot: [0,7.5,0], center: [0,7.5,7.8] };
  const k = createLook(info, { bake: () => ({ value: null }) }, createMirror(true), live, new THREE.Vector3());
  const glass = glassMat(k), screens = { materials: [new THREE.ShaderMaterial()], update() {}, dispose() {} };
  const { liveCam, pivots, survey, arm } = dressModel(id, k, model, scene, screens, glass, [], []);
  scene.updateMatrixWorld(true);
  return { scene, k, liveCam, pivots, glass, survey, arm, info };
}

function lobby() {
  return setup('lobby', new THREE.Group(), true, true);
}

test.each([[undefined, 384], [256, 192], [128, 96]])('the capture keeps the reflected footprint at resolution %s', (resolution, width) => {
  if (resolution) Q.set('livecube', String(resolution));
  const { k, liveCam, glass } = lobby(), u = k.liveU!, rt = k.liveRT!;
  expect([rt.width, rt.height, rt.samples]).toEqual([width, width, 0]);
  expect(rt.texture.generateMipmaps).toBe(true);
  expect(rt.texture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
  expect(rt.texture.type).toBe(THREE.HalfFloatType);
  expect(rt.width / (u.uLiveHalf.value * 2 ** u.uLiveLod.value)).toBeCloseTo(128);
  expect(glass.uniforms.tLive.value).toBe(rt.texture);
  expect(glass.fragmentShader).toContain('uniform sampler2D tLive');
  expect(glass.fragmentShader).toContain('below *= edge*edge');
  expect(glass.fragmentShader).toContain('d.xz*(.5/(d.y*uLiveHalf))');
  const center = u.uLiveC.value, eye = u.uLiveEye.value, r = u.uLiveR.value;
  expect(r / Math.sqrt(center.distanceToSquared(eye) - r*r)).toBeLessThan(u.uLiveHalf.value);
  for (const offset of [[0, 0, 0], [1, 1, -2], [-2, -.5, 1]]) {
    const at = new THREE.Vector3().fromArray(offset).add(center);
    const ndc = at.clone().project(liveCam!), d = at.sub(eye);
    expect(ndc.x).toBeCloseTo(d.x / (d.y * u.uLiveHalf.value));
    expect(ndc.y).toBeCloseTo(d.z / (d.y * u.uLiveHalf.value));
  }
});

for (const id of ['lobby', 'projects'] as const) for (const name of ['room', 'mobile']) {
  const file = new URL('../../../public/assets/' + id + '/' + name + '.glb', import.meta.url);
  test.skipIf(!existsSync(file))(id + '/' + name + ' follows the calibration target and returns to its datum without a live reflection pass', async () => {
    const bytes = readFileSync(file);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    const { scene, k, liveCam, pivots, survey, info } = setup(id, gltf.scene);
    expect([k.liveRT, k.liveBlank, liveCam, pivots.size]).toEqual([null,null,null,0]);
    expect(survey).not.toBeNull();
    const head = scene.getObjectByName('Inspection camera')!;
    expect(head.children.filter(o => o.userData.survey).length).toBeGreaterThan(1);
    const [x,y,z] = info.survey!.center;
    expect(head.position.toArray()).toEqual([x,z,-y]);
    const marker = id === 'lobby' ? new THREE.Vector3(-6.382,5.2,-9) : new THREE.Vector3(-3.68,1.82,-8.73);
    const expected = marker.clone().sub(head.position).normalize();
    const forward = () => new THREE.Vector3(1,0,0).applyQuaternion(head.quaternion);
    const home = forward();
    const cycle = id === 'lobby' ? 20 : 17;
    let prev = home;
    for (let n = 0; n <= cycle * 30; n++) {
      survey!(n/30,marker);
      const next = forward();
      expect(prev.dot(next)).toBeGreaterThan(.99);
      if (n === 150) expect(expected.dot(next)).toBeCloseTo(1,5);
      prev = next;
    }
    expect(forward().dot(home)).toBeCloseTo(1,7);
  });
}

for (const name of ['room','mobile']) {
  const model = new URL('../../../public/assets/projects/' + name + '.glb', import.meta.url);
  test.skipIf(!existsSync(model))(name + ' places both clock plungers under the lens in sequence', async () => {
    const bytes = readFileSync(model);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    SKIP.add('cull');
    const { scene, arm } = setup('projects',gltf.scene);
    const eye = scene.getObjectByName('Imager')!, rig = scene.getObjectByName('Shoulder')!;
    expect(rig.children.length).toBeGreaterThan(2);
    expect(eye.children.length).toBeGreaterThan(1);
    const pos = new THREE.Vector3(), aim = new THREE.Vector3(), bounds = new THREE.Box3();
    const ray = new THREE.Raycaster();
    let prev: THREE.Vector3 | undefined, minimum = Infinity;
    const down = () => aim.set(0,-1,0).transformDirection(eye.matrixWorld);
    const hits: number[] = [];
    for (let i = 0; i <= 420; i++) {
      arm!(i/30);
      scene.updateMatrixWorld(true);
      eye.getWorldPosition(pos);
      if (prev) expect(pos.distanceTo(prev)).toBeLessThan(.028);
      (prev ??= new THREE.Vector3()).copy(pos);
      bounds.setFromObject(eye,true);
      minimum = Math.min(minimum,bounds.min.y);
      if (i===75 || i===181 || i===330) {
        ray.set(pos.clone().addScaledVector(down(),.35),aim);
        const hit = ray.intersectObjects(gltf.scene.children).find(v => !v.object.userData.depthCopy);
        expect(hit).toBeDefined();
        hits.push(hit!.point.y);
      }
    }
    expect(minimum).toBeGreaterThan(1.2);
    expect(hits[0]).toBeCloseTo(1.042,2);
    expect(hits[1]).toBeCloseTo(1.062,2);
    expect(hits[2]).toBeCloseTo(hits[0],5);
    expect(down().y).toBeCloseTo(-1,7);
  });
}

test.each([false, true])('the capture restores the target, background and sampler after one render, error=%s', (fail) => {
  const { scene, k, liveCam } = lobby();
  const frame = new RoomFrame({ scene, k, liveCam } as FrameParts);
  const previous = new THREE.WebGLRenderTarget(), bg = new THREE.Color(.2, .3, .4);
  scene.background = bg;
  const setRenderTarget = vi.fn(), setClearAlpha = vi.fn();
  const render = vi.fn(() => {
    expect(setRenderTarget).toHaveBeenLastCalledWith(k.liveRT);
    expect(scene.background).toBeNull();
    expect(setClearAlpha).toHaveBeenLastCalledWith(0);
    expect(k.liveU!.tLive.value).toBe(k.liveBlank!.texture);
    if (fail) throw new Error('capture failed');
  });
  const renderer = { getClearAlpha: () => .8, getRenderTarget: () => previous, getActiveCubeFace: () => 2, getActiveMipmapLevel: () => 1,
    setRenderTarget, setClearAlpha, render } as unknown as THREE.WebGLRenderer;
  if (fail) expect(() => frame.capture(renderer)).toThrow('capture failed');
  else frame.capture(renderer);
  expect(render).toHaveBeenCalledExactlyOnceWith(scene, liveCam);
  expect(setRenderTarget).toHaveBeenLastCalledWith(previous, 2, 1);
  expect(setClearAlpha).toHaveBeenLastCalledWith(.8);
  expect(scene.background).toBe(bg);
  expect(k.liveU!.tLive.value).toBe(k.liveRT!.texture);
});

test.each([false, true])('glass filters both narrow markings without a live target, live materials=%s', (live) => {
  SKIP.add('liverefl');
  const { glass, k, liveCam } = setup('lobby',new THREE.Group(),live);
  expect([k.liveRT, k.liveBlank, liveCam]).toEqual([null, null, null]);
  expect(glass.fragmentShader).not.toContain('sampler2D tLive');
  expect(glass.fragmentShader).toContain('lineCoverage(j, .004, fwidth(vW.z))');
  const [, scale] = /rimWidth = ([\d.]+)\*fwidth\(vUv.y\)/.exec(glass.fragmentShader)!;
  const [, center, inset, radius] = /lineCoverage\(abs\(vUv.y - ([\d.]+) \+ ([\d.]+)\*rimWidth\), ([\d.]+), rimWidth\)/.exec(glass.fragmentShader)!;
  expect(Number(inset) * Number(scale)).toBeCloseTo(.75);
  for (const footprint of [.003, .015, .04, .08]) {
    const width = footprint * Number(scale);
    const edge = Number(center) - Number(inset) * width + Number(radius) + .5 * width;
    expect(edge).toBeCloseTo(1);
  }
  expect(glass.fragmentShader).toContain('min(1., 2.*radius/fw)');
});
