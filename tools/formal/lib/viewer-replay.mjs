// Register, model parts, pins, zoom buttons, easing samples and overview distances checked against the shipped station data.
import assert from 'node:assert/strict';
import { Vector3, MathUtils } from 'three';
import { fn, local, fragment } from './source.mjs';
import { stationDocument } from './station-document.mjs';

const orbitFile='src/station/orbit.ts';
export function viewerReplay(source){
  const file=source.tree(orbitFile),scope=fn(file,'orbit');
  const {byId,document}=stationDocument(source);
  const assembly=byId('assembly'),options=assembly.options,values=options.map(o=>o.value);
  assert.equal(values[0],'');
  assert.equal(new Set(values).size,values.length);
  for(const o of options)assert(o.dataset.title&&o.dataset.story&&o.dataset.code);
  const raw=source.asset('public/station/arcadia.glb');
  const json=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
  const names=json.scenes[json.scene??0].nodes.map(n=>json.nodes[n].name);
  assert.deepEqual([...names].sort(),values.slice(1).sort());
  const rooms=options.filter(o=>o.dataset.angle!==undefined).map(o=>o.value);
  const pins=document.querySelectorAll('[data-pin]');
  assert.deepEqual(pins.map(p=>p.dataset.pin).sort(),[...rooms].sort());
  for(const pin of pins){
    const leaders=document.querySelectorAll('[data-leader="'+pin.dataset.pin+'"]');
    assert.equal(leaders.length,1);
    assert(leaders[0].querySelectorAll('path').length>=1);
    assert(pin.hidden);
  }
  const groups=local(scope,'groups').initializer.arguments[0];
  const rules=['direction','offset'].map(k=>local(groups,k).parent.parent);
  const kinds={room:0,hub:0,rim:0,utility:0},offsets={};
  for(const id of names){
    const {direction,offset}=fragment(rules,['direction','offset'],{id});
    assert([-1,0,1].includes(direction)&&Math.abs(offset)<=256&&Math.sign(offset)===Math.sign(direction||offset));
    offsets[id]=offset;
    kinds[rooms.includes(id)?'room':id.endsWith('00')?'hub':id.includes('R')?'rim':'utility']++;
  }
  assert(Number(assembly.dataset.rpm)>0&&Number(assembly.dataset.radius)>0);
  const zooms=document.querySelectorAll('[data-distance]').map(b=>[b.getAttribute('aria-label'),1.25**Number(b.dataset.distance)]);
  assert.deepEqual(zooms,[['Zoom out',1.25],['Zoom in',0.8]]);
  const pressed=['[data-spin]','[data-pins]','[data-explode]'].map(q=>document.querySelectorAll(q)[0].getAttribute('aria-pressed'));
  assert.deepEqual(pressed,['false','true','false']);
  let samples=0;
  for(let x=-20;x<=800;x+=.5){
    const w=x/760,model=x<=0?0:x>=760?1:w*w*w*(w*(w*6-15)+10);
    assert.equal(MathUtils.smootherstep(x,0,760),model);
    samples++;
  }
  const declaration=k=>local(file,k).parent.parent;
  const {orbitView}=fragment(['home','view','orbitView'].map(declaration),['orbitView'],{Vector3});
  const distances=[0,.25,.5,.75,1].map(s=>{
    const view=orbitView(s);
    assert.equal(view.target.length(),0);
    return view.camera.length();
  });
  distances.forEach((d,i)=>assert(Math.abs(d-(1330+150*i))<1e-9));
  return {options:values.length,parts:names.length,rooms:rooms.length,kinds,offsets,easingSamples:samples,overviewDistances:distances};
}
