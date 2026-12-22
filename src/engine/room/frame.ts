// The room's work for each frame: the sky's roll, the orrery's phases, the moving things, the shadow pass and the live reflection.
import * as THREE from 'three';
import { B } from '../kit/index.ts';
import type { Screens } from '../screens.ts';
import type { Reader } from '../types-f4c.d.ts';
import type { Comms, Drone } from '../types-f4d.d.ts';
import type { SceneInfo } from './info.ts';
import type { Phases } from './phases.ts';
import type { RoomTextures } from './textures.ts';
import type { Look } from './materials.ts';
import type { Sky } from './sky.ts';
import type { RoomPicks } from './picks.ts';
import { programsOf } from '../programs.ts';

const _m3 = new THREE.Matrix3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion();

export interface FrameParts {
  info: SceneInfo; tex: RoomTextures; phases: Phases; k: Look; scene: THREE.Scene; sky: Sky;
  SUN: THREE.Vector3; sunNow: THREE.Vector3; PORTAL: THREE.Vector3; pivots: Map<number, THREE.Group>; liveCam: THREE.PerspectiveCamera | null;
  hologram: { update(t: number): void } | null; routeMap: { update(t: number): void } | null; drone: Drone | null; comms: Comms | null;
  reader: Reader | null; rp: RoomPicks; screens: Screens;
}

export class RoomFrame {
  frames = 0;
  last = 0;

  constructor(readonly p: FrameParts) {}

  update(t: number) {
    const { tex, scene, phases, sky: { sky, AXIS, frame }, SUN, sunNow, k: { skyU, NSKY, PHASES }, pivots, hologram, routeMap, drone, comms, reader, rp, screens } = this.p;
    tex.tick(scene);
    const roll = phases.rollAt(t);
    sky.quaternion.setFromAxisAngle(AXIS, roll); sunNow.copy(SUN).applyQuaternion(sky.quaternion);
    if (skyU && frame) skyU.uSkyM.value.copy(frame).multiply(_m3.setFromMatrix4(_m4.makeRotationFromQuaternion(_q.copy(sky.quaternion).invert())));
    if (NSKY) this.skyLayer(t, phases.skySources.length);
    const phi = phases.phi(t);
    for (const [turn, g] of pivots) g.rotation.y = phi * turn;
    if (PHASES.length === 3) this.chand(phi, PHASES);
    hologram?.update(t); routeMap?.update(t); drone?.update(t); reader?.update(t);
    rp.advance?.(t);
    rp.arrive();
    comms?.update(t, Math.min(0.1, t - this.last)); this.last = t; screens.update();
    if (drone && !drone.lit && ++this.frames > 3) this.lightDrone(drone);
  }

  skyLayer(t: number, NSKY: number) {
    const { tex, phases, k: { uSky } } = this.p;
    const [i, j, f] = phases.skyAt(t);
    if (tex.skyIn(i) && (!f || tex.skyIn(j))) uSky.value.set(i, j, f);
    else {
      let k = -1, d = Infinity;
      for (let m = 0; m < NSKY; m++) { const dm = Math.abs(((m - i - f) % NSKY + NSKY * 1.5) % NSKY - NSKY / 2); if (tex.skyIn(m) && dm < d) { k = m; d = dm; } }
      if (k >= 0) uSky.value.set(k, k, 0);
    }
  }

  chand(phi: number, PHASES: number[]) {
    const { phases: { chIn }, k: { uChand } } = this.p;
    const w = PHASES.map((p) => (1 + 2 * Math.cos(phi - p)) / 3);
    if (chIn.every(Boolean)) uChand.value.set(w[0], w[1], w[2]);
    else {
      const s = w.reduce((a, x, k) => a + (chIn[k] ? x : 0), 0), near = chIn.indexOf(true) < 0 ? -1 : w.reduce((b, x, k) => (chIn[k] && (b < 0 || x > w[b]) ? k : b), -1);
      const v = w.map((x, k) => (s > 0.05 ? (chIn[k] ? x / s : 0) : +(k === near)));
      uChand.value.set(v[0], v[1], v[2]);
    }
  }

  lightDrone(drone: Drone) {
    const { info, scene, tex: { renderer } } = this.p, deliver = info.drone?.deliver;
    if (!deliver) return;
    const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), eye = new THREE.CubeCamera(0.05, 100, cube), pmrem = new THREE.PMREMGenerator(renderer);
    const visible = drone.root.visible, xr = renderer.xr.enabled;
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    try {
      eye.position.copy(B(deliver)); drone.root.visible = false;
      eye.update(renderer, scene);
      const lit = pmrem.fromCubemap(cube.texture);
      try { drone.setEnv(lit.texture); drone.lit = lit; }
      catch (error) { lit.dispose(); throw error; }
    } finally {
      drone.root.visible = visible; renderer.xr.enabled = xr;
      renderer.setRenderTarget(target, face, mip);
      cube.dispose(); programsOf(renderer).retirePmrem(pmrem);
    }
  }

  prepass(renderer: THREE.WebGLRenderer) {
    const { scene, PORTAL, sunNow, k: { shadow, shadowHalf, uSunVP } } = this.p;
    if (!shadow) return;
    const c = shadow.cam, h = shadowHalf;
    c.left = c.bottom = -h; c.right = c.top = h; c.updateProjectionMatrix();
    c.position.copy(PORTAL).addScaledVector(sunNow, 60); c.up.set(1, 0, 0); c.lookAt(PORTAL); c.updateMatrixWorld();
    uSunVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const material = scene.overrideMaterial, clear = renderer.autoClearColor;
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    try {
      c.layers.set(1); scene.overrideMaterial = shadow.mat;
      renderer.autoClearColor = false; renderer.setRenderTarget(shadow.rt); renderer.render(scene, c);
    } finally {
      scene.overrideMaterial = material; renderer.autoClearColor = clear;
      renderer.setRenderTarget(target, face, mip);
    }
  }

  capture(renderer: THREE.WebGLRenderer) {
    const { scene, liveCam, k: { liveU, liveRT, liveBlank } } = this.p;
    if (!liveCam || !liveU || !liveRT || !liveBlank) return;
    const bg = scene.background, clear = renderer.getClearAlpha(), u = liveU.tLive;
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    try {
      scene.background = null; renderer.setClearAlpha(0); u.value = liveBlank.texture;
      renderer.setRenderTarget(liveRT); renderer.render(scene, liveCam);
    } finally {
      scene.background = bg; renderer.setClearAlpha(clear); u.value = liveRT.texture;
      renderer.setRenderTarget(target, face, mip);
    }
  }
}
