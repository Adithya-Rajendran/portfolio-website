// App state: the Station values as Solid accessors, the clock of the live values, the Station context, and the hint of
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { ts, fn, all, local, fragment } from '../lib/source.mjs';
import { Theory, op, and, or, not, eq, ne, implies, ite, between } from '../lib/logic.mjs';
import { createView, text, observe, browserSolid as solid } from '../lib/ui-components.mjs';
import { bool, when, pinImports, shielded, component } from '../lib/ovl-kit.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { furnishedRooms } from '../lib/catalog.mjs';
import { makePicks } from '../lib/pick-room-replay.mjs';
import { machine, solidHosts, scopeOf, host, object, list, Bool, Int, Any, UNDEFINED, MISSING, truthy, choose, iff, either,
  isBoolean, isString, codeOf, clean, count, effects, only } from '../lib/sta-exec.mjs';
import { limited, recording, clockwork, inputs, plain, below, textOf, selector, rules, domBuild, specs, synchronous, excerpt } from '../lib/sta-replay.mjs';

export const stateFiles={station:'src/app/state/station.ts',hint:'src/app/components/Hint.tsx'};
const files={...stateFiles,types:'src/engine/types.ts',readable:'src/engine/readable.ts',page:'src/app/state/page.ts',main:'src/app/main.tsx',
  hud:'src/app/components/Hud.tsx',facts:'src/app/components/Facts.tsx',marks:'src/app/components/marks.ts',points:'src/app/components/points.ts',
  stationTest:'src/app/state/station.test.tsx',hudTest:'src/app/components/Hud.test.tsx',engine:'src/engine/station.ts',
  directoryCss:'src/styles/directory.css',hudCss:'src/styles/hud.css',lobby:'src/app/shell/lobby.ts'};

const BODY='lib/sta-exec.mjs interprets the parameters and every statement and expression of the body, and a construct that it does not know makes the claims on this function false. ';
const SETTLED='Solid contract, shown by the replays: the callback of onSettled runs at the first flush after the mount, and the function that it returns runs once when the owner is disposed. ';
const SIGNAL='Solid contract, shown by the replays: a write keeps the held value when the comparator of the signal finds the two equal and holds the new value otherwise, and readers see it after the flush. ';
const RUN='Replays run the pinned TypeScript and the Solid 2.0.3 compiler output in a VM with the kit browser build of solid-js. ';

const select=(k,values,rest='(- 1)')=>values.reduceRight((r,v,i)=>ite(eq(k,i),v,r),rest);
const fold=(out,name,start,next)=>effects(out,name).reduce((v,e)=>either(e.pc,next(e,v),v),start);
const closure=v=>v?.sort==='Function'?v:undefined;
const run=(M,f,name,args,options)=>M.run(closure(f)?.node,name,closure(f)?.env,args,options);
const keys=v=>v?.sort==='Record'?Object.keys(v.fields).join(' '):'';
const field=(v,k)=>v?.sort==='Record'?v.fields[k]:undefined;
const plainJson=x=>JSON.parse(JSON.stringify(x));
const changes=values=>values.filter((v,i)=>i===0||!Object.is(v,values[i-1]));

export function staFollow(source){
  const tree=source.tree(files.station),t=new Theory('sta-follow','A followed value is the value of its readable from the creation to the disposal');
  const M=machine(t,source),S=solidHosts(M);
  const imports=pinImports(source,tree,'Station state imports','c015207f9bfa8c97c049019bf0d92cb01e3dad5a50243abc51e2ba03255a7f96');
  const [created,settled,held,next,x,y]=['valueAtCreation','valueAtSettling','heldValue','publishedValue','someValue','otherValue'].map(n=>t.int(n));
  t.assume(...[created,settled,held,next,x,y].map(v=>op('<=',1,v)));
  let present=created;
  const off=host('unsubscribe',()=>UNDEFINED);
  const readable=object('readable',{get:host('get',(args,g)=>{M.emit('get',g,{args});return Any(present);}),
    subscribe:host('subscribe',(args,g)=>{M.emit('subscribe',g,{args});return off;})},{open:true});
  const same=host('Object.is',([a,b])=>a?.sort==='Any'&&b?.sort==='Any'?Bool(eq(a.code,b.code)):MISSING);
  const env=scopeOf(S.env,{Object:object('Object',{is:same},{open:true})}),box=v=>({sort:'Record',fields:{value:Any(v)}});
  const values='A value is any JavaScript value, given by the code of its SameValue class, so NaN has one code and the two zeros have two. Object.is compares the codes and === follows its own rules for NaN and the zeros. ';
  const readableNote='The source is a Readable: get gives the current value, and subscribe calls the function with each later value until the function that it gives back is called (theories same and observable of proofs/observable.mjs for store and polled). ';

  const f=M.run(fn(tree,'follow'),'follow',env,[readable],{digest:'abc95cd332d0dd6e3172bc8ff979c67d0084c8e60ca74dbdc691f260667957a6',label:'Function follow',
    notes:BODY+values+readableNote+'createSignal, onSettled and the readable are host functions. The value is stored inside a box, so Solid never takes a published function for an updater or a computation. The four callbacks are accounted separately.'});
  const signal=S.signals[0],[first,options]=signal?.args??[],comparator=field(options,'equals');
  t.prove('The creation reads the source once, holds that value in a box under a comparator and only plans the subscription',
    and(clean(f),only(f,'get','createSignal','onSettled'),eq(count(f,'get'),1),eq(count(f,'createSignal'),1),eq(count(f,'onSettled'),1),
      bool(S.signals.length===1&&signal.args.length===2&&keys(first)==='value'&&keys(options)==='equals'&&!!closure(comparator)),eq(codeOf(field(first,'value')),created)));

  const e=run(M,comparator,'follow.equals',[box(x),box(y)],{notes:BODY+values+'Solid calls the comparator with the held box and the new box. Both hold any value.'});
  t.prove('The comparator finds two boxes equal exactly when they hold the same value, so NaN equals NaN and the two zeros differ',
    and(clean(e),isBoolean(e.value),iff(truthyOr(e.value),eq(x,y))));
  const write=(from,to)=>{
    const seen=M.probe(()=>M.apply(comparator,[box(from),box(to)],'true'));
    return either(truthyOr(seen.value),from,to);
  };
  const stores=(out,from)=>fold(out,'write',from,(w,v)=>w.signal===signal&&w.args.length===1&&keys(w.args[0])==='value'?write(v,codeOf(field(w.args[0],'value'))):'(- 1)');

  present=settled;
  const s=run(M,effects(f,'onSettled')[0]?.args[0],'follow.settled',[],{notes:BODY+SETTLED+SIGNAL+values+readableNote+'The callback is one synchronous step, so nothing is published between its read and its subscription.'});
  t.prove('Settling subscribes exactly once and leaves the value that the source has then, whatever the source had at the creation',
    and(clean(s),only(s,'get','write','subscribe'),eq(count(s,'subscribe'),1),eq(stores(s,created),settled)));
  t.prove('Settling gives Solid the function that ends this subscription',and(clean(s),bool(s.value===off)));
  const subscriber=effects(s,'subscribe')[0];
  const p=run(M,subscriber?.args[0],'follow.subscriber',[Any(next)],{notes:BODY+SIGNAL+values+'The readable calls it with each published value. Its result, the result of the setter, is ignored.'});
  if(signal)signal.value=box(held);
  const a=run(M,f.value,'follow.accessor',[],{notes:BODY+values+'The accessor opens the box that the signal holds, which has the shape of the first claim and of every write.'});
  const shown=code=>{
    if(signal)signal.value=box(code);
    return codeOf(M.probe(()=>M.apply(f.value,[],'true')).value);
  };
  t.prove('The accessor gives the held value itself',and(clean(a),only(a),eq(codeOf(a.value),held)));
  t.prove('Each published value reaches the accessor as itself, whatever was held before',
    and(clean(p,s),only(p,'write'),bool(subscriber?.args.length===1),eq(shown(stores(p,held)),next)));

  const {checks,facts}=followReplay(source);
  t.prove('Compiled replays give every awkward value itself, in order, through one subscription from the first flush to the disposal',bool(checks.values));
  t.prove('Compiled replays lose no value that is published around the subscription, and a value published after the disposal changes nothing',bool(checks.races));
  t.prove('Compiled replays follow the real store and the real polled value, and several followers of one source end apart',bool(checks.readables));
  t.prove('The three site tests of follow pass on the compiled module',bool(checks.specs));
  t.facts={imports,...facts};
  return t;
}
function truthyOr(v){try{return truthy(v);}catch{return 'false';}}

