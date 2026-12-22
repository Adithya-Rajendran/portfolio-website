// The room's things that a visitor can pick, one factory for each kind, and the reading that the picks offer.
import * as THREE from 'three';
import { V, B } from '../kit/index.ts';
import { tanHalf } from '../kit/view.ts';
import type { Pick, RoomId, Source } from '../types.ts';
import type { ReadBody, ReadSource, Reader } from '../types-f4c.d.ts';
import type { Book, Comms, Drone } from '../types-f4d.d.ts';
import type { ScreenCard } from '../screens.ts';
import { still } from './phases.ts';
import { maquette } from './maquette.ts';
import { study } from './showcase.ts';
import type { DoorInfo, Focus, RoomWords, SceneInfo } from './info.ts';
import type { ScreenMesh } from './graph.ts';

type Offer = ReadSource & Source;
type Shelf = ScreenCard & { volumes: Book[]; selected: number; rev: number };
type HoloTarget = { setExpanded(v: boolean): void; page?: THREE.Sprite | null; holder?: THREE.Object3D | null; frameCamera?(pos: THREE.Vector3, tgt: THREE.Vector3, camera: THREE.PerspectiveCamera): void };
type Waiting = { i: number; done(pick: Pick | null): void };

const RING = Array.from({ length: 12 }, (_, i) => V(Math.cos(i * Math.PI / 6), 0, Math.sin(i * Math.PI / 6)));
const _x = V(), _y = V();
const upright = (n: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(n, V(), V(0, 1, 0)));
const urlOf = (o: object) => { const u: unknown = Reflect.get(o, 'url'); return typeof u === 'string' ? u : undefined; };

export function roomVolumes(info: SceneInfo, text: RoomWords, want?: string) {
  const volumes = info.drone ? (text.volumes || []).slice(0, info.drone.slots.length) : [];
  {
    const asked = info.drone && want && !volumes.some((v) => v.slug === want) && text.volumes?.find((v) => v.slug === want);
    if (asked && volumes.length) volumes[volumes.length - 1] = asked;
  }
  const found = text.screens.list.find((x) => x.layout === 'catalogue'), shelf: Shelf | undefined = found ? Object.assign(found, { volumes, selected: -1, rev: 0 }) : undefined;
  return { volumes, shelf };
}

export interface PickParts {
  info: SceneInfo; text: RoomWords; display: Readonly<Record<string, unknown>>; words?: Readonly<Record<string, string>>;
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; CAM: THREE.Vector3; TGT: THREE.Vector3;
  reader: Reader | null; drone: Drone | null; comms: Comms | null; volumes: Book[]; shelf?: Shelf;
  routeMap: { turn: { to(i: number, now?: boolean): void } } | null;
}

export class RoomPicks {
  readonly picks: Pick[] = [];
  readonly sources = new Map<Pick, () => Offer | null>();
  readonly bookSources: Offer[] = [];
  advance?: (t: number) => void;
  terminal: Pick | null = null;
  reading: Pick | null = null;
  waiting: Waiting | null = null;
  private pickMat = new THREE.MeshBasicMaterial({ visible: false });
  readonly book = () => this.bookSource();

  constructor(readonly k: PickParts) {}

  say(key: string) { const v = this.k.display[key]; return typeof v === 'string' ? v : undefined; }
  looks(src: unknown) { return src ? this.say('read') : this.say('inspect'); }
  tanV() { return tanHalf(this.k.camera.fov); }
  toCam(p: THREE.Vector3) { return this.k.CAM.clone().sub(p).setY(0).normalize(); }

  named<P extends Pick>(pick: P, name: unknown, verb: string | undefined) { return Object.assign(pick, { name: String(name || '').toUpperCase(), verb }); }

  pickMesh(geometry: THREE.BufferGeometry, parent: THREE.Object3D, position: THREE.Vector3) { const m = new THREE.Mesh(geometry, this.pickMat); m.position.copy(position); parent.add(m); return m; }

  ball(mesh: THREE.Object3D, r: number, flat?: boolean) {
    const { camera } = this.k;
    return () => { const c = mesh.getWorldPosition(V());
      if (flat) return [...RING.map((u) => c.clone().addScaledVector(u, r)), c.clone().setY(c.y + 0.25 * r)];
      _x.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(r); _y.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(r);
      return [c.clone().add(_x).add(_y), c.clone().add(_x).sub(_y), c.clone().sub(_x).add(_y), c.clone().sub(_x).sub(_y)]; };
  }

