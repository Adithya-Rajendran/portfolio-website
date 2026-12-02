// The reader's frame: the title, CLOSE, the contents, the article in its scroll area, the progress, the copy buttons and their toast.
import { For, Show, createSignal, flush, getOwner, onSettled, runWithOwner } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import type { ReaderInfo } from '../../engine/types.ts';
import { useStation } from '../state/station.ts';
import { useContent } from '../state/content.ts';
import { ScrollArea } from '../ui/ScrollArea.tsx';
import { Progress } from '../ui/Progress.tsx';
import type { Notes } from '../ui/Toast.tsx';
import { articleFor } from './article.ts';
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
  let notesAsked: Promise<LateNotes> | null = null;
  const notesLater = () => (notesAsked ??= import('../ui/Toast.tsx').then((ui) => {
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
  const mark = () => content.rooms[state.room().id ?? '']?.nav ?? '';
  let host!: HTMLDivElement, head!: HTMLDivElement, scroll!: HTMLDivElement, body!: HTMLDivElement;
  let marks: Element[] = [], goTo: string | null = null;

  function progress() {
    const max = scroll.scrollHeight - scroll.clientHeight, y = scroll.getBoundingClientRect().top + 90;
    let now = -1;
    marks.forEach((h, i) => { if (h.getBoundingClientRect().top < y) now = i; });
    setFraction(max > 0 ? scroll.scrollTop / max : 1);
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
    const named = el?.querySelector('h1')?.textContent ?? '';
    const room = content.rooms[station.room.get().id ?? '']?.nav ?? '';
    marks = el ? [...el.querySelectorAll(HEADS)].map((h) => (h.id ? h : Object.assign(h, { id: `${h.parentElement?.id}-title` }))) : [];
    host.classList.toggle('plain', !marks.length);
    setTitle(named.toUpperCase() === room.toUpperCase() ? '' : named);
    setHeads(marks.map((h) => ({ id: h.id, text: h.textContent ?? '' })));
    progress();
  }

  async function copy(b: Element) {
    const pre = b.nextElementSibling;
    try {
      await navigator.clipboard.writeText(pre?.textContent ?? '');
      b.textContent = words.copied;
      notesLater().then((n) => n.ui.note(n.notes, words.copied, COPIED_MS), (e: unknown) => console.error(e));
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
      scroll.querySelector(`#${CSS.escape(href.slice(1))}`)?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    } else if (href.startsWith('/') && readerPort.follow(href) !== false) e.preventDefault();
  }

  function jump(anchor: string) {
    const h = anchor && scroll.querySelector(`#${CSS.escape(anchor)}`);
    if (h) h.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    else scroll.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
  }

  onSettled(() => {
    let url: string | null = null, token = 0, ready = false, opened = false, fresh = false, width = 0, height = 0;
    const measure = () => {
      const was = host.hidden;
      host.hidden = false;
      const h = head.offsetHeight;
      host.hidden = was;
      return h;
    };
    const leave = () => {
      url = null; token++; ready = false; opened = false; goTo = null; readerPort.takeFirst();
      host.hidden = true; host.classList.remove('open'); host.style.clipPath = '';
      const focus = document.activeElement;
      if ((focus instanceof HTMLElement || focus instanceof SVGElement) && host.contains(focus)) focus.blur();
    };
    const follow = (info: ReaderInfo) => {
      host.classList.toggle('phone', info.phone);
      if (info.state === 'closed') { if (url !== null) leave(); return; }
      if (info.url === url) { station.setReaderContentReady(ready, measure()); return; }
      url = info.url; ready = false; opened = false; fresh = true;
      const mine = ++token, [path, anchor] = (url ?? '').split('#');
      goTo = anchor || null;
      station.setReaderContentReady(false, measure());
      articleFor(path).then((el) => { if (mine !== token) return; show(el); const h1 = el.querySelector('h1')?.textContent?.trim(); if (h1) readerPort.titled(path, h1); }, (err) => { console.error(err); if (mine === token) show(null); })
        .finally(() => { if (mine !== token) return; flush(); ready = true; station.setReaderContentReady(true); });
    };
    const place = () => {
      const f = station.frameOf('reader');
      if (!f) { if (!host.hidden) host.hidden = true; return; }
      if (f.width !== width || f.height !== height) { width = f.width; height = f.height; host.style.width = `${width}px`; host.style.height = `${height}px`; }
      if (host.hidden) {
        host.hidden = false;
        if (fresh) { fresh = false; scroll.scrollTop = 0; }
        const asked = readerPort.takeFirst(), at = goTo ?? asked;
        goTo = null;
        if (at) scroll.querySelector(`#${CSS.escape(at)}`)?.scrollIntoView({ block: 'start' });
        queueMicrotask(progress);
      }
      host.style.transform = f.transform;
      host.style.visibility = offScreen(f, innerWidth, innerHeight) ? 'hidden' : '';
      const r = f.reveal;
      if (r < 1) host.style.clipPath = clipOf(r);
      else if (!opened) { opened = true; host.style.clipPath = ''; host.classList.add('open'); scroll.focus({ preventScroll: true }); notesLater().catch((e: unknown) => console.error(e)); }
    };
    const onResize = () => { if (url !== null) station.setReaderContentReady(ready, measure()); };
    follow(station.reader.get());
    const stops = [station.reader.subscribe(follow), station.onFrame(place), readerPort.attach({ jump })];
    addEventListener('resize', onResize);
    return () => { removeEventListener('resize', onResize); for (const stop of stops) stop(); };
  });

  return (
    <div id="reader" role="region" aria-label={words.label} hidden ref={(el) => { host = el; }} onClick={onClick}>
      <div class="reader-head" ref={(el) => { head = el; }}>
        <span class="reader-mark">{mark()}</span>
        <span class="reader-title">{title()}</span>
        <button class="reader-close" type="button" onClick={() => readerPort.follow(null)}>{words.back}</button>
      </div>
      <nav class="reader-rail" aria-label={words.contents}>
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
