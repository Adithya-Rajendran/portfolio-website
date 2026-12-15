// Camera clearance, orientation and input aliasing tests in the exported Fabrication Bay.
import { readFileSync } from 'node:fs';
import { Box3, MathUtils, Mesh, PerspectiveCamera, Scene, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, test, vi } from 'vitest';
import { B, V } from '../kit/index.ts';
import { tanHalf } from '../kit/view.ts';
import type { Pose } from '../types.ts';
import { flyby } from './flyby.ts';
import { pickHit } from '../picking.ts';
import type { SceneInfo } from './info.ts';
import { RoomPicks, doorPick, exhibitPick } from './picks.ts';
import { crane } from './showcase.ts';
import fleet from './machines.json';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('./phases.ts', () => ({ still: false }));

function views(aspect: number) {
  const info: SceneInfo = JSON.parse(readFileSync(new URL('../../../assets-src/projects/scene.json', import.meta.url), 'utf8'));
  const content = JSON.parse(readFileSync(new URL('../../../public/content.json', import.meta.url), 'utf8'));
  const text = content.rooms.projects;
  text.exhibits = text.exhibits.map((slug: string) => ({ url: '/portfolio/' + slug + '/' }));
  const tall = aspect <= .75, CAM = B(info.cam), TGT = B(info.tgt);
  const fov = Math.min(tall ? crane.fov : 96, MathUtils.radToDeg(2 * Math.atan(tanHalf(info.fov ?? 50) * Math.max(1, 16 / 9 / aspect))));
  const camera = new PerspectiveCamera(fov, aspect, .3, 3000);
  const rp = new RoomPicks({ info, text, scene: new Scene(), CAM, TGT, camera, display: content.display,
    reader: null, drone: null, comms: null, volumes: [], routeMap: null });
  info.focus!.forEach((f, i) => exhibitPick(rp, f, i, 'projects'));
  doorPick(rp, 'projects', info.doors![0]);
  const main = [tall ? crane : { pos: CAM, tgt: TGT }, { pos: B(info.close!), tgt: B(info.close_tgt!) }, ...rp.picks.map(p => p.pose())];
  const orbit: Pose[] = [];
  for (const p of rp.picks) {
    if (!p.inspection) continue;
    for (const x of [-2, 2]) for (const y of [-2, 2]) {
      p.inspection.reset();
      p.inspection.move(x, y);
      orbit.push(p.pose());
    }
  }
  expect(main).toHaveLength(8);
  expect(orbit).toHaveLength(20);
  return { main, orbit, camera, rp, radius: camera.near * Math.hypot(1, tanHalf(fov), aspect * tanHalf(fov)) };
}

test('the Atrium sign and the arm in front of its door are separately clickable', () => {
  const { main, camera, rp } = views(16 / 9);
  const { pos, tgt } = main[0];
  const arm = rp.picks.find((p) => p.inspection?.key === 'clock')!;
  const gate = rp.picks.find((p) => p.door)!;
  rp.k.scene.updateMatrixWorld();
  for (const shift of [-.15, 0, .15]) {
    camera.position.copy(pos).add(V(shift, 0, 0));
    camera.lookAt(tgt);
    camera.updateMatrixWorld();
    const hit = (point: Vector3) => {
      const { x, y } = point.project(camera);
      return pickHit(rp.picks, camera, (1 + x) * 640, (1 - y) * 360, 1280, 720)?.pick.mesh.id;
    };
    expect(hit(arm.mesh.position.clone())).toBe(arm.mesh.id);
    expect(hit(gate.mesh.position.clone().add(V(.077, 1.76, 0)))).toBe(gate.mesh.id);
  }
});

const cell = (x: number, y: number, z: number) => Math.floor(x) + 64 * (Math.floor(y) + 64 * Math.floor(z));

