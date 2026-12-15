// The catalogue camera tracks a delivery within the limits of its gimbal.
import * as THREE from 'three';
import { smoothstep } from '../kit/motion.ts';

export function trackDelivery(head: THREE.Object3D) {
  const natural = head.quaternion.clone(), turn = new THREE.Quaternion(), desired = new THREE.Quaternion();
  const forward = new THREE.Vector3(), toward = new THREE.Vector3();
  const rest = new THREE.Quaternion(), intent = new THREE.Quaternion();
  let previous = -1;
  return {
    restore() { head.quaternion.copy(natural); },
    follow(t: number, drone?: THREE.Vector3) {
      const dt = t - previous;
      natural.copy(head.quaternion);
      desired.identity();
      const reset = previous < 0 || dt <= 0 || dt > .48;
      if (reset) { turn.identity(); intent.identity(); }
      previous = t;
      if (drone && t > 0) {
        const distance = toward.subVectors(drone,head.position).length();
        forward.set(0,-1,0).applyQuaternion(natural);
        toward.normalize();
        const seen = smoothstep(.14,.71,forward.dot(toward))*(1-smoothstep(3.6,6.4,distance));
        desired.setFromUnitVectors(forward,toward);
        desired.slerp(rest,1-seen*Math.min(.90,.72/Math.max(.001,desired.angleTo(rest))));
      }
      if (!reset) {
        intent.slerp(desired,1-Math.exp(-12*dt));
        const distance = turn.angleTo(intent);
        const limit = drone ? 1.75 : 2.1;
        if (distance > 1e-7) turn.slerp(intent,Math.min(limit*dt/distance,1-Math.exp(-9.2*dt)));
      }
      head.quaternion.premultiply(turn);
    },
  };
}
