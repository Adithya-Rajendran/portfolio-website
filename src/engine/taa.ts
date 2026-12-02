// Temporal anti-aliasing and upscaling: Halton camera jitter, the mask of moving things, the history resolve in YCoCg with variance clipping, and its targets.
import * as THREE from 'three';
import type { Format } from './post.ts';

const halton = (i: number, base: number) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };
export const JITTER: readonly (readonly [number, number])[] = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] as const);
export const MASK_LAYER = 5;
export interface TaaOptions { alpha?: number; gamma?: number; react?: number }
type Uniform<T> = THREE.IUniform<T>;
const uni = <T>(value: T): Uniform<T> => ({ value });

export function jitterProjection(m: THREE.Matrix4, sx: number, sy: number, w: number, h: number) {
  m.elements[8] += (2 * sx) / w; m.elements[9] += (2 * sy) / h;
  return m;
}

const RESOLVE = `uniform sampler2D tCur, tDepth, tHist, tMask; uniform vec2 uIn, uOut, uJit; uniform mat4 uInvVPj, uVP, uPrevVP;
  uniform float uReset, uAlpha, uGamma, uReact; varying vec2 vUv;
  float peak(vec3 c){ return max(c.r, max(c.g, c.b)); }
  vec3 tm(vec3 c){ if (any(isnan(c)) || any(isinf(c))) return vec3(0.0); c = clamp(c, 0.0, 64.0); return c/(1.0 + peak(c)); }
  vec3 itm(vec3 c){ return c/max(1.0 - peak(c), 1e-4); }
  vec3 ycc(vec3 c){ return vec3(0.25*c.r + 0.5*c.g + 0.25*c.b, 0.5*c.r - 0.5*c.b, -0.25*c.r + 0.5*c.g - 0.25*c.b); }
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
    vec2 uv = (vec2(q) + 0.5)/uIn;
    vec4 w = uInvVPj*vec4(uv*2.0 - 1.0, z*2.0 - 1.0, 1.0); w /= w.w;
    vec4 a = uPrevVP*w, b = uVP*w;
    return (a.xy/a.w - b.xy/b.w)*0.5;
  }
  void main(){
    vec2 p = vUv*uIn - 0.5 - uJit;
    ivec2 n = ivec2(uIn), c0 = clamp(ivec2(floor(p + 0.5)), ivec2(0), n - 1), zq = c0;
    vec3 sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(1e9), hi = vec3(-1e9);
    float ws = 0.0, wmax = 0.0, zmin = 2.0, mask = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec2 q = clamp(c0 + ivec2(x, y), ivec2(0), n - 1);
      vec3 s = ycc(tm(texelFetch(tCur, q, 0).rgb));
      vec2 d = (vec2(q) - p)*max(uOut/uIn, vec2(1.0));
      float w = exp(-2.29*dot(d, d));
      sum += s*w; ws += w; wmax = max(wmax, w);
      m1 += s; m2 += s*s; lo = min(lo, s); hi = max(hi, s);
      float z = texelFetch(tDepth, q, 0).r;
      if (z < zmin) { zmin = z; zq = q; }
      mask = max(mask, texelFetch(tMask, q, 0).r);
    }
    vec3 cur = sum/max(ws, 1e-6);
    vec2 vel = motion(zq, zmin), hu = vUv + vel;
    float speed = clamp(length(vel*uOut)*0.5, 0.0, 1.0), alpha = mix(uAlpha*0.5, uAlpha, speed);
    if (uOut.x > uIn.x + 0.5) alpha *= clamp(wmax, 0.1, 1.0);
    vec2 v0 = motion(c0, texelFetch(tDepth, c0, 0).r);
    alpha = max(alpha, clamp((length((v0 - vel)*uOut) - 4.0)*0.025, 0.0, 0.1));
    alpha = max(alpha, mask*uReact);
    if (uReset > 0.5 || any(lessThan(hu, vec2(0.0))) || any(greaterThan(hu, vec2(1.0)))) alpha = 1.0;
    vec3 mu = m1/9.0, sig = sqrt(max(m2/9.0 - mu*mu, 0.0)), g = vec3(mix(mix(uGamma*1.2, uGamma*0.8, speed), 0.75, mask));
    vec3 bl = max(lo, mu - g*sig), bh = min(hi, mu + g*sig);
    bh = max(bh, bl);
    vec3 h = ycc(tm(history(hu)));
    vec3 center = 0.5*(bh + bl), ext = 0.5*(bh - bl) + 1e-4, v = h - center, a = abs(v/ext);
    float m = max(a.x, max(a.y, a.z));
    if (m > 1.0) h = center + v/m;
    gl_FragColor = vec4(itm(max(rgb(mix(h, cur, alpha)), 0.0)), 1.0);
  }`;

