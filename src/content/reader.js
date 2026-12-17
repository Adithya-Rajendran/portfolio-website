// The compact site menu and the read-only portfolio bridge.
import { prepareImages } from './images.ts';
import { navigateItems } from './navigation.ts';
import { loadRooms } from './load.js';
import { keepPageLink, resumePageLink } from './reading-place.ts';

const stores = ['localStorage', 'sessionStorage'];

function needsReadingQuery() {
  return stores.every(name => {
    try { return window[name].getItem('arcadia:view') !== 'read'; } catch { return true; }
  });
}

function chooseView(event) {
  if (event.defaultPrevented || event.button > 1 || !(event.target instanceof Element)) return;
  const control = event.target.closest('#leave, [data-enter], a[href]');
  if (!control) return;
  let read = control.id === 'leave';
  if (control instanceof HTMLAnchorElement) {
    if (control.origin !== location.origin) return;
    const view = new URLSearchParams(control.search).get('view');
    read = view === 'read' && control.matches('.orbit-exit');
    const entering = view === '3d' || view === 'orbit';
    keepPageLink(event, control, entering);
    if (!read && !entering) {
      if (!control.search && control.pathname.endsWith('/') && new URLSearchParams(location.search).get('view') === 'read' && needsReadingQuery()) control.search = '?view=read';
      return;
    }
  } else if (event.button !== 0) return;
  for (const storage of stores) {
    try {
      if (read) { window[storage].setItem('arcadia:view', 'read'); return; }
      window[storage].removeItem('arcadia:view');
    } catch {}
  }
}

export function navigation() {
  resumePageLink();
  document.addEventListener('click', chooseView, true);
  document.addEventListener('auxclick', chooseView, true);
  const nav = document.getElementById('pagenav');
  const menu = nav?.querySelector('details');
  if (!menu) return;
  menu.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && !menu.contains(event.relatedTarget)) menu.open = false;
  });
  document.addEventListener('click', (event) => {
    if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    } else navigateItems(event);
  });
}

export function readingTools() {
  const context = Reflect.get(document, 'modelContext');
  if (typeof context?.registerTool !== 'function') return;
  const controller = new AbortController();
  addEventListener('pagehide', (event) => { if (!event.persisted) controller.abort(); });
  const rooms = loadRooms();
  Promise.all([rooms, import('./portfolio.ts')]).then(([content, tools]) =>
    tools.registerPortfolio(context, content, controller.signal)
  ).catch((error) => {
    controller.abort();
    console.warn('Portfolio reading tools are unavailable.', error);
  });
  return rooms;
}

export function photographs(margin = 390) {
  const page = document.getElementById('page');
  if (page) prepareImages(page);
  const sources = document.querySelectorAll('source[data-preview]');
  if (typeof IntersectionObserver === 'undefined') {
    sources.forEach((source) => source.remove());
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      entry.target.querySelector('[data-preview]')?.remove();
    }
  }, { rootMargin: margin + 'px 0px' });
  for (const source of sources) if (source.parentElement) observer.observe(source.parentElement);
  addEventListener('beforeprint', () => { observer.disconnect(); sources.forEach((source) => source.remove()); }, { once: true });
}
