// The Contact room's field of light, its links and its drone.
import * as THREE from 'three';
import { GLOW, VERT_UV, uTime, spring } from './kit/index.ts';
import { SANS, SANS_LABEL, canvas2d, canvasTexture, spacing, wrapWords } from './kit/canvas.ts';
import { reducedMotion, smoothstep } from './kit/motion.ts';
import { courier } from './room/courier.ts';
import type { Comms, CommsOptions } from './types-f4d.d.ts';

type Rect = [number, number, number, number];
type Align = 'left' | 'center' | 'right';
interface Layout {
  W: number; H: number; size: [number, number]; lift: number; drone: [number, number]; m: number;
  T: { top: number; kick: number; lede: number; ledeMax: number; body: number; btn: number; sub: number; gap: number; links: number };
}
interface Link { label: string; url: string; strong: boolean; sub: string }
type Uniforms = { tMap: { value: THREE.Texture | null }; uOpen: { value: number }; uStandby: { value: number }; uLife: { value: number }; uGain: { value: number }; uSize: { value: THREE.Vector2 } };

const INK = { fg: '#f4faff', soft: 'rgba(224,240,255,0.93)', line: 'rgba(150,215,255,0.62)', cy: '#9be6ff', warm: '#ffdcae',
  fill: 'rgba(143,227,255,0.15)', lit: 'rgba(143,227,255,0.3)' };
const DRONE_COL = '#8fd6ff';
const LAYOUT: { land: Layout; port: Layout } = {
  land: { W: 1600, H: 1000, size: [1.92, 1.2], lift: 0.14, drone: [1.3, 0.26], m: 80,
          T: { top: 104, kick: 28, lede: 66, ledeMax: 2, body: 40, btn: 46, sub: 28, gap: 28, links: 150 } },
  port: { W: 1000, H: 1400, size: [1.15, 1.61], lift: 0.3, drone: [0.3, 1.4], m: 60,
          T: { top: 96, kick: 32, lede: 60, ledeMax: 4, body: 42, btn: 48, sub: 30, gap: 20, links: 150 } },
};
const STANDBY = 0.62, REACH = 0.45, HALO = 0.16;
const still = reducedMotion();
const inside = ([x0, y0, x1, y1]: Rect, x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const UNFOLD = `float ox = smoothstep(0.0, 0.45, uOpen), oy = smoothstep(0.25, 1.0, uOpen);`;
const HUE = `vec3 hue(float h){ return clamp(abs(fract(h + vec3(0.0, 0.333, 0.667))*6.0 - 3.0) - 1.0, 0.0, 1.0); }
  vec3 tint(vec2 uv, float t){ return mix(vec3(0.55, 0.85, 1.0), hue(0.52 + 0.08*sin(t*0.2 + uv.x*3.0 + uv.y*2.0)), 0.35); }`;

function shade(uniforms: Uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, side: THREE.DoubleSide, uniforms, vertexShader: VERT_UV,
    blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    fragmentShader: `uniform float uOpen; varying vec2 vUv;
      void main(){ ${UNFOLD} vec2 q = abs(vUv - 0.5)*2.0; if (q.x > ox || q.y > oy) discard; gl_FragColor = vec4(vec3(0.25), 1.0); }`,
  });
}
function field(uniforms: Uniforms) {
  return new THREE.ShaderMaterial({
    ...GLOW, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, uniforms, vertexShader: VERT_UV,
    fragmentShader: `uniform sampler2D tMap; uniform float uOpen, uStandby, uLife, uGain; uniform vec2 uSize; varying vec2 vUv; ${HUE}
      void main(){
        ${UNFOLD}
        vec2 q = abs(vUv - 0.5)*2.0, d = (vec2(ox, oy) - q)*uSize*0.5;
        float e = min(d.x, d.y); if (e < 0.0) discard;
        float px = fwidth(e), rim = 1.0 - smoothstep(0.0, max(0.005, px*1.5), e), glow = exp(-e/0.035) + 0.35*exp(-e/0.16);
        float grain = 0.5 + 0.5*sin(vUv.x*uSize.x*9.0 + vUv.y*uSize.y*6.0 + uLife*0.7)*sin(vUv.y*uSize.y*13.0 - uLife*0.45);
        vec3 t = tint(vUv, uLife), c = vec3(0.004, 0.011, 0.018) + t*(0.006 + 0.005*grain + glow*0.05 + rim*0.85);
        vec4 ink = texture2D(tMap, vUv);
        vec3 ui = ink.rgb*ink.rgb/mix(1.0, ink.a, 0.6*uStandby);
        float k = smoothstep(0.0, 0.15, uOpen);
        gl_FragColor = vec4((c + ui*uGain)*k, (0.93 + 0.05*uStandby - 0.2*rim)*k);
      }`,
  });
}
function halo(uniforms: Uniforms) {
  return new THREE.ShaderMaterial({
    ...GLOW, side: THREE.DoubleSide, uniforms,
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: `uniform float uOpen, uLife; uniform vec2 uSize; varying vec2 vP; ${HUE}
      void main(){
        ${UNFOLD}
        vec2 d = abs(vP) - vec2(ox, oy)*uSize*0.5; float e = length(max(d, 0.0));
        if (max(d.x, d.y) <= 0.0) discard;
        gl_FragColor = vec4(tint(vP/uSize + 0.5, uLife)*(0.16*exp(-e/0.012) + 0.05*exp(-e/0.05))*smoothstep(0.0, 0.15, uOpen), 1.0);
      }`,
  });
}

