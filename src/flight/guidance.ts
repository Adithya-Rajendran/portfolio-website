// Interactive targets on the room picture before the first live frame.
import { anticipate } from './transit.ts';
import { onTap } from '../tap.ts';
import { destination, importance, sign, finding, result, markerLabel } from '../app/components/points.ts';
import { doorLabel, doorRoutes, lobbyDoors, noteShortcuts, roomCodes, roomLink, studyShortcuts } from '../content/locations.ts';
import { bindScroll } from '../content/scroll.ts';
import { navigateItems } from '../content/navigation.ts';
import { siteIndex } from '../content/load.js';
import type { StationPick, SiteData } from '../engine/types.ts';
import { placeLabels, roomMargins, signalRay } from './labels.ts';
import { arrivalTargets } from './targets.ts';
import '../styles/signals.css';
import '../styles/hologram.css';
import '../styles/guidance.css';

type Stop = { current: boolean; year: string; org_short: string; url: string; title: string };
const index = () => siteIndex() as Promise<SiteData>;

export function previewPoint(room: string, key: string): StationPick {
  const point: StationPick = { id: key, kind: 'exhibit', name: key, verb: '', canRead: false };
  if (room === 'lobby' && key === 'STATION DESIGN') return { ...point, surface: 'projection', path: '/station/' };
  if (room === 'lobby') return { ...point, kind: 'door', stops: [...lobbyDoors[key === 'HUB LIFT' ? 'HUB LIFT' : 'LAB ROUTE']] };
  if (room === 'projects') return { ...point, surface: 'model', path: '/portfolio/' + key + '/' };
  if (room === 'writing') return { ...point, kind: 'terminal' };
  if (room === 'about') return { ...point, surface: 'model', path: key === 'FIELD BOOK' ? '/about/' : undefined };
  if (room === 'experience') return { ...point, kind: 'station', path: '/experience/' };
  return { ...point, kind: 'contact', path: '/contact/' };
}

export function previewLabels(room: string, w: number, h: number) {
  const { top } = roomMargins(room, w, h);
  const targets = arrivalTargets(room, w, h)
    .filter((p) => p.y >= top - 21 && p.y < h - 47 && p.width >= 12 && p.height >= 12)
    .map((p) => {
      const pick = previewPoint(room, p.key), weight = importance(pick);
      const x = pick.kind === 'contact' ? p.x - p.width / 2 : p.x;
      return { x, y: p.y, box: p, pick, slug: p.key, weight, rank: weight + (p.key.startsWith('NOW') ? .1 : 0) };
    }).sort((a, b) => b.rank - a.rank);
  return placeLabels(room, w, h, true, targets).map((spot, i) => ({ ...targets[i], spot }));
}

function node<K extends keyof HTMLElementTagNameMap>(kind: K, css: string, content?: string) {
  const el = document.createElement(kind);
  el.className = css;
  if (content) el.textContent = content;
  return el;
}

