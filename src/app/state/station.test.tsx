// Component tests of the Solid accessors that follow the values of the Station.
import { describe, expect, it, vi } from 'vitest';
import { render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { store } from '../../engine/readable.ts';
import { follow, stationState, StationContext, useStation } from './station.ts';
import { fakeStation } from '../test/fake-station.ts';

const settle = () => new Promise((done) => setTimeout(done, 0));

describe('follow', () => {
  it('shows each new value of a Readable after the flush', async () => {
    const source = store('first');
    const view = render(() => {
      const value = follow(source);
      return <p data-testid="value">{value()}</p>;
    });
    await settle();
    flush();
    expect(view.getByTestId('value').textContent).toBe('first');
    source.set('second');
    flush();
    expect(view.getByTestId('value').textContent).toBe('second');
    view.unmount();
  });

  it('takes a value that changed before the subscription', async () => {
    const source = store(1);
    const view = render(() => {
      const value = follow(source);
      source.set(2);
      return <p data-testid="value">{value()}</p>;
    });
    await settle();
    flush();
    expect(view.getByTestId('value').textContent).toBe('2');
    view.unmount();
  });

  it('stops its subscription when the component goes', async () => {
    const source = store(0);
    const off = vi.fn();
    const subscribe = vi.spyOn(source, 'subscribe').mockImplementation(() => off);
    const view = render(() => <p>{follow(source)()}</p>);
    await settle();
    flush();
    expect(subscribe).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(off).toHaveBeenCalledTimes(1);
  });
});

describe('stationState', () => {
  it('gives the values of the Station through the context', async () => {
    const { station, values } = fakeStation();
    const view = render(() => (
      <StationContext value={{ station, state: stationState(station) }}>
        {(() => {
          const { state } = useStation();
          return <p data-testid="room">{state.room().id} {state.view()} {state.reader().state}</p>;
        })()}
      </StationContext>
    ));
    await settle();
    flush();
    expect(view.getByTestId('room').textContent).toBe('lobby wide closed');
    values.view.set('close');
    values.reader.set({ state: 'open', url: '/blog/a/', title: 'A', phone: false });
    flush();
    expect(view.getByTestId('room').textContent).toBe('lobby close open');
    view.unmount();
  });
});
