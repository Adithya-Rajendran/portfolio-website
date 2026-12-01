// The scroll area of the page: UI SDK's ScrollArea with the browser's own scroll bars and the classes of the page.
import type { JSX } from '@solidjs/web';
import { ScrollArea as Root, ScrollAreaContent, ScrollAreaViewport } from '@ui-sdk/solid/scroll-area';

export interface ScrollAreaProps {
  class: string;
  viewClass: string;
  contentClass: string;
  viewRef: (el: HTMLDivElement) => void;
  contentRef: (el: HTMLDivElement) => void;
  onScroll: () => void;
}

export function ScrollArea(props: ScrollAreaProps): JSX.Element {
  return (
    <Root class={props.class}>
      <ScrollAreaViewport class={props.viewClass} tabindex="0" ref={props.viewRef} onScroll={() => props.onScroll()}>
        <ScrollAreaContent class={props.contentClass} ref={props.contentRef} />
      </ScrollAreaViewport>
    </Root>
  );
}
