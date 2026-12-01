// The agent bridge: the station component with the rooms and CLOSE, the bridge over the components of the page with its rules, the marks on links that leave the site, and its WebMCP tools.
import { definePrimitive } from '@ui-sdk/core';
import { createAgent, registerTools } from '@ui-sdk/solid/agent';
import { createParts } from '@ui-sdk/solid/primitive';
import { render, type JSX } from '@solidjs/web';
import type { RoomId, Station } from '../../engine/types.ts';
import { decide, markOffSite, permitted, type AgentAsk, type Ask } from '../agent/policy.ts';
import type { PageCalls } from '../state/page.ts';
import { follow } from '../state/station.ts';

export const STATION_REF = 'station';
export const AGENT_GLOBAL = 'stationAgent';
export const IDLE_MS = 5000;

const nativeConfirm = window.confirm.bind(window);

export interface StationRoom {
  id: RoomId;
  label: string;
}

export interface StationRoomsOptions {
  value?: RoomId | null;
  rooms?: StationRoom[];
  onEnter?: (id: RoomId) => void;
  onClose?: () => void;
}

const ids = (options: StationRoomsOptions): RoomId[] => (options.rooms ?? []).map((r) => r.id);

export const stationRooms = definePrimitive({
  name: 'station',
  options: { value: 'string', rooms: 'value', onEnter: 'callback', onClose: 'callback' },
  controlled: ['value'],
  state: (options: StationRoomsOptions) => ({ value: options.value ?? null, items: ids(options) }),
  sync: (options) => ({ value: options.value ?? null, items: ids(options) }),
  api: (context) => {
    const opts = () => context.options();
    return {
      enter(id: RoomId): void {
        if (!opts().rooms?.some((r) => r.id === id)) throw new Error(`The station has no room "${id}".`);
        opts().onEnter?.(id);
      },
      close(): void {
        opts().onClose?.();
      },
      items: () => (opts().rooms ?? []).map((r) => ({ value: r.id, label: r.label })),
    };
  },
  agent: { actions: ['enter', 'close'], closed: true, items: (api) => api.items() },
  slots: (slot) => ({
    root: slot({ attrs: () => ({ 'data-agent-station': '' }) }),
  }),
});

export const { Root: StationRooms } = createParts(stationRooms, { root: 'div' });

export function closeOpen(station: Station): void {
  if (station.reader.get().state !== 'closed') {
    station.closeReader();
    if (station.reader.get().state !== 'closed') throw new Error('The reading did not close.');
    return;
  }
  const was = station.focused.get()?.pick ?? null;
  if (was === null) throw new Error('Nothing is open to close.');
  station.back();
  if ((station.focused.get()?.pick ?? null) === was) throw new Error('The inspect bar did not close.');
}

function rooms(station: Station, page: PageCalls): () => JSX.Element {
  const list = Object.entries(page.content.rooms).map(([id, text]) => ({ id, label: text.nav }));
  return () => {
    const room = follow(station.room);
    return (
      <StationRooms
        value={room().id}
        rooms={list}
        onEnter={(id: RoomId) => { if (id !== station.room.get().id) page.enter(id); }}
        onClose={() => closeOpen(station)}
      />
    );
  };
}

export const askPerson: Ask = (words) => nativeConfirm(words);

export const hasWebMcp = (): boolean => typeof (document as Document & { modelContext?: { registerTool?: unknown } }).modelContext?.registerTool === 'function';

export function connect(station: Station, page: PageCalls, ask: Ask = askPerson): () => void {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none';
  document.body.append(host);
  const dispose = render(rooms(station, page), host);
  const mark = () => markOffSite(document, location.href);
  const marks = new MutationObserver(mark);
  marks.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['href', 'action', 'formaction'] });
  mark();
  const agent = createAgent({ allow: (step: AgentAsk) => decide(step, location.href, ask) });
  const unregister = hasWebMcp() ? registerTools(agent, { allow: (step: AgentAsk) => permitted(step) }) : () => {};
  Object.assign(window, { [AGENT_GLOBAL]: agent });
  return () => {
    unregister();
    marks.disconnect();
    Reflect.deleteProperty(window, AGENT_GLOBAL);
    dispose();
    host.remove();
  };
}

export function start(station: Station, page: PageCalls): () => void {
  let drop: (() => void) | undefined, cancel = () => {};
  const go = () => { drop = connect(station, page); };
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(go, { timeout: IDLE_MS });
    cancel = () => cancelIdleCallback(id);
  } else {
    const id = setTimeout(go, 1);
    cancel = () => clearTimeout(id);
  }
  return () => { cancel(); drop?.(); };
}