function followReplay(source){
  const view=createView(source),{follow}=view.load(files.station),{store,polled}=view.load(files.readable),errors=[],checks={};
  const called=[],f=()=>{called.push('called');return 'result of the function';};
  const one={same:'fields'},two={same:'fields'};
  const samples=[f,NaN,-0,0,undefined,null,'','  Padded $& <b>Text</b>  ','padded $& <b>text</b>',one,two,[1],17,false,true,10n,Symbol('sample')];
  const step=g=>shielded(errors,g),flush=()=>step(()=>view.flush());
  const mount=(src,around=g=>g())=>{
    const seen=[],w={seen};
    const m=step(()=>view.mount(()=>{w.value=around(()=>follow(src));solid.createRenderEffect(()=>w.value(),v=>{seen.push(v);});return null;}));
    w.read=()=>step(()=>w.value?.());w.dispose=()=>step(()=>m?.dispose());
    return w;
  };
  const list=(a,b)=>a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  let good=true;
  const want=(...tests)=>{good&&=tests.every(Boolean);};
  for(const a of samples)for(const b of samples){
    if(errors.length)break;
    const src=recording(a),w=mount(src);
    want(Object.is(w.read(),a),list(src.log,['get']));
    src.put(b);flush();
    want(Object.is(w.read(),b),list(src.log,['get','get','subscribe']),src.fns.size===1);
    for(const v of [a,a,b]){step(()=>src.publish(v));flush();want(Object.is(w.read(),v));}
    want(list(w.seen,changes([a,b,a,a,b])));
    w.dispose();
    want(list(src.log,['get','get','subscribe','off']),src.fns.size===0);
    step(()=>src.publish(a));flush();
    want(Object.is(w.read(),b),list(w.seen,changes([a,b,a,a,b])),list(src.log,['get','get','subscribe','off']));
  }
  checks.values=good&&errors.length===0&&called.length===0;
  const facts={values:samples.length,pairs:samples.length**2,log:['get','get','subscribe','off']};

  good=true;
  for(const order of ['before','after','both']){
    const src=recording('first'),w=mount(src,make=>{
      if(order!=='after')solid.onSettled(()=>src.publish('from an earlier callback'));
      const value=make();
      if(order!=='before')solid.onSettled(()=>src.publish('from a later callback'));
      return value;
    });
    flush();flush();
    want(w.read()===src.get(),src.get()===(order==='before'?'from an earlier callback':'from a later callback'),w.seen.at(-1)===src.get(),src.fns.size===1);
    w.dispose();
  }
  {
    const src=recording(1),w=mount(src);
    flush();
    step(()=>{src.publish(2);src.publish(3);});flush();
    want(w.read()===3,list(w.seen,[1,3]));
    step(()=>{src.publish(4);src.publish(3);});flush();
    want(w.read()===3,list(w.seen,[1,3]));
    step(()=>src.publish(5));w.dispose();step(()=>src.publish(6));flush();
    want(src.fns.size===0,!w.seen.includes(6),w.read()!==6);
  }
  {
    const src=recording(1),w=mount(src);
    w.dispose();flush();step(()=>src.publish(2));flush();
    want(list(src.log,['get']),src.fns.size===0,w.read()===1);
  }
  checks.races=good&&errors.length===0;

  good=true;
  {
    const src=store(1),one_=mount(src),two_=mount(src);
    step(()=>src.set(2));flush();want(one_.read()===2,two_.read()===2);
    one_.dispose();step(()=>src.set(3));flush();want(one_.read()===2,two_.read()===3,list(two_.seen,[1,2,3]));
    two_.dispose();step(()=>src.set(4));flush();want(two_.read()===3);
  }
  {
    let now={n:1};
    const src=polled(()=>now,()=>now.n),w=mount(src);
    flush();now={n:2};flush();want(w.read().n===1);
    step(()=>src.poll());flush();want(w.read()===now);
    w.dispose();now={n:3};step(()=>src.poll());flush();want(w.read().n===2);
  }
  checks.readables=good&&errors.length===0;
  const spec=stationSpecs(source).results.slice(0,3);
  checks.specs=spec.length===3&&spec.every(([,failure])=>failure===null);
  return {checks,facts:{...facts,errors,specs:spec.map(([title,failure])=>[title,failure??'passes'])}};
}
const stationSpecs=source=>specs(source,files.stationTest,synchronous(source.read(files.stationTest)));

export function staClock(source){
  const tree=source.tree(files.station),t=new Theory('sta-clock','The clock of the live values ticks on one interval that ends with its owner');
  const M=machine(t,source),S=solidHosts(M),constant=local(tree,'LIVE_MS');
  source.review('Live interval constant',[constant.parent.parent],'f1875f1c7a4ae5394716ff3a4419b6a1808529746b98867925efb9e7d27b978c',[constant.initializer]);
  const [atCreation,atTick,period,timer]=['timeAtCreation','timeAtTick','givenPeriod','intervalId'].map(n=>t.int(n)),given=t.bool('periodGiven');
  t.assume(op('<=',0,atCreation),op('<=',0,atTick));
  let time=atCreation;
  const live=M.probe(()=>M.ev(constant.initializer,scopeOf(),'true')).value,half=codeOf(live);
  const env=scopeOf(S.env,{LIVE_MS:live,Date:object('Date',{now:host('Date.now',(args,g)=>{M.emit('time',g,{args});return Int(time);})},{open:true}),
    setInterval:host('setInterval',(args,g)=>{M.emit('start',g,{args});return Int(timer);}),
    clearInterval:host('clearInterval',(args,g)=>{M.emit('stop',g,{args});return UNDEFINED;})});
  const timers='Date.now() gives the time of the call as a whole number of milliseconds. setInterval(f, ms) calls f once per period until clearInterval gets its id. Throttled background tabs may call it later. ';

  const c=M.run(fn(tree,'clock'),'clock',env,[choose(given,Int(period),UNDEFINED)],{digest:'e44d732660a6cc6b1c33372efe5a4c6ddc240810be41989202dd17f2aaa655a7',label:'Function clock',
    notes:BODY+timers+SETTLED+'The period is a parameter that the function only hands on, so the integer stands for any number; the replay also hands on a fractional number and an object. The default replaces a missing period. The three callbacks are accounted separately.'});
  const signal=S.signals[0];
  t.prove('The clock starts at the time of its creation, gives the accessor of its own signal and only plans the interval',
    and(clean(c),only(c,'time','createSignal','onSettled'),eq(count(c,'time'),1),eq(count(c,'createSignal'),1),eq(count(c,'onSettled'),1),
      bool(S.signals.length===1&&signal.args.length===1&&c.value===signal.get),eq(codeOf(signal?.args[0]),atCreation)));

  const s=run(M,effects(c,'onSettled')[0]?.args[0],'clock.settled',[],{notes:BODY+SETTLED+timers});
  const start=effects(s,'start')[0]?.args??[],tick=start[0];
  t.prove('Settling starts exactly one interval of exactly the given period, or of half a second without one',
    and(clean(s,c),only(s,'start'),eq(count(s,'start'),1),bool(start.length===2&&!!closure(tick)),eq(codeOf(start[1]),ite(given,period,500))));
  time=atTick;
  const k=run(M,tick,'clock.tick',[],{notes:BODY+timers+'The timer calls it without arguments and ignores its result. The signal keeps the default comparison, under which a write of an equal number changes nothing.'});
  t.prove('Each tick shows the time of that tick',and(clean(k),only(k,'time','write'),eq(count(k,'time'),1),eq(count(k,'write'),1),
    eq(fold(k,'write',atCreation,w=>w.signal===signal&&w.args.length===1?codeOf(w.args[0]):'(- 1)'),atTick)));
  const d=run(M,s.value,'clock.cleanup',[],{notes:BODY+SETTLED+timers});
  t.prove('The disposal clears exactly the interval that this clock started',
    and(clean(d,s),only(d,'stop'),eq(count(d,'stop'),1),bool(effects(d,'stop')[0]?.args.length===1),eq(codeOf(effects(d,'stop')[0]?.args[0]),timer)));
  const [now,late,second,after]=['tickTime','tickDelay','secondShown','secondAfter'].map(n=>t.int(n));
  const floor=(q,v)=>and(op('<=',op('*',1000,q),v),op('<',v,op('+',op('*',1000,q),1000)));
  t.assume(op('<=',0,now),between(late,0,500),floor(second,now),floor(after,op('+',now,half,late)));
  t.prove('Without a given period the live text never skips a second, even when a tick comes half a second late',and(op('<',0,half),between(after,second,op('+',second,1))));

  const errors=[],step=g=>shielded(errors,g),odd=Object.freeze({valueOf:()=>250}),rows=[];
  let good=true;
  for(const ms of [undefined,500,1,40,999.5,odd]){
    const w=clockwork(1700),view=createView(source,{globals:w.globals}),{clock,LIVE_MS}=view.load(files.station),flush=()=>step(()=>view.flush()),length=ms===undefined?500:Number(ms);
    let value;
    const m=step(()=>view.mount(()=>{value=ms===undefined?clock():clock(ms);return null;})),read=()=>step(()=>value?.());
    good&&=LIVE_MS===500&&read()===1700&&w.timers.size===0;
    w.now=1705;flush();
    const set=w.log.filter(l=>l[0]==='set');
    good&&=set.length===1&&Object.is(set[0][1],ms===undefined?500:ms)&&set[0][2]===0&&w.timers.size===1&&read()===1700;
    for(let i=1;i<=3;i++){step(()=>w.advance(length));flush();good&&=read()===1705+i*length;}
    step(()=>w.advance(length*.4));flush();good&&=read()===1705+3*length;
    step(()=>m?.dispose());
    good&&=w.timers.size===0&&JSON.stringify(w.log.filter(l=>l[0]==='clear'))==='[["clear",true]]';
    step(()=>w.advance(length*5));flush();good&&=read()===1705+3*length&&w.log.filter(l=>l[0]==='set').length===1;
    rows.push([ms===undefined?'default':typeof ms==='object'?'object':ms,w.log.filter(l=>l==='now').length]);
  }
  {
    const w=clockwork(9),view=createView(source,{globals:w.globals}),{clock}=view.load(files.station);
    const m=step(()=>view.mount(()=>{clock();return null;}));
    step(()=>m?.dispose());step(()=>view.flush());
    good&&=w.timers.size===0&&!w.log.some(l=>l[0]==='set');
  }
  t.prove('Compiled clocks start one interval of the given period after the mount, show each tick and leave no interval behind',bool(good&&errors.length===0));
  t.facts={defaultPeriod:Number(half),periods:rows,errors};
  return t;
}

