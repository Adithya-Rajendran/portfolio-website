// The types of a room's scene.json, of the words a room shows and of the options a room is built with.
import type * as THREE from 'three';
import type { Cue, RoomId, RoomText } from '../types.ts';
import type { ScreenSet } from '../screens.ts';
import type { HologramText } from '../hologram.ts';
import type { RouteStop } from '../routemap.ts';
import type { Book, CommsText } from '../types-f4d.d.ts';
import type { Mirror } from '../mirror.ts';
import type { TextureIndex } from './bundles.ts';

export type Vec = readonly number[];

export type Lamp = { name?: string; pos: Vec; radius: number; intensity: [number, number, number] }
  & ({ dir?: undefined } | { dir: Vec; cos: number; smooth: number });

export type Probe = { groups?: string[]; bounds: { min: Vec; max: Vec }; range: number; width: number; height: number }
  & ({ probes: { origin: Vec }[] } | { probes?: undefined; origin: Vec });

export type Focus = { c: Vec; r: number; dir: Vec; boxes?: { c: Vec; size: Vec; turn?: number; reads?: boolean }[] };

export type DoorInfo = { c: Vec; n: Vec; label: string; to?: RoomId; stops?: [string, RoomId | ''][] };

export type SceneInfo = {
  v?: number; model_v?: string; fov?: number; exposure?: number; mobile_model?: boolean; model_gzip?: boolean;
  cam: Vec; tgt: Vec; close?: Vec; close_tgt?: Vec; sun?: Vec;
  portal?: Vec; portal_r?: number; backdrop_fov?: number; y0?: number;
  shafts?: { density?: number; dust?: number; reach?: number };
  hdr_range: number; em_range?: number;
  em: Record<string, { color: [number, number, number]; strength: number }>;
  groups?: string[];
  floor: { ior: number; rough: [number, number]; tile: number };
  chand?: { pivot: Vec; center?: Vec; phases?: number[]; layered?: string[]; spin?: Record<string, number> };
  spin?: { axis: Vec; period?: number; sun_e?: readonly [number, number, number]; half?: number; phases: number; layered?: string[] };
  irradiance?: string[];
  finish?: { groups: string[] };
  lights?: Lamp[];
  probe?: Probe;
  map?: { c: Vec; r: number };
  survey?: { center: Vec; azimuth: number };
  telescope?: { head: Vec; aim: Vec };
  earth?: { c: Vec; u: Vec; r: number };
  holo?: Vec;
  screens?: string[];
  terminal?: { screen: string; pos: Vec; tgt: Vec };
  drone?: { dock: Vec; deliver: Vec; slots: Vec[] };
  comms?: { c: Vec; facing: Vec };
  focus?: Focus[];
  doors?: DoorInfo[];
  tex_layers?: Record<string, number>;
  tex_split?: { drop: number; cut?: Record<string, number> };
  tex_mobile?: TextureIndex;
  tex_stream?: TextureIndex;
};

export type Exhibit = { name?: string; url?: string; cta?: boolean; flat?: boolean };

export type RoomWords = RoomText & {
  screens: ScreenSet;
  volumes?: Book[];
  stations?: RouteStop[];
  exhibits?: Exhibit[];
  hologram?: HologramText;
  comms?: CommsText;
  cue?: Cue;
};

export interface RoomOptions {
  signal?: AbortSignal;
  renderer: THREE.WebGLRenderer;
  software?: boolean;
  camera: THREE.PerspectiveCamera;
  mirror: Mirror;
  maxAniso: number;
  onProgress(fraction: number): void;
  onShown?(): void;
  clearance?(x0: number, x1: number, markerTop?: number): number;
  titleOf(path: string): string | null;
  view(): [number, number];
  pointer(): [number, number] | null;
  want?: string;
  change?: boolean;
  words?: Readonly<Record<string, string>>;
  display: Readonly<Record<string, unknown>>;
}

export function isRoomWords(text: RoomText): text is RoomWords {
  return typeof text.screens === 'object' && text.screens !== null;
}
