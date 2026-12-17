// The types of the reader and its openings: the read source, the opening kit, the opening ways and the reader object.
import type * as THREE from 'three';
import type { Pick, Pose, RawReader } from './types.ts';

export type Span = readonly [number, number];
export type ReaderText = Readonly<Record<string, string>>;
export type Light = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra?: THREE.ShaderMaterialParameters) => THREE.ShaderMaterial;

export interface ReadSheet {
  parent: THREE.Object3D | null;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  size: readonly [number, number];
  top?: boolean;
}

export interface ReadBody {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  size: readonly [number, number, number];
  reads?: boolean;
}

export interface ReadStation {
  page?: THREE.Sprite | null;
  holder?: THREE.Object3D | null;
}

export interface ReadSource {
  url: string;
  how?: string;
  word?: string;
  foot(): THREE.Vector3;
  facing: THREE.Vector3;
  span?: number;
  sheet: ReadSheet;
  bodies?: readonly ReadBody[];
  station?: ReadStation;
}

export interface OpeningKit {
  root: THREE.Group;
  anchor: THREE.Object3D;
  camera: THREE.PerspectiveCamera;
  panel: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  light: Light;
  ramp(t: number, span: Span): number;
  ease(u: THREE.IUniform<number>, to: number, k: number): number;
  still: boolean;
  text: ReaderText;
  uSize: THREE.IUniform<THREE.Vector2>;
  uPhone: THREE.IUniform<number>;
  uOpen: THREE.IUniform<number>;
  uFrom: THREE.IUniform<number>;
  uReveal: THREE.IUniform<number>;
  uHead: THREE.IUniform<number>;
  uVeil: THREE.IUniform<number>;
  uGrown: THREE.IUniform<number>;
}

export interface OpeningTick {
  on: boolean;
  T: number;
  t: number;
  dt: number;
}

export interface Opening {
  asks: boolean;
  waits?: boolean;
  word: string | null;
  from: number;
  ACT: Span;
  UNFOLD: Span;
  REVEAL: Span;
  BEAM?: number;
  quiet?(): boolean;
  lay(s: ReadSource | null): void;
  start?(): void;
  update(tick: OpeningTick): void;
  shape?(T: number): void;
  beam?(p: THREE.Vector3, q: THREE.Vector3, s: ReadSource): boolean;
  dispose(retire?: (material: THREE.Material) => void): void;
}

export interface ReaderOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  text: ReaderText;
  onShown?(): void;
  clearance?(x0: number, x1: number, markerTop?: number): number;
  titleOf(path: string): string | null;
  view(): [number, number];
  pointer(): [number, number] | null;
}

export interface Reader extends RawReader {
  root: THREE.Group;
  hit: THREE.Mesh;
  update(t: number): void;
  read(): boolean;
  close(): void;
  pose(): Pose;
  offer(fn: (() => ReadSource | null) | null, by?: Pick | null): void;
  available(): boolean;
  settled(): boolean;
  dispose(retire?: (material: THREE.Material) => void): void;
}
