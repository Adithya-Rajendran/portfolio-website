// Reading positions and keyboard focus on standard pages.
import { replaceLocation, savedReading, saveReading } from '../app/routes/history.ts';

const key = 'arcadia:passage';
const blocks = 'h1, h2, h3, h4, p, li, pre, blockquote, figure, dt, dd, tr';
const views = (article: Element) => [...article.querySelectorAll<HTMLDetailsElement>('.shelf-switch > details')];
const line = () => Math.round(innerHeight * .36);
const links = () => [...document.querySelectorAll<HTMLAnchorElement>('#page a[href], .story-entry a[href]')];
const address = (link: HTMLAnchorElement) => link.href.replace('?view=read', '');

function untilInput() {
  const controller = new AbortController();
  const stop = () => controller.abort();
  for (const type of ['pointerdown', 'wheel', 'keydown', 'touchstart']) {
    addEventListener(type, stop, { passive: true, once: true, signal: controller.signal });
  }
  return controller;
}

export function keepPageLink(event: MouseEvent, link: HTMLAnchorElement, entering: boolean) {
  if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      (link.target && link.target !== '_self') || link.hasAttribute('download') ||
      !document.documentElement.matches('html.browse:not([data-exterior])')) return;
  if (entering) {
    const page = new URL(location.href);
    if (page.searchParams.get('view') !== 'read') {
      page.searchParams.set('view', 'read');
      replaceLocation(page);
    }
  }
  const keyboard = link === document.activeElement && (!event.detail || link.matches(':focus-visible'));
  const index = keyboard ? links().indexOf(link) : -1;
  if (index >= 0) {
    saveReading({ url: location.href, link: index, top: link.getBoundingClientRect().top, source: address(link) });
  } else if (savedReading(location.href)) saveReading(null);
}

export function resumePageLink() {
  const place = savedReading(location.href);
  if (!place || (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type !== 'back_forward') return;
  const controller = untilInput();
  const resume = () => requestAnimationFrame(() => {
    if (controller.signal.aborted) return;
    controller.abort();
    const link = links()[place.link];
    if (location.href !== place.url || !link || address(link) !== place.source ||
        document.activeElement !== document.body || !link.getClientRects().length) return;
    const rect = link.getBoundingClientRect();
    if (place.top >= 0 && place.top + rect.height <= innerHeight) {
      scrollBy({ top: rect.top - place.top, behavior: 'instant' });
    }
    link.focus();
  });
  if (document.readyState === 'complete') resume();
  else addEventListener('pageshow', resume, { once: true, signal: controller.signal });
}

export function keepPassage() {
  const pane = document.querySelector<HTMLElement>('#reader.open:not([hidden]) .reader-scroll, .first-article .reader-scroll');
  if (!pane) return;
  const article = pane.querySelector('article.post, section.post-list');
  if (!article) return;
  const photos = views(article);
  const photo = photos.length ? photos.findIndex((node) => node.open) : undefined;
  const start = pane.scrollTop < 36;
  if (start && photo === undefined) return;
  const items = [...article.querySelectorAll(blocks)];
  const y = line();
  const index = items.findIndex((item) => item.getBoundingClientRect().bottom >= y);
  if (index < 0) return;
  const { top, height } = items[index].getBoundingClientRect();
  const offset = y < top ? y - top : (y - top) / Math.max(1, height);
  try {
    sessionStorage.setItem(key, JSON.stringify({ path: location.pathname, at: Date.now(), index, offset, photo, start }));
  } catch {}
}

export function resumePassage() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    sessionStorage.removeItem(key);
  } catch { return; }
  if (!saved || saved.path !== location.pathname || Date.now() - saved.at > 60_000 ||
      !Number.isInteger(saved.index) || !Number.isFinite(saved.offset)) return;
  const article = document.querySelector('#page article.post, #page section.post-list');
  if (!article) return;
  const photos = views(article);
  if (Number.isInteger(saved.photo) && saved.photo >= -1 && saved.photo < photos.length) {
    photos.forEach((node, index) => { node.open = index === saved.photo; });
  }
  if (saved.start) return;
  const item = article.querySelectorAll(blocks)[saved.index];
  if (!item) return;
  const controller = untilInput();
  const { signal } = controller;
  const resume = () => {
    if (signal.aborted || document.documentElement.classList.contains('station')) return;
    const { top, height } = item.getBoundingClientRect();
    const move = top + (saved.offset < 0 ? saved.offset : saved.offset * height) - line();
    if (Math.abs(move) > 1) scrollBy({ top: move, behavior: 'instant' });
  };
  resume();
  requestAnimationFrame(resume);
  addEventListener('pageshow', () => requestAnimationFrame(resume), { signal, once: true });
  void document.fonts.ready.then(resume);
  setTimeout(() => controller.abort(), 2500);
}
