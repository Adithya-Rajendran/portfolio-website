// Component tests of the Contact region: the links that load with the room, their names, their places in each frame, the focus and the hover told to the Station.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, ContactLink, RoomStatus } from '../../engine/types.ts';
import { StationContext, stationState } from '../state/station.ts';
import { ContentContext } from '../state/content.ts';
import { fakeStation, rectAt } from '../test/fake-station.ts';
import { ContactRegion } from './region.tsx';

const LINKS: ContactLink[] = [
  { label: 'LinkedIn', note: 'Write to me · linkedin.com', url: 'https://www.linkedin.com/in/someone' },
  { label: 'GitHub', note: 'github.com', url: 'https://github.com/someone' },
  { label: 'Résumé', note: 'PDF', url: '/resume/cv.pdf' },
];
const CONTENT = { brand: 'B', credit: '', reader: {}, display: { hint: {} },
  rooms: { comms: { comms: { title: 'CONTACT', opens: 'opens in a new tab', writeNote: 'Write to me' } }, lobby: {} } } as unknown as Content;
const READY = (id: string): RoomStatus => ({ id, status: 'ready', progress: 1, label: '' });

function show(room = 'comms') {
  const fake = fakeStation();
  fake.values.room.set(READY(room));
  fake.values.contact.set({ open: false, links: room === 'comms' ? LINKS : [] });
  const opener = document.createElement('button');
  opener.className = 'cta';
  document.body.append(opener);
  const view = render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <ContentContext value={CONTENT}>
        <ContactRegion />
      </ContentContext>
    </StationContext>
  ));
  return { ...fake, view, opener };
}

async function ready() {
  await settle();
  flush();
}

async function until(test: () => boolean) {
  for (let i = 0; i < 100 && !test(); i++) await ready();
  return test();
}

const section = () => document.querySelector<HTMLElement>('section#comms');
const links = () => [...document.querySelectorAll<HTMLAnchorElement>('section#comms a')];

afterEach(() => { cleanup(); document.querySelectorAll('button.cta').forEach((b) => b.remove()); });

