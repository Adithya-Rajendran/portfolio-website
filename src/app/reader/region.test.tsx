// Reader region tests for the hidden host and the first article frame.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import type { Content } from '../../engine/types.ts';
import type { PostView } from '../components/article/types.ts';
import { StationContext, stationState } from '../state/station.ts';
import { ContentContext } from '../state/content.ts';
import { PageContext, type PageCalls } from '../state/page.ts';
import { fakeStation } from '../test/fake-station.ts';
import { ReaderRegion } from './region.tsx';

const CONTENT = { brand: 'B', credit: '', reader: { label: 'What is being read', back: 'CLOSE', contents: 'CONTENTS', progress: 'P', notes: 'N' }, rooms: {}, display: { hint: {} } } as unknown as Content;

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('ReaderRegion', () => {
  it('keeps the host empty until scanning starts and loads the article frame asynchronously', async () => {
    const note: PostView = {
      kind: 'post', slug: 'delivered', title: 'The delivered note', description: 'In the Library.',
      published: { iso: '2026-01-01', text: '1 January 2026' }, minutes: 1,
      revised: null, tags: [], takeaways: [], changelog: [], next: null,
      body: [{ kind: 'p', nodes: [['text', 'The note is open.']] }],
    };
    const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json(note));
    const fake = fakeStation();
    const station = Object.assign(fake.station, { frameOf: () => null, setReaderContentReady: vi.fn() });
    const view = render(() => (
      <StationContext value={{ station, state: stationState(station) }}>
        <ContentContext value={CONTENT}>
          <PageContext value={{ content: CONTENT, enter: vi.fn(), readPost: vi.fn(), urlFor: () => '/', fail: vi.fn() } satisfies PageCalls}>
            <ReaderRegion />
          </PageContext>
        </ContentContext>
      </StationContext>
    ));
    await settle();
    flush();
    expect(view.container.querySelector('#reader[hidden]')?.childElementCount).toBe(0);
    expect(request).not.toHaveBeenCalled();
    fake.values.reader.set({ state: 'scanning', url: '/blog/delivered/', title: null, phone: false });
    flush();
    expect(view.container.querySelector('#reader .reader-head')).toBeNull();
    await vi.waitFor(() => expect(station.setReaderContentReady).toHaveBeenCalledWith(true));
    expect(view.container.querySelector('#reader[role="region"] .reader-head')).not.toBeNull();
    expect(view.container.querySelector('#reader article h1')?.textContent).toBe(note.title);
    expect(request).toHaveBeenCalledExactlyOnceWith('blog/delivered/article.json');
  });
});
