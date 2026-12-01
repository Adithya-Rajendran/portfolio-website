// The button of the page: UI SDK's Button with the classes of the page.
import type { JSX } from '@solidjs/web';
import { Button as Root } from '@ui-sdk/solid/button';

export interface ButtonProps {
  id?: string;
  class?: string;
  onClick: () => void;
  children: JSX.Element;
}

export function Button(props: ButtonProps): JSX.Element {
  return <Root id={props.id} class={props.class} onClick={() => props.onClick()}>{props.children}</Root>;
}