function members(tree,name,generic){
  const found=tree.statements.find(n=>ts.isInterfaceDeclaration(n)&&n.name.text===name);
  assert(found,'Missing interface '+name);
  return found.members.filter(m=>ts.isPropertySignature(m)&&m.type&&ts.isTypeReferenceNode(m.type)&&m.type.typeName.getText()===generic)
    .map(m=>[m.name.getText(),m.type.typeArguments[0].getText()]);
}
export function staStation(source){
  const tree=source.tree(files.station),types=source.tree(files.types),t=new Theory('sta-station','The state of the Station has one accessor for each of its values and a clock');
  const M=machine(t,source),given=members(types,'Station','Readable'),wanted=members(tree,'StationState','Accessor'),names=given.map(([n])=>n);
  const interfaces=[tree.statements.find(n=>ts.isInterfaceDeclaration(n)&&n.name.text==='StationState')];
  source.record('Station state type',interfaces);
  const station=object('station',Object.fromEntries(names.map((n,i)=>[n,object('station.'+n,{},{open:true,member:i})])),{open:true});
  const env=scopeOf({follow:host('follow',(args,g)=>{M.emit('follow',g,{args});return object('followed',{},{open:true,follows:args[0]?.member});}),
    clock:host('clock',(args,g)=>{M.emit('clock',g,{args});return object('clock',{},{open:true,clock:args.length});})});
  const r=M.run(fn(tree,'stationState'),'stationState',env,[station],{digest:'e70c0094f5627b7a855aa7335e6bc102ac974cfcca44609ad1f6768cf7da9484',label:'Function stationState',
    notes:BODY+'follow and clock are the functions of the same module that sta-follow and sta-clock prove. A Station value is known by its member number, so a crossed pair is a wrong number. The Station type is read from src/engine/types.ts.'});
  const member=t.int('member');
  t.assume(between(member,0,names.length-1));
  t.prove('Each accessor follows the readable of its own name, and each readable is followed once',
    and(clean(r),only(r,'follow','clock'),bool(names.length===10&&effects(r,'follow').every(e=>e.args.length===1)),eq(count(r,'follow'),names.length),
      eq(select(member,names.map(n=>String(field(r.value,n)?.follows??'(- 1)'))),member)));
  t.prove('The state has exactly the members of its type: one accessor for each readable of the Station, of the same type, and the clock now with the default period',
    and(clean(r),bool(JSON.stringify(wanted)===JSON.stringify([...given,['now','number']])&&keys(r.value).split(' ').sort().join()===wanted.map(([n])=>n).sort().join()
      &&field(r.value,'now')?.clock===0),eq(count(r,'clock'),1)));

  const errors=[],step=g=>shielded(errors,g),w=clockwork(0),view=createView(source,{globals:w.globals}),S=view.load(files.station);
  const readables=Object.fromEntries(names.map(n=>[n,recording(n+' at first')])),shown=()=>names.map(n=>step(()=>state?.[n]?.()));
  let state;
  const m=step(()=>view.mount(()=>{state=S.stationState(readables);return null;})),before=shown();
  const early=names.map(n=>readables[n].fns.size);
  step(()=>view.flush());
  const during=names.map(n=>readables[n].fns.size),matrix=names.map(n=>{
    const old=shown();
    step(()=>readables[n].publish(n+' later'));step(()=>view.flush());
    return shown().map((v,j)=>bool(v!==old[j]&&v===n+' later'));
  });
  const intervals=w.log.filter(l=>l[0]==='set');
  step(()=>m?.dispose());
  const published=t.int('publishedMember'),changed=t.int('changedMember');
  t.assume(between(published,0,names.length-1),between(changed,0,names.length-1));
  t.prove('In the compiled module a value published by one readable changes exactly the accessor of the same name',
    iff(select(published,matrix.map(row=>select(changed,row,'false')),'false'),eq(published,changed)));
  t.prove('The compiled state starts with the current values, subscribes to every readable once after the mount, runs one interval, and its disposal ends them all',
    bool(errors.length===0&&before.every((v,i)=>v===names[i]+' at first')&&early.every(n=>n===0)&&during.every(n=>n===1)&&names.every(n=>readables[n].fns.size===0
      &&readables[n].log.join()==='get,get,subscribe,off')&&Object.keys(state??{}).sort().join()===[...names,'now'].sort().join()
      &&JSON.stringify(intervals)==='[["set",500,0]]'&&w.timers.size===0));
  t.facts={members:given,state:wanted,errors};
  return t;
}

function solidBrowser(){
  const file=realpathSync(fileURLToPath(new URL('../node_modules/solid-js/dist/solid.js',import.meta.url))),load=createRequire(file),signals=load.resolve('@solidjs/signals');
  const version=f=>JSON.parse(readFileSync(f,'utf8')).version;
  return {signals:load(signals),versions:[version(join(dirname(file),'..','package.json')),version(join(dirname(signals),'..','..','package.json'))]};
}
const scenarios=['outside any owner','in a root without a provider','inside its provider','inside a nested provider of the same context',
  'inside a provider of the page context only','inside its provider around the page context','inside its provider given undefined','below a memo and a child root inside its provider'];
const expected=[0,0,1,2,0,1,0,1];
function outcomes(own,read,other,signals){
  const outer=Object.freeze({provided:'outer'}),inner=Object.freeze({provided:'inner'});
  const seen=()=>{
    try{const v=read();return v===outer?1:v===inner?2:3;}
    catch(e){return e instanceof signals.ContextNotFoundError?0:4;}
  };
  const provide=(ctx,value,child)=>ctx({value,get children(){return child();}});
  const root=build=>solid.createRoot(dispose=>{
    let out=5;
    const made=build(()=>{out=seen();return null;});
    if(typeof made==='function')made();
    dispose();
    return out;
  });
  const deep=leaf=>provide(own,outer,()=>{solid.createMemo(()=>solid.createRoot(end=>{leaf();end();return 1;}))();return null;});
  return [seen(),root(leaf=>leaf()),root(leaf=>provide(own,outer,leaf)),root(leaf=>provide(own,outer,()=>provide(own,inner,leaf))),
    root(leaf=>provide(other,outer,leaf)),root(leaf=>provide(own,outer,()=>provide(other,inner,leaf))),root(leaf=>provide(own,undefined,leaf)),root(deep)];
}
function mountedPage(source){
  const errors=[],w=clockwork(0),takes=[],loader={remove(){}},view=createView(source,{globals:{...w.globals,document:{getElementById:id=>id==='loader'?loader:null}},modules:{
    'solid-js':limited().module,'@solidjs/web':{Dynamic:component('@solidjs/web','Dynamic'),render(ui,root){
      const m=view.mount(()=>{const body=view.renderer.createElement('body');view.renderer.insert(body,ui());return body;});
      root.push(m.value);
      return m.dispose;
    }},
    ...Object.fromEntries([['components/Bar.tsx','Bar'],['components/Cover.tsx','Cover'],['components/Hud.tsx','Hud'],['components/Picks.tsx','Picks'],['reader/region.tsx','ReaderRegion'],['contact/region.tsx','ContactRegion']]
      .map(([file,name])=>['src/app/'+file,{[name]:()=>{takes.push([name,S.useStation()]);return null;},quietMarks:()=>null}])),
    'src/app/agent/later.ts':{agentLater:()=>()=>{}},
  }});
  const S=view.load(files.station),{store}=view.load(files.readable),main=view.load(files.main);
  const names=members(source.tree(files.types),'Station','Readable').map(([n])=>n),station=Object.fromEntries(names.map(n=>[n,store(n+' at first')])),root=[];
  const demo=()=>{takes.push(['Demo',S.useStation()]);return null;};
  const page=shielded(errors,()=>main.mount(root,{station,page:{},demo,content:{},addresses:{},history:{}}));
  shielded(errors,()=>view.flush());
  const value=takes[0]?.[1],read=()=>names.map(n=>shielded(errors,()=>value?.state?.[n]?.()));
  const before=read();
  shielded(errors,()=>{station.gliding.set('gliding later');view.flush();});
  const after=read();
  shielded(errors,()=>page?.dispose());
  return {errors,takes:takes.map(([n])=>n),same:takes.every(([,v])=>v===value),keys:Object.keys(value??{}).sort().join(' '),station:value?.station===station,
    state:Object.keys(value?.state??{}).sort().join(' '),before:before.every((v,i)=>v===names[i]+' at first'),after:after.every((v,i)=>v===(names[i]==='gliding'?'gliding later':names[i]+' at first')),
    names,timers:w.timers.size};
}
export function staContext(source){
  const tree=source.tree(files.station),t=new Theory('sta-context','useStation gives the Station value of the page');
  const M=machine(t,source),{signals,versions}=solidBrowser(),declared=local(tree,'StationContext'),hook=local(tree,'useStation').initializer;
  source.review('Station context',[declared.parent.parent],'7ecd03cd86a8432728a829b46efc4d8688c0447a7aa08574af7f3ec12615a73b',[declared.initializer]);
  const context=object('StationContext',{},{open:true}),provided=object('the provided value',{},{open:true});
  const h=M.run(hook,'useStation',scopeOf({StationContext:context,useContext:host('useContext',(args,g)=>{M.emit('useContext',g,{args});return provided;})}),[],
    {digest:'ec1ba896119f7ce4431fdbfc896d2f35a916ce737082736fa6578668bbd9e0d9',notes:BODY+'Executed with the kit solid-js '+versions[0]+' browser build and @solidjs/signals '+versions[1]+' (the site lock pins signals 2.0.4) in every listed owner configuration. '+
      'The hook never inspects the provided value, so the frozen sentinels stand for any value. Outcome 0 is ContextNotFoundError, 1 the outer value and 2 the inner value. Lookup from other owner trees is assumed to follow the same rule of the nearest provider.'});
  t.prove('useStation asks Solid for the StationContext and gives its value unchanged',
    and(clean(h),only(h,'useContext'),eq(count(h,'useContext'),1),bool(h.value===provided&&effects(h,'useContext')[0]?.args.length===1&&effects(h,'useContext')[0]?.args[0]===context)));
  const view=createView(source),{StationContext,useStation}=view.load(files.station),{PageContext}=view.load(files.page);
  const seen=outcomes(StationContext,useStation,PageContext,signals),scenario=t.int('scenario');
  t.assume(between(scenario,0,scenarios.length-1));
  t.prove('The compiled useStation gives the value of the nearest StationContext and fails without one',eq(select(scenario,seen),select(scenario,expected)));

  const p=mountedPage(source);
  t.prove('The page provides one value to all its regions: the mounted station and the accessors of that same station',
    bool(p.errors.length===0&&[...p.takes].sort().join()==='Bar,ContactRegion,Cover,Demo,Hud,Picks,ReaderRegion'&&p.same&&p.keys==='state station'&&p.station
      &&p.state===[...p.names,'now'].sort().join(' ')&&p.before&&p.after&&p.timers===0));
  const providers=[],readers=[],holders=[];
  for(const [path,,file] of programFiles(source)){
    if(!file.text.includes('Station'))continue;
    if(all(file,n=>ts.isIdentifier(n)&&n.text==='StationContext').length)holders.push(path);
    if(all(file,n=>(ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n))&&n.tagName.getText()==='StationContext'
      ||ts.isCallExpression(n)&&n.expression.getText()==='StationContext').length)providers.push(path);
    for(const c of all(file,n=>ts.isCallExpression(n)&&n.expression.getText()==='useStation')){
      const d=c.parent,names=ts.isVariableDeclaration(d)&&ts.isObjectBindingPattern(d.name)?d.name.elements.map(e=>(e.propertyName??e.name).getText()):['?'];
      readers.push([path,names.join(' ')]);
    }
  }
  t.prove('Only main.tsx provides the Station value, no other file reads the context past useStation, and every production reader takes only its station and its state',
    bool(providers.join()===files.main&&holders.sort().join()===[files.main,files.station].sort().join()&&readers.length>0&&readers.every(([,names])=>names.split(' ').every(n=>['station','state'].includes(n)))));
  const [title,failure]=stationSpecs(source).results[3]??[];
  t.prove('The site test of the Station values through the context passes on the compiled module',bool(title!==undefined&&failure===null));
  t.facts={scenarios,expected,outcomes:seen,solid:versions[0],signals:versions[1],regions:p.takes,readers:new Set(readers.map(([p])=>p)).size,spec:[title,failure??'passes']};
  return t;
}

