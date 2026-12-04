// The lighting effects of the post pipeline: sun shafts through the window, depth haze, anamorphic streaks, and lens dirt, halation and colour fringe.
import * as THREE from 'three';
import { Q, num, uTime, VERT_CLIP } from './kit/index.ts';
import type { Format, Post, PostEffects } from './post.ts';
import type { RoomLight, SunState } from './types.ts';
import { programsOf } from './programs.ts';

export type FxLevel = 'full' | 'cheap' | 'off';
export type FxName = 'shafts' | 'haze' | 'streaks' | 'lens';
type Uniform<T> = THREE.IUniform<T>;

const NAMES: readonly FxName[] = ['shafts', 'haze', 'streaks', 'lens'];
const QUALITY = {
  full: { fx: 0.25, depth: 0.25, steps: 14, taps: 12, streaks: 5, ca: true, edge: 1.6 },
  cheap: { fx: 0.2, depth: 0, steps: 16, taps: 8, streaks: 4, ca: false, edge: 1.6 },
};
const LUMA = 'float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }';
const ADD: THREE.ShaderMaterialParameters = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true };

const uni = <T>(value: T): Uniform<T> => ({ value });
const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
  vertexShader: VERT_CLIP, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});
const isName = (s: string): s is FxName => NAMES.some((n) => n === s);

export function askedEffects(): Set<FxName> {
  if (!Q.has('fx')) return new Set(NAMES);
  const asked = (Q.get('fx') ?? '').split(',').filter(Boolean);
  return new Set(asked.includes('all') ? NAMES : asked.filter(isName));
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
}

export function lensDirtParams(): THREE.DataTexture {
  const rnd = seeded(1234567), rows = 11, cols = 140, data = new Float32Array(cols * rows * 4);
  for (let n = 0; n < 140; n++) data.set([rnd() * 512, rnd() * 288, 3 + rnd() ** 3 * 46, 0.05 + rnd() * 0.22], n * 4);
  for (let s = 0; s < 10; s++) {
    const lw = 6 + rnd() * 20, x0 = rnd() * 512, y0 = rnd() * 288;
    const cx = x0 + rnd() * 160 - 80, cy = y0 + rnd() * 90 - 45, x1 = x0 + rnd() * 240 - 120, y1 = y0 + rnd() * 120 - 60;
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, u = 1 - t;
      data.set([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1, lw, 0], ((s + 1) * cols + i) * 4);
    }
  }
  const t = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

const DIRT = `uniform sampler2D tP; varying vec2 vUv;
  void main(){
    vec2 p = gl_FragCoord.xy; vec3 c = vec3(11.0/255.0), tint = vec3(1.0, 248.0/255.0, 236.0/255.0);
    for (int n = 0; n < 140; n++) {
      vec4 b = texelFetch(tP, ivec2(n, 0), 0); float d = length(p - b.xy)/b.z;
      if (d < 1.0) c += (tint - c)*(d < 0.7 ? b.w + (b.w*0.6 - b.w)*(d/0.7) : b.w*0.6*(1.0 - (d - 0.7)/0.3));
    }
    for (int s = 1; s <= 10; s++) {
      float lw = texelFetch(tP, ivec2(0, s), 0).z, best = 1e9;
      for (int i = 0; i < 16; i++) {
        vec2 a = texelFetch(tP, ivec2(i, s), 0).xy, e = texelFetch(tP, ivec2(i + 1, s), 0).xy - a; float len = dot(e, e);
        float t = len > 0.0 ? clamp(dot(p - a, e)/len, 0.0, 1.0) : 0.0;
        best = min(best, length(p - a - e*t));
      }
      if (best < lw*0.5) c += (vec3(1.0) - c)*0.06*min(1.0, lw*0.5 - best);
    }
    gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);
  }`;

