// Responsive arrival pictures and destination names for the six cabins.
import { FIRST_PATH } from '../app/reader/port.ts';
import { replaceLocation, stationHistory } from '../app/routes/history.ts';
import { exhibit, linkedModel, roomCodes as rooms } from '../content/locations.ts';
import { pictures } from './pictures.ts';

export function cabin(pathname: string): string {
  const route = pathname.split('/')[1];
  return Object.keys(rooms).find((key) => rooms[key][3] === route) ?? 'lobby';
}

function listen(picture: HTMLPictureElement) {
  const image = picture.querySelector('img')!;
  const ready = () => {
    picture.toggleAttribute('data-ready', true);
    if (picture.dataset.model) image.classList.add('ready');
  };
  const absent = () => picture.toggleAttribute('data-unavailable', true);
  if (image.complete && image.currentSrc) {
    if (image.naturalWidth) ready(); else absent();
  }
  else {
    image.addEventListener('load', ready, { once: true });
    image.addEventListener('error', absent, { once: true });
  }
  return picture;
}

function poster(id: string, slug?: string) {
  const picture = document.createElement('picture');
  const saver = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || '');
  const { model, sources, fallback } = pictures(id, slug, saver);
  picture.dataset.room = id;
  if (model) picture.dataset.model = slug;
  for (const attrs of sources) picture.append(Object.assign(document.createElement('source'), attrs));
  const image = document.createElement('img');
  image.alt = '';
  image.fetchPriority = 'high';
  image.decoding = model ? 'sync' : 'async';
  if (model) image.className = 'arrival-model';
  picture.append(image);
  image.src = fallback;
  return listen(picture);
}

let preview: HTMLPictureElement | null = null;
type Arrival = { room: string; chosen: string | null; study: boolean; clear?: () => void };
let current: Arrival | null = null;
let travel: ((path: string, hash: string) => void) | undefined;

const restorePreview = () => {
  transit();
  openingNote(location.pathname);
};

export function connectDoors(enter: (path: string, hash: string) => void) {
  removeEventListener('popstate', restorePreview);
  travel = enter;
}

export function openingNote(path: string) {
  const deck = document.getElementById('transit');
  if (!deck) return;
  const article = /^\/(?:portfolio|blog)\/[^/]+\/$/.test(path);
  deck.toggleAttribute('data-reading', article);
  const old = deck.querySelector<HTMLElement>('.opening-article, .first-article');
  if (!article) { old?.remove(); return; }
  if (old?.dataset.path === path) return;
  old?.remove();
  const status = document.createElement('span');
  status.className = 'opening-article';
  status.dataset.path = path;
  status.role = 'status';
  status.textContent = path.startsWith('/blog/') ? 'Opening field note…' : 'Opening project…';
  deck.append(status);
  if (!travel) void import('./reading.ts').then(({ startArticle }) => startArticle(status, path, throughDoor)).catch(() => {});
}

function throughDoor(link: HTMLAnchorElement) {
  const { pathname, hash } = link;
  if (travel && pathname !== FIRST_PATH && /^\/(?:portfolio|blog)\/[^/]+\/$/.test(pathname)) {
    void import('../app/reader/views.ts').then(({ viewFor }) => viewFor(pathname)).catch(() => {});
  }
  if (travel) return travel(pathname, hash);
  const query = new URLSearchParams(location.search);
  query.delete('try');
  query.delete('model');
  const url = pathname + (query.size ? '?' + query : '') + hash;
  stationHistory().set({ value: url, replace: false });
  addEventListener('popstate', restorePreview);
  restorePreview();
}

export function anticipate(id?: string) {
  if (!id || navigator.connection?.saveData || /[23]g/.test(navigator.connection?.effectiveType ?? '')) return;
  prepare(id);
}

export function selectedModel() {
  if (current?.room !== 'projects' || !current.chosen) return;
  const model = exhibit(current.chosen);
  if (model) return { model, study: current.study };
}

