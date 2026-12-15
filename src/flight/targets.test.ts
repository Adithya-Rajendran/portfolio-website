// Rebuild the arrival projection data from the room picks and compare their screen rectangles.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mesh, PerspectiveCamera, PlaneGeometry, Scene, Sprite } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, expect, test, vi } from 'vitest';
import { furnish } from '../content/site.js';
import { B, V } from '../engine/kit/index.ts';
import { tanHalf } from '../engine/kit/view.ts';
import { rectOf } from '../engine/picking.ts';
import type { RoomWords, SceneInfo } from '../engine/room/info.ts';
import { RoomPicks, doorPick, exhibitPick, holoPick, screenPicks, telescopePick } from '../engine/room/picks.ts';
import { crane } from '../engine/room/showcase.ts';
import { createRouteMap } from '../engine/routemap.ts';
import { loadData } from '../pages/site/build.ts';
import { portfolioJson, profileJson } from '../pages/site/data.ts';
import { arrivalTargets } from './targets.ts';

vi.mock('../engine/dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('../engine/kit/motion.ts', async (load) => ({ ...await load<typeof import('../engine/kit/motion.ts')>(), reducedMotion: () => true }));
vi.mock('../engine/kit/index.ts', async (load) => ({ ...await load<typeof import('../engine/kit/index.ts')>(), label: () => new Sprite() }));

const root = fileURLToPath(new URL('../..', import.meta.url));
const json = (file: string) => JSON.parse(readFileSync(join(root, file), 'utf8'));
const content = json('public/content.json');
const rooms = ['lobby', 'projects', 'writing', 'about', 'experience', 'comms'];
const picks = new Map<string, RoomPicks>();

beforeAll(async () => {
  const { posts, projects, profile } = loadData(join(root, 'data/posts'), join(root, 'data/projects'), join(root, 'data/profile.json'));
  furnish(content, { posts: posts.map((p) => ({ ...p, url: '/blog/' + p.slug + '/' })), projects: portfolioJson(projects), profile: profileJson(profile, null) });
  for (const id of rooms) {
    const info: SceneInfo = json('assets-src/' + id + '/scene.json');
    const text: RoomWords = content.rooms[id];
    const scene = new Scene(), CAM = B(info.cam), TGT = B(info.tgt);
    const rp = new RoomPicks({ info, text, scene, CAM, TGT, camera: new PerspectiveCamera(), display: content.display,
      reader: null, drone: null, comms: null, volumes: [], routeMap: null });
    if (info.holo) {
      for (const d of info.doors!) doorPick(rp, id, d);
      holoPick(rp, scene, B(info.holo), 1.08, 3.9, .48, { setExpanded() {} }, undefined, text.hologram!.title.toUpperCase());
    }
    info.focus?.forEach((item, i) => exhibitPick(rp, item, i, id));
    telescopePick(rp);
    if (info.terminal) {
      const glb = readFileSync(join(root, 'assets-src', id, 'room.glb'));
      const model = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
      model.scene.updateMatrixWorld(true);
      screenPicks(rp, info.screens!.map((name, screen) => ({ mesh: model.scene.getObjectByName(name) as Mesh, screen })));
    }
    if (info.map) {
      const stops = text.stations!;
      const map = createRouteMap({ scene, center: B(info.map.c), stops, radius: info.map.r });
      map.face(CAM);
      map.stations.forEach((s, i) => holoPick(rp, s.grp, V(0, .42, 0), .48, 2.9, .3, s, stops[i].url,
        [stops[i].title, stops[i].sub].join(' · ').toUpperCase(), { i, at: map.home(i) }));
    }
    if (info.comms) {
      const mesh = new Mesh(new PlaneGeometry(1.92, 1.2));
      mesh.scale.setScalar(1.45);
      mesh.position.copy(B(info.comms.c)).add(V(0, .14 * mesh.scale.y, 0));
      mesh.lookAt(mesh.position.clone().add(B(info.comms.facing)));
      scene.add(mesh);
      rp.picks.push({ mesh, name: text.comms!.title.toUpperCase(), pose: () => ({ pos: CAM, tgt: TGT }) });
    }
    scene.updateMatrixWorld(true);
    picks.set(id, rp);
  }
});

function project(id: string, w: number, h: number, overhead: boolean, fov: number) {
  const rp = picks.get(id)!;
  const { camera, CAM, TGT, text } = rp.k;
  camera.aspect = w / h;
  camera.fov = fov;
  camera.position.copy(overhead ? crane.pos : CAM);
  camera.lookAt(overhead ? crane.tgt : TGT);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return rp.picks.map((pick, i) => {
    const key = id === 'projects' ? text.exhibits![i].url!.split('/')[2] : id === 'writing'
      ? text.screens.list[i].url?.split('/')[2] ?? content.display.catalogue : pick.name!;
    return { key, box: rectOf(pick, camera, w, h) };
  });
}

function bounds(id: string, overhead = false) {
  const projected = project(id, 200000, 200000, overhead, 90);
  return Object.fromEntries(projected.map(({ key, box }) => {
    const { left, top, right, bottom } = box!;
    return [key, [left + 6, top + 6, right - 6, bottom - 6].map((n) => Math.round(n - 100000))];
  }));
}

test('the arrival data uses the current meshes, lenses and published room content', async () => {
  const frames = Object.fromEntries(rooms.map((id) => [id, {
    fov: picks.get(id)!.k.info.fov, bounds: bounds(id), crane: id === 'projects' ? bounds(id, true) : undefined,
  }]));
  await expect(JSON.stringify(frames, null, 2) + '\n').toMatchFileSnapshot('./targets.json');
});

const sizes = [[320, 880], [320, 800], [390, 844], [540, 720], [541, 720], [1024, 768], [1440, 900],
  [1920, 1080], [2560, 1000], [3440, 1440], [3840, 1080]];

test('the lounge has a telescope and a biography, project trials stay in Fabrication', () => {
  const projects = picks.get('projects')!.picks;
  expect(projects.filter((p) => p.inspection)).toHaveLength(5);
  for (const id of rooms.filter((id) => id !== 'projects'))
    expect(picks.get(id)!.picks.filter((p) => p.inspection)).toEqual([]);
  const lounge = picks.get('about')!;
  expect(lounge.picks.map(p => p.name)).toEqual(['FIELD BOOK', 'TELESCOPE']);
  expect(lounge.k.text.exhibits!.map(p => p?.url)).toEqual(['/about/']);
  const scope = lounge.picks[1];
  expect(scope.options!.map(([label]) => label)).toEqual(['1×', '2×', '4×']);
  scope.options![1][1]();
  expect(scope.current!()).toBe(1);
  scope.onFocus!(false);
  expect(scope.current!()).toBe(0);
});

test('the lounge camera frames the open book clear of the controls', () => {
  const room = picks.get('about')!, { camera } = room.k;
  camera.near = .3;
  for (const [w, h] of sizes) {
    camera.aspect = w / h;
    camera.fov = Math.min(96, 360 / Math.PI * Math.atan(tanHalf(room.k.info.fov!) * Math.max(1, (16 / 9) / camera.aspect)));
    camera.updateProjectionMatrix();
    for (const pick of room.picks.filter((p) => p.name === 'FIELD BOOK')) {
      const { pos, tgt } = pick.pose();
      camera.position.copy(pos);
      camera.lookAt(tgt);
      camera.updateMatrixWorld();
      const corners = pick.bounds!().slice(8).map((p) => p.clone().project(camera));
      expect(corners).toHaveLength(8);
      expect(corners.every((p) => Math.abs(p.x) <= .811 && Math.abs(p.y) <= .641 && Math.abs(p.z) < 1)).toBe(true);
      expect(tgt.distanceTo(B([.05, 1.95, .395]))).toBeLessThan(.001);
      expect(Math.max(...corners.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))))).toBeGreaterThan(.4);
    }
  }
});

