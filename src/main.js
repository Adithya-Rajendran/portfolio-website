// The entry of the page: the plain page without WebGL 2, or else the station and the page layer that uses it.
import { readerPort } from './app/reader/port.ts';
import { replaceLocation } from './app/routes/history.ts';
import { cabin, prepare, transit } from './flight/transit.ts';
import { linkedModel } from './content/locations.ts';
import { loadData, loadRooms } from './content/load.js';
import { GL_ATTRS } from './engine/context.js';
import { params } from './engine/dev.js';
import { stayPlain } from './app/shell/plain.ts';
import { keepPassage, resumePassage } from './content/reading-place.ts';
import { navigation, photographs, readingTools } from './content/reader.js';

const original = location.pathname;
const originalTitle = document.title;
const article = () => document.querySelector('#page article.post, #page section.post-list');
const hasArticle = !!article();

function stepInside() {
  const page = new URL(location.href);
  page.searchParams.delete('view');
  if (scrollY < 80) page.hash = '';
  else {
    const mark = [...document.querySelectorAll('#page .post-body h2[id], #page section.entry[id], #page .post-cover[id]')]
      .filter((node) => node.getBoundingClientRect().top < innerHeight * .4).pop();
    page.hash = mark?.id ?? '';
  }
  if (page.href !== location.href) replaceLocation(page);
}

function readingPage() {
  const page = new URL(location.href);
  const slug = linkedModel(page.pathname, page.search);
  if (slug) page.pathname = '/portfolio/' + slug + '/';
  const place = readerPort.place();
  if (place?.anchor !== undefined && place.url.split('#')[0] === page.pathname) page.hash = place.anchor;
  page.searchParams.delete('model');
  page.searchParams.delete('try');
  page.searchParams.set('view', 'read');
  return page;
}

function readHere() {
  readerPort.finishJump();
  keepPassage();
  const page = readingPage();
  if (page.href === location.href) return location.reload();
  location.replace(page);
}

function hasWebGL2() {
  try {
    const canvas = document.querySelector('canvas#scene');
    if (!(canvas instanceof HTMLCanvasElement)) return false;
    const gl = canvas.getContext('webgl2', GL_ATTRS);
    if (!(gl instanceof WebGL2RenderingContext)) return false;
    canvas.addEventListener('webglcontextlost', () => {
      if (location.pathname !== original || (hasArticle && !article())) return readHere();
      const enter = document.querySelector('[data-enter]');
      if (enter instanceof HTMLButtonElement) enter.hidden = true;
      stayPlain('The graphics context was lost.', 'load');
    }, { once: true });
    void import('./engine/room/model.ts').then(({ primeRoom }) => primeRoom(cabin(location.pathname), gl)).catch(() => {});
    return true;
  } catch { return false; }
}

async function start() {
  transit();
  const data = loadData(rooms?.catch(() => loadRooms()));
  data.catch(() => {});
  const layer = import('./app/main.tsx');
  layer.catch(() => {});
  const demo = params().get('ui') === 'demo' ? import('./app/components/Demo.tsx').then((m) => m.Demo) : Promise.resolve(null);
  demo.catch(() => {});
  let shell;
  try { shell = await import('./app/shell/boot.ts'); } catch (e) { return stayPlain('The station code did not load: ' + (e instanceof Error ? e.message : String(e)), 'load'); }
  await shell.boot(data, layer, demo)
    .catch((e) => stayPlain('The station did not start: ' + (e instanceof Error ? e.message : String(e)), 'load'));
}

function offer() {
  const html = document.documentElement;
  const enter = document.querySelector('[data-enter]'), leave = document.getElementById('leave');
  if (!(enter instanceof HTMLButtonElement) || !leave) return;
  let ready = false, position = 0;
  enter.hidden = false;
  enter.addEventListener('click', () => {
    enter.hidden = true;
    if (!ready && !hasWebGL2()) return stayPlain();
    position = window.scrollY;
    stepInside();
    html.className = 'station';
    window.scrollTo(0, 0);
    leave.hidden = false;
    leave.focus({ preventScroll: true });
    if (ready) return;
    html.toggleAttribute('data-entering', true);
    void start().then(() => { ready = true; })
      .catch((error) => stayPlain(String(error), 'load'))
      .finally(() => html.removeAttribute('data-entering'));
  });
  leave.addEventListener('click', () => {
    if (!ready || location.pathname !== original || (hasArticle && !article()) || !document.querySelector('#loader.done')) return readHere();
    replaceLocation(readingPage());
    html.className = 'browse';
    document.title = originalTitle;
    leave.hidden = true;
    enter.hidden = false;
    enter.focus({ preventScroll: true });
    window.scrollTo(0, position);
  });
}

