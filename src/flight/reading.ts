// The first article while the browser waits for the engine and its page layer.
import { articleFor } from '../app/reader/article.ts';
import { readerBounds, readerFrame } from '../engine/reader-frame.ts';
import '../styles/keys.css';
import '../styles/reader.css';

export async function startArticle(status: HTMLElement, path: string, follow: (a: HTMLAnchorElement) => void) {
  if (!status.isConnected || document.querySelector('#reader.open')) return;
  const article = await articleFor(path);
  if (!status.isConnected || article.closest('#reader')) return;
  const parent = status.parentElement!;
  const section = document.createElement('section');
  section.className = 'first-article';
  section.dataset.path = path;
  section.setAttribute('aria-label', 'Reader');
  const head = document.createElement('div');
  head.className = 'reader-head';
  const projects = path.startsWith('/portfolio/');
  const back = document.createElement('a');
  back.href = projects ? '/portfolio/' : '/blog/';
  back.className = 'reader-room';
  back.textContent = projects ? '← Project room' : '← Writing';
  const title = document.createElement('span');
  title.className = 'reader-title';
  const heading = article.querySelector('h1');
  title.textContent = heading?.textContent ?? '';
  title.setAttribute('aria-hidden', 'true');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'holo-key holo-close reader-close';
  close.title = projects ? 'Close project' : 'Close article';
  close.setAttribute('aria-label', close.title);
  close.addEventListener('click', () => follow(back));
  section.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    follow(back);
  });
  head.append(back, title, close);
  const scroll = document.createElement('div');
  scroll.className = 'reader-scroll';
  scroll.tabIndex = 0;
  scroll.append(article);
  if (heading) scroll.addEventListener('scroll', () => {
    section.toggleAttribute('data-past-title', scroll.scrollTop >= heading.offsetTop + heading.offsetHeight);
  }, { passive: true });
  const rail = document.createElement('nav');
  rail.className = 'reader-rail';
  rail.setAttribute('aria-label', 'Contents');
  const caption = document.createElement('p');
  caption.textContent = 'Contents';
  const list = document.createElement('ol');
  for (const heading of article.querySelectorAll<HTMLElement>('.post-body h2[id]')) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = path + '#' + heading.id;
    link.textContent = heading.textContent;
    link.addEventListener('click', (event) => {
      if (event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      scroll.scrollTop = heading.offsetTop - 18;
      scroll.focus({ preventScroll: true });
    });
    item.append(link);
    list.append(item);
  }
  rail.append(caption, list);
  section.append(head, rail, scroll);
  const size = () => {
    const frame = readerFrame(innerWidth, readerBounds(innerWidth, innerHeight));
    Object.assign(section.style, { width: frame.width + 'px', height: frame.height + 'px', transform: frame.transform });
    section.classList.toggle('phone', innerWidth <= 720);
  };
  size();
  parent.removeAttribute('aria-hidden');
  addEventListener('resize', size);
  const observer = new MutationObserver(() => {
    if (section.isConnected && scroll.contains(article)) return;
    removeEventListener('resize', size);
    observer.disconnect();
    section.remove();
  });
  observer.observe(parent, { childList: true, subtree: true });
  back.addEventListener('click', (event) => {
    if (event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    follow(back);
  });
  status.replaceWith(section);
  const anchor = location.hash && scroll.querySelector<HTMLElement>('#' + CSS.escape(location.hash.slice(1)));
  if (anchor) scroll.scrollTop = anchor.offsetTop;
  scroll.focus({ preventScroll: true });
}
