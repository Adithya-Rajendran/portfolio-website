// The hero of the head-up display: the kicker, the headline, the lines with live values and the button of the room.
import type { JSX } from '@solidjs/web';
import { For, Show, createMemo } from 'solid-js';
import { noteShortcuts, studyShortcuts } from '../../content/locations.ts';
import { fill, live } from '../../content/live.js';
import type { RoomId, Volume } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Button } from '../ui/Button.tsx';

const pieces = (line: string): string[] => line.split(/\{(\w+)\}/);

export function Hero(props: { room: RoomId | null }): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const text = createMemo(() => (props.room ? page.content.rooms[props.room] : null));
  const values = createMemo(() => {
    state.now();
    text();
    return live() as Record<string, unknown>;
  });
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
    page.readPost(event.currentTarget.pathname + event.currentTarget.hash);
  };
  const act = () => {
    const id = station.room.get().id;
    if (!id) return;
    const reads = page.content.rooms[id].ctaReads;
    if (reads) page.readPost(reads);
    else station.focus(station.picks.get().find((pick) => pick.cta)?.id ?? null, { travel: false });
  };
  return (
    <section class="hero" data-room={props.room ?? undefined}>
      <p class="kicker">{text()?.kicker}</p>
      <p class="headline" role="heading" aria-level="1">
        <For each={text()?.headline ?? []}>
          {(line, i) => <>{i() > 0 ? <br /> : null}{line}</>}
        </For>
      </p>
      <p class="sub" hidden={!text()?.sub.length}>
        <For each={text()?.sub ?? []}>
          {(line, i) => (
            <>
              {i() > 0 ? <br /> : null}
              {pieces(line).map((piece, j) => (j % 2 ? <span data-live={piece}>{fill(`{${piece}}`, values())}</span> : piece))}
            </>
          )}
        </For>
      </p>
      <Show when={studies().length}>
        <div class="study-links">
          <For each={studies()}>{(item) => (
            <a href={'url' in item ? item.url : text()!.path + item.slug + '/'} onClick={read}>{item.label}<span aria-hidden="true">→</span></a>
          )}</For>
        </div>
      </Show>
      <Show when={text()?.cta}>
        {(label) => <Button class="cta" onClick={act}>{label()}</Button>}
      </Show>
    </section>
  );
}
