// The switch of the agent bridge in content.json, and the load of the bridge once the room is ready.
import type { Content, Station } from '../../engine/types.ts';
import type { PageCalls } from '../state/page.ts';

export interface BridgeModule {
  start(station: Station, page: PageCalls): () => void;
}

export const agentOn = (content: Content): boolean => (content.agent as { enabled?: unknown } | null | undefined)?.enabled === true;

export function agentLater(station: Station, page: PageCalls, content: Content, load: () => Promise<BridgeModule> = () => import('../ui/Agent.tsx')): () => void {
  if (!agentOn(content)) return () => {};
  let over = false, asked = false, drop: (() => void) | undefined;
  const go = () => {
    if (asked) return;
    asked = true;
    stop();
    load().then((m) => { if (!over) drop = m.start(station, page); }, (e: unknown) => console.error('The agent bridge did not load: ' + String(e)));
  };
  const stop = station.room.subscribe((room) => { if (room.status === 'ready') go(); });
  if (station.room.get().status === 'ready') go();
  return () => { over = true; stop(); drop?.(); };
}