export function dustNoise(size = 32): THREE.Data3DTexture {
  const rnd = seeded(7654321), data = new Uint8Array(size * size * size);
  const octave = (cells: number) => {
    const lattice = Float32Array.from({ length: cells ** 3 }, () => rnd());
    const at = (x: number, y: number, z: number) => lattice[((z % cells) * cells + (y % cells)) * cells + (x % cells)];
    const s = (t: number) => t * t * (3 - 2 * t);
    return (x: number, y: number, z: number) => {
      const fx = (x / size) * cells, fy = (y / size) * cells, fz = (z / size) * cells;
      const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz), tx = s(fx - ix), ty = s(fy - iy), tz = s(fz - iz);
      const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
      const plane = (k: number) => lerp(lerp(at(ix, iy, k), at(ix + 1, iy, k), tx), lerp(at(ix, iy + 1, k), at(ix + 1, iy + 1, k), tx), ty);
      return lerp(plane(iz), plane(iz + 1), tz);
    };
  };
  const coarse = octave(4), fine = octave(8);
  for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = coarse(x, y, z) * 0.65 + fine(x, y, z) * 0.35;
    data[(z * size + y) * size + x] = Math.round(Math.min(1, Math.max(0, (v - 0.5) * 1.8 + 0.5)) * 255);
  }
  const t = new THREE.Data3DTexture(data, size, size, size);
  t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const SHAFT = `uniform sampler2D tDepth, tShadow; uniform highp sampler3D tNoise;
  uniform mat4 uInvProj, uCamW, uSunVP; uniform vec3 uCam, uSunDir, uSunE, uPortal, uAxis;
  uniform float uK, uMax, uBias, uSteps, uTime, uDust, uReach; varying vec2 vUv;
  float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main(){
    float z = texture2D(tDepth, vUv).r;
    vec4 v = uInvProj*vec4(vUv*2.0 - 1.0, z*2.0 - 1.0, 1.0); v /= v.w;
    vec3 d = (uCamW*vec4(v.xyz, 1.0)).xyz - uCam; float L = min(length(d), uMax); d = normalize(d);
    float dn = dot(d, uAxis), tp = dot(uPortal - uCam, uAxis);
    if (dn > 1e-4) L = min(L, max(tp/dn, 0.0));
    vec3 a = (uSunVP*vec4(uCam, 1.0)).xyz, e = (uSunVP*vec4(uCam + d*L, 1.0)).xyz - a;
    vec3 inv = 1.0/((vec3(greaterThanEqual(e, vec3(0.0)))*2.0 - 1.0)*max(abs(e), vec3(1e-6))), ta = (-1.0 - a)*inv, tb = (1.0 - a)*inv;
    vec3 mn = min(ta, tb), mx = max(ta, tb);
    float t0 = max(0.0, max(mn.x, max(mn.y, mn.z))), t1 = min(1.0, min(mx.x, min(mx.y, mx.z))), acc = 0.0;
    if (t1 > t0) {
      float j = ign(gl_FragCoord.xy), span = t1 - t0;
      vec3 drift = vec3(uTime*0.011, uTime*0.004, -uTime*0.007);
      for (int i = 0; i < 32; i++) {
        if (float(i) >= uSteps) break;
        float s = t0 + span*(float(i) + j)/uSteps;
        vec3 sp = (a + e*s)*0.5 + 0.5;
        if (sp.z - uBias <= texture2D(tShadow, sp.xy).r) {
          vec3 w = uCam + d*(s*L);
          float n = texture(tNoise, w*0.2 + drift).r;
          acc += exp(-max(dot(uPortal - w, uAxis), 0.0)/uReach)*mix(1.0, 3.0*n*n, uDust);
        }
      }
      acc *= span*L/uSteps;
    }
    float mu = dot(d, uSunDir), g = 0.7, hg = (1.0 - g*g)/(12.566*pow(max(1.0 + g*g - 2.0*g*mu, 1e-3), 1.5));
    gl_FragColor = vec4(uSunE*(3.14159*uK*acc*mix(0.0796, hg, 0.9)), -v.z);
  }`;

