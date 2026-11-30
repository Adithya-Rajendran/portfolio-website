// The sky beyond the window, the sun, Earth's storms, the shaft of sunlight and the dust in the room, with their materials.
import * as THREE from 'three';
import { SKIP, num, V, B, GLOW, uTime, uPx, uMirror, cloud } from '../kit/index.ts';
import { tanHalf } from '../kit/view.ts';
import { bakedMat, EARTH, type Look } from './materials.ts';
import type { SceneInfo } from './info.ts';

export interface Light { CAM: THREE.Vector3; SUN: THREE.Vector3; sunNow: THREE.Vector3; PORTAL: THREE.Vector3 }
export interface Sky { sky: THREE.Group; AXIS: THREE.Vector3; frame: THREE.Matrix3 | null; cone: THREE.Mesh | null; beams: { value: number } }

export function buildSky(k: Look, scene: THREE.Scene, hidden: THREE.Object3D[], { CAM, SUN, sunNow, PORTAL }: Light): Sky {
  const { info, LIVE, SPUN, skyTex, skyU } = k;
  let frame: THREE.Matrix3 | null = null, cone: THREE.Mesh | null = null;
  const beams = { value: 0 };
  const sky = new THREE.Group(), AXIS = SPUN ? B(SPUN.axis).normalize() : PORTAL.clone().sub(CAM).normalize(); scene.add(sky);
  if (info.portal && skyTex) {
    const D = 900, dir = AXIS.clone(), size = 2 * D * tanHalf(info.backdrop_fov || 80);
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(size, size), bakedMat(k, skyTex, null, EARTH));
    backdrop.material.vertexShader = `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv;
      vec3 ray=(modelMatrix*vec4(position,1.)).xyz; vW=cameraPosition+ray;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.); }`;
    backdrop.position.copy(dir).multiplyScalar(D); backdrop.lookAt(0, 0, 0); backdrop.frustumCulled = false;
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sunMat(LIVE, sunNow));
    sun.frustumCulled = false; sun.renderOrder = 1; sky.add(backdrop); scene.add(sun);
    backdrop.updateMatrix();
    if (skyU) {
      const e = backdrop.matrix.elements, ax = (i: number) => V(e[i], e[i + 1], e[i + 2]).normalize(), along = backdrop.position.clone().normalize();
      frame = new THREE.Matrix3().set(...ax(0).toArray(), ...ax(4).toArray(), ...along.toArray());
    }
  }
  if (info.earth && !SKIP.has('storms')) {
    const { pos, seed } = stormPoints(info.earth, SUN, CAM);
    const storms = cloud(pos, stormMat(), { seed });
    storms.renderOrder = 1; sky.add(storms);
  }
  if (info.portal_r && !SKIP.has('shaft')) {
    const R = info.portal_r * 0.86, lo = V(-10.5, 0, PORTAL.z), hi = V(10.5, 12.8, -(info.y0 ?? -7));
    const g = new THREE.BoxGeometry(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z); g.translate((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2);
    cone = new THREE.Mesh(g, shaftMat(PORTAL, sunNow, R, lo, hi));
    cone.frustumCulled = false; cone.renderOrder = 4; scene.add(cone);
  }
  if (!SKIP.has('dust')) {
    const { pos, seed } = dustPoints();
    const dust = cloud(pos, dustMat(k, sunNow, PORTAL, AXIS, beams), { seed });
    scene.add(dust); hidden.push(dust);
  }
  return { sky, AXIS, frame, cone, beams };
}