const MASK_FS = 'uniform sampler2D tTaaDepth; void main(){ if (gl_FragCoord.z > texelFetch(tTaaDepth, ivec2(gl_FragCoord.xy), 0).r + 1e-5) discard; gl_FragColor = vec4(1.0); }';
const MASK_VS = `uniform float uPoint;
  void main(){
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
    p = instanceMatrix*p;
    #endif
    gl_Position = projectionMatrix*modelViewMatrix*p; gl_PointSize = uPoint;
  }`;

type Drawn = THREE.Mesh | THREE.Points | THREE.Line;
type Entry = { o: Drawn; m: Float64Array; hot: number; material: THREE.Material | THREE.Material[] };
const drawn = (o: THREE.Object3D): o is Drawn => o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line;
const colours = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]).some((x) => x.colorWrite !== false && x.visible);

export class Taa {
  readonly jitter = new THREE.Vector2();
  readonly history: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  readonly mask: THREE.WebGLRenderTarget;
  readonly mResolve: THREE.ShaderMaterial;
  frame = 0;
  valid = false;
  private read = 0;
  private readonly u = {
    tCur: uni<THREE.Texture | null>(null), tDepth: uni<THREE.Texture | null>(null), tHist: uni<THREE.Texture | null>(null), tMask: uni<THREE.Texture | null>(null),
    uIn: uni(new THREE.Vector2(1, 1)), uOut: uni(new THREE.Vector2(1, 1)), uJit: uni(new THREE.Vector2()),
    uInvVPj: uni(new THREE.Matrix4()), uVP: uni(new THREE.Matrix4()), uPrevVP: uni(new THREE.Matrix4()),
    uReset: uni(1), uAlpha: uni(0.1), uGamma: uni(1.25), uReact: uni(0.8),
  };
  private readonly saved = new THREE.Matrix4();
  private readonly savedInv = new THREE.Matrix4();
  private readonly vp = new THREE.Matrix4();
  private readonly depthU = uni<THREE.Texture | null>(null);
  private readonly maskMats = new WeakMap<THREE.Material, THREE.ShaderMaterial>();
  private readonly made: THREE.ShaderMaterial[] = [];
  private readonly generic = new Map<string, THREE.ShaderMaterial>();
  private entries: Entry[] = [];
  private known = new WeakMap<THREE.Object3D, Entry>();
  private tagged: THREE.Scene | null = null;
  private sinceTag = 0;
  private jittered = false;
  private readonly clear = new THREE.Color();

