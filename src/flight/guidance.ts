// Interactive targets on the room picture before the first live frame.
import { importance, sign, finding, result } from '../app/components/points.ts';
import { studyShortcuts } from '../content/locations.ts';
import type { StationPick } from '../engine/types.ts';
import { placeLabels, roomMargins } from './labels.ts';
import { arrivalTargets } from './targets.ts';
import '../styles/signals.css';
import '../styles/guidance.css';

export function previewPoint(room: string, key: string): StationPick {
  const point: StationPick = { id: key, kind: 'exhibit', name: key, verb: '', canRead: false };
  if (room === 'lobby' && key === 'STATION DESIGN') return { ...point, surface: 'projection', path: '/station/' };
  if (room === 'lobby') return { ...point, kind: 'door', stops: key === 'HUB LIFT' ? ['about', 'experience', 'writing'] : ['projects'] };
  if (room === 'projects') return { ...point, surface: 'model', path: '/portfolio/' + key + '/' };
  if (room === 'writing') return key === 'CATALOGUE' ? { ...point, kind: 'terminal' } : { ...point, path: '/blog/' + key + '/' };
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

export function guide(deck: HTMLElement, room: string, choose: (key: string | null) => HTMLPictureElement | undefined, selected?: string) {
  const nav = node('nav', 'arrival-pins');
  nav.setAttribute('aria-label', 'Explore this room');
  const detail = node('div', 'arrival-selection');
  detail.hidden = true;
  const controls = new AbortController();
  let backTo = '';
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
    const entry = point.path && (picture || room === 'writing')
      ? document.querySelector('#page .post-list li > a[href="' + CSS.escape(point.path) + '"]') : null;
    const name = entry?.textContent?.trim() || sign(point);
    const note = room === 'writing' && entry?.parentElement;
    if (note) {
      content.classList.add('arrival-note');
      content.setAttribute('role', 'group');
      content.setAttribute('aria-label', name);
      const copy = node('div', 'arrival-abstract');
      const meta = note.querySelector('.post-meta')?.textContent?.trim();
      const summary = note.querySelector('p:not(.post-meta)')?.textContent?.trim();
      if (meta) copy.append(node('p', 'arrival-meta', meta));
      copy.append(node('h2', 'arrival-subject', name));
      if (summary) copy.append(node('p', 'arrival-finding', summary));
      content.append(copy);
    } else content.append(node('strong', 'arrival-subject', name));
    if (picture) {
      detail.append(picture);
      content.append(node('span', 'arrival-finding', finding(point)));
    }
    if (point.surface === 'projection') {
      content.append(node('span', 'arrival-finding', 'Explore Arcadia’s twin rings, transfer hub and six rooms in the engineering drawings.'));
    }
    const actions = node('div', 'arrival-actions');
    actions.append(back);
    const path = point.path ?? (point.kind === 'terminal' ? '/blog/' : null);
    if (path) {
      const link = node('a', 'arrival-read', room === 'projects' ? 'Read project →' : room === 'writing' ? (point.kind === 'terminal' ? 'All notes →' : 'Read note →') : 'Read now →');
      if (point.surface === 'projection') {
        link.textContent = 'Station plans ↗';
        link.href = path;
      } else link.href = path + '?view=read';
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
    const pins = previewLabels(room, innerWidth, innerHeight);
    const next = pins.map(({ pick, x, y, spot }) => {
      const dx = spot.x - x, dy = spot.y - y;
      const label = sign(pick), link = pick.kind === 'door';
      const button = link ? node('a', 'arrival-pin') : node('button', 'arrival-pin');
      button.setAttribute('aria-label', label);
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
        text.append(node('small', '', value));
        button.setAttribute('aria-description', finding(pick) ?? value);
      }
      text.append(node('b', '', link ? '→' : '+'));
      flag.append(node('span', 'leader'), node('span', 'reticle'), text);
      button.append(flag);
      if (button instanceof HTMLAnchorElement) button.href = pick.id === 'HUB LIFT' ? '/blog/?view=3d' : '/portfolio/?view=3d';
      else {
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
    if (room === 'projects') {
      const studies = node('div', 'study-links');
      for (const item of studyShortcuts) {
        if (!pins.some((pin) => pin.slug === item.slug)) continue;
        const link = node('a', '', item.label);
        link.href = '/portfolio/' + item.slug + '/';
        const arrow = node('span', '', '→');
        arrow.setAttribute('aria-hidden', 'true');
        link.append(arrow);
        studies.append(link);
      }
      if (studies.childElementCount) nav.append(studies);
    }
    if (focus) next.find((button) => button.dataset.target === focus)?.focus({ preventScroll: true });
  }
  draw();
  deck.removeAttribute('aria-hidden');
  deck.append(nav, detail);
  if (selected) inspect(previewPoint(room, selected));
  const { signal } = controls;
  addEventListener('resize', draw, { signal });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !detail.hidden) { e.preventDefault(); close(); }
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