function sunMat(LIVE: boolean, sunNow: THREE.Vector3) {
  return new THREE.ShaderMaterial({
      ...GLOW, uniforms: { uDir: { value: sunNow }, uSize: { value: 0.16 }, uGain: { value: num('sun', 1.0) }, uMirror },
      vertexShader: `uniform vec3 uDir; uniform float uSize; varying vec2 vP;
        void main(){ vP = position.xy; vec3 c = mat3(viewMatrix)*uDir*860.0;
          gl_Position = projectionMatrix*vec4(c + vec3(position.xy*uSize*860.0, 0.0), 1.0); }`,
      fragmentShader: `uniform float uGain, uMirror; varying vec2 vP;
        void main(){ ${LIVE ? 'if (uMirror > 0.5) discard;' : ''}
          float r = length(vP), a = atan(vP.y, vP.x);
          float disc = smoothstep(0.034, 0.024, r)*mix(70.0, 2600.0, uMirror);
          float halo = 2.2*exp(-r*20.0) + 0.3*exp(-r*5.0);
          float spikes = pow(abs(cos(a*3.0 + 0.4)), 60.0)*exp(-r*7.0)*0.5;
          vec3 col = vec3(1.0, 0.86, 0.68)*(disc + halo + spikes)*(1.0 - smoothstep(0.85, 1.0, r));
          gl_FragColor = vec4(col*uGain, 1.0); }`,
  });
}

function stormMat() {
  return new THREE.ShaderMaterial({
      ...GLOW, uniforms: { uTime, uPx },
      vertexShader: `attribute float seed; uniform float uTime, uPx; varying float vA;
        float h(float n){ return fract(sin(n*91.345)*47453.5); }
        void main(){
          vec4 mv = viewMatrix*vec4(cameraPosition + mat3(modelMatrix)*position, 1.0); gl_Position = projectionMatrix*mv;
          float cellId = floor(seed), slot = floor(uTime*1.7 + h(cellId)*9.0);
          float burst = step(0.72, h(slot*0.37 + cellId));
          float f = fract(uTime*1.7 + h(cellId)*9.0);
          float flick = step(0.5, h(floor(uTime*24.0) + seed*13.0))*exp(-f*5.0);
          vA = burst*flick*step(0.35, h(slot + seed*7.0));
          gl_PointSize = (0.012 + 0.02*h(seed*3.1))*uPx; }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.62, 0.72, 1.0)*vA*1.6*smoothstep(0.5, 0.0, d), 1.0); }`,
  });
}

