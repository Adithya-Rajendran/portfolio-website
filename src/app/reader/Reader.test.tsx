// Component tests of the reader's frame: the article, the contents, the placement in each frame, the copy toast, the links and the focus.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, ReaderFrame } from '../../engine/types.ts';
import type { PostView } from '../components/article/types.ts';
import { StationContext, stationState } from '../state/station.ts';
import { ContentContext } from '../state/content.ts';
import { fakeStation } from '../test/fake-station.ts';
import { saveReading } from '../routes/history.ts';
import { readerPort } from './port.ts';
import { Reader } from './Reader.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const WORDS = { label: 'What is being read', back: 'CLOSE', contents: 'CONTENTS', copy: 'COPY', copied: 'COPIED', copyCode: 'Copy this code', failed: 'This could not be opened.', progress: 'How far this is read', notes: 'Notes' };
const CONTENT = { brand: 'B', credit: '', reader: WORDS, rooms: { writing: { nav: 'LIBRARY' } }, display: { hint: {} } } as unknown as Content;
const HERE = location.pathname;
const OTHER: PostView = {
  kind: 'post', slug: 'other', title: 'Another post', description: 'The lede.', published: { iso: '2026-01-02', text: '2 January 2026' }, minutes: 1,
  revised: null, tags: [], takeaways: [], changelog: [], next: null,
  body: [{ kind: 'h', level: 2, id: 'three', nodes: [['text', 'Three']] }, { kind: 'p', nodes: [['text', 'Words of the other post.']] }],
};
const FILLER = '<p>' + 'Words of the post. '.repeat(400) + '</p>';

beforeAll(async () => {
  for (const sheet of ['tokens', 'post', 'reader']) {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `/src/styles/${sheet}.css` });
    await new Promise((done) => { css.addEventListener('load', done); css.addEventListener('error', done); document.head.append(css); });
  }
  const page = document.createElement('main');
  page.id = 'page';
  page.innerHTML = '<article class="post" data-slug="first"><h1>The first post</h1><div class="post-body">'
    + '<h2 id="one">One</h2>' + FILLER + '<pre data-lang="sh"><code>echo one</code></pre>'
    + '<h2 id="two">Two</h2>' + FILLER + '<p><a href="/blog/other/">other</a> <a href="#two">two</a> <a href="/resume/cv.pdf">cv</a></p></div></article>';
  document.body.append(page);
});

function show() {
  const fake = fakeStation();
  let frame: ReaderFrame | null = null;
  const frames = new Set<(t: number) => void>();
  const ready = vi.fn();
  const station = Object.assign(fake.station, {
    frameOf: vi.fn(() => frame),
    onFrame: (fn: (t: number) => void) => { frames.add(fn); return () => { frames.delete(fn); }; },
    setReaderContentReady: ready,
  });
  fake.values.room.set({ id: 'writing', status: 'ready', progress: 1, label: '' } as never);
  const view = render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      <ContentContext value={CONTENT}>
        <Reader />
      </ContentContext>
    </StationContext>
  ));
  const tick = (next: ReaderFrame | null) => { frame = next; frames.forEach((fn) => fn(0)); };
  const host = () => document.querySelector('#reader') as HTMLElement;
  const open = async (url = HERE, phone = false) => {
    fake.values.reader.set({ state: 'scanning', url, title: null, phone });
    await vi.waitFor(() => {
      expect(ready).toHaveBeenCalledWith(true);
      expect(ready.mock.calls.at(-1)?.[0]).toBe(true);
    });
    flush();
    await settle();
  };
  return { ...fake, view, tick, host, open, ready };
}

const AT_REST = { width: 800, height: 500, transform: 'translate(40px, 60px)', reveal: 1 };

afterEach(() => { cleanup(); saveReading(null); vi.restoreAllMocks(); });

