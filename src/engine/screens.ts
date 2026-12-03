// The wall screens: Canvas 2D drawings of their words from content.json, shown as emissive panels.
import * as THREE from 'three';
import { VERT, VERT_CLIP, DIST, uMirror } from './kit/index.ts';
import { MONO, SANS, canvas2d, ellipsize, spacing, wrap } from './kit/canvas.ts';
import { live, fill, counter } from '../content/live.js';
import { Recorder, type Rect } from './kit/dirty.ts';

export type ScreenRow = [string, string, string?];

export interface ScreenVolume {
  title: string;
  date: string;
  minutes: number;
}

export interface ScreenCard {
  layout: string;
  title: string;
  tag?: string;
  rev?: number;
  figure?: string | number;
  captions: string[];
  label: string;
  clock: string;
  rows: ScreenRow[];
  status: string;
  items: [string, string][];
  count: string;
  note: string;
  line?: string;
  head: string[];
  people: [string, string, string][];
  states: string[];
  bars: [string, string | number, string][];
  volumes: ScreenVolume[];
  selected: number;
  called: string;
  empty: string;
  name: string;
  meta: string;
  text?: string;
  cta?: string;
  no?: string | number;
  lines: [string, string];
}

export interface ScreenSet {
  footer: string;
  tag?: string;
  inspect?: boolean;
  list: ScreenCard[];
}

export interface Screens {
  materials: THREE.ShaderMaterial[];
  update(): void;
  dispose(): void;
}

type Values = Record<string, string | number>;
type Draw = (c: CanvasRenderingContext2D, s: ScreenCard, T: (str: string) => string, t: number, v: Values) => void;
type Figure = (c: CanvasRenderingContext2D, s: ScreenCard, t: number) => void;

interface Item {
  s: ScreenCard;
  ctx: CanvasRenderingContext2D;
  rt: THREE.WebGLRenderTarget;
  rec: Recorder;
  material: THREE.ShaderMaterial;
  last: string | null;
}

const W = 1024, H = 696, CYCLE = 7, FADE = 0.8;
const INK: Record<string, string> = { cy: '#6fdcff', amber: '#ffb057', faint: 'rgba(255,176,87,0.35)', dim: '#4d7f95', fg: '#d9f3ff', white: '#fff' };
const isAlign = (o: string): o is 'right' | 'center' => o === 'right' || o === 'center';