  call(i: number | null) {
    const { shelf, drone } = this.k;
    if (this.waiting && this.waiting.i !== i) { this.waiting.done(null); this.waiting = null; }
    if (shelf) { shelf.selected = i ?? -1; shelf.rev++; }
    if (!drone) return;
    if (still && i != null) drone.bring(i); else drone.fetch(i);
  }

  offers(pick: Pick, source: () => Offer | null, backLabel?: string) {
    const { reader, words } = this.k;
    if (!reader) return pick;
    const own = pick.onFocus;
    this.sources.set(pick, source);
    return Object.assign(pick, { source, returnLabel: backLabel, enter: () => (reader.available() ? this.reading : null), enterLabel: words?.read,
      onFocus: (on: boolean, next?: Pick | null) => { own?.(on, next); if (on) reader.offer(source, pick); else if (!next?.reads) reader.offer(null); } });
  }

  afloat(url: string): Offer {
    const { CAM, TGT } = this.k;
    const f = CAM.clone().sub(TGT).setY(0).normalize(), foot = CAM.clone().addScaledVector(f, -2.4).setY(1.0);
    return { url, how: url.split('#')[0] === '/portfolio/' ? 'assembly' : 'receive', foot: () => foot, facing: f, span: 0.5, sheet: { parent: null, position: foot.clone().setY(1.2), quaternion: upright(f), size: [0.5, 0.32] } };
  }

  bookSource(): Offer | null {
    const { drone, volumes, info } = this.k;
    if (!drone || !info.terminal || !info.drone) return null;
    const i = drone.open(); if (i < 0) return null;
    return (this.bookSources[i] ??= { url: volumes[i].url, foot: () => drone.book()?.getWorldPosition(V()) ?? V(), facing: B(info.terminal.pos).sub(B(info.drone.deliver)).setY(0).normalize(), span: drone.size[0],
      sheet: { parent: drone.book(), position: V(0, 0.046, 0), quaternion: new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2), size: drone.size, top: true } });
  }

  read(url: string, fly: boolean, softwareTime?: number, source?: string): Promise<Pick | null> {
    const { reader, drone, volumes, shelf, routeMap } = this.k, { picks } = this;
    if (!reader) return Promise.resolve(null);
    const path = url.split('#')[0];
    const of = (p: Pick) => this.sources.get(p)?.() ?? null;
    const previous = source ? picks.find((p) => p.name === source && of(p)?.url === url) : null;
    if (drone && (!previous || previous === this.terminal)) {
      const i = volumes.findIndex((v) => v.url === path); if (i < 0) return Promise.resolve(null);
      this.waiting?.done(null); this.waiting = null;
      reader.offer(path === url ? this.book : () => {
        const book = this.book();
        return book?.url === path ? { ...book, url } : book;
      }, this.terminal);
      if (drone.open() !== i) { if (fly) this.call(i); else { if (shelf) { shelf.selected = i; shelf.rev++; } drone.bring(i); } }
      return new Promise((done) => {
        this.waiting = { i, done };
        if (!fly && softwareTime !== undefined) { drone.update(softwareTime); this.arrive(); }
      });
    }
    const by = previous ?? picks.find((p) => of(p)?.url.split('#')[0] === path && (of(p)?.url === url || !url.includes('#'))) ?? picks.find((p) => of(p)?.url.split('#')[0] === path) ?? null;
    const own = by && of(by), src: Offer = own && own.url === url ? own : { ...(own ?? this.afloat(url)), url };
    const stop = by?.station ?? picks.find((p) => p.station != null && of(p)?.url === url)?.station;
    if (stop != null) routeMap?.turn.to(stop, !fly);
    reader.offer(() => src, by); return Promise.resolve(this.reading);
  }

  reads(url: string | null | undefined) {
    const { reader, drone, volumes } = this.k;
    return !!reader && !!url && (!drone || volumes.some((v) => v.url === url.split('#')[0]));
  }

  arrive() {
    const { reader, drone } = this.k;
    if (this.waiting && drone && reader && drone.open() === this.waiting.i && reader.available()) { this.waiting.done(this.reading); this.waiting = null; }
  }
}

