// The cover of the page: the mark, the progress and the words of the room that loads, the message of a failure, and the offer to read an article in its room.
import type { Component } from 'solid-js';
import { Show, createEffect, createSignal } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { usePage } from '../state/page.ts';
import { useStation } from '../state/station.ts';
import { Progress } from '../ui/Progress.tsx';
import type { OfferAsk, OfferProps } from './Offer.tsx';

export interface CoverProps {
  failure: string | null;
  offer: OfferAsk | null;
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Cover(props: CoverProps): JSX.Element {
  const { state } = useStation();
  const page = usePage();
  const [offer, setOffer] = createSignal<Component<OfferProps> | undefined>(undefined);
  let asked = false;
  createEffect(() => props.offer !== null, (wanted) => {
    if (!wanted || asked) return;
    asked = true;
    import('./Offer.tsx').then((m) => setOffer(() => m.Offer), (e: unknown) => page.fail('ERROR: the offer did not load: ' + why(e)));
  });
  const failed = () => props.failure !== null;
  return (
    <>
      <div id="loader" class={{ done: state.room().status === 'ready' && !failed() }} data-failed={failed() ? 'true' : undefined}>
        <div class="mark">◯</div>
        <Show when={state.room().label} fallback={<div class="bar" />}>
          {(label) => <Progress class="bar" label={label()} fraction={state.room().progress} id="progress" fill="width" />}
        </Show>
        <div class="label" role={failed() ? 'alert' : undefined} aria-hidden={failed() ? undefined : 'true'}>
          <span id="what">{props.failure ?? state.room().label}</span> <span class="percentage"><span id="pct">{Math.round(state.room().progress * 100)}</span>%</span>
        </div>
      </div>
      {props.offer && offer() && !failed() ? <Dynamic component={offer()} ask={props.offer} /> : null}
    </>
  );
}
