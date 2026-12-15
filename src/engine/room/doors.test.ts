// Approach and framing tests for all seven physical doors in the exported rooms.
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import type { SceneInfo } from './info.ts';
import { RoomPicks, doorPick } from './picks.ts';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('./phases.ts', () => ({ still: false }));

for (const id of ['lobby', 'projects', 'writing', 'about', 'experience', 'comms']) {
  test(id + ' door views keep the sign and threshold in frame on desktop and phones', () => {
    const info: SceneInfo = JSON.parse(readFileSync(new URL('../../../assets-src/' + id + '/scene.json', import.meta.url), 'utf8'));
    const camera = new PerspectiveCamera();
    const rp = new RoomPicks({ info, camera, scene: new Scene(), CAM: new Vector3(), TGT: new Vector3(), display: {},
      text: { title: '', nav: '', kicker: '', headline: [], sub: [], facts: [], close: '', loading: '', path: '', screens: { list: [], footer: '' } },
      reader: null, drone: null, comms: null, volumes: [], routeMap: null });
    for (const door of info.doors ?? []) doorPick(rp, id, door);
    expect(rp.picks).toHaveLength(id === 'lobby' ? 2 : 1);
    for (const [index, pick] of rp.picks.entries()) {
      const [nx, ny] = info.doors![index].n;
      for (const [aspect, fov] of [[16 / 9, info.fov ?? 50], [320 / 800, 96], [320 / 880, 96]]) {
        camera.aspect = aspect;
        camera.fov = fov;
        camera.updateProjectionMatrix();
        const { pos, tgt } = pick.pose();
        const offset = pos.clone().sub(tgt);
        expect(offset.dot(new Vector3(nx, 0, -ny))).toBeCloseTo(4.2);
        expect(offset.dot(new Vector3(ny, 0, nx))).toBeCloseTo(id === 'writing' ? 2.6 : 0);
        camera.position.copy(pos);
        camera.lookAt(tgt);
        camera.updateMatrixWorld();
        for (const corner of pick.bounds!()) {
          const { x, y, z } = corner.project(camera);
          expect(Math.max(Math.abs(x), Math.abs(y), Math.abs(z))).toBeLessThan(1);
        }
      }
    }
  });
}
