// Component tests of the reader region: an empty hidden host before the first reading, and the frame after the next frame once a reading starts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import type { Content } from '../../engine/types.ts';
import { StationContext, stationState } from '../state/station.ts';
import { ContentContext } from '../state/content.ts';
import { PageContext, type PageCalls } from '../state/page.ts';
import { fakeStation } from '../test/fake-station.ts';
import { ReaderRegion } from './region.tsx';

const CONTENT = { brand: 'B', credit: '', reader: { label: 'What is being read', back: 'CLOSE', contents: 'CONTENTS', progress: 'P', notes: 'N' }, rooms: {}, display: { hint: {} } } as unknown as Content;

afterEach(cleanup);

describe('ReaderRegion', () => {
  it('draws no frame until the first reading starts, then loads the frame after the next frame', async () => {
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
    fake.values.reader.set({ state: 'scanning', url: '/no/such/page/', title: null, phone: false });
    await settle();
    flush();
    expect(view.container.querySelector('#reader .reader-head'), 'no frame before the next frame').toBeNull();
    fake.frame();
    await vi.waitFor(() => expect(view.container.querySelector('#reader[role="region"] .reader-head')).not.toBeNull());
  });
});