export function land(room: string) {
  const trip = current;
  if (trip?.room !== room) return null;
  current = null;
  openingNote('');
  const focus = !!document.activeElement?.closest('.arrival-pins, .arrival-selection');
  const target = focus && document.activeElement instanceof HTMLElement ? document.activeElement.dataset.target : null;
  const stop = focus && document.activeElement instanceof HTMLElement ? document.activeElement.dataset.stop : undefined;
  trip.clear?.();
  document.getElementById('transit')?.setAttribute('aria-hidden', 'true');
  return { chosen: trip.chosen, focus, target, stop };
}

export function prepare(id: string, slug?: string): void {
  if (!Object.hasOwn(rooms, id) || (preview?.dataset.room === id && preview.dataset.model === slug)) return;
  preview?.replaceChildren();
  preview = poster(id, slug);
}

export function transit(id = cabin(location.pathname), where: Pick<Location, 'pathname' | 'search'> = location, reset = false): void {
  const deck = document.getElementById('transit');
  if (!deck || !Object.hasOwn(rooms, id)) return;
  const selected = id === 'projects' ? linkedModel(where.pathname, where.search) : undefined;
  if (deck.dataset.room === id && !reset) {
    if (!selected) return;
    if (current?.chosen === selected) {
      current.study = new URLSearchParams(where.search).get('try') === '1';
      return;
    }
  }
  current?.clear?.();
  const trip: Arrival = { room: id, chosen: selected ?? null, study: !!selected && new URLSearchParams(where.search).get('try') === '1' };
  current = trip;
  const first = !deck.dataset.room;
  const previous = first ? null : deck.querySelector<HTMLPictureElement>(':scope > picture[data-ready]:not([data-previous])')
    ?? deck.querySelector<HTMLPictureElement>('picture[data-previous]');
  deck.toggleAttribute('data-swap', !first);
  deck.removeAttribute('data-reading');
  deck.dataset.room = id;
  const [number, name] = rooms[id];
  const code = document.createElement('span');
  code.textContent = number;
  const title = document.createElement('span');
  title.textContent = name;
  const label = document.createElement(id === 'lobby' ? 'div' : 'a');
  if (label instanceof HTMLAnchorElement) {
    label.href = '/?view=3d';
    label.title = 'Lobby';
    label.setAttribute('aria-label', number + ' ' + name + ' · Back to Lobby');
    label.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      throughDoor(label);
    });
  }
  label.className = 'destination';
  label.append(code, title);
  const initial = first && deck.querySelector<HTMLPictureElement>('picture[data-first]');
  if (initial && initial.dataset.room === id && initial.dataset.model === selected) preview = listen(initial);
  prepare(id, selected);
  const scene = preview!;
  preview = null;
  if (first) scene.setAttribute('data-first', '');
  const bio = first && id === 'lobby' && deck.querySelector('.arrival-bio');
  if (previous) {
    previous.toggleAttribute('data-previous', true);
    previous.removeAttribute('data-first');
    previous.removeAttribute('data-model');
  }
  deck.replaceChildren(...(previous ? [previous, scene, label] : [scene, label]));
  deck.setAttribute('role', 'region');
  deck.setAttribute('aria-label', name + ' preview');
  deck.removeAttribute('aria-hidden');
  if (bio) deck.append(bio);
  if (first && !travel && document.querySelector('#page article.post')) openingNote(where.pathname);
  const choose = (key: string | null) => {
    if (key !== trip.chosen) trip.study = false;
    trip.chosen = key;
    if (id !== 'projects') return;
    if (!key) {
      if (selected && !deck.querySelector('picture:not([data-model], [data-previous])')) {
        deck.prepend(poster(id));
        if (linkedModel(location.pathname, location.search)) {
          const url = new URL(location.href);
          url.searchParams.delete('model');
          url.searchParams.delete('try');
          replaceLocation(url);
        }
      }
      return;
    }
    return scene.dataset.model === key ? scene : poster(id, key);
  };
  const html = document.documentElement;
  if (html.hasAttribute('data-no-labels')) return;
  void import('./guidance.ts').then(({ guide }) => {
    if (trip === current && html.classList.contains('station')) trip.clear = guide(deck, id, choose, selected, throughDoor);
  }).catch(() => {});

}
