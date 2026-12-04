// The segmented control of the page: UI SDK's SegmentedControl with the classes of the page.
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { SegmentedControl as Root, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/solid/segmented-control';

export interface Choice<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
  class?: string;
}

export function SegmentedControl<T extends string>(props: SegmentedProps<T>): JSX.Element {
  return (
    <Root
      aria-label={props.label}
      class={props.class ? `segmented ${props.class}` : 'segmented'}
      value={props.value}
      onValueChange={(next) => { if (next !== null) props.onChange(next as T); }}
    >
      <SegmentedControlIndicator class="segmented-indicator" />
      <For each={props.choices}>
        {(choice) => <SegmentedControlItem class="segmented-item" value={choice.value}>{choice.label}</SegmentedControlItem>}
      </For>
    </Root>
  );
}