test('the near plane clears every exhibit and the camera keeps its heading through each turn', async () => {
  const points = new Map<number, Vector3[]>();
  const routes = new Map<Vector3,string>();
  let contact = '';
  const eye = V(), aim = V(), last = V(), gaze = V();
  let radius = 0, minDot = 1, minRange = Infinity;
  const machine = fleet.projects.map(({name, foot, extent}) => ({ name, extent, body: B(foot), nearest:Infinity, view:'' }));
  for (const aspect of [320 / 880, 390 / 844, 640 / 960, 768 / 1024, 1440 / 900, 3440 / 1200]) {
    const viewsAtSize = views(aspect);
    radius = Math.max(radius, viewsAtSize.radius);
    const { main, orbit } = viewsAtSize;
    for (const a of [...main, ...orbit]) for (const b of main) {
      if (a === b) continue;
      for (let i = 0; i <= 40; i++) {
        flyby(eye, aim, a.pos, a.tgt, b.pos, b.tgt, i / 40);
        minRange = Math.min(minRange, gaze.subVectors(aim, eye).length());
        gaze.normalize();
        if (i) minDot = Math.min(minDot, gaze.dot(last));
        last.copy(gaze);
        const key = cell(eye.x, eye.y, eye.z);
        if (!points.has(key)) points.set(key, []);
        for (const worker of machine) {
          const head = worker.body;
          const gap = Math.hypot(eye.x-head.x, Math.max(0,eye.y-worker.extent[1]), eye.z-head.z)-worker.extent[0];
          if (gap < worker.nearest) {
            worker.nearest = gap;
            worker.view = `${aspect} ${main.indexOf(a)} / ${orbit.indexOf(a)} to ${main.indexOf(b)} step ${i} at ${eye.toArray()}`;
          }
        }
        const sample = eye.clone();
        points.get(key)!.push(sample);
        routes.set(sample, [aspect, main.indexOf(a), orbit.indexOf(a), main.indexOf(b), i].join('/'));
      }
    }
  }
  for (const worker of machine) expect(worker.nearest,worker.name + ' ' + worker.view).toBeGreaterThan(radius);
  expect(minRange).toBeGreaterThan(2);
  expect(minDot).toBeGreaterThan(.99);

  const glb = readFileSync(new URL('../../../assets-src/projects/room.glb', import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  scene.updateMatrixWorld(true);
  const tri = new Triangle(), box = new Box3(), closest = V();
  let nearest = Infinity, tested = 0;
  scene.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const { index, attributes: { position } } = mesh.geometry;
    const vertex = (i: number, out: Vector3) => out.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      tested++;
      vertex(i, tri.a);
      vertex(i + 1, tri.b);
      vertex(i + 2, tri.c);
      const { min, max } = box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c).expandByScalar(radius + .25);
      for (let x = Math.floor(min.x); x <= max.x; x++) for (let y = Math.floor(min.y); y <= max.y; y++) for (let z = Math.floor(min.z); z <= max.z; z++) {
        const bucket = points.get(cell(x, y, z));
        if (!bucket) continue;
        for (const p of bucket) if (box.containsPoint(p)) {
          const margin = tri.closestPointToPoint(p, closest).distanceTo(p);
          if (!Number.isFinite(margin)) throw new Error('Invalid face in ' + mesh.name);
          if (margin >= nearest) continue;
          nearest = margin;
          contact = `${routes.get(p)} at ${p.toArray()} against ${mesh.name} at ${closest.toArray()}`;
        }
      }
    }
  });
  expect(tested).toBeGreaterThan(100000);
  expect(Number.isFinite(nearest)).toBe(true);
  expect(nearest, contact).toBeGreaterThan(radius);
});

test('a drag during arrival from the door keeps the turn continuous across the opposite heading', () => {
  const from = V(3.3, 1.7, -9), face = V(7.5, 1.45, -9), neutral = V(-1.9, 1.8, -3.1), target = V(-4.52, .98, -2.49);
  function gaze(dz: number) {
    const eye = V(), aim = V();
    flyby(eye, aim, from, face, V(-1.9, 1.8, target.z + dz), target, .5, neutral);
    return aim.sub(eye).normalize();
  }
  expect(gaze(-.001).dot(gaze(.001))).toBeGreaterThan(.999);
});

test('Back keeps facing the same side of the aisle as the overview drifts past the opposite heading', () => {
  const from = V(-1.29, 2.72, -12.95), face = V(-1.29, 1.88, -10.01);
  function gaze(dx: number) {
    const eye = crane.pos.clone(), aim = crane.tgt.clone();
    aim.x += dx;
    flyby(eye, aim, from, face, eye, aim, .5, 'overview');
    return aim.sub(eye).normalize();
  }
  expect(gaze(-.01).dot(gaze(.01))).toBeGreaterThan(.999);
});

test('the overview and Back transitions can reuse input vectors and land exactly on both endpoints', () => {
  const [a, b] = views(16 / 9).main;
  for (const t of [0, .37, 1]) {
    const eye = V(), aim = V();
    flyby(eye, aim, a.pos, a.tgt, b.pos, b.tgt, t);
    const p = b.pos.clone(), q = b.tgt.clone(), s = a.tgt.clone();
    flyby(p, q, a.pos, a.tgt, p, q, t, 'overview');
    flyby(V(), s, a.pos, s, b.pos, b.tgt, t);
    expect(p).toEqual(eye);
    expect(q).toEqual(aim);
    expect(s).toEqual(aim);
    if (t === 0 || t === 1) {
      expect(eye).toEqual(t ? b.pos : a.pos);
      expect(aim).toEqual(t ? b.tgt : a.tgt);
    }
  }
});
