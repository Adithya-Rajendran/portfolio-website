// The Library reuses the original GLB surface slots for bound covers and the catalogue.
import type * as THREE from 'three';

export interface ScreenVolume {
  title: string;
  date: string;
  minutes: number;
}

export interface ScreenCard {
  layout: string;
  title: string;
  rev?: number;
  volumes: ScreenVolume[];
  selected: number;
  called: string;
  empty: string;
  name: string;
  meta: string;
  text?: string;
  cta?: string;
  url?: string;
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

export async function coverPainter(library: boolean) {
  if (library) return (await import('./library.ts')).createLibrary;
  return (): Screens => ({ materials: [], update() {}, dispose() {} });
}
