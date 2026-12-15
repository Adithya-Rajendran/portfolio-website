// Speed, travel limits and the return position of the catalogue camera.
import * as THREE from 'three';
import { expect, test } from 'vitest';
import { trackDelivery } from './attention.ts';

test('the catalogue camera follows the drone and returns to its park position', () => {
  const head = new THREE.Bone();
  head.position.set(3.25,1.56,-2.32);
  head.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),new THREE.Vector3(-.67,-.56,.44).normalize());
  const neutral = head.quaternion.clone(), glance = trackDelivery(head);
  const passing = new THREE.Vector3(.8,1.93,-1.35);
  const behind = new THREE.Vector3(5.2,2,-2.8);
  const frame = (t: number, target?: THREE.Vector3) => {
    glance.restore();
    expect(head.quaternion.angleTo(neutral)).toBeLessThan(.0001);
    glance.follow(t,target);
    return head.quaternion.angleTo(neutral);
  };
  expect(frame(0,passing)).toBeLessThan(.0001);
  for (let n=1; n<=60; n++) expect(frame(n/60,behind)).toBeLessThan(.0001);
  let last = 0;
  for (let n=61; n<360; n++) {
    const angle = frame(n/60,passing);
    expect(angle).toBeLessThan(.721);
    expect(Math.abs(angle-last)*60).toBeLessThan(1.751);
    last = angle;
  }
  for (let n=360; n<=420; n++) expect(frame(n/60,passing)).toBeGreaterThan(.29);
  for (let n=421; n<600; n++) frame(n/60,passing);
  expect(frame(10,passing)).toBeGreaterThan(.29);
  for (let n=601; n<=690; n++) frame(n/60);
  expect(frame(11.52)).toBeLessThan(.0002);
  expect(frame(0)).toBeLessThan(.0001);
});
