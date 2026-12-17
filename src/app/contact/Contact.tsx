// The links of Contact: a real link over each drawing in the field, placed in each frame, with the field's hover and focus ring told to the Station.
import type { JSX } from '@solidjs/web';
import { Show, createMemo, onSettled } from 'solid-js';
import type { ContactLink } from '../../engine/types.ts';
import { Hologram, HologramClose } from '../components/Hologram.tsx';
import { useContent } from '../state/content.ts';
import { useStation } from '../state/station.ts';
import '../../styles/contact.css';

export interface ContactWords {
  title: string;
  intro?: string;
  invitation?: string;
  openTo?: string;
  seeking?: string[];
  opens?: string;
  writeNote?: string;
}

export const FIRST_FOCUS_MS = 900;
const PARK = 'translate(-9999px, -9999px)';

export function Contact(): JSX.Element {
  const { station, state } = useStation();
  const content = useContent();
  const words = createMemo((): ContactWords | null => {
    const id = state.room().id;
    return id ? ((content.rooms[id]?.comms as ContactWords | undefined) ?? null) : null;
  });
  const links = createMemo((): ContactLink[] => (state.room().status === 'ready' ? station.contact.get().links : []));

  let section: HTMLElement | null = null, open = false, keys = false, opener: Element | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  let field: HTMLDivElement | undefined, ink: HTMLDivElement | undefined, bounds = '', restore = 0;
  const hover: boolean[] = [], ring: boolean[] = [], placed = new WeakMap<Element, string>();
  const tell = (i: number) => station.setContactLinkState(i, { hover: !!hover[i], focusVisible: !!ring[i] });

  function attach(el: HTMLAnchorElement, i: number) {
    el.addEventListener('pointerenter', () => { hover[i] = true; tell(i); });
    el.addEventListener('pointerleave', () => { hover[i] = false; tell(i); });
    el.addEventListener('focus', () => { ring[i] = el.matches(':focus-visible'); tell(i); });
    el.addEventListener('blur', () => { ring[i] = false; tell(i); });
  }
  function hold(el: HTMLElement) {
    section = el;
    el.inert = !open;
    el.style.pointerEvents = 'none';
  }
  function toggle(on: boolean) {
    if (on === open) return;
    open = on;
    clearTimeout(timer);
    cancelAnimationFrame(restore);
    hover.length = 0; ring.length = 0;
    const box = section;
    if (!box) return;
    const held = !!document.activeElement && box.contains(document.activeElement);
    box.inert = !on;
    if (!on) {
      ink?.replaceChildren();
      if (field) field.hidden = true;
      bounds = '';
      const target = opener;
      opener = null;
      if (!held) return;
      const now = document.activeElement;
      if ((target instanceof HTMLElement || target instanceof SVGElement) && target.isConnected && target !== document.body) {
        target.focus({ preventScroll: true });
        if (document.activeElement !== target) restore = requestAnimationFrame(() => {
          if (!open && target.isConnected && document.activeElement === document.body) target.focus({ preventScroll: true });
        });
      } else if (now instanceof HTMLElement) now.blur();
      return;
    }
    if (document.activeElement !== document.body || !opener?.isConnected) opener = document.activeElement;
    const first = keys ? box.querySelector('a') : null;
    if (first) timer = setTimeout(() => {
      if (open && (document.activeElement === document.body || document.activeElement === opener)) first.focus({ preventScroll: true });
    }, FIRST_FOCUS_MS);
  }
  function lettering() {
    if (!field || !ink) return;
    const plate = open && station.contactField();
    if (!plate) {
      if (ink.firstChild) ink.replaceChildren();
      if (!field.hidden) field.hidden = true;
      bounds = '';
      return;
    }
    if (ink.firstChild !== plate.image) ink.replaceChildren(plate.image);
    if (field.hidden) field.hidden = false;
    const r = plate.rect;
    const next = [r.x, r.y, r.width, r.height].map((x) => x.toFixed(1)).join();
    if (next === bounds) return;
    bounds = next;
    field.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
    field.style.width = `${r.width.toFixed(1)}px`;
    field.style.height = `${r.height.toFixed(1)}px`;
  }
  function place() {
    const box = section;
    if (!box) return;
    lettering();
    let live = false;
    for (let i = 0; i < box.children.length; i++) {
      const a = box.children[i] as HTMLElement, r = open ? station.contactLinkRect(i) : null;
      if (r) live = true;
      const key = r ? [r.x, r.y, r.width, r.height].map(Math.round).join() : '';
      if (placed.get(a) === key) continue;
      placed.set(a, key);
      a.style.transform = r ? `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)` : PARK;
      a.style.width = r ? `${r.width.toFixed(1)}px` : '1px';
      a.style.height = r ? `${r.height.toFixed(1)}px` : '1px';
    }
    const events = live ? '' : 'none';
    if (box.style.pointerEvents !== events) box.style.pointerEvents = events;
  }

  onSettled(() => {
    const onKey = () => { keys = true; }, onPointer = () => { keys = false; };
    addEventListener('keydown', onKey, true);
    addEventListener('pointerdown', onPointer, true);
    toggle(station.contact.get().open);
    const remember = station.focused.subscribe((focus) => {
      if (open) return;
      opener = focus && station.picks.get().some(p => p.id === focus.pick && p.kind === 'contact') ? document.activeElement : null;
    });
    const stop = station.contact.subscribe((info) => toggle(info.open));
    const unframe = station.onFrame(place);
    return () => {
      stop(); remember(); unframe(); clearTimeout(timer); cancelAnimationFrame(restore);
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onPointer, true);
      station.setContactLinkState(null, { hover: false, focusVisible: false });
    };
  });

  return (
    <Show when={words() && links().length > 0}>
      <div class="comms-ink" hidden ref={(el) => { field = el; }}>
        <div class="comms-lettering" aria-hidden="true" ref={(el) => { ink = el; }} />
        <Hologram edge="frame" />
        <HologramClose close={() => station.back()} label="Close contact" />
      </div>
      <section id="comms" data-mode="links" aria-label={words()!.title} ref={hold}
        aria-description={[words()?.intro, words()?.invitation, words()?.seeking?.length ? words()?.openTo : '', ...(words()?.seeking ?? [])].filter(Boolean).join(' ') || undefined}>
        {links().map((link, i) => (
          <a
            href={link.url}
            tabindex="0"
            target="_blank"
            rel="noopener"
            aria-label={words()!.opens ? `${link.label}, ${words()!.opens}` : undefined}
            aria-description={i === 0 && words()!.writeNote ? words()!.writeNote : undefined}
            ref={(el: HTMLAnchorElement) => attach(el, i)}
          >{link.label}</a>
        ))}
      </section>
    </Show>
  );
}
