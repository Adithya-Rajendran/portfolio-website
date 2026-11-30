// The types of the Library's drone and of the Contact room's field of light and links.
import type * as THREE from 'three';
import type { RawContact } from './types.ts';

export interface BookSection {
  level: number;
  title: string;
}

export interface Book {
  slug: string;
  url: string;
  title: string;
  date: string;
  minutes: number;
  description: string;
  sections: BookSection[];
  tags: string[];
}

export interface DroneOptions {
  scene: THREE.Object3D;
  dock: THREE.Vector3;
  deliver: THREE.Vector3;
  slots: THREE.Vector3[];
  volumes: Book[];
}

export interface Drone {
  root: THREE.Group;
  size: [number, number];
  lit?: THREE.WebGLRenderTarget;
  update(t: number): void;
  fetch(i: number | null | undefined): void;
  bring(i: number, on?: boolean): void;
  debug(i: number, on?: boolean): void;
  setEnv(tex: THREE.Texture): void;
  open(): number;
  held(): number;
  book(): THREE.Group | null;
}

export interface CommsStandby {
  kicker?: string;
  invite?: string;
}

export interface CommsText {
  title: string;
  name?: string;
  links?: [string, string][];
  writeNote?: string;
  opens?: string;
  standby?: CommsStandby;
  intro?: string;
  invitation?: string;
  openTo?: string;
  seeking?: string[];
}

export interface CommsOptions {
  scene: THREE.Object3D;
  center: THREE.Vector3;
  facing: THREE.Vector3;
  text: CommsText;
  window?: unknown;
  out?: unknown;
}

export interface CommsFrame {
  size: [number, number];
  beside: boolean;
}

export interface Comms extends RawContact {
  root: THREE.Group;
  hit: THREE.Mesh;
  drone: THREE.Group;
  mode: 'links';
  frame(): CommsFrame;
  setExpanded(on: boolean, camera?: THREE.Camera | null): void;
  click(uv: THREE.Vector2): void;
  cursor(uv: THREE.Vector2): string;
  typing(): boolean;
  setEnv(env: THREE.Texture): void;
  update(t: number, dt: number): void;
  dispose(): void;
}