export function screenPicks(rp: RoomPicks, screenMeshes: ScreenMesh[]) {
  const { text, CAM, TGT } = rp.k, middle = rp.k.info.drone ? CAM : CAM.clone().lerp(TGT, 0.5);
  for (const { mesh: o, screen } of text.screens.inspect === false ? [] : screenMeshes) {
    const p = o.geometry.attributes.position, ix = o.geometry.index, v = [0, 1, 2, 3].map((i) => V().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
    const c = v.reduce((a, b) => a.add(b), V()).multiplyScalar(0.25), tri = [0, 1, 2].map((i) => v[ix ? ix.getX(i) : i]);
    const n = V().crossVectors(tri[1].clone().sub(tri[0]), tri[2].clone().sub(tri[0])).normalize();
    if (n.dot(middle.clone().sub(c).setY(0)) < 0) n.negate();
    const along = V().crossVectors(V(0, 1, 0), n).normalize(), span = (f: (q: THREE.Vector3) => number) => Math.max(...v.map(f)) - Math.min(...v.map(f));
    const w = span((q) => q.dot(along)), h = span((q) => q.dot(V().crossVectors(n, along)));
    if (!terminalPick(rp, o)) screenPick(rp, o, text.screens.list[screen], c, n, w, h);
  }
}

function terminalPick(rp: RoomPicks, o: THREE.Mesh) {
  const { info, drone, text, camera, volumes, shelf, words } = rp.k, terminal = info.terminal, deliver = info.drone?.deliver;
  if (!drone || !terminal || !deliver || o.userData.name !== terminal.screen) return false;
  rp.picks.push(rp.terminal = rp.offers({ mesh: o, cta: true, list: true, steady: true, name: rp.say('catalogue'), verb: rp.say('choose'), cue: text.cue, pose: () => {
      const at = B(deliver), k = THREE.MathUtils.clamp(camera.aspect / 1.1, 0.5, 1);
      return { pos: at.clone().lerp(B(terminal.pos), k), tgt: B(terminal.tgt).lerp(at.clone().setY(at.y - 0.3), 1 - k) };
    },
    enterTarget: () => rp.book()?.sheet.parent ?? null,
    options: volumes.map((v, i): [string, () => void, string] => [v.title, () => rp.call(i), `${v.date}  ·  ${v.minutes} min`]), current: () => shelf?.selected ?? -1,
    left: () => rp.call(null), onFocus: (on, next) => on || next?.reads || rp.call(null) }, rp.book, words?.backToCatalogue));
  return true;
}

function screenPick(rp: RoomPicks, o: THREE.Mesh, entry: ScreenCard | undefined, c: THREE.Vector3, n: THREE.Vector3, w: number, h: number) {
  const { camera } = rp.k, nh = n.clone().setY(0).normalize(), url = entry && urlOf(entry);
  const src: Offer | undefined = url ? { url, foot: () => c.clone().addScaledVector(nh, 0.3).setY(c.y - h / 2), facing: nh, span: 0.6, sheet: { parent: null, position: c.clone().addScaledVector(n, 0.012), quaternion: upright(n), size: [w, h] } } : undefined;
  const pick: Pick = { mesh: o, surface: 'panel', pose: () => ({ pos: c.clone().addScaledVector(n, Math.max(h / 2 / rp.tanV(), w / 2 / (rp.tanV() * camera.aspect)) * (rp.k.info.drone ? 1.66 : 1.12)), tgt: c }) };
  rp.named(pick, entry?.name || entry?.title, rp.looks(src));
  rp.picks.push(src ? rp.offers(pick, () => src) : pick);
}

export function holoPick(rp: RoomPicks, parent: THREE.Object3D, local: THREE.Vector3, r: number, dist: number, lift: number, target: HoloTarget, url: string | undefined, name: string, station?: { i: number; at: THREE.Vector3 }) {
  const { CAM, camera } = rp.k;
  const mesh = rp.pickMesh(new THREE.SphereGeometry(r, 12, 8), parent, local), at = station ? station.at.clone().add(local) : mesh.getWorldPosition(V()), f = rp.toCam(at);
  const src: Offer | undefined = url ? { url, ...(station && target.page ? { how: 'unfold', station: target } : {}), foot: () => at.clone().addScaledVector(f, 0.6).setY(at.y - 0.25), facing: f, span: 0.6, sheet: { parent: null, position: station ? at.clone().addScaledVector(f, 0.2) : at.clone().addScaledVector(f, .25).add(V(0, .47, 0)), quaternion: upright(f), size: station ? [1.2, 1.0] : [2.48, 2.6] } } : undefined;
  const pick: Pick = { mesh, surface: 'projection', steady: !station, station: station?.i, onFocus: target.setExpanded, name, verb: url ? rp.say('read') : rp.say('open'), bounds: rp.ball(mesh, r), pose: () => {
    const c = station ? at.clone() : mesh.getWorldPosition(V()); c.y += lift;
    const d = CAM.clone().sub(c); d.y *= 0.35;
    const narrow = camera.aspect < .89;
    const span = station ? (narrow ? 1.26 : 2.55) : (narrow ? 2.2 : 3.36);
    const far = CAM.distanceTo(c) * .95;
    const range = Math.max(dist * (narrow && station ? .86 : 1), span / (rp.tanV() * camera.aspect));
    const pos = c.clone().addScaledVector(d.normalize(), Math.min(far, range));
    target.frameCamera?.(pos, c, camera);
    return { pos, tgt: c };
  } };
  rp.picks.push(src ? rp.offers(pick, () => src) : pick);
}

function tabletop(rp: RoomPicks, direction: THREE.Vector3, corners: THREE.Vector3[], page: boolean) {
  const { camera } = rp.k, tgt = new THREE.Box3().setFromPoints(corners).getCenter(V());
  const right = V().crossVectors(V(0, 1, 0), direction).normalize(), up = V().crossVectors(direction, right);
  const tan = rp.tanV(), halfWidth = (page ? .81 : .76) * tan * camera.aspect, halfHeight = (page ? .64 : .56) * tan;
  const distance = Math.max(...corners.map((point) => {
    const offset = point.clone().sub(tgt);
    return offset.dot(direction) + Math.max(camera.near + .08, Math.abs(offset.dot(right)) / halfWidth, Math.abs(offset.dot(up)) / halfHeight);
  }));
  return { pos: tgt.clone().addScaledVector(direction, distance), tgt };
}

export function exhibitPick(rp: RoomPicks, f: Focus, i: number, room: RoomId) {
  const { text, scene, camera } = rp.k;
  const bodies = (f.boxes || []).map((b): ReadBody => ({ position: B(b.c), quaternion: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), b.turn || 0), size: [b.size[0], b.size[2], b.size[1]], reads: !!b.reads }));
  const boxes = bodies.map((b) => [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => V(x * b.size[0], y * b.size[1], z * b.size[2]).multiplyScalar(0.5).applyQuaternion(b.quaternion).add(b.position)))));
  const corners = boxes.flat();
  const page = bodies.length > 1 ? bodies.findIndex((b) => b.reads) : -1;
  const framed = page >= 0 ? boxes[page] : corners;
  const hull = corners.length ? new THREE.Box3().setFromPoints(corners).expandByScalar(0.03) : null;
  const mesh = rp.pickMesh(hull ? new THREE.BoxGeometry(...hull.getSize(V()).toArray()).translate(...hull.getCenter(V()).sub(B(f.c)).toArray()) : new THREE.SphereGeometry(f.r * 0.8, 12, 8), scene, B(f.c));
  const inspection = room === 'projects' ? study(text.exhibits?.[i]?.url, camera) : undefined;
  if (inspection?.key === 'clock') mesh.scale.y = .68;
  if (inspection?.key === 'wheel') {
    inspection.rig = maquette(scene, camera, still);
    rp.advance = inspection.rig.update;
  }
  const direction = page >= 0 ? V(0, 2.3, 1).applyQuaternion(bodies[page].quaternion) : B(f.dir);
  const d = inspection?.direction ?? direction.normalize(), dh = d.clone().setY(0).normalize(), c = mesh.position;
  const what = text.exhibits?.[i], lift = THREE.MathUtils.clamp(c.y - f.r * 0.45, 0.75, 1.25), url = what?.url;
  const among = (url: string): Offer => {
    const side = V().crossVectors(V(0, 1, 0), dh).normalize(), ext = (fn: (p: THREE.Vector3) => number) => framed.reduce(([lo, hi], p) => [Math.min(lo, fn(p)), Math.max(hi, fn(p))], [Infinity, -Infinity]);
    const [a0, a1] = ext((p) => p.dot(side)), [b0, b1] = ext((p) => p.dot(dh)), [y0, y1] = ext((p) => p.y), mid = side.clone().multiplyScalar((a0 + a1) / 2).addScaledVector(dh, (b0 + b1) / 2).setY((y0 + y1) / 2);
    return { url, bodies, foot: () => mid, facing: dh, span: THREE.MathUtils.clamp((a1 - a0) * 1.25, 0.6, 1.2),
      sheet: { parent: null, position: mid.clone().setY(y0), quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, dh.clone().negate(), V(0, 1, 0))), size: [a1 - a0, b1 - b0] } };
  };
  const src: Offer | undefined = url ? (bodies.length ? among(url) : { url, foot: () => c.clone().addScaledVector(dh, f.r * 0.75).setY(lift), facing: dh, span: 0.6,
    sheet: { parent: null, position: c.clone().addScaledVector(dh, f.r * 0.5), quaternion: upright(dh), size: [f.r * 1.3, f.r * 1.3] } }) : undefined;
  const bounds = bodies.length ? () => rp.k.reader?.offeredBy() === pick ? framed : corners : rp.ball(mesh, f.r * 0.8, what?.flat);
  const pick: Pick = { mesh, surface: 'model', inspection, steady: !!hull, cta: !!what?.cta, bounds, pose: () => hull ? tabletop(rp, d, framed, page >= 0) : inspection?.pose() ?? ({ pos: c.clone().addScaledVector(d, f.r / Math.min(rp.tanV(), rp.tanV() * camera.aspect) * 1.25), tgt: c }) };
  rp.named(pick, what?.name || rp.say('exhibit'), rp.looks(src));
  rp.picks.push(src ? rp.offers(pick, () => src) : pick);
}

