// Temporal anti-aliasing and upscaling: Halton camera jitter, motion vectors of moving things, and the resolve pass in YCoCg with variance clipping.
import * as THREE from 'three';
import type { Format } from './post.ts';

const halton = (i: number, base: number) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };
export const JITTER: readonly (readonly [number, number])[] = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] as const);
export const MASK_LAYER = 5;
export interface TaaOptions { alpha?: number; still?: number; react?: number; floor?: number; box?: number; bloom?: number }
type Uniform<T> = THREE.IUniform<T>;
const uni = <T>(value: T): Uniform<T> => ({ value });

export function jitterProjection(m: THREE.Matrix4, sx: number, sy: number, w: number, h: number) {
  m.elements[8] += (2 * sx) / w; m.elements[9] += (2 * sy) / h;
  return m;
}

const resolveShader = (pars: string, haze: { once: string; tap: string }) => `uniform sampler2D tCur, tSceneZ, tHist, tMask; uniform vec2 uIn, uOut, uJit; uniform mat4 uReproj;
  uniform float uReset, uAge, uAlpha, uStill, uReact, uFloor, uMask, uBox, uW[9]; uniform vec3 uQ; varying vec2 vUv;
  vec3 ycc(vec3 c){ return vec3(0.25*c.r + 0.5*c.g + 0.25*c.b, 0.5*c.r - 0.5*c.b, -0.25*c.r + 0.5*c.g - 0.25*c.b); }
  vec3 tm(vec3 c){ vec3 y = ycc(c); return y/(1.0 + y.x); }
  vec3 rgb(vec3 y){ return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }
  vec3 history(vec2 uv){
    vec2 p = uv*uOut, tc = floor(p - 0.5) + 0.5, f = p - tc;
    vec2 w0 = f*(-0.5 + f*(1.0 - 0.5*f)), w1 = 1.0 + f*f*(-2.5 + 1.5*f), w2 = f*(0.5 + f*(2.0 - 1.5*f)), w3 = f*f*(-0.5 + 0.5*f);
    vec2 w12 = w1 + w2, t0 = (tc - 1.0)/uOut, t3 = (tc + 2.0)/uOut, t12 = (tc + w2/w12)/uOut;
    vec3 r = texture2D(tHist, vec2(t12.x, t0.y)).rgb*(w12.x*w0.y) + texture2D(tHist, vec2(t0.x, t12.y)).rgb*(w0.x*w12.y)
      + texture2D(tHist, t12).rgb*(w12.x*w12.y) + texture2D(tHist, vec2(t3.x, t12.y)).rgb*(w3.x*w12.y) + texture2D(tHist, vec2(t12.x, t3.y)).rgb*(w12.x*w3.y);
    float ws = w12.x*w0.y + w0.x*w12.y + w12.x*w12.y + w3.x*w12.y + w12.x*w3.y;
    return max(r/ws, 0.0);
  }
  vec2 motion(ivec2 q, float z){
    vec2 ndc = (vec2(q) + 0.5)/uIn*2.0 - 1.0;
    vec4 a = uReproj*vec4(ndc, z*2.0 - 1.0, 1.0);
    return (a.xy/a.w - ndc - 2.0*uJit/uIn)*0.5;
  }
  ${pars}
  vec2 mover(ivec2 q){ return uMask > 0.5 ? texelFetch(tMask, min(q/2, textureSize(tMask, 0) - 1), 0).rg : vec2(0.0); }
  void main(){
    vec2 p = vUv*uIn - 0.5 - uJit, k = max(uOut/uIn, vec2(1.0));
    ivec2 n = ivec2(uIn) - 1, c0 = clamp(ivec2(floor(p + 0.5)), ivec2(0), n), zq = c0;
    vec3 fx = vec3(0.0);
    ${haze.once}
    vec3 sum = vec3(0.0), lo = vec3(1e9), hi = vec3(-1e9);
    float ws = 0.0, wmax = 0.0, zmin = 2.0;
    for (int i = 0; i < 9; i++) {
      ivec2 q = clamp(c0 + ivec2(i - 3*(i/3) - 1, i/3 - 1), ivec2(0), n);
      float z = texelFetch(tSceneZ, q, 0).r;
      vec3 c = texelFetch(tCur, q, 0).rgb;
      ${haze.tap}
      vec3 s = tm(c);
      #ifdef TAAU
      vec2 d = (vec2(q) - p)*k;
      float w = max(1.0 - 0.6*dot(d, d), 0.0); w *= w;
      #else
      float w = uW[i];
      #endif
      sum += s*w; ws += w; wmax = max(wmax, w);
      lo = min(lo, s); hi = max(hi, s);
      if (z < zmin) { zmin = z; zq = q; }
    }
    vec3 cur = sum/max(ws, 1e-6);
    vec2 mv = mover(zq);
    bool moving = any(notEqual(mv, vec2(0.0)));
    vec2 vel = moving ? mv : motion(zq, zmin), hu = vUv + vel, hp = vel*uOut;
    float speed = clamp(length(hp)*0.5, 0.0, 1.0), mask = moving ? speed : 0.0, alpha = max(mix(uAlpha*uStill, uAlpha, speed), uAge);
    #ifdef TAAU
    alpha *= clamp(wmax, 0.1, 1.0);
    #endif
    alpha = max(alpha, mask*uReact);
    if (uReset > 0.5 || any(lessThan(hu, vec2(0.0))) || any(greaterThan(hu, vec2(1.0)))) alpha = 1.0;
    vec3 center = 0.5*(hi + lo), ext = max(0.5*(hi - lo)*mix(uBox, 1.0, clamp(length(hp)*4.0, 0.0, 1.0))*mix(1.0, 0.75, mask), vec3(uFloor*center.x + 1e-3));
    vec3 hr;
    if (dot(hp, hp) < 1e-6) hr = texelFetch(tHist, ivec2(gl_FragCoord.xy), 0).rgb;
    else if (ext.x < 0.02) hr = texture2D(tHist, hu).rgb;
    else hr = history(hu);
    vec3 h = tm(max(hr, 0.0)), v = h - center, a = abs(v/ext);
    float m = max(a.x, max(a.y, a.z));
    if (m > 1.0) h = center + v/m;
    vec3 y = mix(h, cur, alpha), o = max(rgb(y/max(1.0 - y.x, 1e-4)), 0.0);
    o *= 1.0 + uQ.z*(fract(52.9829189*fract(dot(gl_FragCoord.xy + uQ.y*5.588238, vec2(0.06711056, 0.00583715)))) - 0.5 + uQ.x)*vec3(0.015625, 0.015625, 0.03125);
    gl_FragColor = vec4(any(isnan(o)) || any(isinf(o)) ? vec3(0.0) : min(o, vec3(64.0)), 1.0);
  }`;

