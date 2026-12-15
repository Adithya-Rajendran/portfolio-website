// The room's things as one group of buttons: the scene-picks primitive, with roving focus by position on the screen, and its Solid parts.
import { announce, createChange, createRovingFocus, definePrimitive, elements, prepareAnnouncements, selects, spatialMove, type ChangeDetails, type SpatialRect } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/solid/primitive';

export interface SceneThing {
  id: string;
  name: string;
  verb: string;
}

export interface ScenePicksOptions {
  value?: string | null;
  onValueChange?: (value: string | null, details: ChangeDetails<'item-press'>) => void;
  things?: SceneThing[];
  rectOf?: (id: string) => SpatialRect | null;
  onFrame?: (fn: () => void) => () => void;
  canRead?: (id: string) => boolean;
  onRead?: (id: string) => boolean;
  blocked?: () => boolean;
  voiced?: () => boolean;
  avoid?: () => SpatialRect[];
}

const MOVES = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
const FAR: SpatialRect = { left: -1e6, right: -1e6, top: -1e6, bottom: -1e6 };
const PARK = 'translate(-9999px, -9999px)';
const DOCK = -1;
const EDGE = 16;
const GAP = 8;
const NARROW = 96;

export const thingLabel = (thing: { name: string; verb: string }): string => (thing.verb ? `${thing.name}: ${thing.verb}` : thing.name);

export function freeSpot(width: number, height: number, avoid: SpatialRect[], w: number, h: number): [number, number, number] | null {
  for (const least of [width, Math.min(width, NARROW)]) {
    for (let y = h - EDGE - height; y >= EDGE; y -= 4) {
      const cuts = avoid.filter((r) => r.bottom + GAP > y && r.top - GAP < y + height).map((r) => [r.left - GAP, r.right + GAP]).sort((a, b) => a[0] - b[0]);
      let x = EDGE;
      for (const [left, right] of [...cuts, [w - EDGE, Infinity]]) {
        const room = Math.min(left, w - EDGE) - x;
        if (room >= least) return [x, y, Math.min(width, room)];
        x = Math.max(x, right);
      }
    }
  }
  return null;
}

const ids = (options: ScenePicksOptions): string[] => (options.things ?? []).map((t) => t.id);

export function quiet(doc: Document): void {
  for (const region of doc.querySelectorAll<HTMLElement>('[data-ui-sdk-announcer]')) {
    if (region.getAttribute('role') === 'alert') { if (!region.textContent) region.remove(); } else region.textContent = '';
  }
}