  constructor(fmt: Format, { alpha = 0.1, gamma = 1.25, react = 0.8 }: TaaOptions = {}) {
    const rt = () => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.history = [rt(), rt()];
    this.mask = new THREE.WebGLRenderTarget(2, 2, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.u.uAlpha.value = alpha; this.u.uGamma.value = gamma; this.u.uReact.value = react;
    this.mResolve = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: RESOLVE, uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false });
  }

  get output(): THREE.Texture { return this.history[this.read].texture; }
  get width() { return this.history[0].width; }
  get height() { return this.history[0].height; }

  reset() { this.valid = false; this.frame = 0; }

  setSize(inW: number, inH: number, outW: number, outH: number) {
    if (this.mask.width !== inW || this.mask.height !== inH) this.mask.setSize(inW, inH);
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
    this.u.uInvVPj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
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
      const e: Entry = was ?? { o, m: Float64Array.from(o.matrixWorld.elements), hot: 0, material: o.material };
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
      for (let i = 0; i < 16; i++) if (m[i] !== el[i]) { moved = true; m[i] = el[i]; }
      e.hot = moved && this.valid ? 2 : Math.max(0, e.hot - 1);
      const on = e.o.visible && e.hot > 0;
      if (on) { e.o.layers.enable(MASK_LAYER); n++; } else e.o.layers.disable(MASK_LAYER);
    }
    return n;
  }

  private maskFor(material: THREE.Material, points: boolean): THREE.Material {
    let m = this.maskMats.get(material);
    if (m) return m;
    if (material instanceof THREE.ShaderMaterial && !(material instanceof THREE.RawShaderMaterial)) {
      m = new THREE.ShaderMaterial({ vertexShader: material.vertexShader, fragmentShader: MASK_FS, uniforms: { ...material.uniforms, tTaaDepth: this.depthU },
        defines: { ...material.defines }, side: material.side, depthTest: false, depthWrite: false, toneMapped: false });
      this.made.push(m);
    } else {
      const key = points ? 'points' : String(material.side);
      m = this.generic.get(key);
      if (!m) {
        m = new THREE.ShaderMaterial({ vertexShader: MASK_VS, fragmentShader: MASK_FS, uniforms: { tTaaDepth: this.depthU, uPoint: uni(points ? 3 : 1) },
          side: points ? THREE.FrontSide : material.side, depthTest: false, depthWrite: false, toneMapped: false });
        this.generic.set(key, m);
      }
    }
    this.maskMats.set(material, m);
    return m;
  }

  drawMask(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, depth: THREE.Texture | null) {
    const n = depth ? this.movers(scene) : 0;
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    renderer.getClearColor(this.clear);
    renderer.setRenderTarget(this.mask); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false);
    if (n > 0) {
      const mask = camera.layers.mask, bg = scene.background, list = this.entries.filter((e) => e.o.layers.isEnabled(MASK_LAYER));
      this.depthU.value = depth;
      for (const e of list) {
        e.material = e.o.material;
        const pts = e.o instanceof THREE.Points;
        e.o.material = Array.isArray(e.material) ? e.material.map((x) => this.maskFor(x, pts)) : this.maskFor(e.material, pts);
      }
      camera.layers.set(MASK_LAYER); scene.background = null; renderer.autoClear = false;
      try { renderer.render(scene, camera); } finally {
        camera.layers.mask = mask; scene.background = bg; renderer.autoClear = auto;
        for (const e of list) e.o.material = e.material;
      }
    }
    renderer.setClearColor(this.clear, alpha); renderer.setRenderTarget(was);
  }

  resolve(pass: (m: THREE.Material, t: THREE.WebGLRenderTarget) => void, input: THREE.WebGLRenderTarget, depth: THREE.Texture) {
    const u = this.u, src = this.history[this.read], dst = this.history[1 - this.read];
    u.tCur.value = input.texture; u.tDepth.value = depth; u.tHist.value = src.texture; u.tMask.value = this.mask.texture;
    u.uIn.value.set(input.width, input.height); u.uOut.value.set(dst.width, dst.height); u.uJit.value.copy(this.jitter);
    u.uVP.value.copy(this.vp); u.uReset.value = this.valid ? 0 : 1;
    if (!this.valid) u.uPrevVP.value.copy(this.vp);
    pass(this.mResolve, dst);
    u.uPrevVP.value.copy(this.vp);
    this.read = 1 - this.read; this.valid = true; this.frame++;
  }

  bytes(bpp: number, depthBpp = 4) {
    const hist = 8;
    const out = this.history[0].width * this.history[0].height, inside = this.mask.width * this.mask.height;
    return { history: 2 * out * hist, mask: inside, compose: inside * bpp, depth: inside * depthBpp };
  }

  materials(): THREE.Material[] { return [this.mResolve, ...this.generic.values()]; }

  dispose() {
    for (const t of this.history) t.dispose();
    this.mask.dispose(); this.mResolve.dispose();
    for (const m of this.made) m.dispose();
    for (const m of this.generic.values()) m.dispose();
    for (const e of this.entries) e.o.layers.disable(MASK_LAYER);
    this.entries = []; this.tagged = null;
  }
}
