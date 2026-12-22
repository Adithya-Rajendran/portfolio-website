// The progress bar of the page: UI SDK's Progress with a bar that the page scales or widens.
import type { JSX } from '@solidjs/web';
import { Progress as Root } from '@ui-sdk/solid/progress';

export interface ProgressProps {
  class: string;
  label: string;
  fraction: number;
  id?: string;
  fill?: 'scale' | 'width';
}

export function Progress(props: ProgressProps): JSX.Element {
  return (
    <Root class={props.class} aria-label={props.label} value={props.fraction >= 1 ? 100 : Math.min(99, Math.round(props.fraction * 100))}>
      <i id={props.id} style={props.fill === 'width' ? { width: `${props.fraction * 100}%` } : { transform: `scaleX(${props.fraction})` }} />
    </Root>
  );
}
