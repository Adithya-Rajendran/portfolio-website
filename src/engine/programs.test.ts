// Unit tests of ProgramLibrary: which retired materials it keeps, what it strips, and what it lets go at the cap.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ProgramLibrary, PROGRAM_CAP } from './programs.ts';

function owner() {
  const state = new WeakMap<object, Record<string, unknown>>();
  return { properties: { get(o: object): Record<string, unknown> { let s = state.get(o); if (!s) { s = {}; state.set(o, s); } return s; } } };
}

function compiled(o: ReturnType<typeof owner>, ...keys: string[]) {
  const material = new THREE.ShaderMaterial({ uniforms: { tMap: { value: new THREE.Texture() } } });
  o.properties.get(material).programs = new Map(keys.map((k) => [k, {}]));
  o.properties.get(material).uniforms = material.uniforms;
  const disposed = vi.fn();
  material.addEventListener('dispose', disposed);
  return { material, disposed };
}

describe('ProgramLibrary', () => {
  it('keeps the first material of a program and disposes a later one with the same program', () => {
    const o = owner(), lib = new ProgramLibrary(o, 4);
    const a = compiled(o, 'k1'), b = compiled(o, 'k1');
    lib.retire(a.material); lib.retire(b.material);
    expect(a.disposed).not.toHaveBeenCalled();
    expect(b.disposed).toHaveBeenCalledTimes(1);
    expect(lib.size).toBe(1);
  });

  it('disposes a material that never had a program', () => {
    const o = owner(), lib = new ProgramLibrary(o, 4), m = new THREE.MeshBasicMaterial(), disposed = vi.fn();
    m.addEventListener('dispose', disposed);
    lib.retire(m);
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(lib.size).toBe(0);
  });

  it('does not dispose a kept material that is retired a second time', () => {
    const o = owner(), lib = new ProgramLibrary(o, 4), a = compiled(o, 'k1');
    lib.retire(a.material); lib.retire(a.material);
    expect(a.disposed).not.toHaveBeenCalled();
    expect(lib.size).toBe(1);
  });

  it('drops the references of a kept material to textures, uniforms and hooks', () => {
    const o = owner(), lib = new ProgramLibrary(o, 4), a = compiled(o, 'k1');
    a.material.onBeforeCompile = () => {};
    a.material.userData = { big: new Float32Array(8) };
    lib.retire(a.material);
    expect(a.material.uniforms).toEqual({});
    expect(o.properties.get(a.material).uniforms).toEqual({});
    expect(Object.hasOwn(a.material, 'onBeforeCompile')).toBe(false);
    expect(a.material.userData).toEqual({});
  });

  it('keeps the uniforms object of a kept material that is not a shader material, without its textures', () => {
    const o = owner(), lib = new ProgramLibrary(o, 4), m = new THREE.MeshBasicMaterial({ map: new THREE.Texture() });
    const own = { map: { value: m.map }, diffuse: { value: new THREE.Color() } };
    o.properties.get(m).programs = new Map([['k1', {}]]);
    o.properties.get(m).uniforms = own;
    lib.retire(m);
    expect(m.map).toBeNull();
    expect(o.properties.get(m).uniforms).toBe(own);
    expect(own.map.value).toBeNull();
    expect(own.diffuse.value).toBeInstanceOf(THREE.Color);
  });

  it('lets the least recently used material go when the programs pass the cap', () => {
    const o = owner(), lib = new ProgramLibrary(o, 2);
    const a = compiled(o, 'k1'), b = compiled(o, 'k2'), again = compiled(o, 'k1'), c = compiled(o, 'k3');
    lib.retire(a.material); lib.retire(b.material); lib.retire(again.material); lib.retire(c.material);
    expect(a.disposed).not.toHaveBeenCalled();
    expect(b.disposed).toHaveBeenCalledTimes(1);
    expect(c.disposed).not.toHaveBeenCalled();
    expect(lib.size).toBe(2);
  });

  it('disposes every kept material when it is disposed', () => {
    const o = owner(), lib = new ProgramLibrary(o), a = compiled(o, 'k1'), b = compiled(o, 'k2');
    lib.retire(a.material); lib.retire(b.material); lib.dispose();
    expect(a.disposed).toHaveBeenCalledTimes(1);
    expect(b.disposed).toHaveBeenCalledTimes(1);
    expect(lib.size).toBe(0);
    expect(lib.cap).toBe(PROGRAM_CAP);
  });
});
