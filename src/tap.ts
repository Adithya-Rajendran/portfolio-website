// Primary pointer taps, dialog launch controls and backdrop dismissal.
export const TAP_SLOP = 6;

export function onTap(element: HTMLElement, tap: (event: MouseEvent) => void, signal?: AbortSignal) {
  let start: PointerEvent | undefined;
  const options = { signal };
  const moved = (event: MouseEvent) => !start || Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > TAP_SLOP;
  const modified = (event: MouseEvent) => event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
  element.addEventListener('pointerdown', (event) => {
    start = event.isPrimary && !modified(event) ? event : undefined;
  }, options);
  element.addEventListener('pointermove', (event) => {
    if (start && (start.pointerId !== event.pointerId || moved(event))) start = undefined;
  }, options);
  element.addEventListener('pointercancel', () => { start = undefined; }, options);
  element.addEventListener('click', (event) => {
    const valid = start && start.target === event.target && !modified(event) && !moved(event);
    start = undefined;
    if (valid && !event.defaultPrevented) tap(event);
  }, options);
}

export function openDialog(dialog: HTMLDialogElement, opener: HTMLElement) {
  opener.focus({ preventScroll: true });
  dialog.showModal();
}

export function closeOnBackdrop(dialog: HTMLDialogElement, background?: string) {
  onTap(dialog, (event) => {
    const target = event.target;
    if (target !== dialog && !(background && target instanceof Element && target.matches(background))) return;
    if (typeof dialog.requestClose === 'function') dialog.requestClose();
    else dialog.close();
  });
}
