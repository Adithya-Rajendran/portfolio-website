// The progress bar of the page: UI SDK's Progress with a bar that the page scales.
import type { JSX } from '@solidjs/web';
import { Progress as Root } from '@ui-sdk/solid/progress';

export interface ProgressProps {
  class: string;
  label: string;
  fraction: number;
}

export function Progress(props: ProgressProps): JSX.Element {
  return (
    <Root class={props.class} aria-label={props.label} value={Math.round(props.fraction * 100)}>
      <i style={{ transform: `scaleX(${props.fraction})` }} />
    </Root>
  );
}
