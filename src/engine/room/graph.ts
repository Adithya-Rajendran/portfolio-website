// The room's scene graph: a material on each mesh of the baked model, the depth pass, the turning parts, the live reflection camera and the room's things.
import * as THREE from 'three';
import { SKIP, num, B, V } from '../kit/index.ts';
import { receiveWindowSun } from '../sunlight.ts';
import type { Screens } from '../screens.ts';
import type { Book } from '../types-f4d.d.ts';
import { bakedMat, floorMat, flatMat, bandLightMat, workLightMat, zMats, type Look } from './materials.ts';
import { buildLampGrid, lampsForMesh } from './lamps.ts';
import { mountArm } from './inspection.ts';
import { mountSensor } from './survey.ts';
import { roomVisibility } from './visibility.ts';
import type { RoomWords, SceneInfo } from './info.ts';

export interface ScreenMesh { mesh: THREE.Mesh; screen: number }
export interface Model { arm: ReturnType<typeof mountArm>; survey: ReturnType<typeof mountSensor>; screenMeshes: ScreenMesh[]; pivots: Map<number, THREE.Group>; liveCam: THREE.PerspectiveCamera | null }

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export function dressModel(id: string, k: Look, model: THREE.Group, scene: THREE.Scene, screens: Screens, glass: THREE.ShaderMaterial, floors: THREE.Object3D[], hidden: THREE.Object3D[]): Model {
  const { info, polished, LAMPS, LAMP_DATA, LIVE, probe, liveRT, liveU, LIVE_LAYER } = k;
  const optics: THREE.Mesh[] = [], parts: THREE.Mesh[] = [];
  const screenMeshes: ScreenMesh[] = [], movers: THREE.Mesh[] = [], baked: [THREE.Mesh, THREE.ShaderMaterial][] = [], pivots = new Map<number, THREE.Group>(), SPIN = info.chand?.spin || {};
  const spinOf = (grp: string | undefined, em: string | undefined) => (grp !== undefined ? SPIN[grp] : undefined) ?? (em !== undefined ? SPIN[em] : undefined);
  scene.add(model);
  model.updateMatrixWorld(true);
  k.setLampGrid(buildLampGrid(LAMP_DATA, LIVE && !!probe, scene, new THREE.Box3().setFromObject(model)));
  const meshLamps = (o: THREE.Mesh, floor: boolean) => { const l = lampsForMesh(LAMP_DATA, o, floor); o.userData.lamps = l.map((x) => LAMPS.indexOf(x)); return k.lampGrid() && l.length ? LAMPS : l; };
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const u = o.userData = { ...o.parent?.userData, ...o.userData };
    if (u.survey) optics.push(o);
    if (u.arm) parts.push(o);
    const grp = str(u.grp) ?? str(u.atlas), em = str(u.em), fx = str(u.fx);
    if (grp !== undefined && polished.has(grp) && o.geometry.getAttribute('color')?.itemSize !== 4) throw new Error(`${id}/${grp}: missing packed specular colour/roughness`);
    if (grp?.startsWith('floor')) { const m = floorMat(k, k.tex.bake(grp, 2), grp, meshLamps(o, true)); o.material = m; baked.push([o, m]); floors.push(o); }
    else if (grp) { const m = bakedMat(k, k.tex.bake(grp, 4), grp, 1, meshLamps(o, false)); o.material = m; baked.push([o, m]); }
    else if (id === 'projects' && o.material instanceof THREE.MeshStandardMaterial && /^EM_work\d+$/.test(o.material.name)) o.material = workLightMat(o, o.material, k.mirror);
    else if (id === 'projects' && o.material instanceof THREE.MeshStandardMaterial && /^EM_(?:stair|step|cool|ice|mark\d*)$/.test(o.material.name)
      && !o.material.emissiveMap && !o.material.transparent && o.material.color.getHex() === 0) o.material = bandLightMat(o, o.material, k.mirror);
    else if (em === 'static') o.material = k.strip;
    else if (em) {
      const { color: c, strength } = info.em[em], s = Math.min(strength, info.em_range || 8);
      o.material = flatMat(new THREE.Color(c[0] * s, c[1] * s, c[2] * s));
    } else if (fx === 'screen') {
      if (!screens.materials.length) { o.visible = false; return; }
      const screen = Math.max(0, (info.screens || []).indexOf(str(u.name) ?? '')) % screens.materials.length;
      o.userData.screen = screen;
      o.material = screens.materials[screen]; screenMeshes.push({ mesh: o, screen });
    } else if (fx === 'glass') { o.material = glass; o.renderOrder = 5; hidden.push(o); }
    o.matrixAutoUpdate = false; o.updateMatrix();
    if (grp) o.layers.enable(1);
    if (spinOf(grp, em)) movers.push(o);
  });
  if (!SKIP.has('zpre')) {
    const zMat = zMats();
    for (const [o, m] of baked) {
      const z = new THREE.Mesh(o.geometry, zMat[+(m.side === THREE.DoubleSide)]);
      z.userData.depthCopy = true;
      z.renderOrder = -1;
      o.add(z);
    }
  }
  if ((id === 'writing' || id === 'projects') && !SKIP.has('cull')) roomVisibility(scene, baked);
  const pivot = info.chand?.pivot;
  for (const o of movers) {
    const turn = spinOf(str(o.userData.grp), str(o.userData.em));
    if (turn === undefined || !pivot) continue;
    let g = pivots.get(turn);
    if (!g) { g = new THREE.Group(); pivots.set(turn, g); g.position.set(pivot[0], 0, -pivot[1]); scene.add(g); g.updateMatrixWorld(); }
    g.attach(o); o.updateMatrix();
  }
  let liveCam: THREE.PerspectiveCamera | null = null;
  if (liveRT && liveU) {
    liveCam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(liveU.uLiveHalf.value)), 1, 0.05, 80);
    liveCam.position.copy(liveU.uLiveEye.value);
    liveCam.up.set(0, 0, 1); liveCam.lookAt(liveU.uLiveC.value);
    liveCam.layers.set(LIVE_LAYER);
    for (const o of movers) o.layers.enable(LIVE_LAYER);
    scene.add(liveCam);
  }
  return { screenMeshes, pivots, liveCam, arm: mountArm(scene, info, parts), survey: mountSensor(scene, info, optics) };
}

