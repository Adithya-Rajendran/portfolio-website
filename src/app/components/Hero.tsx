// Lobby identity, room action, project shortcuts and field notes.
import type { JSX } from '@solidjs/web';
import { For, Show, createMemo } from 'solid-js';
import { noteShortcuts, studyShortcuts } from '../../content/locations.ts';
import type { RoomId, Volume } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Button } from '../ui/Button.tsx';
import { Hint } from './Hint.tsx';

export function Shortcuts(props: { room: RoomId | null; close: () => void }): JSX.Element {
  const { state } = useStation();
  const page = usePage();
  const text = () => (props.room ? page.content.rooms[props.room] : null);
  const studies = createMemo(() => {
    if (props.room === 'writing') {
      const notes = text()?.volumes as Volume[] | undefined;
      return noteShortcuts.filter(({ slug }) => notes?.some((post) => post.slug === slug));
    }
    if (props.room === 'projects') return studyShortcuts.filter(({ slug }) => state.picks().some((pick) => pick.path === '/portfolio/' + slug + '/'));
    return [];
  });
  const read = (event: MouseEvent & { currentTarget: HTMLAnchorElement }) => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    props.close();
    page.readPost(event.currentTarget.pathname + event.currentTarget.hash);
  };
  return (
    <Show when={studies().length || props.room === 'about' && text()?.ctaReads}>
      <div class="study-links">
        <Show when={props.room === 'about' && text()?.ctaReads}>
          <a href={text()!.ctaReads} onClick={read}>{text()!.cta}<span aria-hidden="true">→</span></a>
        </Show>
        <For each={studies()}>{(item) => (
          <a href={'url' in item ? item.url : text()!.path + item.slug + '/'} onClick={read}>{item.label}<span aria-hidden="true">→</span></a>
        )}</For>
      </div>
    </Show>
  );
}

export function Hero(props: { room: RoomId | null; hint: string }): JSX.Element {
  const { station } = useStation();
  const page = usePage();
  const text = () => (props.room ? page.content.rooms[props.room] : null);
  const act = () => {
    const id = station.room.get().id;
    if (!id) return;
    const reads = page.content.rooms[id].ctaReads;
    if (reads) page.readPost(reads);
    else station.focus(station.picks.get().find((pick) => pick.cta)?.id ?? null, { travel: false });
  };
  return (
    <section class="hero" data-room={props.room ?? undefined}>
      <Show when={props.room === 'lobby'}>
        <p class="headline" role="heading" aria-level="1">
          <For each={text()?.headline ?? []}>
            {(line, i) => <>{i() > 0 ? <br /> : null}{line}</>}
          </For>
        </p>
        <p class="specialty">{text()?.sub.at(-1)}</p>
      </Show>
      <Show when={text()?.cta}>
        {(label) => <Button class="cta" onClick={act}>
          {label()}
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <path d="M2 9h14m-6-6 6 6-6 6" />
          </svg>
        </Button>}
      </Show>
      <Show when={props.hint && text()?.hint?.until === 'turn'}><Hint room={props.room} words={props.hint} /></Show>
    </section>
  );
}
