// The HDR post pipeline: the bloom chain and one composite pass with vignette, grain, AgX tone mapping and sRGB.
import * as THREE from 'three';
import { VERT_CLIP } from './kit/index.ts';

const LUMA = `float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }`;
const SAFE = `vec3 safe(vec3 c){ if (any(isnan(c)) || any(isinf(c))) return vec3(0.0); return clamp(c, 0.0, 64.0); }`;

const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
  vertexShader: VERT_CLIP, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});

export interface Look { threshold?: number; bloom?: number; keep?: number; contrast?: number; saturation?: number; vignette?: number; grain?: number; exposure?: number }
export type Format = { type: THREE.TextureDataType; format?: THREE.PixelFormat };
export interface PostEffects {
  uniforms: Record<string, THREE.IUniform>;
  pars: string;
  compose: string;
  bloom(post: Post): void;
  final(post: Post): void;
  targets(): Record<string, THREE.WebGLRenderTarget[]>;
}
export interface PostOptions { hdr?: boolean; packed?: boolean; msaa?: number; levels?: number; look?: Look; effects?: PostEffects | null }

export const postFormat = (hdr: boolean, packed: boolean): Format => (!hdr ? { type: THREE.UnsignedByteType } : packed ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType });

export class Post {
  renderer: THREE.WebGLRenderer; hdr: boolean; msaa: number; levels: number; fmt: Format;
  quad: THREE.Mesh<THREE.PlaneGeometry>; cam: THREE.Camera; scene: THREE.WebGLRenderTarget; bloom: THREE.WebGLRenderTarget[];
  mPre: THREE.ShaderMaterial; mDown: THREE.ShaderMaterial; mUp: THREE.ShaderMaterial; mFinal: THREE.ShaderMaterial;
  declare fxaa?: boolean;
  effects: PostEffects | null; sceneDepth = false; defines: Record<string, boolean> = {};
  private readonly warm = new Map<string, THREE.ShaderMaterial>();