const optional = <T>(name: string, code: Promise<T>) => code.catch((e: unknown) => { console.warn(name + ': the code did not load, so the room opens without it', e); return null; });

export function thingsCode(info: SceneInfo, text: RoomWords) {
  return Promise.all([
    info.holo && text.hologram && !SKIP.has('holo') ? optional('hologram', import('../hologram.ts')) : null,
    info.drone ? optional('drone', import('../drone.ts')) : null,
    info.map && text.stations?.length ? optional('route map', import('../routemap.ts')) : null,
    info.comms && text.comms ? optional('comms', import('../comms.ts')) : null,
  ]);
}

export async function addThings(k: Look, scene: THREE.Scene, text: RoomWords, volumes: Book[],
  { view, code = thingsCode(k.info, text) }: { view: () => [number, number]; code?: ReturnType<typeof thingsCode> }) {
  const { info, probe, shadow, uSunVP, uSunDir, uSunE, visibility } = k;
  const [holoCode, droneCode, mapCode, commsCode] = await code;
  const sunlit = (root: THREE.Object3D) => { if (probe && shadow && !SKIP.has('sunlight')) receiveWindowSun(root,{uSunVP,uSunDir,uSunE,tShadow:{value:shadow.rt.depthTexture}},visibility); };
  const hologram = holoCode && info.holo && text.hologram
    ? holoCode.createHologram({ scene, view, position: B(info.holo).add(V(0, .1, 0)), text: text.hologram, gain: num('holo', 1.5) }) : null;
  const drone = droneCode && info.drone ? droneCode.createDrone({ scene, dock: B(info.drone.dock), deliver: B(info.drone.deliver), slots: info.drone.slots.map(B), volumes }) : null;
  if (drone) sunlit(drone.root);
  const routeMap = mapCode && info.map && text.stations?.length ? mapCode.createRouteMap({ scene, view, center: B(info.map.c), stops: text.stations, radius: info.map.r, gain: num('map', 1.6) }) : null;
  const comms = commsCode && info.comms && text.comms ? commsCode.createComms({ scene, center: B(info.comms.c), facing: B(info.comms.facing).setY(0).normalize(), text: text.comms, view }) : null;
  if (comms) sunlit(comms.drone);
  return { hologram, drone, routeMap, comms };
}