const HOVER='(hover: none)';
export function staHint(source){
  const tree=source.tree(files.hint),t=new Theory('sta-hint','The hint follows the kind of input, the turn of the map, the first inspection and the target of the room');
  const M=machine(t,source),S=solidHosts(M),L=s=>M.lits.code(s);
  const imports=pinImports(source,tree,'Hint imports','41adfbd824416bfa5f57c57de5aa23d2e52f05a472ccc76f4a654e0062d4653e');
  const pointer=L('pointer'),touch=L('touch'),turn=L('turn'),empty=L('');
  const word=(name,nil='false')=>{
    const code=t.int(name),given=t.bool(name+'Given');
    return {...text(code,{present:given,truthy:and(given,ne(code,empty)),nil}),given};
  };
  const string=name=>{const code=t.int(name);return text(code,{truthy:ne(code,empty)});};
  const orEmpty=v=>ite(v.present,v.code,empty);

  const turnDone=t.bool('stationReportsTurn'),focusGiven=t.bool('somethingFocused'),reads=t.bool('focusReads'),focusPick=t.int('focusedPick');
  const listed=t.bool('focusedPickListed'),focusPath=word('focusedPath'),room=word('room','true'),hintGiven=t.bool('roomHasHint');
  const until=word('until'),own={pointer:word('hintPointer'),touch:word('hintTouch')},general={pointer:word('generalPointer'),touch:word('generalTouch')};
  const inRoom=truthy(room),kind=t.int('inputKind');
  t.assume(or(eq(kind,touch),eq(kind,pointer)));
  const pickId=text(focusPick),focus=object('focused',{pick:pickId,reads:Bool(reads)},{given:focusGiven,open:true});
  const listedPick=object('listed pick',{id:pickId,path:focusPath},{open:true});
  let searches=0;
  const find=host('find',([accept],g)=>{
    const n=++searches,found=t.bool('found'+n),id=t.int('foundId'+n),path=word('foundPath'+n);
    const hit=object('found pick',{id:text(id),path},{given:found,nil:'false',open:true});
    const takes=x=>truthy(M.apply(accept,[x],g));
    t.assume(implies(found,takes({...hit,given:'true'})),implies(and(listed,not(found)),not(takes(listedPick))),
      implies(and(found,eq(id,focusPick)),and(listed,eq(path.present,focusPath.present),eq(path.code,focusPath.code))));
    return hit;
  });
  const roomText=object('room text',{hint:object('room hint',{until,...own},{given:hintGiven,nil:'false'})},{given:inRoom,nil:'false',open:true});
  const rooms=object('rooms',{},{at:key=>key===room||key.sort==='Text'&&key.code===room.code?roomText:MISSING});
  const page=object('page',{content:object('content',{rooms,display:object('display',{hint:object('general hint',general)},{open:true})},{open:true})},{open:true});
  const state=object('state',{hintTurnDone:host('hintTurnDone',()=>Bool(turnDone)),focused:host('focused',()=>focus),picks:host('picks',()=>object('picks',{find},{open:true}))},{open:true});
  const noHover=t.bool('deviceCannotHover'),otherQuery=t.bool('anotherQueryMatches');
  const env=scopeOf(S.env,{useStation:host('useStation',()=>object('station value',{state},{open:true})),usePage:host('usePage',()=>page),
    matchMedia:host('matchMedia',(args,g)=>{M.emit('matchMedia',g,{args});return object('media query',{matches:Bool(args.length===1&&args[0].value===HOVER?noHover:otherQuery)},{open:true});}),
    addEventListener:host('addEventListener',(args,g)=>{M.emit('add',g,{args});return UNDEFINED;}),
    removeEventListener:host('removeEventListener',(args,g)=>{M.emit('remove',g,{args});return UNDEFINED;})});
  const WORLD='useStation gives the station value of sta-context, whose accessors sta-station proves. state.focused() is null or the focused thing with its pick id and a Boolean reads. '+
    'usePage gives the page with the content (theory host-context). The room is null or a key of content.rooms, as the shown memo of the display gives it (theory ovl-hud). A room hint and each of its strings may be absent. ';
  const MEMO='Solid contract, shown by the replays: createMemo calls the function with undefined first and then with its last result, again after each change of a value that it read, and keeps the result while nothing reads the memo, because the memo has an owner. ';

  const u=M.run(fn(tree,'useHint'),'useHint',env,[host('current',()=>room)],{digest:'2ec2857368a9095d141b74ecadd0143b153bf1ac4bad5b9142fe694f46136e59',label:'Function useHint',
    notes:BODY+WORLD+'matchMedia, the listeners, createSignal, createMemo and onSettled are host functions. The memos, the settled callback and their inner functions are accounted separately.'});
  const nameOf=m=>{const d=closure(m.args[0])?.node.parent;return d&&ts.isCallExpression(d)&&ts.isVariableDeclaration(d.parent)?d.parent.name.getText():undefined;};
  const memo=name=>S.memos.find(m=>nameOf(m)===name);
  const signal=S.signals[0];
  if(signal)signal.value=text(kind);
  t.prove('The hook keeps one kind, plans one settled callback and gives exactly the two memos words and turned',
    and(clean(u),only(u,'matchMedia','createSignal','createMemo','onSettled'),eq(count(u,'createSignal'),1),eq(count(u,'onSettled'),1),
      bool(S.signals.length===1&&signal.args.length===1&&keys(u.value).split(' ').sort().join()==='turned,words'&&!!memo('words')&&!!memo('turned')
        &&field(u.value,'words')===memo('words').get&&field(u.value,'turned')===memo('turned').get)));
  t.prove('The first kind is touch exactly on a device whose main input cannot hover, and pointer elsewhere',
    and(clean(u),eq(count(u,'matchMedia'),1),eq(codeOf(signal?.args[0]),ite(noHover,touch,pointer))));

  const first=t.bool('firstRun'),was=v=>choose(first,UNDEFINED,v);
  const turnedBefore=t.bool('turnedBefore'),inspectedBefore=t.bool('inspectedBefore'),anyRoom=t.int('anyRoom'),visitedAny=t.bool('anyRoomVisited'),visitedRoom=t.bool('roomVisited'),visits=t.int('visitedCount');
  t.assume(implies(eq(anyRoom,room.code),eq(visitedAny,visitedRoom)),op('<=',0,visits));
  const visitedList=list(c=>c===anyRoom?visitedAny:c===room.code?visitedRoom:assert.fail('Another member'),visits,'true');
  const memoRun=(name,last,notes)=>{
    const m=memo(name),r=M.run(closure(m?.args[0])?.node,'useHint.'+name,closure(m?.args[0])?.env,[was(last)],{notes:BODY+MEMO+WORLD+notes});
    if(m)m.value=r.value;
    return r;
  };
  const kept=v=>and(not(first),v);
  const turned=memoRun('turned',Bool(turnedBefore),'The station reports the turn as a Boolean.');
  const turnedNow=t.bool('turnedNow',truthyOr(turned.value));
  t.prove('A turn is remembered: turned holds exactly when it held before or the station reports a turn, and it is always a Boolean',
    and(clean(turned),only(turned),isBoolean(turned.value),eq(turnedNow,or(kept(turnedBefore),turnDone))));
  const inspected=memoRun('inspected',Bool(inspectedBefore),'');
  const inspectedNow=t.bool('inspectedNow',truthyOr(inspected.value));
  t.prove('An inspection is remembered: inspected holds exactly when it held before or something is focused, and it is always a Boolean',
    and(clean(inspected),only(inspected),isBoolean(inspected.value),eq(inspectedNow,or(kept(inspectedBefore),focusGiven))));

  const visited=memoRun('visited',visitedList,
    'The list is known by the membership of its rooms and its length. Array.prototype.find gives an element that the callback takes, or undefined when it takes none; pick ids are unique (theory pick-identity). '+
    'The focused pick may be missing from the picks. The claims are about the shown room and about any other room.');
  const seen=visited.value.sort==='List'?visited.value:list(()=>'false','(- 1)');
  const waits=and(truthy(until),ne(until.code,turn));
  const reached=and(focusGiven,not(reads),inRoom,hintGiven,waits,listed,focusPath.present,eq(focusPath.code,until.code)),knownRoom=kept(visitedRoom);
  t.prove('A room is complete exactly when it was before, or it is the shown room, its hint waits for a path and the focused thing is no reading and its pick has that path',
    and(clean(visited),only(visited),bool(visited.value.sort==='List'),eq(seen.has(anyRoom),or(kept(visitedAny),and(eq(anyRoom,room.code),reached)))));
  t.prove('A room is listed once: the list grows by one exactly when the shown room becomes complete, and otherwise stays the same list',
    and(clean(visited),eq(seen.size,op('+',ite(first,0,visits),ite(and(reached,not(knownRoom)),1,0))),implies(not(first),eq(seen.self,not(and(reached,not(knownRoom)))))));
  const search=all(closure(memo('visited')?.args[0])?.node??tree,n=>ts.isArrowFunction(n)&&ts.isCallExpression(n.parent)&&n.parent.arguments[0]===n&&n.parent.expression.getText().endsWith('.find'))[0];
  const candidate=t.int('candidatePick'),now={now:object('focused',{pick:pickId},{open:true})};
  const lookup=M.run(search,'useHint.visited.find',scopeOf(now),[object('candidate',{id:text(candidate),path:word('candidatePath')},{open:true})],
    {notes:BODY+'Array.prototype.find calls it with each pick in order until it gives a true value. The focused thing exists here, because the memo returns earlier without one. Pick ids are strings.'});
  t.prove('The pick that the memo looks up is the focused one: the callback takes a pick exactly when it has the focused id',
    and(clean(lookup),only(lookup),isBoolean(lookup.value),eq(truthyOr(lookup.value),eq(candidate,focusPick))));

  const words=memoRun('words',text(t.int('wordsBefore')),'A table of words gives the string of the current kind, or undefined.');
  const pickWord=table=>ite(eq(kind,touch),orEmpty(table.touch),orEmpty(table.pointer));
  const complete=ite(and(until.present,eq(until.code,turn)),turnedNow,seen.has(room.code));
  t.prove('The words are always a string',and(clean(words),only(words),isString(words.value)));
  t.prove('The words are the hint of the shown room until it is complete, then the general hint until something was focused, then empty, always for the current kind and empty where the content has none',
    and(clean(words,u),eq(codeOf(words.value),ite(and(inRoom,hintGiven,not(complete)),pickWord(own),ite(inspectedNow,empty,pickWord(general))))));

  const settledRun=run(M,effects(u,'onSettled')[0]?.args[0],'useHint.settled',[],{notes:BODY+SETTLED+'addEventListener and removeEventListener are those of the window. The handler and the cleanup are accounted separately.'});
  const added=effects(settledRun,'add'),see=added[0]?.args[1];
  const event=string('pointerType'),seeRun=run(M,see,'useHint.see',[object('pointer event',{pointerType:event},{open:true})],
    {notes:BODY+'The pointer type of an event is a string, empty when the browser does not know the device. The signal keeps the default comparison.'});
  const next=fold(seeRun,'write',kind,w=>w.signal===signal&&w.args.length===1?codeOf(w.args[0]):'(- 1)'),typed=ne(event.code,empty);
  t.prove('A pointer event of type touch makes the kind touch, any other named type makes it pointer, and an event without a type changes nothing',
    and(clean(seeRun),only(seeRun,'write'),eq(next,ite(typed,ite(eq(event.code,touch),touch,pointer),kind))));
  const cleanup=run(M,settledRun.value,'useHint.cleanup',[],{notes:BODY+SETTLED+'removeEventListener removes the listener that was added with the same type and the same function.'});
  const removed=effects(cleanup,'remove'),types=list_=>list_.map(e=>e.args[0]?.value).sort().join(' ');
  t.prove('Settling adds one handler for pointerdown and pointermove, and the disposal removes the same handler from the same two events',
    and(clean(settledRun,cleanup),only(settledRun,'add'),only(cleanup,'remove'),eq(count(settledRun,'add'),2),eq(count(cleanup,'remove'),2),
      bool(!!closure(see)&&types(added)==='pointerdown pointermove'&&types(removed)==='pointerdown pointermove'&&[...added,...removed].every(e=>e.args.length===2&&e.args[1]===see))));

  const marks=source.tree(files.marks),pointing=fn(marks,'pointing'),rule=local(pointing,'k').initializer,start=local(marks,'kind').initializer;
  source.record('Input kind of the marks',[pointing,local(marks,'kind')]);
  const other=M.probe(()=>M.ev(rule,scopeOf({type:event,kind:text(kind)}),'true')),begins=M.probe(()=>M.ev(start,env,'true'));
  const heard=all(marks,n=>ts.isCallExpression(n)&&n.expression.getText()==='addEventListener'&&/^\(e\) => pointing\(e\.pointerType\)$/.test(n.arguments[1]?.getText()??'')).map(n=>n.arguments[0].text).sort().join(' ');
  t.prove('The hint and the cue marks of the picks always agree on the kind: the same query first, then the same two events with the same rule',
    and(clean(other,begins,seeRun,u),eq(next,codeOf(other.value)),eq(codeOf(signal?.args[0]),codeOf(begins.value)),bool(heard===types(added))));

  t.goal('A room hint without a path or a turn to wait for never completes: it stays after a turn, an inspection and any focus',
    and(clean(words,visited,turned,inspected),inRoom,hintGiven,not(until.present),not(knownRoom),turnedNow,inspectedNow,focusGiven,listed,own.pointer.present,ne(own.pointer.code,empty),eq(kind,pointer),
      eq(codeOf(words.value),own.pointer.code)),'sat','boundary');

  const r=hintReplay(source);
  t.prove('Compiled replays of every history of three events in made-up rooms, and of rooms that are left and entered again, show the words that the history calls for and no others in between',bool(r.histories));
  t.prove('Compiled replays set the kind by the rule for every pointer type, with one handler on two events from the first flush to the disposal',bool(r.kinds));
  const facts=(id)=>{const h=madeUp.rooms[id]?.hint;return id===null?[not(inRoom)]:[inRoom,...h?[hintGiven,...tell(until,h.until),...tell(own.pointer,h.pointer),...tell(own.touch,h.touch)]:[not(hintGiven)]];};
  const tell=(v,s)=>s===undefined?[not(v.present)]:[v.present,eq(v.code,L(s))];
  t.prove('Compiled replays give the translated words in every state that they reach',
    and(...r.rows.map(x=>when(and(...facts(x.room),...tell(general.pointer,madeUp.display.hint.pointer),...tell(general.touch,madeUp.display.hint.touch),eq(kind,L(x.kind)),iff(turnedNow,bool(x.turned)),
      iff(inspectedNow,bool(x.inspected)),iff(seen.has(room.code),bool(x.complete))),and(isString(words.value),eq(codeOf(words.value),L(x.words)))))));
  t.facts={imports,histories:r.runs,states:r.rows.length,errors:r.errors};
  return t;
}