export function telescopePick(rp: RoomPicks, observe?: (active: boolean, zoom: number) => void) {
  const { scene, info } = rp.k, instrument = info.telescope;
  if (!instrument) return;
  const head = B(instrument.head), axis = B(instrument.aim).sub(head).normalize();
  const mesh = rp.pickMesh(new THREE.BoxGeometry(.67, 1.33, 1.47), scene, head.clone().add(V(0, -.28, 0)));
  mesh.quaternion.setFromUnitVectors(V(0, 0, -1), axis);
  let zoom = 0;
  const levels = [1, 2, 4];
  rp.picks.push({
    mesh, surface: 'model', name: 'TELESCOPE', verb: 'VIEW EARTH', steady: true,
    pose: () => ({ pos: head.clone().addScaledVector(axis, -1.153), tgt: head.clone() }),
    current: () => zoom,
    options: levels.map((factor, i) => [factor + '×', () => { zoom = i; observe?.(true, factor); }]),
    onFocus(active) { zoom = 0; observe?.(active, 1); },
  });
}

export function contactPick(rp: RoomPicks, comms: Comms, title: string) {
  const { camera } = rp.k;
  rp.picks.push({ cta: true, steady: true, mesh: comms.hit, name: title.toUpperCase(), verb: comms.mode === 'links' ? rp.say('open') : rp.say('write'), onFocus: (on) => comms.setExpanded(on, camera),
    click: comms.click, cursor: comms.cursor, typing: comms.typing, pose: () => {
    const { size: [w, h], beside } = comms.frame();
    const c = comms.hit.getWorldPosition(V()), n = V(0, 0, 1).transformDirection(comms.hit.matrixWorld);
    const d = Math.max(h * (beside ? .89 : .78) / rp.tanV(), w / 2 * (beside ? 1.28 : 1.08) / (rp.tanV() * camera.aspect));
    return { pos: c.clone().addScaledVector(n, d), tgt: c };
  } });
}

