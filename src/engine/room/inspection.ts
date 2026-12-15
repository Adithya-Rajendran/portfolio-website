// Joint targets for the two chess-clock measurements and the repeat reading.
import * as THREE from 'three';
import cal from '../../../blender/inspection.json' with { type: 'json' };
import { B, V } from '../kit/index.ts';
import { smoothstep } from '../kit/motion.ts';
import type { SceneInfo } from './info.ts';

const [reach,,height] = cal.joints[3], pivot = cal.joints[0][2];
const bearing = THREE.MathUtils.degToRad(cal.heading);

function reading(side: number, elevation: number) {
  const [x,y,z] = cal.clock, [u,v,w] = cal.button;
  const a = x-cal.dial*side-u, b = y+cal.bezel+w, c = z+v+cal.stroke*side;
  const yaw = Math.atan2(b,a);
  const lift = THREE.MathUtils.degToRad(elevation);
  const radius = reach*Math.cos(lift) - (height-pivot)*Math.sin(lift);
  const up = pivot + reach*Math.sin(lift) + (height-pivot)*Math.cos(lift);
  const tilt = -Math.atan2(radius-Math.hypot(a,b),up-c) - lift;
  return { yaw, lift, tilt };
}

const first = reading(-1, 11), second = reading(1, -6.5);

export function mountArm(scene: THREE.Scene, info: SceneInfo, parts: THREE.Mesh[]) {
  const center = info.focus?.[1]?.c;
  if (!parts.length || !center) return null;
  const axis = new THREE.Group(), arm = new THREE.Group(), lens = new THREE.Group();
  axis.name = 'Clock inspection';
  arm.name = 'Shoulder';
  lens.name = 'Imager';
  axis.position.copy(B([center[0]+cal.offset[0],center[1]+cal.offset[1],cal.pedestal+pivot]));
  axis.rotation.y = bearing;
  lens.position.copy(V(reach,height-pivot,0));
  scene.add(axis);
  axis.add(arm);
  arm.add(lens);
  axis.updateMatrixWorld(true);
  for (const part of parts) {
    (part.userData.arm === 'wrist' ? lens : arm).attach(part);
    part.updateMatrix();
  }
  return (elapsed: number) => {
    const t = elapsed % 14;
    const ready = smoothstep(.82,2.12,t) - smoothstep(11.38,13.32,t);
    const check = smoothstep(3.1,4.19,t) - smoothstep(9.18,10.43,t);
    const start = ready - check;
    axis.rotation.y = bearing + first.yaw*start + second.yaw*check;
    arm.rotation.z = first.lift*start + second.lift*check;
    lens.rotation.z = first.tilt*start + second.tilt*check;
  };
}