const madeUp={display:{hint:{pointer:'  Choose a MARKER $& <b>now</b> ',touch:' Tap  a Marker '}},rooms:{plain:{},turner:{hint:{until:'turn',pointer:' Drag  the MAP ',touch:'SWIPE $& it '}},
  finder:{hint:{until:'/a/b/',pointer:' Find <i>A</i> ',touch:' Tap A '}},half:{hint:{until:'/c/',pointer:' Find C '}},open:{hint:{pointer:' Look AROUND ',touch:' Look '}},blank:{hint:{until:'',pointer:' Blank ',touch:' Blank t '}}}};
const madeUpPicks=[{id:'p1',path:'/x/'},{id:'p2',path:'/a/b/'},{id:'p3'},{id:'p4',path:'/c/'},{id:'p5',path:'turn'},{id:'p6',path:''}];
function wanted(history,content,picks,device){
  const last=name=>history.findLast(e=>e[0]===name)?.[1],types=history.filter(e=>e[0]==='pointer'&&e[1]!=='').map(e=>e[1]);
  const kind=types.length?types.at(-1)==='touch'?'touch':'pointer':device,room=last('room')??null,hint=room===null?undefined:content.rooms[room].hint;
  const states=history.map((_,i)=>{const h=history.slice(0,i+1),at=name=>h.findLast(e=>e[0]===name)?.[1];return {room:at('room')??null,focus:at('focus')??null};});
  const turned=history.some(e=>e[0]==='turn'&&e[1]),inspected=states.some(s=>s.focus!==null);
  const path=s=>picks.find(p=>p.id===s.focus.pick)?.path;
  const complete=hint?.until==='turn'?turned:!!hint?.until&&states.some(s=>s.room===room&&s.focus!==null&&!s.focus.reads&&path(s)===hint.until);
  const table=hint&&!complete?hint:inspected?{}:content.display.hint;
  return {room,kind,turned,inspected,complete,words:table[kind]??''};
}
function hintReplay(source){
  const input=inputs(),state={},errors=[],step=g=>shielded(errors,g);
  const view=createView(source,{modules:{[files.page]:{usePage:()=>({content:madeUp})},[files.station]:{useStation:()=>({state})}},globals:input.globals}),{useHint}=view.load(files.hint);
  const start=(device,reader=true)=>{
    const shown=[];
    input.reset(...device==='touch'?[HOVER]:[]);
    const [room,setRoom]=solid.createSignal(null),[focused,setFocused]=solid.createSignal(null),[picks]=solid.createSignal(madeUpPicks),[turn,setTurn]=solid.createSignal(false);
    Object.assign(state,{focused,picks,hintTurnDone:turn});
    const drive={room:v=>setRoom(()=>v),focus:v=>setFocused(()=>v),turn:v=>setTurn(v),pointer:v=>input.fire('pointerdown',{type:'pointerdown',pointerType:v}),move:v=>input.fire('pointermove',{type:'pointermove',pointerType:v})};
    const m=step(()=>view.mount(()=>{const h=useHint(room);if(reader)solid.createRenderEffect(()=>h.words(),v=>{shown.push(v);});return h;}));
    step(()=>view.flush());
    return {shown,event:([name,v])=>step(()=>{drive[name](v);view.flush();}),words:()=>step(()=>m?.value.words()),turned:()=>step(()=>m?.value.turned()),end:()=>{step(()=>m?.dispose());step(()=>view.flush());}};
  };
  const target=(pick,reads=false)=>['focus',{pick,reads}];
  const events=[...[null,...Object.keys(madeUp.rooms)].map(r=>['room',r]),target('p1'),target('p2'),target('p2',true),target('p3'),target('p4'),target('p5'),target('p6'),target('none'),['focus',null],
    ['turn',true],['turn',false],['pointer','touch'],['pointer','mouse'],['pointer','']];
  let runs=0,good=true;
  const rows=new Map();
  const replay=(device,history,reader=true)=>{
    if(errors.length)return;
    const w=start(device,reader),wants=[];
    for(let i=0;i<=history.length;i++){
      if(reader||i===history.length){
        const want=wanted(history.slice(0,i),madeUp,madeUpPicks,device),words=w.words();
        good&&=words===want.words&&w.turned()===want.turned;
        wants.push(want.words);
        const {words:_,...at}=want,key=JSON.stringify(at);
        if(!rows.has(key))rows.set(key,{...at,words:typeof words==='string'?words:'not a string'});
        else good&&=rows.get(key).words===words;
      }
      if(i<history.length)w.event(history[i]);
    }
    good&&=!reader||JSON.stringify(w.shown)===JSON.stringify(changes(wants));
    w.end();runs++;
  };
  for(const device of ['pointer','touch'])for(const a of events)for(const b of events)for(const c of events)replay(device,[a,b,c]);
  for(const device of ['pointer','touch'])for(const id of ['finder','half','turner'])for(const between of ['turner','plain','open',null,'finder'])for(const last of [['focus',null],['turn',true]])for(const reader of [true,false])
    replay(device,[['room',id],target(id==='half'?'p4':'p2'),last,['room',between],target('p1'),['room',id],['turn',true],['room',between],['room',id]].slice(0,reader?9:6),reader);
  const histories=good&&errors.length===0;

  good=true;
  for(const device of ['pointer','touch'])for(const by of ['pointer','move'])for(const type of ['touch','Touch',' touch','mouse','pen','pointer','','unknown']){
    const w=start(device),added=JSON.stringify(input.log);
    w.event([by,type]);
    const kind=type===''?device:type==='touch'?'touch':'pointer';
    good&&=w.words()===madeUp.display.hint[kind]&&input.asked.join()===HOVER&&added===JSON.stringify([['add','pointerdown',0],['add','pointermove',0]]);
    w.end();
    good&&=input.listeners.length===0&&JSON.stringify(input.log.slice(2))===JSON.stringify([['remove','pointerdown',0],['remove','pointermove',0]]);
  }
  input.reset();
  const early=step(()=>view.mount(()=>{useHint(()=>null);return null;}));
  step(()=>early?.dispose());step(()=>view.flush());
  good&&=input.log.length===0;
  return {histories,kinds:good&&errors.length===0,runs,rows:[...rows.values()],errors};
}

