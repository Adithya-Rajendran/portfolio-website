// The cover of the page: the mark, the progress (UI SDK after the first frame) and the words of the room that loads, a failure, and the offer to read in a room.
import type { Component } from 'solid-js';
import { Show, createEffect, createSignal, onCleanup } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import type { ProgressProps } from '../ui/Progress.tsx';
import type { OfferAsk, OfferProps } from './Offer.tsx';

export interface CoverProps {
  failure: string | null;
  offer: OfferAsk | null;
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

function releasePreview(ready: boolean) {
  const cover = ready && document.getElementById('transit');
  if (!cover) return;
  const clear = (event?: TransitionEvent) => {
    if ((event && event.target !== cover) || getComputedStyle(cover).visibility !== 'hidden') return;
    cover.removeEventListener('transitionend', clear);
    for (const picture of cover.querySelectorAll('picture[data-room]')) {
      picture.querySelector('img')?.removeAttribute('src');
      for (const source of picture.querySelectorAll('source')) source.removeAttribute('srcset');
      picture.remove();
    }
  };
  cover.addEventListener('transitionend', clear);
  const tick = requestAnimationFrame(() => clear());
  return () => {
    cancelAnimationFrame(tick);
    cover.removeEventListener('transitionend', clear);
  };
}

export function Cover(props: CoverProps): JSX.Element {
  const { station, state } = useStation();
  const [bar, setBar] = createSignal<Component<ProgressProps> | undefined>(undefined);
  let gone = false;
  const once = station.onFrame(() => {
    once();
    if (!gone) import('../ui/Progress.tsx').then((m) => { if (!gone) setBar(() => m.Progress); }, () => {});
  });
  onCleanup(() => { gone = true; once(); });
  const page = usePage();
  const [offer, setOffer] = createSignal<Component<OfferProps> | undefined>(undefined);
  let asked = false;
  createEffect(() => props.offer !== null, (wanted) => {
    if (!wanted || asked) return;
    asked = true;
    import('./Offer.tsx').then((m) => setOffer(() => m.Offer), (e: unknown) => page.fail('ERROR: the offer did not load: ' + why(e)));
  });
  const failed = () => props.failure !== null;
  const done = () => state.room().status === 'ready' && !failed();
  createEffect(done, releasePreview);
  return (
    <>
      <div id="loader" class={{ done: done() }} data-failed={failed() ? 'true' : undefined} aria-hidden={done() ? 'true' : undefined}>
        <div class="mark" aria-hidden="true" />
        <Show when={state.room().label} fallback={<div class="bar" />}>
          {(label) => {
            const plain = () => (
              <div class="bar" role="progressbar" aria-label={label()} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(state.room().progress * 100)}>
                <i id="progress" style={{ width: `${state.room().progress * 100}%` }} />
              </div>
            );
            return (
              <Show when={bar()} fallback={plain()}>
                {(ui) => <Dynamic component={ui()} class="bar" label={label()} fraction={state.room().progress} id="progress" fill="width" />}
              </Show>
            );
          }}
        </Show>
        <div class="label">
          <span id="what" role="status">{props.failure ?? state.room().label}</span> <span class="percentage" aria-hidden="true"><span id="pct">{Math.round(state.room().progress * 100)}</span>%</span>
        </div>
      </div>
      {props.offer && offer() && !failed() ? <Dynamic component={offer()} ask={props.offer} /> : null}
    </>
  );
}
