// Navigation buttons for a scrollable projection.
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';
import { bindScroll } from '../../content/scroll.ts';

export function ScrollKeys(props: { label: string; list: () => HTMLElement | null }): JSX.Element {
  let up!: HTMLButtonElement, down!: HTMLButtonElement;
  onSettled(() => {
    const list = props.list();
    if (list) return bindScroll(list, up, down);
  });
  return <span class="holo-scroll" role="group" aria-label={props.label}>
    <button class="holo-key" ref={(el) => { up = el; }} type="button" aria-label="Scroll up" />
    <button class="holo-key" ref={(el) => { down = el; }} type="button" aria-label="Scroll down" />
  </span>;
}
