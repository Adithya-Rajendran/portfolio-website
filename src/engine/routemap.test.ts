// Navigation map rotation, camera framing and reader handoff tests.
import { readFileSync } from 'node:fs';
import { BufferGeometry, PerspectiveCamera, Scene } from 'three';
import { expect, test, vi } from 'vitest';
import { B, V } from './kit/index.ts';
import { tanHalf } from './kit/view.ts';
import { createRouteMap, type RouteStop } from './routemap.ts';
import type { SceneInfo } from './room/info.ts';
import { holoPick, RoomPicks } from './room/picks.ts';

vi.mock('./dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('./kit/motion.ts', async (load) => ({ ...await load<typeof import('./kit/motion.ts')>(), reducedMotion: () => true }));
vi.mock('./kit/canvas.ts', async (load) => ({
  ...await load<typeof import('./kit/canvas.ts')>(),
  canvas2d: (width: number, height: number) => ({
    canvas: { width, height }, measureText: (value: string) => ({ width: value.length * 14 }),
    scale() {}, createLinearGradient: () => ({ addColorStop() {} }), beginPath() {}, roundRect() {}, fill() {}, stroke() {}, fillRect() {}, fillText() {}, arc() {},
  }),
}));

const sizes = [[320, 480], [320, 568], [320, 880], [390, 844], [568, 320], [844, 390], [768, 1024], [1024, 600], [1440, 900], [1920, 1080]];

function navigation() {
  const info: SceneInfo = JSON.parse(readFileSync(new URL('../../assets-src/experience/scene.json', import.meta.url), 'utf8'));
  const scene = new Scene(), camera = new PerspectiveCamera(), CAM = B(info.cam);
  const stops: RouteStop[] = ['elevator', 'torus', 'cylinders', 'warp'].map((model, i) => ({
    model, title: i, sub: model, specs: [['ROLE', 'Cybersecurity Analyst Intern'], ['AT', 'Technical Consulting & Research, Inc. (TCR)'],
      ['FROM – TO', 'DEC 2023 – MAY 2024'], ['PLACE', 'FREMONT, CA']],
  }));
  let viewport: [number, number] = [1440, 900];
  const map = createRouteMap({ scene, stops, center: B(info.map!.c), radius: info.map!.r, view: () => viewport });
  const rp = new RoomPicks({ info, camera, scene, CAM, TGT: B(info.tgt), display: {}, reader: null, drone: null, comms: null, volumes: [], routeMap: map,
    text: { title: '', nav: '', kicker: '', headline: [], sub: [], facts: [], close: '', loading: '', path: '', screens: { list: [], footer: '' } } });
  map.face(CAM, camera);
  map.stations.forEach((s, i) => holoPick(rp, s.grp, V(0, .42, 0), .48, 2.9, .3, s, undefined, stops[i].sub, { i, at: map.home(i) }));
  function frame(w: number, h: number, i?: number) {
    viewport = [w, h]; camera.aspect = w / h;
    camera.fov = Math.min(96, 360 / Math.PI * Math.atan(tanHalf(info.fov!) * Math.max(1, 16 / 9 / camera.aspect)));
    const pose = i === undefined ? map.close : rp.picks[i].pose();
    camera.position.copy(pose.pos); camera.lookAt(pose.tgt);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    map.update(0); scene.updateMatrixWorld();
  }
  return { camera, frame, map, picks: rp.picks };
}

test('all four stops stay visible through a full turn of the close map', () => {
  const { camera, frame, map, picks } = navigation();
  for (const [w, h] of sizes) {
    let edge = Infinity;
    for (let i = 0; i < 72; i++) {
      map.turn.drag(i * Math.PI / 36); frame(w, h);
      for (const pick of picks) {
        const p = pick.mesh.getWorldPosition(V()).project(camera);
        edge = Math.min(edge, (1 - Math.abs(p.x)) * w / 2, (1 - Math.abs(p.y)) * h / 2);
      }
    }
    expect(edge).toBeGreaterThan(14);
  }
});

test('the card leaves the miniature clear and the reader opens from the same screen position', () => {
  const { camera, frame, map, picks } = navigation();
  for (const [i, stop] of map.stations.entries()) {
    expect(stop.page.material.map).toBeNull();
    map.turn.to(i, true); picks[i].onFocus!(true);
    for (const [w, h] of sizes) {
      frame(w, h, i);
      const card = stop.screen()!, r = card.rect;
      expect(card.image).toBe(stop.page.material.map!.image);
      expect(card.label).toContain('Technical Consulting & Research, Inc. (TCR)');
      expect(stop.page.visible).toBe(false);
      expect(Math.min(r.left, w - r.right, r.top - 52, h - r.bottom - 96)).toBeGreaterThan(0);
      const center = stop.page.getWorldPosition(V()).project(camera);
      expect((1 + center.x) * w / 2).toBeCloseTo(r.x + r.width / 2);
      expect((1 - center.y) * h / 2).toBeCloseTo(r.y + r.height / 2);
      const p = V();
      let clearance = Infinity;
      stop.holder.traverse((object) => {
        if (!('geometry' in object) || !(object.geometry instanceof BufferGeometry)) return;
        const positions = object.geometry.attributes.position;
        for (let j = 0; j < positions.count; j++) {
          p.fromBufferAttribute(positions, j).applyMatrix4(object.matrixWorld).project(camera);
          const x = (1 + p.x) * w / 2, y = (1 - p.y) * h / 2;
          clearance = Math.min(clearance, x, w - x, y, h - y, Math.max(x - r.right, r.left - x, y - r.bottom, r.top - y));
        }
      });
      expect(clearance, `Station ${i + 1} at ${w} × ${h}`).toBeGreaterThan(0);
    }
    picks[i].onFocus!(false); map.update(0);
    expect(stop.screen()).toBeNull();
  }
});

test('the geared plinths and named career stops share one rotation axis', () => {
  const { frame, map } = navigation();
  const arms = map.root.getObjectByName('Counterweighted arms')!;
  expect(map.stations.map(s => s.model.name)).toEqual(['Network globe', 'Security vault', 'Private cloud', 'Robotics bench']);
  frame(1440, 900);
  const initial = map.stations.map(s => s.grp.position.clone());
  const buildings = new Set<BufferGeometry>();
  map.root.traverse(o => {
    if ('geometry' in o && o.geometry instanceof BufferGeometry) {
      buildings.add(o.geometry);
      o.geometry.computeBoundingSphere();
      expect(Number.isFinite(o.geometry.boundingSphere!.radius)).toBe(true);
    }
  });
  expect(buildings.size).toBeLessThan(28);
  for (const [i, station] of map.stations.entries()) {
    map.turn.to(i, true);
    frame(1440, 900);
    expect(station.grp.getWorldPosition(V()).distanceTo(map.home(i))).toBeLessThan(.00001);
    expect(station.grp.getWorldPosition(V()).distanceTo(arms.localToWorld(initial[i].clone()))).toBeLessThan(.00001);
    expect(station.model.layers.isEnabled(2)).toBe(true);
  }
});

test('reduced motion keeps the orbiting relay and the robotic joints stationary during idle frames', () => {
  const { frame, map } = navigation();
  frame(390, 844);
  const models = ['Relay', 'Combination dial', 'Rack indicator', 'Elbow'].map(key => map.root.getObjectByName(key)!);
  const pose = models.map(model => model.matrixWorld.clone());
  map.update(98);
  map.root.updateMatrixWorld(true);
  models.forEach((model, i) => expect(model.matrixWorld).toEqual(pose[i]));
});
