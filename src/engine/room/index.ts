// One room: loadRoom() fetches a room's files and builds its scene, its picks and its work for each frame from the parts in this folder.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DEV } from '../dev.js';
import { SKIP, num, B, V, dispose } from '../kit/index.ts';
import { createScreens } from '../screens.ts';
import { createReader } from '../reader3d.ts';
import { probeEnvironment } from '../reflections.ts';
import type { Room, RoomId, RoomText } from '../types.ts';
import { isRoomWords, type RoomOptions, type SceneInfo } from './info.ts';
import { Phases } from './phases.ts';
import { RoomTextures, startKTX2 } from './textures.ts';
import { createLook, glassMat } from './materials.ts';
import { addThings, dressModel, thingsCode } from './graph.ts';
import { buildSky } from './sky.ts';
import { RoomPicks, contactPick, doorPick, exhibitPick, holoPick, readingPick, roomVolumes, screenPicks } from './picks.ts';
import { RoomFrame } from './frame.ts';
import { programsOf } from '../programs.ts';
import { bounded } from '../kit/bounded.ts';

const WAIT_MS = 5000;

export type { RoomOptions } from './info.ts';

export async function loadRoom(id: RoomId, text: RoomText, opts: RoomOptions): Promise<Room> {
  if (!isRoomWords(text)) throw new Error(`${id}: the room has no screens`);
  const { renderer, camera, mirror, maxAniso, onProgress, want, words, display } = opts;
  const base = `assets/${id}`, loader = startKTX2(renderer);
  const info: SceneInfo = await fetch(`${base}/scene.json`, { cache: 'no-cache' }).then((r) => r.json());
  const phases = new Phases(info), code = thingsCode(info, text);
  code.catch(() => {});
  const gltfPromise = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}/room.glb?v=${info.v || 0}`);
  const LIVE = !!info.finish && !SKIP.has('live');
  const tex = new RoomTextures(id, base, info, loader, renderer, camera, maxAniso, onProgress, phases);
  tex.predict(LIVE);
  const gltf = await gltfPromise;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x010204);
  const CAM = B(info.cam), TGT = B(info.tgt), SUN = B(info.sun || [0, 1, 0.2]).normalize(), sunNow = SUN.clone(), PORTAL = B(info.portal || [0, 1e4, 0]);
  const floors: THREE.Object3D[] = [], hidden: THREE.Object3D[] = [];
  const k = createLook(info, tex, mirror, LIVE, sunNow), glass = glassMat(k);
  scene.userData.stream = {
    state: () => ({ ...tex.state(), hold: phases.chHold != null, phases: phases.chIn, sky: k.uSky.value.toArray(), chand: k.PHASES.length === 3 ? k.uChand.value.toArray() : null }),
    settled: () => tex.settled(),
    uploads: () => tex.uploads,
    bake: () => info.v || 0,
  };
  const { volumes, shelf } = roomVolumes(info, text, want);
  const screens = createScreens(text.screens, renderer, Math.min(8, maxAniso), num('screens', 0.9));
  const { screenMeshes, pivots, liveCam } = dressModel(id, k, gltf.scene, scene, screens, glass, floors, hidden);
  const sky = buildSky(k, scene, hidden, { CAM, SUN, sunNow, PORTAL });
  const { hologram, drone, routeMap, comms } = await addThings(k, scene, text, volumes, base, { SUN, view: opts.view, code });
  const reader = words ? createReader({ scene, camera, text: { ...words, mark: text.nav }, onShown: opts.onShown, clearance: opts.clearance, titleOf: opts.titleOf, view: opts.view, pointer: opts.pointer }) : null;
  if (reader) hidden.push(reader.root);
  const rp = new RoomPicks({ info, text, display, words, scene, camera, CAM, TGT, reader, drone, comms, volumes, shelf, routeMap });
  scene.updateMatrixWorld(true);
  screenPicks(rp, screenMeshes);
  if (routeMap) {
    routeMap.face(CAM);
    routeMap.stations.forEach((s, i) => { const st = text.stations?.[i]; holoPick(rp, s.grp, V(0, 0.42, 0), 0.48, 2.9, 0.3, s, st?.url, [st?.title, st?.sub].filter(Boolean).join(' · ').toUpperCase(), { i, at: routeMap.home(i) }); });
  }
  if (hologram && text.hologram) holoPick(rp, scene, hologram.root.position, 1.0, 5.6, 0.55, hologram, undefined, text.hologram.panel.title.toUpperCase());
  (info.focus || []).forEach((f, i) => exhibitPick(rp, f, i));
  if (comms && text.comms) contactPick(rp, comms, text.comms.title);
  if (reader) readingPick(rp, reader);
  for (const door of info.doors || []) doorPick(rp, door);

  const unused = tex.check();
  { const was = renderer.getRenderTarget(); renderer.setRenderTarget(mirror.rt); renderer.compile(scene, camera); renderer.setRenderTarget(was); }
  programsOf(renderer).adopt(scene, DEV);
  await tex.finish();
  if (!DEV && unused.length) tex.forget(unused);
  const { probe, probeU, chart, shadow, liveRT, liveBlank } = k;
  if (drone && probe && probeU) drone.setEnv((drone.lit=probeEnvironment(renderer,probeU,probe)).texture);
  const commsLit = comms && probe && probeU ? probeEnvironment(renderer, probeU, probe) : null; if (comms && commsLit) comms.setEnv(commsLit.texture);
  if (opts.change) { const was = renderer.getRenderTarget(); renderer.setRenderTarget(mirror.rt); const built = renderer.compileAsync(scene, camera); renderer.setRenderTarget(was); await bounded(built, WAIT_MS, id + ': the shader builds'); }
  const shadowDepth = shadow?.rt.depthTexture ?? null;
  const frame = new RoomFrame({ info, tex, phases, k, scene, sky, SUN, sunNow, PORTAL, pivots, liveCam, hologram, routeMap, drone, comms, reader, rp, screens });
  return {
    id, info, scene, picks: rp.picks, floors, hidden, CAM, TGT, chart, reader, terminal: rp.terminal, volumes, comms,
    turn: routeMap?.turn ?? null,
    reads: (url) => rp.reads(url),
    heldVolume: () => drone?.open() ?? -1,
    read: (url, fly) => rp.read(url, fly),
    CLOSE: B(info.close || [0, 17.2, 2.15]), CLOSE_TGT: B(info.close_tgt || [0, 26, 2.6]), arc: info.holo ? 0.9 : 0.25,
    exposure: num('exp', info.exposure || 0.85),
    prepass: shadow ? (r) => frame.prepass(r) : null,
    light: shadowDepth && info.portal ? {
      shadow: shadowDepth, density: info.shafts?.density ?? 1, dust: info.shafts?.dust ?? 0.5, reach: info.shafts?.reach ?? 6,
      readSun: (into) => { into.sunVP.copy(k.uSunVP.value); into.sunE.copy(k.uSunE.value); into.sun.copy(sunNow); into.portal.copy(PORTAL); into.axis.copy(sky.AXIS); },
      showCone: (visible) => { if (sky.cone) sky.cone.visible = visible; },
      litDust: (on) => { sky.beams.value = on ? 1 : 0; },
    } : null,
    update: (t) => frame.update(t),
    capture: liveRT ? (r) => frame.capture(r) : null,
    dispose: () => { tex.dispose(); reader?.dispose((m) => programsOf(renderer).retire(m)); rp.waiting?.done(null); drone?.lit?.dispose?.(); commsLit?.dispose(); comms?.dispose(); chart?.dispose(); liveRT?.dispose(); liveBlank?.dispose(); dispose(scene, (m) => programsOf(renderer).retire(m)); screens.dispose(); shadow?.rt.dispose(); if (shadow) programsOf(renderer).retire(shadow.mat); },
  };
}
