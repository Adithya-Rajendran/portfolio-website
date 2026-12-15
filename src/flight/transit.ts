// Responsive arrival pictures and destination names for the six cabins.
import { replaceLocation } from '../app/routes/history.ts';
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
  if (image.complete && image.naturalWidth) ready();
  else image.addEventListener('load', ready, { once: true });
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
export function selectedModel() {
  if (current?.room !== 'projects' || !current.chosen) return;
  const model = exhibit(current.chosen);
  if (model) return { model, study: current.study };
}

export function land(room: string) {
  const trip = current;
  if (trip?.room !== room) return null;
  current = null;
  const focus = !!document.activeElement?.closest('.arrival-pins, .arrival-selection');
  const target = focus && document.activeElement instanceof HTMLElement ? document.activeElement.dataset.target : null;
  trip.clear?.();
  return { chosen: trip.chosen, focus, target };
}

export function prepare(id: string, slug?: string): void {
  if (!Object.hasOwn(rooms, id) || (preview?.dataset.room === id && preview.dataset.model === slug)) return;
  preview = poster(id, slug);
}

export function transit(id = cabin(location.pathname), where: Pick<Location, 'pathname' | 'search'> = location): void {
  const deck = document.getElementById('transit');
  if (!deck || !Object.hasOwn(rooms, id) || deck.dataset.room === id) return;
  current?.clear?.();
  const selected = id === 'projects' ? linkedModel(where.pathname, where.search) : undefined;
  const trip: Arrival = { room: id, chosen: selected ?? null, study: !!selected && new URLSearchParams(where.search).get('try') === '1' };
  current = trip;
  const first = !deck.dataset.room;
  deck.dataset.room = id;
  const [number, name] = rooms[id];
  const code = document.createElement('span');
  code.textContent = number;
  const title = document.createElement('span');
  title.textContent = name;
  const label = document.createElement('div');
  label.className = 'destination';
  label.append(code, title);
  const initial = first && deck.querySelector<HTMLPictureElement>('picture[data-first]');
  if (initial && initial.dataset.room === id && initial.dataset.model === selected) preview = listen(initial);
  prepare(id, selected);
  const scene = preview!;
  preview = null;
  if (first) scene.setAttribute('data-first', '');
  const bio = first && id === 'lobby' && deck.querySelector('.arrival-bio');
  deck.replaceChildren(scene, label);
  if (bio) deck.append(bio);
  const choose = (key: string | null) => {
    if (key !== trip.chosen) trip.study = false;
    trip.chosen = key;
    if (id !== 'projects') return;
    if (!key) {
      if (selected && !deck.querySelector('picture:not([data-model])')) {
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
  if (html.hasAttribute('data-no-labels') || where.pathname.split('/').filter(Boolean).length > 1) return;
  void import('./guidance.ts').then(({ guide }) => {
    if (trip === current && html.classList.contains('station')) trip.clear = guide(deck, id, choose, selected);
  }).catch(() => {});

}