for (const id of rooms) {
  test(id + ' markers follow the room camera and the wide picture crop', () => {
    const base = picks.get(id)!.k.info.fov!;
    let centerError = 0, sizeError = 0;
    for (const [w, h] of sizes) {
      const overhead = id === 'projects' && w * 4 <= h * 3;
      const live = Math.min(overhead ? crane.fov : 96, 360 / Math.PI * Math.atan(tanHalf(base) * Math.max(1, (16 / 9) / (w / h))));
      const cropped = w > 2.56 * h ? 360 / Math.PI * Math.atan(tanHalf(base) * 2.56 * h / w) : live;
      const reference = project(id, w, h, overhead, cropped).filter((p) => p.box);
      const targets = arrivalTargets(id, w, h);
      expect(targets.map((p) => p.key)).toEqual(reference.map((p) => p.key));
      for (const [i, { x, y, width, height }] of targets.entries()) {
        const b = reference[i].box!;
        centerError = Math.max(centerError, Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2));
        sizeError = Math.max(sizeError, Math.abs(width - b.width), Math.abs(height - b.height));
      }
    }
    expect(centerError).toBeLessThan(.02);
    expect(sizeError).toBeLessThan(.025);
  });
}

test('unknown rooms and hidden views have no targets', () => {
  for (const name of ['crane', '', 'constructor', 'toString']) expect(arrivalTargets(name, 640, 360)).toEqual([]);
  for (const value of [0, -1, Number.NaN, Infinity]) expect(arrivalTargets('lobby', value, 800)).toEqual([]);
});
