// Drawing selection, deep links and the zoomable A2 sheet viewer.
import { replaceLocation } from '../app/routes/history.ts';
import { onTap, openDialog } from '../tap.ts';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function drawings() {
  const register = document.querySelector<HTMLElement>('.drawing-list')!;
  const sheets = Array.from(register.querySelectorAll<HTMLAnchorElement>('a[data-code]'));
  const preview = el<HTMLAnchorElement>('preview');
  const draft = el<HTMLImageElement>('draft');
  const print = el<HTMLAnchorElement>('print-sheet');
  const pdf = el<HTMLAnchorElement>('drawing-pdf');
  const modal = el<HTMLDialogElement>('reader');
  const expand = el('expand');
  expand.hidden = typeof modal.showModal !== 'function';
  const paper = el<HTMLImageElement>('paper');
  const frame = paper.parentElement!;
  let selected = 1, level = 1;
  const scales = [1, 1.4, 2, 2.8, 4, 5.6, 8, 11.2, 16];

  function size(zoom = level, x = frame.clientWidth / 2, y = frame.clientHeight / 2) {
    if (!modal.open) return;
    const before = paper.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    const fx = (box.left + x - before.left) / (before.width || 1);
    const fy = (box.top + y - before.top) / (before.height || 1);
    level = Math.min(16, Math.max(1, zoom));
    const width = Math.max(1, Math.min(frame.clientWidth, frame.clientHeight * 594 / 420)) * level;
    paper.style.width = width + 'px';
    paper.style.height = width * 420 / 594 + 'px';
    frame.scrollLeft = width * fx - x;
    frame.scrollTop = width * 420 / 594 * fy - y;
    frame.toggleAttribute('data-large', level > 1);
    for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-adjust]')) {
      button.disabled = button.dataset.adjust === '1' ? level >= 16 : level <= 1;
    }
  }

  function zoom(change: number, x?: number, y?: number) {
    const step = change > 0 ? scales.find((k) => k > level + .01) ?? 16 : scales.findLast((k) => k < level - .01) ?? 1;
    size(step, x, y);
  }

  function current() {
    const target = sheets[selected]!;
    paper.src = target.href;
    paper.alt = draft.alt;
    el('reader-title').textContent = 'AR-' + target.dataset.code;
    el('paper-description').textContent = target.dataset.title + ' · ' + target.dataset.detail;
    size(1);
  }

  function show(index: number, url = true) {
    selected = (index + sheets.length) % sheets.length;
    const target = sheets[selected]!;
    const { code, title, detail, sheet } = target.dataset;
    for (const link of sheets) {
      if (link === target) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    preview.href = target.href;
    el<HTMLAnchorElement>('open-svg').href = target.href;
    const { book, edition } = target.parentElement!.dataset;
    pdf.href = book!;
    pdf.querySelector('span')!.textContent = edition!;
    print.href = book + '#page=' + sheet;
    draft.src = target.href;
    draft.alt = title + '. ' + detail;
    el('draft-title').textContent = 'AR-' + code + ' · ' + title;
    el('draft-detail').textContent = detail!;
    if (url) replaceLocation('#ar-' + code);
    const box = register.getBoundingClientRect();
    const row = target.getBoundingClientRect();
    if (row.top < box.top + 36 || row.bottom > box.bottom) {
      register.scrollTop += row.top - box.top - register.clientHeight * .42;
    }
    if (modal.open) current();
  }

  function visit(code: string, change = true) {
    const index = sheets.findIndex((s) => s.dataset.code === code);
    if (index === -1) return false;
    show(index, change);
    if (!modal.open) preview.scrollIntoView({ block: 'start', behavior: 'instant' });
    return true;
  }

  function hash() {
    return visit(location.hash.slice(4), false);
  }

  register.addEventListener('focusin', (event) => {
    const target = event.target;
    if (target instanceof HTMLAnchorElement && target.matches(':focus-visible')) {
      target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  });

  for (const element of [...sheets, ...document.querySelectorAll<HTMLAnchorElement>('[data-jump]')]) {
    element.addEventListener('click', (event) => {
      if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.button) return;
      event.preventDefault();
      if (element.dataset.jump) visit(element.dataset.jump);
      else {
        show(sheets.indexOf(element));
        const rect = preview.getBoundingClientRect();
        if (rect.bottom < 72 || rect.top > innerHeight - 100) preview.scrollIntoView({ block: 'start' });
      }
    });
  }

  addEventListener('hashchange', () => {
    if (location.hash.startsWith('#ar-')) hash();
  });
  if (!location.hash.startsWith('#ar-') || !hash()) show(selected, false);
  document.querySelector<HTMLElement>('.sheet-controls')!.hidden = false;
  for (const step of document.querySelectorAll<HTMLElement>('[data-step]')) {
    step.addEventListener('click', () => show(selected + Number(step.dataset.step)));
  }

  if (typeof modal.showModal !== 'function') return;
  preview.setAttribute('aria-haspopup', 'dialog');
  function enlarge(source: HTMLElement) {
    openDialog(modal, source);
    current();
    frame.focus();
  }
  expand.addEventListener('click', () => enlarge(expand));
  preview.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    enlarge(preview);
  });
  modal.querySelector('.close')!.addEventListener('click', () => modal.close());
  el('fit').addEventListener('click', () => size(1));
  for (const adjust of modal.querySelectorAll<HTMLElement>('[data-adjust]')) {
    adjust.addEventListener('click', () => zoom(Number(adjust.dataset.adjust)));
  }
  modal.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (['=', '+', '-'].includes(event.key)) zoom(event.key === '-' ? -1 : 1);
    else if (event.key === '0') size(1);
    else if (level === 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) show(selected + (event.key === 'ArrowLeft' ? -1 : 1));
    else if (event.key.startsWith('Arrow')) {
      const key = event.key.slice(5);
      frame.scrollBy(key === 'Right' ? 60 : key === 'Left' ? -60 : 0, key === 'Down' ? 60 : key === 'Up' ? -60 : 0);
    } else return;
    event.preventDefault();
  });

  const pointers = new Map<number, { x: number; y: number }>();
  let dragged = false, onPaper = false;
  const centre = () => {
    const [a, b] = [...pointers.values()];
    const box = frame.getBoundingClientRect();
    const x = a!.x, y = a!.y;
    return { x: (x + (b?.x ?? x)) / 2 - box.left, y: (y + (b?.y ?? y)) / 2 - box.top,
      distance: b ? Math.max(1, Math.hypot(b.x - x, b.y - y)) : 1 };
  };
  const point = (event: PointerEvent) => pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  frame.style.touchAction = 'none';
  frame.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (!pointers.size) {
      dragged = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
      onPaper = event.target === paper;
    } else dragged = true;
    frame.setPointerCapture(event.pointerId);
    point(event);
  });
  frame.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const before = centre(), prev = pointers.get(event.pointerId)!;
    if (!dragged && Math.hypot(event.clientX - prev.x, event.clientY - prev.y) < 4) return;
    dragged = true;
    frame.toggleAttribute('data-moving', true);
    point(event);
    const after = centre();
    if (pointers.size > 1) size(level * after.distance / before.distance, before.x, before.y);
    frame.scrollBy(before.x - after.x, before.y - after.y);
  });
  function release(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;
    if (event.type === 'pointerup' && !dragged && pointers.size === 1) {
      const { x, y } = centre();
      const start = pointers.get(event.pointerId)!;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      if (Math.hypot(dx, dy) < 4 && x < frame.clientWidth && y < frame.clientHeight) {
        if (onPaper && document.elementFromPoint(event.clientX, event.clientY) === paper) size(level > 1 ? 1 : 3, x, y);
      }
    }
    pointers.delete(event.pointerId);
    if (!pointers.size) frame.removeAttribute('data-moving');
  }
  frame.addEventListener('pointerup', release);
  frame.addEventListener('pointercancel', release);
  frame.addEventListener('lostpointercapture', release);
  onTap(frame, (event) => {
    if (!dragged && event.target === frame && document.elementFromPoint(event.clientX, event.clientY) === frame) modal.close();
  });
  frame.addEventListener('wheel', (event) => {
    if (event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    const box = frame.getBoundingClientRect();
    size(level * Math.exp(-event.deltaY * (event.deltaMode ? .09 : .0025)), event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
  new ResizeObserver(() => size()).observe(frame);
}