const scene=(source,id)=>JSON.parse(source.read('assets-src/'+id+'/scene.json'));
function shippedRooms(source){
  const rooms=plainJson(furnishedRooms(source).rooms),content={...JSON.parse(source.read('public/content.json')),rooms},api=makePicks(source,false);
  const {label}=fragment([fn(source.tree(files.engine),'label')],['label'],{titles:new Map()}),offered={},studies={},open={};
  for(const id of Object.keys(rooms).filter(id=>rooms[id].exhibits)){
    const info=scene(source,id),at=([x,y,z])=>new THREE.Vector3(x,z,-y),reader={offer(){},offeredBy:()=>null,available:()=>false};
    const rp=new api.RoomPicks({info,text:structuredClone(rooms[id]),scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(info.fov,16/9,.3,3000),CAM:at(info.cam),TGT:at(info.tgt),
      display:content.display,words:content.reader,reader,drone:null,comms:null,volumes:[],routeMap:null});
    (info.focus??[]).forEach((f,i)=>api.exhibitPick(rp,f,i,id));
    offered[id]=rp.picks.map((p,i)=>({id:id+' exhibit '+(i+1),name:p.name,kind:'exhibit',canRead:false,...label(p)}));
    studies[id]=rp.picks.map(p=>p.inspection?.key);
    const {livePicks}=fragment([local(source.tree(files.engine),'livePicks').parent.parent],['livePicks'],{room:rp}),listed=livePicks();
    open[id]=rp.picks.map(p=>listed.includes(p)&&!p.reads);
  }
  return {content,offered,studies,open,ids:Object.keys(rooms)};
}
export function staHintRooms(source){
  const t=new Theory('sta-hint-rooms','Every hint of the shipped rooms can be completed');
  const {content,offered,studies,open,ids}=shippedRooms(source),hint=id=>content.rooms[id].hint,hinted=ids.filter(hint);
  const mapped=ids.filter(id=>scene(source,id).map&&content.rooms[id].stations?.length>0);
  const targets=Object.fromEntries(hinted.map(id=>[id,(offered[id]??[]).filter(p=>p.path===hint(id).until)]));
  t.prove('Every shipped room hint waits for a turn in the one room that has a map of stations, or for the path of exactly one exhibit that its own room offers',
    bool(hinted.length>0&&mapped.length===1&&hinted.some(id=>hint(id).until==='turn')
      &&hinted.every(id=>hint(id).until==='turn'?mapped.includes(id):targets[id].length===1&&targets[id][0].surface==='model')));
  t.prove('The exhibit that completes a shipped hint is listed by the station and its focus is no reading, so choosing it completes the hint',
    bool(hinted.some(id=>hint(id).until!=='turn')&&hinted.every(id=>hint(id).until==='turn'||targets[id].length===1&&open[id][offered[id].indexOf(targets[id][0])]===true)));
  const spoken=table=>['pointer','touch'].every(k=>typeof table?.[k]==='string'&&table[k].trim()===table[k]&&table[k]!=='');
  t.prove('The general hint and every shipped room hint have words for a pointer and for touch',bool(spoken(content.display.hint)&&hinted.every(id=>spoken(hint(id)))));
  const {sign}=createView(source).load(files.points),named=hinted.filter(id=>hint(id).until!=='turn');
  const says=named.map(id=>{
    const [pick]=targets[id],study=studies[id]?.[offered[id].indexOf(pick)];
    return ['pointer','touch'].every(k=>{const [,called,thing]=/^\w+ (.+) to find the (\w+)/.exec(hint(id)[k])??[];return !!pick&&called===sign(pick)&&thing!==undefined&&thing===study;});
  });
  t.prove('A shipped hint that waits for an exhibit calls it by the name on its marker and names the thing that its study shows',bool(says.length>0&&says.every(Boolean)));
  t.facts={hints:Object.fromEntries(hinted.map(id=>[id,{...hint(id),completedBy:hint(id).until==='turn'?'a turn of the map':targets[id].map(p=>[p.name,sign(p)])}])),maps:mapped};
  return t;
}

