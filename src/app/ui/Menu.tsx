// The menu of the page: UI SDK's Menu with a trigger, items that carry their value as data-to, and the classes of the page.
import type { JSX } from '@solidjs/web';
import { For, createSignal } from 'solid-js';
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

const TABBABLE = ':is(button:not([disabled]):not([hidden]), a[href], [tabindex]):not([tabindex="-1"])';

function beside(from: HTMLElement, inside: HTMLElement, step: 1 | -1): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el === from || (el.getClientRects().length > 0 && !inside.contains(el)));
  return all[all.indexOf(from) + step] ?? null;
}

export function Menu(props: MenuProps): JSX.Element {
  const [open, setOpen] = createSignal(false);
  let after: HTMLElement | null = null;
  const keys = (wrap: HTMLElement) => (e: KeyboardEvent) => {
    const trigger = wrap.querySelector<HTMLElement>('.stops');
    if (!open() || !trigger || trigger.contains(e.target as Node)) return;
    if (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') after = trigger;
    else if (e.key === 'Tab') after = beside(trigger, wrap, e.shiftKey ? -1 : 1) ?? trigger;
    else return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    after.focus();
  };
  const settled = (shown: boolean) => {
    if (!shown && after) after.focus();
    after = null;
    props.onShown();
  };
  return (
    <span class="stops-wrap" ref={(el: HTMLElement) => el.addEventListener('keydown', keys(el), true)}>
      <Root presentation="popover" open={open()} onOpenChange={(shown: boolean) => setOpen(shown)} onAction={(value: string) => props.onAction(value)} onOpenChangeComplete={settled}>
        <MenuTrigger class="stops" type="button">{props.label}</MenuTrigger>
        <MenuContent class="stops-menu" side="top" align="start" sideOffset={8}>
          <For each={props.entries}>
            {(entry) => <MenuItem class="stop" value={entry.value} data-to={entry.value} disabled={entry.disabled}>{entry.label}</MenuItem>}
          </For>
        </MenuContent>
      </Root>
    </span>
  );
}
