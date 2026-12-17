// The types of the station boundary: the Station, its records, the host callbacks and the raw room and pick objects.
import type * as THREE from 'three';

export type RoomId = string;
export type PickId = string;
export type PickKind = 'door' | 'terminal' | 'exhibit' | 'station' | 'contact' | 'thing';
export type ViewName = 'wide' | 'close';
export type ReaderState = 'closed' | 'scanning' | 'open';

export interface Readable<T> {
  get(): T;
  subscribe(fn: (value: T) => void): () => void;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WheelDrive { rpm: number; split: boolean; fold: boolean; angle: number; spread: number }

export type ExhibitCamera = {
  key: 'rover' | 'compute' | 'cloud' | 'wheel';
  eye: readonly number[];
  aim: readonly number[];
  span: [number, number];
  marks: readonly (readonly number[])[];
  drive?: WheelDrive;
};

export type OverlayPoints = readonly { x: number; y: number }[];

export interface ClockView {
  at: number;
  percent: number;
  rect: Rect;
}

export interface EnterOptions {
  signal?: AbortSignal;
  want?: string;
  selectedModel?: () => { model: string; study: boolean } | undefined;
}

export interface RoomStatus {
  id: RoomId | null;
  status: 'loading' | 'ready' | 'failed';
  progress: number;
  label: string;
  error?: string;
}

export interface Way {
  label: string;
  to: RoomId | '';
}

export interface Option {
  label: string;
  sub?: string;
}

export interface Focused {
  pick: PickId;
  name: string;
  verb: string;
  aside: boolean;
  steady: boolean;
  rotatable?: boolean;
  backLabel: string;
  tour: { index: number; count: number };
  ways: Way[];
  options: Option[] | null;
  current: number;
  list: boolean;
  canRead: boolean;
  retrieving?: boolean;
  offeredPath?: string;
  readLabel: string;
  typing: boolean;
  reads: boolean;
  url: string | null;
  title: string | null;
}

export interface Cue {
  pointer: string;
  touch: string;
  [kind: string]: string;
}

export interface StationPick {
  id: PickId;
  name: string;
  verb: string;
  kind: PickKind;
  path?: string;
  headline?: string;
  surface?: 'panel' | 'projection' | 'model';
  stops?: RoomId[];
  cta?: boolean;
  canRead: boolean;
  cue?: Cue;
}

export interface ReaderInfo {
  opening?: RoomId;
  source?: string;
  state: ReaderState;
  url: string | null;
  title: string | null;
  phone: boolean;
}

export interface ReaderFrame {
  width: number;
  height: number;
  transform: string;
  reveal: number;
}

export interface ContactLink {
  label: string;
  note: string;
  url: string;
}

export interface ContactLinkState {
  hover: boolean;
  focusVisible: boolean;
}

export interface ContactInfo {
  open: boolean;
  links: ContactLink[];
}

export interface PointerHow {
  scene?: boolean;
  steer?: boolean;
  at?: number;
}

export interface TurnFeel {
  SLOPE: number;
  WHEEL: number;
  LINE: number;
  VERTICAL: boolean;
  IDLE: number;
  LEAN: number;
  STEP: number;
  FLING: number;
}

export interface TurnApi {
  angle(): number;
  grab(): number;
  drag(angle: number): void;
  release(velocity?: number, lean?: number): void;
  step(direction: number): void;
  moving(): boolean;
  usable(): boolean;
  grip(): number;
  feel: TurnFeel;
}

export interface StationHost {
  labels?(): boolean;
  onLink(href: string | null): boolean | void;
  onShown?(): void;
  travel?(to: RoomId): void;
}

export interface Pose {
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
}

export interface Door {
  label: string;
  to?: RoomId;
  stops?: [string, RoomId | ''][];
}

export interface Source {
  url: string;
  how?: string;
  [key: string]: unknown;
}

export interface Pick {
  mesh: THREE.Mesh;
  pose(): Pose;
  surface?: StationPick['surface'];
  inspection?: {
    readonly key: string;
    reset(): void;
    settled(): boolean;
    move(dx: number, dy: number): void;
    place(pos: THREE.Vector3, alpha: number): THREE.Vector3;
  };
  name?: string;
  verb?: string;
  cue?: Cue;
  door?: Door;
  options?: [string, () => void, string?][];
  current?(): number;
  list?: boolean;
  enter?(): Pick | null;
  enterTarget?(): THREE.Object3D | null;
  enterLabel?: string;
  onFocus?(on: boolean, next?: Pick | null): void;
  source?(): Source | null;
  returnLabel?: string;
  back?(): Pick | null;
  backLabel?: string;
  url?(): string | null;
  title?(): string | null;
  reads?: boolean;
  aside?: boolean;
  steady?: boolean;
  live?(): boolean;
  calm?(): boolean;
  typing?(): boolean;
  click?(uv: THREE.Vector2): string | null | void;
  cursor?(uv: THREE.Vector2): string;
  cta?: boolean;
  station?: number;
  bounds?(): THREE.Vector3[];
  left?(): void;
}

export interface RoomInfo {
  fov?: number;
  floor: { rough: [number, number] };
  exposure?: number;
  [key: string]: unknown;
}

export interface RoomText {
  path: string;
  title: string;
  nav: string;
  kicker: string;
  headline: string[];
  sub: string[];
  facts: [string, string][];
  close: string;
  loading: string;
  place?: string;
  cta?: string;
  ctaReads?: string;
  credit?: boolean;
  bright?: boolean;
  hint?: { until?: string; pointer?: string; touch?: string };
  [key: string]: unknown;
}

export interface Content {
  brand: string;
  credit: string;
  rooms: Record<RoomId, RoomText>;
  reader: Record<string, string>;
  display: Record<string, unknown> & { hint: Record<string, string> };
  [key: string]: unknown;
}

export interface SitePage {
  url: string;
  title: string;
  [key: string]: unknown;
}

export interface SiteData {
  posts: SitePage[];
  projects: SitePage[];
  profile: Record<string, unknown> | null;
}

export interface Volume {
  slug: string;
  title: string;
  url: string;
}

export interface RawTurn {
  angle(): number;
  front(): number;
  settled(): boolean;
  moving(): boolean;
  byHand(): boolean;
  heading(): number | null;
  grab(): number;
  drag(angle: number): void;
  release(velocity?: number, lean?: number): void;
  to(i: number, now?: boolean): void;
  step(direction: number): void;
  nudge(r: number): void;
  grip(camera: THREE.PerspectiveCamera, height: number): number;
}

export interface RawReader {
  revealNow(): void;
  state(): ReaderState;
  url(): string | null;
  title(): string | null;
  offeredBy(): Pick | null;
  content(ready: boolean, headHeight?: number): void;
  frame(): ReaderFrame | null;
}

export interface RawContact {
  expanded(): boolean;
  links(): ContactLink[];
  field(): [HTMLCanvasElement, number, number, number, number] | null;
  linkRect(index: number): [number, number, number, number] | null;
  setLinkState(index: number | null, state: ContactLinkState): void;
  area(camera: THREE.Camera, out: Float32Array): boolean;
}

export interface SunState {
  sunVP: THREE.Matrix4;
  sunE: THREE.Vector3;
  sun: THREE.Vector3;
  portal: THREE.Vector3;
  axis: THREE.Vector3;
}

export interface RoomLight {
  readonly shadow: THREE.Texture;
  readonly density: number;
  readonly dust: number;
  readonly reach: number;
  readSun(into: SunState): void;
  showCone(visible: boolean): void;
  litDust(on: boolean): void;
}

export interface Room {
  id: RoomId;
  info: RoomInfo;
  scene: THREE.Scene;
  picks: Pick[];
  floors: THREE.Object3D[];
  hidden: THREE.Object3D[];
  CAM: THREE.Vector3;
  TGT: THREE.Vector3;
  CLOSE: THREE.Vector3;
  CLOSE_TGT: THREE.Vector3;
  arc: number;
  exposure: number;
  chart: { draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void; dispose(): void } | null;
  reader: RawReader | null;
  routeCard?(index: number): { image: HTMLCanvasElement; rect: Rect; label: string } | null;
  projectionCover?: THREE.IUniform<number>;
  eyepiece?: { mesh: THREE.Mesh; iris: THREE.IUniform<number>; contains(x: number, y: number): boolean } | null;
  comms: RawContact | null;
  drone?: THREE.Object3D;
  terminal: Pick | null;
  volumes: Volume[];
  turn: RawTurn | null;
  reads(url: string | null | undefined): boolean;
  heldVolume(): number;
  read(url: string, fly: boolean, source?: string): Promise<Pick | null>;
  prepass: ((renderer: THREE.WebGLRenderer) => void) | null;
  capture: ((renderer: THREE.WebGLRenderer) => void) | null;
  light: RoomLight | null;
  update(t: number): void;
  dispose(): void;
}

export interface Mode {
  room: RoomId | undefined;
  hdr: boolean;
  tier: number;
  msaa: number;
  scale: number;
  size: string;
  mirror: string;
  fx: 'full' | 'cheap' | 'off';
}

export interface StationDebug {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  post: unknown;
  gov: unknown;
  series: number[];
  readonly room: Room | null;
  readonly turn: (RawTurn & { grip(): number }) | null;
  setFocus(pick?: Pick | null): void;
  ready(): number;
  volumes(): { slug: string; title: string }[];
  held(): string | null;
  mode(): Mode;
  lightFrame?(eye: [number, number, number], at: [number, number, number], t: number): void;
  modules?: Record<string, unknown>;
}

export interface Station {
  start(): void;
  dispose(): void;

