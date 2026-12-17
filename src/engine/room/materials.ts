// The room's materials: the shared uniforms and GLSL pieces, and one builder for each kind of surface.
import * as THREE from 'three';
import { SKIP, num, V, B, VERT, DIST, DSCALE, GLOW, uMirror, uPx } from '../kit/index.ts';
import { tanHalf } from '../kit/view.ts';
import { probePars, chartPars, chartParsLive, chartReflection, liveSpecPars } from '../reflections.ts';
import { windowShadow } from '../sunlight.ts';
import type { Mirror } from '../mirror.ts';
import type { RoomTextures, TexUniform } from './textures.ts';
import type { Lamp, SceneInfo } from './info.ts';
import { lampData, type LampGrid } from './lamps.ts';
import { bandVertex, measureBands } from './bands.ts';
import { pointPair } from './pointPair.ts';

const CH_GAIN = num('chandgain', 1);
export const EARTH = num('earth', 1);

export type Look = ReturnType<typeof createLook>;
type Uniforms = Record<string, THREE.IUniform>;

export function createLook(info: SceneInfo, tex: Pick<RoomTextures, 'bake'>, mirror: Mirror, LIVE: boolean, sunNow: THREE.Vector3, shadowSize = 2048) {
  const bakeTex = (name: string, aniso?: number, panorama?: boolean) => tex.bake(name, aniso, panorama);
  const DEC = `vec3 dec(vec4 t){ return t.rgb*t.rgb*${info.hdr_range.toFixed(1)}; }`;
  const strip = stripMat(info);
  const uChand = { value: V(1 / 3, 1 / 3, 1 / 3) }, PHASES = (info.chand?.phases || []).map((d) => d * Math.PI / 180);
  const LAYERED = new Set<string | null>(PHASES.length === 3 ? info.chand?.layered ?? [] : []);
  const layerUniforms = (grp: string | null): Uniforms => (LAYERED.has(grp) ? { lc: bakeTex(`${grp}_c`, 1) } : {});
  const layerGLSL = (grp: string | null, into: string) => (LAYERED.has(grp)
    ? `${into} += max(dec(texture(lc, vec3(vUv, 0.0)))*uChand.x + dec(texture(lc, vec3(vUv, 1.0)))*uChand.y + dec(texture(lc, vec3(vUv, 2.0)))*uChand.z, 0.0)*${CH_GAIN.toFixed(3)};` : '');
  const SPUN = info.spin, LIT = new Set<string | null>(SPUN?.layered || []), NSKY = SPUN?.phases || 0, SH = num('shadow', shadowSize);
  const shadowHalf = SPUN?.half || (info.portal_r || 5) + 1.2, shadowTexel = 2*shadowHalf/Math.max(1,SH);
  const shadow = SPUN ? { rt: new THREE.WebGLRenderTarget(SH, SH, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(SH, SH), generateMipmaps: false }),
    cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 40, 110), mat: new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }) } : null;
  const uSunVP = { value: new THREE.Matrix4() }, uSunDir = { value: sunNow }, uSky = { value: V(0, 1, 0) },
    uSunE = { value: V(...(SPUN?.sun_e || [0, 0, 0])).multiplyScalar(num('sunlight', 1) / Math.PI) };
  const litUniforms = (grp: string | null): Uniforms => {
    if (!LIT.has(grp) || !shadow) return {};
    return { tAlb: bakeTex(`${grp}_a`, 4), sk: bakeTex(`${grp}_s`, 1), tShadow: { value: shadow.rt.depthTexture }, uSunVP, uSunDir, uSunE, uSky };
  };
  const probe = info.probe, polished = new Set<string | null>(LIVE ? [] : probe?.groups || []), finished = new Set<string | null>(LIVE ? info.finish?.groups : []);
  const chart = probe && info.map && !SKIP.has('chartreflection') ? chartReflection(B(info.map.c),info.map.r,mirror) : null;
  let probeU: Uniforms | undefined;
  if (probe) {
    const a = B(probe.bounds.min), b = B(probe.bounds.max);
    probeU = {tRoomSpec:bakeTex('probe_c',1,true), uProbePos:{value:'origin' in probe ? B(probe.origin) : probe.probes.map((p) => B(p.origin))},
      uBoxLo:{value:a.clone().min(b)}, uBoxHi:{value:a.clone().max(b)}, uProbeRange:{value:probe.range}, uSpecGain:{value:num('spec',1)}};
  }
  const skyTex = info.portal ? bakeTex('backdrop', 4) : null;
  const skyU = LIVE && skyTex && !SKIP.has('skyrefl') ? { tSky: skyTex, uSkyM: { value: new THREE.Matrix3() }, uSkyHalf: { value: tanHalf(info.backdrop_fov || 80) },
    uSkyGain: { value: EARTH }, uSkyLod: skyTex.lodBias ??= { value: 0 } } : null;
  const center = info.chand?.center;
  const LIVE_LAYER = 6, liveHalf = .75, liveSize = Math.round(liveHalf * THREE.MathUtils.clamp(num('livecube', 512), 128, 2048));
  const liveRT = LIVE && center && !SKIP.has('liverefl') ? new THREE.WebGLRenderTarget(liveSize, liveSize, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null;
  if (liveRT) liveRT.texture.name = 'orrery';
  const liveBlank = liveRT && new THREE.WebGLRenderTarget(1, 1);
  const liveU = liveRT && center ? { tLive: { value: liveRT.texture }, uLiveEye: { value: B([center[0], center[1], 2.4]) }, uLiveC: { value: B(center) },
    uLiveR: { value: num('liver', 2.6) }, uLiveHalf: { value: liveHalf }, uLiveLod: { value: Math.log2(liveSize / (128 * liveHalf)) } } : null;
  const LAMPS: Lamp[] = LIVE && !SKIP.has('lamps') ? (info.lights || []).slice(0, 16) : [];
  const LAMP_DATA = lampData(LAMPS);
  let lampGrid: LampGrid | null = null;
  const makeLampU = (lamps: Lamp[]): Uniforms => (lamps.length ? {
    uLP: { value: lamps.map((l) => B(l.pos)) }, uLI: { value: lamps.map((l) => V(...l.intensity)) },
    uLD: { value: lamps.map((l) => (l.dir ? B(l.dir).normalize() : V())) },
    uLS: { value: lamps.map((l) => V(l.radius, 'cos' in l ? l.cos : -2, 'smooth' in l ? l.smooth : 0)) },
    ...(lampGrid ? lampGrid.uniforms : {}),
  } : {});
  const liveParsCache = new Map<number, string>();
  const makeLivePars = (lamps: Lamp[]) => {
    if (!LIVE || !probe) return '';
    const n = lamps.length;
    if (!liveParsCache.has(n)) liveParsCache.set(n, liveSpecPars({ probes: probe.probes?.length || 1, sky: !!skyU, live: !!liveU, lights: n, grid: n && lampGrid ? lampGrid.K : 0 }));
    return liveParsCache.get(n) ?? '';
  };
  const visibility = windowShadow(shadowTexel,SH);
  const colorByLight = (grp: string | null) => !!grp && LIT.has(grp) && !!info.irradiance?.includes(grp);
  const paint = (grp: string | null, into: string) => colorByLight(grp) ? `vec4 a = texture2D(tAlb, vUv); ${into} *= a.rgb*a.rgb;` : '';
  const sunColor = (grp: string | null) => colorByLight(grp) ? '' : 'vec4 a = texture2D(tAlb, vUv);';
  const litGLSL = (grp: string | null, into: string, normal = 'normalize(vN)') => (LIT.has(grp) ? `
      ${into} += mix(dec(texture(sk, vec3(vUv, uSky.x))), dec(texture(sk, vec3(vUv, uSky.y))), uSky.z)*${num('sky', 1).toFixed(3)};
      ${paint(grp, into)}
      vec3 n = ${normal}; float ndl = dot(n, uSunDir), open = windowVisibility(vW, n, ndl);
      if (open > 0.) {
        ${sunColor(grp)}
        ${into} += (a.rgb*a.rgb${polished.has(grp) ? ' + sunSpec(n,normalize(cameraPosition-vW),uSunDir)' : ''})*uSunE*(ndl*open);
      }` : '');
  const vert = (grp: string | null) => (LIT.has(grp) || polished.has(grp) ? `varying vec2 vUv; varying vec3 vW,vN; ${polished.has(grp) ? 'varying vec4 vFinish;' : ''}
    void main(){ vUv = uv; vN = (vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
      ${polished.has(grp) ? 'vFinish = color;' : ''} vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }` : VERT);
  const PARS = `uniform sampler2D map, tAlb, tShadow; uniform highp sampler2DArray lc, sk; uniform vec3 uChand, uSunDir, uSunE, uSky; uniform mat4 uSunVP; uniform float uMirror;
    varying vec2 vUv; varying vec3 vW, vN; ${DEC} ${visibility}`;
  const F0 = ((info.floor.ior - 1) / (info.floor.ior + 1)) ** 2, ROUGH = (info.floor.rough[0] + info.floor.rough[1]) / 2;
  const look = { info, tex, mirror, LIVE, DEC, strip, uChand, PHASES, layerUniforms, layerGLSL, SPUN, LIT, NSKY, shadow, shadowHalf, uSunVP, uSunDir, uSky, uSunE, litUniforms,
    probe, polished, finished, chart, probeU, skyTex, skyU, LIVE_LAYER, liveRT, liveBlank, liveU, LAMPS, LAMP_DATA, makeLampU, makeLivePars, visibility, litGLSL, paint, sunColor, vert, PARS,
    F0, ROUGH, lampGrid: () => lampGrid, setLampGrid: (g: LampGrid | null) => { lampGrid = g; } };
  return look;
}
const LUM = 'vec3(.2126,.7152,.0722)';
const FINISH_VIEW = num('finishview', 0);