function display(source,content,offered){
  const input=inputs(),errors=[],step=g=>shielded(errors,g),limit=limited(),door={id:'door',name:'DOOR',kind:'door'};
  let view;
  const Directory=props=>{
    const box=view.renderer.createElement('dialog',{id:'directory'});
    view.renderer.insert(box,solid.createComponent(view.load(files.facts).Facts,props));
    return box;
  };
  view=createView(source,{modules:{'solid-js':limit.module,'src/app/components/Hologram.tsx':{projectionOf:()=>null},'src/app/components/Directory.tsx':{Directory}},globals:{...input.globals,setInterval:()=>1,clearInterval(){}}});
  const S=view.load(files.station),P=view.load(files.page),{store}=view.load(files.readable),{Hud}=view.load(files.hud);
  const names=members(source.tree(files.types),'Station','Readable').map(([n])=>n);
  return {errors,door,listeners:()=>input.listeners.length,visit(device){
    limit.reset();input.reset(...device==='touch'?[HOVER]:[]);
    const v={...Object.fromEntries(names.map(n=>[n,store(null)])),volumesCount:0};
    v.room.set({id:null,status:'loading',progress:0,label:''});v.picks.set([]);v.hintTurnDone.set(false);
    const m=step(()=>view.mount(()=>{
      const body=view.renderer.createElement('body');
      view.renderer.insert(body,S.StationContext({value:{station:v,state:S.stationState(v)},get children(){
        return P.PageContext({value:{content,urlFor:()=>'/'},get children(){return solid.createComponent(Hud,{});}});
      }}));
      return body;
    }));
    step(()=>view.flush());
    const drive={room:id=>{v.picks.set([door,...offered[id]??[]]);v.focused.set(null);v.room.set({id,status:'ready',progress:1,label:''});},
      loading:id=>{v.focused.set(null);v.picks.set([]);v.room.set({id,status:'loading',progress:.5,label:'x'});},
      focus:f=>v.focused.set(f),turn:on=>v.hintTurnDone.set(on),pointer:type=>input.fire('pointerdown',{type:'pointerdown',pointerType:type})};
    return {event:([name,value])=>step(()=>{drive[name](value);view.flush();}),tree:()=>m?plain(m.value):{tag:'body',attrs:{},classes:[],parent:null,kids:[]},
      end:()=>{step(()=>m?.dispose());step(()=>view.flush());}};
  }};
}
function lobbyHook(source){
  let page=null;
  const parsed=new Map(),win={};
  const querySelector=q=>{
    if(!parsed.has(q))parsed.set(q,selector(q));
    const n=page&&below(page).find(parsed.get(q));
    return n?{textContent:textOf(n)}:null;
  };
  try{
    const {exposeLobby}=createView(source,{globals:{window:win,document:{querySelector}}}).load(files.lobby);
    exposeLobby({debug:{},gliding:{get:()=>false},reader:{get:()=>({state:'closed',url:null})},focused:{get:()=>null},step(){},back(){}},
      {enter(){},readPost(){},back(){},marks:()=>null});
  }catch(e){return ()=>'error: '+String(e?.message??e).split('\n')[0];}
  return tree=>{
    page=tree;
    try{return win.__lobby?.display?.state?.().hint;}
    catch(e){return 'error: '+String(e?.message??e).split('\n')[0];}
    finally{page=null;}
  };
}
const orders=xs=>xs.length<2?[xs]:xs.flatMap((x,i)=>orders([...xs.slice(0,i),...xs.slice(i+1)]).map(rest=>[x,...rest]));
const inFacts=selector('.facts .hint'),inHero=selector('.hero .hint'),howPart=selector('.how'),smallPart=selector('small'),heroPart=selector('.hero');
const boxShows=n=>JSON.stringify([[...n.classes].sort().join(' '),below(n).filter(howPart).map(textOf),below(n).filter(smallPart).map(textOf)]);
const boxOf=(words,credit)=>JSON.stringify([words===''?'gone hint':'hint',[words],credit]);
function displayReplay(source){
  const {content,offered,ids}=shippedRooms(source),D=display(source,content,offered),every=[D.door,...Object.values(offered).flat()],states=new Map();
  const credit=Object.fromEntries(ids.map(id=>[id,scene(source,id).earth?[content.credit]:[]])),hook=lobbyHook(source);
  let runs=0,steps=0,good=true,hooked=true;
  const visit=(device,history)=>{
    if(D.errors.length)return;
    const w=D.visit(device);
    for(let i=0;i<=history.length&&!D.errors.length;i++){
      const want=wanted(history.slice(0,i),content,every,device),tree=w.tree(),nodes=below(tree),facts=nodes.filter(inFacts),hero=nodes.filter(inHero),lines=credit[want.room]??[];
      const invites=!want.turned&&want.words!==''&&content.rooms[want.room]?.hint?.until==='turn';
      good&&=JSON.stringify(facts.map(boxShows))===JSON.stringify([boxOf(want.words,lines)])&&JSON.stringify(hero.map(boxShows))===JSON.stringify(invites?[boxOf(want.words,lines)]:[]);
      hooked&&=hook(tree)===want.words;
      const key=JSON.stringify([want.room,facts.map(boxShows),hero.map(boxShows)]);
      if(!states.has(key))states.set(key,{room:want.room,facts,hero,stage:nodes.filter(heroPart)});
      if(i<history.length)w.event(history[i]);
      steps++;
    }
    w.end();
    good&&=D.listeners()===0;runs++;
  };
  const focus=(pick,reads=false)=>[['focus',{pick,reads}],['focus',null]];
  for(const id of ids){
    const until=content.rooms[id].hint?.until,target=offered[id]?.find(p=>p.path===until)??offered[id]?.[0]??D.door,other=offered[id]?.find(p=>p!==target)??D.door;
    const away=ids.find(x=>x!==id&&!content.rooms[x].hint);
    const parts=[[['turn',true]],focus(other.id),focus(target.id),focus(target.id,true),[['loading',null],['room',away],['loading',id],['room',id]]];
    for(const device of ['pointer','touch'])for(const order of orders(parts))visit(device,[['room',id],...order.flat()]);
    visit('pointer',[['pointer','touch'],['loading',id],['room',id],['pointer','mouse'],...focus(target.id),['pointer','touch'],['turn',true]]);
  }
  return {good:good&&D.errors.length===0,hooked:hooked&&steps>0&&D.errors.length===0,errors:D.errors,runs,steps,states:[...states.values()]};
}
function hudTests(source){
  const input=inputs(),titles=['gives the general hint until the first inspection, and the hint of the room until its map is turned',
    'clears the map instruction after a turn and keeps general help in the directory','keeps a room-specific hint until the linked object is selected in that room'];
  const text=excerpt(source,files.hudTest,{titles,names:['MARKUP','words','show','hud','ready'],
    imports:m=>!['@ui-sdk/core/testing','@solidjs/diagnostics','vitest/browser'].includes(m),
    extra:"import { settle } from '@ui-sdk/core/testing';\nconst directory = () => document.querySelector('#directory')!;"});
  class PointerEvent{constructor(type,{pointerType}){this.type=type;this.pointerType=pointerType;}}
  input.reset();
  const out=specs(source,files.hudTest,text,{globals:{...input.globals,PointerEvent},modules:view=>({
    'src/app/components/Hologram.tsx':{projectionOf:()=>null},
    'src/app/components/Directory.tsx':{Directory:props=>{
      const {renderer:r}=view(),box=r.createElement('dialog',{id:'directory'}),{Facts}=view().load(files.facts);
      r.insertNode(box,r.createElement('button',{'data-view':'1'}));
      r.insert(box,solid.createComponent(Facts,props),null);
      return box;
    }},
  })});
  return {passed:out.errors.length===0&&out.results.length===titles.length&&out.results.every(([,failure])=>failure===null)&&input.listeners.length===0,
    results:out.results.map(([title,failure])=>[title,failure??'passes'])};
}
export function staHintDisplay(source){
  const t=new Theory('sta-hint-display','The display shows the hint that the visit calls for, and its style sheets follow the box');
  const played=displayReplay(source),{states}=played;
  t.prove('The compiled display shows in the directory and in the hero the hint that the visit calls for, with the credit of the room, in every shipped room, for both kinds of input and every order of turning, focusing, reading and leaving',bool(played.good));
  t.prove('The test hook of the lobby reads the words of the hint that the visit calls for, in every state of these visits',bool(played.hooked));

  const sheet=[files.directoryCss,files.hudCss].flatMap(p=>rules(source.read(p))).filter(r=>/\.(?:hint|how|gone)\b|\bsmall\b/.test(r.selectors))
    .map(r=>({...r,before:r.selectors.includes('::before'),takes:selector(r.selectors.replaceAll('::before',''))}));
  const styles=(n,before=false)=>sheet.filter(r=>r.before===before&&r.takes(n)),hidden=n=>styles(n).reduce((d,r)=>r.style.display??d,'as made')==='none';
  const words=n=>below(n).filter(howPart).map(textOf).join(''),credits=n=>below(n).filter(smallPart).length>0,lobby=s=>s.stage.some(n=>n.attrs['data-room']==='lobby');
  const boxes=states.flatMap(s=>s.facts),cases=new Set(boxes.map(n=>[words(n)!=='',credits(n)].join()));
  t.prove('The directory hides the hint box exactly when it has neither words nor a credit line',
    bool(cases.size===4&&boxes.every(n=>hidden(n)===(words(n)===''&&!credits(n)))));
  const conceals=n=>styles(n).some(r=>r.style.display==='none'||/^(?:hidden|collapse)$/.test(r.style.visibility??'')||Number(r.style.opacity??1)===0);
  const shownParts=states.flatMap(s=>[...s.facts,...s.hero]).filter(n=>words(n)!==''||credits(n)).flatMap(n=>[n,...below(n)]);
  t.prove('No rule that names the hint box, its words or its credit hides one of them while the box has words or a credit line, at any window size',
    bool(states.some(s=>s.hero.length)&&shownParts.some(howPart)&&shownParts.some(smallPart)&&!shownParts.some(conceals)));
  t.prove('The hero has its dark backdrop exactly in the lobby and while it shows a hint',
    bool(states.some(s=>s.hero.length)&&states.some(lobby)&&states.some(s=>!s.hero.length&&!lobby(s))
      &&states.every(s=>s.stage.length===1&&styles(s.stage[0],true).some(r=>r.style.background)===(lobby(s)||s.hero.length>0))));
  const imported=(path,css)=>source.tree(path).statements.some(n=>ts.isImportDeclaration(n)&&!n.importClause&&n.moduleSpecifier.text===css);
  const styled=(ns,...own)=>ns.length>0&&ns.every(n=>own.every(k=>styles(n).some(r=>!r.media&&k in r.style)));
  t.prove('The box, the words and the credit line have rules of their own in the style sheets that the display imports',
    bool(imported(files.hud,'../../styles/hud.css')&&imported('src/app/components/Directory.tsx','../../styles/directory.css')&&styled(boxes,'flex','font')
      &&styled(boxes.flatMap(n=>below(n).filter(howPart)),'color')&&styled(boxes.flatMap(n=>below(n).filter(smallPart)),'color','display')&&styled(states.flatMap(s=>s.hero),'font-size','color')));
  const tests=hudTests(source);
  t.prove('The three site tests of the hint pass with the real display, facts, hero and hint',bool(tests.passed));
  t.facts={visits:played.runs,steps:played.steps,states:states.length,errors:played.errors,rules:sheet.map(r=>[r.media,r.selectors]),tests:tests.results};
  return t;
}