describe('Reader', () => {
  it('is a named region that stays hidden while no frame is there', async () => {
    const { host, tick } = show();
    await settle();
    flush();
    expect(host().getAttribute('role')).toBe('region');
    expect(host().getAttribute('aria-label')).toBe(WORDS.label);
    tick(null);
    expect(host().hidden).toBe(true);
  });

  it('shows a single title and retains it in the frame after the heading scrolls away', async () => {
    const { host, open, tick } = show();
    await open();
    tick(AT_REST);
    const scroller = host().querySelector<HTMLElement>('.reader-scroll')!;
    const heading = scroller.querySelector('h1')!;
    const title = host().querySelector<HTMLElement>('.reader-title')!;
    expect(getComputedStyle(title).visibility).toBe('hidden');
    scroller.scrollTop = heading.offsetTop + heading.offsetHeight + 10;
    await vi.waitFor(() => expect(getComputedStyle(title).visibility).toBe('visible'));
    expect(title.textContent).toBe(heading.textContent);
    scroller.scrollTop = 0;
    await vi.waitFor(() => expect(getComputedStyle(title).visibility).toBe('hidden'));
  });

  it('adopts the article, fills the contents and tells the Station that it is ready', async () => {
    const { host, open, ready } = show();
    await open();
    expect(ready.mock.calls[0][0]).toBe(false);
    expect(ready.mock.calls[0][1]).toBeGreaterThan(0);
    expect(host().querySelector('.reader-scroll article.post[data-slug="first"]')).not.toBeNull();
    expect(document.querySelector('#page article')).toBeNull();
    expect(host().querySelector('.reader-title')?.textContent).toBe('The first post');
    expect(host().querySelector('.reader-mark')?.textContent).toBe('LIBRARY');
    expect([...host().querySelectorAll('.reader-rail a')].map((a) => a.getAttribute('href'))).toEqual(['#one', '#two']);
    expect(host().classList.contains('plain')).toBe(false);
    const copy = host().querySelector('button.copy');
    expect(copy?.nextElementSibling?.tagName).toBe('PRE');
    expect(copy?.getAttribute('aria-label')).toBe(WORDS.copyCode);
    expect(copy?.hasAttribute('aria-live')).toBe(false);
    expect(host().querySelectorAll('button.copy')).toHaveLength(1);
    expect(host().querySelector('.reader-scroll')?.getAttribute('tabindex')).toBe('0');
  });

  it('places the frame in each frame, shows it from the top and puts the focus in the text when it is open', async () => {
    const { host, open, tick } = show();
    await open();
    tick({ ...AT_REST, reveal: 0.25 });
    expect(host().hidden).toBe(false);
    expect(host().style.width).toBe('800px');
    expect(host().style.transform).toBe('translate(40px, 60px)');
    expect(host().style.clipPath).toBe('inset(0px 0px 75%)');
    expect(host().classList.contains('open')).toBe(false);
    tick(AT_REST);
    expect(host().style.clipPath).toBe('');
    expect(host().classList.contains('open')).toBe(true);
    expect(document.activeElement).toBe(host().querySelector('.reader-scroll'));
    tick({ ...AT_REST, transform: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,-1)' });
    expect(host().style.visibility).toBe('hidden');
  });

  it('marks the heading that is in view and fills the bar while the text scrolls', async () => {
    const { host, open, tick } = show();
    await open();
    tick(AT_REST);
    const scroll = host().querySelector('.reader-scroll') as HTMLElement;
    scroll.scrollTop = scroll.scrollHeight;
    scroll.dispatchEvent(new Event('scroll'));
    flush();
    await settle();
    expect(host().querySelector('.reader-rail a[aria-current="location"]')?.getAttribute('href')).toBe('#two');
    expect(readerPort.place()?.anchor).toBe('two');
    expect(host().querySelector('.reader-progress i')?.getAttribute('style')).toContain('scaleX(1)');
    expect(host().querySelector('.reader-progress')?.getAttribute('role')).toBe('progressbar');
  });

  it('measures the article inside its own pane while the frame grows into view', async () => {
    await page.viewport(1280, 720);
    const { host, open, tick } = show();
    await open();
    tick({ ...AT_REST, reveal: 0.4, transform: 'matrix3d(.1,0,0,0,0,.1,0,0,0,0,1,0,80,20,0,1)' });
    await settle();
    tick(AT_REST);
    await settle();
    expect(host().querySelector('.reader-rail [aria-current]')).toBeNull();
    const scroll = host().querySelector<HTMLElement>('.reader-scroll')!;
    await userEvent.click(host().querySelector<HTMLAnchorElement>('.reader-rail a[href="#two"]')!);
    await vi.waitFor(() => {
      const top = host().querySelector('#two')!.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      expect(Math.abs(top - 18)).toBeLessThan(2);
    }, { timeout: 3000 });
    expect(document.activeElement).toBe(scroll);
    expect(host().querySelector('.reader-rail [aria-current="location"]')?.getAttribute('href')).toBe('#two');
    const y = scroll.scrollTop;
    await userEvent.keyboard('{PageDown}');
    await vi.waitFor(() => expect(scroll.scrollTop).toBeGreaterThan(y + 100));
  });

  it('follows the last short section inside an overflowing rail without moving the page or stealing focus', async () => {
    await page.viewport(1280, 720);
    const body = Array.from({ length: 20 }, (_, i) => ({ kind: 'h', level: 2, id: `s${i}`, nodes: [['text', `Section ${i}`]] }));
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ...OTHER, body })));
    const { host, open, tick } = show();
    await open('/blog/long/');
    tick(AT_REST);
    const rail = host().querySelector<HTMLElement>('.reader-rail')!;
    const scroll = host().querySelector<HTMLElement>('.reader-scroll')!;
    const y = window.scrollY;
    expect(rail.scrollHeight).toBeGreaterThan(rail.clientHeight);
    await userEvent.keyboard('{End}');
    await vi.waitFor(() => {
      expect(scroll.scrollTop).toBeGreaterThanOrEqual(scroll.scrollHeight - scroll.clientHeight - 1);
      const a = rail.querySelector('a[aria-current="location"]');
      expect(a?.getAttribute('href')).toBe('#s19');
      expect(a!.getBoundingClientRect().bottom).toBeLessThanOrEqual(rail.getBoundingClientRect().bottom + 1);
    });
    expect(rail.scrollTop).toBeGreaterThan(0);
    expect(document.activeElement).toBe(scroll);
    expect(window.scrollY).toBe(y);
    await userEvent.click(rail.querySelector('a[href="#s18"]')!);
    await vi.waitFor(() => expect(rail.querySelector('[aria-current]')?.getAttribute('href')).toBe('#s18'));
    expect(scroll.scrollTop).toBeGreaterThanOrEqual(scroll.scrollHeight - scroll.clientHeight - 1);
    await userEvent.keyboard('{Home}');
    await vi.waitFor(() => {
      expect(scroll.scrollTop).toBe(0);
      expect(rail.scrollTop).toBe(0);
      expect(rail.querySelector('[aria-current]')).toBeNull();
    });
  });

  it('uses the phone contents menu to reach a heading and return to the top of the pane', async () => {
    await page.viewport(390, 844);
    const { host, open, tick } = show();
    await open(HERE, true);
    tick({ ...AT_REST, width: 378, height: 720, transform: 'translate(6px, 54px)' });
    const scroll = host().querySelector<HTMLElement>('.reader-scroll')!;
    const menu = host().querySelector<HTMLSelectElement>('.reader-jump select')!;
    const label = host().querySelector('.reader-jump span')!;
    const choose = (id: string) => {
      menu.focus();
      menu.value = id;
      menu.dispatchEvent(new Event('change', { bubbles: true }));
    };
    expect(menu.offsetWidth).toBeGreaterThan(0);
    expect(host().querySelector<HTMLElement>('.reader-rail')!.offsetWidth).toBe(0);
    choose('one');
    await vi.waitFor(() => expect(label.textContent).toBe('One'));
    expect(readerPort.place()?.anchor).toBe('one');
    expect(scroll.scrollTop).toBeGreaterThan(0);
    expect(document.activeElement).toBe(scroll);
    choose('');
    await vi.waitFor(() => expect(scroll.scrollTop).toBe(0));
    expect(label.textContent).toBe('Contents');
    expect(readerPort.place()?.anchor).toBe('');
    expect(document.activeElement).toBe(scroll);
    await page.viewport(1280, 720);
  });

  it('finishes a contents jump on exit unless a gesture took over', async () => {
    const { host, open, tick } = show();
    await open();
    tick(AT_REST);
    const scroll = host().querySelector<HTMLElement>('.reader-scroll')!;
    readerPort.jump('two');
    readerPort.finishJump();
    expect(readerPort.place()?.anchor).toBe('two');
    expect(scroll.scrollTop).toBeGreaterThan(100);
    readerPort.jump('');
    scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -40 }));
    scroll.scrollTo({ top: 100, behavior: 'instant' });
    readerPort.finishJump();
    expect(scroll.scrollTop).toBe(100);
  });

  it('copies code, says COPIED on the button and in a polite note', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const { host, open, tick } = show();
    await open();
    tick(AT_REST);
    const copy = host().querySelector('button.copy') as HTMLButtonElement;
    copy.click();
    await vi.waitFor(() => expect(copy.textContent).toBe(WORDS.copied));
    expect(write).toHaveBeenCalledWith('echo one');
    await vi.waitFor(() => expect([...document.querySelectorAll('.note')].some((n) => n.textContent === WORDS.copied)).toBe(true));
  });

  it('gives the page links to the addresses, keeps fragments in the frame and opens files in a new tab', async () => {
    const follow = vi.fn(() => true);
    readerPort.setFollow(follow);
    const { host, open, tick } = show();
    await open();
    tick(AT_REST);
    const link = (href: string) => host().querySelector(`a[href="${href}"]`) as HTMLAnchorElement;
    const go = (el: Element) => { const e = new MouseEvent('click', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
    expect(go(link('/blog/other/'))).toBe(true);
    expect(follow).toHaveBeenLastCalledWith('/blog/other/', link('/blog/other/'));
    expect(go(link('#two'))).toBe(true);
    const cv = link('/resume/cv.pdf');
    go(cv);
    expect(cv.target).toBe('_blank');
    expect(cv.rel).toBe('noopener');
    (host().querySelector('.reader-close') as HTMLButtonElement).click();
    expect(follow).toHaveBeenLastCalledWith(null, undefined);
  });

  it('remembers the experiment link when the header is clicked during reveal', async () => {
    await page.viewport(1280, 720);
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify(OTHER)));
    const { host, open, tick, values } = show();
    const url = '/portfolio/driving-detection-evaluation/';
    const follow = vi.fn((_href: string | null, link?: HTMLAnchorElement) => {
      saveReading(readerPort.place(link));
      return true;
    });
    readerPort.setFollow(follow);
    await open(url);
    tick({ ...AT_REST, reveal: 0.36 });
    const link = () => host().querySelector<HTMLAnchorElement>('.reader-study')!;
    expect(host().classList.contains('open')).toBe(false);
    expect(readerPort.place()).toBeNull();
    await userEvent.click(link());
    expect(follow).toHaveBeenCalledOnce();
    tick(null);
    values.reader.set({ state: 'closed', url: null, title: null, phone: false });
    await open(url);
    tick(AT_REST);
    expect(document.activeElement).toBe(link());
  });

  it('keeps the experiment, contents and close controls usable on small screens', async () => {
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify(OTHER)));
    const follow = vi.fn(() => true);
    readerPort.setFollow(follow);
    const { host, open, tick } = show();
    const url = '/portfolio/driving-detection-evaluation/';
    await open(url, true);
    for (const width of [280, 319, 320, 354, 360, 375, 384, 385, 390, 430, 431, 520, 521, 590]) {
      await page.viewport(width, 640);
      tick({ ...AT_REST, width: width - 16, transform: 'translate(8px, 6px)' });
      await settle();
      const row = host().querySelector<HTMLElement>('.reader-head')!;
      expect(row.scrollWidth).toBe(row.clientWidth);
      const room = row.querySelector<HTMLAnchorElement>('.reader-room')!;
      expect(room.innerText.trim().toLowerCase()).toBe('room');
      const list = row.querySelector<HTMLAnchorElement>('.reader-list')!;
      expect(list.href).toBe(location.origin + '/portfolio/#project-list');
      expect(readerPort.place(list)).toMatchObject({ control: 'list', url });
      expect(readerPort.place(room)).toMatchObject({ control: 'room', url });
      const targets = ['.reader-room', '.reader-list', '.reader-jump', '.reader-study', '.reader-close'].map((s) => row.querySelector<HTMLElement>(s)!.getBoundingClientRect());
      for (const r of targets) {
        expect(r.width).toBeGreaterThanOrEqual(44);
        expect(r.height).toBeGreaterThanOrEqual(44);
      }
      for (let i = 1; i < targets.length; i++) expect(targets[i - 1].right).toBeLessThan(targets[i].left);
    }
    const button = host().querySelector<HTMLAnchorElement>('.reader-study')!;
    expect(button.getAttribute('aria-label')).toBe('Flip the result in 3D');
    expect(readerPort.place(button)).toMatchObject({ control: 'study', url });
    await userEvent.click(button);
    expect(follow).toHaveBeenCalledWith('/portfolio/?view=3d&model=driving-detection-evaluation&try=1', button);
    await open(HERE);
    expect(host().querySelector('.reader-study')).toBeNull();
    await page.viewport(1280, 720);
  });

  it('restores the saved link and scroll position only for the returning article', async () => {
    const { host, open, tick, values } = show();
    const scroll = host().querySelector<HTMLElement>('.reader-scroll')!;
    await open();
    tick(AT_REST);
    const link = host().querySelector<HTMLAnchorElement>('a[href="/blog/other/"]')!;
    link.scrollIntoView({ block: 'center' });
    const top = scroll.scrollTop;
    expect(top).toBeGreaterThan(100);
    await vi.waitFor(() => expect(readerPort.place()?.anchor).toBe('two'));
    const position = readerPort.place(link);
    expect(position).toEqual({ url: HERE, top, anchor: 'two', link: 0 });
    const close = () => {
      tick(null);
      values.reader.set({ state: 'closed', url: null, title: null, phone: false });
      expect(readerPort.place()).toBeNull();
    };
    close();
    saveReading(position);
    await open(HERE + '#one');
    tick(AT_REST);
    expect(scroll.scrollTop).toBeLessThan(top);
    expect(document.activeElement).toBe(scroll);
    close();
    await open();
    tick({ ...AT_REST, reveal: 0.5 });
    expect(scroll.scrollTop).toBe(top);
    expect(document.activeElement).not.toBe(link);
    tick(AT_REST);
    expect(document.activeElement).toBe(link);
    expect(scroll.scrollTop).toBe(top);
    close();
    saveReading(null);
    await open();
    tick(AT_REST);
    expect(document.activeElement).toBe(scroll);
    expect(scroll.scrollTop).toBe(0);
  });

  it('goes to the heading that the addresses ask for', async () => {
    const { host, open, tick } = show();
    readerPort.scrollTo('two');
    await open();
    tick(AT_REST);
    const scroll = host().querySelector('.reader-scroll') as HTMLElement;
    expect(scroll.scrollTop).toBeGreaterThan(0);
    readerPort.jump('');
    await vi.waitFor(() => expect(scroll.scrollTop).toBe(0), { timeout: 3000 });
  });

  it('hides the frame and takes the focus out of it when the reading closes', async () => {
    const { host, open, tick, values } = show();
    await open();
    tick(AT_REST);
    expect(host().contains(document.activeElement)).toBe(true);
    values.reader.set({ state: 'closed', url: null, title: null, phone: false });
    tick(null);
    expect(host().hidden).toBe(true);
    expect(host().contains(document.activeElement)).toBe(false);
  });

  it('shows the words of the failure when the article cannot be opened', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { host, open } = show();
    await open('/no/such/page/');
    expect(host().querySelector('.reader-error')?.textContent).toBe(WORDS.failed);
    expect(host().classList.contains('plain')).toBe(true);
  });

  it('draws the article of another path from its data', async () => {
    vi.spyOn(window, 'fetch').mockImplementation(async (input) => (String(input) === 'blog/other/article.json' ? new Response(JSON.stringify(OTHER)) : new Response('', { status: 404 })));
    const { host, open } = show();
    await open('/blog/other/');
    expect(host().querySelector('.reader-scroll article.post[data-slug="other"] .post-lede')?.textContent).toBe('The lede.');
    expect(host().querySelector('.reader-title')?.textContent).toBe('Another post');
    expect([...host().querySelectorAll('.reader-rail a')].map((a) => a.getAttribute('href'))).toEqual(['#three']);
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { open, tick } = show();
      await open();
      tick(AT_REST);
      await settle();
    }, { scenario: 'reader open' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });
});
