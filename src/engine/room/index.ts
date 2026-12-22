// One room: loadRoom() fetches a room's files and builds its scene, its picks and its work for each frame from the parts in this folder.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DEV } from '../dev.js';
import { SKIP, num, B, V, dispose } from '../kit/index.ts';
import { coverPainter } from '../screens.ts';
import { createReader } from '../reader3d.ts';
import { prepareProbe, probeEnvironment } from '../reflections.ts';
import type { Room, RoomId, RoomText } from '../types.ts';
import { isRoomWords, type RoomOptions } from './info.ts';
import { Phases, still } from './phases.ts';
import { windowShadowPass } from '../sunlight.ts';
import { compact, loadModel, roomFiles } from './model.ts';
import { RoomTextures, startKTX2 } from './textures.ts';
import { createLook, glassMat } from './materials.ts';
import { addThings, dressModel, thingsCode } from './graph.ts';
import { buildSky } from './sky.ts';
import { RoomPicks, contactPick, doorPick, exhibitPick, holoPick, readingPick, roomVolumes, screenPicks, telescopePick } from './picks.ts';
import { RoomFrame } from './frame.ts';
import { programsOf } from '../programs.ts';
import { bounded } from '../kit/bounded.ts';
import { drained } from '../frame-pacing.ts';

const WAIT_MS = 5000;
const PROBE_WAIT_MS = 3500;

export type { RoomOptions } from './info.ts';