const MASK_FS = `uniform sampler2D tTaaDepth; varying vec4 vCur, vPrev;
  void main(){
    ivec2 q = ivec2(gl_FragCoord.xy)*2, e = textureSize(tTaaDepth, 0) - 1;
    float z = max(max(texelFetch(tTaaDepth, min(q, e), 0).r, texelFetch(tTaaDepth, min(q + ivec2(1, 0), e), 0).r),
      max(texelFetch(tTaaDepth, min(q + ivec2(0, 1), e), 0).r, texelFetch(tTaaDepth, min(q + 1, e), 0).r));
    if (gl_FragCoord.z > z + 1e-5) discard;
    gl_FragColor = vec4((vPrev.xy/vPrev.w - vCur.xy/vCur.w)*0.5, 0.0, 1.0);
  }`;
const MASK_VS = `uniform mat4 uCurVP, uPrevVP, uPrevModel; varying vec4 vCur, vPrev;
  void main(){
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
    p = instanceMatrix*p;
    #endif
    vCur = uCurVP*modelMatrix*p; vPrev = uPrevVP*uPrevModel*p;
    gl_Position = projectionMatrix*modelViewMatrix*p; gl_PointSize = 1.0;
  }`;

type Drawn = THREE.Mesh | THREE.Points | THREE.Line;
type Entry = { o: Drawn; m: Float64Array; prev: THREE.Matrix4; hot: number; material: THREE.Material | THREE.Material[]; hook: Drawn['onBeforeRender'] | null };
const drawn = (o: THREE.Object3D): o is Drawn => o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line;
const colours = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]).some((x) => x.colorWrite !== false && x.visible);

