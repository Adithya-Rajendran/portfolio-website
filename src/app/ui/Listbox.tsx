// The list box of the page: UI SDK's Listbox that chooses on Enter, Space or a press, with numbered options and the classes of the page.
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { Listbox as Root, ListboxItem } from '@ui-sdk/solid/listbox';

export interface ListChoice {
  label: string;
  sub?: string;
}

export interface ListboxProps {
  label: string;
  choices: ListChoice[];
  current: number;
  onChoose: (index: number) => void;
}

export function Listbox(props: ListboxProps): JSX.Element {
  return (
    <Root
      class="choices"
      aria-label={props.label}
      activation="manual"
      value={props.current >= 0 ? String(props.current) : null}
      onValueChange={(next: string | null) => { if (next !== null) props.onChoose(Number(next)); }}
    >
      <For each={props.choices} keyed={false}>
        {(choice, i) => (
          <ListboxItem class="choice" value={String(i)} data-option={i} aria-current={props.current === i ? 'true' : undefined}>
            {choice().label}{choice().sub ? <small>{choice().sub}</small> : null}
          </ListboxItem>
        )}
      </For>
    </Root>
  );
}
