// Execute the station calculator against its own generated HTML, including every input listener.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { fn,fragment,local } from './source.mjs';
import { stationDocument } from './station-document.mjs';

export const stationMain='src/station/main.ts';
export const declaration=(root,key)=>local(root,key).parent.parent;
export function runControls(source){
  const api=stationDocument(source);
  const {byId:e,document}=api;
  const ui=source.tree(stationMain),figures=source.tree('src/station/figures.ts');
  const systems=e('systems'),reset=e('reset-model');
  const inputs=systems.querySelectorAll('[data-enable]');
  const settings=inputs.map(n=>[n.id,n.getAttribute('type'),n.getAttribute('min'),n.getAttribute('max'),
    n.getAttribute('step'),n.defaultValue]);
  const [rpm,extra,sink,wing,panel]=inputs;
  assert(inputs.every(n=>n.disabled&&n.tag==='input'&&!n.checked));
  assert(reset.hidden);
  const rows=['power','battery','heat'].map(k=>{
    const row=e('capacity-'+k);
    assert.equal(row.querySelectorAll('dd').length,2);
    assert.equal(row.querySelectorAll('span').length,1);
    return [row,row.querySelector('dd'),row.querySelector('span')];
  });
  const spinState=()=>[rpm.value,e('read-rpm').textContent,rpm.getAttribute('aria-valuetext'),
    ...['floor','head','speed','coriolis'].map(id=>e(id).textContent),e('plumb').getAttribute('d'),e('point').getAttribute('cx'),e('point').getAttribute('cy')];
  const powerState=()=>[extra.value,sink.value,wing.checked,panel.checked,e('read-extra').textContent,
    extra.getAttribute('aria-valuetext'),e('read-sink').textContent,sink.getAttribute('aria-valuetext'),
    e('assessment').textContent,e('assessment').classes.has('deficit'),
    ...rows.flatMap(([row,words,bar])=>[words.textContent,bar.style.width,row.classes.has('deficit')])];
  const initial={spin:spinState(),power:powerState()};
  const parts=[...figures.statements,declaration(ui,'el'),declaration(ui,'input'),fn(ui,'instruments')];
  const {instruments}=fragment(parts,['instruments'],{document});
  instruments();
  const normal={spin:spinState(),power:powerState()};
  assert(inputs.every(n=>!n.disabled&&n.events.get('input').length===1));
  assert(!reset.hidden);
  const handler=n=>n.events.get('input')[0].fn;
  assert.notEqual(handler(rpm),handler(extra));
  for(const n of [sink,wing,panel])assert.equal(handler(n),handler(extra));
  const spin=[],power=[];
  for(let i=0;i<=60;i++){
    rpm.value=String(i/20);
    rpm.emit('input');spin.push(spinState());
    assert.deepEqual(powerState(),normal.power);
  }
  let current=spinState();
  for(let i=0;i<=750;i+=5)for(let k=210;k<=290;k++)for(const w of [false,true])for(const p of [false,true]){
    extra.value=String(i);sink.value=String(k);wing.checked=w;panel.checked=p;
    inputs[1+(power.length%4)].emit('input');
    power.push(powerState());
    if(power.length%503===0)assert.deepEqual(spinState(),current);
  }
  assert.deepEqual(spinState(),current);
  reset.emit('click');
  assert.deepEqual(spinState(),normal.spin);assert.deepEqual(powerState(),normal.power);
  return gzipSync(JSON.stringify({settings,initial,normal,spin,power}));
}