export class Taa {
  readonly jitter = new THREE.Vector2();
  readonly history: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  readonly mask: THREE.WebGLRenderTarget;
  readonly mResolve: THREE.ShaderMaterial;
  readonly bloom: number;
  frame = 0;
  valid = false;
  private read = 0;
  private readonly u = {
    tCur: uni<THREE.Texture | null>(null), tSceneZ: uni<THREE.Texture | null>(null), tHist: uni<THREE.Texture | null>(null), tMask: uni<THREE.Texture | null>(null),
    uIn: uni(new THREE.Vector2(1, 1)), uOut: uni(new THREE.Vector2(1, 1)), uJit: uni(new THREE.Vector2()),
    uReproj: uni(new THREE.Matrix4()),
    uReset: uni(1), uAge: uni(1), uAlpha: uni(0.1), uStill: uni(0.3), uReact: uni(0.1), uFloor: uni(0.05), uMask: uni(0), uBox: uni(1), uQ: uni(new THREE.Vector3()), uW: uni(new Array<number>(9).fill(0)),
  };
  private readonly saved = new THREE.Matrix4();
  private readonly savedInv = new THREE.Matrix4();
  private readonly vp = new THREE.Matrix4();
  private readonly depthU = uni<THREE.Texture | null>(null);
  private readonly moveU = { uCurVP: uni(new THREE.Matrix4()), uPrevVP: uni(new THREE.Matrix4()) };
  private readonly prevVP = new THREE.Matrix4();
  private readonly invVPj = new THREE.Matrix4();
  private readonly generic = new Map<THREE.Side, THREE.ShaderMaterial>();
  private entries: Entry[] = [];
  private known = new WeakMap<THREE.Object3D, Entry>();
  private tagged: THREE.Scene | null = null;
  private sinceTag = 0;
  private jittered = false;
  private marked = true;
  private fxDefines: Record<string, number> = {};
  private taau = false;
  private readonly clear = new THREE.Color();