  enter(id: RoomId, options?: EnterOptions): Promise<void>;
  room: Readable<RoomStatus>;
  reads(url: string | null | undefined): boolean;
  readonly volumesCount: number;

  focus(pick: PickId | null, opts?: { travel?: boolean; destination?: RoomId; now?: boolean }): void;
  back(): void;
  step(direction: 1 | -1): void;
  focused: Readable<Focused | null>;
  choose(option: number): void;
  travel(to: RoomId): void;
  read(pick?: PickId): boolean;

  picks: Readable<StationPick[]>;
  pointed: Readable<PickId | null>;
  rectOf(pick: PickId): Rect | null;
  soundPoint?(pick: PickId | null): [number, number, number] | null;
  gliding: Readable<boolean>;
  wideAtRest: Readable<boolean>;
  hintTurnDone: Readable<boolean>;

  reader: Readable<ReaderInfo>;
  previewRead(room: RoomId, url: string | null): void;
  readAt(url: string, options?: { fly?: boolean; source?: string }): Promise<boolean>;
  closeReader(): void;
  jump(anchor: string): void;
  readerScrollTo(anchor: string): void;
  frameOf(what: 'reader'): ReaderFrame | null;
  routeCard?(): { image: HTMLCanvasElement; rect: Rect; label: string } | null;
  setReaderContentReady(ready: boolean, headHeight?: number): void;

  contact: Readable<ContactInfo>;
  contactField(): { image: HTMLCanvasElement; rect: Rect } | null;
  contactLinkRect(index: number): Rect | null;
  setContactLinkState(index: number | null, state: ContactLinkState): void;

  setCovered(region: 'bar', rect: Rect | null): void;

  view: Readable<ViewName>;
  setView(view: ViewName, options?: { now?: boolean }): void;
  readonly turn: TurnApi | null;
  onFrame(callback: (seconds: number) => void): () => void;

  pointer(x: number, y: number, type: string, how?: PointerHow): void;
  pointerGone(): void;
  orbit?(horizontal: number, vertical: number): void;
  observeClock?(position: number | null, animate?: boolean): void;
  clockView?(): ClockView | null;
  demonstrate?(model: ExhibitCamera | null, rect?: Rect): void;
  annotations?(): OverlayPoints | null;
  tilt(gamma: number, beta: number): void;
  tap(x: number, y: number): void;
  setActive(on: boolean): void;
  resize(width: number, height: number, dpr: number): void;
  setHidden(hidden: boolean): void;

  debug: StationDebug;
}
