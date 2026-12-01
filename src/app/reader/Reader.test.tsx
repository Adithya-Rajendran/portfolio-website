// Component tests of the reader's frame: the article from its view, the contents, the placement in each frame, the copy toast, the links and the focus.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, ReaderFrame } from '../../engine/types.ts';
import type { Block, Inline, PostView } from '../components/article/types.ts';
import { StationContext, stationState } from '../state/station.ts';
import { ContentContext } from '../state/content.ts';
import { fakeStation } from '../test/fake-station.ts';
import { readerPort } from './port.ts';
import { Reader } from './Reader.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const WORDS = { label: 'What is being read', back: 'CLOSE', contents: 'CONTENTS', copy: 'COPY', copied: 'COPIED', copyCode: 'Copy this code', failed: 'This could not be opened.', progress: 'How far this is read', notes: 'Notes' };
const CONTENT = { brand: 'B', credit: '', reader: WORDS, rooms: { writing: { nav: 'LIBRARY' } }, display: { hint: {} } } as unknown as Content;
const HERE = location.pathname;
const FILLER = '<p>' + 'Words of the post. '.repeat(400) + '</p>';
const WORDS_OF: Block = { kind: 'p', nodes: [['text', 'Words of the post. '.repeat(400)]] };
const link = (href: string, text: string): Inline => ['link', [href, false], [['text', text]]];
const FIRST_VIEW: PostView = {
  kind: 'post', slug: 'first', title: 'The first post', description: 'The lede.', published: { iso: '2026-01-02', text: '2 January 2026' }, minutes: 3,
  revised: null, tags: [], takeaways: [], changelog: [], next: null,
  body: [
    { kind: 'h', level: 2, id: 'one', nodes: [['text', 'One']] }, WORDS_OF, { kind: 'pre', lang: 'sh', code: 'echo one' },
    { kind: 'h', level: 2, id: 'two', nodes: [['text', 'Two']] }, WORDS_OF,
    { kind: 'p', nodes: [link('/blog/other/', 'other'), ['text', ' '], link('#two', 'two'), ['text', ' '], link('/resume/cv.pdf', 'cv')] },
  ],
};
const VIEW_AT = HERE.replace(/\/?$/, '/').slice(1) + 'article.json';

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
  vi.spyOn(window, 'fetch').mockImplementation(async (input) => (String(input) === VIEW_AT ? new Response(JSON.stringify(FIRST_VIEW)) : new Response('', { status: 404 })));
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
  const open = async (url = HERE) => {
    fake.values.reader.set({ state: 'scanning', url, title: null, phone: false });
    await vi.waitFor(() => expect(ready).toHaveBeenLastCalledWith(true));
    flush();
    await settle();
  };
  return { ...fake, view, tick, host, open, ready };
}

const AT_REST = { width: 800, height: 500, transform: 'translate(40px, 60px)', reveal: 1 };

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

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

  it('renders the article from its view, takes the page\'s own copy away, fills the contents and tells the Station that it is ready', async () => {
    const { host, open, ready } = show();
    await open();
    expect(ready.mock.calls[0][0]).toBe(false);
    expect(ready.mock.calls[0][1]).toBeGreaterThan(0);
    expect(host().querySelector('.reader-scroll article.post[data-slug="first"]')).not.toBeNull();
    expect(document.querySelector('#page article')).toBeNull();
    expect(host().querySelector('.reader-scroll article.post .post-lede')?.textContent).toBe('The lede.');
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
    expect(host().querySelector('.reader-progress i')?.getAttribute('style')).toContain('scaleX(1)');
    expect(host().querySelector('.reader-progress')?.getAttribute('role')).toBe('progressbar');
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
    expect(follow).toHaveBeenLastCalledWith('/blog/other/');
    expect(go(link('#two'))).toBe(true);
    const cv = link('/resume/cv.pdf');
    go(cv);
    expect(cv.target).toBe('_blank');
    expect(cv.rel).toBe('noopener');
    (host().querySelector('.reader-close') as HTMLButtonElement).click();
    expect(follow).toHaveBeenLastCalledWith(null);
  });

  it('goes to the heading that the addresses ask for', async () => {
    const { host, open, tick } = show();
    readerPort.scrollTo('two');
    await open();
    tick(AT_REST);
    const scroll = host().querySelector('.reader-scroll') as HTMLElement;
    expect(scroll.scrollTop).toBeGreaterThan(0);
    readerPort.jump('');
    await vi.waitFor(() => expect(scroll.scrollTop).toBe(0));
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