describe('ContactRegion', () => {
  it('draws nothing in a room without Contact', async () => {
    show('lobby');
    await ready();
    await new Promise((r) => setTimeout(r, 50));
    await ready();
    expect(section()).toBeNull();
  });

  it('gives three real links in order, with the names a screen reader hears, out of reach while the field is closed', async () => {
    show();
    expect(await until(() => links().length === 3)).toBe(true);
    const box = section()!;
    expect(box.dataset.mode).toBe('links');
    expect(box.getAttribute('aria-label')).toBe('CONTACT');
    expect(box.inert).toBe(true);
    expect(box.style.pointerEvents).toBe('none');
    expect(links().map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel, a.getAttribute('aria-label')])).toEqual(
      LINKS.map((l) => [l.label, l.url, '_blank', 'noopener', `${l.label}, opens in a new tab`]));
    expect(links().map((a) => a.getAttribute('tabindex'))).toEqual(['0', '0', '0']);
    expect(links().map((a) => a.getAttribute('aria-description'))).toEqual(['Write to me', null, null]);
  });

  it('places each link on its drawing in each frame once the field is open, and parks it when it closes', async () => {
    const { values, linkRects, frame } = show();
    await until(() => links().length === 3);
    LINKS.forEach((_, i) => linkRects.set(i, rectAt(100 + 200 * i, 400, 180, 60)));
    frame();
    expect(section()!.style.pointerEvents).toBe('none');
    values.contact.set({ open: true, links: LINKS });
    await ready();
    expect(section()!.inert).toBe(false);
    frame();
    expect(section()!.style.pointerEvents).toBe('');
    expect(links().map((a) => [a.style.transform, a.style.width, a.style.height])).toEqual([
      ['translate(100px, 400px)', '180px', '60px'], ['translate(300px, 400px)', '180px', '60px'], ['translate(500px, 400px)', '180px', '60px']]);
    values.contact.set({ open: false, links: LINKS });
    await ready();
    frame();
    expect(section()!.inert).toBe(true);
    expect(section()!.style.pointerEvents).toBe('none');
    expect(links()[0].style.transform).toBe('translate(-9999px, -9999px)');
  });

  it('tells the Station the hover and the focus ring of a link', async () => {
    const { values, setContactLinkState } = show();
    await until(() => links().length === 3);
    values.contact.set({ open: true, links: LINKS });
    await ready();
    links()[1].dispatchEvent(new PointerEvent('pointerenter'));
    expect(setContactLinkState).toHaveBeenLastCalledWith(1, { hover: true, focusVisible: false });
    links()[1].dispatchEvent(new PointerEvent('pointerleave'));
    expect(setContactLinkState).toHaveBeenLastCalledWith(1, { hover: false, focusVisible: false });
    links()[2].focus();
    expect(setContactLinkState).toHaveBeenLastCalledWith(2, { hover: false, focusVisible: links()[2].matches(':focus-visible') });
    links()[2].blur();
    expect(setContactLinkState).toHaveBeenLastCalledWith(2, { hover: false, focusVisible: false });
  });

  it('places full resolution lettering over the projection and releases it when leaving', async () => {
    const { station, values, frame } = show();
    await until(() => links().length === 3);
    const image = document.createElement('canvas');
    image.width = 1000;
    image.height = 1400;
    station.contactField = () => ({ image, rect: rectAt(15, 90, 360, 504) });
    values.contact.set({ open: true, links: LINKS });
    await ready();
    frame();
    const field = document.querySelector<HTMLElement>('.comms-ink')!;
    expect(field.querySelector('canvas')).toBe(image);
    expect(field.hidden).toBe(false);
    expect(field.querySelector('button')?.getAttribute('aria-label')).toBe('Close contact');
    expect(field.style.width).toBe('360px');
    expect(image.width).toBe(1000);
    expect(image.parentElement?.getAttribute('aria-hidden')).toBe('true');
    values.contact.set({ open: false, links: LINKS });
    await ready();
    expect(image.isConnected).toBe(false);
    expect(field.hidden).toBe(true);
  });

  it('opened from the keyboard, gives the first link the focus, and gives it back to the opener when the field closes', async () => {
    const { values, opener } = show();
    await until(() => links().length === 3);
    opener.focus();
    await userEvent.keyboard('{Shift}');
    values.contact.set({ open: true, links: LINKS });
    await ready();
    await vi.waitFor(() => expect(document.activeElement).toBe(links()[0]), { timeout: 3000 });
    values.contact.set({ open: false, links: LINKS });
    await ready();
    expect(document.activeElement).toBe(opener);
  });

  it('remembers the opener when inspection hides it before the links arrive', async () => {
    const { values, station, opener } = show();
    await until(() => links().length === 3);
    values.picks.set([{ id: 'plane', kind: 'contact', name: 'Contact', verb: 'Open', canRead: false }]);
    opener.focus();
    station.focus('plane');
    opener.hidden = true;
    opener.blur();
    values.contact.set({ open: true, links: LINKS });
    await ready();
    links()[1].focus();
    station.focus(null);
    values.contact.set({ open: false, links: LINKS });
    opener.hidden = false;
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('leaves the focus on a link selected while the panel was opening', async () => {
    const { values, opener } = show();
    await until(() => links().length === 3);
    opener.focus();
    await userEvent.keyboard('{Shift}');
    values.contact.set({ open: true, links: LINKS });
    await ready();
    links()[2].focus();
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(document.activeElement).toBe(links()[2]);
    opener.focus();
    values.contact.set({ open: false, links: LINKS });
    await ready();
    expect(document.activeElement).toBe(opener);
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { values, frame, linkRects } = show();
      await until(() => links().length === 3);
      linkRects.set(0, rectAt(10, 10, 100, 50));
      values.contact.set({ open: true, links: LINKS });
      await ready();
      frame();
    }, { scenario: 'contact links' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });
});
