// The geared career orrery on the Navigation table, its inspection cards and the handoff to the reader.
import * as THREE from 'three';
import { GLOW, VERT_XZ, CY, GOLD, V, uTime, glsl, spring } from './kit/index.ts';
import { MONO, SANS_LABEL, canvas2d, canvasTexture, wrap } from './kit/canvas.ts';
import { reducedMotion } from './kit/motion.ts';
import { toRect } from './picking.ts';
import type { Rect } from './types.ts';
import { carriage, miniature, orrery } from './room/navigation-models.ts';
import { alloy } from './room/metals.ts';
import { createTurn } from './turn.js';

export { TURN } from './turn.js';

export interface RouteStop {
  model: string;
  title: string | number;
  sub: string;
  specs: [string, string][];
  url?: string;
}

export interface RouteMapOptions {
  scene: THREE.Object3D;
  center: THREE.Vector3;
  stops: RouteStop[];
  view?(): [number, number];
  radius?: number;
  gain?: number;
}

const UP = new THREE.Vector3(0, 1, 0), STILL = reducedMotion();

const TAU = Math.PI * 2;
const CARD_WIDTH = 432, MAX_CARD_WIDTH = 498;
const aboveModel = (w: number, h: number) => w < 1.04 * h;
const compact = (w: number) => THREE.MathUtils.clamp((900 - w) / 160, 0, 1);

export function routeCardFrame(w: number, h: number, ratio: number) {
  const above = aboveModel(w, h);
  const width = Math.round(above
    ? Math.min(454, w - 32, Math.max(252, (.39 * h - 64) / ratio))
    : Math.min(MAX_CARD_WIDTH, (.34 + .06 * compact(w)) * w, Math.max(236, .48 * h / ratio)));
  const height = Math.round(width * ratio);
  const x = Math.round(above ? (w - width) / 2 : w * .035);
  const y = Math.round(above ? Math.max(62, Math.min(.138 * h, .38 * h - height))
    : Math.max(h < 526 ? 56 : 74, Math.min(.41 * h - height / 2, h - (h < 526 ? 108 : 166) - height)));
  return { x, y, width, height, above };
}

function cardLines(c: CanvasRenderingContext2D, value: string, width: number) {
  const lines = wrap(c, value, width);
  if (lines.length !== 2) return lines;
  const words = value.split(' ');
  let spread = Infinity;
  for (let i = 1; i < words.length; ++i) {
    if (words[i] === '&') continue;
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const left = c.measureText(a).width, right = c.measureText(b).width;
    if (Math.max(left, right) <= width && Math.abs(left - right) < spread) {
      spread = Math.abs(left - right); lines[0] = a; lines[1] = b;
    }
  }
  return lines;
}

function routeCard(stop: RouteStop, index: number, count: number) {
  const w = CARD_WIDTH, pad = 22, inner = w - pad * 2;
  const [role, org, period, place] = stop.specs.map(([, value]) => value);
  const c = canvas2d(w * 2, 2), title = `700 30px ${SANS_LABEL}`, body = `500 23px ${SANS_LABEL}`;
  c.font = title;
  const heading = cardLines(c, role || stop.sub, inner);
  c.font = body;
  const lines = cardLines(c, org || stop.sub, inner);
  const h = 111 + heading.length * 34 + lines.length * 27;
  c.canvas.height = h * 2;
  c.scale(2, 2);
  const current = index === count - 1, accent = current ? '#ffc681' : '#86e3ff';
  const bg = c.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#102a3d'); bg.addColorStop(1, '#041222');
  c.beginPath(); c.roundRect(1, 1, w - 2, h - 2, 8); c.fillStyle = bg; c.fill();
  c.lineWidth = 2; c.strokeStyle = '#507487'; c.stroke();
  c.fillStyle = accent; c.fillRect(pad, 0, 64, 4);
  const step = Math.min(24, 94 / Math.max(1, count - 1)), end = w - pad - 6, start = end - (count - 1) * step;
  c.font = `600 21px ${MONO}`; c.fillText(period || String(stop.title), pad, 36, start - pad - 15);
  c.fillStyle = '#45677b'; c.fillRect(start, 28, end - start, 2);
  for (let i = 0; i < count; ++i) {
    c.beginPath(); c.arc(start + step * i, 29, i === index ? 6 : 3, 0, TAU);
    c.fillStyle = i === index ? accent : i < index ? '#8cbccf' : '#52758b'; c.fill();
  }
  let y = 48;
  c.font = title; c.fillStyle = '#f7fbff';
  for (const line of heading) { c.fillText(line, pad, y + 27, inner); y += 34; }
  y += 6; c.font = body; c.fillStyle = '#d3e8f4';
  for (const line of lines) { c.fillText(line, pad, y + 21, inner); y += 27; }
  c.fillStyle = '#355568'; c.fillRect(pad, h - 44, inner, 1.5);
  c.fillStyle = accent; c.font = `500 20px ${MONO}`; c.fillText(place || '', pad, h - 14, inner);
  return { image: c.canvas, texture: canvasTexture(c.canvas, { srgb: true }), ratio: h / w, label: [role, org, period, place].filter(Boolean).join(' · ') };
}

