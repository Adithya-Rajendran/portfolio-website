// Tests of work lights, their radiance and the sampling mode of the floor mirror.
import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { uMirror } from '../kit/index.ts';
import { createMirror } from '../mirror.ts';
import { dressModel } from './graph.ts';
import { bakedMat, createLook, floorMat } from './materials.ts';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));
afterEach(() => { uMirror.value = 0; });

function fixture(id = 'projects', name = 'EM_work3', vertical = false, hdr = true) {
  const scene = new THREE.Scene(), model = new THREE.Group(), mirror = createMirror(hdr);
  const source = new THREE.MeshPhysicalMaterial({ name, emissive: new THREE.Color(1, .84, .66), emissiveIntensity: 20 });
  const mesh: THREE.Mesh = new THREE.Mesh(new THREE.BoxGeometry(9200, 40, 140), source);
  if (vertical) mesh.rotation.z = Math.PI / 2;
  model.position.set(0, 6.96, -7); model.scale.setScalar(.001); model.add(mesh);
  const look = createLook({
    cam: [0, 0, 0], tgt: [0, 1, 0], hdr_range: 8, em: {}, floor: { ior: 1.5, rough: [.2, .24], tile: 2 },
  }, { bake: () => ({ value: null }) }, mirror, false, new THREE.Vector3());
  dressModel(id, look, model, scene, { materials: [], update() {}, dispose() {} }, new THREE.ShaderMaterial(), [], []);
  return { material: mesh.material, source, mirror };
}

test('work lights keep the original radiance and use their world dimensions', () => {
  const { source, material } = fixture();
  expect(material).toBeInstanceOf(THREE.ShaderMaterial);
  const u = (material as THREE.ShaderMaterial).uniforms;
  expect(u.uLight.value.toArray()).toEqual([20, 16.8, expect.closeTo(13.2)]);
  expect(source.emissive.toArray()).toEqual([1, .84, .66]);
  expect(u.uCenter.value.toArray()).toEqual([0, 6.96, -7]);
  expect(u.uHalf.value.toArray()).toEqual([expect.closeTo(4.6), expect.closeTo(.02), expect.closeTo(.07)]);
});

test('an eight-bit reflection limits the source before applying coverage', () => {
  const { material, source } = fixture('projects', 'EM_work0', false, false);
  expect((material as THREE.ShaderMaterial).uniforms.uLight.value.toArray()).toEqual([1, 1, 1]);
  expect(source.emissiveIntensity).toBe(20);
});

test('only a single-sample mirror uses the pixel coverage of a strip', () => {
  const { material, mirror } = fixture();
  const { uFilter, uSize } = (material as THREE.ShaderMaterial).uniforms;
  mirror.rt.samples = 0;
  expect(uFilter.value).toBe(false);
  uMirror.value = 1;
  expect(uFilter.value).toBe(true);
  mirror.size.set(101, 218);
  expect(uSize.value.toArray()).toEqual([101, 218]);
  mirror.rt.samples = 4;
  expect(uFilter.value).toBe(false);
  mirror.rt.samples = 0;
  uMirror.value = 0;
  expect(uFilter.value).toBe(false);
});

test.each([
  ['writing', 'EM_work3', false],
  ['projects', 'EM_mark3', false],
  ['projects', 'EM_workshop', false],
  ['projects', 'EM_work3', true],
] as const)('keeps the original material for %s %s vertical=%s', (id, name, vertical) => {
  const { material, source } = fixture(id, name, vertical);
  expect(material).toBe(source);
});

test.each([true, false])('the book applies one print to light from every direction with live reflections %s', (live) => {
  const look = createLook({
    cam: [0, 0, 0], tgt: [0, 1, 0], hdr_range: 8, em: {}, floor: { ior: 1.55, rough: [.12, .15], tile: 1.2 },
    spin: { axis: [0, 1, 0], phases: 6, layered: ['folio', 'props'] },
    finish: { groups: ['folio', 'props'] }, irradiance: ['folio'],
  }, { bake: () => ({ value: null }) }, createMirror(true), live, new THREE.Vector3());
  const page = bakedMat(look, { value: null }, 'folio').fragmentShader;
  const other = bakedMat(look, { value: null }, 'props').fragmentShader;
  expect(page.match(/texture2D\(tAlb, vUv\)/g)).toHaveLength(1);
  expect(page).toContain('c *= a.rgb*a.rgb;');
  expect(page.indexOf('c *= a.rgb')).toBeGreaterThan(page.indexOf('c += mix(dec(texture(sk'));
  expect(page.indexOf('c *= a.rgb')).toBeLessThan(page.indexOf('if (open > 0.)'));
  expect(other).not.toContain('c *= a.rgb');
  expect(other.match(/texture2D\(tAlb, vUv\)/g)).toHaveLength(1);
});

function floorShader(group: string) {
  const look = createLook({
    cam: [0, 0, 0], tgt: [0, 1, 0], hdr_range: 8, em: {}, floor: { ior: 1.55, rough: [.12, .15], tile: 1.2 },
    spin: { axis: [0, 1, 0], phases: 6, layered: ['floorN'] },
  }, { bake: () => ({ value: null }) }, createMirror(true), true, new THREE.Vector3());
  return floorMat(look, { value: null }, group).fragmentShader;
}

test('diffuse and specular sunlight on the floor share one shadow lookup', () => {
  const lookup = /windowVisibility\(vW\b/g;
  expect(floorShader('floorN').match(lookup)).toHaveLength(1);
  expect(floorShader('floorF')).not.toMatch(lookup);
});

test('the filtered reflection has unit gain on a uniform light source', () => {
  const shader = floorShader('floorN');
  const [, gain, divisor] = /R \*= ([\d.]+)\/([\d.]+)/.exec(shader)!;
  const tails = [...shader.matchAll(/lod \+ [23]\.0\)\.rgb\)\*([\d.]+)/g)].map(m => Number(m[1]));
  const gaussian = Array.from({ length: 9 }, (_, i) => Math.exp(-2.5 * ((i - 4) / 4) ** 2));
  expect(gaussian.reduce((a, b) => a + b, 0) * Number(gain) / Number(divisor) + 2 * tails.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
});
