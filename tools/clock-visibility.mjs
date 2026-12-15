// The A02 clock silhouette in the exported bay and in isolation at 21 points on the demo arc.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Matrix4, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clockAim, clockEye, clockFov, clockVisible } from '../src/engine/room/clock-view.ts';

const source = process.argv[2] ?? new URL('../assets-src/projects/room.glb', import.meta.url);
const data = await readFile(source);
const { scene } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
const samples = Array.from({ length: 21 }, (_, i) => i / 20);
const aim = new Vector3(...clockAim);
const clock = new Box3().setFromCenterAndSize(new Vector3(), new Vector3(.488, .337, .195)).expandByScalar(.0001);
const mount = new Matrix4().makeRotationY(205 * Math.PI / 180).setPosition(aim);
const volume = clock.clone().applyMatrix4(mount);
const shelf = volume.min.y + .0012;
const toClock = mount.clone().invert();
for (const at of samples) volume.expandByPoint(new Vector3(...clockEye(at)));

const triangles = [], points = new Set(), bounds = new Box3();
scene.updateMatrixWorld(true);
scene.traverse((mesh) => {
  if (!mesh.isMesh) return;
  const { index, attributes: { position } } = mesh.geometry;
  const vertices = Array.from({ length: position.count }, (_, i) => {
    const world = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    return { world, clip: new Vector4(), inside: clock.containsPoint(world.clone().applyMatrix4(toClock)) };
  });
  for (let i = 0; i < (index?.count ?? vertices.length); i += 3) {
    const face = [i, i + 1, i + 2].map((k) => vertices[index ? index.getX(k) : k]);
    if (!volume.intersectsBox(bounds.setFromPoints(face.map((v) => v.world)))) continue;
    for (const v of face) points.add(v);
    const target = face.every((v) => v.inside) && face.some((v) => v.world.y > shelf);
    triangles.push({ target, face: face.map((v) => v.clip) });
  }
});

function clipNear(face, near) {
  if (face.every((p) => p.w >= near)) return face;
  const polygon = [];
  for (let i = 0; i < 3; i++) {
    const a = face[i], b = face[(i + 1) % 3];
    if (a.w >= near) polygon.push(a);
    if ((a.w >= near) !== (b.w >= near)) polygon.push(a.clone().lerp(b, (near - a.w) / (b.w - a.w)));
  }
  return polygon;
}

function raster(a, b, c, depth, w, h) {
  const ax = a.x / a.w, bx = b.x / b.w, cx = c.x / c.w;
  const ay = a.y / a.w, by = b.y / b.w, cy = c.y / c.w;
  const ux = bx - ax, uy = by - ay, vx = cx - ax, vy = cy - ay;
  const det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-12) return;
  const x0 = Math.max(0, Math.floor(w / 2 + Math.min(ax, bx, cx))), x1 = Math.min(w, Math.ceil(w / 2 + Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(h / 2 + Math.min(ay, by, cy))), y1 = Math.min(h, Math.ceil(h / 2 + Math.max(ay, by, cy)));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const dx = x + .5 - w / 2 - ax, dy = y + .5 - h / 2 - ay;
    const u = (vy * dx - vx * dy) / det, v = (ux * dy - uy * dx) / det;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const i = y * w + x;
    depth[i] = Math.max(depth[i], (1 - u - v) / a.w + u / b.w + v / c.w);
  }
}

function trace(w, h) {
  const camera = new PerspectiveCamera(clockFov(w / h), w / h, .3, 3000);
  const target = new Float64Array(w * h), other = new Float64Array(w * h);
  return samples.map((at) => {
    camera.position.set(...clockEye(at));
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    const projection = new Matrix4().makeScale(w / 2, -h / 2, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    for (const v of points) v.clip.copy(v.world).applyMatrix4(projection);
    target.fill(0);
    other.fill(0);
    for (const triangle of triangles) {
      const polygon = clipNear(triangle.face, camera.near);
      for (let i = 2; i < polygon.length; i++) raster(polygon[0], polygon[i - 1], polygon[i], triangle.target ? target : other, w, h);
    }
    let silhouette = 0, visible = 0;
    for (let i = 0; i < target.length; i++) if (target[i] > 0) {
      silhouette++;
      if (target[i] > other[i]) visible++;
    }
    assert.ok(silhouette, 'No clock silhouette at ' + at);
    return Math.round(100 * visible / silhouette);
  });
}

for (const [w, h] of [[1280, 720], [320, 800]]) {
  const measured = trace(w, h);
  console.log(w + '×' + h, JSON.stringify(measured));
  assert.deepEqual(measured, clockVisible);
}