export function guide(deck: HTMLElement, room: string, choose: (key: string | null) => HTMLPictureElement | undefined, selected?: string, enter?: (link: HTMLAnchorElement) => void) {
  const nav = node('nav', 'arrival-pins');
  nav.setAttribute('aria-label', 'Explore this room');
  const detail = node('div', 'arrival-selection');
  detail.hidden = true;
  const controls = new AbortController();
  let backTo = '';
  let releaseScroll: (() => void) | undefined;
  let posts: SiteData['posts'] = [];
  const openHere = (link: HTMLAnchorElement) => {
    link.addEventListener('click', (event) => {
      if (!enter || event.defaultPrevented || event.button || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      enter(link);
    });
  };
  function route(link: HTMLAnchorElement, id: string) {
    link.href = roomLink(id);
    const prepare = () => anticipate(id);
    link.addEventListener('pointerenter', prepare);
    link.addEventListener('focus', prepare);
    openHere(link);
  }
  function close() {
    if (detail.hidden) return;
    releaseScroll?.();
    releaseScroll = undefined;
    choose(null);
    detail.hidden = true;
    nav.hidden = false;
    detail.replaceChildren();
    nav.querySelector<HTMLElement>('[data-target="' + CSS.escape(backTo) + '"]')?.focus({ preventScroll: true });
  }
  function align() {
    const notes = detail.querySelector<HTMLElement>('.arrival-note');
    if (!notes) return;
    const target = arrivalTargets(room, innerWidth, innerHeight).find((p) => p.key === backTo);
    if (!target) return;
    notes.style.setProperty('--origin-x', target.x - innerWidth / 2 + 'px');
    notes.style.setProperty('--origin-y', innerHeight - target.y + 'px');
  }
  function inspect(point: StationPick) {
    backTo = point.id;
    const picture = choose(point.id);
    const catalogue = point.kind === 'terminal';
    const panel = node('div', 'arrival-caption hologram ' + (catalogue ? 'arrival-note' : 'detail'));
    const light = node('span', 'holo-light');
    light.dataset.edge = catalogue ? 'base' : 'frame';
    light.setAttribute('aria-hidden', 'true');
    if (catalogue) light.append(node('span', 'holo-ray'), node('span', 'holo-origin'));
    const head = node('div', 'arrival-head');
    const subject = node('strong', 'arrival-subject', sign(point));
    const back = node('button', 'holo-key holo-close');
    back.type = 'button';
    back.title = 'Back to room';
    back.setAttribute('aria-label', back.title);
    back.addEventListener('click', close);
    head.append(subject, back);
    panel.append(light, head);
    panel.addEventListener('keydown', (event) => navigateItems(event));
    if (picture && point.path) {
      const entry = document.querySelector('#page .post-list li > a[href="' + CSS.escape(point.path) + '"]');
      if (entry?.textContent) subject.textContent = entry.textContent.trim();
      else void index().then(({ projects }) => {
        const item = projects.find((project) => project.url === point.path);
        if (item) subject.textContent = item.title;
      });
      detail.append(picture);
      panel.append(node('span', 'arrival-finding', finding(point)));
    }
    if (point.surface === 'projection') {
      panel.append(node('span', 'arrival-finding', 'Explore the twin rings, transfer hub and six rooms in 30 drawings.'));
    }
    if (point.name === 'TELESCOPE') panel.append(node('span', 'arrival-finding', 'The telescope will open when the room is ready.'));
    if (catalogue) {
      const scroll = node('span', 'holo-scroll');
      scroll.role = 'group';
      scroll.hidden = true;
      scroll.setAttribute('aria-label', 'Scroll field notes');
      const up = node('button', 'holo-key'), down = node('button', 'holo-key');
      up.type = down.type = 'button';
      up.setAttribute('aria-label', 'Scroll up');
      down.setAttribute('aria-label', 'Scroll down');
      scroll.append(up, down);
      back.before(scroll);
      const track = node('div', 'arrival-track holo-track');
      const list = node('nav', 'arrival-list', 'Loading notes…');
      list.id = 'arrival-notes';
      list.setAttribute('aria-label', 'Field notes');
      list.setAttribute('aria-busy', 'true');
      track.append(list);
      panel.append(track);
      void index().then(({ posts: items }) => {
        if (controls.signal.aborted || !panel.isConnected) return;
        list.replaceChildren();
        for (const post of items) {
          const link = node('a', '', post.title);
          link.href = post.url;
          link.append(node('span', '', post.minutes + ' min'));
          openHere(link);
          list.append(link);
        }
        if (!items.length) {
          const link = node('a', '', 'Open reading list →');
          link.href = '/blog/?view=read';
          list.append(link);
        }
        list.removeAttribute('aria-busy');
        releaseScroll = bindScroll(list, up, down);
      });
    } else if (point.path) {
      const actions = node('div', 'arrival-actions');
      const link = node('a', 'arrival-read', 'Read project →');
      link.href = point.path + '?view=read';
      if (picture) openHere(link);
      if (point.surface === 'projection') {
        link.textContent = 'Station plans ↗';
        link.href = point.path;
      }
      if (point.kind === 'contact') link.textContent = 'Contact details →';
      if (room === 'about') link.textContent = 'Read bio →';
      if (point.kind === 'station') {
        link.textContent = 'View timeline →';
        void index().then(({ profile }) => {
          const stops = profile?.timeline as Stop[] | undefined;
          const stop = stops?.find((e) => (e.current ? 'NOW' : e.year) + ' · ' + e.org_short.toUpperCase() === point.name);
          if (!stop) return;
          const url = new URL(stop.url, location.href);
          url.searchParams.set('view', 'read');
          link.href = url.href;
          link.textContent = 'Read entry →';
          head.after(node('span', 'arrival-finding', finding({ ...point, path: stop.url }) ?? stop.title));
        });
      }
      actions.append(link);
      panel.append(actions);
    }
    detail.append(panel);
    nav.hidden = true;
    detail.hidden = false;
    align();
    back.focus({ preventScroll: true });
  }
  function draw() {
    const focus = document.activeElement instanceof HTMLElement && nav.contains(document.activeElement) ? document.activeElement.dataset.target : '';
    const stop = document.activeElement instanceof HTMLElement && nav.contains(document.activeElement) ? document.activeElement.dataset.stop : '';
    const pins = previewLabels(room, innerWidth, innerHeight);
    const next = pins.flatMap<HTMLElement>(({ pick, x, y, spot }) => {
      const dx = spot.x - x, dy = spot.y - y;
      const label = sign(pick), link = pick.kind === 'door';
      const button = link ? node('a', 'arrival-pin') : node('button', 'arrival-pin');
      button.setAttribute('aria-label', markerLabel(pick));
      button.dataset.target = pick.id;
      button.style.left = x + 'px';
      button.style.top = y + 'px';
      button.style.setProperty('--mx', dx + 'px');
      button.style.setProperty('--my', dy + 'px');
      const ray = signalRay(dx, dy, Math.max(0, doorRoutes(pick.stops).length - 1), innerHeight <= 500);
      button.style.setProperty('--arm', ray.arm + 'px');
      button.style.setProperty('--slope', ray.slope + 'rad');
      const flag = node('span', 'signal');
      flag.dataset.kind = pick.kind;
      flag.setAttribute('aria-hidden', 'true');
      const text = node('span', 'point-name');
      text.append(node('span', '', label));
      const value = result(pick);
      if (value) {
        text.append(' ', node('small', '', value));
        const detail = finding(pick);
        if (detail) button.setAttribute('aria-description', detail);
      }
      if (!link) text.append(node('b', '', '+'));
      flag.append(node('span', 'leader'), node('span', 'reticle'), text);
      button.append(flag);
      if (button instanceof HTMLAnchorElement) {
        route(button, destination(pick)!);
        const links = node('div', 'door-links');
        links.style.transform = 'translate(' + spot.x + 'px,' + spot.y + 'px)';
        for (const id of doorRoutes(pick.stops).slice(1)) {
          const link = node('a', '', doorLabel(id));
          link.dataset.stop = id;
          route(link, id);
          links.append(link);
        }
        return [button, links];
      } else {
        button.type = 'button';
        button.addEventListener('click', () => inspect(pick));
      }
      return button;
    });
    const verb = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Choose';
    const clock = pins.some(({ slug }) => slug === 'robot-scene-memory');
    const tip = node('span', 'arrival-tip', verb + (clock ? ' Object memory to find the clock' : ' a marker to explore'));
    nav.replaceChildren(...next);
    align();
    if (pins.length && (room === 'lobby' || clock)) nav.append(tip);
    if (room === 'projects' || room === 'writing') {
      const studies = node('div', 'study-links');
      const writing = room === 'writing';
      for (const item of writing ? noteShortcuts : studyShortcuts) {
        if (!(writing ? posts : pins).some((pin) => pin.slug === item.slug)) continue;
        const link = node('a', '', item.label);
        link.href = 'url' in item ? item.url : (writing ? '/blog/' : '/portfolio/') + item.slug + '/';
        openHere(link);
        const arrow = node('span', '', '→');
        arrow.setAttribute('aria-hidden', 'true');
        link.append(arrow);
        studies.append(link);
      }
      if (studies.childElementCount) nav.append(studies);
    }
    if (stop) nav.querySelector<HTMLElement>('[data-stop="' + CSS.escape(stop) + '"]')?.focus({ preventScroll: true });
    else if (focus) next.find((button) => button.dataset.target === focus)?.focus({ preventScroll: true });
  }
  draw();
  if (room === 'writing') void index().then((site) => {
    if (controls.signal.aborted) return;
    posts = site.posts;
    draw();
  });
  deck.setAttribute('role', 'region');
  deck.setAttribute('aria-label', roomCodes[room][1] + ' preview');
  deck.removeAttribute('aria-hidden');
  deck.append(nav, detail);
  if (selected) inspect(previewPoint(room, selected));
  const { signal } = controls;
  onTap(detail, (event) => {
    if (!deck.hasAttribute('data-reading') && event.target instanceof Element && !event.target.closest('.arrival-caption')) close();
  }, signal);
  addEventListener('resize', draw, { signal });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !deck.hasAttribute('data-reading') && !detail.hidden) { e.preventDefault(); close(); }
  }, { signal });
  return () => {
    controls.abort();
    releaseScroll?.();
    if (detail.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      nav.querySelector('.arrival-tip')?.remove();
      nav.inert = true;
      nav.className = 'arrival-out';
      setTimeout(() => nav.remove(), 680);
    } else nav.remove();
    deck.setAttribute('aria-hidden', 'true');
    if (detail.querySelector('.arrival-model.ready')) {
      detail.inert = true;
      detail.className = 'arrival-handoff';
      setTimeout(() => detail.remove(), 1100);
    } else detail.remove();
  };
}
