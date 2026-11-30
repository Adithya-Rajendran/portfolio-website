// The room's materials: the shared uniforms and GLSL pieces, and one builder for each kind of surface.
import * as THREE from 'three';
import { SKIP, num, V, B, VERT, DIST, DSCALE, GLOW, uMirror } from '../kit/index.ts';
import { tanHalf } from '../kit/view.ts';
import { probePars, chartPars, chartParsLive, chartReflection, liveSpecPars } from '../reflections.ts';
import { windowShadow } from '../sunlight.ts';
import type { Mirror } from '../mirror.ts';
import type { RoomTextures, TexUniform } from './textures.ts';
import type { Lamp, SceneInfo } from './info.ts';
import { lampData, type LampGrid } from './lamps.ts';

const CH_GAIN = num('chandgain', 1);
export const EARTH = num('earth', 1);

export type Look = ReturnType<typeof createLook>;
type Uniforms = Record<string, THREE.IUniform>;

export function createLook(info: SceneInfo, tex: RoomTextures, mirror: Mirror, LIVE: boolean, sunNow: THREE.Vector3) {
  const bakeTex = (name: string, aniso?: number, panorama?: boolean) => tex.bake(name, aniso, panorama);
  const DEC = `vec3 dec(vec4 t){ return t.rgb*t.rgb*${info.hdr_range.toFixed(1)}; }`;
  const strip = stripMat(info);
  const uChand = { value: V(1 / 3, 1 / 3, 1 / 3) }, PHASES = (info.chand?.phases || []).map((d) => d * Math.PI / 180);
  const LAYERED = new Set<string | null>(PHASES.length === 3 ? info.chand?.layered ?? [] : []);
  const layerUniforms = (grp: string | null): Uniforms => (LAYERED.has(grp) ? { lc: bakeTex(`${grp}_c`, 1) } : {});
  const layerGLSL = (grp: string | null, into: string) => (LAYERED.has(grp)
    ? `${into} += max(dec(texture(lc, vec3(vUv, 0.0)))*uChand.x + dec(texture(lc, vec3(vUv, 1.0)))*uChand.y + dec(texture(lc, vec3(vUv, 2.0)))*uChand.z, 0.0)*${CH_GAIN.toFixed(3)};` : '');
  const SPUN = info.spin, LIT = new Set<string | null>(SPUN?.layered || []), NSKY = SPUN?.phases || 0, SH = num('shadow', 2048);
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
    probeU = {tRoomSpec:bakeTex('probe_c',1,true), uProbePos:{value:probe.probes ? probe.probes.map((p) => B(p.origin)) : B(probe.origin)},
      uBoxLo:{value:a.clone().min(b)}, uBoxHi:{value:a.clone().max(b)}, uProbeRange:{value:probe.range}, uSpecGain:{value:num('spec',1)}};
  }
  const skyTex = info.portal ? bakeTex('backdrop', 4) : null;
  const skyU = LIVE && skyTex && !SKIP.has('skyrefl') ? { tSky: skyTex, uSkyM: { value: new THREE.Matrix3() }, uSkyHalf: { value: tanHalf(info.backdrop_fov || 80) },
    uSkyGain: { value: EARTH }, uSkyLod: { value: 0 } } : null;
  const center = info.chand?.center;
  const LIVE_LAYER = 6, liveRT = LIVE && center && !SKIP.has('liverefl') ? new THREE.WebGLCubeRenderTarget(num('livecube', 128), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null;
  const liveBlank = liveRT && new THREE.WebGLCubeRenderTarget(1);
  const liveU = liveRT && center ? { tLive: { value: liveRT.texture }, uLiveEye: { value: B([center[0], center[1], 2.4]) }, uLiveC: { value: B(center) },
    uLiveR: { value: num('liver', 2.6) }, uLiveLod: { value: 0 } } : null;
  const LAMPS: Lamp[] = LIVE && !SKIP.has('lamps') ? (info.lights || []).slice(0, 16) : [];
  const LAMP_DATA = lampData(LAMPS);
  let lampGrid: LampGrid | null = null;
  const makeLampU = (lamps: Lamp[]): Uniforms => (lamps.length ? {
    uLP: { value: lamps.map((l) => B(l.pos)) }, uLI: { value: lamps.map((l) => V(...l.intensity)) },
    uLD: { value: lamps.map((l) => (l.dir ? B(l.dir).normalize() : V())) },
    uLS: { value: lamps.map((l) => V(l.radius, l.dir ? l.cos : -2, l.dir ? l.smooth : 0)) },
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
  const litGLSL = (grp: string | null, into: string) => (LIT.has(grp) ? `
      ${into} += mix(dec(texture(sk, vec3(vUv, uSky.x))), dec(texture(sk, vec3(vUv, uSky.y))), uSky.z)*${num('sky', 1).toFixed(3)};
      { vec3 n = normalize(vN); float ndl = dot(n, uSunDir);
        float open=windowVisibility(vW,n,ndl);
        if (open > 0.) {
          vec4 a = texture2D(tAlb, vUv);
          ${into} += (a.rgb*a.rgb${polished.has(grp) ? ' + sunSpec(n,normalize(cameraPosition-vW),uSunDir)' : ''})*uSunE*(ndl*open);
        } }` : '');
  const vert = (grp: string | null) => (LIT.has(grp) || polished.has(grp) ? `varying vec2 vUv; varying vec3 vW,vN; ${polished.has(grp) ? 'varying vec4 vFinish;' : ''}
    void main(){ vUv = uv; vN = (vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
      ${polished.has(grp) ? 'vFinish = color;' : ''} vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }` : VERT);
  const PARS = `uniform sampler2D map, tAlb, tShadow; uniform highp sampler2DArray lc, sk; uniform vec3 uChand, uSunDir, uSunE, uSky; uniform mat4 uSunVP; uniform float uMirror;
    varying vec2 vUv; varying vec3 vW, vN; ${DEC} ${visibility}`;
  const F0 = ((info.floor.ior - 1) / (info.floor.ior + 1)) ** 2, ROUGH = (info.floor.rough[0] + info.floor.rough[1]) / 2;
  const look = { info, tex, mirror, LIVE, DEC, strip, uChand, PHASES, layerUniforms, layerGLSL, SPUN, LIT, NSKY, shadow, shadowHalf, uSunVP, uSunDir, uSky, uSunE, litUniforms,
    probe, polished, finished, chart, probeU, skyTex, skyU, LIVE_LAYER, liveRT, liveBlank, liveU, LAMPS, LAMP_DATA, makeLampU, makeLivePars, visibility, litGLSL, vert, PARS,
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
  return new THREE.ShaderMaterial({
    uniforms: { map, tFin: bakeTex(`${grp}_f`, 2), uMirror, uGain: { value: gain }, uChand, ...layerUniforms(grp), ...litUniforms(grp), ...probeU, ...skyU, ...liveU, ...makeLampU(lamps), ...chart?.uniforms },
    side: THREE.DoubleSide, vertexColors: true,
    vertexShader: `attribute vec2 uv1; varying vec2 vUv, vCoat; varying vec3 vW, vN; varying vec4 vSpec;
      void main(){ vUv = uv; vCoat = uv1; vSpec = color; vN = (vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
        vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${PARS} uniform float uGain; uniform sampler2D tFin; varying vec2 vCoat; varying vec4 vSpec;
      ${makeLivePars(lamps)} ${chart ? chartParsLive : ''}
      void main(){
        vec3 c = dec(texture2D(map, vUv)); ${layerGLSL(grp, 'c')}
        ${LIT.has(grp) ? `c += mix(dec(texture(sk, vec3(vUv, uSky.x))), dec(texture(sk, vec3(vUv, uSky.y))), uSky.z)*${num('sky', 1).toFixed(3)};` : ''}
        c *= ${num('baked', 1).toFixed(3)};
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW), dNx = dFdx(N), dNy = dFdy(N); if (dot(N, V) < 0.) N = -N;
        float nv = clamp(dot(N, V), 1e-3, 1.);
        vec4 fin = texture2D(tFin, vUv);
        float rough = clamp(fin.r, .045, 1.), coatW = vSpec.a, coatR = clamp(vCoat.x, .045, 1.);
        float widen = min(.5*(dot(dNx, dNx) + dot(dNy, dNy)), .18);
        rough = sqrt(sqrt(rough*rough*rough*rough + widen)); coatR = sqrt(sqrt(coatR*coatR*coatR*coatR + widen));
        vec3 F0 = vSpec.rgb*(2.*fin.a);
        vec2 ab = envAB(rough, nv), ab1 = envAB(rough, 1.), cb = envAB(coatR, nv), cb1 = envAB(coatR, 1.);
        vec3 E = F0*ab.x + ab.y; float Ec = coatW*(.04*cb.x + cb.y);
        float keep = (1. - dot(E, ${LUM}))/max(.05, 1. - dot(F0*ab1.x + ab1.y, ${LUM}))*(1. - Ec)/max(.05, 1. - coatW*(.04*cb1.x + cb1.y));
        c *= keep;
        vec3 R = reflect(-V, N);
        const float ENV = ${num('env', 1).toFixed(3)};
        Env env = envSetup(vW, R);
        vec3 spec = envLobe(env, vW, R, rough)*E*specOcc(fin.g, nv, rough)*ENV;
        ${lamps.length ? 'spec += lampLobe(vW, N, V, F0, rough)*fin.b;' : ''}
        ${chart ? 'spec += chartLive(vW, N, V, E, rough);' : ''}
        ${LIT.has(grp) ? `float ndl = dot(N, uSunDir), open = windowVisibility(vW, N, ndl);
        if (open > 0.) { vec4 a = texture2D(tAlb, vUv); c += a.rgb*a.rgb*keep*uSunE*(ndl*open);
          spec += ggx(N, V, uSunDir, F0, max(rough*rough, .002))*uSunE*(3.14159265*open); }` : 'float open = 0.;'}
        if (coatW > .005) {
          spec = spec*(1. - Ec) + envLobe(env, vW, R, coatR)*Ec*specOcc(fin.g, nv, coatR)*ENV;
          ${lamps.length ? 'spec += lampLobe(vW, N, V, vec3(.04), coatR)*(coatW*fin.b);' : ''}
          ${LIT.has(grp) ? 'if (open > 0.) spec += ggx(N, V, uSunDir, vec3(.04), max(coatR*coatR, .002))*uSunE*(3.14159265*open*coatW);' : ''}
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
        vec3 diffuse = dec(texture2D(map, vUv)); ${layerGLSL(grp, 'diffuse')} ${litGLSL(grp, 'diffuse')}
        vec3 V = normalize(cameraPosition - vW);
        float cosT = clamp(V.y, 0.0, 1.0);
        vec2 f = fract(vW.xz/uTile); vec2 dl = min(f, 1.0 - f)*uTile; float d = min(dl.x, dl.y), fw = fwidth(d);
        float joint = (1.0 - smoothstep(0.0035, 0.0035 + fw*1.2, d))*clamp(0.012/max(fw, 1e-5), 0.0, 1.0);
        vec4 clip = uMirrorVP*vec4(vW, 1.0);
        vec2 uv = clip.xy/clip.w*0.5 + 0.5;
        float df = distance(vW, cameraPosition), dobj = textureLod(tRefl, uv, 2.0).a*${(1 / DSCALE).toFixed(1)};
        float travel = clamp(1.0 - df/max(dobj, df), 0.0, 1.0);
        float rv = 2.0*uAlpha*travel*uPxR;
        vec3 R;
        if (rv < 0.75) R = textureLod(tRefl, uv, uMinLod).rgb;
        else {
          float lod = max(log2(max(rv*0.25, 1.0)), uMinLod); R = vec3(0.0);
          for (int i = -4; i <= 4; i++) { float t = float(i)*0.25; R += textureLod(tRefl, uv + vec2(0.0, t*rv/uSize.y), lod).rgb*exp(-2.5*t*t); }
          R *= 0.93/2.8262;
          vec2 o1 = vec2(0.0, 2.0*rv/uSize.y), o2 = vec2(0.0, 5.0*rv/uSize.y);
          R += (textureLod(tRefl, uv + o1, lod + 2.0).rgb + textureLod(tRefl, uv - o1, lod + 2.0).rgb)*0.022
             + (textureLod(tRefl, uv + o2, lod + 3.0).rgb + textureLod(tRefl, uv - o2, lod + 3.0).rgb)*0.013;
        }
        float F = uF0 + (1.0 - uF0)*pow(1.0 - cosT, 5.0);
        gl_FragColor = vec4(diffuse*(1.0 - F)*(1.0 - 0.5*joint) + R*F*uFloorRefl*(1.0 - 0.9*joint), 1.0);
        ${LIVE && LIT.has(grp) ? `{
          float ndl = uSunDir.y, open = windowVisibility(vW, vec3(0., 1., 0.), ndl);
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

export function glassMat(k: Look) {
  const { LIVE, probe, probeU, skyU, liveU, makeLivePars } = k;
  return LIVE ? new THREE.ShaderMaterial({
    ...GLOW, uniforms: { ...probeU, ...skyU, ...liveU, uMirror }, side: THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `varying vec3 vW; varying vec2 vUv; uniform float uMirror; ${makeLivePars([])}
      void main(){
        vec3 v = normalize(cameraPosition - vW), n = vec3(v.x < 0. ? -1. : 1., 0., 0.);
        vec2 ab = envAB(.065, clamp(abs(v.x), 1e-3, 1.));
        float j = abs(fract(vW.z/2.0 + 0.5) - 0.5)*2.0, fw = fwidth(vW.z/2.0)*2.0, joint = 1.0 - smoothstep(0.004, 0.004 + fw, j);
        float top = smoothstep(0.975, 0.99, vUv.y);
        gl_FragColor = vec4(envAlong(vW, reflect(-v, n), .065)*(vec3(.041,.044,.043)*ab.x + ab.y)*uSpecGain + vec3(0.55, 0.9, 0.8)*(joint*0.10 + top*0.22), 1.0);
      }`,
  }) : new THREE.ShaderMaterial({
    ...GLOW, uniforms:probeU || {}, side: THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `varying vec3 vW; varying vec2 vUv;
      ${probe ? probePars.replace('varying vec4 vFinish;', 'const vec4 vFinish=vec4(.041,.044,.043,.065);') : ''}
      void main(){
        vec3 v = normalize(cameraPosition - vW);
        float F = 0.04 + 0.96*pow(1.0 - abs(v.x), 5.0);
        float h = clamp((vW.y - 4.7)/0.93, 0.0, 1.0);
        vec3 refl = mix(vec3(0.10, 0.11, 0.13), vec3(0.30, 0.40, 0.50), h)*0.35;
        float j = abs(fract(vW.z/2.0 + 0.5) - 0.5)*2.0, fw = fwidth(vW.z/2.0)*2.0;
        float joint = 1.0 - smoothstep(0.004, 0.004 + fw, j);
        float top = smoothstep(0.975, 0.99, vUv.y);
        gl_FragColor = vec4(${probe ? 'roomSpec(vW,vec3(v.x<0.?-1.:1.,0.,0.),v)' : 'refl*F'} + vec3(0.55, 0.9, 0.8)*(joint*0.10 + top*0.22), 1.0);
      }`,
  });
}

export function zMats() {
  return [THREE.FrontSide, THREE.DoubleSide].map((side) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'void main(){}', colorWrite: false, side }));
}
