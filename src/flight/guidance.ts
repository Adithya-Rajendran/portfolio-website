// Interactive targets on the room picture before the first live frame.
import { anticipate } from './transit.ts';
import { onTap } from '../tap.ts';
import { destination, importance, sign, finding, result, markerLabel } from '../app/components/points.ts';
import { doorLabel, doorRoutes, lobbyDoors, noteShortcuts, roomCodes, roomLink, studyShortcuts } from '../content/locations.ts';
import { siteIndex } from '../content/load.js';
import type { StationPick, SiteData } from '../engine/types.ts';
import { placeLabels, roomMargins } from './labels.ts';
import { arrivalTargets } from './targets.ts';
import '../styles/signals.css';
import '../styles/guidance.css';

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
    choose(null);
    detail.hidden = true;
    nav.hidden = false;
    detail.replaceChildren();
    nav.querySelector<HTMLElement>('[data-target="' + CSS.escape(backTo) + '"]')?.focus({ preventScroll: true });
  }
  function inspect(point: StationPick) {
    backTo = point.id;
    const picture = choose(point.id);
    const back = node('button', 'wait-back', '← Back');
    back.type = 'button';
    back.addEventListener('click', close);
    const content = node('div', 'arrival-caption');
    const subject = node('strong', 'arrival-subject', sign(point));
    content.append(subject);
    if (picture && point.path) {
      const entry = document.querySelector('#page .post-list li > a[href="' + CSS.escape(point.path) + '"]');
      if (entry?.textContent) subject.textContent = entry.textContent.trim();
      else void (siteIndex() as Promise<SiteData>).then(({ projects }) => {
        const item = projects.find((project) => project.url === point.path);
        if (item) subject.textContent = item.title;
      });
      detail.append(picture);
      content.append(node('span', 'arrival-finding', finding(point)));
    }
    if (point.surface === 'projection') {
      content.append(node('span', 'arrival-finding', 'Explore Arcadia’s twin rings, transfer hub and six rooms in the engineering drawings.'));
    }
    const catalogue = room === 'writing' && point.kind === 'terminal';
    if (catalogue) {
      content.classList.add('arrival-note');
      const list = node('nav', 'arrival-list', 'Loading notes…');
      list.setAttribute('aria-label', 'Field notes');
      list.setAttribute('aria-busy', 'true');
      content.append(list);
      const showList = (items: SiteData['posts']) => {
        if (controls.signal.aborted) return;
        list.replaceChildren();
        for (const post of items) {
          const link = node('a', '', post.title);
          link.href = post.url;
          link.append(node('span', '', post.minutes + ' min'));
          openHere(link);
          list.append(link);
        }
        if (!items.length) list.textContent = 'Open the reading list to browse all notes.';
        list.removeAttribute('aria-busy');
      };
      if (posts.length) showList(posts);
      else void (siteIndex() as Promise<SiteData>).then((index) => showList(index.posts));
    }
    const actions = node('div', 'arrival-actions');
    actions.append(back);
    const path = point.path ?? (point.kind === 'terminal' ? '/blog/' : null);
    if (path) {
      const link = node('a', 'arrival-read', room === 'projects' ? 'Read project →' : room === 'writing' ? 'Reading list →' : 'Read now →');
      if (point.surface === 'projection') {
        link.textContent = 'Station plans ↗';
        link.href = path;
      } else {
        link.href = path + '?view=read';
        if (picture) openHere(link);
      }
      actions.append(link);
    }
    content.append(actions);
    detail.append(content);
    nav.hidden = true;
    detail.hidden = false;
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
      button.style.setProperty('--arm', Math.hypot(dx, dy) + 'px');
      button.style.setProperty('--slope', Math.atan2(dy, dx) + 'rad');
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
    if (pins.length) nav.append(tip);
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
  if (room === 'writing') void (siteIndex() as Promise<SiteData>).then((index) => {
    if (controls.signal.aborted) return;
    posts = index.posts;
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
