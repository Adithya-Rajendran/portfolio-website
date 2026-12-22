// Saved quality modes, finite cache leases, storage failure and four-place rounding.
import assert from 'node:assert/strict';
import { ts, fn, local, fragment } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, not, implies, op, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { outcome } from '../lib/control.mjs';
import { stationFile } from './handoff.mjs';

export const governorFile='src/engine/governor.ts';
const le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b);
const value=(node,name)=>local(node,name).initializer;
const init=(root,key)=>local(root,key).parent.parent;
const review='Plain JSON values, ordinary properties and exact comparisons. The browser storage calls and parsing may throw. Dates are safe integer milliseconds with exact differences. Tags represent the observed strict type checks.';
const week=604800000;
function shared(t,read){
  const storage=t.bool('hasStorage'),method=t.bool('hasMethod'),room=t.bool('nonempty'),string=t.bool('stringId');
  const isNum=t.bool('numericScale'),finite=t.bool('finiteScale'),scale=t.real('scale'),min=t.real('minimum'),max=t.real('maximum'),tier=t.int('tier');
  const field=read?'scale':'mode.scale';
  t.assume(between(tier,0,2),le(min,max));
  const env={storage:flag(storage),roomId:flag(room),"typeof roomId !== 'string'":flag(not(string)),
    ["typeof storage."+(read?'get':'set')+"Item !== 'function'"]:flag(not(method)),['typeof '+field+" !== 'number'"]:flag(not(isNum)),
    ['Number.isFinite('+field+')']:flag(finite),min:real(min),max:real(max),[field]:real(scale)};
  return {env,tier,scale,min,max,ok:and(storage,room,string,method),valid:and(isNum,finite,le(tier,1))};
}

export function readPolicy(source){
  const t=new Theory('mode-read','Restoring a saved quality mode and expiring its leases','QF_LIRA');
  const tree=source.tree(governorFile),node=fn(tree,'loadRoomMode');
  const {env,tier,scale,min,max,ok,valid}=shared(t,true);
  const get=t.bool('readFailed'),parse=t.bool('parseFailed'),raw=t.bool('raw'),data=t.bool('data'),object=t.bool('object');
  const version=t.bool('hasVersion'),v=t.int('version'),held=t.bool('heldTag'),off=t.bool('disabledFx');
  const hm=t.bool('heldTimeValid'),fm=t.bool('effectTimeValid'),at=t.int('savedAt'),fxAt=t.int('disabledAt'),now=t.int('now');
  const bake=t.int('requestedBake'),stored=t.int('storedBake');
  const lifetime=lower(value(tree,'HELD_MS'),{}).code;
  const lease=d=>and(le(d,now),le(op('-',now,d),week));
  t.assume(...[now,at,fxAt].map(n=>between(n,0,9007199254740991)),between(bake,0,2),between(stored,0,2));
  Object.assign(env,{raw:flag(raw),data:flag(data),"typeof data !== 'object'":flag(not(object)),"'v' in data":flag(version),
    'data.v':num(v),tier:num(tier),"'held' in data":flag(held),'data.held':flag(held),
    "typeof at === 'number'":flag(hm),'Number.isFinite(at)':flag(hm),at:num(at),now:num(now),HELD_MS:num(lifetime),
    bake:num(bake),undefined:num(0),"'bake' in data":flag(ne(stored,0)),'data.bake':num(stored),
    "'fx' in data":flag(off),'data.fx':flag(not(off)),"typeof fxAt === 'number'":flag(fm),'Number.isFinite(fxAt)':flag(fm),fxAt:num(fxAt)});
  const keep=value(node,'held'),fx=value(node,'fxOff');
  const gate=t.bool('retain',predicate(keep,env)),disable=t.bool('disable',predicate(fx,env));
  const f=guarded(t,source,node,'loadRoomMode',env,
    'invalid read empty parse wrongVersion fields tier number range hold fxTime fxOff effects result caught','d7ca6eac55b103d919fc6effeecb7a98155f16b95db36ff5779caf4687471ed4',review,
    {holes:[keep,fx],step(key,f,n,pc){
      if(key==='read')return f.mayThrow(n,pc,get,'read rejection');
      if(key==='parse')return f.mayThrow(n,pc,parse,'invalid JSON');
    }});
  const format=and(raw,not(parse),data,object,version,eq(v,1));
  const usable=and(ok,not(get),format,valid,between(scale,min,max));
  t.prove('Only nonempty string keys can be read. Storage and parse failures return null without escaping',
    and(eq(f.did('read'),ok),eq(f.did('caught'),and(ok,or(get,and(not(get),raw,parse)))),not(f.result.fail),f.result.ret));
  t.prove('A restored mode always has version one, a valid tier and finite in-range scale. Every such readable mode is returned',
    and(eq(f.did('result'),usable),occurred(f,'hold fxTime fxOff effects',usable)));
  const kept=and(held,hm,lease(at),or(eq(bake,0),eq(stored,bake)));
  t.prove('A held tier requires a compatible bake and a nonfuture timestamp no older than seven days',
    and(eq(lifetime,week),eq(and(f.did('result'),gate),and(usable,kept))));
  t.prove('Disabled effects survive only on a retained mode with a separately current timestamp',
    eq(and(f.did('result'),gate,disable),and(usable,kept,off,fm,lease(fxAt))));
  t.cover('Both leases may survive at their inclusive seven-day boundary',and(f.did('result'),gate,disable,eq(at,fxAt),eq(op('-',now,at),week)));
  t.cover('An expired mode may supply a scale without its held tier',and(f.did('result'),not(gate),held,hm,eq(op('-',now,at),week+1)));
  return t;
}