export async function loadRoom(id: RoomId, text: RoomText, opts: RoomOptions): Promise<Room> {
  if (!isRoomWords(text)) throw new Error(`${id}: missing room content`);
  const { renderer, camera, mirror, maxAniso, onProgress, want, words, display } = opts;
  const base = `assets/${id}`, loader = startKTX2(renderer);
  const { signal } = opts;
  const { info, model, shadowSize } = await roomFiles(base, opts.software, signal);
  signal?.throwIfAborted();
  const company = (info.survey || info.drone) && !SKIP.has('machines') ?
    import('./machines.ts').catch((e: unknown) => { console.warn('Service equipment could not load', e); return null; }) : null;
  const phases = new Phases(info), code = thingsCode(info, text);
  code.catch(() => {});
  const bindings = coverPainter(!!info.drone);
  const gltfPromise = loadModel(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), model);
  const LIVE = !!info.finish && !SKIP.has('live');
  const tex = new RoomTextures(id, base, info, loader, renderer, camera, maxAniso, onProgress, phases);
  const abandon = () => tex.dispose();
  signal?.addEventListener('abort', abandon, { once: true });
  let cleanup = abandon;
  try {
    tex.predict(LIVE);
    const [gltf, paint] = await Promise.all([gltfPromise, bindings]);
    if (signal?.aborted) {
      dispose(gltf.scene, (m) => programsOf(renderer).retire(m));
      signal.throwIfAborted();
    }
    tex.progress.modelReady();
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x010204);
    const CAM = B(info.cam), TGT = B(info.tgt), SUN = B(info.sun || [0, 1, 0.2]).normalize(), sunNow = SUN.clone(), PORTAL = B(info.portal || [0, 1e4, 0]);
    const floors: THREE.Object3D[] = [], hidden: THREE.Object3D[] = [];
    const k = createLook(info, tex, mirror, LIVE, sunNow, shadowSize), glass = glassMat(k);
    scene.userData.stream = {
      state: () => ({ ...tex.state(), hold: phases.chHold != null, phases: phases.chIn, sky: k.uSky.value.toArray(), chand: k.PHASES.length === 3 ? k.uChand.value.toArray() : null }),
      frame: tex.frame.bind(tex),
      focus: tex.focus.bind(tex),
      pump: () => tex.tick(scene),
      settled: () => tex.settled(),
      uploads: () => tex.uploads,
      bake: () => info.v || 0,
    };
    const { volumes, shelf } = roomVolumes(info, text, want);
    const screens = paint(text.screens, Math.min(8, maxAniso), num('screens', 0.9), compact() ? .75 : 1);
    const { screenMeshes, pivots, liveCam, survey, arm } = dressModel(id, k, gltf.scene, scene, screens, glass, floors, hidden);
    const sky = buildSky(k, scene, hidden, { CAM, SUN, sunNow, PORTAL });
    const { hologram, drone, routeMap, comms } = await addThings(k, scene, text, volumes, { view: opts.view, code });
    const reader = words ? createReader({ scene, camera, text: { ...words, mark: text.nav }, onShown: opts.onShown, clearance: opts.clearance, titleOf: opts.titleOf, view: opts.view, pointer: opts.pointer }) : null;
    if (reader) hidden.push(reader.root);
    const rp = new RoomPicks({ info, text, display, words, scene, camera, CAM, TGT, reader, drone, comms, volumes, shelf, routeMap });
    scene.updateMatrixWorld(true);
    screenPicks(rp, screenMeshes);
    if (routeMap) {
      routeMap.face(CAM, camera);
      routeMap.stations.forEach((s, i) => { const st = text.stations?.[i]; holoPick(rp, s.grp, V(0, 0.42, 0), 0.48, 2.9, 0.3, s, st?.url, [st?.title, st?.sub].filter(Boolean).join(' · ').toUpperCase(), { i, at: routeMap.home(i) }); });
    }
    if (hologram && text.hologram) holoPick(rp, scene, hologram.root.position, 1.08, 3.9, 0.48, hologram, '/portfolio/personal-website/', text.hologram.title.toUpperCase());
    (info.focus || []).forEach((f, i) => exhibitPick(rp, f, i, id));
    const lens = info.telescope && k.skyTex ? (await import('./eyepiece.ts')).createEyepiece(k.skyTex, info.v ?? 0, opts) : null;
    if (lens) { scene.add(lens.mesh); hidden.push(lens.mesh); telescopePick(rp, lens.observe); }
    if (comms && text.comms) contactPick(rp, comms, text.comms.title);
    if (reader) readingPick(rp, reader);
    for (const door of info.doors || []) doorPick(rp, id, door);

    const unused = tex.check();
    const { probe, probeU, chart, shadow, liveRT, liveBlank } = k;
    const fixedProbe = prepareProbe(probeU && probe, drone, comms);
    const softwareProbe = opts.software && fixedProbe;
    function compileRoom(wait: boolean) {
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(mirror.rt);
      try {
        if (wait) return renderer.compileAsync(scene, camera);
        renderer.compile(scene, camera);
        return null;
      } finally { renderer.setRenderTarget(was); }
    }
    let machines: ReturnType<typeof import('./machines.ts')['machines']> | undefined;
    let disposed = false, clock = 0, started: number | undefined;
    void company?.then(module => {
      if (!module || disposed || signal?.aborted) return;
      const small = compact(opts.software);
      machines = module.machines(id, scene, k, camera, small);
      if (started != null) machines.update(clock);
      else if (!small) machines.prepare(CAM, TGT, info.fov ?? 50);
    }).catch((e: unknown) => console.warn('The room opened without machines', e));
    const dock = info.drone && B(info.drone.dock);
    const shift = (t: number) => {
      started ??= t;
      clock = still ? 0 : Math.max(0, t-started);
      const delivery = dock && drone && drone.open()<0 && drone.root.position.distanceToSquared(dock)>.025
        ? drone.root.position : undefined;
      const target = machines?.update(clock, delivery);
      survey?.(clock, target);
      arm?.(clock);
    };
    const release = () => {
      disposed = true;
      machines?.dispose(); lens?.dispose(); tex.dispose();
      reader?.dispose((m) => programsOf(renderer).retire(m));
      rp.waiting?.done(null);
      drone?.lit?.dispose?.(); commsLit?.dispose(); comms?.dispose(); chart?.dispose(); liveRT?.dispose(); liveBlank?.dispose();
      dispose(scene, (m) => programsOf(renderer).retire(m));
      screens.dispose(); shadow?.rt.dispose();
      if (shadow) programsOf(renderer).retire(shadow.mat);
    };
    let commsLit: ReturnType<typeof probeEnvironment> | null = null;
    cleanup = release;
    compileRoom(false);
    programsOf(renderer).adopt(scene, DEV);
    await tex.finish();
    signal?.throwIfAborted();
    if (!DEV && unused.length) tex.forget(unused);
    if (softwareProbe) await drained(renderer.getContext() as WebGL2RenderingContext, PROBE_WAIT_MS);
    if (drone && probe && probeU) drone.setEnv((drone.lit = probeEnvironment(renderer, probeU, probe)).texture);
    commsLit = comms && probe && probeU ? probeEnvironment(renderer, probeU, probe) : null;
    if (comms && commsLit) comms.setEnv(commsLit.texture);
    if (opts.change || softwareProbe) await bounded(compileRoom(true), WAIT_MS, id + ': the shader builds');
    const shadowDepth = shadow?.rt.depthTexture ?? null;
    const frame = new RoomFrame({ info, tex, phases, k, scene, sky, SUN, sunNow, PORTAL, pivots, liveCam, hologram, routeMap, drone, comms, reader, rp, screens });
    return {
      id, info, scene, eyepiece: lens, projectionCover: hologram?.cover, picks: rp.picks, floors, hidden, CAM, TGT, chart, reader, terminal: rp.terminal, volumes, comms,
      turn: routeMap?.turn ?? null,
      drone: drone?.root ?? comms?.drone,
      routeCard: (i) => routeMap?.stations[i]?.screen() ?? null,
      reads: (url) => rp.reads(url),
      heldVolume: () => drone?.open() ?? -1,
      read: (url, fly, source) => rp.read(url, fly, opts.software ? frame.last : undefined, source),
      CLOSE: routeMap?.close.pos ?? B(info.close || [0, 17.2, 2.15]), CLOSE_TGT: routeMap?.close.tgt ?? B(info.close_tgt || [0, 26, 2.6]), arc: info.holo ? 0.9 : 0.25,
      exposure: num('exp', info.exposure || 0.85),
      prepass: shadow ? windowShadowPass(shadow.rt, sunNow, still && !drone, (r) => frame.prepass(r)) : null,
      light: shadowDepth && info.portal ? {
        shadow: shadowDepth, density: info.shafts?.density ?? 1, dust: info.shafts?.dust ?? 0.5, reach: info.shafts?.reach ?? 6,
        readSun: (into) => { into.sunVP.copy(k.uSunVP.value); into.sunE.copy(k.uSunE.value); into.sun.copy(sunNow); into.portal.copy(PORTAL); into.axis.copy(sky.AXIS); },
        showCone: (visible) => { if (sky.cone) sky.cone.visible = visible; },
        litDust: (on) => { sky.beams.value = on ? 1 : 0; },
      } : null,
      update: (t) => { shift(t); frame.update(t); lens?.update(t); },
      capture: liveRT ? (r) => frame.capture(r) : null,
      dispose: release,
    };
  } catch (error) {
    cleanup();
    tex.forget([...tex.cache.keys()]);
    throw error;
  } finally {
    signal?.removeEventListener('abort', abandon);
  }
}
