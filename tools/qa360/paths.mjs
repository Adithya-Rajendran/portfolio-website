// Room viewpoints, turntables, orbital tracks and camera clearance checks.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Box3, Line3, Triangle, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const rooms = {
  lobby: { name: 'Atrium', eye: [0, 1.78, -4], pitch: 7, center: [0, 2.13, -7.5], radii: [5.65, 5.4], height: 2.35, lift: .42, fov: 54 },
  projects: { name: 'Fabrication Bay', eye: [0, 1.78, -7.4], pitch: 6, center: [0, 3.13, -19], radii: [5.52, 4.79], height: 3.42, lift: .69, fov: 69 },
  writing: { name: 'Library', eye: [-2.05, 1.7, -3.65], pitch: 8, center: [0, 1.34, -3.38], radii: [3.92, 5.06], height: 2.2, lift: .38, fov: 59 },
  about: { name: 'Observation Lounge', eye: [1.12, 1.68, -1.35], pitch: 5, center: [.68, 1.12, -2], radii: [2.66, 3.4], height: 2.65, lift: .18, fov: 63 },
  experience: { name: 'Navigation', eye: [.15, 1.81, 5.35], pitch: 10, center: [0, 2.37, 0], radii: [6.28, 6.28], height: 2.74, lift: .59, fov: 61 },
  comms: { name: 'Communications', eye: [-.8, 1.7, -1.5], pitch: 5, center: [1.6, 1.73, -5], radii: [4.2, 4.35], height: 1.94, lift: .38, fov: 56 },
};

export function orbit(key, fraction) {
  const { center, radii, height, lift } = rooms[key];
  const a = 2 * Math.PI * fraction;
  const eye = [center[0] + radii[0] * Math.sin(a), height + lift * Math.sin(a) - .12 * Math.cos(2 * a), center[2] + radii[1] * Math.cos(a)];
  return { eye, at: center };
}

export function turn(key, fraction) {
  const { eye, pitch } = rooms[key];
  const a = 2 * Math.PI * fraction, b = pitch * Math.PI / 180;
  const at = [eye[0] + Math.sin(a) * Math.cos(b), eye[1] + Math.sin(b), eye[2] - Math.cos(a) * Math.cos(b)];
  return { eye, at };
}

const edge = new Line3(), nearest = new Vector3();

export function distanceToFace(face, point) {
  if (face.getArea() > 0) return face.closestPointToPoint(point, nearest).distanceTo(point);
  const { a, b, c } = face;
  const distance = (u, v) => u.equals(v) ? u.distanceTo(point) : edge.set(u, v).closestPointToPoint(point, true, nearest).distanceTo(point);
  return Math.min(distance(a, b), distance(b, c), distance(c, a));
}

export async function clearance(key, site, mobile = false) {
  assert(Object.hasOwn(rooms, key));
  const model = mobile ? 'mobile.glb' : 'room.glb';
  const data = await readFile(join(site, 'assets', key, model));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  scene.updateMatrixWorld(true);
  const count = 600, samples = Array.from({ length: count }, (_, i) => new Vector3(...orbit(key, i / count).eye));
  const { radii, lift } = rooms[key];
  const maxGap = Math.hypot(Math.max(...radii), lift + .24) * Math.PI / count;
  const eye = new Vector3(...rooms[key].eye);
  const band = new Box3().setFromPoints(samples).expandByPoint(eye).expandByScalar(1.6);
  const box = new Box3(), tri = new Triangle();
  let best = 1.6, fixed = 1.6, triangles = 0;
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { index, attributes } = mesh.geometry;
    const n = index?.count ?? attributes.position.count;
    const vertex = (p, i) => p.fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      triangles++;
      vertex(tri.a, i);
      vertex(tri.b, i + 1);
      vertex(tri.c, i + 2);
      box.setFromPoints([tri.a, tri.b, tri.c]);
      if (!box.intersectsBox(band)) continue;
      if (box.distanceToPoint(eye) < fixed) fixed = Math.min(fixed, distanceToFace(tri, eye));
      box.expandByScalar(best);
      for (const point of samples) {
        if (!box.containsPoint(point)) continue;
        best = Math.min(best, distanceToFace(tri, point));
      }
    }
  });
  const metres = best - maxGap;
  assert(triangles > 0 && metres > .8, key + ' orbit clearance is ' + metres + ' m');
  assert(fixed > .08, key + ' fixed camera clearance is ' + fixed + ' m');
  return { samples: count, triangles, metres, fixed };
}
