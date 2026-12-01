// The lighting effects of the post pipeline: sun shafts through the window, depth haze, anamorphic streaks, and lens dirt, halation and colour fringe.
import * as THREE from 'three';
import { Q, num, uTime, VERT_CLIP } from './kit/index.ts';
import type { Format, Post, PostEffects } from './post.ts';
import type { RoomLight } from './types.ts';

export type FxLevel = 'full' | 'cheap' | 'off';
export type FxName = 'shafts' | 'haze' | 'streaks' | 'lens';
type Uniform<T> = THREE.IUniform<T>;

const NAMES: readonly FxName[] = ['shafts', 'haze', 'streaks', 'lens'];
const QUALITY = {
  full: { fx: 0.25, depth: 0.375, steps: 24, taps: 16, streaks: 6, ca: true },
  cheap: { fx: 0.2, depth: 0, steps: 10, taps: 8, streaks: 4, ca: false },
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

export function lensDirt(width = 512, height = 288): THREE.DataTexture {
  const rnd = seeded(1234567), rgb = new Float32Array(width * height * 3).fill(11 / 255), tint = [1, 248 / 255, 236 / 255];
  const over = (i: number, a: number, col: readonly number[]) => { for (let c = 0; c < 3; c++) rgb[i * 3 + c] += (col[c] - rgb[i * 3 + c]) * a; };
  for (let n = 0; n < 140; n++) {
    const x = rnd() * width, y = rnd() * height, r = 3 + rnd() ** 3 * 46, a = 0.05 + rnd() * 0.22;
    for (let py = Math.max(0, Math.floor(y - r)); py < Math.min(height, Math.ceil(y + r)); py++) {
      for (let px = Math.max(0, Math.floor(x - r)); px < Math.min(width, Math.ceil(x + r)); px++) {
        const d = Math.hypot(px + 0.5 - x, py + 0.5 - y) / r;
        if (d < 1) over(py * width + px, d < 0.7 ? a + (a * 0.6 - a) * (d / 0.7) : a * 0.6 * (1 - (d - 0.7) / 0.3), tint);
      }
    }
  }
  const white = [1, 1, 1];
  for (let n = 0; n < 10; n++) {
    const lw = 6 + rnd() * 20, x0 = rnd() * width, y0 = rnd() * height;
    const cx = x0 + rnd() * 160 - 80, cy = y0 + rnd() * 90 - 45, x1 = x0 + rnd() * 240 - 120, y1 = y0 + rnd() * 120 - 60;
    const pts: [number, number][] = Array.from({ length: 17 }, (_, i) => { const t = i / 16, u = 1 - t; return [u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1]; });
    const lo = [Math.min(...pts.map((p) => p[0])) - lw, Math.min(...pts.map((p) => p[1])) - lw], hi = [Math.max(...pts.map((p) => p[0])) + lw, Math.max(...pts.map((p) => p[1])) + lw];
    for (let py = Math.max(0, Math.floor(lo[1])); py < Math.min(height, Math.ceil(hi[1])); py++) {
      for (let px = Math.max(0, Math.floor(lo[0])); px < Math.min(width, Math.ceil(hi[0])); px++) {
        let best = Infinity;
        for (let i = 0; i < 16; i++) {
          const [ax, ay] = pts[i], [bx, by] = pts[i + 1], ex = bx - ax, ey = by - ay, len = ex * ex + ey * ey;
          const t = len > 0 ? Math.min(1, Math.max(0, ((px + 0.5 - ax) * ex + (py + 0.5 - ay) * ey) / len)) : 0;
          best = Math.min(best, Math.hypot(px + 0.5 - ax - ex * t, py + 0.5 - ay - ey * t));
        }
        if (best < lw / 2) over(py * width + px, 0.06 * Math.min(1, lw / 2 - best), white);
      }
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(Math.min(1, rgb[i * 3 + c]) * 255);
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  t.flipY = false; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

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
  uniform float uRays, uLen, uDecay, uTaps, uEdge, uHaze, uHazeK, uDirt; varying vec2 vUv;
  float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main(){
    float zn = texture2D(tDepth, vUv).r*2.0 - 1.0, z = 2.0*uNF.x*uNF.y/(uNF.y + uNF.x - zn*(uNF.y - uNF.x));
    vec3 c = vec3(0.0);
    #ifdef FX_SHAFTS
    c = texture2D(t, vUv).rgb*4.0; float w = 4.0;
    for (int k = 0; k < 4; k++) {
      vec4 s = texture2D(t, vUv + px*(vec2(float(k - 2*(k/2)), float(k/2))*3.0 - 1.5));
      float ws = 1.0/(1.0 + 20.0*abs(s.a - z)/max(z, 1e-3));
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
    gl_FragColor = vec4(c, z);
  }`;

const PARS = `uniform sampler2D tFx, tStreak, tDepth; uniform float uStreak, uHal, uCA; uniform vec2 uNF;
  float viewZ(vec2 uv){ float zn = texture2D(tDepth, uv).r*2.0 - 1.0; return 2.0*uNF.x*uNF.y/(uNF.y + uNF.x - zn*(uNF.y - uNF.x)); }
  vec3 fxAt(vec2 uv, float z){
    ivec2 n = textureSize(tFx, 0); vec2 p = uv*vec2(n) - 0.5, f = fract(p); ivec2 i = ivec2(floor(p));
    vec3 sum = vec3(0.0); float ws = 0.0;
    for (int k = 0; k < 4; k++) {
      ivec2 o = ivec2(k - 2*(k/2), k/2);
      vec4 s = texelFetch(tFx, clamp(i + o, ivec2(0), n - 1), 0);
      vec2 b = mix(1.0 - f, f, vec2(o));
      float w = b.x*b.y/(1e-3 + abs(s.a - z)/max(z, 1e-3));
      sum += s.rgb*w; ws += w;
    }
    return sum/max(ws, 1e-6);
  }`;

const COMPOSE = `
  #ifdef FX_LENS
  vec2 rq = vUv - 0.5, ro = rq*dot(rq, rq)*uCA;
  #ifdef FX_CA
  c = vec3(fetch(vUv + ro).r, c.g, fetch(vUv - ro).b);
  #endif
  bl = vec3(texture2D(tBloom, vUv + ro*3.0).r, bl.g, texture2D(tBloom, vUv - ro*3.0).b);
  c += bl*uBloom*vec3(1.0, 0.32, 0.12)*uHal;
  #endif
  c += bl*uBloom;
  #if defined(FX_BUFFER) && defined(FX_SHARP)
  c += fxAt(vUv, viewZ(vUv));
  #elif defined(FX_BUFFER)
  c += texture2D(tFx, vUv).rgb;
  #endif
  #ifdef FX_STREAKS
  c += texture2D(tStreak, vUv).rgb*vec3(0.92, 0.96, 1.06)*uStreak;
  #endif
`;

export class Lighting implements PostEffects {
  readonly asked: Set<FxName>;
  level: FxLevel = 'off';
  readonly pars = PARS;
  readonly compose = COMPOSE;
  readonly uniforms: Record<string, THREE.IUniform>;
  private room: RoomLight | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private readonly fogA: THREE.WebGLRenderTarget;
  private readonly fogB: THREE.WebGLRenderTarget;
  private readonly depthRT: THREE.WebGLRenderTarget;
  private readonly depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private readonly streak: THREE.WebGLRenderTarget[];
  private readonly dirt: THREE.DataTexture | null;
  private readonly noise: THREE.Data3DTexture | null;
  private readonly mShaft: THREE.ShaderMaterial;
  private readonly mCombine: THREE.ShaderMaterial;
  private readonly mStrDown: THREE.ShaderMaterial;
  private readonly mStrUp: THREE.ShaderMaterial;
  private readonly sh = {
    tDepth: uni<THREE.Texture | null>(null), tShadow: uni<THREE.Texture | null>(null), tNoise: uni<THREE.Texture | null>(null),
    uInvProj: uni(new THREE.Matrix4()), uCamW: uni(new THREE.Matrix4()), uSunVP: uni(new THREE.Matrix4()),
    uCam: uni(new THREE.Vector3()), uSunDir: uni(new THREE.Vector3()), uSunE: uni(new THREE.Vector3()), uPortal: uni(new THREE.Vector3()), uAxis: uni(new THREE.Vector3()),
    uK: uni(0.0022), uMax: uni(40), uBias: uni(0.002), uSteps: uni(32), uTime, uDust: uni(0.5), uReach: uni(6),
  };
  private readonly comb = {
    t: uni<THREE.Texture | null>(null), tDepth: uni<THREE.Texture | null>(null), tWide: uni<THREE.Texture | null>(null), tDirt: uni<THREE.Texture | null>(null),
    px: uni(new THREE.Vector2()), uSunUv: uni(new THREE.Vector2()), uNF: uni(new THREE.Vector2(0.3, 3000)),
    uRays: uni(0), uLen: uni(0.6), uDecay: uni(0.96), uTaps: uni(16), uEdge: uni(1.6 * num('edgek', 1)),
    uHaze: uni(0.06 * num('hazek', 1)), uHazeK: uni(0.05), uDirt: uni(0.08 * num('dirtk', 1)),
  };
  private readonly down = { t: uni<THREE.Texture | null>(null), px: uni(new THREE.Vector2()), thr: uni(0) };
  private readonly up = { t: uni<THREE.Texture | null>(null), px: uni(new THREE.Vector2()), gain: uni(0.92) };
  private readonly fin = {
    tFx: uni<THREE.Texture | null>(null), tStreak: uni<THREE.Texture | null>(null), tDepth: uni<THREE.Texture | null>(null),
    uStreak: uni(0.016 * num('streakk', 1)), uHal: uni(0.2 * num('halk', 1)), uCA: uni(0.006 * num('cak', 1)), uNF: uni(new THREE.Vector2(0.3, 3000)),
  };
  private readonly sunAt = new THREE.Vector4();
  private size = { w: 0, h: 0, level: 'off' };

  constructor(fmt: Format, asked = askedEffects()) {
    this.asked = asked;
    const rt = (opts: THREE.RenderTargetOptions) => new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, generateMipmaps: false, ...opts });
    this.fogA = rt({ type: THREE.HalfFloatType }); this.fogB = rt({ type: THREE.HalfFloatType });
    this.depthRT = rt({ format: THREE.RedFormat, depthBuffer: true, depthTexture: new THREE.DepthTexture(2, 2) });
    this.streak = Array.from({ length: QUALITY.full.streaks }, () => rt({ ...fmt }));
    this.dirt = asked.has('lens') ? lensDirt() : null;
    this.noise = asked.has('shafts') ? dustNoise() : null;
    this.sh.tNoise.value = this.noise;
    this.comb.tDirt.value = this.dirt;
    this.uniforms = { ...this.fin };
    this.mShaft = mat(SHAFT, this.sh);
    this.mCombine = mat(COMBINE, this.comb);
    this.mStrDown = mat(`uniform sampler2D t; uniform vec2 px; uniform float thr; varying vec2 vUv; ${LUMA}
      void main(){ vec3 c = (texture2D(t, vUv + vec2(-1.5*px.x, 0.0)).rgb + texture2D(t, vUv + vec2(-0.5*px.x, 0.0)).rgb
        + texture2D(t, vUv + vec2(0.5*px.x, 0.0)).rgb + texture2D(t, vUv + vec2(1.5*px.x, 0.0)).rgb)*0.25;
        float l = luma(c); gl_FragColor = vec4(c*max(l - thr, 0.0)/max(l, 1e-4), 1.0); }`, this.down);
    this.mStrUp = mat(`uniform sampler2D t; uniform vec2 px; uniform float gain; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv + vec2(-px.x, 0.0)).rgb*0.3 + texture2D(t, vUv).rgb*0.4 + texture2D(t, vUv + vec2(px.x, 0.0)).rgb*0.3; gl_FragColor = vec4(c*gain, 1.0); }`,
      this.up, ADD);
  }

  private on(name: FxName) { return this.level !== 'off' && this.asked.has(name); }
  private shafts() { return this.on('shafts') && !!this.room; }
  private buffer() { return this.shafts() || this.on('haze') || this.on('lens'); }

  defines(): Record<string, boolean> {
    return { FX_BUFFER: this.buffer(), FX_STREAKS: this.on('streaks'), FX_LENS: this.on('lens'), FX_CA: this.on('lens') && this.level === 'full', FX_SHARP: this.buffer() && this.level === 'full' };
  }

  setLevel(level: FxLevel, post: Post) {
    this.level = level;
    if (level !== 'off') { this.sh.uSteps.value = QUALITY[level].steps; this.comb.uTaps.value = QUALITY[level].taps; }
    this.apply(post);
  }

  setRoom(room: RoomLight | null, post: Post) {
    this.room = room;
    if (room) { this.sh.uK.value = 0.0022 * room.density * num('shaftk', 1); this.sh.uDust.value = room.dust; this.sh.uReach.value = room.reach * num('reachk', 1); }
    this.apply(post);
  }

  private apply(post: Post) {
    post.setSceneDepth(this.level === 'cheap' && this.buffer());
    post.setDefines(this.defines());
    const defines: Record<string, number> = {};
    if (this.shafts()) defines.FX_SHAFTS = 1;
    if (this.on('haze')) defines.FX_HAZE = 1;
    if (this.on('lens')) defines.FX_LENS = 1;
    if (JSON.stringify(defines) !== JSON.stringify(this.mCombine.defines ?? {})) { this.mCombine.defines = defines; this.mCombine.needsUpdate = true; }
    if (this.room) { if (this.room.cone) this.room.cone.visible = !this.shafts(); this.room.beams.value = this.shafts() ? 1 : 0; }
    this.size.level = 'off';
  }

  use(camera: THREE.PerspectiveCamera) { this.camera = camera; }

  hideCone() {
    const cone = this.room?.cone;
    if (!cone || !this.shafts()) return () => {};
    cone.visible = false;
    return () => { cone.visible = true; };
  }

  prepass(renderer: THREE.WebGLRenderer, scene: THREE.Scene, post: Post) {
    const camera = this.camera;
    if (this.level !== 'full' || !this.buffer() || !camera) return;
    this.fit(post);
    const mask = camera.layers.mask, clearColor = renderer.autoClearColor;
    camera.layers.set(1); scene.overrideMaterial = this.depthMat; renderer.autoClearColor = false;
    renderer.setRenderTarget(this.depthRT); renderer.render(scene, camera);
    renderer.autoClearColor = clearColor; scene.overrideMaterial = null; camera.layers.mask = mask;
  }

  private fit(post: Post) {
    const s = post.scene, b0 = post.bloom[0];
    if (this.size.w === s.width && this.size.h === s.height && this.size.level === this.level) return;
    this.size = { w: s.width, h: s.height, level: this.level };
    if (this.level === 'off') return;
    const q = QUALITY[this.level], at = (k: number): [number, number] => [Math.max(2, Math.round(s.width * k)), Math.max(2, Math.round(s.height * k))];
    const [fw, fh] = at(q.fx); this.fogA.setSize(fw, fh); this.fogB.setSize(fw, fh);
    if (q.depth) { const [dw, dh] = at(q.depth); this.depthRT.setSize(dw, dh); }
    let w = b0.width; for (const t of this.streak) { w = Math.max(2, w >> 1); t.setSize(w, b0.height); }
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
    const f = this.fin, cb = this.comb, b = post.bloom, depth = this.level === 'full' ? this.depthRT.depthTexture : post.scene.depthTexture;
    f.tDepth.value = depth; cb.tDepth.value = depth;
    f.uNF.value.set(camera.near, camera.far); cb.uNF.value.copy(f.uNF.value);
    cb.tWide.value = b[Math.min(2, b.length - 1)].texture;
    cb.uRays.value = 0;
    const room = this.room;
    if (this.shafts() && room) {
      const u = this.sh;
      u.tDepth.value = depth; u.tShadow.value = room.shadow;
      u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uCamW.value.copy(camera.matrixWorld); u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      u.uSunVP.value.copy(room.sunVP); u.uSunDir.value.copy(room.sun); u.uSunE.value.copy(room.sunE); u.uPortal.value.copy(room.portal); u.uAxis.value.copy(room.axis);
      post._pass(this.mShaft, this.fogA);
      const at = this.sunAt.set(room.sun.x, room.sun.y, room.sun.z, 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      cb.uRays.value = at.w > 1e-3 ? 0.65 * num('raysk', 1) : 0;
      if (at.w > 1e-3) cb.uSunUv.value.set(at.x / at.w * 0.5 + 0.5, at.y / at.w * 0.5 + 0.5);
    }
    cb.t.value = this.fogA.texture; cb.px.value.set(1 / this.fogA.width, 1 / this.fogA.height);
    post._pass(this.mCombine, this.fogB);
    f.tFx.value = this.fogB.texture;
  }

  dispose() {
    this.fogA.dispose(); this.fogB.dispose(); this.depthRT.dispose(); this.depthMat.dispose(); this.streak.forEach((t) => t.dispose());
    this.dirt?.dispose(); this.noise?.dispose();
    for (const m of [this.mShaft, this.mCombine, this.mStrDown, this.mStrUp]) m.dispose();
  }
}