  constructor(renderer: THREE.WebGLRenderer, { hdr = true, packed = true, msaa = 4, levels = 6, look = {}, effects = null }: PostOptions = {}) {
    this.renderer = renderer; this.hdr = hdr; this.msaa = msaa; this.levels = levels; this.effects = effects;
    this.fmt = postFormat(hdr, packed);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.cam = new THREE.Camera();
    this.scene = this._makeScene();
    this.bloom = Array.from({ length: levels }, () => new THREE.WebGLRenderTarget(2, 2, { ...this.fmt, depthBuffer: false }));

    this.mPre = mat(`uniform sampler2D t; uniform vec2 px; uniform float thr, knee; varying vec2 vUv; ${LUMA} ${SAFE}
      vec3 s(vec2 o){ return safe(texture2D(t, vUv + o*px).rgb); }
      void main(){
        vec3 a = s(vec2(-1.0,-1.0)), b = s(vec2(1.0,-1.0)), c = s(vec2(-1.0,1.0)), d = s(vec2(1.0,1.0));
        float wa = 1.0/(1.0+luma(a)), wb = 1.0/(1.0+luma(b)), wc = 1.0/(1.0+luma(c)), wd = 1.0/(1.0+luma(d));
        vec3 m = (a*wa + b*wb + c*wc + d*wd)/(wa + wb + wc + wd);
        float l = luma(m), soft = clamp(l - thr + knee, 0.0, 2.0*knee); soft = soft*soft/(4.0*knee + 1e-4);
        gl_FragColor = vec4(m*max(soft, l - thr)/max(l, 1e-4), 1.0);
      }`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: look.threshold ?? 1.3 }, knee: { value: 0.6 } });

    this.mDown = mat(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(t, vUv).rgb*4.0;
        c += texture2D(t, vUv + px*vec2(-1.0,-1.0)).rgb + texture2D(t, vUv + px*vec2(1.0,-1.0)).rgb
           + texture2D(t, vUv + px*vec2(-1.0,1.0)).rgb + texture2D(t, vUv + px*vec2(1.0,1.0)).rgb;
        gl_FragColor = vec4(c*0.125, 1.0);
      }`, { t: { value: null }, px: { value: new THREE.Vector2() } });

    this.mUp = mat(`uniform sampler2D t; uniform vec2 px; uniform float gain; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(t, vUv + px*vec2(-2.0,0.0)).rgb + texture2D(t, vUv + px*vec2(2.0,0.0)).rgb
               + texture2D(t, vUv + px*vec2(0.0,-2.0)).rgb + texture2D(t, vUv + px*vec2(0.0,2.0)).rgb;
        c += (texture2D(t, vUv + px*vec2(-1.0,1.0)).rgb + texture2D(t, vUv + px*vec2(1.0,1.0)).rgb
            + texture2D(t, vUv + px*vec2(-1.0,-1.0)).rgb + texture2D(t, vUv + px*vec2(1.0,-1.0)).rgb)*2.0;
        gl_FragColor = vec4(c*(gain/12.0), 1.0);
      }`, { t: { value: null }, px: { value: new THREE.Vector2() }, gain: { value: 1.0 } },
      { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });

    this.mFinal = mat(`uniform sampler2D tScene, tBloom; uniform float uBloom, uContrast, uSat, uVig, uGrain, uTime, uKeepCap; uniform vec2 uPx, uKeep[4]; uniform bool uKeepOn;
      varying vec2 vUv; ${LUMA} ${SAFE}
      #include <tonemapping_pars_fragment>
      vec3 fetch(vec2 uv){ return safe(texture2D(tScene, uv).rgb); }
      #ifdef FXAA
      vec3 T(vec3 c){ return c/(1.0 + luma(c)); }
      vec3 antialiased(vec2 uv){
        vec3 cM = T(fetch(uv)), cNW = T(fetch(uv + uPx*vec2(-0.5,-0.5))), cNE = T(fetch(uv + uPx*vec2(0.5,-0.5))),
             cSW = T(fetch(uv + uPx*vec2(-0.5,0.5))), cSE = T(fetch(uv + uPx*vec2(0.5,0.5)));
        float lM = luma(cM), lNW = luma(cNW), lNE = luma(cNE), lSW = luma(cSW), lSE = luma(cSE);
        float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
        vec3 r = cM;
        if (lMax - lMin > max(0.02, lMax*0.125)) {
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
          float rcp = 1.0/(min(abs(dir.x), abs(dir.y)) + max((lNW + lNE + lSW + lSE)*0.03125, 1.0/128.0));
          dir = clamp(dir*rcp, -8.0, 8.0)*uPx;
          vec3 a = 0.5*(T(fetch(uv + dir*(1.0/3.0 - 0.5))) + T(fetch(uv + dir*(2.0/3.0 - 0.5))));
          vec3 b = a*0.5 + 0.25*(T(fetch(uv - dir*0.5)) + T(fetch(uv + dir*0.5)));
          float lB = luma(b); r = (lB < lMin || lB > lMax) ? a : b;
        }
        return r/max(1.0 - luma(r), 1e-3);
      }
      #else
      vec3 antialiased(vec2 uv){ return fetch(uv); }
      #endif
      ${effects?.pars ?? ''}
      bool kept(vec2 p){
        float s = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 a = uKeep[i], e = uKeep[(i + 1) - 4*((i + 1)/4)] - a; float z = e.x*(p.y - a.y) - e.y*(p.x - a.x);
          if (z*s < 0.0) return false;
          if (z != 0.0) s = z;
        }
        return true;
      }
      void main(){
        vec3 c = antialiased(vUv), bl = texture2D(tBloom, vUv).rgb, base = c;
        ${effects?.compose ?? 'c += bl*uBloom;'}
        if (uKeepOn && kept(vUv)) { vec3 add = c - base; float a = luma(add); if (a > uKeepCap) c = base + add*(uKeepCap/a); }
        vec2 q = (vUv - 0.5)*vec2(1.0, 0.82); c *= mix(1.0 - uVig, 1.0, smoothstep(0.84, 0.2, length(q)));
        float n = fract(sin(dot(gl_FragCoord.xy + mod(uTime, 10.0)*vec2(61.3, 47.9), vec2(12.9898, 78.233)))*43758.5453) - 0.5;
        c = max(c + n*uGrain*sqrt(c + 0.004), 0.0);
        c = 0.18*pow(max(c/0.18, 1e-6), vec3(uContrast));
        c = max(mix(vec3(luma(c)), c, uSat), 0.0);
        c = AgXToneMapping(c);
        gl_FragColor = linearToOutputTexel(vec4(c, 1.0));
        gl_FragColor.rgb += n/255.0;
      }`, { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: look.bloom ?? 0.0375 }, uContrast: { value: look.contrast ?? 1.3 },
        uSat: { value: look.saturation ?? 1.08 }, uPx: { value: new THREE.Vector2() }, uVig: { value: look.vignette ?? 0.42 }, uGrain: { value: look.grain ?? 0.045 }, uTime: { value: 0 },
        uKeepOn: { value: false }, uKeepCap: { value: look.keep ?? 0.02 }, uKeep: { value: Array.from({ length: 4 }, () => new THREE.Vector2()) },
        toneMappingExposure: { value: look.exposure ?? 0.9 }, ...effects?.uniforms });
  }

  _makeScene() {
    const rt = new THREE.WebGLRenderTarget(4, 4, { ...this.fmt, samples: this.msaa, depthBuffer: true, stencilBuffer: false, resolveDepthBuffer: false,
      ...(this.sceneDepth && !this.msaa && { depthTexture: new THREE.DepthTexture(4, 4) }) });
    rt.texture.generateMipmaps = false;
    return rt;
  }

  setKeep(area: Float32Array | null) {
    const u = this.mFinal.uniforms; u.uKeepOn.value = !!area;
    if (area) (u.uKeep.value as THREE.Vector2[]).forEach((v, i) => v.set(area[i * 2], area[i * 2 + 1]));
  }

  setExposure(v: number) { this.mFinal.uniforms.toneMappingExposure.value = v; }

  setMSAA(samples: number) {
    if (samples === this.msaa) return;
    const { width, height } = this.scene; this.scene.dispose(); this.msaa = samples; this.scene = this._makeScene(); this.scene.setSize(width, height);
  }

  setSceneDepth(on: boolean) {
    if (on === this.sceneDepth) return;
    this.sceneDepth = on;
    if (this.msaa) return;
    const { width, height } = this.scene; this.scene.dispose(); this.scene = this._makeScene(); this.scene.setSize(width, height);
  }

  setDefines(next: Record<string, boolean>) {
    const all = { ...this.defines, ...next };
    if (Object.keys(all).every((k) => !!this.defines[k] === !!all[k])) return;
    this.defines = all;
    this.mFinal.defines = Object.fromEntries(Object.keys(all).filter((k) => all[k]).sort().map((k) => [k, 1]));
    this.mFinal.needsUpdate = true;
  }

  setFXAA(on: boolean) { this.setDefines({ FXAA: on }); this.fxaa = on; }

  async precompile(variants: Record<string, boolean>[]) {
    const scene = new THREE.Scene();
    for (const v of variants) {
      const all = { ...this.defines, ...v }, on = Object.keys(all).filter((k) => all[k]).sort(), key = on.join(',');
      if (this.warm.has(key)) continue;
      const m = this.mFinal.clone(); m.defines = Object.fromEntries(on.map((k) => [k, 1]));
      this.warm.set(key, m);
      const q = new THREE.Mesh(this.quad.geometry, m); q.frustumCulled = false; scene.add(q);
    }
    if (!scene.children.length) return;
    const was = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(null);
    const done = this.renderer.compileAsync(scene, this.cam);
    this.renderer.setRenderTarget(was);
    await done;
  }

  setSize(w: number, h: number) {
    w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
    if (w === this.scene.width && h === this.scene.height) return;
    this.scene.setSize(w, h);
    for (let i = 0; i < this.levels; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.bloom[i].setSize(w, h); }
  }

  _pass(material: THREE.Material, target: THREE.WebGLRenderTarget | null) { this.quad.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.quad, this.cam); }

  render(time: number, skipBloom = false) {
    const r = this.renderer, b = this.bloom, autoClear = r.autoClear; r.autoClear = false;
    if (!skipBloom) {
    this.mPre.uniforms.t.value = this.scene.texture; this.mPre.uniforms.px.value.set(1 / this.scene.width, 1 / this.scene.height);
    this._pass(this.mPre, b[0]);
    for (let i = 1; i < this.levels; i++) {
      this.mDown.uniforms.t.value = b[i - 1].texture; this.mDown.uniforms.px.value.set(1 / b[i - 1].width, 1 / b[i - 1].height);
      this._pass(this.mDown, b[i]);
    }
    this.effects?.bloom(this);
    for (let i = this.levels - 1; i > 0; i--) {
      this.mUp.uniforms.t.value = b[i].texture; this.mUp.uniforms.px.value.set(0.5 / b[i].width, 0.5 / b[i].height);
      this._pass(this.mUp, b[i - 1]);
    }
    }
    this.effects?.final(this);
    const u = this.mFinal.uniforms; u.tScene.value = this.scene.texture; u.tBloom.value = b[0].texture; u.uTime.value = time;
    u.uPx.value.set(1 / this.scene.width, 1 / this.scene.height);
    this._pass(this.mFinal, null);
    r.autoClear = autoClear;
  }

  dispose() { this.scene.dispose(); this.bloom.forEach((t) => t.dispose()); for (const m of this.warm.values()) m.dispose(); this.warm.clear(); }
}

export { Governor } from './governor.ts';
