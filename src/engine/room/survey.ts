// The stereo head sights two registration points, then holds for the measurement.
import * as THREE from 'three';
import { B, V } from '../kit/index.ts';
import { smoothstep } from '../kit/motion.ts';
import units from './machines.json';
import type { SceneInfo } from './info.ts';

type Sensor = NonNullable<SceneInfo['survey']>;
const turn = 2 * Math.PI;

export function bearing(info: Sensor, point: readonly number[]) {
  const [x, y, z] = info.center;
  const u = point[0] - x, v = point[1] - y;
  let angle = Math.atan2(v, u);
  angle += turn * Math.round((info.azimuth - angle) / turn);
  return { angle, elevation: Math.atan2(point[2] - z, Math.hypot(u, v)) };
}

export function mountSensor(scene: THREE.Scene, info: SceneInfo, optics: THREE.Mesh[]) {
  if (!info.survey || !optics.length) return null;
  const sensor = info.survey, atrium = !!info.holo;
  const gimbal = new THREE.Group();
  gimbal.name = 'Inspection camera';
  gimbal.position.copy(B(sensor.center));
  gimbal.rotation.order = 'YXZ';
  gimbal.rotation.y = sensor.azimuth;
  scene.add(gimbal);
  gimbal.updateMatrixWorld(true);
  for (const mesh of optics) {
    gimbal.attach(mesh);
    mesh.updateMatrix();
  }
  const subject = info.holo ?? info.focus?.[0]?.c;
  const rack = info.focus?.[2]?.c;
  const site = atrium ? units.lobby[0] : units.projects[0];
  if (!subject || !site || (!atrium && !rack)) throw new Error('Missing survey reference');
  const parked = site.datum;
  const instrument = [...parked];
  const a = bearing(sensor, subject);
  const rim = bearing(sensor, [subject[0]+2.303*Math.cos(Math.PI/16),subject[1]+2.303*Math.sin(Math.PI/16),.92]);
  const other = rack && bearing(sensor, rack);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(.023, 10), new THREE.MeshBasicMaterial({ color: 0xffa444 }));
  lamp.rotation.y = Math.PI / 2;
  lamp.position.copy(V(.136, .023, .092));
  gimbal.add(lamp);
  let last = -1;
  function update(elapsed: number, marker?: THREE.Vector3) {
    const gain = elapsed <= last || last < 0 ? 1 : 1 - Math.exp(-15*(elapsed-last));
    last = elapsed;
    instrument[0] += ((marker?.x ?? parked[0]) - instrument[0])*gain;
    instrument[1] += ((marker ? -marker.z : parked[1]) - instrument[1])*gain;
    instrument[2] += ((marker?.y ?? parked[2]) - instrument[2])*gain;
    const target = bearing(sensor, instrument);
    const b = other ?? target, c = atrium ? rim : target;
    const t = elapsed % (atrium ? 20 : 17);
    const confirm = atrium ? smoothstep(1, 2.2, t) - smoothstep(6, 7.85, t) : smoothstep(1.08, 3.04, t) - smoothstep(8, 10, t);
    const align = atrium ? smoothstep(10, 11.9, t) - smoothstep(16.25, 18.7, t) : smoothstep(3, 4, t) - smoothstep(6.25, 7.53, t);
    const blend = (k: 'angle' | 'elevation') => a[k] + (b[k]-a[k])*confirm + (c[k] - (atrium ? a[k] : b[k]))*align;
    gimbal.rotation.y = blend('angle');
    gimbal.rotation.z = blend('elevation');
    lamp.material.color.setRGB(confirm > .98 || align > .98 ? .15 : 2.4, 1.65, confirm > .98 || align > .98 ? 1.62 : .23);
  }
  update(0);
  return update;
}