export function stripMat(info: SceneInfo) {
  return new THREE.ShaderMaterial({
    uniforms: { uMirror, uRange: { value: info.em_range || 8 } }, side: THREE.DoubleSide, vertexColors: true,
    vertexShader: `uniform float uRange; varying vec3 vC; varying vec3 vW;
      void main(){ vC = color.rgb*uRange; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uMirror; varying vec3 vC; varying vec3 vW; void main(){ gl_FragColor = vec4(vC, 1.0); ${DIST} }`,
  });
}

export function flatMat(color: THREE.Color) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: color }, uMirror }, side: THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `uniform vec3 color; uniform float uMirror; varying vec3 vW; void main(){ gl_FragColor = vec4(color, 1.0); ${DIST} }`,
  });
}

function stripLight(source: THREE.MeshStandardMaterial, mirror: Mirror, vertexShader: string, uniforms: Uniforms, side = source.side) {
  const radiance = V().setFromColor(source.emissive).multiplyScalar(source.emissiveIntensity);
  if (mirror.rt.texture.type === THREE.UnsignedByteType) radiance.clampScalar(0, 1);
  return new THREE.ShaderMaterial({
    name: source.name, side, toneMapped: false,
    uniforms: { uMirror, uLight: { value: radiance }, ...uniforms },
    vertexShader,
    fragmentShader: `uniform vec3 uLight; uniform float uMirror; varying vec2 vStrip; varying vec3 vW;
      void main(){
        float coverage = clamp(vStrip.y + .5 - abs(vStrip.x), 0., min(1., 2.*vStrip.y));
        gl_FragColor = vec4(uLight*coverage, 1.0); ${DIST}
      }`,
  });
}