export function readingPick(rp: RoomPicks, reader: Reader) {
  rp.picks.push(rp.reading = { mesh: reader.hit, reads: true, aside: true, name: '', verb: '', steady: true, live: () => !!reader.hit.parent?.visible && reader.available(), pose: reader.pose, typing: () => reader.state() !== 'closed', calm: reader.settled,
    back: reader.offeredBy, get backLabel() { return reader.offeredBy()?.returnLabel; }, url: reader.url, title: reader.title,
    onFocus: (on, next) => { if (on) return reader.read(); const by = reader.offeredBy(); reader.close(); if (!by || next !== by) { reader.offer(null); by?.left?.(); } } });
}

export function doorPick(rp: RoomPicks, id: RoomId, door: DoorInfo) {
  const { scene } = rp.k;
  const c = B(door.c), n = B(door.n).normalize(), mesh = rp.pickMesh(new THREE.BoxGeometry(2.4, 3.4, 2.4), scene, c);
  const lateral = V(-n.z, 0, n.x).normalize(), along = lateral.clone().multiplyScalar(1.2);
  const top = c.clone().setY(c.y + 1.7), foot = c.clone().setY(Math.max(0, c.y - 1.7));
  const eye = c.clone().addScaledVector(n, 4.2).setY(c.y + .5);
  if (id === 'writing') eye.addScaledVector(lateral, 2.6);
  const verb = door.stops ? rp.say('stops')?.replace('{n}', String(door.stops.length)) : door.to ? rp.say('enter') : rp.say('sealed');
  rp.picks.push({ mesh, door, name: door.label.toUpperCase(), verb,
    bounds: () => [top.clone().add(along), top.clone().sub(along), foot.clone().add(along), foot.clone().sub(along)],
    pose: () => ({ pos: eye.clone(), tgt: c.clone().setY(c.y + .25) }) });
}
