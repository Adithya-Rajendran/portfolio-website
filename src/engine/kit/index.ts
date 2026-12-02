// Shared pieces: URL switches, shared uniforms, GLSL snippets and the small builders every effect uses.
import * as THREE from 'three';

import { params } from '../dev.js';
import { SANS_LABEL, canvas2d, canvasTexture, spacing } from './canvas.ts';
import { smooth01 } from './motion.ts';
export const Q = params();
export const SKIP = new Set((Q.get('skip') || '').split(','));
export const num = (k: string, d: number): number => (Q.has(k) && !Number.isNaN(parseFloat(Q.get(k) ?? '')) ? parseFloat(Q.get(k) ?? '') : d);
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const B = (v: ArrayLike<number>) => V(v[0], v[2], -v[1]);

export const uTime = { value: 0 }, uPx = { value: 1000 }, uMirror = { value: 0 };

export const VERT = `varying vec2 vUv; varying vec3 vW;
  void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
export const VERT_UV = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
export const VERT_CLIP = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const VERT_XZ = `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
export const CY = 'vec3(0.2, 0.78, 1.0)', GOLD = 'vec3(1.0, 0.6, 0.2)';
export let DSCALE = 1, DIST = '';
export function setDistanceScale(k: number) { DSCALE = k; DIST = `gl_FragColor.a = uMirror > 0.5 ? distance(vW, cameraPosition)*${k.toFixed(2)} : 1.0;`; }

export const ADD: THREE.MaterialParameters = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
export const GLOW: THREE.MaterialParameters = { transparent: true, depthWrite: false, ...ADD };
export const cy = (k = 1) => new THREE.Color(0.2 * k, 0.78 * k, k), gold = (k = 1) => new THREE.Color(k, 0.6 * k, 0.2 * k);
export const lineMat = (color: THREE.ColorRepresentation, opacity = 1) => new THREE.LineBasicMaterial({ color, opacity, ...GLOW });
export const glow = (color: THREE.ColorRepresentation) => new THREE.MeshBasicMaterial({ color, ...GLOW });
export const glsl = (fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ ...GLOW, vertexShader: VERT_UV, fragmentShader, uniforms, ...extra });

export function cloud<M extends THREE.Material>(position: ArrayLike<number>, material: M, attrs: Record<string, ArrayLike<number>> = {}): THREE.Points<THREE.BufferGeometry, M> {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 1));
  const p = new THREE.Points(g, material); p.frustumCulled = false; return p;
}

function sprite(w: number, h: number, anchor: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = canvas2d(w, h);
  c.textBaseline = 'middle'; spacing(c, 5);
  draw(c);
  const tex = canvasTexture(c.canvas, { srgb: true });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5), ...GLOW }));
  s.center.set(anchor, 0.5); return s;
}
export function label([first, second]: readonly (string | number)[], color = '#bfefff', width = 0.78) {
  const title = String(first), sub = String(second);
  const s = sprite(512, 128, 0, (c) => {
    c.fillStyle = color; c.font = `600 40px ${SANS_LABEL}`; c.fillText(title, 14, 44);
    c.globalAlpha = 0.8; c.fillRect(14, 74, Math.min(484, c.measureText(title).width), 2);
    c.globalAlpha = 0.75; c.font = `500 24px ${SANS_LABEL}`; c.fillText(sub, 14, 100);
  });
  s.scale.set(width, width / 4, 1); return s;
}
export function sheet({ title, rows, accent = -1 }: { title: string; rows: readonly (readonly string[])[]; accent?: number }, color = '#bfefff', width = 1.15, pane = 0) {
  const h = 74 + rows.length * 45, m = pane ? 24 : 0, W = 512 + 2 * m, H = h + 2 * m;
  const s = sprite(W, H, (W - m) / W, (c) => {
    if (pane) {
      const n = 5, a = 1 - (1 - pane) ** (1 / n); c.fillStyle = `rgba(3, 10, 18, ${a})`;
      for (let k = 0; k < n; k++) c.fillRect(k * 2, k * 2, W - k * 4, H - k * 4);
      c.strokeStyle = color; c.globalAlpha = 0.22; c.lineWidth = 1; c.strokeRect(9.5, 9.5, W - 19, H - 19); c.globalAlpha = 1;
      c.translate(m, m);
    }
    c.fillStyle = color; c.font = `600 30px ${SANS_LABEL}`; c.fillText(title, 16, 30); c.fillRect(16, 54, 480, 2);
    rows.forEach(([k, v], i) => {
      const y = 96 + i * 45;
      c.fillStyle = color; c.globalAlpha = 0.6; c.textAlign = 'left'; c.font = `500 20px ${SANS_LABEL}`; c.fillText(k, 16, y);
      const room = 480 - c.measureText(k).width - 18; let px = 24;
      c.font = `500 ${px}px ${SANS_LABEL}`; while (px > 15 && c.measureText(v).width > room) c.font = `500 ${--px}px ${SANS_LABEL}`;
      c.globalAlpha = 0.25; c.fillRect(16, y + 22, 480, 1);
      c.globalAlpha = 1; c.textAlign = 'right'; c.fillStyle = i === accent ? '#ffd9a8' : color; c.fillText(v, 496, y);
    });
  });
  if (pane) Object.assign(s.material, { blendDst: THREE.OneMinusSrcAlphaFactor });
  s.material.depthTest = false; s.renderOrder = 10; s.userData.pane = pane;
  const size: [number, number] = [width * W / 512, width * H / 512];
  s.userData.size = size; s.scale.set(size[0], size[1], 1); return s;
}

export const spring = (rate: number) => ({ x: 0, to: 0, step() { this.x += (this.to - this.x) * rate; return smooth01(this.x); } });

const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;
const isTexture = (v: unknown): v is THREE.Texture => isObject(v) && 'isTexture' in v && !!v.isTexture;
const canDispose = (v: unknown): v is { dispose(): void } => isObject(v) && 'dispose' in v && typeof v.dispose === 'function';
const field = (v: object, key: string): unknown => (key in v ? Reflect.get(v, key) : undefined);

function close(image: unknown) {
  if (isObject(image) && 'close' in image && typeof image.close === 'function') image.close();
}

export function dispose(scene: THREE.Object3D, retire: (material: THREE.Material) => void = (material) => material.dispose()) {
  scene.traverse((o) => {
    const geometry = field(o, 'geometry'), material = field(o, 'material');
    if (canDispose(geometry)) geometry.dispose();
    const materials: unknown[] = Array.isArray(material) ? material : material ? [material] : [];
    for (const m of materials) {
      if (!isObject(m)) continue;
      const uniforms = field(m, 'uniforms');
      const values = isObject(uniforms) ? Object.values(uniforms).map((u: unknown) => (isObject(u) ? field(u, 'value') : undefined)) : [];
      for (const t of [field(m, 'map'), ...values]) {
        if (isTexture(t) && !t.isRenderTargetTexture) { t.dispose(); close(t.image); }
      }
      if (m instanceof THREE.Material) retire(m);
      else if (canDispose(m)) m.dispose();
    }
  });
}