export function bandLightMat(mesh: THREE.Mesh, source: THREE.MeshStandardMaterial, mirror: Mirror) {
  measureBands(mesh);
  return stripLight(source, mirror, bandVertex, { uPx });
}

export function workLightMat(mesh: THREE.Mesh, source: THREE.MeshStandardMaterial, mirror: Mirror) {
  const box = new THREE.Box3().setFromObject(mesh), half = box.getSize(V()).multiplyScalar(.5);
  if (half.x <= Math.max(half.y, half.z) * 8) return source;
  return stripLight(source, mirror, `uniform vec3 uCenter, uHalf; uniform vec2 uSize; uniform bool uFilter; varying vec2 vStrip; varying vec3 vW;
      vec2 delta(vec4 d, vec4 p){ return .5*uSize*(d.xy - p.xy*d.w/p.w)/p.w; }
      void main(){
        vec4 w = modelMatrix*vec4(position, 1.0); mat4 vp = projectionMatrix*viewMatrix;
        vec4 clip = vp*w; gl_Position = clip; vW = w.xyz; vStrip = vec2(0., .5);
        if (!uFilter || clip.w < .1) return;
        vec4 mid = vp*vec4(w.x, uCenter.yz, 1.);
        if (mid.w < .1) return;
        vec2 axis = delta(vp[0], mid);
        if (dot(axis, axis) < 1e-8) return;
        vec2 n = normalize(vec2(-axis.y, axis.x));
        float radius = abs(dot(n, delta(vp[1], mid)))*uHalf.y + abs(dot(n, delta(vp[2], mid)))*uHalf.z;
        float d = dot(n, (clip.xy/clip.w - mid.xy/mid.w)*.5*uSize);
        float pad = .5*d/max(radius, 1e-5);
        gl_Position.xy += n*2.*pad*clip.w/uSize;
        gl_Position.z -= .5*abs(projectionMatrix[3][2])/max(.001, uSize.y*projectionMatrix[1][1]);
        vStrip = vec2(d + pad, radius);
      }`, {
    uSize: { value: mirror.size }, uCenter: { value: box.getCenter(V()) }, uHalf: { value: half },
    uFilter: { get value() { return uMirror.value > .5 && !mirror.rt.samples; } },
  }, THREE.DoubleSide);
}