export function createComms({ scene, center, facing, text, view }: CommsOptions): Comms {
  const root = new THREE.Group(); root.position.copy(center); root.lookAt(center.clone().add(facing)); scene.add(root);
  const web = (k: [string, string]) => { try { return /^https?:$/.test(new URL(k[1], location.href).protocol); } catch { return false; } };
  const kept = (text.links || []).filter(web).slice(0, 6);
  const c = canvas2d(), cv = c.canvas;
  let tex: THREE.CanvasTexture | null = null, shown: Layout | null = null, L = LAYOUT.land, T = L.T, W = 0, H = 0, cam: THREE.Camera | null = null, life = 0;
  const U: Uniforms = { tMap: { value: null }, uOpen: { value: 0 }, uStandby: { value: 1 }, uLife: { value: 0 }, uGain: { value: 2.8 }, uSize: { value: new THREE.Vector2(1, 1) } };
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(), shade(U)); dark.renderOrder = 0.4; root.add(dark);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(), field(U)); panel.renderOrder = 0.5; root.add(panel);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(), halo(U)); glow.renderOrder = 6; root.add(glow);
  const hit = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ visible: false })); root.add(hit);
  function layout() {
    const [vw, vh] = view(), next = LAYOUT[vw < vh * 0.9 ? 'port' : 'land']; if (next === shown) return false;
    shown = L = next; T = L.T; W = cv.width = L.W; H = cv.height = L.H; U.uSize.value.set(...L.size);
    tex?.dispose(); tex = canvasTexture(cv, { anisotropy: 8 }); tex.premultiplyAlpha = true; U.tMap.value = tex;
    for (const m of [dark, panel, hit, glow]) { m.geometry.dispose(); m.geometry = new THREE.PlaneGeometry(L.size[0] + (m === glow ? 2 * HALO : 0), L.size[1] + (m === glow ? 2 * HALO : 0)); }
    return true;
  }
  const dispatch = courier(root);
  const open = spring(0.07); let expanded = false;

  const seed = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.004, 8, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.2, 3.0), ...GLOW }));
  seed.position.y = -0.56; seed.rotation.x = Math.PI / 2; root.add(seed);

  const drone = new THREE.Group(); drone.position.z = -0.18; root.add(drone);
  const shape = (w: number, h: number, d: number) => { const g = new THREE.SphereGeometry(1, 40, 24); g.scale(w / 2, h / 2, d / 2); return g; };
  const body = new THREE.Mesh(shape(0.34, 0.16, 0.24), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.75, roughness: 0.22 }));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.006, 8, 64), new THREE.MeshStandardMaterial({ color: 0x20262c, metalness: 0.5, roughness: 0.4 }));
  band.rotation.x = Math.PI / 2; band.scale.set(1.0, 0.7, 1.0);
  const auraMat = new THREE.ShaderMaterial({ ...GLOW, side: THREE.BackSide, uniforms: { uCol: { value: new THREE.Color(DRONE_COL) }, uK: { value: 0.55 }, uTime },
    vertexShader: `varying vec3 vN, vV; void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uK, uTime; varying vec3 vN, vV;
      void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(uCol*uCol*f*uK*(0.9 + 0.1*sin(uTime*2.3)), 1.0); }` });
  const aura = new THREE.Mesh(shape(0.5, 0.3, 0.4), auraMat);
  drone.name = 'Link relay';
  const optic = new THREE.Mesh(new THREE.CircleGeometry(.043,16), new THREE.MeshBasicMaterial({ color: 0x99ddff }));
  optic.position.z = .12;
  drone.add(body, band, aura, optic);
  const sight = new THREE.Vector3(), home = new THREE.Vector3();

  const links = kept.map((k, i): Link => {
    const u = new URL(k[1], location.href);
    const host = u.origin === location.origin ? (u.pathname.match(/\.(\w+)$/)?.[1] ?? '').toUpperCase() : u.hostname.replace(/^www\./, '');
    const handle = k[0] === 'GitHub' && u.pathname.match(/^\/([\w-]+)\/?$/)?.[1];
    const sub = i === 0 && text.writeNote ? text.writeNote : handle ? '@' + handle : host;
    return { label: k[0], url: k[1], strong: i === 0, sub };
  });
  const zones = new Map<number, Rect>();
  let hover: number | null = null, ring: number | null = null;
  const redraw = () => { draw(); if (tex && (!expanded || !cv.isConnected)) tex.needsUpdate = true; };

  function font(weight: string | number, size: number, family = SANS, gap = 0) { c.font = `${weight} ${size}px ${family}`; spacing(c, gap); }
  const wrap = (str: string | undefined, width: number, most = 99) => { const ls = (str || '').split('\n').flatMap((para) => wrapWords(c, para.split(/(?<= )/), width, '')).map((l) => l.trim()).filter(Boolean); return ls.length > most ? [...ls.slice(0, most - 1), ls[most - 1].replace(/[\s,;:.]*\S*$/, '…')] : ls; };
  const caps = (str: string, x: number, y: number, size: number, ink: string, align: Align = 'left') => {
    font(600, size, SANS, size * 0.3); c.fillStyle = ink; c.textAlign = align; c.fillText(str.toUpperCase(), x + (align === 'left' ? 0 : size * (align === 'center' ? 0.15 : 0.3)), y); c.textAlign = 'left'; };
  const shrink = (str: string, width: number, size: number, least: number, set: (q: number) => void) => { for (set(size); c.measureText(str).width > width && size > least; set(size -= 2)); return size; };
  const rounded = (x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  function arrow(x: number, y: number, s: number, ink: string) {
    c.strokeStyle = ink; c.lineWidth = Math.max(3, s * 0.15); c.lineCap = c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x, y + s); c.lineTo(x + s, y); c.moveTo(x + s * 0.28, y); c.lineTo(x + s, y); c.lineTo(x + s, y + s * 0.72); c.stroke(); c.lineCap = 'butt'; c.lineJoin = 'miter';
  }
  function button(i: number, [x, y, w, h]: Rect, name: string, { sub = '', out = false, strong = false }: { sub?: string; out?: boolean; strong?: boolean } = {}) {
    const on = hover === i, ink = strong ? INK.warm : INK.cy, pad = Math.min(36, w * 0.09), s = T.btn, as = s * 0.46, room = w - 2 * pad - (out ? as + 18 : 0), mid = y + h / 2;
    rounded(x, y, w, h, 16); c.fillStyle = on ? INK.lit : INK.fill; c.fill(); c.lineWidth = on || strong ? 4 : 2.5; c.strokeStyle = on || strong ? ink : INK.line; c.stroke();
    if (ring === i) { rounded(x - 10, y - 10, w + 20, h + 20, 24); c.lineWidth = 5; c.strokeStyle = INK.warm; c.stroke(); }
    const z = shrink(name, room, s, 24, (q) => font(500, q)), base = sub ? mid + z * 0.04 : mid + z * 0.35;
    c.fillStyle = INK.fg; c.fillText(name, x + pad, base);
    if (sub) { shrink(sub, w - 2 * pad, T.sub, 16, (q) => font(400, q, SANS, 1)); c.fillStyle = INK.soft; c.fillText(sub, x + pad, base + T.sub * 1.55); }
    if (out) arrow(x + w - pad - as, base - z * 0.36 - as / 2, as, on ? INK.fg : ink);
    zones.set(i, [x, y, x + w, y + h]);
  }
  function header() {
    const { m } = L, right = W - m, y = T.top;
    caps(text.name || text.title, m, y, T.kick, INK.cy);
    const g = c.createLinearGradient(m, 0, right, 0); g.addColorStop(0, INK.line); g.addColorStop(1, 'rgba(150,215,255,0.12)'); c.fillStyle = g; c.fillRect(m, y + 28, right - m, 2);
    return y + 30;
  }
  function words(y0: number, y1: number) {
    const { m } = L, w = W - 2 * m, lead = [T.lede * 1.22, T.body * 1.44], gap = [T.body * 0.7, T.body], seek = (text.seeking || []).filter(Boolean);
    font(500, T.lede, SANS_LABEL); const lede = wrap(text.intro, w, T.ledeMax);
    font(600, T.kick, SANS, T.kick * 0.3); const kw = text.openTo && seek.length ? c.measureText(text.openTo.toUpperCase()).width + T.kick * 0.8 : 0;
    font(400, T.body); const one = seek.join('   ·   '), inline = c.measureText(one).width <= w - kw, sought = inline && one ? [one] : seek, over = kw && !inline ? T.kick * 1.9 : 0;
    let most = 6, more: string[], total: number;
    do { font(400, T.body); more = most ? wrap(text.invitation, w, most) : []; total = lede.length * lead[0] + (more.length ? gap[0] + more.length * lead[1] : 0) + (sought.length ? gap[1] + over + sought.length * lead[1] : 0); } while (total > y1 - y0 && most-- > 0);
    let top = y0 + Math.max(0, (y1 - y0 - total) / 2);
    font(500, T.lede, SANS_LABEL); c.fillStyle = INK.fg; for (const l of lede) { c.fillText(l, m, top + T.lede * 0.8); top += lead[0]; }
    if (more.length) top += gap[0];
    font(400, T.body); c.fillStyle = INK.soft; for (const l of more) { c.fillText(l, m, top + T.body * 0.8); top += lead[1]; }
    if (!sought.length) return;
    top += gap[1];
    if (kw && text.openTo) { caps(text.openTo, m, top + (inline ? T.body * 0.8 : T.kick), T.kick, INK.warm); top += over; }
    font(400, T.body); c.fillStyle = INK.fg; for (const l of sought) { c.fillText(l, m + (inline ? kw : 0), top + T.body * 0.8); top += lead[1]; }
  }
  const grid = (): [number, number] => { const n = links.length, cols = L === LAYOUT.land ? (n > 4 ? Math.ceil(n / 2) : n) : n > 2 ? 2 : 1; return [cols, Math.ceil(n / (cols || 1))]; };
  const tall = (h: number) => { const [, rows] = grid(); return rows ? rows * h + (rows - 1) * T.gap : 0; };
  function ways(y0: number, y1: number) {
    const { m } = L, [cols, rows] = grid(); if (!rows) return;
    if (links.length === 3 && L === LAYOUT.port) {
      const bh = (y1 - y0 - T.gap) / 2, bw = (W - 2 * m - T.gap) / 2;
      button(0, [m, y0, W - 2 * m, bh], links[0].label, { sub: links[0].sub, out: true, strong: links[0].strong });
      button(1, [m, y0 + bh + T.gap, bw, bh], links[1].label, { sub: links[1].sub, out: true, strong: links[1].strong });
      button(2, [m + bw + T.gap, y0 + bh + T.gap, bw, bh], links[2].label, { sub: links[2].sub, out: true, strong: links[2].strong });
      return;
    }
    const bw = (W - 2 * m - T.gap * (cols - 1)) / cols, bh = (y1 - y0 - T.gap * (rows - 1)) / rows;
    links.forEach((k, i) => button(i, [m + (i % cols) * (bw + T.gap), y0 + Math.floor(i / cols) * (bh + T.gap), bw, bh], k.label, { sub: k.sub, out: true, strong: k.strong }));
  }
  function draw() {
    const { m } = L, bottom = H - m;
    c.clearRect(0, 0, W, H); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; zones.clear();
    if (!expanded) return;
    const y = header(), top = bottom - tall(T.links);
    words(y + 24, top - 34);
    ways(top, bottom);
  }

  const _c = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), at = (v: THREE.Vector3, x: number, y: number, eye: THREE.Camera) => v.set((x / W - 0.5) * L.size[0], (0.5 - y / H) * L.size[1], 0).applyMatrix4(hit.matrixWorld).project(eye);
  function frame() {
    if (layout()) redraw();
    hit.position.y = L.lift;
    hit.scale.setScalar(1);
    hit.updateWorldMatrix(true, false);
    return { size: L.size, beside: L === LAYOUT.land };
  }
  layout(); redraw();
  return {
    root, hit, drone, mode: 'links',
    frame,
    setExpanded(on, camera) { expanded = on; cam = camera ?? cam; hover = ring = null; redraw(); },
    click(uv) {
      if (!expanded || open.x < 0.9) return null;
      const x = uv.x * W, y = (1 - uv.y) * H, i = [...zones].find(([, r]) => inside(r, x, y))?.[0];
      return i == null ? null : links[i].url;
    },
    cursor(uv) { const x = uv.x * W, y = (1 - uv.y) * H; return [...zones.values()].some((r) => inside(r, x, y)) ? 'pointer' : ''; },
    typing: () => false,
    expanded: () => expanded,
    links: () => links.map((k) => ({ label: k.label, note: k.sub, url: k.url })),
    field() {
      if (!expanded || !cam || open.x < .995) return null;
      at(_a, 0, 0, cam); at(_b, W, H, cam);
      return [cv, (1 + _a.x) * .5, (1 - _a.y) * .5, (_b.x - _a.x) * .5, (_a.y - _b.y) * .5];
    },
    linkRect(i) { const r = zones.get(i); if (!r || !expanded || !cam || open.x <= 0.9) return null; at(_a, r[0], r[1], cam); at(_b, r[2], r[3], cam); return [(Math.min(_a.x, _b.x) + 1) / 2, (1 - Math.max(_a.y, _b.y)) / 2, Math.abs(_b.x - _a.x) / 2, Math.abs(_b.y - _a.y) / 2]; },
    setLinkState(i, { hover: over, focusVisible }) {
      if (i === null) hover = ring = null;
      else { if (over) hover = i; else if (hover === i) hover = null; if (focusVisible) ring = i; else if (ring === i) ring = null; }
      redraw();
    },
    area(camera, out) {
      if (!expanded) return false;
      const ox = smoothstep(0, 0.45, U.uOpen.value), oy = smoothstep(0.25, 1, U.uOpen.value);
      if (ox <= 0 || oy <= 0) return false;
      panel.updateWorldMatrix(true, false);
      for (let i = 0; i < 4; i++) {
        _c.set((i === 0 || i === 3 ? -0.5 : 0.5) * ox * L.size[0], (i < 2 ? -0.5 : 0.5) * oy * L.size[1], 0).applyMatrix4(panel.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        if (_c.z >= 0) return false;
        _c.applyMatrix4(camera.projectionMatrix);
        out[i * 2] = _c.x * 0.5 + 0.5; out[i * 2 + 1] = _c.y * 0.5 + 0.5;
      }
      return true;
    },
    setEnv(env) { for (const m of [body.material, band.material]) { m.envMap = env; m.needsUpdate = true; } },
    update(t, dt) {
      if (layout()) redraw();
      open.to = expanded ? 1 : STANDBY;
      if (still) { t = 0; open.x = open.to; }
      U.uOpen.value = open.step(dt);
      const near = THREE.MathUtils.clamp((open.x - STANDBY) / (1 - STANDBY), 0, 1);
      dispatch(t, expanded ? 1 - smoothstep(0, .64, near) : 1);
      for (const m of [dark, panel, glow, drone]) m.visible = expanded;
      U.uStandby.value = 1 - near;
      if (!still) life += dt * (1 - near); U.uLife.value = life;
      U.uGain.value = expanded && cv.isConnected ? 0 : 2.8 + (1 - near) * (0.3 + (still ? 0 : 0.25 * Math.sin(life * 1.1)));
      const k = 1 + REACH * (1 - near);
      for (const m of [dark, panel, hit, glow]) { m.scale.setScalar(k); m.position.y = L.lift * k; } hit.updateMatrixWorld();
      seed.scale.setScalar(1 - 0.5 * open.x); seed.rotation.z = t * 0.4;
      if (expanded) {
        const box = zones.get(ring ?? hover ?? -1);
        const tx = box ? (box[0] + box[2]) / (2*W) - .5 : 0;
        const ty = box ? .5 - (box[1] + box[3]) / (2*H) : .15;
        const land = L === LAYOUT.land;
        const x = land ? L.drone[0] : box ? tx*L.size[0] : L.drone[0];
        const y = land && box ? L.lift + ty*L.size[1] : L.drone[1];
        const fade = still || near < .07 ? 1 : 1 - Math.exp(-12*dt);
        drone.position.lerp(home.set(x*k,y*k,-.18),fade);
        sight.set(tx*L.size[0]*k,(L.lift + ty*L.size[1])*k,.13).sub(drone.position);
        drone.rotation.order = 'YXZ';
        drone.rotation.y += (Math.atan2(sight.x,sight.z) - drone.rotation.y) * fade;
        drone.rotation.x += (-Math.atan2(sight.y,Math.hypot(sight.x,sight.z)) - drone.rotation.x) * fade;
        optic.material.color.setHex(box ? 0xffac57 : 0x99ddff);
        auraMat.uniforms.uK.value = box ? .7 : .35;
      }
    },
    dispose() { tex?.dispose(); },
  };
}
