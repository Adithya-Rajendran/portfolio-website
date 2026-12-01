// The agent bridge: the station primitive with the rooms and CLOSE, the bridge over the components of the page with its rules, and its WebMCP tools.
import { definePrimitive } from '@ui-sdk/core';
import { createAgent, registerTools } from '@ui-sdk/solid/agent';
import { createParts } from '@ui-sdk/solid/primitive';
import { render, type JSX } from '@solidjs/web';
import type { RoomId, Station } from '../../engine/types.ts';
import { decide, type AgentAsk, type Ask } from '../agent/policy.ts';
import type { PageCalls } from '../state/page.ts';
import { follow } from '../state/station.ts';

export const ROOMS_LABEL = 'Rooms';
export const AGENT_GLOBAL = 'stationAgent';

export interface StationRoom {
  id: RoomId;
  label: string;
}

export interface StationRoomsOptions {
  value?: RoomId | null;
  rooms?: StationRoom[];
  onEnter?: (id: RoomId) => void;
  onClose?: () => boolean;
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
        if (opts().onClose?.() === false) throw new Error('Nothing is open to close.');
      },
      items: () => (opts().rooms ?? []).map((r) => ({ value: r.id, label: r.label })),
    };
  },
  agent: { actions: ['enter', 'close'], closed: true, items: (api) => api.items() },
  slots: (slot) => ({
    root: slot({ role: 'group', attrs: () => ({ 'data-agent-station': '' }) }),
  }),
});

export const { Root: StationRooms } = createParts(stationRooms, { root: 'div' });

export function closeOpen(station: Station): boolean {
  if (station.reader.get().state !== 'closed') { station.closeReader(); return true; }
  if (station.focused.get()) { station.back(); return true; }
  return false;
}

function rooms(station: Station, page: PageCalls): () => JSX.Element {
  const list = Object.entries(page.content.rooms).map(([id, text]) => ({ id, label: text.nav }));
  return () => {
    const room = follow(station.room);
    return (
      <StationRooms
        aria-label={ROOMS_LABEL}
        value={room().id}
        rooms={list}
        onEnter={(id: RoomId) => { if (id !== station.room.get().id) page.enter(id); }}
        onClose={() => closeOpen(station)}
      />
    );
  };
}

export const askPerson: Ask = (words) => window.confirm(words);

export const hasWebMcp = (): boolean => typeof (document as Document & { modelContext?: { registerTool?: unknown } }).modelContext?.registerTool === 'function';

export function connect(station: Station, page: PageCalls, ask: Ask = askPerson): () => void {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none';
  document.body.append(host);
  const dispose = render(rooms(station, page), host);
  const allow = (step: AgentAsk) => decide(step, location.origin, ask);
  const agent = createAgent({ allow });
  const unregister = hasWebMcp() ? registerTools(agent, { allow }) : () => {};
  Object.assign(window, { [AGENT_GLOBAL]: agent });
  document.dispatchEvent(new CustomEvent('station-agent'));
  return () => {
    unregister();
    Reflect.deleteProperty(window, AGENT_GLOBAL);
    dispose();
    host.remove();
  };
}