export function bakedMat(k: Look, map: TexUniform, grp: string | null, gain = 1, lamps = k.LAMPS): THREE.ShaderMaterial {
  const { finished, polished, uChand, chart, probeU, PARS, layerUniforms, litUniforms, vert, layerGLSL, litGLSL } = k;
  return (finished.has(grp) ? liveMat(k, map, grp, gain, lamps) : new THREE.ShaderMaterial({
    uniforms: { map, uMirror, uGain: { value: gain }, uChand, ...layerUniforms(grp), ...litUniforms(grp), ...(polished.has(grp) ? {...probeU,...chart?.uniforms} : {}) },
    side: THREE.DoubleSide, vertexColors: polished.has(grp), vertexShader: vert(grp),
    fragmentShader: `${PARS} uniform float uGain; ${polished.has(grp) ? probePars + (chart ? chartPars : '') : ''}
      void main(){ vec3 c = dec(texture2D(map, vUv)); ${layerGLSL(grp, 'c')} ${litGLSL(grp, 'c')}
        ${polished.has(grp) ? 'vec3 N = normalize(vN), V = normalize(cameraPosition-vW); c += roomSpec(vW,dot(N,V) < 0. ? -N : N,V);' : ''}
        ${polished.has(grp) && chart ? 'c += chartLight(vW,N,V);' : ''}
        gl_FragColor = vec4(c*uGain, 1.0); ${DIST} }`,
  }));
}