function itinerary(stop: RouteStop, index: number, count: number) {
  const page = new THREE.Sprite(new THREE.SpriteMaterial({ ...GLOW, color: new THREE.Color(1.25, 1.25, 1.25),
    blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false }));
  page.name = 'RouteCard'; page.visible = false; page.frustumCulled = false; page.renderOrder = 10;
  const size = [1.6, .85], open = spring(.08);
  page.userData.size = size; page.userData.pane = 1;
  let card: ReturnType<typeof routeCard> | undefined, active = false;
  let screen: { image: HTMLCanvasElement; rect: Rect; label: string } | null = null;
  function setExpanded(on: boolean) {
    if (on && !card) {
      card = routeCard(stop, index, count);
      page.material.map = card.texture; page.material.needsUpdate = true;
    }
    open.to = +on;
  }
  function reveal(k: number, selected: boolean, camera: THREE.Camera | undefined, w: number, h: number) {
    if (selected) active = !!open.to;
    page.visible = active && !selected && k > .02;
    if (k <= .02 || !card || !camera || !page.parent) { screen = null; return; }
    const f = routeCardFrame(w, h, card.ratio);
    const depth = 2.5, p = camera.projectionMatrix.elements, dx = 2 * depth / (w * p[0]), dy = 2 * depth / (h * p[5]);
    const cx = f.x + f.width / 2, cy = f.y + f.height / 2;
    page.position.set((cx - w / 2 + p[8] * w / 2) * dx, (h / 2 - cy + p[9] * h / 2) * dy, -depth).applyMatrix4(camera.matrixWorld);
    page.parent.worldToLocal(page.position);
    size[0] = f.width * dx; size[1] = f.height * dy;
    page.scale.set(size[0] * k, size[1] * k, 1);
    if (!open.to) { screen = null; return; }
    const width = Math.round(f.width * k), height = Math.round(f.height * k);
    const x = Math.round(cx - width / 2), y = Math.round(cy - height / 2);
    const r = screen?.rect;
    if (!r || r.x !== x || r.y !== y || r.width !== width || r.height !== height) {
      screen = { image: card.image, label: card.label, rect: toRect(x, y, width, height) };
    }
  }
  return { page, open, setExpanded, reveal, screen: () => screen };
}