export function writePolicy(source){
  const t=new Theory('mode-write','Storage validation, bounded scale and effect metadata','QF_LIRA');
  const tree=source.tree(governorFile),node=fn(tree,'saveRoomMode'),clamp=value(tree,'clamp');
  const {env,tier,scale,min,max,ok,valid}=shared(t,false);
  const mode=t.bool('hasMode'),fail=t.bool('writeOrSerializationFailed'),tag=t.bool('held'),at=t.bool('finiteTime');
  const fx=t.bool('effectsDisabled'),fxTime=t.bool('finiteEffectTime');
  Object.assign(env,{mode:flag(mode),'mode.tier':num(tier),null:num(2),'mode.held':flag(tag),'Number.isFinite(mode.at)':flag(at),
    'mode.fx':flag(not(fx)),"typeof mode.fxAt === 'number'":flag(fxTime),'Number.isFinite(mode.fxAt)':flag(fxTime)});
  const choice=value(node,'tier'),keep=value(node,'held').condition,saveFx=value(node,'fx').condition;
  env.tier=lower(choice,env);
  const saved=t.bool('saveHeld',predicate(keep,env));
  const disable=t.bool('saveDisabled',predicate(saveFx,{...env,"'held' in held":flag(saved)}));
  const f=guarded(t,source,node,'saveRoomMode',env,'invalid tag rejected round hold fx persist yes no','671b1b91d2f3c998b5056de1cd373e5a2045e9be9b82279c26d0b039b9b8f27c',review,
    {holes:[choice,keep,saveFx],step(key,f,n,pc){if(key==='persist')return f.mayThrow(n,pc,fail,'write denial');}});
  const accepted=and(ok,valid,mode);
  t.prove('Saving accepts exactly a valid key, writable interface, supplied mode, binary tier and finite scale',
    and(eq(f.did('persist'),accepted),occurred(f,'round hold fx',accepted),eq(f.did('yes'),and(accepted,not(fail)))));
  t.prove('Serialization and storage failures return false without a second write',
    and(eq(f.did('no'),and(accepted,fail)),f.once('persist'),f.result.ret,not(f.result.fail)));
  t.prove('Saved disable metadata requires a held mode and two finite timestamps',
    and(eq(saved,and(tag,at)),eq(disable,and(tag,at,fx,fxTime))));
  const out=lower(clamp.body,{lo:real(min),hi:real(max),v:real(scale)}).code;
  t.prove('Clamping preserves an in-range scale and never escapes the configured endpoints',
    and(between(out,min,max),eq(eq(out,scale),between(scale,min,max))));
  source.account(t,clamp,'clamp','body',{notes:'Finite real inputs and ordered bounds, including equal endpoints.'});
  return t;
}

function quantized(source){
  const t=new Theory('mode-precision','Preserving representable quality bounds during storage','QF_LIRA');
  const tree=source.tree(governorFile),node=fn(tree,'saveRoomMode');
  assert.equal(value(node,'scale').getText(),'Math.round(clamp(mode.scale, min, max) * 10000) / 10000');
  const l=t.int('minRelativeToRounded'),h=t.int('maxRelativeToRounded'),offset=t.real('clippedRelativeToRounded');
  const unit=t.int('integerOffset');
  const cast=n=>op('to_real',n);
  t.assume(between(offset,cast(l),cast(h)),le('(- 0.5)',offset),lt(offset,'0.5'));
  t.prove('Nearest four-place rounding cannot cross an aligned endpoint, even when the two bounds coincide',
    and(between(0,l,h),implies(eq(l,h),eq(l,0))));
  t.prove('Saving a representable in-range value is idempotent',implies(eq(offset,cast(unit)),eq(unit,0)));
  t.cover('A half-unit tie rounds upward',eq(offset,'(- 0.5)'));
  t.facts={units:10000,origin:'Subtract the integer rounded result from the clipped input and both integer bounds in storage units. The clip bound is proved in mode-write.'};
  return t;
}

