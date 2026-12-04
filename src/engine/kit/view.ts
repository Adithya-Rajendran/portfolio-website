// Camera pieces: the tangent of half a field of view and the ray through a point of the screen.
import * as THREE from 'three';

const ndc = new THREE.Vector2();

export const tanHalf = (fov: number): number => Math.tan(THREE.MathUtils.degToRad(fov / 2));

export function aimRay(ray: THREE.Raycaster, camera: THREE.Camera, x: number, y: number, width: number, height: number): THREE.Raycaster {
  ray.setFromCamera(ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1), camera);
  return ray;
}