const COMBINE = `uniform sampler2D t, tDepth, tWide, tDirt; uniform vec2 px, uSunUv, uNF;
  uniform float uRays, uLen, uDecay, uTaps, uEdge, uHaze, uHazeK, uDirt, uUpK, uUpFloor, uCrease; varying vec2 vUv;
  float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float zAt(vec2 uv){ float zn = texture2D(tDepth, uv).r*2.0 - 1.0; return 2.0*uNF.x*uNF.y/(uNF.y + uNF.x - zn*(uNF.y - uNF.x)); }
  void main(){
    float z = zAt(vUv), iz = 1.0/max(z, 1e-3);
    float crease = max(abs(1.0/max(zAt(vUv - vec2(px.x, 0.0)), 1e-3) + 1.0/max(zAt(vUv + vec2(px.x, 0.0)), 1e-3) - 2.0*iz),
      abs(1.0/max(zAt(vUv - vec2(0.0, px.y)), 1e-3) + 1.0/max(zAt(vUv + vec2(0.0, px.y)), 1e-3) - 2.0*iz))*z;
    vec3 c = vec3(0.0);
    #ifdef FX_SHAFTS
    c = texture2D(t, vUv).rgb*4.0; float w = 4.0;
    for (int k = 0; k < 4; k++) {
      vec4 s = texture2D(t, vUv + px*(vec2(float(k - 2*(k/2)), float(k/2))*3.0 - 1.5));
      float ws = max(exp(-uUpK*abs(s.a - z)/max(z, 1e-3)), uUpFloor);
      c += s.rgb*ws; w += ws;
    }
    c /= w;
    if (uRays > 0.0) {
      vec2 dv = (uSunUv - vUv)*uLen/uTaps; float j = ign(gl_FragCoord.xy), k = 1.0, kw = 0.0; vec3 r = vec3(0.0);
      for (int i = 0; i < 24; i++) {
        if (float(i) >= uTaps) break;
        r += texture2D(t, clamp(vUv + dv*(float(i) + j), vec2(0.0), vec2(1.0))).rgb*k; kw += k; k *= uDecay;
      }
      vec2 across = normalize(vec2(-dv.y, dv.x) + 1e-6)*px*6.0; vec3 side = vec3(0.0);
      for (int i = 1; i <= 3; i++) side += texture2D(t, vUv + across*float(i)).rgb + texture2D(t, vUv - across*float(i)).rgb;
      c = mix(c, max(c, r/kw), uRays);
      c = max(c + uEdge*(c - side/6.0), c*0.25);
    }
    #endif
    #if defined(FX_HAZE) || defined(FX_LENS)
    vec3 wide = texture2D(tWide, vUv).rgb;
    #endif
    #ifdef FX_HAZE
    c += wide*uHaze*(1.0 - exp(-min(z, 60.0)*uHazeK));
    #endif
    #ifdef FX_LENS
    c += wide*texture2D(tDirt, vUv).rgb*uDirt;
    #endif
    gl_FragColor = vec4(c, crease > uCrease ? -z : z);
  }`;

const PARS = `uniform sampler2D tFx, tStreak, tDepth; uniform float uStreak, uHal, uCA, uUpK, uUpFloor, uHazeMask, uMaskSoft; uniform vec2 uNF, uOpenZ;
  float linZ(float d){ float zn = d*2.0 - 1.0; return 2.0*uNF.x*uNF.y/(uNF.y + uNF.x - zn*(uNF.y - uNF.x)); }
  float viewZ(vec2 uv){ return linZ(texture2D(tDepth, uv).r); }
  float open(vec2 uv){
    if (uMaskSoft <= 0.0) return smoothstep(80.0, 200.0, viewZ(uv));
    ivec2 n = textureSize(tDepth, 0); vec2 p = uv*vec2(n) - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)); float m = 0.0;
    for (int k = 0; k < 4; k++) {
      ivec2 o = ivec2(k - 2*(k/2), k/2); vec2 b = mix(1.0 - f, f, vec2(o));
      m += b.x*b.y*smoothstep(80.0, 200.0, linZ(texelFetch(tDepth, clamp(i + o, ivec2(0), n - 1), 0).r));
    }
    return m;
  }
  vec3 fxAt(vec2 uv){
    ivec2 n = textureSize(tFx, 0);
    if (texelFetch(tFx, clamp(ivec2(uv*vec2(n)), ivec2(0), n - 1), 0).a >= 0.0) return texture2D(tFx, uv).rgb;
    float z = viewZ(uv); vec2 p = uv*vec2(n) - 0.5, f = fract(p); ivec2 i = ivec2(floor(p));
    vec3 sum = vec3(0.0); float ws = 0.0;
    for (int k = 0; k < 4; k++) {
      ivec2 o = ivec2(k - 2*(k/2), k/2);
      vec4 s = texelFetch(tFx, clamp(i + o, ivec2(0), n - 1), 0);
      vec2 b = mix(1.0 - f, f, vec2(o));
      float w = b.x*b.y*max(exp(-uUpK*abs(abs(s.a) - z)/max(z, 1e-3)), uUpFloor);
      sum += s.rgb*w; ws += w;
    }
    return sum/max(ws, 1e-6);
  }`;

