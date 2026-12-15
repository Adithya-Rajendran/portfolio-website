// The room and the reading that an address of the site names, and the address of a room with the switches it keeps.
import type { RoomId } from '../../engine/types.ts';

export interface Place {
  id: RoomId;
  read: string | null;
}

export interface Where {
  pathname: string;
  hash: string;
}

export interface Addresses {
  roomAt(pathname: string): [RoomId | null, string];
  route(where: Where): Place;
  urlFor(id: RoomId): string;
}

export function keptSearch(switches: URLSearchParams): string {
  const kept = new URLSearchParams(switches);
  kept.delete('room');
  kept.delete('model');
  kept.delete('try');
  const text = kept.toString();
  return text ? `?${text}` : '';
}

export function addresses(rooms: Record<RoomId, { path: string }>, search = ''): Addresses {
  const paths = Object.entries(rooms).map(([id, room]) => [room.path, id] as const);
  const roomAt = (pathname: string): [RoomId | null, string] => {
    const first = `/${pathname.split('/')[1]}/`.replace('//', '/');
    return [first === '/' ? null : paths.find(([path]) => path === first)?.[1] ?? null, first];
  };
  const route = (where: Where): Place => {
    const path = where.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/'), [at, base] = roomAt(path);
    return { id: at ?? 'lobby', read: at && (path !== base || where.hash.length > 1) ? path + where.hash : null };
  };
  const urlFor = (id: RoomId): string => rooms[id].path + search;
  return { roomAt, route, urlFor };
}

export function split(address: string): Where & { search: string } {
  const url = new URL(address, 'http://station.invalid');
  return { pathname: url.pathname, search: url.search, hash: url.hash };
}