function approach() {
  const root = document.querySelector('[data-orbit]');
  const skip = root?.closest('.approach')?.querySelector('.skip-ahead');
  if (skip instanceof HTMLAnchorElement) skip.href = location.pathname + location.search + '#projects';
  if (typeof WebGL2RenderingContext !== 'function' || (!root && !document.querySelector('.inspect-link'))) return;
  root?.querySelector('canvas')?.addEventListener('webglcontextcreationerror', () => {
    document.documentElement.removeAttribute('data-inspect');
  }, { once: true });
  for (const link of document.querySelectorAll('.inspect-link')) {
    if (!(link instanceof HTMLAnchorElement)) continue;
    const slug = linkedModel(link.pathname, link.search);
    if (!slug) continue;
    let timer = 0;
    const cancel = () => clearTimeout(timer);
    const preview = () => {
      cancel();
      timer = window.setTimeout(() => prepare('projects', slug), 160);
    };
    if (!dataSaver) {
      link.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') preview(); });
      link.addEventListener('pointerleave', cancel);
      link.addEventListener('focus', () => { if (link.matches(':focus-visible')) preview(); });
      link.addEventListener('blur', cancel);
    }
    link.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return;
      cancel();
      link.toggleAttribute('data-departing', true);
    });
    window.addEventListener('pageshow', () => link.removeAttribute('data-departing'));
  }
  if (!(root instanceof HTMLElement) || !document.documentElement.hasAttribute('data-inspect') || navigator.connection?.saveData
      || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof DecompressionStream !== 'function') return;
  if (!document.documentElement.hasAttribute('data-exterior')) {
    root.querySelector('.orbit-preview')?.removeAttribute('hidden');
    return;
  }
  const start = document.createElement('link');
  start.rel = 'preload';
  start.as = 'fetch';
  start.href = '/flight/approach.arc';
  start.crossOrigin = 'anonymous';
  start.fetchPriority = 'low';
  document.head.append(start);
  void import('./flight/main.ts').then(async (m) => {
    const fly = await m.fly(root);
    if (!fly) return;
    let leaving = false;
    window.addEventListener('pageshow', () => { leaving = false; });
    for (const link of document.querySelectorAll('a[data-dock]')) {
      if (!(link instanceof HTMLAnchorElement)) continue;
      link.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (leaving) { e.preventDefault(); return; }
        const id = link.dataset.dock;
        if (id !== 'projects' && id !== 'writing' && id !== 'lobby') return;
        if (!fly(id)) return;
        e.preventDefault();
        leaving = true;
        prepare(id);
        window.setTimeout(() => location.assign(link.href), 785);
      });
    }
  }).catch(() => {});
}

window.addEventListener('pageswap', (e) => {
  if (!e.viewTransition || document.querySelector('.approach[data-departing], .inspect-link[data-departing]')) return;
  void e.viewTransition.ready.catch(() => {});
  e.viewTransition.skipTransition();
});

window.stationStarted = true;
navigation();
const dataSaver = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || '');
photographs(dataSaver ? 0 : Math.round(Math.min(480, innerHeight * .55)));
const rooms = readingTools();
const entry = new URL(location.href);
const failure = entry.searchParams.get('failed3d');
if (entry.searchParams.get('view') === 'read') resumePassage();
if ((failure === 'gl' || failure === 'load') && entry.searchParams.get('view') === 'read' && document.getElementById('page')) {
  entry.searchParams.delete('failed3d');
  replaceLocation(entry);
  window.stationPlain(failure);
} else if (document.getElementById('loader')?.dataset.failed) console.warn('The entry started after the page went plain.');
else if (document.documentElement.classList.contains('browse')) {
  if (linkedModel(entry.pathname, entry.search)) readHere();
  else {
    if (entry.searchParams.get('view') === '3d' || (entry.searchParams.get('view') === 'orbit' && !document.documentElement.hasAttribute('data-exterior'))) replaceLocation(readingPage());
    approach();
    offer();
  }
} else if (!hasWebGL2()) {
  if (entry.searchParams.get('view') === '3d') stayPlain();
  else {
    document.documentElement.className = 'browse';
    document.documentElement.removeAttribute('data-inspect');
    approach();
    offer();
  }
} else {
  const leave = document.getElementById('leave');
  if (leave) {
    leave.hidden = false;
    leave.addEventListener('click', readHere);
  }
  await start();
}
