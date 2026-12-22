// warmRoom: a room's shader programs built before a visit from scene.json and the room.glb head, with no textures, one at a time while the tab is hidden.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SKIP, num, B, dispose } from '../kit/index.ts';
import { coverPainter } from '../screens.ts';
import { probeEnvironment } from '../reflections.ts';
import { programsOf } from '../programs.ts';
import type { RoomId, RoomText } from '../types.ts';
import type { Mirror } from '../mirror.ts';
import { isRoomWords, type SceneInfo } from './info.ts';
import { roomDetail, type TexUniform } from './textures.ts';
import { createLook, glassMat } from './materials.ts';
import { addThings, dressModel } from './graph.ts';
import { buildSky } from './sky.ts';
import { roomVolumes } from './picks.ts';
import { readHead, skeleton } from './skeleton.ts';

export interface WarmParts {
  renderer: THREE.WebGLRenderer;
  software?: boolean;
  camera: THREE.PerspectiveCamera;
  mirror: Mirror;
  maxAniso: number;
  view(): [number, number];
  step(): Promise<void>;
  may(): boolean;
  signal: AbortSignal;
  after?(light: boolean): Promise<void>;
}

export interface Warmed { id: RoomId; bytes: number; programs: number; ms: number; marks: [string, number, number][] }

type Built = { currentProgram?: { isReady(): boolean } };
const blank = { bake: (): TexUniform => ({ value: null }) };
const standIn = (target: { texture: THREE.Texture; dispose(): void }) => {
  const { texture } = target, image = texture.image as { width: number; height: number }, out = new THREE.Texture();
  out.mapping = texture.mapping; out.image = { width: image.width, height: image.height }; target.dispose();
  return out;
};

export const nextTask = () => new Promise<void>((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });

export async function linked(renderer: THREE.WebGLRenderer, materials: Iterable<THREE.Material>, may: () => boolean) {
  const list = [...materials];
  while (may() && !list.every((m) => (renderer.properties.get(m) as Built).currentProgram?.isReady() !== false)) {
    const t = performance.now();
    while (performance.now() - t < 4) await nextTask();
  }
}

export function compileTo(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, target: THREE.WebGLRenderTarget, scene?: THREE.Scene) {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try { return renderer.compile(root, camera, scene); } finally { renderer.setRenderTarget(was); }
}

export function shaderCopy(source: THREE.ShaderMaterial, defines: Record<string, number>) {
  const { uniforms } = source;
  source.uniforms = {};
  try { return Object.assign(source.clone(), { uniforms, defines }); } finally { source.uniforms = uniforms; }
}

export async function warmQuads(renderer: THREE.WebGLRenderer, materials: THREE.Material[], target: THREE.WebGLRenderTarget, may: () => boolean, step: () => Promise<void>) {
  const quad = new THREE.PlaneGeometry(2, 2), camera = new THREE.Camera();
  try {
    for (const m of materials) {
      await step();
      const q = new THREE.Mesh(quad, m); q.frustumCulled = false;
      await linked(renderer, compileTo(renderer, q, camera, target), may);
    }
  } finally { quad.dispose(); for (const m of materials) programsOf(renderer).retire(m); }
}

export async function warmRoom(id: RoomId, text: RoomText, parts: WarmParts): Promise<Warmed> {
  if (!isRoomWords(text)) throw new Error(`${id}: missing room content`);
  const { renderer, camera, mirror, maxAniso, step, signal } = parts, keep = programsOf(renderer), t0 = performance.now(), start = renderer.info.programs?.length ?? 0;
  const base = `assets/${id}`;
  const marks: [string, number, number][] = [];
  const timed = async <T>(label: string, work: () => T | Promise<T>): Promise<T> => { const t = performance.now(); try { return await work(); } finally { marks.push([label, Math.round(t), Math.round(performance.now())]); } };
  let bytes = 0;
  const response = await fetch(`${base}/scene.json`, { cache: 'no-cache', signal });
  const body = await response.text(); bytes += body.length;
  const info = JSON.parse(body) as SceneInfo;
  await step();
  const { url, shadowSize } = roomDetail(base, info, parts.software);
  const head = await readHead(url, { signal, between: step }); bytes += head.bytes;
  await step();
  const gltf = await timed('parse', () => new GLTFLoader().parseAsync(skeleton(head.json), ''));
  await step();
  const scene = new THREE.Scene(), LIVE = !!info.finish && !SKIP.has('live');
  const CAM = B(info.cam), SUN = B(info.sun || [0, 1, 0.2]).normalize(), sunNow = SUN.clone(), PORTAL = B(info.portal || [0, 1e4, 0]);
  const t1 = performance.now(), k = createLook(info, blank, mirror, LIVE, sunNow, shadowSize), glass = glassMat(k), { volumes } = roomVolumes(info, text, undefined);
  const bind = await coverPainter(!!info.drone);
  const screens = bind(text.screens, Math.min(8, maxAniso), num('screens', 0.9), 0);
  screens.dispose();
  marks.push(['look', Math.round(t1), Math.round(performance.now())]);
  const lit: { dispose(): void }[] = [];
  let things: Awaited<ReturnType<typeof addThings>> | null = null;
  try {
    await step();
    await timed('dress', () => { dressModel(id, k, gltf.scene, scene, screens, glass, [], []); buildSky(k, scene, [], { CAM, SUN, sunNow, PORTAL }); });
    await step();
    things = await timed('things', () => addThings(k, scene, text, volumes, { view: parts.view }));
    const { drone, comms } = things;
    await step();
    const { probe, probeU, shadow } = k;
    const build = async (root: THREE.Object3D) => {
      const list: THREE.Object3D[] = [];
      root.updateMatrixWorld(true);
      root.traverse((o) => { if ('material' in o && o.material) list.push(o); });
      for (const o of list) {
        await step();
        const before = renderer.info.programs?.length ?? 0, t = performance.now();
        const built = compileTo(renderer, o, camera, mirror.rt, scene);
        if ((renderer.info.programs?.length ?? 0) === before) continue;
        await linked(renderer, built, parts.may);
        marks.push(['program ' + o.type, Math.round(t), Math.round(performance.now())]);
      }
    };
    await build(scene);
    if ((drone || comms) && probe && probeU) {
      await step();
      const env = await timed('probe', () => standIn(probeEnvironment(renderer, probeU, probe))); lit.push(env);
      drone?.setEnv(env); comms?.setEnv(env);
      await step();
      await build(scene);
    }
    if (shadow) {
      const proxies = new THREE.Group();
      scene.traverse((o) => { if (o instanceof THREE.Mesh && o.layers.isEnabled(1)) proxies.add(new THREE.Mesh(o.geometry, shadow.mat)); });
      scene.add(proxies);
      await build(proxies);
    }
    if (drone) {
      await step();
      const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), pmrem = new THREE.PMREMGenerator(renderer);
      try {
        const env = await timed('drone', () => standIn(pmrem.fromCubemap(cube.texture)));
        lit.push(env);
        drone.setEnv(env);
      } finally {
        cube.dispose(); keep.retirePmrem(pmrem);
      }
      await step();
      await build(drone.root);
    }
    await timed('post', () => parts.after?.(!!shadow && !!info.portal));
    return { id, bytes, programs: (renderer.info.programs?.length ?? 0) - start, ms: Math.round(performance.now() - t0), marks };
  } finally {
    things?.comms?.dispose();
    dispose(scene, (m) => keep.retire(m));
    screens.dispose(); k.shadow?.rt.dispose(); k.chart?.dispose(); k.liveRT?.dispose(); k.liveBlank?.dispose();
    for (const l of lit) l.dispose();
  }
}
