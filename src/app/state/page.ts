// The calls of the page that the regions use: the words of the rooms, the way to a room, the address of a room and the reading of an address.
import { createContext, useContext } from 'solid-js';
import type { Content, RoomId } from '../../engine/types.ts';

export interface PageCalls {
  content: Content;
  enter(id: RoomId): void;
  readPost(url: string): void;
  urlFor(id: RoomId): string;
}

export const PageContext = createContext<PageCalls>();

export const usePage = (): PageCalls => useContext(PageContext);
