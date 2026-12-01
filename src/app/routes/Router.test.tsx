// Component tests of the router of the addresses: the shell hears each address, its writes reach the browser, and Back is heard.
import { afterEach, describe, expect, it } from 'vitest';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { memoryHistory } from '@solidjs/router';
import { settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import { addressRouter, type AddressSink } from './Router.tsx';

function show(start: string) {
  const history = memoryHistory(start);
  const heard: string[] = [];
  let write: (url: string, replace: boolean) => void = () => {};
  const sink: AddressSink = { attach: (fn) => { write = fn; }, arrived: (address) => { heard.push(address); } };
  const Addresses = addressRouter(history, sink);
  const view = render(() => (
    <>
      <p>room</p>
      <Addresses />
    </>
  ));
  return { history, heard, view, write: (url: string, replace = false) => write(url, replace) };
}

const settled = async () => { flush(); await settle(); flush(); };

afterEach(cleanup);

describe('addressRouter', () => {
  it('draws beside the page and tells the shell the first address', async () => {
    const { heard, view } = show('/blog/?shot=hero');
    await settled();
    expect(view.getByText('room')).toBeTruthy();
    expect(heard).toEqual(['/blog/?shot=hero']);
  });

  it('writes a new entry, or replaces the entry, and tells the shell each address', async () => {
    const { heard, history, write } = show('/');
    await settled();
    write('/blog/a-post/');
    await settled();
    expect(history.get()).toBe('/blog/a-post/');
    write('/blog/a-post/#part', true);
    await settled();
    expect(history.get()).toBe('/blog/a-post/#part');
    history.back();
    await settled();
    expect(history.get()).toBe('/');
    expect(heard).toEqual(['/', '/blog/a-post/', '/blog/a-post/#part', '/']);
  });

  it('writes nothing for the address it is at', async () => {
    const { heard, history, write } = show('/about/');
    await settled();
    write('/about/');
    await settled();
    history.back();
    await settled();
    expect(history.get()).toBe('/about/');
    expect(heard).toEqual(['/about/']);
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { write } = show('/');
      await settled();
      write('/contact/');
      await settled();
    }, { scenario: 'address router' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });
});