function put(c: CanvasRenderingContext2D, str: string, x: number, y: number, style: string) {
  const [weight, size, ink, ...opt] = style.split(' ');
  c.font = `${weight} ${size}px ${opt.includes('mono') ? MONO : SANS}`;
  c.fillStyle = INK[ink]; c.textAlign = opt.find(isAlign) || 'left';
  spacing(c, Number(opt.find((o) => /^s\d/.test(o))?.slice(1) || 0));
  c.fillText(str, x, y);
}
const rule = (c: CanvasRenderingContext2D, y: number, alpha = 0.12, h = 1) => { c.fillStyle = `rgba(111,220,255,${alpha})`; c.fillRect(48, y, 928, h); };
function rows(c: CanvasRenderingContext2D, y: number, step: number, list: ScreenRow[]) {
  list.forEach(([k, v, ink = 'fg'], i) => {
    put(c, k, 48, y + i * step, '500 22 dim s3'); put(c, v, 976, y + i * step, `500 30 ${ink} right s1`); rule(c, y + i * step + 26);
  });
}
function frame(c: CanvasRenderingContext2D, title: string, tag: string, footer: string) {
  c.globalAlpha = 1; c.fillStyle = '#020c14'; c.fillRect(0, 0, W, H);
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(40,120,160,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, W, H); c.fillStyle = INK.cy; c.fillRect(48, 44, 10, 34);
  put(c, title, 76, 62, '600 30 cy s6'); put(c, tag, 976, 62, '500 20 dim right s6'); rule(c, 100, 0.35, 2);
  put(c, footer, 48, 656, '500 18 dim s6');
}
const rnd = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const FIGURES: Record<string, Figure> = {
  ship(c, s) {
    c.strokeStyle = INK.cy; c.lineWidth = 2; c.beginPath();
    c.moveTo(70, 200); c.lineTo(150, 170); c.lineTo(150, 230); c.closePath(); c.moveTo(150, 200); c.lineTo(880, 200);
    for (const x of [330, 470, 610]) c.rect(x - 16, 140, 32, 120);
    c.moveTo(880, 150); c.quadraticCurveTo(960, 200, 880, 250); c.closePath();
    for (const x of [210, 250, 740, 790]) { c.moveTo(x, 186); c.lineTo(x, 214); }
    c.stroke();
    [[110, 262], [470, 292], [905, 282], [515, 180]].forEach(([x, y], i) => put(c, s.captions[i], x, y, '500 16 dim center s2'));
  },
  crossing(c, s, t) {
    for (let i = 0; i < 90; i++) {
      const r = rnd(i, 3), d = r > 0.85 ? 3 : 2;
      c.fillStyle = `rgba(190,225,255,${0.15 + r * 0.5})`; c.fillRect(48 + rnd(i, 1) * 928, 120 + rnd(i, 2) * 300, d, d);
    }
    const x0 = 130, x1 = 890, y = 270, xm = x0 + 26 + (Math.floor(t) % 2) * 2;
    const disc = (x: number, r: number, ink: string) => { c.fillStyle = ink; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    c.lineWidth = 2; c.strokeStyle = 'rgba(111,220,255,0.6)'; c.setLineDash([6, 10]); c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke();
    c.setLineDash([]); disc(x0, 13, '#ffe7b0'); disc(x1, 9, '#ff8d6b'); c.strokeStyle = INK.amber; c.beginPath(); c.arc(x1, y, 20, 0, 7); c.stroke();
    c.fillStyle = INK.white; c.beginPath(); c.moveTo(xm + 14, y); c.lineTo(xm, y - 7); c.lineTo(xm, y + 7); c.fill();
    put(c, s.captions[0], x0, y + 48, '500 22 fg center s4'); put(c, s.captions[1], x0, y + 76, '500 17 dim center s4');
    put(c, s.captions[2], x1 - 60, y + 48, '500 22 fg center s4'); put(c, s.captions[3], x1 - 60, y + 76, '500 17 dim center s4');
  },
};

const LAYOUTS: Record<string, Draw> = {
  board(c, s, T, t) {
    put(c, s.label, 48, 150, '500 22 dim'); put(c, T(s.clock), 40, 250, '300 150 amber mono'); rows(c, 372, 60, s.rows);
    put(c, s.status, 84, 558, `600 30 ${Math.floor(t) % 2 ? 'faint' : 'amber'} s4`); c.fillRect(48, 548, 18, 18);
  },
  messages(c, s, T, t) {
    const p = t % CYCLE, [msg, from] = s.items[Math.floor(t / CYCLE) % s.items.length];
    let y = 152;
    c.globalAlpha = Math.max(0, Math.min(1, p / FADE, (CYCLE - p) / FADE)); put(c, '', 0, 0, '300 62 fg');
    for (const line of wrap(c, msg, 900)) { y += 78; c.fillText(line, 48, y); }
    put(c, '— ' + from, 48, y + 84, '600 26 amber s6'); c.globalAlpha = 1;
    put(c, s.label, 48, 548, '500 22 dim'); put(c, T(s.count), 48, 596, '300 44 cy mono'); put(c, s.note, 976, 596, '500 22 dim right');
  },
  rows(c, s, T, t) {
    FIGURES[s.figure ?? '']?.(c, s, t); rows(c, s.figure ? 440 : 170, s.figure ? 60 : 70, s.rows);
    if (s.line) put(c, s.line, 48, 556, '300 40 fg s1');
  },
  roster(c, s, T, t) {
    const now = Math.floor(t / 3) % s.people.length, X = [48, 430, 610, 976];
    s.head.forEach((h, i) => put(c, h, X[i], 132, `500 17 dim s3${i === 3 ? ' right' : ''}`));
    s.people.forEach(([name, from, role], i) => {
      const y = 178 + i * 58, state = Math.sign(i - now) + 1;
      if (i === now) { c.fillStyle = 'rgba(255,176,87,0.12)'; c.fillRect(36, y - 26, 952, 52); }
      put(c, name, 48, y, `400 28 ${i === now ? 'white' : 'fg'}`); put(c, from, 430, y, '500 20 dim s2'); put(c, role, 610, y, '500 20 dim s2');
      put(c, s.states[state], 976, y, `500 20 ${['cy', 'amber', 'dim'][state]} right s2`); rule(c, y + 28, 0.1);
    });
    put(c, T(s.count), 48, 610, '500 20 dim');
  },
  bars(c, s, T, t, v) {
    FIGURES[s.figure ?? '']?.(c, s, t);
    s.bars.forEach(([k, level, text], i) => {
      const y = 346 + i * 56, x = typeof level === 'string' ? Number(v[level]) / counter(level).max : level;
      put(c, k, 48, y, '500 20 dim s3'); c.fillStyle = 'rgba(111,220,255,0.14)'; c.fillRect(360, y - 7, 440, 14);
      c.fillStyle = INK[x < 1 ? 'amber' : 'cy']; c.fillRect(360, y - 7, 440 * x, 14); put(c, T(text), 976, y, '500 24 fg right');
    });
  },
  catalogue(c, s) {
    const step = Math.min(104, 520 / Math.max(1, s.volumes.length)); put(c, '', 0, 0, '400 34 fg');
    s.volumes.forEach((v, i) => {
      const y = 158 + i * step, on = i === s.selected;
      if (on) { c.fillStyle = 'rgba(255,176,87,0.13)'; c.fillRect(36, y - 34, 952, step - 10); c.fillStyle = INK.amber; c.fillRect(36, y - 34, 5, step - 10); }
      c.font = `400 34px ${SANS}`; put(c, ellipsize(c, v.title, on ? 700 : 910), 60, y, `400 34 ${on ? 'white' : 'fg'}`);
      put(c, `${v.date}  ·  ${v.minutes} MIN`.toUpperCase(), 60, y + 38, '500 18 dim s4'); if (on) put(c, s.called, 970, y, '600 20 amber right s4');
    });
    if (!s.volumes.length) put(c, s.empty, 48, 300, '300 40 dim');
  },
  card(c, s) {
    const wrapIn = (str: string, font: string, width = 928) => { c.font = font; spacing(c, 0); return wrap(c, str, width); };
    const most = s.figure ? 2 : 3; let y = 168, size = 70, name: string[];
    if (s.figure) { put(c, String(s.figure), 42, 196, '200 124 amber'); y = 312; }
    do { size -= 6; name = wrapIn(s.name, `300 ${size}px ${SANS}`); } while (name.length > most && size > 34);
    for (const l of name.slice(0, most)) { put(c, l, 48, y, `300 ${size} fg`); y += size * 1.14; }
    y += 6; put(c, wrapIn(s.meta, `500 20px ${SANS}`, 760)[0], 48, y, '500 20 dim s3'); rule(c, y + 34, 0.3); y += 76;
    const text = wrapIn(s.text ?? '', `300 28px ${SANS}`), room = Math.max(1, Math.floor(((s.cta ? 578 : 628) - y) / 40) + 1);
    text.slice(0, room).forEach((l, i) => put(c, i === room - 1 && text.length > room ? l.replace(/.{0,3}$/, '…') : l, 48, y + i * 40, `300 28 ${i ? 'dim' : 'fg'}`));
    if (s.cta) put(c, s.cta, 48, 612, '600 22 cy s4');
  },
  placard(c, s) {
    const y = s.no ? 340 : 200;
    if (s.no) put(c, String(s.no), 44, 210, '200 150 amber');
    put(c, s.name, 48, y, '300 64 fg'); put(c, s.meta, 48, y + 60, '500 22 dim s4'); rule(c, y + 100, 0.3);
    put(c, s.lines[0], 48, y + 150, '300 30 fg'); put(c, s.lines[1], 48, y + 200, '300 30 dim');
    if (s.cta) put(c, s.cta, 48, 606, '600 22 cy s4');
  },
};
const EVERY: Record<string, number> = { board: 1, roster: 3, bars: 2 };

const stage = new THREE.CanvasTexture(); stage.flipY = false; stage.generateMipmaps = false; stage.minFilter = stage.magFilter = THREE.NearestFilter;
const decode = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { t: { value: stage } }, depthTest: false, depthWrite: false,
  vertexShader: VERT_CLIP,
  fragmentShader: `uniform sampler2D t; varying vec2 vUv;
    void main(){ vec3 c = texture2D(t, vUv).rgb; gl_FragColor = vec4(mix(c/12.92, pow((c + 0.055)/1.055, vec3(2.4)), step(0.04045, c)), 1.0); }`,
}));
decode.frustumCulled = false;
const decodeCam = new THREE.Camera();

