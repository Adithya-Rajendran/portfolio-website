// The calls of the page that the regions use: the words of the rooms, the way to a room, the address of a room, the reading of an address and the failure of the page.
import { createContext, useContext } from 'solid-js';
import type { Content, RoomId } from '../../engine/types.ts';

export interface PageCalls {
  content: Content;
  enter(id: RoomId): void;
  readPost(url: string): void;
  urlFor(id: RoomId): string;
  fail(message: string): void;
}

export const PageContext = createContext<PageCalls>();

export const usePage = (): PageCalls => useContext(PageContext);
