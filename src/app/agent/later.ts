// The switch of the agent bridge in content.json, and the load of the bridge once the room is ready and the browser is idle.
import type { Content, Station } from '../../engine/types.ts';
import type { PageCalls } from '../state/page.ts';

export interface BridgeModule {
  start(station: Station, page: PageCalls): () => void;
}

export const agentOn = (content: Content): boolean => (content.agent as { enabled?: unknown } | null | undefined)?.enabled === true;

const idle = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 1));

export function agentLater(station: Station, page: PageCalls, content: Content, load: () => Promise<BridgeModule> = () => import('../ui/Agent.tsx')): () => void {
  if (!agentOn(content)) return () => {};
  let over = false, asked = false, drop: (() => void) | undefined;
  const go = () => {
    if (asked) return;
    asked = true;
    stop();
    idle(() => {
      if (!over) load().then((m) => { if (!over) drop = m.start(station, page); }).catch((e: unknown) => console.error('The agent bridge did not start: ' + String(e)));
    });
  };
  const stop = station.room.subscribe((room) => { if (room.status === 'ready') go(); });
  if (station.room.get().status === 'ready') go();
  return () => { over = true; stop(); drop?.(); };
}