export function liveMat(k: Look, map: TexUniform, grp: string | null, gain: number, lamps = k.LAMPS) {
  const { uChand, chart, probeU, skyU, liveU, PARS, LIT, layerUniforms, litUniforms, layerGLSL, makeLampU, makeLivePars } = k;
  const bakeTex = (name: string, aniso?: number) => k.tex.bake(name, aniso);
  const pairs = !SKIP.has('pair') && lamps.length > 0 && !k.lampGrid() && lamps.every(l => !l.dir);
  return new THREE.ShaderMaterial({
    uniforms: { map, tFin: bakeTex(`${grp}_f`, 2), uMirror, uGain: { value: gain }, uChand, ...layerUniforms(grp), ...litUniforms(grp), ...probeU, ...skyU, ...liveU, ...makeLampU(lamps), ...chart?.uniforms },
    side: THREE.DoubleSide, vertexColors: true,
    vertexShader: `attribute vec2 uv1; varying vec2 vUv, vCoat; varying vec3 vW, vN; varying vec4 vSpec;
      void main(){ vUv = uv; vCoat = uv1; vSpec = color; vN = (vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
        vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${PARS} uniform float uGain; uniform sampler2D tFin; varying vec2 vCoat; varying vec4 vSpec;
      ${makeLivePars(lamps)} ${chart ? chartParsLive : ''} ${pairs ? pointPair(lamps.length) : ''}
      void main(){
        vec3 c = dec(texture2D(map, vUv)); ${layerGLSL(grp, 'c')}
        ${LIT.has(grp) ? `c += mix(dec(texture(sk, vec3(vUv, uSky.x))), dec(texture(sk, vec3(vUv, uSky.y))), uSky.z)*${num('sky', 1).toFixed(3)};` : ''}
        ${k.paint(grp, 'c')}
        c *= ${num('baked', 1).toFixed(3)};
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW), dNx = dFdx(N), dNy = dFdy(N); if (dot(N, V) < 0.) N = -N;
        float nv = clamp(dot(N, V), 1e-3, 1.);
        vec4 fin = texture2D(tFin, vUv);
        float rough = clamp(fin.r, .045, 1.), coatW = vSpec.a, coatR = clamp(vCoat.x, .045, 1.);
        float widen = min(.5*(dot(dNx, dNx) + dot(dNy, dNy)), .18);
        float sunA = sqrt(rough*rough*rough*rough + widen), sunCoatA = sqrt(coatR*coatR*coatR*coatR + widen);
        vec3 F0 = vSpec.rgb*(2.*fin.a);
        vec2 ab = envAB(rough, nv), ab1 = envAB(rough, 1.), cb = envAB(coatR, nv), cb1 = envAB(coatR, 1.);
        vec3 E = F0*ab.x + ab.y; float Ec = coatW*(.04*cb.x + cb.y);
        float keep = (1. - dot(E, ${LUM}))/max(.05, 1. - dot(F0*ab1.x + ab1.y, ${LUM}))*(1. - Ec)/max(.05, 1. - coatW*(.04*cb1.x + cb1.y));
        c *= keep;
        vec3 R = reflect(-V, N);
        const float ENV = ${num('env', 1).toFixed(3)};
        Env env = envSetup(vW, R);
        float filteredRough = sqrt(min(sunA, 1.)), coatFiltered = sqrt(min(sunCoatA, 1.));
        vec3 spec = envLobe(env, vW, R, filteredRough)*E*specOcc(fin.g, nv, rough)*ENV;
        ${pairs ? 'vec3 baseLight, coatLight; pointPair(vW,N,V,F0,R,filteredRough,coatFiltered,coatW>.005,baseLight,coatLight); spec += baseLight*fin.b;' : lamps.length ? 'spec += lampLobe(vW, N, V, F0, filteredRough)*fin.b;' : ''}
        ${chart ? 'spec += chartLive(vW, N, V, E, filteredRough);' : ''}
        ${LIT.has(grp) ? `float ndl = dot(N, uSunDir), open = windowVisibility(vW, N, ndl);
        if (open > 0.) { ${k.sunColor(grp)} c += a.rgb*a.rgb*keep*uSunE*(ndl*open);
          spec += ggx(N, V, uSunDir, F0, max(sunA, .002))*uSunE*(3.14159265*open); }` : 'float open = 0.;'}
        if (coatW > .005) {
          spec = spec*(1. - Ec) + envLobe(env, vW, R, coatFiltered)*Ec*specOcc(fin.g, nv, coatR)*ENV;
          ${pairs ? 'spec += coatLight*(coatW*fin.b);' : lamps.length ? 'spec += lampLobe(vW, N, V, vec3(.04), coatFiltered)*(coatW*fin.b);' : ''}
          ${LIT.has(grp) ? 'if (open > 0.) spec += ggx(N, V, uSunDir, vec3(.04), max(sunCoatA, .002))*uSunE*(3.14159265*open*coatW);' : ''}
        }
        gl_FragColor = vec4((c + spec*uSpecGain)*uGain, 1.0);
        ${FINISH_VIEW === 8 ? 'gl_FragColor = vec4(N*.5 + .5, 1.);' : FINISH_VIEW ? `gl_FragColor = vec4(vec3(${['fin.r', 'fin.g', 'fin.b', 'fin.a*2.', 'vSpec.a', 'keep', 'open'][FINISH_VIEW - 1]}), 1.);` : ''} ${DIST} }`,
  });
}