const COMPOSE = `
  #ifdef FX_LENS
  vec2 rq = vUv - 0.5, ro = rq*dot(rq, rq)*uCA;
  #ifdef FX_CA
  float ca = smoothstep(0.75, 2.0, length(ro/uPx));
  if (ca > 0.0) c.rb = mix(c.rb, vec2(fetch(vUv + ro).r, fetch(vUv - ro).b), ca);
  #endif
  bl = vec3(texture2D(tBloom, vUv + ro*3.0).r, bl.g, texture2D(tBloom, vUv - ro*3.0).b);
  c += bl*uBloom*vec3(1.0, 0.32, 0.12)*uHal;
  #endif
  c += bl*uBloom;
  #if defined(FX_BUFFER) && !defined(TAA)
  c += uHazeMask > 0.0 ? fxAt(vUv)*(1.0 - open(vUv)) : fxAt(vUv);
  #endif
  #ifdef FX_STREAKS
  c += texture2D(tStreak, vUv).rgb*vec3(0.92, 0.96, 1.06)*uStreak;
  #endif
`;

const HAZE = {
  once: `
    #ifdef FX_BUFFER
    fx = fxAt(vUv);
    #endif`,
  tap: `
      #ifdef FX_BUFFER
      c += fx*(1.0 - uHazeMask*smoothstep(uOpenZ.x, uOpenZ.y, z));
      #endif`,
};

const FX_LAYER = 7;

type DepthEntry = { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[]; shown: boolean };

