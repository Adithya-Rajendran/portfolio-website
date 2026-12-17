// The station controls, calculations and on-demand exterior model.
import { roomCodes } from '../content/locations.ts';
import { navigateItems } from '../content/navigation.ts';
import { navigation, photographs, readingTools } from '../content/reader.js';
import { onTap, openDialog } from '../tap.ts';
import { drawings } from './drawings.ts';
import type { Assumptions } from './figures.ts';
import { assessment, balances, fixed, metrics, rotation, signed } from './figures.ts';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);

function returnToRoom() {
  if (!document.referrer) return;
  const from = new URL(document.referrer);
  if (from.origin !== location.origin || from.searchParams.get('view') === 'read') return;
  const room = Object.values(roomCodes).some(([, , , path]) => from.pathname === (path ? '/' + path + '/' : '/'));
  if (!room && from.pathname !== '/portfolio/personal-website/') return;
  const guide = el('guide');
  guide.dataset.return = '';
  onTap(document.body, (event) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.matches('body, #guide, .approach, .mission, .specs')) return;
    const { left, right } = el('transfer').getBoundingClientRect();
    if (event.clientX >= left && event.clientX < right) return;
    if (target === document.body) {
      const bounds = guide.getBoundingClientRect();
      if (event.clientY < bounds.top || event.clientY >= bounds.bottom) return;
    }
    location.assign(from.href);
  });
}

function instruments() {
  const systems = el('systems');
  const data = JSON.parse(systems.dataset.design!) as Assumptions;
  const rpm = input('rpm'), extra = input('extra'), sink = input('sink'), wing = input('wing'), panel = input('panel');
  const plumb = document.querySelector('#plumb')!, point = document.querySelector('#point')!;

  function updateSpin() {
    const rate = rpm.valueAsNumber;
    const { floor, head, speed, coriolis } = rotation(data, rate);
    el('read-rpm').textContent = fixed(rate, 2) + ' rpm';
    rpm.setAttribute('aria-valuetext', fixed(rate, 2) + ' revolutions per minute');
    el('floor').textContent = fixed(floor, 3) + ' g';
    el('head').textContent = fixed(head, 3) + ' g';
    el('speed').textContent = fixed(speed) + ' m/s';
    el('coriolis').textContent = fixed(coriolis, 2) + ' m/s²';
    const x = fixed(100 * rate, 1), y = fixed(144 - floor * 60, 2);
    plumb.setAttribute('d', 'M' + x + ' 144V' + y);
    point.setAttribute('cx', x);
    point.setAttribute('cy', y);
  }

  function updatePower() {
    const { limits, max, load } = balances(data, extra.valueAsNumber, wing.checked, panel.checked, sink.valueAsNumber);
    el('read-sink').textContent = sink.value + ' K';
    sink.setAttribute('aria-valuetext', sink.value + ' kelvin');
    el('read-extra').textContent = extra.value + ' kW';
    extra.setAttribute('aria-valuetext', extra.value + ' kilowatts');
    for (const key of Object.keys(metrics) as (keyof typeof metrics)[]) {
      const { used, capacity, delta } = limits[key];
      const row = el('capacity-' + key);
      row.querySelector('dd')!.textContent = signed(delta) + ' ' + metrics[key][1];
      row.classList.toggle('deficit', delta < 0);
      row.querySelector('span')!.style.width = fixed(Math.min(100, 100 * used / capacity), 2) + '%';
    }
    el('assessment').textContent = assessment(max, load);
    el('assessment').classList.toggle('deficit', max < load);
  }

  for (const field of systems.querySelectorAll<HTMLInputElement>('[data-enable]')) {
    field.disabled = false;
    field.addEventListener('input', field === rpm ? updateSpin : updatePower);
  }
  updateSpin();
  updatePower();
  el('reset-model').hidden = false;
  el('reset-model').addEventListener('click', () => {
    rpm.value = rpm.defaultValue;
    extra.value = extra.defaultValue;
    sink.value = sink.defaultValue;
    wing.checked = false;
    panel.checked = false;
    updateSpin();
    updatePower();
  });
}

function inspection() {
  const open = document.querySelector<HTMLButtonElement>('[data-inspect]')!;
  const modal = el<HTMLDialogElement>('inspector');
  if (typeof modal.showModal !== 'function') return;
  const note = el('progress');
  const toolbar = modal.querySelector<HTMLElement>('.viewer-toolbar')!;
  const assembly = el<HTMLSelectElement>('assembly');
  const close = modal.querySelector<HTMLButtonElement>('.close')!;
  let controller: AbortController | undefined;
  const fail = () => {
    note.hidden = false;
    note.textContent = 'The exterior model is unavailable. Check WebGL 2 or use the drawings below.';
    toolbar.hidden = true;
    assembly.disabled = true;
    close.focus();
    controller?.abort();
  };
  open.hidden = false;
  close.addEventListener('click', () => modal.close());
  onTap(modal, (event) => {
    if (event.target === modal || (!modal.hasAttribute('data-ready') && event.target === el('model'))) modal.close();
  });
  modal.addEventListener('close', () => {
    if (modal.open) return;
    controller?.abort();
    controller = undefined;
    modal.removeAttribute('data-ready');
  });
  el('part-plan').addEventListener('click', () => modal.close());
  open.addEventListener('click', async () => {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    modal.removeAttribute('data-ready');
    note.textContent = 'Loading exterior model…';
    note.hidden = false;
    assembly.value = '';
    assembly.disabled = true;
    toolbar.hidden = true;
    el('part-name').textContent = 'Arcadia Station';
    el('part-detail').textContent = assembly.selectedOptions[0]!.dataset.story!;
    el('part-room').hidden = true;
    el<HTMLAnchorElement>('part-plan').href = '#drawings';
    openDialog(modal, open);
    try {
      const [engine, bytes] = await Promise.all([
        import('./orbit.ts'),
        import('../glb.ts').then(({ readGLB }) => readGLB('/station/arcadia.glb', signal)),
      ]);
      if (signal.aborted) return;
      await engine.orbit(modal, assembly, signal, fail, bytes);
      if (signal.aborted) return;
      assembly.disabled = false;
      note.hidden = true;
      toolbar.hidden = false;
      modal.toggleAttribute('data-ready', true);
      el('model').focus();
    } catch (error) {
      if (!signal.aborted) {
        console.warn('The exterior model did not load.', error);
        fail();
      }
    }
  });
}

navigation();
document.querySelector<HTMLElement>('.assembly-map')?.addEventListener('keydown', event => navigateItems(event));
returnToRoom();
photographs();
readingTools();
instruments();
drawings();
inspection();