export function createRouteMap({ scene, center, stops, view, radius = 3.1, gain = 1.6 }: RouteMapOptions) {
  const root = new THREE.Group(); root.position.copy(center); scene.add(root);
  const N = stops.length;
  const P = stops.map((_, i) => { const t = N > 1 ? i / (N - 1) : 1, a = -2.5 + t * 5.4, r = radius * (0.78 - 0.3 * t); return V(Math.cos(a) * r, 0.75 + t * 3.0 + 0.25 * Math.sin(t * 9.0), -Math.sin(a) * r); });
  const origin = center.clone().add(V(0, 1.56));
  const bronze = alloy(origin, true, gain * .45);
  const mechanism = orrery(P, bronze);
  const dial = new THREE.Mesh(new THREE.RingGeometry(.66, radius - .26, 128).rotateX(-Math.PI / 2), glsl(`
    uniform float time, radius, gain;
    varying vec2 vP;
    float rule(float t, float w) {
      float d = abs(fract(t + .5) - .5), aa = clamp(fwidth(t), .0001, .4);
      return (1. - smoothstep(max(0., w - aa * .5), w + aa * .5, d)) * min(1., 2. * w / aa);
    }
    void main() {
      float r = length(vP) / radius;
      float a = atan(vP.y, vP.x) / 6.283185;
      float rings = rule(r * 5., .006);
      float meridians = rule(a * 12., .003) * step(r, .857);
      float outer = rule(a * 144., .144) * step(.878, r);
      float inner = rule(a * 24., .034) * step(.84, r);
      float sweep = pow(1. - fract(a - time / 46.), 12.);
      vec3 ink = ${CY} * (.12 + .28 * sweep) * (rings + meridians);
      ink += ${GOLD} * (.36 * outer + .58 * inner);
      gl_FragColor = vec4(ink * gain, 1.);
    }`, { radius: { value: radius }, gain: { value: gain }, time: STILL ? { value: 0 } : uTime },
    { vertexShader: VERT_XZ, side: THREE.DoubleSide }));
  dial.position.y = .027;
  root.add(dial, mechanism.base);

  function frameCamera(pos: THREE.Vector3, tgt: THREE.Vector3) {
    const [w, h] = view?.() ?? [1440, 900];
    if (aboveModel(w, h)) return;
    const offset = THREE.MathUtils.clamp(5 * (MAX_CARD_WIDTH / w - .22), 0, .6 + .35 * compact(w));
    const shift = pos.clone().sub(tgt).cross(UP).normalize().multiplyScalar(offset);
    tgt.add(shift);
  }

  const stations = stops.map((s, i) => {
    const grp = new THREE.Group(), holder = new THREE.Group(), latest = i === N - 1;
    const skin = alloy(origin, latest, gain * .52);
    const { model, tick } = miniature(s.sub, s.model, skin);
    const lift = carriage(bronze);
    holder.add(model);
    holder.rotation.y = -.26;
    grp.name = [s.title, s.sub].join(' · ');
    grp.position.copy(P[i]);
    const card = itinerary(s, i, N);
    grp.add(holder, lift, card.page);
    root.add(grp);
    return { grp, holder, model, tick, lift, skin, ...card, frameCamera, size: latest ? .62 : .57 };
  });
  root.traverse(o => { if (o !== dial && o instanceof THREE.Mesh) o.layers.enable(2); });

  let last: number | null = null;
  const focus = spring(.08);
  const { turn, face: align, advance, homeAngle } = createTurn({ points: P, center, still: STILL });
  let viewer: THREE.Camera | undefined;
  function face(point: THREE.Vector3, camera?: THREE.Camera) {
    align(point.clone().sub(center).applyAxisAngle(UP, .5).add(center));
    viewer = camera;
  }
  const home = (i: number) => P[i].clone().applyAxisAngle(UP, homeAngle(i)).add(center);

  function update(t: number) {
    const [w, h] = view?.() ?? [1440, 900], narrow = aboveModel(w, h);
    const dt = last === null ? 0 : Math.min(.18, Math.max(0, t - last));
    last = t;
    advance(dt);
    if (STILL) t = 0;
    mechanism.orbit.rotation.y = turn.angle();
    mechanism.star.rotation.y = t * .16 + turn.angle();
    dial.rotation.y = turn.angle();
    const anyOpen = stations.some(s => s.open.to);
    focus.to = +anyOpen;
    const dim = STILL ? focus.to : focus.step(dt);
    bronze.uniforms.gain.value = gain * (.45 - .32 * dim);
    for (const [i, s] of stations.entries()) {
      const k = STILL ? s.open.to : s.open.step(dt);
      s.grp.position.copy(P[i]).applyAxisAngle(UP, turn.angle());
      s.tick(t);
      s.reveal(k, anyOpen, viewer, w, h);
      s.skin.uniforms.gain.value = gain * (.52 - .41 * dim + .52 * k);
      s.holder.position.y = .54 + (narrow ? Math.min(.04, (h - 522) / 400) : .22) * k;
      const zoom = narrow ? .22 : .62 - .22 * compact(w);
      s.holder.scale.setScalar(s.size * (1 + zoom * k));
      s.lift.scale.y = Math.max(.11, s.holder.position.y - .535 * s.holder.scale.y - .08) / .214;
      s.lift.position.y = .08 - .071 * s.lift.scale.y;
    }
  }
  const close = { pos: center.clone().add(V(4.1, 4, 6)), tgt: center.clone().add(V(0, 2.2, 0)) };
  return { root, update, stations, turn, face, home, close };
}
