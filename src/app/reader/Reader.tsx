// The reader's frame: the title, CLOSE, the contents, the article in its scroll area, the progress, the copy buttons and their toast.
import { For, Show, createEffect, createMemo, createSignal, flush, getOwner, isDisposed, onSettled, runWithOwner } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { projectListAnchor, study } from '../../content/locations.ts';
import type { ReaderInfo } from '../../engine/types.ts';
import { Hologram, HologramClose } from '../components/Hologram.tsx';
import { useStation } from '../state/station.ts';
import { useContent } from '../state/content.ts';
import { ScrollArea } from '../ui/ScrollArea.tsx';
import { Progress } from '../ui/Progress.tsx';
import type { Notes } from '../ui/Toast.tsx';
import { articleFor } from './article.ts';
import { savedReading, saveReading } from '../routes/history.ts';
import { clipOf, offScreen } from './place.ts';
import { readerPort } from './port.ts';
import '../../styles/reader.css';

interface LateNotes {
  ui: typeof import('../ui/Toast.tsx');
  notes: Notes;
}

interface Head {
  id: string;
  text: string;
}

const COPIED_MS = 1600;
const HEADS = '.post-body h2[id], section.entry[id] > h2';

export function Reader(): JSX.Element {
  const { station, state } = useStation();
  const content = useContent();
  const words = content.reader;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const owner = getOwner();
  const [late, setLate] = createSignal<LateNotes | null>(null);
  let notesAsked: Promise<LateNotes | null> | null = null;
  const notesLater = () => (notesAsked ??= import('../ui/Toast.tsx').then((ui) => {
    if (owner && isDisposed(owner)) return null;
    const made = { ui, notes: runWithOwner(owner, () => ui.createNotes()) };
    setLate(made);
    return made;
  }, (e: unknown) => {
    notesAsked = null;
    throw e;
  }));
  const [title, setTitle] = createSignal('');
  const [heads, setHeads] = createSignal<Head[]>([]);
  const [current, setCurrent] = createSignal(-1);
  const [fraction, setFraction] = createSignal(0);
  const projects = () => !!state.reader().url?.startsWith('/portfolio/');
  const project = createMemo(() => /^\/portfolio\/([^/]+)\/?$/.exec(state.reader().url?.split('#')[0] ?? '')?.[1]);
  const trial = createMemo(() => study(project()));
  const mark = () => content.rooms[state.reader().opening ?? state.room().id ?? '']?.nav ?? '';
  let host!: HTMLDivElement, head!: HTMLDivElement, rail!: HTMLElement, scroll!: HTMLDivElement, body!: HTMLDivElement;
  let heading: HTMLElement | null = null;
  let marks: HTMLElement[] = [], goTo: string | null = null;
  let endHeading = -1, atEnd = false;
  let pendingJump: string | null = null;

  function followHeading(index: number) {
    if (index < 0) { rail.scrollTop = 0; return; }
    const link = rail.querySelectorAll('a')[index];
    if (!link || !rail.clientHeight) return;
    const top = link.offsetTop, bottom = top + link.offsetHeight;
    if (top < rail.scrollTop) rail.scrollTop = top;
    else if (bottom > rail.scrollTop + rail.clientHeight) rail.scrollTop = bottom - rail.clientHeight;
  }

  createEffect(current, followHeading);

  function progress(resized = false) {
    if (!scroll.clientHeight) return;
    const max = scroll.scrollHeight - scroll.clientHeight, top = Math.min(max, Math.max(0, scroll.scrollTop));
    host.toggleAttribute('data-past-title', !!heading && top >= heading.offsetTop + heading.offsetHeight);
    if (atEnd && top < max - 1) endHeading = -1;
    atEnd = top >= max - 1;
    let now = -1;
    if (atEnd && endHeading >= 0) now = endHeading;
    else if (atEnd && top > 0) now = marks.length - 1;
    else while (now + 1 < marks.length && marks[now + 1].offsetTop < top + 90) now++;
    if (resized) followHeading(now);
    setFraction(atEnd ? 1 : top / max);
    setCurrent(now);
  }

  function decorate(el: Element) {
    for (const pre of el.querySelectorAll('pre')) {
      if (pre.previousElementSibling?.matches('button.copy')) continue;
      const b = Object.assign(document.createElement('button'), { className: 'copy', type: 'button', textContent: words.copy });
      b.setAttribute('aria-label', words.copyCode);
      pre.before(b);
    }
  }

  function show(el: Element | null) {
    if (el) decorate(el);
    body.replaceChildren(el ?? Object.assign(document.createElement('p'), { className: 'reader-error', textContent: words.failed }));
    heading = el?.querySelector('h1') ?? null;
    host.removeAttribute('data-past-title');
    const named = heading?.textContent ?? '';
    const room = content.rooms[station.room.get().id ?? '']?.nav ?? '';
    marks = el ? [...el.querySelectorAll<HTMLElement>(HEADS)].map((h) => (h.id ? h : Object.assign(h, { id: `${h.parentElement?.id}-title` }))) : [];
    host.classList.toggle('plain', !marks.length);
    setTitle(named.toUpperCase() === room.toUpperCase() ? '' : named);
    setHeads(marks.map((h) => ({ id: h.id, text: h.textContent ?? '' })));
    endHeading = -1;
    atEnd = false;
    setCurrent(-1);
    setFraction(0);
  }

  async function copy(b: Element) {
    const pre = b.nextElementSibling;
    try {
      await navigator.clipboard.writeText(pre?.textContent ?? '');
      b.textContent = words.copied;
      notesLater().then((n) => {
        if (n && !host.hidden && body.contains(b)) n.ui.note(n.notes, words.copied, COPIED_MS);
      }, (e: unknown) => console.warn('Copy notice unavailable', e));
      setTimeout(() => { b.textContent = words.copy; }, COPIED_MS);
    } catch {
      b.textContent = words.copy;
    }
  }

  function onClick(e: MouseEvent) {
    const t = e.target instanceof Element ? e.target : null, button = t?.closest('button.copy');
    if (button && body.contains(button)) { void copy(button); return; }
    const a = t?.closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
    const href = a.getAttribute('href') || '';
    if (/^\/(blog\/files|resume)\//.test(href)) { a.target = '_blank'; a.rel = 'noopener'; return; }
    if (href.startsWith('#')) {
      e.preventDefault();
      jump(href.slice(1));
      if (rail.contains(a)) scroll.focus({ preventScroll: true });
    } else if (href.startsWith('/') && readerPort.follow(href, a) !== false) e.preventDefault();
  }

  function jump(anchor: string, behavior: ScrollBehavior = still ? 'instant' : 'smooth') {
    const h = anchor && scroll.querySelector<HTMLElement>(`#${CSS.escape(anchor)}`);
    const top = h ? h.offsetTop - (parseFloat(getComputedStyle(h).scrollMarginTop) || 0) : 0;
    const max = scroll.scrollHeight - scroll.clientHeight;
    endHeading = h && top >= max - 1 ? marks.findIndex((mark) => h === mark || h === mark.parentElement) : -1;
    pendingJump = behavior === 'smooth' && Math.abs(Math.min(max, Math.max(0, top)) - scroll.scrollTop) > 1 ? anchor : null;
    scroll.scrollTo({ top, behavior });
    if (top >= max - 1 && scroll.scrollTop >= max - 1) progress(true);
  }

  onSettled(() => {
    let startTop: number | undefined;
    let url: string | null = null, token = 0, ready = false, opened = false, fresh = false, width = 0, height = 0;
    const measure = () => {
      const was = host.hidden;
      host.hidden = false;
      const h = head.offsetHeight;
      host.hidden = was;
      return h;
    };
    const leave = () => {
      pendingJump = null;
      url = null; token++; ready = false; opened = false; goTo = null; readerPort.takeFirst();
      host.hidden = true; host.classList.remove('open'); host.style.clipPath = '';
      const focus = document.activeElement;
      if ((focus instanceof HTMLElement || focus instanceof SVGElement) && host.contains(focus)) focus.blur();
    };
    const follow = (info: ReaderInfo) => {
      host.classList.toggle('phone', info.phone);
      host.toggleAttribute('data-opening', !!info.opening);
      if (info.state === 'closed') { if (url !== null) leave(); return; }
      if (info.url === url) { station.setReaderContentReady(ready, measure()); return; }
      pendingJump = null;
      url = info.url; ready = false; opened = false; fresh = true; startTop = undefined;
      const mine = ++token, [path, anchor] = (url ?? '').split('#');
      goTo = anchor || null;
      station.setReaderContentReady(false, measure());
      articleFor(path).then((el) => {
        if (mine !== token) return;
        startTop = el.closest('.first-article .reader-scroll')?.scrollTop;
        show(el);
        const h1 = el.querySelector('h1')?.textContent?.trim();
        if (h1) readerPort.titled(path, h1);
      }, (err) => { console.error(err); if (mine === token) show(null); })
        .finally(() => { if (mine !== token) return; flush(); ready = true; station.setReaderContentReady(true); place(); });
    };
    const place = () => {
      if (!ready && station.reader.get().opening) return;
      const f = station.frameOf('reader');
      if (!f) { if (!host.hidden) host.hidden = true; return; }
      const resized = f.width !== width || f.height !== height;
      if (resized) { width = f.width; height = f.height; host.style.width = `${width}px`; host.style.height = `${height}px`; }
      if (host.hidden || resized) queueMicrotask(() => progress(true));
      if (host.hidden || fresh) {
        host.hidden = false;
        const previous = fresh && url ? savedReading(url) : null;
        const asked = readerPort.takeFirst(), at = goTo ?? asked;
        goTo = null;
        if (fresh) { fresh = false; scroll.scrollTop = previous?.top ?? startTop ?? 0; }
        if (at && !previous && startTop === undefined) jump(at, 'instant');
      }
      host.style.transform = f.transform;
      host.style.visibility = offScreen(f, innerWidth, innerHeight) ? 'hidden' : '';
      const r = f.reveal;
      if (r < 1) host.style.clipPath = clipOf(r);
      else if (!opened) {
        opened = true; host.style.clipPath = ''; host.classList.add('open');
        const previous = url && savedReading(url);
        const link = previous && previous.link >= 0 ? body.querySelectorAll('a')[previous.link]
          : previous && previous.control ? head.querySelector<HTMLAnchorElement>('.reader-' + previous.control) : null;
        if (link) link.focus();
        else scroll.focus({ preventScroll: true });
      }
    };
    const onResize = () => {
      if (url !== null) station.setReaderContentReady(ready, measure());
      if (station.reader.get().opening) place();
    };
    follow(station.reader.get());
    const anchor = () => {
      const heading = marks[current()];
      if (!heading && scroll.scrollTop > 0) {
        const figure = body.querySelector<HTMLElement>('.post-cover[id]');
        if (figure && figure.offsetTop < scroll.scrollTop + scroll.clientHeight * .65
          && figure.offsetTop + figure.offsetHeight > scroll.scrollTop) return figure.id;
      }
      return heading?.closest('section.entry[id]')?.id ?? heading?.id ?? (marks.length ? '' : undefined);
    };
    const position = (link?: HTMLAnchorElement) => url && ready && !host.hidden && (opened || (link && host.contains(link)))
      ? {
          url, top: scroll.scrollTop, anchor: anchor(), link: link ? [...body.querySelectorAll('a')].indexOf(link) : -1,
          control: link?.classList.contains('reader-study') ? 'study' as const : link?.classList.contains('reader-room') ? 'room' as const :
            link?.classList.contains('reader-list') ? 'list' as const : undefined,
        }
      : null;
    const finishJump = () => {
      if (!ready || host.hidden) return;
      if (pendingJump !== null) jump(pendingJump, 'instant');
      progress();
      flush();
    };
    const stops = [station.reader.subscribe(follow), station.onFrame(place), readerPort.attach({ jump, finishJump, place: position })];
    const cancelJump = () => { pendingJump = null; };
    const keepPlace = () => {
      cancelJump();
      if (!url || !scroll.scrollTop || url.split('#')[0] !== location.pathname || !/^\/(?:portfolio|blog)\/[^/]+\/$/.test(location.pathname)) return;
      const place = position();
      if (place && savedReading(url)?.top !== place.top) saveReading({ ...place, source: station.reader.get().source });
    };
    const input = ['pointerdown', 'wheel', 'touchstart', 'keydown'];
    for (const type of input) scroll.addEventListener(type, cancelJump, { passive: true });
    scroll.addEventListener('scrollend', keepPlace);
    addEventListener('resize', onResize);
    return () => {
      for (const type of input) scroll.removeEventListener(type, cancelJump);
      scroll.removeEventListener('scrollend', keepPlace);
      removeEventListener('resize', onResize);
      for (const stop of stops) stop();
    };
  });

  return (
    <div id="reader" role="region" aria-label={words.label} hidden ref={(el) => { host = el; }} onClick={onClick}>
      <Hologram edge="frame" />
      <div class="reader-head" ref={(el) => { head = el; }}>
        <Show when={projects()} fallback={<span class="reader-mark">{mark()}</span>}>
          <a class="reader-room" href="/portfolio/" aria-label="Project room" title="Return to the project room">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M14 8H2.5m5-5-5 5 5 5" />
            </svg>
            <span><span>Project </span>room</span>
          </a>
          <Show when={project()}>
            <a class="reader-list" href={'/portfolio/#' + projectListAnchor} aria-label="All projects" title={content.rooms.projects?.cta || 'All projects'}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M2 2h4.5v4.5H2z M9.5 2H14v4.5H9.5z M2 9.5h4.5V14H2z M9.5 9.5H14V14H9.5z" />
              </svg>
              <span><span>All </span>projects</span>
            </a>
          </Show>
        </Show>
        <span class="reader-title" aria-hidden="true">{title()}</span>
        <Show when={heads().length}>
          <label class="reader-jump">
            <span>{current() < 0 ? 'Contents' : heads()[current()]?.text}</span>
            <select aria-label={words.contents} value={heads()[current()]?.id ?? ''}
              onChange={(e) => { jump(e.currentTarget.value); scroll.focus({ preventScroll: true }); }}>
              <option value="">Back to top</option>
              <For each={heads()}>{(h) => <option value={h.id}>{h.text}</option>}</For>
            </select>
          </label>
        </Show>
        <Show when={trial()}>{(demo) => (
          <a class="reader-study" href={demo().url} aria-label={demo().action + ' in 3D'} aria-haspopup="dialog">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path fill="currentColor" d="M3 1 13 7 3 13Z" /></svg>
            <span>{demo().action}</span>
          </a>
        )}</Show>
        <HologramClose class="reader-close" label={project() ? 'Close project' : state.reader().url?.startsWith('/blog/') ? 'Close article' : words.back} close={() => readerPort.follow(null)} />
      </div>
      <nav class="reader-rail" aria-label={words.contents} ref={(el) => { rail = el; }}>
        <p>{words.contents}</p>
        <ol>
          <For each={heads()}>
            {(h, i) => <li><a href={`#${h.id}`} aria-current={current() === i() ? 'location' : undefined}>{h.text}</a></li>}
          </For>
        </ol>
      </nav>
      <ScrollArea class="reader-area" viewClass="reader-scroll" contentClass="reader-text" viewRef={(el) => { scroll = el; }} contentRef={(el) => { body = el; }} onScroll={progress} />
      <Progress class="reader-progress" label={words.progress} fraction={fraction()} />
      <Show when={late()}>{(n) => <Dynamic component={n().ui.NoteRegion} notes={n().notes} label={words.notes} />}</Show>
    </div>
  );
}