function shaftMat(PORTAL: THREE.Vector3, sunNow: THREE.Vector3, R: number, lo: THREE.Vector3, hi: THREE.Vector3) {
  return new THREE.ShaderMaterial({
      ...GLOW, depthTest: false, side: THREE.BackSide, uniforms: { uC: { value: PORTAL }, uS: { value: sunNow }, uR: { value: R }, uK: { value: num('haze', 0.4) }, uLo: { value: lo }, uHi: { value: hi } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform vec3 uC, uS, uLo, uHi; uniform float uR, uK; varying vec3 vW;
        void main(){
          vec3 o = cameraPosition, d = normalize(vW - o), uA = -uS;
          vec3 A0 = o + uA*((uC.z - o.z)/uA.z) - uC, B = d - uA*(d.z/uA.z);
          float qa = dot(B.xy, B.xy), qb = dot(A0.xy, B.xy), qc = dot(A0.xy, A0.xy) - uR*uR, disc = qb*qb - qa*qc;
          if (disc <= 0.0 || qa < 1e-8) discard;
          float s = sqrt(disc), t0 = max((-qb - s)/qa, 0.0), t1 = (-qb + s)/qa;
          vec3 inv = 1.0/(d + vec3(1e-6)), ta = (uLo - o)*inv, tb = (uHi - o)*inv, mn = min(ta, tb), mx = max(ta, tb);
          t0 = max(t0, max(mn.x, max(mn.y, mn.z))); t1 = min(t1, min(mx.x, min(mx.y, mx.z)));
          float len = max(t1 - t0, 0.0);
          float mu = dot(uA, -d), gg = 0.6;
          float phase = (1.0 - gg*gg)/(12.566*pow(max(1.0 + gg*gg - 2.0*gg*mu, 1e-3), 1.5));
          gl_FragColor = vec4(vec3(1.0, 0.84, 0.66)*(0.0075*uK*len*phase), 1.0);
        }`,
  });
}

function dustMat(k: Look, sunNow: THREE.Vector3, PORTAL: THREE.Vector3, AXIS: THREE.Vector3, beams: { value: number }) {
  const { info, shadow, uSunVP } = k, glint = info.shafts?.dust ?? 0.5;
  return new THREE.ShaderMaterial({
      ...GLOW, uniforms: { uTime, uPx, uSun: { value: sunNow }, uPortal: { value: PORTAL }, uPR: { value: (info.portal_r || 1) * 0.86 },
        uAxis: { value: AXIS }, uSunVP, tShadow: { value: shadow?.rt.depthTexture ?? null }, uBeams: beams },
      vertexShader: `attribute float seed; uniform float uTime, uPx, uPR, uBeams; uniform vec3 uSun, uPortal, uAxis; uniform mat4 uSunVP; uniform sampler2D tShadow; varying vec3 vC;
        void main(){ vec3 p = position; float t = uTime*0.12;
          p.x += sin(t + seed)*0.5; p.y += sin(t*0.7 + seed*1.7)*0.4; p.z += cos(t*0.9 + seed*0.6)*0.5;
          vec4 mv = modelViewMatrix*vec4(p, 1.0); gl_Position = projectionMatrix*mv;
          float px = (0.010 + 0.008*fract(seed))*uPx/max(-mv.z, 0.01); gl_PointSize = max(px, 1.6);
          vec3 q = p - uPortal; float along = -dot(q, uSun), off = length(q + uSun*along);
          float lit = (1.0 - smoothstep(uPR*0.8, uPR, off))*step(0.0, along);
          if (uBeams > 0.5) {
            vec3 w = (modelMatrix*vec4(p, 1.0)).xyz, sp = (uSunVP*vec4(w, 1.0)).xyz*0.5 + 0.5;
            bool box = all(greaterThan(sp, vec3(0.0))) && all(lessThan(sp, vec3(1.0)));
            lit = box && dot(uPortal - w, uAxis) > 0.0 ? step(sp.z - 0.002, texture2D(tShadow, sp.xy).r)*${(1 + 3 * glint).toFixed(3)} : 0.0;
          }
          vC = mix(vec3(0.75,0.88,1.0)*0.1, vec3(1.0,0.82,0.62)*1.3, lit)*(0.25 + 0.5*fract(seed*7.3))*smoothstep(0.6, 3.0, -mv.z)*min(1.0, px*px/2.56); }`,
      fragmentShader: `varying vec3 vC; void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vC*a*a, 1.0); }`,
  });
}

function stormPoints(earth: NonNullable<SceneInfo['earth']>, SUN: THREE.Vector3, CAM: THREE.Vector3) {
  const C = B(earth.c), U = B(earth.u).normalize(), pos: number[] = [], seed: number[] = [];
  const across = V().crossVectors(U, SUN).normalize(), sunward = SUN.clone().addScaledVector(U, -SUN.dot(U)).normalize(), jit = () => (Math.random() - 0.5) * 0.035;
  for (const [a, b, n] of [[-0.09, -0.16, 7], [0.07, -0.21, 6], [-0.2, -0.1, 5], [0.16, -0.13, 6], [0.0, -0.27, 5]]) {
    for (let i = 0; i < n; i++) {
      const p = U.clone().addScaledVector(across, a + jit()).addScaledVector(sunward, b + jit()).normalize().multiplyScalar(earth.r * 1.002).add(C).sub(CAM).setLength(870);
      pos.push(p.x, p.y, p.z); seed.push(a * 91.7 + b * 37.3 + Math.random() * 0.3);
    }
  }
  return { pos, seed };
}

function dustPoints() {
  const N = 1200, rnd = Math.random, pos = Array.from({ length: N }, () => [(rnd() - 0.5) * 13, rnd() * 9 + 0.2, 4 - rnd() * 30]).flat();
  return { pos, seed: Array.from({ length: N }, () => rnd() * 100) };
}