  constructor(fmt: Format, fx: { pars: string; haze: { once: string; tap: string }; uniforms: Record<string, THREE.IUniform> } | null, { alpha = 0.1, still = 0.3, react = 0.1, floor = 0.05, box = 1, bloom = 1 }: TaaOptions = {}) {
    const rt = () => new THREE.WebGLRenderTarget(2, 2, { ...(String(globalThis.location?.search).includes('taahf') ? { type: THREE.HalfFloatType } : fmt), depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.history = [rt(), rt()];
    this.mask = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.bloom = bloom;
    for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) this.generic.set(side, new THREE.ShaderMaterial({ vertexShader: MASK_VS, fragmentShader: MASK_FS,
      uniforms: { tTaaDepth: this.depthU, ...this.moveU, uPrevModel: uni(new THREE.Matrix4()) }, side, depthTest: false, depthWrite: false, toneMapped: false }));
    this.u.uAlpha.value = alpha; this.u.uStill.value = still; this.u.uReact.value = react; this.u.uFloor.value = floor; this.u.uBox.value = box; this.u.uQ.value.set(Number(new URLSearchParams(String(globalThis.location?.search ?? '')).get('taaq') ?? 0), 0, fmt.type === THREE.UnsignedInt101111Type && !String(globalThis.location?.search).includes('taanoq') ? 1 : 0);
    this.mResolve = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: resolveShader(fx?.pars ?? '', fx?.haze ?? { once: '', tap: '' }), uniforms: { ...fx?.uniforms, ...this.u }, depthTest: false, depthWrite: false, toneMapped: false });
  }

  setDefines(defines: Record<string, number>) { this.fxDefines = defines; this.applyDefines(); }

  private applyDefines() {
    const next = { ...this.fxDefines, ...(this.taau && { TAAU: 1 }) }, was = this.mResolve.defines ?? {};
    if (Object.keys(next).sort().join() === Object.keys(was).sort().join()) return;
    this.mResolve.defines = next; this.mResolve.needsUpdate = true;
  }

  get output(): THREE.Texture { return this.history[this.read].texture; }
  get width() { return this.history[0].width; }
  get height() { return this.history[0].height; }

  reset() { this.valid = false; this.frame = 0; }

  setSize(inW: number, inH: number, outW: number, outH: number) {
    const mw = Math.ceil(inW / 2), mh = Math.ceil(inH / 2);
    if (this.mask.width !== mw || this.mask.height !== mh) this.mask.setSize(mw, mh);
    this.marked = true; this.u.uIn.value.set(inW, inH);
    this.taau = outW !== inW || outH !== inH; this.applyDefines();
    if (this.history[0].width !== outW || this.history[0].height !== outH) for (const t of this.history) t.setSize(outW, outH);
    this.reset();
  }

  begin(camera: THREE.PerspectiveCamera, w: number, h: number) {
    const [sx, sy] = JITTER[this.frame % JITTER.length];
    this.jitter.set(sx, sy);
    this.saved.copy(camera.projectionMatrix); this.savedInv.copy(camera.projectionMatrixInverse);
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    jitterProjection(camera.projectionMatrix, sx, sy, w, h);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.invVPj.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.jittered = true;
  }

  end(camera: THREE.PerspectiveCamera) {
    if (!this.jittered) return;
    camera.projectionMatrix.copy(this.saved); camera.projectionMatrixInverse.copy(this.savedInv);
    this.jittered = false;
  }

  private tag(scene: THREE.Scene) {
    const entries: Entry[] = [], known = new WeakMap<THREE.Object3D, Entry>();
    scene.traverse((o) => {
      if (!drawn(o) || !colours(o.material)) return;
      const was = this.known.get(o);
      const e: Entry = was ?? { o, m: Float64Array.from(o.matrixWorld.elements), prev: o.matrixWorld.clone(), hot: 0, material: o.material, hook: null };
      entries.push(e); known.set(o, e);
    });
    for (const e of this.entries) if (!known.has(e.o)) e.o.layers.disable(MASK_LAYER);
    this.entries = entries; this.known = known; this.tagged = scene; this.sinceTag = 0;
  }

  movers(scene: THREE.Scene) {
    if (this.tagged !== scene || ++this.sinceTag >= 60) this.tag(scene);
    let n = 0;
    for (const e of this.entries) {
      const el = e.o.matrixWorld.elements, m = e.m;
      let moved = false;
      for (let i = 0; i < 16; i++) if (m[i] !== el[i]) { moved = true; break; }
      e.prev.fromArray(m);
      if (moved) for (let i = 0; i < 16; i++) m[i] = el[i];
      e.hot = moved && this.valid ? 2 : Math.max(0, e.hot - 1);
      const on = e.o.visible && e.hot > 0 && !(e.o instanceof THREE.Points);
      if (on) { e.o.layers.enable(MASK_LAYER); n++; } else e.o.layers.disable(MASK_LAYER);
    }
    return n;
  }

  private maskFor(material: THREE.Material): THREE.ShaderMaterial { return this.generic.get(material.side) ?? this.generic.get(THREE.FrontSide)!; }

  drawMask(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, depth: THREE.Texture | null) {
    const n = depth ? this.movers(scene) : 0;
    this.u.uMask.value = n > 0 ? 1 : 0;
    if (n === 0 && !this.marked) return;
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    renderer.getClearColor(this.clear);
    renderer.setRenderTarget(this.mask); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false);
    this.marked = n > 0;
    if (n > 0) {
      const mask = camera.layers.mask, bg = scene.background, list = this.entries.filter((e) => e.o.layers.isEnabled(MASK_LAYER));
      this.depthU.value = depth;
      this.moveU.uCurVP.value.copy(this.vp); this.moveU.uPrevVP.value.copy(this.valid ? this.prevVP : this.vp);
      for (const e of list) {
        e.material = e.o.material; e.hook = e.o.onBeforeRender;
        e.o.material = Array.isArray(e.material) ? e.material.map((x) => this.maskFor(x)) : this.maskFor(e.material);
        const prev = e.prev;
        e.o.onBeforeRender = (_r, _s, _c, _g, material) => {
          if (material instanceof THREE.ShaderMaterial && material.uniforms.uPrevModel) { material.uniforms.uPrevModel.value.copy(prev); material.uniformsNeedUpdate = true; }
        };
      }
      camera.layers.set(MASK_LAYER); scene.background = null; renderer.autoClear = false;
      try { renderer.render(scene, camera); } finally {
        camera.layers.mask = mask; scene.background = bg; renderer.autoClear = auto;
        for (const e of list) { e.o.material = e.material; if (e.hook) e.o.onBeforeRender = e.hook; }
      }
    }
    renderer.setClearColor(this.clear, alpha); renderer.setRenderTarget(was);
  }

  resolve(pass: (m: THREE.Material, t: THREE.WebGLRenderTarget) => void, input: THREE.WebGLRenderTarget, depth: THREE.Texture) {
    const u = this.u, src = this.history[this.read], dst = this.history[1 - this.read];
    u.tCur.value = input.texture; u.tSceneZ.value = depth; u.tHist.value = src.texture; u.tMask.value = this.mask.texture;
    u.uIn.value.set(input.width, input.height); u.uOut.value.set(dst.width, dst.height); u.uJit.value.copy(this.jitter);
    for (let i = 0; i < 9; i++) { const dx = (i % 3) - 1 + this.jitter.x, dy = Math.floor(i / 3) - 1 + this.jitter.y, w = Math.max(1 - 0.6 * (dx * dx + dy * dy), 0); u.uW.value[i] = w * w; }
    u.uReproj.value.multiplyMatrices(this.valid ? this.prevVP : this.vp, this.invVPj); u.uReset.value = this.valid ? 0 : 1; u.uAge.value = 1 / (this.frame + 1); u.uQ.value.y = this.frame % 64;
    pass(this.mResolve, dst);
    this.prevVP.copy(this.vp);
    this.read = 1 - this.read; this.valid = true; this.frame++;
  }

  bytes(depthBpp = 4) {
    const hist = this.history[0].texture.type === THREE.UnsignedInt101111Type ? 4 : 8, out = this.history[0].width * this.history[0].height;
    return { history: 2 * out * hist, motion: this.mask.width * this.mask.height * 4, depth: this.u.uIn.value.x * this.u.uIn.value.y * depthBpp };
  }

  materials(): THREE.Material[] { return [this.mResolve, ...this.generic.values()]; }

  warm(scene: THREE.Scene, quad: THREE.BufferGeometry, variants: Record<string, number>[]) {
    const made = variants.flatMap((v) => [v, { ...v, TAAU: 1 }]).map((defines) => { const m = this.mResolve.clone(); m.defines = defines; return m; });
    for (const m of made) { const q = new THREE.Mesh(quad, m); q.frustumCulled = false; scene.add(q); }
    const box = new THREE.BoxGeometry();
    for (const m of this.generic.values()) {
      const a = new THREE.Mesh(box, m), b = new THREE.InstancedMesh(box, m, 1); a.frustumCulled = false; b.frustumCulled = false; scene.add(a, b);
    }
    return () => { box.dispose(); for (const m of made) m.dispose(); };
  }

  dispose() {
    for (const t of this.history) t.dispose();
    this.mask.dispose(); this.mResolve.dispose();
    for (const m of this.generic.values()) m.dispose();
    for (const e of this.entries) e.o.layers.disable(MASK_LAYER);
    this.entries = []; this.tagged = null;
  }
}
