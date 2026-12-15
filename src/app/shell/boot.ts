// The start of the station page: the Station, the page layer under the router, the address and the room in agreement, the failures and the test hooks.
import type { Component } from 'solid-js';
import { exhibit, linkedModel } from '../../content/locations.ts';
import { furnish } from '../../content/site.js';
import { land, selectedModel, transit } from '../../flight/transit.ts';
import { DEV, params } from '../../engine/dev.js';
import { createStation } from '../../engine/station.ts';
import type { Content, Focused, RoomId, SiteData, Station, StationHost } from '../../engine/types.ts';
import type { Mounted, MountOptions } from '../main.tsx';
import { readerPort } from '../reader/port.ts';
import { addresses, keptSearch, split } from '../routes/address.ts';
import { savedReading, savedStop, saveReading, stationHistory } from '../routes/history.ts';
import type { AddressSink } from '../routes/Router.tsx';
import { wireInput, type Input } from './input.ts';
import { wireKeys } from './keys.ts';
import { exposeLobby } from './lobby.ts';
import { startRoom } from './opening.ts';
import { coverFailure, failureWords, showFailure, stayPlain } from './plain.ts';

export interface PageLayer {
  mount(root: HTMLElement, options: MountOptions): Mounted;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function boot(data: Promise<[Content, SiteData]>, pageLayer: Promise<PageLayer>, demo: Promise<Component | null>): Promise<void> {
  const Q = params();
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const html = document.documentElement, plain = () => !html.classList.contains('station');
  let st: Station | null = null, layer: Mounted | null = null, failed = false;
  function fail(detail: string) {
    if (failed || document.getElementById('loader')?.dataset.failed) return;
    failed = true;
    st?.setActive(false);
    console.error(detail);
    if (document.getElementById('page')) window.stationPlain('load');
    if (layer) layer.fail(failureWords()); else showFailure();
    if (!document.getElementById('page')) coverFailure();
  }
  addEventListener('error', (e) => fail('ERROR: ' + (e.message || 'failed to start')));
  addEventListener('unhandledrejection', (e) => fail('ERROR: ' + ((e.reason as Error | undefined)?.message || e.reason || 'failed to load')));
  const [content, site] = await data;
  const requested = location.pathname.replace(/\/index\.html$/, '/');
  if (/^\/blog\/[^/]+\/$/.test(requested) && document.querySelector('#page article.post') &&
      !site.posts.some(({ url }) => url === requested)) {
    stayPlain('The library index does not include this article.', 'load');
    return;
  }
  furnish(content, site);
  const titles = new Map([...site.posts, ...site.projects].map((p) => [p.url, p.title]));
  const named = new Map<string, string>();

  const optionsInUrl = new URLSearchParams(Q);
  if (new URLSearchParams(location.search).get('view') === '3d') optionsInUrl.set('view', '3d');
  else optionsInUrl.delete('view');
  const search = keptSearch(optionsInUrl);
  const { roomAt, route: routeOf, urlFor } = addresses(content.rooms, search);
  const history = stationHistory();
  const dir = requested;
  let here = dir + location.search + location.hash;
  if (dir !== location.pathname) history.set({ value: here, replace: true });
  const own = new Set<string>();
  let write: ((url: string, replace: boolean) => void) | null = null;
  let started = false, inflight = false, silent = 0, unturn: (() => void) | null = null, input: Input | null = null;
  const route = () => {
    const where = split(here), next = routeOf(where);
    const saved = history.get() === here ? savedReading(where.pathname + where.hash) : null;
    if (saved) {
      next.read ??= saved.url;
      if (saved.room && isRoom(saved.room)) next.id = saved.room;
    }
    return next;
  };
  const busy = () => inflight || failed;
  const isRoom = (id: unknown): id is RoomId => typeof id === 'string' && Object.hasOwn(content.rooms, id);

  const host: StationHost = {
    labels: () => !html.hasAttribute('data-no-labels'),
    onLink: (href) => { if (onLink(href) === false && href) window.open(href, '_blank', 'noopener'); },
    onShown: () => { if (!busy()) syncUrl(); },
    travel: (to) => { lead(to); },
  };
  try {
    st = createStation(canvas, content, site, host);
  } catch (e) {
    stayPlain('WebGL2 did not start: ' + message(e));
    return;
  }
  const station = st;
  station.setActive(!plain());
  new MutationObserver(() => station.setActive(!plain())).observe(html, { attributes: true, attributeFilter: ['class'] });
  const setMode = (name: string) => { html.className = name; station.setActive(!plain()); };
  if (DEV) window.__modules = station.debug.modules;
  readerPort.setFollow(onLink);
  readerPort.setTitled((path, title) => {
    named.set(path, title);
    const f = station.focused.get();
    if (f?.url?.split('#')[0] === path && !f.title && !titles.has(path)) document.title = title;
  });

  function go(url: string, replace = false) {
    here = url;
    if (!write) { history.set({ value: url, replace }); return; }
    own.add(url);
    write(url, replace);
  }
  function remember(link?: HTMLAnchorElement) {
    const place = readerPort.place(link), room = station.room.get().id;
    const pick = link?.matches('.field-study, .project-link') && station.focused.get()?.name;
    saveReading(place && room ? { ...place, room, source: station.reader.get().source } : place, room && pick ? { room, pick } : undefined);
  }
  function lead(id: RoomId, link?: HTMLAnchorElement) {
    if (busy() || !isRoom(id) || id === station.room.get().id) return;
    remember(link);
    go(urlFor(id));
    reconcile();
  }
  const sink: AddressSink = {
    attach: (fn) => { write = fn; removeEventListener('popstate', heard); },
    arrived(address) {
      const mine = own.has(address);
      own.clear();
      if (mine || address === here) return;
      here = address;
      if (started) reconcile();
    },
  };
  const heard = () => sink.arrived(location.pathname + location.search + location.hash);
  addEventListener('popstate', heard);

  function reconcile() {
    if (busy()) return;
    const r = route();
    if (r.id !== station.room.get().id) { void enterRoom(r.id); return; }
    if (plain()) return;
    const f = station.focused.get();
    if (r.read) {
      if (f?.url?.split('#')[0] === r.read.split('#')[0]) readerPort.jump(split(here).hash.slice(1));
      else readPost(r.read, false);
    } else if (f?.reads) {
      const now = split(here), model = linkedModel(now.pathname, now.search);
      const target = model && station.picks.get().find((p) => p.surface === 'model' && p.path === '/portfolio/' + model + '/');
      if (target) station.focus(target.id, { travel: false });
      else back();
    }
  }
  function syncUrl() {
    const id0 = station.room.get().id;
    if (silent || !id0) return;
    const f = station.focused.get();
    const read = f?.url ?? null, [path, id] = (read ?? '').split('#'), url = read ? path + search + (id ? `#${id}` : '') : urlFor(id0);
    const now = split(here);
    const model = !read && id0 === 'projects' && linkedModel(now.pathname, now.search);
    if (model) {
      if (f?.offeredPath !== '/portfolio/' + model + '/') go(url, true);
    } else if (now.pathname + now.search === url.split('#')[0]) {
      if (!read) saveReading(null);
      if (now.hash !== (id ? `#${id}` : '')) go(url, true);
    }
    else go(url);
    document.title = (read && (f?.title ?? titles.get(path) ?? named.get(path))) || content.rooms[id0].title;
  }
  function readPost(url: string, fly: boolean) {
    silent++;
    const at = url.split('#')[1];
    if (at) readerPort.scrollTo(at);
    try { return station.readAt(url, { fly, source: fly ? undefined : savedReading(url)?.source }); } finally { silent--; }
  }
  function onLink(href: string | null, link?: HTMLAnchorElement): boolean | void {
    if (href === null) return back();
    const room = station.room.get().id;
    const u = new URL(href, location.origin), [at] = roomAt(u.pathname.replace(/\/?$/, '/')), to = routeOf(u);
    if (u.origin !== location.origin || (!at && u.pathname !== '/')) return false;
    if (linkedModel(u.pathname, u.search)) {
      if (busy()) return;
      remember(link);
      go(u.pathname + u.search);
      reconcile();
      return;
    }
    if (!to.read) return to.id === room ? back() : lead(to.id, link);
    if (to.id === room) {
      const now = station.focused.get()?.url?.split('#')[0];
      if (now === to.read.split('#')[0]) return readerPort.jump(u.hash.slice(1));
      if (!station.reads(to.read)) return false;
    }
    remember(link);
    if (to.id === room) readPost(to.read, true);
    else { go(to.read.split('#')[0] + search + u.hash); reconcile(); }
  }
  function back() { station.back(); }
  async function enterRoom(id: RoomId) {
    if (busy() || !isRoom(id) || id === station.room.get().id) return;
    inflight = true;
    transit(id, split(here));
    try { await station.enter(id, { want: route().read?.split('/')[2], selectedModel }); } catch (e) { inflight = false; fail('ERROR: ' + message(e)); return; }
    const arrival = land(id);
    if (arrival && !route().read && route().id === id && !plain()) {
      const key = arrival.chosen || arrival.target, previous = !key && history.get() === here && savedStop(id);
      const pick = station.picks.get().find((item) => key
        ? item.name === key || item.path?.split('/')[2] === key
        : item.name === previous);
      if (pick && (arrival.chosen || previous)) station.focus(pick.id, { travel: false, now: true });
      if (arrival.focus || (pick && previous)) requestAnimationFrame(() => {
        const selector = previous ? '#named :is(.field-study, .project-link)' : pick && !arrival.chosen ? '.picks [data-pick="' + CSS.escape(pick.id) + '"]' : '#back';
        const next = document.querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>('#hud .room-toggle');
        next?.focus({ preventScroll: true });
      });
    }
    if (station.turn && input) unturn = input.turning(station.turn);
    document.title = content.rooms[id].title;
    document.body.classList.toggle('bright', !!content.rooms[id].bright);
    inflight = false;
    reconcile();
  }

  function takeStudy(model: string) {
    const url = new URL(here, location.origin);
    const slug = linkedModel(url.pathname, url.search);
    if (!slug || url.searchParams.get('try') !== '1' || exhibit(slug) !== model || plain() ||
        station.focused.get()?.offeredPath !== '/portfolio/' + slug + '/') return false;
    url.searchParams.delete('try');
    go(url.pathname + url.search + url.hash, true);
    return true;
  }

  const early = !(plain() && navigator.connection?.saveData);
  if (early) started = true;
  const entering = early ? enterRoom(route().id) : null;
  let why = 'no region';
  const options = { content, takeStudy, enter: (id: RoomId) => { lead(id); }, readPost: (url: string) => { readPost(url, false); }, urlFor, fail };
  layer = await Promise.all([pageLayer, demo])
    .then(([page, Demo]) => page.mount(document.getElementById('app') as HTMLElement, { station, page: options, demo: Demo, content, addresses: sink, history }))
    .catch((e: unknown) => { why = message(e); return null; });
  if (!layer) { station.dispose(); stayPlain('The page layer did not start: ' + why, 'load'); return; }
  const mounted = layer;
  if (failed) {
    mounted.fail(failureWords());
    if (!document.getElementById('page')) coverFailure();
  }

  let focusNow: Focused | null = null;
  station.focused.subscribe((f) => {
    const same = (f?.pick ?? null) === (focusNow?.pick ?? null);
    focusNow = f;
    if (same) return;
    if (station.room.get().id && !busy()) syncUrl();
  });
  station.room.subscribe((s) => {
    if (s.status === 'loading' && s.id === null) { unturn?.(); unturn = null; }
  });

  const can = () => !!station.room.get().id && !busy() && !plain();
  const wired = wireInput(station, canvas, { tap: can, plain });
  input = wired;
  wired.size();
  if (station.turn && !unturn && !busy()) unturn = wired.turning(station.turn);
  wireKeys(station, { keys: can, back });

  let touched = false;
  const offer = () => mounted.offer(route().id);
  async function stepIn() {
    if (failed) return;
    const read = route().read, at = [...document.querySelectorAll('#page .post-body h2[id]')].filter((h) => h.getBoundingClientRect().top < innerHeight * 0.4).pop()?.id;
    setMode('station');
    scrollTo(0, 0);
    wired.size();
    station.setView('wide', { now: true });
    if (at) readerPort.scrollTo(at);
    if (read) await readPost(read, false);
  }
  if (plain()) {
    for (const type of ['scroll', 'keydown', 'pointerdown', 'wheel']) addEventListener(type, () => { touched = true; }, { once: true, passive: true });
    if (navigator.connection?.saveData) await offer();
  }
  started = true;
  await (entering ?? enterRoom(route().id));
  if (failed) return;
  if (plain()) {
    if (!station.reads(route().read)) setMode('');
    else if (!touched && scrollY < 80) void stepIn(); else void offer().then(stepIn);
  }
  exposeLobby(station, { enter: (id) => lead(id), readPost: (url, fly) => { void readPost(url, fly); }, back, marks: () => mounted.display() });
  startRoom(station, () => mounted.later());
}
