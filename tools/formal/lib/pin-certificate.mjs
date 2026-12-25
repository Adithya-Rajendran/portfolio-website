// Reconcile the projected positions with a captured browser layout and derive the exact margin theorem.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Theory,eq,op,and,implies } from './logic.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const measurement=new URL('./label-measurement.json',import.meta.url);
export const capture=()=>JSON.parse(readFileSync(measurement));
export function inspector(data,pages,inputs,picture,simulation){
  const {channel,browser,viewport,measurements:m}=data;
  assert.equal(data.html,pages.html['/station/'].digest);
  assert.equal(data.compressed,pages.assets['public/station/arcadia.glb.gz']);
  assert.equal(data.model,pages.assets['public/station/arcadia.glb']);
  assert.equal(Object.keys(data.inputs).length,21);
  for(const [path,sha] of Object.entries(data.inputs))assert.equal(digest(inputs(path)),sha,path);
  assert.equal(digest(picture),data.screenshot);
  assert.equal(picture.toString('ascii',1,4),'PNG');
  assert.deepEqual([picture.readUInt32BE(16),picture.readUInt32BE(20),m.dpr],[320,568,1]);
  assert.deepEqual(viewport,{width:320,height:568});
  assert.deepEqual(m.fonts,[['Space Grotesk','loaded'],['IBM Plex Mono','loaded']]);
  assert(m.width===320&&Math.round(m.height)===326);
  assert.equal(simulation.initial.anchors,6);assert.equal(simulation.initial.angle,0);
  assert.deepEqual(m.pins.map(({id,x,y})=>({id,x,y})),simulation.initial.values);
  assert.equal(m.pins.length,6);
  for(const p of m.pins){
    assert.equal(p.minimum,'48px');assert.equal(p.padding,'15px');
    assert.equal(p.h,44);assert.equal(p.gap,p.x-p.w/2);assert(p.w>48);
    assert(Math.min(p.x-24,m.width-p.x-24,p.y-22,m.height-p.y-22)>=7);
  }
  const pin=m.pins.find(p=>p.id==='A02');
  assert.equal(pin.x,31);assert.equal(pin.w,53.609375);assert.equal(pin.gap,4.1953125);
  const t=new Theory('pin-width','Measured label width and the actual margin on a narrow screen','QF_LRA');
  const size=t.real('actualWidth'),min=t.real('styleMinimum'),x=t.real('center');
  const minus=(a,b)=>op('-',a,b),le=(a,b)=>op('<=',a,b),half=a=>op('/',a,'2.0');
  const target='7.0',gap=t.real('actualMargin',minus(x,half(size))),plan=t.real('layoutMargin',minus(x,half(min)));
  const extra=t.real('excess',minus(size,min));
  t.assume(op('<','0.0',min),le(min,size),le(target,plan));
  t.prove('The lost margin is exactly half the width in excess of the CSS minimum',
    eq(minus(plan,gap),half(extra)));
  t.prove('The actual margin is at least seven exactly when the spare planned margin covers half the excess',
    eq(le(target,gap),le(half(extra),minus(plan,target))));
  t.prove('On the leftmost permitted center any width excess violates the target',
    implies(and(eq(plan,target),op('<',min,size)),op('<',gap,target)));
  const observed=and(eq(min,parseFloat(pin.minimum).toFixed(1)),eq(size,String(pin.w)),eq(x,pin.x.toFixed(1)));
  t.prove('The captured A02 center and width yield the measured left edge',
    implies(observed,and(eq(plan,target),eq(gap,String(pin.gap)))));
  t.goal('The 320-pixel inspector satisfies the computed layout rule while the rendered A02 margin is below seven',
    and(observed,le(target,plan),op('<',gap,target)),'sat','defect');
  t.facts={channel,browser,viewport,stage:[m.width,m.height],pin,simulation,screenshot:data.screenshot};
  return t;
}
