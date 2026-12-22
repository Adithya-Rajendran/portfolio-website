// The keys of the page outside the things, the toolbar and the lists: Escape, Enter, V for the view, and the left and right arrows for the tour.
import type { Station } from '../../engine/types.ts';

const PICK_KEYS = new Set(['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

export function wireKeys(station: Station, can: { keys(): boolean; back(): void }): void {
  addEventListener('keydown', (e) => {
    if (!can.keys()) return;
    const f = station.focused.get(), target = e.target instanceof Element ? e.target : null;
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (f?.typing && e.key !== 'Escape') return;
    if (PICK_KEYS.has(e.key) && target?.closest('[data-slot="scene-picks"]')) return;
    if (e.key === 'Escape') { if (!e.defaultPrevented) can.back(); }
    else if (e.key === 'Enter' && f?.canRead && !target?.closest('a, button, select, input, [role="button"]')) station.read();
    else if ((e.key === 'v' || e.key === 'V') && !e.altKey && !e.ctrlKey && !e.metaKey && !target?.closest('input, textarea, select, [contenteditable]')) station.setView(station.view.get() === 'close' ? 'wide' : 'close');
    else if (!e.altKey && !e.ctrlKey && !e.metaKey && !target?.closest('input, textarea, select, [contenteditable]') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); station.step(e.key === 'ArrowRight' ? 1 : -1); }
  });
}
