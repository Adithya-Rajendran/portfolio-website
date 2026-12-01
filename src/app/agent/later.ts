// The switch of the agent bridge in content.json, and the load of the bridge once the room is ready and the page is idle.
import type { Content, RoomStatus, Station } from '../../engine/types.ts';
import type { PageCalls } from '../state/page.ts';

export const IDLE_MS = 5000;

export interface BridgeModule {
  connect(station: Station, page: PageCalls): () => void;
}

export const agentOn = (content: Content): boolean => (content.agent as { enabled?: unknown } | null | undefined)?.enabled === true;

export function agentLater(station: Station, page: PageCalls, content: Content, load: () => Promise<BridgeModule> = () => import('../ui/Agent.tsx')): () => void {
  if (!agentOn(content)) return () => {};
  let over = false, asked = false, stop = () => {}, idle: (() => void) | null = null, drop: (() => void) | null = null;
  const start = () => {
    idle = null;
    if (over) return;
    load().then(
      (m) => { if (!over) drop = m.connect(station, page); },
      (e: unknown) => console.error('The agent bridge did not load: ' + (e instanceof Error ? e.message : String(e))),
    );
  };
  const later = () => {
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(start, { timeout: IDLE_MS });
      idle = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(start, 1);
      idle = () => clearTimeout(id);
    }
  };
  const check = (room: RoomStatus) => {
    if (asked || room.status !== 'ready') return;
    asked = true;
    stop();
    later();
  };
  stop = station.room.subscribe(check);
  check(station.room.get());
  return () => {
    over = true;
    stop();
    idle?.();
    drop?.();
  };
}
