// The service robot models, camera visibility, download fallback and room exit.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { B, dispose } from '../kit/index.ts';
import type { Look } from './materials.ts';
import { machines } from './machines.ts';
import fleet from './machines.json';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));
afterEach(() => vi.unstubAllGlobals());

function room(id: keyof typeof fleet, small: boolean) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, .1, 40);
  const spec = fleet[id][0], foot = B(spec.foot);
  camera.position.copy(foot).add(new THREE.Vector3(0,.8,7));
  function point(z: number) {
    camera.lookAt(camera.position.clone().add(new THREE.Vector3(0,0,z)));
    camera.updateMatrixWorld();
  }
  const service = machines(id, scene, {} as Look, camera, small);
  const figure = () => scene.getObjectByName('Machine ' + spec.name);
  const request = vi.fn(async (path: string, _init: RequestInit) => {
    const [file, version] = path.split('?v=');
    const bytes = readFileSync(new URL('../../../public/' + file, import.meta.url));
    expect(createHash('sha256').update(bytes).digest('hex').slice(0,12)).toBe(version);
    return new Response(new Uint8Array(bytes));
  });
  vi.stubGlobal('fetch', request);
  point(-1);
  return { scene, service, request, spec, figure, point };
}

for (const id of Object.keys(fleet) as (keyof typeof fleet)[]) {
  for (const tier of ['near','far'] as const) {
    test(id + ' animates one ' + tier + ' mesh only when in view', async () => {
      const { scene, service, request, spec, figure, point } = room(id, tier === 'far');
      point(1);
      service.update(.1);
      expect(request).not.toHaveBeenCalled();
      point(-1);
      service.update(.3);
      service.update(.5);
      await vi.waitFor(() => expect(figure()).toBeDefined());
      expect(request.mock.calls.map(([url]) => url)).toEqual([spec[tier]]);
      expect(figure()!.getObjectsByProperty('isSkinnedMesh',true)).toHaveLength(1);
      const bones = figure()!.getObjectsByProperty('isBone',true);
      const pose = () => bones.map(b => [...b.position.toArray(),...b.quaternion.toArray()]);
      const before = pose();
      const datum = service.update(4);
      expect(!!datum).toBe('datum' in spec);
      expect(pose()).not.toEqual(before);
      const held = pose();
      point(1);
      expect(service.update(6)).toBeUndefined();
      expect(figure()!.visible).toBe(false);
      expect(pose()).toEqual(held);
      service.dispose();
      dispose(scene);
    });
  }
}

test('an interrupted full model falls back to the small model once', async () => {
  const { scene, service, request, spec, figure } = room('projects', false);
  request.mockResolvedValueOnce(new Response(null,{ status: 503 }));
  service.update(0);
  await vi.waitFor(() => expect(figure()).toBeDefined());
  expect(request.mock.calls.map(([url]) => url)).toEqual([spec.near, spec.far]);
  service.dispose();
  dispose(scene);
});

test('leaving before the download finishes cancels the request and its fallback', async () => {
  const { service, request, figure } = room('lobby', false);
  const pending = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(pending.promise);
  service.update(0);
  const signal = request.mock.calls[0][1].signal!;
  service.dispose();
  expect(signal.aborted).toBe(true);
  pending.reject(signal.reason);
  await vi.waitFor(() => expect(pending.promise).rejects.toBe(signal.reason));
  expect(request).toHaveBeenCalledTimes(1);
  expect(figure()).toBeUndefined();
});
