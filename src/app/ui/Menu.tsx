// The menu of the page: UI SDK's Menu with a trigger, items that carry their value as data-to, and the classes of the page.
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { Menu as Root, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/solid/menu';

export interface MenuEntry {
  value: string;
  label: string;
  disabled: boolean;
}

export interface MenuProps {
  label: string;
  entries: MenuEntry[];
  onAction: (value: string) => void;
  onShown: () => void;
}

export function Menu(props: MenuProps): JSX.Element {
  return (
    <Root presentation="popover" onAction={(value: string) => props.onAction(value)} onOpenChangeComplete={() => props.onShown()}>
      <MenuTrigger class="stops" type="button">{props.label}</MenuTrigger>
      <MenuContent class="stops-menu" side="top" align="start" sideOffset={8}>
        <For each={props.entries}>
          {(entry) => <MenuItem class="stop" value={entry.value} data-to={entry.value} disabled={entry.disabled}>{entry.label}</MenuItem>}
        </For>
      </MenuContent>
    </Root>
  );
}