export function createScreens({ footer, tag = '', list }: ScreenSet, renderer: THREE.WebGLRenderer, anisotropy: number, gain = 0.9): Screens {
  const items = list.map((s): Item => {
    const ctx = canvas2d(W, H), cv = ctx.canvas;
    const rt = new THREE.WebGLRenderTarget(W, H, { colorSpace: THREE.SRGBColorSpace, anisotropy, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const tex = rt.texture; tex.userData.canvas = cv;
    ctx.textBaseline = 'middle';
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uMirror, uGain: { value: gain } }, vertexShader: VERT, side: THREE.DoubleSide,
      fragmentShader: `uniform sampler2D map; uniform float uMirror, uGain; varying vec2 vUv; varying vec3 vW;
        void main(){
          vec3 c = texture2D(map, vUv).rgb;
          c *= 0.9 + 0.1*sin(vUv.y*${H}.0*3.14159);
          c += vec3(0.004, 0.012, 0.02);
          gl_FragColor = vec4(c*uGain, 1.0); ${DIST}
        }`,
    });
    return { s, ctx, rt, rec: new Recorder(ctx, W, H), material, last: null };
  });
  const gl = renderer.getContext() as WebGL2RenderingContext;
  function part(it: Item, r: Rect) {
    const tex: unknown = Reflect.get(renderer.properties.get(stage) as object, '__webglTexture');
    if (!(tex instanceof WebGLTexture) || stage.version === 0) return false;
    renderer.state.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, W); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, it.ctx.canvas);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    it.rt.scissor.set(r.x, r.y, r.w, r.h); it.rt.scissorTest = true;
    renderer.setRenderTarget(it.rt); renderer.render(decode, decodeCam);
    it.rt.scissorTest = false;
    return true;
  }
  function update() {
    const t = performance.now() / 1000, v = live(t), fading = Math.min(t % CYCLE, CYCLE - (t % CYCLE)) < FADE;
    for (const it of items) {
      const { s } = it, every = s.layout === 'messages' ? (fading ? 0.1 : 1) : s.figure === 'crossing' ? 1 : EVERY[s.layout];
      const key = `${every ? Math.floor(t / every) : 0}/${s.rev ?? 0}`;
      if (key === it.last) continue;
      it.last = key; frame(it.rec.c, s.title, s.tag ?? tag, footer); LAYOUTS[s.layout](it.rec.c, s, (str) => fill(str, v), t, v);
      const r = it.rec.take();
      if (!r) continue;
      if (r.w * r.h < W * H && part(it, r)) continue;
      stage.image = it.ctx.canvas; stage.needsUpdate = true; renderer.setRenderTarget(it.rt); renderer.render(decode, decodeCam);
    }
  }
  update();
  return { materials: items.map((it) => it.material), update, dispose: () => items.forEach((it) => it.rt.dispose()) };
}