export function staHintView(source){
  const tree=source.tree(files.hint),t=new Theory('sta-hint-view','The hint box shows the words and the credit of the room');
  const M=machine(t,source),L=s=>M.lits.code(s),component_=fn(tree,'Hint');
  const roomCode=t.int('room'),roomGiven=t.bool('roomGiven'),wordsCode=t.int('words'),creditText=t.int('creditText'),creditGiven=t.bool('creditGiven'),creditAsked=t.bool('creditAsked');
  const inRoom=and(roomGiven,ne(roomCode,L(''))),room=text(roomCode,{present:roomGiven,truthy:inRoom,nil:'true'}),words=text(wordsCode,{truthy:ne(wordsCode,L(''))});
  const roomText=object('room text',{credit:choose(creditGiven,Bool(creditAsked),UNDEFINED)},{given:inRoom,nil:'false',open:true});
  const page=object('page',{content:object('content',{credit:text(creditText),rooms:object('rooms',{},{at:key=>key===room?roomText:MISSING})},{open:true})},{open:true});
  const props=object('props',{room,words},{open:true}),env=scopeOf({usePage:host('usePage',()=>page)});
  const WORLD='usePage gives the page with the content (theory host-context). The room is null or a key of content.rooms, and the words are a string (theory sta-hint). Page strings are identity codes, and the empty string has a code of its own. ';
  const h=M.run(component_,'Hint',env,[props],{digest:'14ad5c766a886aaefa3261040b6b1ca4cd302128cc1ddc542d30514185d81986',label:'Component Hint',
    notes:BODY+RUN+WORLD+'The DOM build differs from the interpreted source in making the elements from a template, setting the class gone with classList.toggle and inserting the two texts; the replay runs both builds.'});
  const node=h.value,[span,line,...rest]=node.sort==='Node'?node.kids:[],flags=node.attrs?.class;
  const only1=(n,tag,cls)=>n?.sort==='Node'&&n.tag===tag&&n.kids.length===1&&Object.keys(n.attrs).join()===(cls?'class':'')&&(!cls||n.attrs.class.value===cls);
  t.prove('The box always has the class hint, and it has the class gone exactly while there are no words',
    and(clean(h),bool(node.sort==='Node'&&node.tag==='div'&&Object.keys(node.attrs).join()==='class'&&keys(flags).split(' ').sort().join()==='gone,hint'),
      eq(truthyOr(field(flags,'hint')),'true'),iff(truthyOr(field(flags,'gone')),eq(wordsCode,L('')))));
  t.prove('The words stand first, alone and unchanged in the span how',and(clean(h),bool(only1(span,'span','how')&&isString(span.kids[0])==='true'),eq(codeOf(span?.kids?.[0]),wordsCode)));
  const small=line?.sort==='Choice'?line.yes:line,when_=line?.sort==='Choice'?line.cond:line?.sort==='Node'?'true':'false',wantsCredit=and(inRoom,creditGiven,creditAsked);
  t.prove('The credit line follows the words exactly when a room is shown whose content asks for the credit, and it is the credit of the content',
    and(clean(h),bool(rest.length===0&&only1(small,'small')&&(line.sort!=='Choice'||line.no.sort==='Text'&&line.no.kind==='none')),iff(when_,wantsCredit),eq(codeOf(small?.kids?.[0]),creditText)));
  const ask=all(component_,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='credit')[0]?.initializer;
  const c=M.run(ask&&ts.isArrowFunction(ask)?ask:undefined,'Hint.credit',scopeOf({page,props}),[],{notes:BODY+WORLD+'A credit flag that is absent counts as false.'});
  t.prove('The credit is asked for exactly when a room is shown whose content sets the credit flag, as a Boolean',and(clean(c),only(c),isBoolean(c.value),iff(truthyOr(c.value),wantsCredit)));

  const W='  Drag  the $& <b>MAP</b> ',W2='other words',C='  Credit: $& <i>Earth</i> ',content={credit:C,rooms:{asks:{credit:true},refuses:{credit:false},silent:{}}},errors=[],step=g=>shielded(errors,g);
  const stubs=words_=>({[files.page]:{usePage:()=>({content:words_})},[files.station]:{}}),absent={text:'no element',parent:null},recorded=x=>x?.kind==='element'?plain(x):absent;
  const universal=createView(source,{modules:stubs(content)}),dom=domBuild(source,files.hint,stubs(content));
  const mounted=(view,read)=>{
    const [state,setState]=solid.createSignal({room:null,words:''});
    const m=step(()=>view.mount(()=>view.load(files.hint).Hint({get room(){return state().room;},get words(){return state().words;}})));
    return {raw:()=>m?.value,set:s=>step(()=>{setState(()=>s);view.flush();}),tree:()=>step(()=>read(m?.value))??absent,end:()=>step(()=>m?.dispose())};
  };
  const steps=['asks','refuses',null,'silent','asks'].flatMap(r=>[W,'',W2,W,''].map(w=>({room:r,words:w}))),observed=new Set(),a=mounted(universal,recorded),b=mounted(dom.view,x=>dom.tree(x));
  const shape=n=>n.text!==undefined?n.text:[n.tag,[...n.classes].sort().join(' '),Object.keys(n.attrs).filter(k=>n.attrs[k]!==undefined).join(),...n.kids.map(shape)];
  const should=({room:r,words:w})=>JSON.stringify(['div',w===''?'gone hint':'hint','',['span','how','',w],...r==='asks'?[['small','','',C]]:[]]);
  const seen=x=>{try{return x?.kind==='element'&&node.sort==='Node'?observe(node,x,{t,lits:M.lits,inputs:new Map(),component:()=>({})}):'false';}catch{return 'false';}};
  let good=true;
  for(const s of steps){
    a.set(s);b.set(s);
    good&&=JSON.stringify(shape(a.tree()))===should(s)&&JSON.stringify(shape(b.tree()))===should(s);
    const flag=content.rooms[s.room]?.credit,shown=s.room===null?not(roomGiven):and(roomGiven,eq(roomCode,L(s.room)),flag===undefined?not(creditGiven):and(creditGiven,iff(creditAsked,bool(flag))));
    observed.add(when(and(shown,eq(wordsCode,L(s.words)),eq(creditText,L(C))),seen(a.raw())));
  }
  a.end();b.end();
  t.prove('The page build and the translated component give the same box through every change of room and words',and(bool(good&&errors.length===0),...observed));

  const shipped=JSON.parse(source.read('public/content.json')),earth={},credited={},page_=createView(source,{modules:stubs(shipped)});
  for(const id of Object.keys(shipped.rooms)){
    const m=step(()=>page_.mount(()=>page_.load(files.hint).Hint({room:id,words:'words'})));
    step(()=>page_.flush());
    credited[id]=below(recorded(m?.value)).filter(n=>n.tag==='small').map(textOf);
    earth[id]=!!scene(source,id).earth;
    step(()=>m?.dispose());
  }
  t.prove('A shipped room shows the credit of the Earth pictures exactly when its scene has the Earth, once and in the words of the content',
    bool(errors.length===0&&typeof shipped.credit==='string'&&/^Earth imagery: \S/.test(shipped.credit)&&new Set(Object.values(earth)).size===2
      &&Object.keys(earth).every(id=>JSON.stringify(credited[id])===JSON.stringify(earth[id]?[shipped.credit]:[]))));
  t.facts={steps:steps.length,errors,credit:shipped.credit,earth};
  return t;
}

export const appState=source=>[staFollow(source),staClock(source),staStation(source),staContext(source),staHint(source),staHintRooms(source),staHintDisplay(source),staHintView(source)];
