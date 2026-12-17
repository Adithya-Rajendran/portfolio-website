// The Library's drone, its cradle and the book that it brings to the reader.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLOW, V, glow } from './kit/index.ts';
import { SANS_LABEL as SANS, SERIF, canvas2d, canvasTexture, ellipsize, spacing, wrap } from './kit/canvas.ts';
import { reducedMotion, smooth01 } from './kit/motion.ts';
import { approach, route, sample, speed } from './courier.ts';
import { stampBinding } from './library.ts';
import type { Book, Drone, DroneOptions } from './types-f4d.d.ts';

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
type Settle = { x: number; to: number; step(dt: number): number };
type Leg = { p: THREE.Vector3; slot?: THREE.Vector3; done?: () => void; wait: number; lower: boolean };
type Flight = Leg & { course: ReturnType<typeof route>; k: number; hold: number };

const AT_SHELF = .32, TRAY = 11, LEAF = 7.5, CLOSE = 16;
const settle = (rate: number, close = rate): Settle => ({ x: 0, to: 0, step(dt) { this.x += (this.to - this.x) * (1 - Math.exp(-(this.to ? rate : close) * dt)); return smooth01(this.x); } });
const TAU = 6.2832, PI = Math.PI, turnTo = (a: number, b: number) => ((b - a + PI) % TAU + TAU) % TAU - PI;
const std = (color: THREE.ColorRepresentation, metalness: number, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
const LEATHER = [[0.3, 0.05, 0.04], [0.04, 0.1, 0.2], [0.07, 0.17, 0.1], [0.33, 0.15, 0.04], [0.16, 0.07, 0.13], [0.1, 0.1, 0.11]];

function canvasTex(w: number, h: number, draw: Draw) {
  const c = canvas2d(w, h); draw(c, w, h);
  return canvasTexture(c.canvas, { srgb: true, anisotropy: 8 });
}
const INK = '#2a1c12', RULE = '#8a5a22';
function paper(c: CanvasRenderingContext2D, w: number, h: number, gutter: number) {
  c.fillStyle = '#e9dfc8'; c.fillRect(0, 0, w, h);
  const g = c.createLinearGradient(gutter < 0 ? 0 : w, 0, gutter < 0 ? w * 0.22 : w * 0.78, 0); g.addColorStop(0, 'rgba(60,40,20,0.45)'); g.addColorStop(1, 'rgba(60,40,20,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = RULE; c.lineWidth = 2; c.strokeRect(54, 54, w - 108, h - 108); c.textBaseline = 'alphabetic';
}
function lines(c: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const out = wrap(c, text, width); return out.length > max ? [...out.slice(0, max - 1), ellipsize(c, out.slice(max - 1).join(' '), width)] : out;
}
const leftPage = (v: Book) => canvasTex(768, 1064, (c, w, h) => {
  paper(c, w, h, 1); c.fillStyle = RULE; c.font = `600 28px ${SANS}`; spacing(c, 6); c.fillText(`${v.date}  ·  ${v.minutes} min`.toUpperCase(), 96, 160); spacing(c, 0);
  let size = 96, t: string[]; do { c.font = `400 ${size}px ${SERIF}`; t = lines(c, v.title, w - 190, 9); } while (t.length > 4 && (size -= 10) >= 56);
  c.fillStyle = INK; let y = 190 + size; for (const l of t.slice(0, 5)) { c.fillText(l, 96, y); y += size * 1.12; }
  c.fillStyle = RULE; c.fillRect(96, y - size * 0.55, 120, 3); c.fillStyle = INK; c.font = `italic 400 38px ${SERIF}`; y += 34;
  for (const l of lines(c, v.description, w - 190, Math.max(2, Math.floor((h - 190 - y) / 52)))) { c.fillText(l, 96, y); y += 52; }
  c.font = `400 30px ${SERIF}`; c.textAlign = 'center'; c.fillStyle = RULE; c.fillText('❦', w / 2, h - 110);
});
const rightPage = (v: Book) => canvasTex(768, 1064, (c, w, h) => {
  paper(c, w, h, -1); c.fillStyle = RULE; c.font = `600 34px ${SANS}`; spacing(c, 8); c.fillText('INDEX', 96, 160); spacing(c, 0);
  const parts = v.sections.filter((x) => x.level === 2), n = Math.min(parts.length, 9), step = Math.min(92, 700 / Math.max(n, 1));
  parts.slice(0, n).forEach((x, i) => {
    const y = 250 + i * step; c.fillStyle = INK; c.font = `400 ${step > 80 ? 40 : 36}px ${SERIF}`; c.fillText(ellipsize(c, i === n - 1 && parts.length > n ? 'and more' : x.title, w - 192), 96, y);
    c.fillStyle = 'rgba(138,90,34,0.5)'; c.fillRect(96, y + 22, w - 192, 2);
  });
  c.fillStyle = RULE; c.font = `600 22px ${SANS}`; spacing(c, 4); c.fillText(ellipsize(c, v.tags.join('  ·  ').toUpperCase(), w - 192), 96, h - 104); spacing(c, 0);
});
const edges = canvasTex(64, 256, (c, w, h) => { c.fillStyle = '#d9cfb6'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 3) { const h_ = ((Math.sin(y * 12.9898) * 43758.5453) % 1 + 1) % 1; c.fillStyle = `rgba(90,70,40,${0.12 + 0.25 * h_})`; c.fillRect(0, y, w, 1); } });
const gilt = (v: Book, i: number) => canvasTex(512, 720, (c) => stampBinding(c, i + 1, v.title, v.url));

const BW = 0.25, BH = 0.35, BT = 0.046;
function makeBook(v: Book, i: number, mats: { brass: THREE.MeshStandardMaterial }) {
  const book = new THREE.Group(), left = new THREE.Group(), spine = new THREE.Group(), half = BT / 2, board = 0.004, [r, g, b] = LEATHER[i % LEATHER.length];
  const leather = std(new THREE.Color(r, g, b), 0, 0.55), pagesMat = std(0xffffff, 0, 0.9, { map: edges }), brass = mats.brass;
  const page = (tex: THREE.Texture, gutter: 'left' | 'right') => {
    const geom = new THREE.PlaneGeometry(BW - 0.014, BH - 0.018, 24, 1).rotateX(-PI / 2);
    const flat = geom.attributes.position, bent = flat.clone();
    for (let j = 0; j < flat.count; j++) {
      const u = geom.attributes.uv.getX(j), t = gutter === 'left' ? u : 1 - u;
      bent.setY(j, .014 * Math.sin(Math.PI * t) * Math.exp(-5 * t));
    }
    geom.morphAttributes.position = [bent];
    return new THREE.Mesh(geom, std(0xffffff, 0, 0.85, { map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22 }));
  };
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };
  box(book, BW + 0.004, board, BH, BW / 2 + 0.002, board / 2, 0, leather); box(book, BW - 0.008, half - board, BH - 0.012, BW / 2 - 0.004, (half + board) / 2, 0, pagesMat);
  const pr = page(rightPage(v), 'left'); pr.position.set(BW / 2 - 0.004, half + 0.0006, 0); book.add(pr);
  left.position.set(0, half, 0); book.add(left);
  box(left, BW - 0.008, half - board, BH - 0.012, BW / 2 - 0.004, (half - board) / 2, 0, pagesMat); box(left, BW + 0.004, board, BH, BW / 2 + 0.002, half - board / 2, 0, leather);
  const pl = page(leftPage(v), 'right'); pl.rotation.z = PI; pl.position.set(BW / 2 - 0.004, -0.0006, 0); left.add(pl);
  const tool = new THREE.Mesh(new THREE.PlaneGeometry(BW - 0.02, BH - 0.02).rotateX(-PI / 2), std(0xffffff, 1, 0.3, { map: gilt(v, i), transparent: true, alphaTest: 0.3 })); tool.position.set(BW / 2, half + 0.0006, 0); left.add(tool);
  book.add(spine); box(spine, 0.006, BT, BH, -0.003, half, 0, leather);
  for (const z of [-0.12, -0.06, 0.06, 0.12]) box(spine, 0.009, BT + 0.002, 0.007, -0.0035, half, z, leather);
  box(spine, 0.0065, BT * 0.7, 0.04, -0.0034, half, -0.005, brass);
  box(book, 0.012, 0.0008, 0.07, BW * 0.55, half + 0.001, BH / 2 + 0.02, std(0x7a1410, 0, 0.7));
  const bend = (m: THREE.Mesh, k: number) => { const w = m.morphTargetInfluences; if (w) w[0] = k; };
  const open = (k: number) => { left.rotation.z = k * PI; spine.rotation.z = k * PI / 2; bend(pr, k); bend(pl, k); };
  book.userData.open = open;
  return { book, open };
}

