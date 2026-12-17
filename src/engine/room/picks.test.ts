// Library delivery, reader readiness and restoration of a shared article in its original room.
import { readFileSync } from 'node:fs';
import { Group, Mesh, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import type { Reader, ReadSource } from '../types-f4c.d.ts';
import type { Book, Drone } from '../types-f4d.d.ts';
import type { SceneInfo } from './info.ts';
import { RoomPicks, readingPick, screenPicks } from './picks.ts';
import type { ScreenCard } from '../screens.ts';

vi.mock('../dev.js', () => ({ params: () => new URLSearchParams() }));
vi.mock('./phases.ts', () => ({ still: false }));

function library() {
  const info: SceneInfo = JSON.parse(readFileSync(new URL('../../../assets-src/writing/scene.json', import.meta.url), 'utf8'));
  const volumes: Book[] = ['first', 'second'].map(slug => ({ slug, title: slug, url: '/' + slug + '/', minutes: 4, date: '', description: '', sections: [], tags: [] }));
  let open = -1, ready = true, source: (() => ReadSource | null) | null = null;
  const tray = new Group();
  const drone: Drone = {
    root: new Group(), size: [.42, .26], update: vi.fn(), fetch: vi.fn(), debug: vi.fn(), setEnv: vi.fn(),
    bring(i) { open = i; }, open: () => open, held: () => open, book: () => tray,
  };
  const reader: Reader = {
    root: new Group(), hit: new Mesh(), update: vi.fn(), read: () => true, close: vi.fn(),
    pose: () => ({ pos: new Vector3(), tgt: new Vector3() }), offer(fn) { source = fn; },
    available: () => ready && !!source?.(), settled: () => false, dispose: vi.fn(), revealNow: vi.fn(),
    state: () => 'closed', url: () => source?.()?.url ?? null, title: () => null, offeredBy: () => null, content: vi.fn(), frame: () => null,
  };
  const rp = new RoomPicks({ info, camera: new PerspectiveCamera(), scene: new Scene(), CAM: new Vector3(), TGT: new Vector3(), display: {},
    text: { title: '', nav: '', kicker: '', headline: [], sub: [], facts: [], close: '', loading: '', path: '', screens: { list: [], footer: '' } },
    reader, drone, comms: null, volumes, routeMap: null });
  readingPick(rp, reader);
  return { rp, reader, drone, allow: (value: boolean) => { ready = value; } };
}

test('a shared article restores the original object only when its path still matches', async () => {
  const { rp, reader } = library();
  rp.k.drone = null;
  const offered = vi.spyOn(reader, 'offer');
  const article = '/portfolio/robot-scene-memory/';
  const source = (name: string, url: string) => {
    const pick = rp.offers({ name, mesh: new Mesh(), pose: reader.pose }, () => rp.afloat(url));
    rp.picks.push(pick);
    return pick;
  };
  const wall = source('WALL', article);
  const camera = source('STEREO CAMERA', article);
  source('FIELD BOOK', '/about/');
  await rp.read(article, false, undefined, 'STEREO CAMERA');
  expect(offered.mock.lastCall?.[1]).toBe(camera);
  await rp.read(article, false, undefined, 'FIELD BOOK');
  expect(offered.mock.lastCall?.[1]).toBe(wall);
  await rp.read(article, false);
  expect(offered.mock.lastCall?.[1]).toBe(wall);
});

test('Read now interrupts the flight and opens the correct volume before the next software frame', async () => {
  const { rp, drone, reader } = library();
  const flight = rp.read('/first/', true, 1);
  expect(drone.fetch).toHaveBeenCalledWith(0);
  expect(drone.update).not.toHaveBeenCalled();
  const instant = rp.read('/second/#bench', false, 2);
  expect(rp.waiting).toBeNull();
  expect(drone.update).toHaveBeenCalledExactlyOnceWith(2);
  expect(await flight).toBeNull();
  expect(await instant).toBe(rp.reading);
  expect(reader.url()).toBe('/second/#bench');
  expect(await rp.read('/second/', false, 3)).toBe(rp.reading);
  expect(reader.url()).toBe('/second/');
});

test('a flight and a hardware arrival both wait for the tray on the next frame', async () => {
  const { rp, drone } = library();
  const flight = rp.read('/first/', true, 1);
  rp.arrive();
  expect(rp.waiting?.i).toBe(0);
  drone.bring(0);
  rp.arrive();
  expect(await flight).toBe(rp.reading);
  const hardware = rp.read('/second/', false);
  expect(rp.waiting?.i).toBe(1);
  rp.arrive();
  expect(await hardware).toBe(rp.reading);
  expect(drone.update).not.toHaveBeenCalled();
});

test('software delivery respects a busy reader and rejects unknown volumes', async () => {
  const { rp, drone, allow } = library();
  expect(await rp.read('/missing/', false, 0)).toBeNull();
  expect(drone.update).not.toHaveBeenCalled();
  allow(false);
  const request = rp.read('/first/', false, 0);
  expect(rp.waiting?.i).toBe(0);
  allow(true);
  rp.arrive();
  expect(await request).toBe(rp.reading);
});

test('the reading table opens one catalogue with every available article and requests a book from the drone', () => {
  const { rp, drone } = library();
  const { info, text, volumes } = rp.k;
  volumes.push(...['third', 'fourth'].map(slug => ({ ...volumes[0], slug, title: slug, url: '/' + slug + '/' })));
  text.screens.list = [{ layout: 'catalogue' }] as ScreenCard[];
  expect(info.screens).toEqual(['FX_screen0']);
  const mesh = new Mesh(new PlaneGeometry(.336, .466));
  mesh.userData.name = info.terminal!.screen;
  mesh.position.set(0, 1.07, -.99);
  mesh.rotation.x = -.68;
  mesh.updateMatrixWorld();
  screenPicks(rp, [{ mesh, screen: 0 }]);
  expect(rp.picks.filter(p => p.mesh === mesh)).toEqual([rp.terminal]);
  expect(rp.terminal?.options?.map(o => o[0])).toEqual(volumes.map(v => v.title));
  expect(drone.fetch).not.toHaveBeenCalled();
  rp.terminal!.onFocus!(true);
  rp.terminal!.options![1][1]();
  expect(drone.fetch).toHaveBeenLastCalledWith(1);
  expect(rp.terminal!.enterTarget!()).toBeNull();
  drone.bring(1);
  expect(rp.terminal!.enterTarget!()).toBe(drone.book());
  expect(rp.terminal!.enter!()).toBe(rp.reading);
  rp.terminal!.onFocus!(false);
  expect(drone.fetch).toHaveBeenLastCalledWith(null);
});
