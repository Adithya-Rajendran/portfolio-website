// The start of the station page: the Station, the page layer under the router, the address and the room in agreement, the failures and the test hooks.
import type { Component } from 'solid-js';
import { exhibit, linkedModel } from '../../content/locations.ts';
import { keepPassage } from '../../content/reading-place.ts';
import { furnish } from '../../content/site.js';
import { connectDoors, land, openingNote, selectedModel, transit } from '../../flight/transit.ts';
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
  let inflight: { id: RoomId; cancel: AbortController } | null = null;
  canvas.addEventListener('webglcontextlost', () => { failed = true; cancelEntry(); }, { once: true });
  function fail(detail: string) {
    if (failed || document.getElementById('loader')?.dataset.failed) return;
    failed = true;
    cancelEntry();
    readerPort.finishJump();
    keepPassage();
    st?.setActive(false);
    console.error(detail);
    if (document.getElementById('page')) window.stationPlain('load');
    if (layer) layer.fail(failureWords()); else showFailure();
    if (!document.getElementById('page')) coverFailure();
  }
  addEventListener('error', (e) => {
    if (!e.error && e.message.startsWith('ResizeObserver loop')) return;
    fail('ERROR: ' + (e.message || 'failed to start'));
  });
  addEventListener('unhandledrejection', (e) => fail('ERROR: ' + ((e.reason as Error | undefined)?.message || e.reason || 'failed to load')));
  const [content, site] = await data;
  const requested = location.pathname.replace(/\/index\.html$/, '/');
  if (/^\/blog\/[^/]+\/$/.test(requested) && document.querySelector('#page article.post, .first-article article.post') &&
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
  let started = false, silent = 0, unturn: (() => void) | null = null, input: Input | null = null;
  const route = () => {
    const where = split(here), next = routeOf(where);
    const saved = history.get() === here ? savedReading(where.pathname + where.hash) : null;
    if (saved) {
      next.read ??= saved.url;
      if (saved.room && isRoom(saved.room)) next.id = saved.room;
    }
    return next;
  };
  const busy = () => !!inflight || failed;
  function cancelEntry() { inflight?.cancel.abort(); }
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
  const activate = () => {
    const active = !plain();
    window.history.scrollRestoration = active ? 'manual' : 'auto';
    station.setActive(active);
  };
  activate();
  new MutationObserver(activate).observe(html, { attributes: true, attributeFilter: ['class'] });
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
    if (!write) { history.set({ value: url, replace }); rememberModel(); return; }
    own.add(url);
    write(url, replace);
  }
  function rememberModel() {
    if (here !== urlFor('projects') || history.get() !== here || station.room.get().id !== 'projects') return;
    const f = station.focused.get();
    if (!f?.reads && f?.offeredPath && f.name !== savedStop('projects')) saveReading(null, { room: 'projects', pick: f.name });
  }
  function remember(link?: HTMLAnchorElement) {
    const place = readerPort.place(link), room = station.reader.get().opening ?? station.room.get().id;
    const f = station.focused.get();
    const pick = (link?.matches('.field-study, .project-link') || (room === 'projects' && f?.offeredPath)) && f?.name;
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
      if (mine) { rememberModel(); return; }
      if (address === here) return;
      here = address;
      if (started) reconcile();
    },
  };
  const heard = () => sink.arrived(location.pathname + location.search + location.hash);
  addEventListener('popstate', heard);

  connectDoors((path, hash) => {
    if (failed || plain()) return;
    const to = routeOf({ pathname: path, hash: '' });
    if (to.read && !titles.has(to.read)) { location.assign(path + '?view=read' + hash); return; }
    go(path + search + hash);
    reconcile();
  });

  function preview(r: ReturnType<typeof route>) {
    const article = r.read && titles.has(r.read.split('#')[0]) && !plain() ? r.read : null;
    openingNote(article?.split('#')[0] ?? '');
    station.previewRead(r.id, article);
    document.title = (article && titles.get(article.split('#')[0])) || content.rooms[r.id].title;
  }

  function reconcile() {
    if (failed) return;
    const r = route();
    if (inflight) {
      if (!plain()) transit(r.id, split(here));
      if (inflight.id !== r.id) inflight.cancel.abort();
      preview(r);
      return;
    }
    if (r.id !== station.room.get().id) { void enterRoom(r.id); return; }
    if (plain()) return;
    const f = station.focused.get();
    if (r.read) {
      if (f?.url?.split('#')[0] === r.read.split('#')[0]) readerPort.jump(split(here).hash.slice(1));
      else readPost(r.read, false);
    } else if (f?.reads) {
      const now = split(here), model = linkedModel(now.pathname, now.search);
      if (r.id !== 'projects') return back();
      const previous = history.get() === here ? savedStop(r.id) : null;
      const target = station.picks.get().find((p) => model
        ? p.surface === 'model' && p.path === '/portfolio/' + model + '/'
        : previous && p.name === previous);
      station.focus(target?.id ?? null, { travel: false });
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
      if (!read) {
        if (id0 === 'projects' && f?.offeredPath) rememberModel();
        else saveReading(null);
      }
      if (now.hash !== (id ? `#${id}` : '')) go(url, true);
    }
    else go(url);
    document.title = (read && (f?.title ?? titles.get(path) ?? named.get(path))) || content.rooms[id0].title;
  }
  function readPost(url: string, fly: boolean) {
    silent++;
    try { return station.readAt(url, { fly, source: fly ? undefined : savedReading(url)?.source }); } finally { silent--; }
  }
  function onLink(href: string | null, link?: HTMLAnchorElement): boolean | void {
    if (href === null) return back();
    const room = station.room.get().id;
    const u = new URL(href, location.origin), [at] = roomAt(u.pathname.replace(/\/?$/, '/')), to = routeOf(u);
    if (u.origin !== location.origin || (!at && u.pathname !== '/')) return false;
    if (link?.classList.contains('reader-room')) {
      remember(link);
      if (inflight) {
        go(urlFor(to.id));
        transit(to.id, split(here), true);
        reconcile();
      } else if (room !== to.id) lead(to.id, link);
      else station.focus(null, { travel: false });
      return;
    }
    if (inflight) {
      remember(link);
      go(linkedModel(u.pathname, u.search) ? u.pathname + u.search : u.pathname + search + u.hash);
      reconcile();
      return;
    }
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
  function back() {
    if (inflight && station.reader.get().opening) {
      remember();
      go(urlFor(route().id));
      reconcile();
    } else station.back();
  }
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && inflight && station.reader.get().opening) {
      event.preventDefault();
      back();
    }
  });
  async function enterRoom(id: RoomId): Promise<void> {
    if (busy() || !isRoom(id) || id === station.room.get().id) return;
    const cancel = new AbortController();
    inflight = { id, cancel };
    transit(id, split(here));
    preview(route());
    try {
      await station.enter(id, { want: route().read?.split('/')[2], selectedModel, signal: cancel.signal });
    } catch (e) {
      if (!cancel.signal.aborted) { inflight = null; fail('ERROR: ' + message(e)); return; }
    }
    if (cancel.signal.aborted) {
      inflight = null;
      return enterRoom(route().id);
    }
    const arrival = land(id);
    if (arrival && !route().read && route().id === id && !plain()) {
      const key = arrival.chosen || arrival.target, previous = !key && history.get() === here && savedStop(id);
      const pick = station.picks.get().find((item) => key
        ? item.name === key || item.path?.split('/')[2] === key
        : item.name === previous);
      if (pick && (arrival.chosen || previous)) station.focus(pick.id, { travel: false, now: true });
      if (arrival.focus || (pick && previous)) requestAnimationFrame(() => {
        const selector = arrival.stop ? '.picks [data-stop="' + CSS.escape(arrival.stop) + '"]'
          : previous ? '#named :is(.field-study, .project-link)'
          : pick && !arrival.chosen ? '.picks [data-pick="' + CSS.escape(pick.id) + '"]' : '#back';
        const next = document.querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>('#hud .room-toggle');
        next?.focus({ preventScroll: true });
      });
    }
    if (station.turn && input) unturn = input.turning(station.turn);
    document.title = station.reader.get().title || content.rooms[id].title;
    document.body.classList.toggle('bright', !!content.rooms[id].bright);
    inflight = null;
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
  if (!layer) {
    failed = true;
    station.setActive(false);
    cancelEntry();
    stayPlain('The page layer did not start: ' + why, 'load');
    await entering;
    station.dispose();
    return;
  }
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
