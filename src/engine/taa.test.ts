// Unit tests of the temporal anti-aliasing helpers: the jitter sequence, the jittered projection and the camera restore.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { JITTER, Taa, jitterProjection } from './taa.ts';

describe('taa', () => {
  it('uses the first sixteen Halton (2, 3) points around the pixel centre', () => {
    expect(JITTER).toHaveLength(16);
    expect(JITTER[0]).toEqual([0, 1 / 3 - 0.5]);
    expect(JITTER[1][0]).toBeCloseTo(-0.25, 12);
    expect(JITTER[1][1]).toBeCloseTo(2 / 3 - 0.5, 12);
    for (const [x, y] of JITTER) { expect(Math.abs(x)).toBeLessThan(0.5); expect(Math.abs(y)).toBeLessThan(0.5); }
    expect(new Set(JITTER.map((j) => j.join())).size).toBe(16);
  });

  it('moves a projected point by the jitter in pixels', () => {
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 3000); cam.updateProjectionMatrix();
    const w = 1920, h = 1080, p = new THREE.Vector3(0.4, -0.2, -5);
    const a = p.clone().applyMatrix4(cam.projectionMatrix);
    const m = jitterProjection(cam.projectionMatrix.clone(), 0.25, -0.375, w, h);
    const b = p.clone().applyMatrix4(m);
    expect(((a.x - b.x) * w) / 2).toBeCloseTo(0.25, 6);
    expect(((a.y - b.y) * h) / 2).toBeCloseTo(-0.375, 6);
  });

  it('restores the camera after a jittered frame and walks the sequence from a reset', () => {
    const taa = new Taa({ type: THREE.HalfFloatType }, null);
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 3000); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const before = cam.projectionMatrix.clone(), inv = cam.projectionMatrixInverse.clone(), seen: number[][] = [];
    for (let i = 0; i < 20; i++) {
      taa.begin(cam, 960, 540);
      expect(cam.projectionMatrix.equals(before)).toBe(false);
      seen.push(taa.jitter.toArray());
      taa.end(cam);
      expect(cam.projectionMatrix.equals(before)).toBe(true);
      expect(cam.projectionMatrixInverse.equals(inv)).toBe(true);
      taa.frame++;
    }
    expect(seen[16]).toEqual(seen[0]);
    taa.reset();
    taa.begin(cam, 960, 540); taa.end(cam);
    expect(taa.jitter.toArray()).toEqual(seen[0]);
    taa.dispose();
  });

  it('reports the memory of its targets', () => {
    const half = new Taa({ type: THREE.HalfFloatType }, null), packed = new Taa({ type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat }, null);
    half.setSize(960, 540, 1920, 1080); packed.setSize(1920, 1080, 1920, 1080);
    expect(half.bytes()).toEqual({ history: 2 * 1920 * 1080 * 8, motion: 480 * 270 * 4, depth: 960 * 540 * 4 });
    expect(packed.bytes()).toEqual({ history: 2 * 1920 * 1080 * 4, motion: 960 * 540 * 4, depth: 1920 * 1080 * 4 });
    half.dispose(); packed.dispose();
  });
});