export class Lighting implements PostEffects {
  readonly asked: Set<FxName>;
  level: FxLevel = 'off';
  readonly pars = PARS;
  readonly compose = COMPOSE;
  readonly haze = HAZE;
  readonly uniforms: Record<string, THREE.IUniform>;
  private room: RoomLight | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private readonly fogA: THREE.WebGLRenderTarget;
  private readonly fogB: THREE.WebGLRenderTarget;
  private readonly depthRT: THREE.WebGLRenderTarget;
  private readonly dirtRT: THREE.WebGLRenderTarget;
  private readonly streak: THREE.WebGLRenderTarget[];
  private readonly depthMats = new Map<THREE.Side, THREE.MeshBasicMaterial>();
  private cutMats = new WeakMap<THREE.Material, THREE.MeshBasicMaterial>();
  private cutList: THREE.MeshBasicMaterial[] = [];
  private depthList: DepthEntry[] = [];
  private tagged: THREE.Scene | null = null;
  private sinceTag = 0;
  private lit: boolean | null = null;
  private dirtReady = false;
  private noise: THREE.Data3DTexture | null = null;
  private readonly mShaft: THREE.ShaderMaterial;
  private readonly mCombine: THREE.ShaderMaterial;
  private readonly mStrDown: THREE.ShaderMaterial;
  private readonly mStrUp: THREE.ShaderMaterial;
  private readonly mDirt: THREE.ShaderMaterial;
  private readonly sun: SunState = { sunVP: new THREE.Matrix4(), sunE: new THREE.Vector3(), sun: new THREE.Vector3(), portal: new THREE.Vector3(), axis: new THREE.Vector3() };
  private readonly sh = {
    tDepth: uni<THREE.Texture | null>(null), tShadow: uni<THREE.Texture | null>(null), tNoise: uni<THREE.Texture | null>(null),
    uInvProj: uni(new THREE.Matrix4()), uCamW: uni(new THREE.Matrix4()), uSunVP: uni(this.sun.sunVP),
    uCam: uni(new THREE.Vector3()), uSunDir: uni(this.sun.sun), uSunE: uni(this.sun.sunE), uPortal: uni(this.sun.portal), uAxis: uni(this.sun.axis),
    uK: uni(0.0022), uMax: uni(40), uBias: uni(0.002), uSteps: uni(32), uTime, uDust: uni(0.5), uReach: uni(6),
  };
  private readonly comb = {
    t: uni<THREE.Texture | null>(null), tDepth: uni<THREE.Texture | null>(null), tWide: uni<THREE.Texture | null>(null), tDirt: uni<THREE.Texture | null>(null),
    px: uni(new THREE.Vector2()), uSunUv: uni(new THREE.Vector2()), uNF: uni(new THREE.Vector2(0.3, 3000)),
    uRays: uni(0), uLen: uni(0.6), uDecay: uni(0.96), uTaps: uni(16), uEdge: uni(1.6),
    uHaze: uni(0.06 * num('hazek', 1)), uHazeK: uni(0.05), uHazeMask: uni(num('hazemask', 1) > 0 ? 1 : 0), uDirt: uni(0.08 * num('dirtk', 1)),
    uUpK: uni(num('upk', 6)), uUpFloor: uni(num('upfloor', 0.04)), uCrease: uni(num('crease', 0.03)),
  };
  private readonly down = { t: uni<THREE.Texture | null>(null), px: uni(new THREE.Vector2()), thr: uni(0) };
  private readonly up = { t: uni<THREE.Texture | null>(null), px: uni(new THREE.Vector2()), gain: uni(0.92) };
  private readonly dirtU = { tP: uni<THREE.Texture | null>(null) };
  private readonly fin = {
    tFx: uni<THREE.Texture | null>(null), tStreak: uni<THREE.Texture | null>(null), tDepth: uni<THREE.Texture | null>(null),
    uStreak: uni(0.016 * num('streakk', 1)), uHal: uni(0.2 * num('halk', 1)), uCA: uni(0.006 * num('cak', 1)), uNF: uni(new THREE.Vector2(0.3, 3000)),
    uUpK: this.comb.uUpK, uUpFloor: this.comb.uUpFloor, uHazeMask: this.comb.uHazeMask, uMaskSoft: uni(num('masksoft', 1)), uOpenZ: uni(new THREE.Vector2(1, 1)),
  };
  private readonly sunAt = new THREE.Vector4();
  private readonly eye = new THREE.Vector3();
  private readonly ball = new THREE.Vector3();
  private size = { w: 0, h: 0, level: 'off' };