function batchRigid(parent: THREE.Group, moving: THREE.Object3D[] = []) {
  const groups = new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>();
  function collect(o: THREE.Object3D) {
    if (moving.includes(o)) return;
    if (o instanceof THREE.Mesh && !o.children.length && !o.morphTargetInfluences && o.material instanceof THREE.MeshStandardMaterial && !o.material.transparent) {
      const parts = groups.get(o.material);
      if (parts) parts.push(o); else groups.set(o.material, [o]);
    }
    for (const child of o.children) collect(child);
  }
  collect(parent);
  parent.updateWorldMatrix(true, true);
  const inverse = parent.matrixWorld.clone().invert(), local = new THREE.Matrix4();
  for (const [material, parts] of groups) {
    if (parts.length < 2) continue;
    const geometry = mergeGeometries(parts.map((o) => new THREE.BufferGeometry().copy(o.geometry).applyMatrix4(local.multiplyMatrices(inverse, o.matrixWorld))));
    if (!geometry) continue;
    const joined = new THREE.Mesh(geometry, material);
    joined.layers.mask = parts[0].layers.mask;
    parent.add(joined);
    for (const o of parts) { o.removeFromParent(); o.geometry.dispose(); }
  }
}

export function createDrone({ scene, dock, deliver, slots, volumes }: DroneOptions, batch = true): Drone {
  const root = new THREE.Group(), body = new THREE.Group(), rotors: THREE.Group[] = [], discs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  const M = { graphite: std(0x23252a, 0.7, 0.4), ceramic: std(0xd9d4c8, 0, 0.32), brass: std(new THREE.Color(0.86, 0.6, 0.3), 1, 0.26), rubber: std(0x0a0a0b, 0, 0.9),
    glass: std(0x04060a, 0.2, 0.04), blade: std(0x15161a, 0.4, 0.5, { transparent: true }) };
  const add = <M extends THREE.Material>(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: M, set?: (m: THREE.Mesh<THREE.BufferGeometry, M>) => unknown) => {
    const m = new THREE.Mesh(geo, mat); set?.(m); parent.add(m); if (mat instanceof THREE.MeshStandardMaterial && !mat.transparent) m.layers.enable(1); return m; };
  const lathe = (pts: [number, number][], seg = 48) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const between = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, mat: THREE.Material, parent: THREE.Object3D = body) => add(parent, new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 10), mat, (m) => { m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); });

  const hull = new THREE.Group(); hull.scale.set(1, 1, 1.28); body.add(hull);
  add(hull, lathe([[0, -0.05], [0.05, -0.05], [0.098, -0.036], [0.124, -0.012], [0.129, 0.004]]), M.graphite);
  add(hull, lathe([[0.129, 0.008], [0.122, 0.028], [0.098, 0.046], [0.06, 0.057], [0.036, 0.06]]), M.ceramic);
  add(hull, new THREE.TorusGeometry(0.129, 0.0045, 8, 64), M.brass, (m) => { m.rotation.x = PI / 2; m.position.y = 0.006; });
  add(body, new THREE.SphereGeometry(0.04, 24, 12, 0, TAU, 0, PI / 2), M.glass, (m) => { m.position.y = 0.056; m.scale.y = 0.55; });
  add(body, new THREE.TorusGeometry(0.04, 0.004, 8, 32), M.brass, (m) => { m.rotation.x = PI / 2; m.position.y = 0.058; });
  for (let i = -2; i <= 2; i++) add(body, new THREE.BoxGeometry(0.003, 0.004, 0.05), M.graphite, (m) => m.position.set(i * 0.02, 0.05 - Math.abs(i) * 0.004, 0.1));
  between(V(0.03, 0.058, 0.05), V(0.05, 0.14, 0.09), 0.0025, 0.0012, M.graphite);
  const tip = add(body, new THREE.SphereGeometry(0.005, 8, 6), glow(new THREE.Color(2.4, 0.5, 0.2)), (m) => m.position.set(0.05, 0.142, 0.09));
  const gimbal = new THREE.Group(); gimbal.position.set(0, -0.012, -0.158); body.add(gimbal);
  add(gimbal, new THREE.CylinderGeometry(0.034, 0.03, 0.05, 24), M.graphite, (m) => { m.rotation.x = PI / 2; });
  add(gimbal, new THREE.TorusGeometry(0.031, 0.005, 8, 32), M.brass, (m) => { m.position.z = -0.025; });
  add(gimbal, new THREE.SphereGeometry(0.026, 24, 16), M.glass, (m) => { m.position.z = -0.022; m.scale.z = 0.6; });
  const iris = add(gimbal, new THREE.TorusGeometry(0.013, 0.0022, 6, 32), glow(new THREE.Color(0.4, 1.5, 2.4)), (m) => { m.position.z = -0.038; });
  const pupil = add(gimbal, new THREE.CircleGeometry(0.005, 16), glow(new THREE.Color(0.8, 2.0, 2.6)), (m) => { m.position.z = -0.0385; m.rotation.y = PI; });
  add(body, new THREE.CylinderGeometry(0.009, 0.009, 0.02, 12), M.glass, (m) => { m.rotation.x = PI / 2; m.position.set(0.05, -0.002, -0.15); });
  const leds = [-1, 0, 1].map((i) => add(body, new THREE.SphereGeometry(0.0035, 8, 6), glow(new THREE.Color(2.2, 1.2, 0.4)), (m) => m.position.set(i * 0.014, 0.012, 0.166)));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const c = V(sx * 0.215, 0.014, sz * 0.195), root_ = V(sx * 0.1, 0.004, sz * 0.105), pod = new THREE.Group(); pod.position.copy(c); body.add(pod);
    between(root_, c, 0.017, 0.011, M.graphite); add(body, new THREE.SphereGeometry(0.02, 12, 8), M.ceramic, (m) => { m.position.copy(root_); m.scale.y = 0.7; });
    add(pod, new THREE.CylinderGeometry(0.02, 0.023, 0.044, 20), M.graphite); add(pod, new THREE.CylinderGeometry(0.014, 0.02, 0.008, 20), M.brass, (m) => { m.position.y = 0.026; });
    add(pod, new THREE.ConeGeometry(0.02, 0.03, 16), M.graphite, (m) => { m.position.y = -0.037; m.rotation.x = PI; });
    add(pod, new THREE.SphereGeometry(0.008, 10, 8), M.rubber, (m) => { m.position.y = -0.054; });
    add(pod, lathe([[0.094, -0.024], [0.104, -0.024], [0.111, -0.004], [0.108, 0.02], [0.1, 0.026], [0.094, 0.018], [0.092, -0.002], [0.094, -0.024]], 56), M.ceramic);
    add(pod, new THREE.TorusGeometry(0.1, 0.004, 8, 56), M.brass, (m) => { m.rotation.x = PI / 2; m.position.y = 0.026; });
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + 0.5; between(V(Math.cos(a) * 0.02, -0.012, Math.sin(a) * 0.02), V(Math.cos(a) * 0.095, -0.012, Math.sin(a) * 0.095), 0.004, 0.004, M.graphite, pod); }
    const rotor = new THREE.Group(); rotor.position.y = 0.012; pod.add(rotor); rotors.push(rotor);
    for (let k = 0; k < 3; k++) { const g = new THREE.Group(); g.rotation.y = k * TAU / 3; rotor.add(g); add(g, new THREE.BoxGeometry(0.07, 0.0025, 0.02), M.blade, (m) => { m.position.set(0.05, 0, 0); m.rotation.x = 0.3; }); }
    add(rotor, new THREE.CylinderGeometry(0.012, 0.012, 0.01, 12), M.brass);
    discs.push(add(pod, new THREE.CircleGeometry(0.09, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 0.55, 0.7), opacity: 0, side: THREE.DoubleSide, ...GLOW }), (m) => { m.position.y = 0.012; m.rotation.x = -PI / 2; }));
    add(pod, new THREE.SphereGeometry(0.004, 8, 6), glow(sx < 0 ? new THREE.Color(2.2, 0.4, 0.2) : new THREE.Color(0.3, 2.0, 0.6)), (m) => m.position.set(sx * 0.108, 0, 0));
  }
  const hinge = new THREE.Group(), tray = new THREE.Group(), TW = .56, TD = .4, HINGE = V(0, -.105, .15);
  hinge.position.copy(HINGE); body.add(hinge); hinge.add(tray);
  for (const sx of [-1,1]) {
    add(hinge, new THREE.BoxGeometry(.035,.019,.388), M.graphite, m => m.position.set(sx*.07,-.016,-.186));
    add(tray, new THREE.BoxGeometry(.018,.009,.39), M.brass, m => m.position.set(sx*.07,-.0095,-.2));
  }
  add(tray, new THREE.BoxGeometry(TW, 0.005, TD), M.graphite, (m) => m.position.set(0, -0.0025, -TD / 2));
  for (const sx of [-1, 1]) { add(tray, new THREE.BoxGeometry(0.006, 0.016, TD), M.brass, (m) => m.position.set(sx * TW / 2, 0.004, -TD / 2));
    add(hinge, new THREE.CylinderGeometry(0.006, 0.006, 0.03, 10), M.brass, (m) => { m.rotation.z = PI / 2; m.position.set(sx * 0.07, -0.002, 0); }); }
  add(tray, new THREE.BoxGeometry(TW, 0.022, 0.006), M.brass, (m) => m.position.set(0, 0.008, -TD)); add(tray, new THREE.BoxGeometry(TW, 0.012, 0.006), M.brass, (m) => m.position.set(0, 0.003, 0));
  for (const x of [-0.14, 0.14]) add(tray, new THREE.BoxGeometry(0.03, 0.004, TD * 0.8), M.rubber, (m) => m.position.set(x, 0.001, -TD / 2));
  const rods = [-1, 1].map((sx) => add(body, new THREE.CylinderGeometry(0.005, 0.005, 1, 8).translate(0, -0.5, 0), M.brass, (m) => m.position.set(sx * 0.07, -0.04, 0.15)));
  for (const sx of [-1, 1]) add(body, new THREE.BoxGeometry(0.02, 0.05, 0.03), M.graphite, (m) => m.position.set(sx * 0.07, -0.03, 0.13));
  if (batch) {
    batchRigid(body, [gimbal, hinge, ...rotors, ...rods]);
    batchRigid(hinge, [tray]);
    batchRigid(tray);
  }
  const made = volumes.map((v, i) => makeBook(v, i, M)), opens = made.map((b) => b.open);
  const books = made.map(({ book: b }) => { b.rotation.y = PI; b.position.set(0, 0.004, -TD / 2); b.visible = false; tray.add(b); return b; });
  for (const b of books) b.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.enable(1); });
  body.scale.setScalar(1.15); root.name='Catalogue drone'; root.add(body); root.position.copy(dock); scene.add(root);

  const still = reducedMotion();
  const legs: Leg[] = [], present = settle(TRAY), opened = settle(LEAF, CLOSE); let leg: Flight | null = null, held = -1, shown = -1, last = 0, lift = 0, yaw = 0, spin = 0; const hover = V().copy(dock), vel = V();
  const go = (p: THREE.Vector3, done?: () => void, wait = 0, lower = false, slot?: THREE.Vector3) => legs.push({ p: p.clone(), done, wait, lower, slot });
  const take = (i: number) => () => { held = i; books.forEach((b, k) => { b.visible = k === i; }); }, put = () => { held = -1; for (const b of books) b.visible = false; };
  let requested: number | null = null;
  function fetch(i: number | null | undefined) {
    requested = i ?? null;
    if (still) {
      if (i != null) return bring(i);
      put(); hover.copy(dock); shown = -1;
      present.x = opened.x = lift = 0;
      snap();
      return;
    }
    if (i === shown && !legs.length) return;
    if (leg?.slot && leg.k === 1) { legs.length = 0; return; }
    legs.length = 0; leg = null; shown = -1;
    if (held >= 0 && held !== i) go(approach(slots[held]), put, AT_SHELF, false, slots[held]);
    if (i != null && held !== i) go(approach(slots[i]), take(i), AT_SHELF, false, slots[i]);
    if (i != null) go(deliver, () => { shown = i; }, 0, true); else go(dock);
  }

  const before = V(), delta = V();
  function update(t: number) {
    const dt = still ? 0 : Math.min(.18, Math.max(0, t - last)); last = t;
    if (still) t = 0;
    const l = leg ? undefined : legs.shift();
    if (l) leg = { ...l, course: route(hover.clone(),l.p), k: 0, hold: l.wait };
    before.copy(hover);
    let stroke = 0;
    if (leg) {
      const { duration } = leg.course;
      const k = leg.k = duration ? Math.min(1, leg.k + dt / duration) : 1;
      sample(leg.course,k,hover);
      if (k === 1) {
        leg.hold -= dt;
        if (leg.slot && leg.hold <= leg.wait / 2) { leg.done?.(); leg.done = undefined; }
        if (leg.hold <= 0) {
          const redirected = leg.slot && !legs.length;
          leg.done?.(); leg = null;
          if (redirected) fetch(requested);
        }
      }
      if (leg?.slot) {
        const phase = (leg.hold + (1-k)*duration) / leg.wait;
        stroke = 1-smooth01(Math.min(1,Math.abs(2*phase-1)/(phase > .5 ? 1.6 : 1)));
      }
    }
    const flying = !!leg || legs.length > 0 || hover.distanceTo(dock) > 0.02;
    lift += ((flying ? 1 : 0) - lift) * Math.min(1, dt * 4);
    vel.lerp(delta.subVectors(hover,before).divideScalar(dt || 1), 1 - Math.exp(-7*dt));
    root.position.copy(hover); root.position.y += lift * 0.012 * Math.sin(t * 2.3);
    const pace = Math.hypot(vel.x, vel.z);
    const target = leg?.slot && leg.k > .55 ? leg.slot : leg?.p;
    const presentBook = leg?.lower && leg.k > .75 || shown >= 0;
    const seek = target && target.distanceToSquared(hover) > .0001;
    const aim = presentBook ? PI : seek ? Math.atan2(hover.x - target.x, hover.z - target.z) : yaw;
    const tilt = presentBook ? -.35 * present.x : seek ?
      THREE.MathUtils.clamp(Math.atan2(target.y - hover.y, Math.hypot(hover.x - target.x, hover.z - target.z)), -.58, .4) : -.14;
    const turn = still ? 1 : 1 - Math.exp(-10*dt);
    yaw = still ? aim : yaw + turnTo(yaw, aim) * turn;
    body.rotation.set(0, yaw, 0); body.rotateX(-Math.min(.3, .05 * pace));
    gimbal.rotation.x += (tilt - gimbal.rotation.x) * turn;
    spin += dt * lift * 95; rotors.forEach((r, i) => { r.rotation.y = spin * (i % 2 ? 1 : -1); }); M.blade.opacity = 1 - 0.85 * lift;
    for (const d of discs) d.material.opacity = lift * (.15 + .025 * Math.min(1, pace / speed));
    iris.material.color.setRGB(0.4, 1.5, 2.4).multiplyScalar(0.3 + 0.7 * lift); pupil.material.color.setRGB(0.8, 2.0, 2.6).multiplyScalar(0.3 + 0.7 * lift);
    tip.material.color.setRGB(2.4, 0.5, 0.2).multiplyScalar(lift * (held < 0 ? .35 : 1));
    const status = shown >= 0 ? 3 : held >= 0 ? 2 : flying ? 1 : 0;
    leds.forEach((l, i) => l.material.color.setRGB(2.2, 1.2, .4).multiplyScalar(i < status ? .9 : .12));
    present.to = +(shown >= 0 || opened.x > .25 || (!!leg?.lower && leg.k > .8)); opened.to = +(shown >= 0 && present.x > 0.9);
    const p = present.step(dt), o = opened.step(dt), drop = 0.24 * p;
    hinge.position.y = HINGE.y - drop; hinge.rotation.x = -.96 * p;
    tray.position.z = -.35 * smooth01(Math.min(1,stroke*1.6));
    for (const r of rods) r.scale.y = .065 + drop;
    if (held >= 0) {
      books[held].position.z = -TD/2 - .339*smooth01(Math.max(0,(stroke-.55)/.45));
      opens[held](o);
    }
  }
  function setEnv(tex: THREE.Texture) { root.traverse((o) => { if ('material' in o && o.material instanceof THREE.MeshStandardMaterial) { o.material.envMap = tex; o.material.needsUpdate = true; } }); }
  function snap() {
    vel.set(0, 0, 0);
    update(last);
    root.updateWorldMatrix(true, true);
  }
  function bring(i: number, on = true) {
    legs.length = 0; leg = null; take(i)(); shown = on ? i : -1; hover.copy(deliver); yaw = PI;
    present.x = opened.x = lift = +on;
    snap();
  }
  return { root, update, fetch, bring, setEnv, debug: bring,
    open: () => (shown >= 0 && opened.x > 0.97 ? shown : -1), held: () => held, book: () => books[held] ?? null, size: [2 * BW, BH] };
}
