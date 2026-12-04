// The hero of the head-up display: the kicker, the headline, the lines with live values and the button of the room.
import type { JSX } from '@solidjs/web';
import { For, Loading, Show, createMemo, lazy } from 'solid-js';
import { fill, live } from '../../content/live.js';
import type { RoomId } from '../../engine/types.ts';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';

const Button = lazy(() => import('../ui/Button.tsx'), { export: 'Button' });

const pieces = (line: string): string[] => line.split(/\{(\w+)\}/);

export function Hero(props: { room: RoomId | null; controls: boolean }): JSX.Element {
  const { station, state } = useStation();
  const page = usePage();
  const text = createMemo(() => (props.room ? page.content.rooms[props.room] : null));
  const values = createMemo(() => {
    state.now();
    text();
    return live() as Record<string, unknown>;
  });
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
      <Show when={props.controls ? text()?.cta : undefined}>
        {(label) => (
          <Loading fallback={null}>
            <Button class="cta" onClick={act}>{label()}</Button>
          </Loading>
        )}
      </Show>
    </section>
  );
}