export const scenePicks = definePrimitive({
  name: 'scene-picks',
  options: {
    value: 'string',
    onValueChange: 'callback',
    things: 'value',
    rectOf: 'callback',
    onFrame: 'callback',
    canRead: 'callback',
    onRead: 'callback',
    blocked: 'callback',
    voiced: 'callback',
    avoid: 'callback',
  },
  controlled: ['value'],
  state: (options: ScenePicksOptions) => ({ value: options.value ?? null, focused: null as string | null, items: ids(options) }),
  sync: (options) => (options.value === undefined ? { items: ids(options) } : { value: options.value, items: ids(options) }),
  api: (context) => {
    const opts = () => context.options();
    const rect = (id: string) => opts().rectOf?.(id) ?? null;
    const thing = (id: string) => opts().things?.find((t) => t.id === id);
    const reachable = (id: string) => rect(id) !== null || !(opts().things ?? []).some((t) => rect(t.id) !== null);
    const change = createChange(context);
    const spatial = spatialMove({ rect: (_el, key) => rect(key) ?? FAR });
    const roving = createRovingFocus(context, {
      slot: 'item',
      key: 'focused',
      move: (event, at) => {
        const step = STEPS[event.key];
        if (!step || at.items.some((item) => rect(item.key) !== null)) return spatial(event, at);
        const i = at.items.findIndex((item) => item.key === at.from.key) + step;
        return at.items[Math.max(0, Math.min(at.items.length - 1, i))]?.key;
      },
      focusable: (item) => reachable(item.key),
      claims: (state, item) => reachable(item.key) && (state.value === null || item.key === state.value),
    });
    const placed = new WeakMap<HTMLElement, number[]>();
    let seen = '';

    function own(id: string): SceneThing {
      const found = thing(id);
      if (!found) throw new Error(`The room has no thing "${id}".`);
      return found;
    }
    function inspect(id: string, event?: Event): void {
      const found = own(id);
      change('value', id, { reason: 'item-press', event });
      if (!opts().voiced?.()) announce(thingLabel(found));
    }
    function tryRead(id: string): boolean {
      const found = own(id);
      if (opts().canRead?.(id) === false || opts().onRead?.(id) === false) return false;
      announce(`Reading ${found.name}`);
      return true;
    }
    function read(id: string): void {
      if (!tryRead(id)) throw new Error(`"${own(id).name}" has nothing to read.`);
    }
    function press(id: string, event?: Event): void {
      if (context.store.get().value !== id) inspect(id, event);
      else if (opts().canRead?.(id)) tryRead(id);
    }
    function keydown(event: KeyboardEvent, el: HTMLElement): void {
      if (event.key === 'Escape') {
        quiet(el.ownerDocument);
        if (context.store.get().value === null) el.blur();
        return;
      }
      if (opts().blocked?.()) return;
      roving.keydown(event, el);
      if (MOVES.has(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) event.preventDefault();
    }
    function reconcile(): void {
      roving.check();
      const active = document.activeElement;
      const mine = elements(context, 'item').find((p) => p.el === active);
      if (!mine && !seen && context.store.get().value === null) {
        const first = roving.items()[0];
        if (first) roving.remember(first.key);
      }
      if (!mine || reachable(mine.key)) return;
      if (roving.items().length) roving.focus();
      else (active as HTMLElement).blur();
    }
    function dockAt(el: HTMLElement): number[] {
      const view = el.ownerDocument.defaultView!, w = view.innerWidth, h = view.innerHeight;
      const width = Math.min(el.scrollWidth + el.offsetWidth - el.clientWidth, w - 2 * EDGE), height = el.offsetHeight;
      return freeSpot(width, height, opts().avoid?.() ?? [], w, h) ?? [EDGE, EDGE, width];
    }
    function frame(): void {
      let visible = '';
      for (const part of elements(context, 'item')) {
        const el = part.el as HTMLElement, r = rect(part.key);
        const next = r ? [r.left, r.top, r.right - r.left, r.bottom - r.top] : null, last = placed.get(el);
        if (r) visible += `${part.key}\n`;
        const dock = !next && el === el.ownerDocument.activeElement;
        if (dock !== el.hasAttribute('data-docked')) { el.toggleAttribute('data-docked', dock); placed.delete(el); }
        if (dock) {
          const at = dockAt(el);
          if (last?.[0] === DOCK && at.every((v, i) => v === last[i + 1])) continue;
          placed.set(el, [DOCK, ...at]);
          el.style.transform = `translate(${at[0]}px, ${at[1]}px)`; el.style.width = `${at[2]}px`; el.style.height = '';
        } else if (!next) {
          if (last?.length === 0) continue;
          placed.set(el, []);
          el.style.transform = PARK; el.style.width = '1px'; el.style.height = '1px';
        } else if (!last?.length || next.some((v, i) => Math.abs(v - last[i]) >= 0.05)) {
          placed.set(el, next);
          el.style.transform = `translate(${next[0]}px, ${next[1]}px)`; el.style.width = `${next[2]}px`; el.style.height = `${next[3]}px`;
        }
      }
      if (visible !== seen) { seen = visible; reconcile(); }
    }
    function watch(): () => void {
      const stop = opts().onFrame?.(frame);
      frame();
      return () => stop?.();
    }
    return {
      roving,
      inspect,
      read,
      press,
      keydown,
      frame,
      watch,
      items: () => (opts().things ?? []).map((t) => ({ value: t.id, label: thingLabel(t) })),
    };
  },
  agent: { actions: ['inspect', 'read'], closed: true, items: (api) => api.items(), shown: (state) => state.items.length > 0 },
  slots: (slot) => ({
    root: slot({
      role: 'group',
      bind: (el, part) => {
        prepareAnnouncements(el.ownerDocument);
        quiet(el.ownerDocument);
        return part.api.watch();
      },
    }),
    item: slot<{ value: string; name: string; verb: string }>({
      props: { value: 'string', name: 'string', verb: 'string' },
      role: 'button',
      focus: 'roving',
      keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'],
      selects: selects({ focused: ({ key }) => [key, null], value: ({ key }) => [key, null] }),
      attrs: (state, part) => ({
        type: 'button',
        tabindex: part.api.roving.tabIndex(state, part),
        'aria-label': thingLabel(part.props),
        'aria-pressed': String(state.value === part.key),
        'data-pick': part.key,
      }),
      press: ({ api, key }, event) => api.press(key, event),
      on: { keydown: (event, { el, api }) => { if (el) api.keydown(event as KeyboardEvent, el); } },
      bind: (el, part) => {
        const leave = part.api.roving.bind(el, part), again = () => queueMicrotask(() => part.api.frame());
        el.addEventListener('focus', again);
        el.addEventListener('blur', again);
        return () => { leave(); el.removeEventListener('focus', again); el.removeEventListener('blur', again); };
      },
    }),
  }),
});

export const { Root: ScenePicks, Item: ScenePick } = createParts(scenePicks, { root: 'div', item: 'button' });
