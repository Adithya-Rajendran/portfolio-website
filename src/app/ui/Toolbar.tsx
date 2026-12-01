// The toolbar of the page: UI SDK's Toolbar and its buttons with the classes and ids of the page.
import type { JSX } from '@solidjs/web';
import { Toolbar as Root, ToolbarButton } from '@ui-sdk/solid/toolbar';

export interface ToolbarProps {
  label: string;
  children: JSX.Element;
}

export function Toolbar(props: ToolbarProps): JSX.Element {
  return <Root class="tools" aria-label={props.label}>{props.children}</Root>;
}

export interface ToolProps {
  id: string;
  label?: string;
  onPress: () => void;
  children: JSX.Element;
}

export function Tool(props: ToolProps): JSX.Element {
  return <ToolbarButton id={props.id} type="button" aria-label={props.label} onClick={() => props.onPress()}>{props.children}</ToolbarButton>;
}