export function floorMat(k: Look, map: TexUniform, grp: string | null, lamps = k.LAMPS) {
  const { info, mirror, LIVE, LIT, F0, ROUGH, uChand, probeU, skyU, liveU, PARS, layerUniforms, litUniforms, layerGLSL, litGLSL, makeLampU, makeLivePars, vert } = k;
  return new THREE.ShaderMaterial({
    uniforms: { map, tRefl: { value: mirror.rt.texture }, uMirrorVP: { value: mirror.vp }, uSize: { value: mirror.size }, uPxR: mirror.pxPerRad,
      uMinLod: mirror.minLod, uAlpha: { value: ROUGH * ROUGH }, uTile: { value: info.floor.tile }, uF0: { value: F0 }, uFloorRefl: {value:num('floorrefl',1)}, uMirror, uChand, ...layerUniforms(grp), ...litUniforms(grp),
      ...(LIVE ? { ...probeU, ...skyU, ...liveU, ...makeLampU(lamps) } : {}) },
    vertexShader: vert(grp),
    fragmentShader: `${PARS}
      uniform sampler2D tRefl; uniform mat4 uMirrorVP; uniform vec2 uSize; uniform float uPxR, uAlpha, uTile, uF0, uMinLod, uFloorRefl;
      ${LIVE ? makeLivePars(lamps) : ''}
      void main(){
        vec3 diffuse = dec(texture2D(map, vUv)); ${layerGLSL(grp, 'diffuse')} ${litGLSL(grp, 'diffuse', 'vec3(0., 1., 0.)')}
        vec3 V = normalize(cameraPosition - vW);
        float cosT = clamp(V.y, 0.0, 1.0);
        vec2 f = fract(vW.xz/uTile), dl = min(f, 1. - f)*uTile;
        vec2 fw = max(fwidth(vW.xz), vec2(1e-5));
        vec2 edges = (1. - smoothstep(vec2(.0035), vec2(.0035) + fw*1.2, dl))*min(.012/fw, vec2(1.));
        float joint = edges.x + edges.y - edges.x*edges.y;
        vec4 clip = uMirrorVP*vec4(vW, 1.0);
        vec2 uv = clip.xy/clip.w*0.5 + 0.5;
        float df = distance(vW, cameraPosition), dobj = textureLod(tRefl, uv, 2.0).a*${(1 / DSCALE).toFixed(1)};
        float travel = clamp(1.0 - df/max(dobj, df), 0.0, 1.0);
        float rv = 2.0*uAlpha*travel*uPxR;
        vec3 R;
        if (rv <= 0.5) R = textureLod(tRefl, uv, uMinLod).rgb;
        else {
          float lod = max(log2(max(rv*0.25, 1.0)), uMinLod); R = vec3(0.0);
          for (int i = -4; i <= 4; i++) { float t = float(i)*0.25; R += textureLod(tRefl, uv + vec2(0.0, t*rv/uSize.y), lod).rgb*exp(-2.5*t*t); }
          R *= 0.93/4.435505;
          vec2 o1 = vec2(0.0, 2.0*rv/uSize.y), o2 = vec2(0.0, 5.0*rv/uSize.y);
          R += (textureLod(tRefl, uv + o1, lod + 2.0).rgb + textureLod(tRefl, uv - o1, lod + 2.0).rgb)*0.022
             + (textureLod(tRefl, uv + o2, lod + 3.0).rgb + textureLod(tRefl, uv - o2, lod + 3.0).rgb)*0.013;
          if (rv < 1.5) R = mix(textureLod(tRefl, uv, uMinLod).rgb, R, smoothstep(0.5, 1.5, rv));
        }
        float F = uF0 + (1.0 - uF0)*pow(1.0 - cosT, 5.0);
        gl_FragColor = vec4(diffuse*(1.0 - F)*(1.0 - 0.5*joint) + R*F*uFloorRefl*(1.0 - 0.9*joint), 1.0);
        ${LIVE && LIT.has(grp) ? `{
          if (open > 0.) {
            float a = uAlpha, aw = a + .0039, a2 = aw*aw, nv = max(V.y, 1e-3); vec3 H = normalize(uSunDir + V);
            float d = H.y*H.y*(a2 - 1.) + 1., vis = .5/max(1e-4, ndl*sqrt(nv*nv*(1. - a2) + a2) + nv*sqrt(ndl*ndl*(1. - a2) + a2));
            float Fs = uF0 + (1. - uF0)*pow(1. - clamp(dot(V, H), 0., 1.), 5.);
            gl_FragColor.rgb += uSunE*(Fs*a2*vis/(d*d)*ndl*(a*a/(aw*aw))*open*uFloorRefl*(1. - 0.9*joint));
          } }` : ''}
        ${LIVE && lamps.length ? 'gl_FragColor.rgb += lampLobe(vW, vec3(0., 1., 0.), V, vec3(uF0), sqrt(uAlpha))*uFloorRefl*(1. - 0.9*joint);' : ''}
      }`,
  });
}