  constructor(fmt: Format, asked = askedEffects()) {
    this.asked = asked;
    const rt = (opts: THREE.RenderTargetOptions) => new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, generateMipmaps: false, ...opts });
    this.fogA = rt({ type: THREE.HalfFloatType }); this.fogB = rt({ type: THREE.HalfFloatType });
    this.depthRT = rt({ format: THREE.RedFormat, depthBuffer: true, depthTexture: new THREE.DepthTexture(2, 2) });
    this.dirtRT = rt({ type: THREE.UnsignedByteType }); this.dirtRT.setSize(512, 288);
    this.streak = Array.from({ length: QUALITY.full.streaks }, () => rt({ ...fmt }));
    this.comb.tDirt.value = this.dirtRT.texture;
    this.uniforms = { ...this.fin };
    this.mShaft = mat(SHAFT, this.sh);
    this.mCombine = mat(COMBINE, this.comb);
    this.mDirt = mat(DIRT, this.dirtU);
    this.mStrDown = mat(`uniform sampler2D t; uniform vec2 px; uniform float thr; varying vec2 vUv; ${LUMA}
      void main(){ vec3 c = (texture2D(t, vUv + vec2(-1.5*px.x, 0.0)).rgb + texture2D(t, vUv + vec2(-0.5*px.x, 0.0)).rgb
        + texture2D(t, vUv + vec2(0.5*px.x, 0.0)).rgb + texture2D(t, vUv + vec2(1.5*px.x, 0.0)).rgb)*0.25;
        float l = luma(c); gl_FragColor = vec4(c*max(l - thr, 0.0)/max(l, 1e-4), 1.0); }`, this.down);
    this.mStrUp = mat(`uniform sampler2D t; uniform vec2 px; uniform float gain; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv + vec2(-px.x, 0.0)).rgb*0.3 + texture2D(t, vUv).rgb*0.4 + texture2D(t, vUv + vec2(px.x, 0.0)).rgb*0.3; gl_FragColor = vec4(c*gain, 1.0); }`,
      this.up, ADD);
  }

  private on(name: FxName) { return this.level !== 'off' && this.asked.has(name); }
  private shafts() { return this.on('shafts') && (this.lit ?? !!this.room); }
  private buffer() { return this.shafts() || this.on('haze') || this.on('lens'); }

  private definesAt(level: FxLevel): Record<string, boolean> {
    const was = this.level; this.level = level;
    const d = { FX_BUFFER: this.buffer(), FX_STREAKS: this.on('streaks'), FX_LENS: this.on('lens'), FX_CA: this.on('lens') && level === 'full' };
    this.level = was;
    return d;
  }

  defines(): Record<string, boolean> { return this.definesAt(this.level); }

  variants(): Record<string, boolean>[] {
    return [{ ...this.definesAt('full'), FXAA: false }, { ...this.definesAt('cheap'), FXAA: true }, { ...this.definesAt('off'), FXAA: true }, { ...this.definesAt('off'), FXAA: false }];
  }

  targets(): Record<string, THREE.WebGLRenderTarget[]> {
    return { 'fx-depth': [this.depthRT], 'fx-shafts': [this.fogA], 'fx-combine': [this.fogB], 'fx-streaks': this.streak, 'fx-dirt': [this.dirtRT] };
  }

  setLevel(level: FxLevel, post: Post) {
    this.level = level;
    this.fin.uMaskSoft.value = level === 'full' ? num('masksoft', 1) : 0;
    if (level !== 'off') { const q = QUALITY[level]; this.sh.uSteps.value = q.steps; this.comb.uTaps.value = q.taps; this.comb.uEdge.value = q.edge * num('edgek', 1); }
    else this.release();
    this.apply(post);
  }

  setRoom(room: RoomLight | null, post: Post) {
    this.room = room;
    this.tagged = null;
    this.depthList = [];
    for (const m of this.cutList) programsOf(post.renderer).retire(m);
    this.cutList = []; this.cutMats = new WeakMap();
    if (room) { this.sh.uK.value = 0.0022 * room.density * num('shaftk', 1); this.sh.uDust.value = room.dust; this.sh.uReach.value = room.reach * num('reachk', 1); }
    this.apply(post);
  }

  private release() {
    for (const t of [this.fogA, this.fogB, this.depthRT, this.dirtRT, ...this.streak]) t.dispose();
    this.dirtReady = false;
    this.size = { w: 0, h: 0, level: 'off' };
  }

  private apply(post: Post) {
    post.setSceneDepth(this.level === 'cheap' && this.buffer());
    post.setDefines(this.defines());
    const defines = this.combineDefines();
    if (JSON.stringify(defines) !== JSON.stringify(this.mCombine.defines ?? {})) { this.mCombine.defines = defines; this.mCombine.needsUpdate = true; }
    this.room?.showCone(!this.shafts());
    this.room?.litDust(this.shafts());
    this.size.level = 'off';
  }

  private combineDefines() {
    const defines: Record<string, number> = {};
    if (this.shafts()) defines.FX_SHAFTS = 1;
    if (this.on('haze')) defines.FX_HAZE = 1;
    if (this.on('lens')) defines.FX_LENS = 1;
    return defines;
  }

  use(camera: THREE.PerspectiveCamera) { this.camera = camera; }

  mirror(draw: () => void) {
    const room = this.room, swap = !!room && this.shafts();
    if (swap) room.showCone(true);
    try { draw(); } finally { if (swap) room.showCone(false); }
  }

  async precompile(renderer: THREE.WebGLRenderer) {
    const scene = new THREE.Scene(), quad = new THREE.PlaneGeometry(2, 2), cam = new THREE.Camera();
    for (const m of [this.mShaft, this.mCombine, this.mStrDown, this.mStrUp, this.mDirt]) { const q = new THREE.Mesh(quad, m); q.frustumCulled = false; scene.add(q); }
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.fogA);
    const done = renderer.compileAsync(scene, cam);
    renderer.setRenderTarget(was);
    await done;
    quad.dispose();
  }

  warmSet(light: boolean) {
    const was = this.level;
    this.lit = light;
    try {
      const variants = this.variants(), defines = (['full', 'cheap'] as const).map((level) => { this.level = level; return this.combineDefines(); });
      return { variants, combine: this.mCombine, defines };
    } finally { this.lit = null; this.level = was; }
  }

  private depthFor(material: THREE.Material): THREE.Material {
    const map = 'map' in material && material.map instanceof THREE.Texture ? material.map : null;
    if (material.alphaTest > 0 && map) {
      let cut = this.cutMats.get(material);
      if (!cut) { cut = new THREE.MeshBasicMaterial({ map, alphaTest: material.alphaTest, colorWrite: false, side: material.side }); this.cutMats.set(material, cut); this.cutList.push(cut); }
      return cut;
    }
    let plain = this.depthMats.get(material.side);
    if (!plain) { plain = new THREE.MeshBasicMaterial({ colorWrite: false, side: material.side }); this.depthMats.set(material.side, plain); }
    return plain;
  }

  private tag(scene: THREE.Scene) {
    const list: DepthEntry[] = [];
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!this.writesDepth(o.material)) { o.layers.disable(FX_LAYER); return; }
      o.layers.enable(FX_LAYER);
      list.push({ mesh: o, material: o.material, shown: o.visible });
    });
    this.depthList = list;
    this.tagged = scene;
    this.sinceTag = 0;
  }

  private writesDepth(material: THREE.Material | THREE.Material[]) {
    const all = Array.isArray(material) ? material : [material];
    return all.length > 0 && all.every((m) => m.depthWrite && m.depthTest && m.visible);
  }

  prepass(renderer: THREE.WebGLRenderer, scene: THREE.Scene, post: Post) {
    const camera = this.camera;
    if (this.level !== 'full' || !this.buffer() || !camera) return;
    this.fit(post);
    if (this.tagged !== scene || ++this.sinceTag >= 60) this.tag(scene);
    const minPx = num('depthpx', 6), k = post.scene.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)), eye = this.eye.setFromMatrixPosition(camera.matrixWorld);
    for (const e of this.depthList) {
      e.material = e.mesh.material; e.shown = e.mesh.visible;
      if (e.shown && !(e.mesh instanceof THREE.InstancedMesh) && minPx > 0) {
        const g = e.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
        const s = g.boundingSphere;
        if (s) {
          const r = s.radius * e.mesh.matrixWorld.getMaxScaleOnAxis(), d = this.ball.copy(s.center).applyMatrix4(e.mesh.matrixWorld).distanceTo(eye);
          if (r * k < minPx * Math.max(d - r, camera.near)) e.mesh.visible = false;
        }
      }
      e.mesh.material = Array.isArray(e.material) ? e.material.map((m) => this.depthFor(m)) : this.depthFor(e.material);
    }
    const mask = camera.layers.mask, clearColor = renderer.autoClearColor;
    camera.layers.set(FX_LAYER); renderer.autoClearColor = false;
    try {
      renderer.setRenderTarget(this.depthRT); renderer.render(scene, camera);
    } finally {
      renderer.autoClearColor = clearColor; camera.layers.mask = mask;
      for (const e of this.depthList) { e.mesh.material = e.material; e.mesh.visible = e.shown; }
    }
  }

  private fit(post: Post) {
    const s = post.scene, b0 = post.bloom[0];
    if (this.size.w === s.width && this.size.h === s.height && this.size.level === this.level) return;
    this.size = { w: s.width, h: s.height, level: this.level };
    if (this.level === 'off') return;
    const q = QUALITY[this.level], at = (k: number): [number, number] => [Math.max(2, Math.round(s.width * k)), Math.max(2, Math.round(s.height * k))];
    const [fw, fh] = at(q.fx); this.fogA.setSize(fw, fh); this.fogB.setSize(fw, fh);
    if (q.depth) { const [dw, dh] = at(this.comb.uHazeMask.value > 0 ? num('maskdepth', 0.5) : q.depth * num('depthk', 1)); this.depthRT.setSize(dw, dh); }
    let w = b0.width; const h = Math.max(2, b0.height >> 1);
    for (const t of this.streak) { w = Math.max(2, w >> 1); t.setSize(w, h); }
  }

  bloom(post: Post) {
    if (!this.on('streaks') || this.level === 'off') return;
    this.fit(post);
    const n = QUALITY[this.level].streaks, s = this.streak, b = post.bloom, d = this.down, up = this.up;
    d.thr.value = 0.8; d.t.value = b[0].texture; d.px.value.set(1 / b[0].width, 1 / b[0].height); post._pass(this.mStrDown, s[0]);
    d.thr.value = 0;
    for (let i = 1; i < n; i++) { d.t.value = s[i - 1].texture; d.px.value.set(1 / s[i - 1].width, 1 / s[i - 1].height); post._pass(this.mStrDown, s[i]); }
    for (let i = n - 1; i > 0; i--) { up.t.value = s[i].texture; up.px.value.set(1 / s[i].width, 1 / s[i].height); post._pass(this.mStrUp, s[i - 1]); }
    this.fin.tStreak.value = s[0].texture;
  }

  final(post: Post) {
    const camera = this.camera;
    if (this.level === 'off' || !this.buffer() || !camera) return;
    this.fit(post);
    if (this.on('lens') && !this.dirtReady) {
      const params = lensDirtParams(); this.dirtU.tP.value = params;
      post._pass(this.mDirt, this.dirtRT);
      params.dispose(); this.dirtU.tP.value = null; this.dirtReady = true;
    }
    const f = this.fin, cb = this.comb, b = post.bloom, depth = this.level === 'full' ? this.depthRT.depthTexture : post.scene.depthTexture;
    f.tDepth.value = depth; cb.tDepth.value = depth;
    f.uNF.value.set(camera.near, camera.far); cb.uNF.value.copy(f.uNF.value);
    const n = camera.near, fa = camera.far, raw = (z: number) => 0.5 * ((fa + n) / (fa - n) - (2 * fa * n) / ((fa - n) * z)) + 0.5;
    f.uOpenZ.value.set(raw(80), raw(200));
    cb.tWide.value = b[Math.min(2, b.length - 1)].texture;
    cb.uRays.value = 0;
    const room = this.room;
    if (this.shafts() && room) {
      const u = this.sh;
      this.noise ??= dustNoise(); u.tNoise.value = this.noise;
      room.readSun(this.sun);
      u.tDepth.value = depth; u.tShadow.value = room.shadow;
      u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uCamW.value.copy(camera.matrixWorld); u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      post._pass(this.mShaft, this.fogA);
      const s = this.sun.sun, at = this.sunAt.set(s.x, s.y, s.z, 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      cb.uRays.value = at.w > 1e-3 ? 0.65 * num('raysk', 1) : 0;
      if (at.w > 1e-3) cb.uSunUv.value.set(at.x / at.w * 0.5 + 0.5, at.y / at.w * 0.5 + 0.5);
    }
    cb.t.value = this.fogA.texture; cb.px.value.set(1 / this.fogA.width, 1 / this.fogA.height);
    post._pass(this.mCombine, this.fogB);
    f.tFx.value = this.fogB.texture;
  }

  dispose() {
    this.release();
    for (const m of this.depthMats.values()) m.dispose();
    for (const m of this.cutList) m.dispose();
    this.noise?.dispose();
    for (const m of [this.mShaft, this.mCombine, this.mStrDown, this.mStrUp, this.mDirt]) m.dispose();
  }
}