function browserStorage(source){
  const t=new Theory('mode-host','Local storage availability and key creation');
  const safe=value(source.tree(stationFile),'safeStorage'),key=fn(source.tree(governorFile),'storageKey');
  const failed=t.bool('hostDenial');
  const f=guarded(t,source,safe,'safeStorage',{},'access fallback',
        '80b6beb23badc5aaf8492ba1e74f66555840c9e61a3ef67cf8a1bf76aec0db2f',
    'The storage getter may throw. A successful lookup can still return an unavailable storage object.',{step(k,_f,_n,pc){
      if(k==='access')return outcome('false',and(pc,not(failed)),and(pc,failed));
    }});
  t.prove('An exception from the local storage getter is converted into the null fallback',and(eq(f.did('fallback'),failed),f.result.ret,not(f.result.fail)));
  const prefix=local(source.tree(governorFile),'STORAGE_PREFIX');
  assert.equal(prefix.initializer.text,'arcadia:gov:v1:');
  assert.equal(key.body.statements.length,1);
  const expression=key.body.statements[0].expression;
  assert(ts.isTemplateExpression(expression));
  assert.deepEqual(expression.templateSpans.map(s=>[s.expression.getText(),s.literal.text]),[['STORAGE_PREFIX',''],['roomId','']]);
  assert.equal(expression.head.text,'');
  source.account(t,key,'storageKey','shape',{notes:'Concatenates a constant namespace and the full room identifier.'});
  return t;
}

export function modeStorage(source){
  const a=readPolicy(source),b=writePolicy(source);
  const tree=source.tree(governorFile);
  const {loadRoomMode:load,saveRoomMode:save,storageKey:key}=fragment([init(tree,'STORAGE_PREFIX'),init(tree,'HELD_MS'),
    init(tree,'clamp'),fn(tree,'storageKey'),fn(tree,'loadRoomMode'),fn(tree,'saveRoomMode')],['loadRoomMode','saveRoomMode','storageKey']);
  const now=week*3;
  let roundTrips=0;
  for(const tier of [0,1])for(const scale of [0,.4999,.65435,.7975,1,1.002])for(const held of [false,true])for(const fx of [false,true])
    for(const at of [-1,0,week,week+1])for(const fxAt of [-1,0,week,week+1])for(const bake of [undefined,'a','b']){
      let json;
      const storage={setItem(k,v){assert.equal(k,key('projects'));json=v;},getItem(k){assert.equal(k,key('projects'));return json;}};
      const mode={held,tier,scale,fx,at:now-at,fxAt:now-fxAt,fxHeld:true,bake:'a'};
      assert(save(storage,'projects',mode));
      const got=load(storage,'projects',{now,bake});
      const keep=held&&at>=0&&at<=week&&bake!=='b';
      assert.equal(got.tier,keep?tier:0);
      assert.equal(!!got.held,keep);assert.equal(got.fx===false,keep&&!fx&&fxAt>=0&&fxAt<=week);
      assert(got.scale>=.5&&got.scale<=1);
      roundTrips++;
    }
  const denied=()=>{throw new Error('denied');};
  assert.equal(save({setItem:denied},'about',{scale:.6,tier:1}),false);
  for(const getItem of [denied,()=>'{',()=>'{}',()=>null,()=>JSON.stringify({v:1,tier:3,scale:1})])assert.equal(load({getItem},'about'),null);
  let endpoints=0;
  for(let i=0;i<=20000;i++){
    const edge=i/10000,opts={min:edge,max:edge,now};
    let json;
    const storage={getItem:()=>json,setItem:(k,v)=>{json=v;}};
    for(const input of [edge,-1,3]){
      assert(save(storage,'about',{tier:0,scale:input},opts));
      assert.equal(load(storage,'about',opts).scale,edge);
      endpoints++;
    }
  }
  a.facts={roundTrips,endpoints};
  return [a,b,quantized(source),browserStorage(source)];
}
