// Room selection, image divider, matched details and rendering measurements.
const $ = (selector) => document.querySelector(selector);
const { names, data } = window.presets;
const images = $('#images');
const room = $('#room'), left = $('#left'), right = $('#right'), split = $('#split');
const labels = { economy: 'Performance', balanced: 'Balanced', ultra: 'Quality' };
for (const [id, name] of Object.entries(names)) room.add(new Option(name, id));
if (Object.hasOwn(names, location.hash.slice(1))) room.value = location.hash.slice(1);
for (const select of [left, right]) for (const [key, label] of Object.entries(labels)) select.add(new Option(label, key));
left.value = 'balanced';
right.value = 'ultra';

const resolution = (s) => s.replace('x', ' × ');
const measurements = [
  ['Scene pixels', r => resolution(r.renderer.mode.size)],
  ['Canvas pixels', r => r.renderer.size.join(' × ')],
  ['Reflection pixels', r => resolution(r.renderer.mode.mirror)],
  ['Moving GPU', r => r.moving?.gpu ? r.moving.gpu.median.toFixed(2) + ' ms' : 'Unavailable'],
  ['Frame interval', r => r.moving?.frames.median.toFixed(2) + ' ms'],
  ['95th percentile', r => r.moving?.frames.p95.toFixed(2) + ' ms'],
  ['Batch GPU', r => r.gpuMs == null ? 'Unavailable' : r.gpuMs.toFixed(2) + ' ms'],
  ['Batch frame', r => r.frameMs.toFixed(2) + ' ms'],
  ['Room assets', r => (r.renderer.bytes / 1e6).toFixed(1) + ' MB'],
  ['Light variation', r => r.rms.toFixed(2)],
  ['Slow turns', r => r.turns?.slow.rms.toFixed(2)],
  ['Fast turns', r => r.turns?.fast.rms.toFixed(2)],
  ['360° variation', r => r.rotation?.rms.toFixed(2)],
  ['360° jumps', r => r.rotation?.spikePixels.toLocaleString('en-US')],
];

function display() {
  const pair = [left.value, right.value];
  const views = pair.map((choice, i) => {
    const id = room.value + '-' + choice, label = labels[choice], detail = $('#details').children[i];
    const image = i ? $('#after') : $('#before');
    image.src = detail.querySelector('img').src = id + '.png';
    image.alt = names[room.value] + ' · ' + label;
    detail.querySelector('span').textContent = label;
    $('thead tr').cells[i + 1].textContent = label;
    return data[id];
  });
  $('#rotation-note').hidden = !views.some(v => v.rotation);
  const rows = $('tbody');
  rows.replaceChildren();
  for (const [name, get] of measurements) {
    const values = views.map(get);
    if (values.every((v) => v == null)) continue;
    const row = rows.insertRow(), label = document.createElement('th');
    label.scope = 'row';
    label.textContent = name;
    row.append(label);
    for (const value of values) row.insertCell().textContent = value ?? '—';
  }
  const { adapter, viewport, size, deviceScaleFactor } = views[0].renderer;
  $('#images').classList.toggle('portrait', (viewport ?? size)[0] < (viewport ?? size)[1]);
  $('#hardware').textContent = (viewport ?? size).join(' × ') + ' at ' + (deviceScaleFactor ?? 1) + '× · ' + (adapter ?? 'Graphics adapter unavailable');
  position();
}

let y = 50;
function position() {
  const x = split.valueAsNumber / 10;
  $('main').style.setProperty('--cut', x + '%');
  $('main').style.setProperty('--row', y + '%');
  const crop = $('#details div'), image = crop.querySelector('img');
  const bound = (value, span, full) => {
    const margin = full ? 50 * span / full : 0;
    return Math.max(margin, Math.min(100 - margin, value)) + '%';
  };
  $('main').style.setProperty('--detail-x', bound(x, crop.clientWidth, image.clientWidth));
  $('main').style.setProperty('--detail-y', bound(y, crop.clientHeight, image.clientHeight));
  split.setAttribute('aria-valuetext', Math.round(x) + '% ' + labels[left.value] + ', ' + Math.round(100 - x) + '% ' + labels[right.value]);
}
function point(e) {
  const rect = split.getBoundingClientRect();
  split.valueAsNumber = 1000 * (e.clientX - rect.left) / rect.width;
  y = Math.max(0, Math.min(100, 100 * (e.clientY - rect.top) / rect.height));
  position();
}
images.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button) return;
  e.preventDefault();
  images.setPointerCapture(e.pointerId);
  split.focus({ preventScroll: true });
  point(e);
});
images.addEventListener('pointermove', (e) => { if (images.hasPointerCapture(e.pointerId)) point(e); });
split.addEventListener('input', position);
split.addEventListener('keydown', (e) => {
  if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const step = e.shiftKey ? 10 : 1;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') y = Math.max(0, Math.min(100, y + (e.key === 'ArrowDown' ? step : -step)));
  else split.valueAsNumber += e.key === 'ArrowLeft' ? -step * 10 : step * 10;
  position();
});
room.addEventListener('change', display);
let choices = [left.value, right.value];
for (const [index, select] of [left, right].entries()) select.addEventListener('change', () => {
  if (left.value === right.value) [right, left][index].value = choices[index];
  choices = [left.value, right.value];
  display();
});
$('#swap').addEventListener('click', () => {
  choices = [right.value, left.value];
  [left.value, right.value] = choices;
  display();
});
window.addEventListener('resize', position);
$('#details img').addEventListener('load', position);
display();
