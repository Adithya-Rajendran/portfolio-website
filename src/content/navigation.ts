// Keyboard navigation for menus, tab lists and projected controls.
export function navigateItems(event: KeyboardEvent, tabBody?: HTMLElement) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!(event.target instanceof HTMLElement && event.currentTarget instanceof HTMLElement)) return;
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, a[href]')).filter((item) => !item.closest('.holo-scroll'));
  const index = items.indexOf(event.target);
  if (index === -1) {
    if (!event.target.matches('summary')) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const menu = event.target.closest('details');
    if (!menu || !items.length) return;
    menu.open = true;
    event.preventDefault();
    items[event.key === 'ArrowDown' ? 0 : items.length - 1].focus();
    return;
  }
  let next: HTMLElement | null = null;
  switch (event.key) {
    case 'Home': next = items[0]; break;
    case 'End': next = items.at(-1)!; break;
    case 'ArrowDown':
      next = tabBody ? Array.from(tabBody.querySelectorAll<HTMLElement>('a[href], button:enabled, input:checked')).find((el) => !el.closest('[hidden]')) ?? null : items[(index + 1) % items.length];
      break;
    case 'ArrowUp': if (!tabBody) next = items.at(index - 1)!; break;
    case 'ArrowLeft': next = items.at(index - 1)!; break;
    case 'ArrowRight': next = items[(index + 1) % items.length]; break;
  }
  if (!next) return;
  event.preventDefault();
  event.stopPropagation();
  next.focus();
  if (tabBody && event.currentTarget.contains(next)) next.click();
}