const glassEdges = `
  float lineCoverage(float d, float radius, float fw) {
    fw = max(fw, 1e-5);
    return clamp((radius + .5*fw - d)/fw, 0., min(1., 2.*radius/fw));
  }
  vec3 glassEdges() {
    float j = abs(fract(vW.z*.5 + .5) - .5)*2.;
    float joint = lineCoverage(j, .004, fwidth(vW.z));
    float rimWidth = 1.5*fwidth(vUv.y);
    float rim = lineCoverage(abs(vUv.y - .99125 + .5*rimWidth), .00875, rimWidth);
    return vec3(.55, .9, .8)*(joint*.10 + rim*.22);
  }`;

export function glassMat(k: Look) {
  const { LIVE, probe, probeU, skyU, liveU, makeLivePars } = k;
  return LIVE ? new THREE.ShaderMaterial({
    ...GLOW, uniforms: { ...probeU, ...skyU, ...liveU, uMirror }, side: THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `varying vec3 vW; varying vec2 vUv; uniform float uMirror; ${makeLivePars([])} ${glassEdges}
      void main(){
        vec3 v = normalize(cameraPosition - vW), n = vec3(v.x < 0. ? -1. : 1., 0., 0.);
        vec2 ab = envAB(.065, clamp(abs(v.x), 1e-3, 1.));
        gl_FragColor = vec4(envAlong(vW, reflect(-v, n), .065)*(vec3(.041,.044,.043)*ab.x + ab.y)*uSpecGain + glassEdges(), 1.0);
      }`,
  }) : new THREE.ShaderMaterial({
    ...GLOW, uniforms:probeU || {}, side: THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `varying vec3 vW; varying vec2 vUv; ${glassEdges}
      ${probe ? probePars.replace('varying vec4 vFinish;', 'const vec4 vFinish=vec4(.041,.044,.043,.065);') : ''}
      void main(){
        vec3 v = normalize(cameraPosition - vW);
        float F = 0.04 + 0.96*pow(1.0 - abs(v.x), 5.0);
        float h = clamp((vW.y - 4.7)/0.93, 0.0, 1.0);
        vec3 refl = mix(vec3(0.10, 0.11, 0.13), vec3(0.30, 0.40, 0.50), h)*0.35;
        gl_FragColor = vec4(${probe ? 'roomSpec(vW,vec3(v.x<0.?-1.:1.,0.,0.),v)' : 'refl*F'} + glassEdges(), 1.0);
      }`,
  });
}

export function zMats() {
  return [THREE.FrontSide, THREE.DoubleSide].map((side) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'void main(){}', colorWrite: false, side }));
}
