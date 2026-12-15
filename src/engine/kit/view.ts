// Camera projection, screen rays and cropping of a displayed frame.
import * as THREE from 'three';

const ndc = new THREE.Vector2();

export const tanHalf = (fov: number): number => Math.tan(THREE.MathUtils.degToRad(fov / 2));

export function coverView(frame: THREE.PerspectiveCamera, sourceAspect: number, targetAspect: number) {
  const view = new THREE.PerspectiveCamera().copy(frame, false);
  const ratio = sourceAspect / targetAspect;
  view.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(Math.max(1, ratio), Math.max(1, 1 / ratio), 1));
  view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
  return view;
}

export function aimRay(ray: THREE.Raycaster, camera: THREE.Camera, x: number, y: number, width: number, height: number): THREE.Raycaster {
  ray.setFromCamera(ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1), camera);
  return ray;
}
