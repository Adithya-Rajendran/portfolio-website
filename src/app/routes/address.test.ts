// Unit tests of the room and the reading that an address names, and of the switches that an address keeps.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { linkedModel } from '../../content/locations.ts';
import { addresses, keptSearch, split } from './address.ts';

const content = JSON.parse(readFileSync(new URL('../../../public/content.json', import.meta.url), 'utf8'));
const { roomAt, route, urlFor } = addresses(content.rooms, '?shot=hero');
const at = (pathname: string, hash = '') => route({ pathname, hash });

describe('route', () => {
  test('the root is the lobby with nothing to read', () => {
    expect(at('/')).toEqual({ id: 'lobby', read: null });
  });

  test('a room path names the room', () => {
    expect(at('/blog/')).toEqual({ id: 'writing', read: null });
    expect(at('/portfolio/')).toEqual({ id: 'projects', read: null });
    expect(at('/contact/')).toEqual({ id: 'comms', read: null });
  });

  test('the index.html of a room is the room', () => {
    expect(at('/about/index.html')).toEqual({ id: 'about', read: null });
    expect(at('/blog/my-homelab/index.html')).toEqual({ id: 'writing', read: '/blog/my-homelab/' });
  });

  test('a path without its last slash names the same room', () => {
    expect(at('/experience')).toEqual({ id: 'experience', read: null });
  });

  test('a path under a room is a reading in that room', () => {
    expect(at('/blog/my-homelab/')).toEqual({ id: 'writing', read: '/blog/my-homelab/' });
    expect(at('/portfolio/homelab', '#setup')).toEqual({ id: 'projects', read: '/portfolio/homelab/#setup' });
  });

  test('a section of the room page is a reading, an empty hash is not', () => {
    expect(at('/about/', '#focus')).toEqual({ id: 'about', read: '/about/#focus' });
    expect(at('/about/', '#')).toEqual({ id: 'about', read: null });
  });

  test('an unknown path is the lobby with nothing to read', () => {
    expect(at('/nowhere/at-all/')).toEqual({ id: 'lobby', read: null });
  });

  test('a fragment of the lobby is a place in the page, not a reading', () => {
    expect(at('/', '#top')).toEqual({ id: 'lobby', read: null });
  });
});

describe('roomAt', () => {
  test('gives the room and the first part of the path', () => {
    expect(roomAt('/blog/my-homelab/')).toEqual(['writing', '/blog/']);
    expect(roomAt('/')).toEqual([null, '/']);
    expect(roomAt('/nowhere/')).toEqual([null, '/nowhere/']);
  });
});

describe('the switches of an address', () => {
  test('a room query names nothing and is not kept', () => {
    expect(keptSearch(new URLSearchParams([['room', 'about'], ['shot', 'hero']]))).toBe('?shot=hero');
    expect(keptSearch(new URLSearchParams([['room', 'about']]))).toBe('');
  });

  test('only a model in the fabrication bay can be opened directly, and it stays in that room', () => {
    const s = '?view=3d&model=robot-scene-memory';
    expect(linkedModel('/portfolio/', s)).toBe('robot-scene-memory');
    expect(keptSearch(new URLSearchParams(s + '&try=1'))).toBe('?view=3d');
    expect(keptSearch(new URLSearchParams(s))).toBe('?view=3d');
    expect(linkedModel('/portfolio/', '?view=read&model=robot-scene-memory')).toBeUndefined();
    expect(linkedModel('/portfolio/robot-scene-memory/', s)).toBeUndefined();
    expect(linkedModel('/blog/', s)).toBeUndefined();
    for (const value of ['x', 'toString', '__proto__', 'homelab/../']) {
      expect(linkedModel('/portfolio/', '?view=3d&model=' + value)).toBeUndefined();
    }
  });

  test('the address of a room keeps the switches', () => {
    expect(urlFor('writing')).toBe('/blog/?shot=hero');
    expect(addresses(content.rooms).urlFor('lobby')).toBe('/');
  });

  test('split gives the parts of an address', () => {
    expect(split('/blog/a/?shot=hero#b')).toEqual({ pathname: '/blog/a/', search: '?shot=hero', hash: '#b' });
  });
});
