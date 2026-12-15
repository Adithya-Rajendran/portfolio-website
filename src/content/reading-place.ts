// The passage in view when a reader switches from the station to a standard page.
const key = 'arcadia:passage';
const blocks = 'h1, h2, h3, h4, p, li, pre, blockquote, figure, dt, dd, tr';
const views = (article: Element) => [...article.querySelectorAll<HTMLDetailsElement>('.shelf-switch > details')];
const line = () => Math.round(innerHeight * .36);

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
  const controller = new AbortController();
  const done = () => controller.abort();
  const { signal } = controller;
  for (const type of ['pointerdown', 'wheel', 'keydown', 'touchstart']) {
    addEventListener(type, done, { passive: true, once: true, signal });
  }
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
  setTimeout(done, 2500);
}
