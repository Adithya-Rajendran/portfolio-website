// The opening of the page: the page layer, the cover, the reader region, the router, and what a visitor sees when a part does not load or WebGL is lost.
import { Script, createContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseFragment } from 'parse5';
import { ts, fn, all } from '../lib/source.mjs';
import { Theory, op, and, or, not, eq, ne, implies } from '../lib/logic.mjs';
import { createView, text, browserSolid as solid } from '../lib/ui-components.mjs';
import { bool, pinImports, shielded, tpl } from '../lib/ovl-kit.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { rules, below, textOf, plain } from '../lib/sta-replay.mjs';
import { engine, cell, each, Real, scopeOf, host, object, choose, effects, clean, present, Bool, UNDEFINED, MISSING,
  field, attr, kid, keysOf, branch, isWord, isNothing, isBool, holds, did, once, argsOf, sequence, sameText } from '../lib/opn-exec.mjs';
import { opened, visited, enteredLost, routerPackage, routerVersion, turns, frames, Elem, failureText } from '../lib/opn-replay.mjs';

export const openingFiles={main:'src/app/main.tsx',cover:'src/app/components/Cover.tsx',reader:'src/app/reader/region.tsx',router:'src/app/routes/Router.tsx'};
const files={...openingFiles,boot:'src/app/shell/boot.ts',frame:'src/app/reader/Reader.tsx',css:'src/styles/cover.css'};
const BODY='lib/opn-exec.mjs interprets every parameter, statement and expression of the body, and a construct that it does not know makes the claims on this function false. ';
const IMPORT='A dynamic import gives a promise. then registers the two callbacks and calls one of them once, later, and catch registers a callback for a failure. A request that never settles is outside the model. ';
const SOLID='Solid contract, shown by the replays: a setter calls a function argument with the held value and stores its result; createEffect calls its second function with each new value of the first; onSettled runs at the first flush after the mount, and the function that it returns runs at the disposal, as onCleanup does. ';
const RUN='Replays run the pinned TypeScript and Solid compiler output with the kit browser build of solid-js on a recording renderer, with promises that settle when the replay says so. ';

const find=(tree,name)=>all(tree,n=>(ts.isFunctionDeclaration(n)&&n.name?.text===name)||(ts.isArrowFunction(n)&&ts.isVariableDeclaration(n.parent)&&n.parent.name.getText()===name))[0];
const same=(a,b)=>bool(!!a&&a===b);
const err=t=>{
  const isError=t.bool('rejectedWithError'),message=text(t.int('errorMessage')),shown=text(t.int('errorAsString'));
  const e=object('error',{message},{open:true,instance:{Error:isError}});
  return {e,why:choose(isError,message,shown),env:{String:host('String',([v])=>v===e?shown:MISSING)}};
};
const imports=M=>host('import',(args,pc)=>{const p=M.promise(args[0]?.value??'?');M.emit('import',pc,{args,promise:p});return p;});
const asks=(out,path)=>effects(out,'import').filter(e=>e.args.length===1&&e.args[0].value===path);
const asked=(out,path,when)=>{
  const xs=asks(out,path).filter(e=>e.pc!=='false');
  return xs.length?and(eq(or(...xs.map(e=>e.pc)),when),...xs.flatMap((a,i)=>xs.slice(i+1).map(b=>not(and(a.pc,b.pc))))):eq('false',when);
};
const quiet=v=>v?.sort==='Function'&&ts.isBlock(v.node.body)&&v.node.body.statements.length===0;
const index=(out,name,k=0)=>out.effects.indexOf(effects(out,name)[k]);
const before=(out,a,b)=>bool(index(out,a)>=0&&index(out,b)>=0&&index(out,a)<index(out,b));
const written=(out,signal,i=0)=>effects(out,'write').filter(e=>e.signal===signal)[i];
const total=rows=>bool(rows.length>0&&rows.every(r=>r.ok));

export function openingMount(source){
  const tree=source.tree(files.main),t=new Theory('opn-mount','The mounted page layer: its regions, the exchange of the loader and the calls that the shell makes');
  const M=engine(t,source),pinned=pinImports(source,tree,'Page layer imports','b5752d23fc11a03b817f8b9942479f55cf5b2324dc7978ca6a2a34f57fe11647'),E=err(t);
  const there=t.bool('staticLoaderThere'),demoGiven=t.bool('demoGiven');
  const names=['station','page','content','addresses','history'],given=Object.fromEntries(names.map(n=>[n,object(n,{},{open:true})]));
  const Demo=object('Demo',{},{open:true,given:demoGiven}),state=object('station state',{},{open:true}),options=object('options',{...given,demo:Demo},{open:true}),root=object('root',{},{open:true});
  const old=object('static loader',{remove:M.say('remove')},{open:true,given:there}),unmount=M.say('unmount'),quietState=M.say('quiet marks'),stop=M.say('stop bridge');
  const resolve=M.say('resolve'),pending=object('promise',{},{open:true});
  const env=scopeOf(M.hosts,E.env,{quietMarks:quietState,undefined:UNDEFINED,
    document:object('document',{getElementById:host('getElementById',(args,g)=>{M.emit('look up',g,{args});return old;})},{open:true}),
    render:M.say('render',unmount),stationState:host('stationState',(args,g)=>{M.emit('state',g,{args});return args[0]===given.station&&args.length===1?state:MISSING;}),
    agentLater:M.say('bridge',stop),Promise:host('Promise',(args,g)=>{M.apply(args[0],[resolve],g);return pending;}),
    import:imports(M),console:object('console',{warn:M.say('warn')},{open:true})});
  const m=M.exec(fn(tree,'mount'),'mount',env,[root,options],{digest:'ea00f93266ab0f245a3da376e50ba4c3a6f9b66e069686deb41c8f31667f618a',notes:BODY+SOLID+RUN+
    'render of @solidjs/web runs its function in a new root, puts the result into the given element and returns the function that unmounts it; it finishes the first drawing before it returns, as the replay shows. document.getElementById gives the first element with the id or null. The JSX and all callbacks are accounted separately.'});
  const [failure,asking,addresses]=M.signals;
  t.prove('Mounting looks up the loader of the page first, then draws the page layer into the given element, and only then removes that loader, once and only when there is one',
    and(clean(m),bool(sequence(m,'createSignal')==='look up render remove'),isWord(argsOf(m,'look up')[0],'loader'),bool(argsOf(m,'render')[1]===root&&argsOf(m,'render').length===2),once(m,'render'),once(m,'remove',there)));
  t.prove('A mounted page starts without a failure, without an offer and without a router',
    and(bool(M.signals.length===3),isNothing(failure?.args[0],true),isNothing(asking?.args[0],true),isNothing(addresses?.args[0],false)));

  const failGiven=t.bool('failureGiven'),failCode=(()=>{const c=t.int('failure');return text(c,{present:failGiven,truthy:and(failGiven,ne(c,M.lits.code(''))),nil:'true'});})(),askGiven=t.bool('offerGiven'),ask=object('offer',{},{open:true,given:askGiven}),routed=t.bool('routerDrawn'),router=object('router',{},{open:true,given:routed,nil:'false'});
  if(failure)failure.value=failCode;
  if(asking)asking.value=ask;
  if(addresses)addresses.value=router;
  const draw=M.call(argsOf(m,'render')[0],'mount.draw',[],{notes:BODY+SOLID+'A component tag stands for the import that the import claim pins, and Dynamic draws the component that it is given. A context component gives its value to its children.'});
  const one=draw.value,two=kid(one,0),three=kid(two,0),regions=three.kids??[],mirror=m.env.marks;
  t.prove('The page provides one Station value with the state of that same station, then the content, then the page calls, to everything that it draws',
    and(clean(draw),bool([one,two,three].map(n=>n?.tag).join()==='StationContext,ContentContext,PageContext'&&[one,two].every(n=>n.kids?.length===1)&&[one,two,three].every(n=>keysOf(n)==='value')),
      bool(keysOf(attr(one,'value'))==='state station'),same(field(attr(one,'value'),'station'),given.station),same(field(attr(one,'value'),'state'),state),same(attr(two,'value'),given.content),same(attr(three,'value'),given.page)));
  const demo=regions[6],late=regions[7],drawn=v=>v?.sort==='Choice'?v.cond:v?.sort==='Node'?'true':'false',shown=v=>v?.sort==='Choice'?v.yes:v;
  t.prove('The regions stand in the order Hud, ReaderRegion, Picks, ContactRegion, Cover and Bar, then the demo exactly when there is one, then the router exactly when it has loaded',
    and(bool(regions.length===8&&regions.slice(0,6).map(n=>n.tag).join()==='Hud,ReaderRegion,Picks,ContactRegion,Cover,Bar'&&shown(demo)?.tag==='Demo'&&shown(late)?.tag==='Dynamic'),
      eq(drawn(demo),demoGiven),eq(drawn(late),routed),same(attr(shown(late),'component'),router),isNothing(branch(demo,'no')),isNothing(branch(late,'no'))));
  const cover=regions[4],picks=regions[2];
  t.prove('The cover gets the failure and the open offer, and Picks gets the one mirror of the marks, which starts with the quiet marks',
    and(bool(keysOf(cover)==='failure offer'&&keysOf(picks)==='mirror'&&[0,1,3,5].every(i=>keysOf(regions[i])==='')),same(attr(cover,'failure'),failCode),same(attr(cover,'offer'),ask),
      same(attr(picks,'mirror'),mirror),bool(keysOf(mirror)==='state'),same(field(mirror,'state'),quietState)));

  const api=m.value,call=(name,args,notes='')=>M.call(field(api,name),'mount.'+name,args,{notes:BODY+notes});
  const unagent=m.env.unagent??cell(MISSING),waited=m.env.waited??cell(MISSING),first=unagent.value,ran=t.bool('laterRan');
  t.prove('The shell gets exactly the calls dispose, display, fail, offer and later, and later has not run yet',and(bool(keysOf(api)==='display dispose fail later offer'),isBool(waited.value,'false')));
  M.call(first,'mount.unagent',[],{notes:BODY+'It stands in until later gives the function that stops the bridge.'});
  unagent.value=choose(ran,stop,first);
  const dispose=call('dispose',[]);
  t.prove('Disposal stops the agent bridge once when it was started, and then unmounts the page layer once',
    and(clean(dispose),bool(sequence(dispose)==='stop bridge unmount'),once(dispose,'stop bridge',ran),once(dispose,'unmount')));
  const current=object('current marks',{},{open:true});
  if(mirror?.fields)mirror.fields={...mirror.fields,state:host('state',()=>current)};
  const display=call('display',[],'Picks writes the state function of the live marks into the mirror and takes it back at its disposal (theory ovl-picks).');
  t.prove('display gives what the state function that is in the mirror at that moment returns',and(clean(display),same(display.value,current)));
  const words=text(t.int('newFailure')),fail=call('fail',[words]),keep=written(fail,failure)?.args[0];
  const kept=M.call(keep,'mount.fail.keep',[failCode],{notes:BODY+SOLID+'The held failure is a text or null.'});
  t.prove('A failure is stored once, and the first message stays: a later one changes nothing, also when the first is empty',
    and(clean(fail,kept),bool(sequence(fail)==='write'),same(fail.effects[0]?.signal,failure),sameText(kept.value,text(choose(failGiven,failCode,words).code))));

  const room=text(t.int('offeredRoom')),offer=call('offer',[room],'new Promise calls its function at once with the function that resolves the promise.');
  const wants=written(offer,asking),record=wants?.args[0];
  M.call(all(fn(tree,'mount'),n=>ts.isNewExpression(n))[0]?.arguments?.[0]&&{sort:'Function',node:all(fn(tree,'mount'),n=>ts.isNewExpression(n))[0].arguments[0],env:offer.env},'mount.offer.ask',[resolve],{notes:BODY+SOLID});
  t.prove('An offer shows exactly the given room, once, and stays open: the promise is not resolved before the visitor accepts',
    and(clean(offer),bool(sequence(offer)==='write'),once(offer,'write'),bool(!!wants&&keysOf(record)==='accept room'),same(field(record,'room'),room),same(offer.value,pending)));
  const accept=M.call(field(record,'accept'),'mount.offer.accept',[],{notes:BODY+SOLID+'Resolving a promise again changes nothing.'});
  t.prove('Accepting takes the offer away and then resolves its promise',
    and(clean(accept),bool(sequence(accept)==='write resolve'&&effects(accept,'write')[0]?.signal===asking&&argsOf(accept,'resolve').length===0),isNothing(argsOf(accept,'write')[0],true)));

  waited.value=Bool(ran);unagent.value=first;
  const later=call('later',[],IMPORT+'agentLater of agent/later.ts returns the function that stops the bridge.'),then=effects(later,'then')[0],go=not(ran);
  t.prove('Only the first call of later acts: it marks itself as done, starts the bridge with the station, the page calls and the content, keeps the function that stops it, and asks once for the router',
    and(clean(later),eq(holds(waited.value),'true'),once(later,'bridge',go),bool(sequence(later)==='assign bridge assign import then'),asked(later,'./routes/Router.tsx',go),
      bool(argsOf(later,'bridge').length===3&&['station','page','content'].every((n,i)=>argsOf(later,'bridge')[i]===given[n])),implies(go,bool(effects(later,'assign')[1]?.variable==='unagent'&&effects(later,'assign')[1]?.value===stop))));
  const module=object('router module',{addressRouter:M.say('make router',router)},{open:true});
  const ok=M.call(then?.args[0],'mount.later.router',[module],{notes:BODY+SOLID+'An exception of addressRouter or of the first drawing of the router is not caught here; the replays of opn-router show which addresses can cause one.'});
  const put=written(ok,addresses)?.args[0],hold=M.call(put,'mount.later.keep',[UNDEFINED],{notes:BODY+'The router component is returned and not called.'});
  t.prove('A loaded router gets the history and the address sink of the shell and is then drawn as the component that it is',
    and(clean(ok,hold),bool(sequence(ok)==='make router write'&&argsOf(ok,'make router').length===2),same(argsOf(ok,'make router')[0],given.history),same(argsOf(ok,'make router')[1],given.addresses),same(hold.value,router)));
  const lost=M.call(then?.args[1],'mount.later.lost',[E.e],{notes:BODY+'e.message of an Error is a text, and String(e) describes any other value.'});
  t.prove('A router that does not load causes one warning with the reason and nothing else',
    and(clean(lost),bool(sequence(lost)==='warn'&&argsOf(lost,'warn').length===1),sameText(argsOf(lost,'warn')[0],tpl('The router did not load, so the page keeps the addresses without it: ',E.why))));
  t.facts={imports:pinned};
  return t;
}

function coverWorld(source,t,M,E,first=[]){
  const tree=source.tree(files.cover),L=s=>M.lits.code(s);
  const status=text(t.int('roomStatus')),label=(()=>{const c=t.int('roomLabel');return text(c,{truthy:ne(c,L(''))});})(),progress=Real(t.real('roomProgress'));
  t.assume(or(...['loading','ready','failed'].map(s=>eq(status.code,L(s)))),op('<=','0.0',progress.code),op('<=',progress.code,'1.0'));
  const failGiven=t.bool('failureGiven'),failure=(()=>{const c=t.int('failure');return text(c,{present:failGiven,truthy:and(failGiven,ne(c,L(''))),nil:'true'});})(),askGiven=t.bool('offerGiven'),ask=object('offer',{},{open:true,given:askGiven});
  const off=M.say('stop frame'),station=object('station',{onFrame:M.say('onFrame',off)},{open:true}),room=object('room',{status,label,progress},{open:true});
  const page=object('page',{fail:M.say('page.fail')},{open:true});
  let n=0;
  const round=host('Math.round',([v])=>{
    if(v?.sort!=='Real')throw new Error('Unmodelled rounding');
    const k=t.int('rounded'+(++n)),r=op('to_real',k);
    t.assume(op('<=',r,op('+',v.code,'0.5')),op('<',op('+',v.code,'0.5'),op('+',r,'1.0')));
    return {sort:'Int',code:k};
  });
  const env=scopeOf(M.hosts,E.env,{useStation:host('useStation',()=>object('station value',{station,state:object('state',{room:host('room',()=>room)},{open:true})},{open:true})),usePage:host('usePage',()=>page),
    Math:object('Math',{round},{open:true}),import:imports(M)});
  env.why={sort:'Function',node:find(tree,'why'),env};
  env.releasePreview=host('releasePreview',()=>UNDEFINED);
  M.first=first;
  const props=object('props',{failure,offer:ask},{open:true});
  return {tree,L,status,label,progress,failGiven,failure,askGiven,ask,off,env,props,ready:eq(status.code,L('ready'))};
}
const WORLD='useStation gives the station value of theory sta-context. A room status is loading, ready or failed, its label is a text and its progress lies between 0 and 1 (theory progress). props.failure is a text or null and props.offer an offer or null, as main.tsx gives them (theory opn-mount). ';
export function openingCover(source){
  const t=new Theory('opn-cover','The cover: down until the room is ready and nothing failed, with the words, the percentage and one bar','QF_LIRA'),M=engine(t,source),E=err(t);
  const loaded=t.bool('offerLoaded'),barLoaded=t.bool('barLoaded'),Offer=object('Offer',{},{open:true,given:loaded,nil:'false'}),Bar=object('Progress',{},{open:true,given:barLoaded,nil:'false'});
  const w=coverWorld(source,t,M,E,[Bar,Offer]),pinned=pinImports(source,w.tree,'Cover imports','d4342bcb2d4d9c35a68dec9b5860f86ef3c0fa19bc7ba0ff4a23b9a855dfce25');
  const c=M.exec(fn(w.tree,'Cover'),'Cover',w.env,[w.props],{digest:'9d96a73d91772ec763c3fc0e23ad57cac624839242020808c95d4226257a57d6',notes:BODY+SOLID+WORLD+RUN+'Show draws its child while its condition is truthy and its fallback otherwise, and Dynamic draws the component that it is given. The callbacks are accounted separately, those of the loads in theory opn-cover-loads.'});
  const f=M.call(c.env.failed,'Cover.failed',[],{notes:BODY+WORLD}),d=M.call(c.env.done,'Cover.done',[],{notes:BODY+WORLD});
  const done=and(w.ready,not(w.failGiven)),[box,offer,...rest]=c.value?.kids??[],flag=(v,when,word)=>v?.sort==='Text'?and(eq(present(v),when),implies(when,eq(v.code,w.L(word)))):'false';
  t.prove('The cover lifts exactly when the room is ready and nothing failed, so a failure keeps it down or brings it back at any time',
    and(clean(c,f,d),isBool(f.value,w.failGiven),isBool(d.value,done),bool(keysOf(attr(box,'class'))==='done'),isBool(field(attr(box,'class'),'done'),done)));
  t.prove('The loader keeps its id, is hidden from assistive technology exactly while it is lifted, and is marked as failed exactly after a failure',
    and(bool(box?.tag==='div'&&keysOf(box)==='aria-hidden class data-failed id'&&rest.length===0),isWord(attr(box,'id'),'loader'),flag(attr(box,'aria-hidden'),done,'true'),flag(attr(box,'data-failed'),w.failGiven,'true')));
  const [mark,show,label,...more]=box?.kids??[],[what,,part]=label?.kids??[],[number,sign]=part?.kids??[];
  t.prove('One status region always stands in the same place and says the failure when there is one, also an empty one, and otherwise the words of the room',
    and(bool(more.length===0&&label?.tag==='div'&&keysOf(label)==='class'&&what?.tag==='span'&&keysOf(what)==='id role'&&what.kids.length===1),isWord(attr(label,'class'),'label'),isWord(attr(what,'id'),'what'),isWord(attr(what,'role'),'status'),
      sameText(kid(what,0),text(choose(w.failGiven,w.failure,w.label).code))));
  const percent=op('*',w.progress.code,'100.0'),whole=v=>v?.sort==='Int'?and(op('<=',op('to_real',v.code),op('+',percent,'0.5')),op('<',op('+',percent,'0.5'),op('+',op('to_real',v.code),'1.0')),op('<=',0,v.code),op('<=',v.code,100)):'false';
  t.prove('The percentage is the progress of the room as the nearest whole percent from 0 to 100, followed by its sign and hidden from assistive technology, which hears the bar instead',
    and(bool(part?.tag==='span'&&keysOf(part)==='aria-hidden class'&&number?.tag==='span'&&keysOf(number)==='id'&&number.kids.length===1),isWord(attr(part,'class'),'percentage'),isWord(attr(part,'aria-hidden'),'true'),isWord(attr(number,'id'),'pct'),whole(kid(number,0)),isWord(sign,'%'),
      bool(mark?.tag==='div'&&mark.kids.length===0&&keysOf(mark)==='aria-hidden class'),isWord(attr(mark,'class'),'mark'),isWord(attr(mark,'aria-hidden'),'true')));
  const labelled=M.call(kid(show,0),'Cover.bar',[host('label',()=>w.label)],{notes:BODY+WORLD+'Show calls it with an accessor of the label while the label is not empty.'});
  const plainRun=M.call(labelled.env?.plain,'Cover.plainBar',[],{notes:BODY+WORLD+'Math.round gives the nearest whole number, upwards from a half.'}),bar=plainRun.value,fill=kid(bar,0),ui=labelled.value;
  const wide=v=>v?.sort==='Template'&&v.parts.length===2&&v.parts[0].sort==='Real'&&v.parts[1]==='%'?eq(v.parts[0].code,percent):'false';
  t.prove('A room with a label has a progress bar with that name, the limits 0 and 100, the whole percent as its value and a fill of exactly the progress',
    and(clean(labelled,plainRun),bool(show?.tag==='Show'&&show.kids.length===1),eq(holds(attr(show,'when')),ne(w.label.code,w.L(''))),bool(bar?.tag==='div'&&keysOf(bar)==='aria-label aria-valuemax aria-valuemin aria-valuenow class role'&&bar.kids.length===1),
      isWord(attr(bar,'role'),'progressbar'),isWord(attr(bar,'class'),'bar'),sameText(attr(bar,'aria-label'),w.label),isWord(attr(bar,'aria-valuemin'),'0'),isWord(attr(bar,'aria-valuemax'),'100'),whole(attr(bar,'aria-valuenow')),
      isWord(attr(fill,'id'),'progress'),bool(fill?.tag==='i'&&keysOf(fill)==='id style'&&keysOf(attr(fill,'style'))==='width'),wide(field(attr(fill,'style'),'width'))));
  const empty=attr(show,'fallback');
  t.prove('A room without a label has an empty bar, which is no progress bar',and(bool(empty?.tag==='div'&&keysOf(empty)==='class'&&empty.kids.length===0),isWord(attr(empty,'class'),'bar')));
  const sdk=M.call(kid(ui,0),'Cover.sdkBar',[host('bar',()=>Bar)],{notes:BODY+WORLD+'Show calls it with an accessor of the loaded component.'}).value;
  t.prove('The bar of the UI SDK takes the place of the plain bar exactly when it has loaded, with the same class, name, fraction and fill id, and the plain bar stands otherwise',
    and(bool(ui?.tag==='Show'&&keysOf(ui)==='fallback when'&&ui.kids.length===1&&sdk?.tag==='Dynamic'&&keysOf(sdk)==='class component fill fraction id label'),eq(holds(attr(ui,'when')),barLoaded),same(attr(sdk,'component'),Bar),isWord(attr(sdk,'class'),'bar'),
      sameText(attr(sdk,'label'),w.label),same(attr(sdk,'fraction'),w.progress),isWord(attr(sdk,'id'),'progress'),isWord(attr(sdk,'fill'),'width'),bool(attr(ui,'fallback')?.tag==='div'),isWord(attr(attr(ui,'fallback'),'role'),'progressbar')));
  const shown=branch(offer,'yes');
  t.prove('The offer stands after the loader exactly when there is an offer, its component has loaded and nothing failed, and it gets that offer',
    and(eq(offer?.sort==='Choice'?offer.cond:'false',and(w.askGiven,loaded,not(w.failGiven))),bool(shown?.tag==='Dynamic'&&keysOf(shown)==='ask component'),same(attr(shown,'component'),Offer),same(attr(shown,'ask'),w.ask),isNothing(branch(offer,'no'))));

  const drawn=coverDrawings(source);
  t.prove('Compiled covers show the translated loader in every state of a visit, from the first percent to a failure after the lift, and the status region stays the same element',total(drawn.rows));
  t.prove('The cover repeats the loader of index.html: the same elements, ids, classes, words and percentage, so the exchange changes nothing that is seen',bool(drawn.parity));
  t.prove('Every id and class of the loader has a rule in the style sheet of the cover, and only the lifted loader is hidden by one',bool(drawn.styled));
  t.facts={imports:pinned,rows:drawn.rows,static:drawn.static};
  return t;
}
const shape=n=>n.text!==undefined?(n.text.trim()||n.text):[n.tag,n.attrs.id??'',[...n.classes].join(' '),n.attrs.role??'',String(n.attrs['aria-hidden']??''),...n.kids.map(shape)];
function coverDrawings(source){
  const rows=[],start={status:'loading',progress:0,label:'Preparing room'},w=opened(source,{room:start});
  w.first();
  const loader=()=>below(plain(w.root)).find(n=>n.attrs.id==='loader');
  const join=n=>{const out=[];for(const k of n.kids){if(k.text!==undefined&&out.at(-1)?.text!==undefined)out[out.length-1]={text:out.at(-1).text+k.text};else out.push(k.text!==undefined?k:{...k,kids:join(k)});}return out;};
  const tidy=n=>({...n,kids:join(n)});
  const html=source.read('index.html'),at=html.indexOf('<div id="loader">'),convert=n=>n.nodeName==='#text'?{text:n.value}:{tag:n.tagName,attrs:Object.fromEntries(n.attrs.filter(a=>a.name!=='class').map(a=>[a.name,a.value])),
    classes:(n.attrs.find(a=>a.name==='class')?.value??'').split(' ').filter(Boolean),kids:n.childNodes.filter(c=>c.nodeName!=='#text'||c.value.trim()||!c.value.includes('\n')).map(convert)};
  const fixed=convert(parseFragment(html.slice(at)).childNodes[0]),mine=tidy(loader()),bare=n=>JSON.stringify(shape(n)).replace('"progressbar"','""');
  const parity=at>0&&bare(fixed)===bare(mine);
  const css=rules(source.read(files.css)),named=[...new Set([fixed,...below(fixed)].flatMap(n=>[...(n.attrs.id?['#'+n.attrs.id]:[]),...n.classes.map(c=>'.'+c)]))];
  const styled=named.filter(k=>!['#progress','#what','#pct'].includes(k)).every(k=>css.some(r=>r.selectors.includes(k)))
    &&css.some(r=>r.selectors.split(',').some(s=>s.trim()==='#loader.done')&&r.style.visibility==='hidden')&&css.filter(r=>r.selectors.split(',').some(s=>s.trim()==='#loader')&&/hidden|none/.test((r.style.visibility??'')+(r.style.display??''))).length===0;
  const region=w.raw('what');
  const see=(name,want)=>{
    const l=loader(),what=l&&below(l).find(n=>n.attrs.id==='what'),pct=l&&below(l).find(n=>n.attrs.id==='pct'),look=w.look(),host=what?.attrs;
    const same=!!region&&w.raw('what')===region&&host?.role==='status';
    const got=[look.done,look.failed??'',look.hidden??'',look.words,pct&&textOf(pct),look.bar];
    rows.push({name,got,ok:same&&JSON.stringify(got)===JSON.stringify(want)&&w.errors.length===0});
  };
  see('start',[false,'','','Preparing room','0','progressbar']);
  for(const [p,s] of [[.004,'0'],[.005,'1'],[.494,'49'],[.996,'100']]){w.set('room',{id:null,status:'loading',progress:p,label:' Words $& <b> '});see('progress '+p,[false,'','',' Words $& <b> ',s,'progressbar']);}
  w.set('room',{id:null,status:'loading',progress:0,label:''});see('no label',[false,'','','','0','empty']);
  w.set('room',{id:null,status:'failed',progress:.3,label:'x'});see('failed status alone',[false,'','','x','30','progressbar']);
  w.set('room',{id:'a',status:'ready',progress:1,label:'x'});see('ready',[true,'','true','x','100','progressbar']);
  w.frame();see('ready with the UI SDK bar',[true,'','true','x','100','ui']);
  w.set('room',{id:null,status:'loading',progress:.1,label:'y'});see('next room',[false,'','','y','10','ui']);
  w.set('room',{id:'b',status:'ready',progress:1,label:'z'});
  w.call(()=>w.mounted.fail(' FIRST '));see('failure after the lift',[false,'true','',' FIRST ','100','ui']);
  w.call(()=>w.mounted.fail('second'));see('second failure',[false,'true','',' FIRST ','100','ui']);
  w.end();
  const e=opened(source,{room:{status:'ready',label:'z',progress:1}});
  e.first();e.call(()=>e.mounted.fail(''));
  rows.push({name:'empty failure',got:[e.look().done,e.look().failed,e.look().words],ok:!e.look().done&&e.look().failed==='true'&&e.look().words===''});e.end();
  return {rows,parity,styled,static:named};
}

export function openingCoverLoads(source){
  const t=new Theory('opn-cover-loads','The late parts of the cover: the bar after the first frame and the offer when there is one','QF_LIRA'),M=engine(t,source),E=err(t);
  const w=coverWorld(source,t,M,E);
  const c=M.probe(()=>M.apply({sort:'Function',node:fn(w.tree,'Cover'),env:w.env},[w.props],'true'));
  const [barSignal,offerSignal]=M.signals,frameFn=argsOf(c,'onFrame')[0],env=frameFn?.env??{},gone=env.gone??cell(MISSING),offerAsked=env.asked??cell(MISSING),starts=[gone.value,offerAsked.value];
  t.prove('Drawing the cover asks for nothing: it only waits for one frame, plans its cleanup and watches the offer and the lift',
    and(clean(c),once(c,'onFrame'),once(c,'onCleanup'),bool(effects(c,'import').length===0&&effects(c,'createEffect').length===2),isBool(starts[0],'false'),isBool(starts[1],'false'),isNothing(barSignal?.args[0],false),isNothing(offerSignal?.args[0],false)));
  const lift=argsOf(c,'createEffect',1);
  t.prove('The previews are released by the effect that follows the lift of the cover',and(bool(lift.length===2),same(lift[0],env.done),same(lift[1],w.env.releasePreview)));

  const isGone=t.bool('coverGone');
  gone.value=Bool(isGone);
  const tick=M.call(frameFn,'Cover.firstFrame',[],{notes:BODY+IMPORT+'station.onFrame calls the function after each drawn frame until the function that it returned is called (Station contract).'}),bars=effects(tick,'then')[0];
  t.prove('The first frame ends its own subscription and then asks once for the bar of the UI SDK, unless the cover is gone',
    and(clean(tick),bool(sequence(tick)==='stop frame import then'),once(tick,'stop frame'),asked(tick,'../ui/Progress.tsx',not(isGone)),bool(bars?.args.length===2)));
  const Progress=object('Progress',{},{open:true}),got=M.call(bars?.args[0],'Cover.barLoaded',[object('bar module',{Progress},{open:true})],{notes:BODY+SOLID}),put=effects(got,'write')[0];
  const keep=M.call(put?.args[0],'Cover.keepBar',[UNDEFINED],{notes:BODY+'The component is returned and not called.'});
  t.prove('The loaded bar is stored as the component that it is exactly while the cover is there',and(clean(got,keep),once(got,'write',not(isGone)),same(put?.signal,barSignal),same(keep.value,Progress)));
  const missed=M.call(bars?.args[1],'Cover.barLost',[E.e],{notes:BODY+'The plain bar stays.'});
  t.prove('A bar that does not load changes nothing, so the plain bar stays',and(clean(missed),bool(!!missed.env&&bars?.args[1]?.sort==='Function'&&missed.effects.length===0)));
  const end=M.call(argsOf(c,'onCleanup')[0],'Cover.cleanup',[],{notes:BODY+SOLID});
  t.prove('The cleanup marks the cover as gone and ends the wait for the first frame',and(clean(end),eq(holds(gone.value),'true'),bool(sequence(end)==='assign stop frame')));

  const [watch,act]=argsOf(c,'createEffect',0),was=t.bool('offerAskedBefore'),wanted=t.bool('offerWanted');
  const watched=M.call(watch,'Cover.offerWanted',[],{notes:BODY+WORLD});
  offerAsked.value=Bool(was);
  const wish=M.call(act,'Cover.offerEffect',[Bool(wanted)],{notes:BODY+SOLID+IMPORT}),result=effects(wish,'then')[0];
  t.prove('The offer component is asked for exactly at the first offer, and never again',
    and(clean(watched,wish),isBool(watched.value,w.askGiven),asked(wish,'./Offer.tsx',and(wanted,not(was))),eq(holds(offerAsked.value),or(was,wanted)),bool(sequence(wish)==='assign import then'&&result?.args.length===2)));
  const Offer=object('Offer',{},{open:true}),given=M.call(result?.args[0],'Cover.offerLoaded',[object('offer module',{Offer},{open:true})],{notes:BODY+SOLID}),stored=effects(given,'write')[0];
  const held=M.call(stored?.args[0],'Cover.keepOffer',[UNDEFINED],{notes:BODY+'The component is returned and not called.'});
  t.prove('The loaded offer is stored as the component that it is',and(clean(given,held),once(given,'write'),same(stored?.signal,offerSignal),same(held.value,Offer)));
  const refused=M.call(result?.args[1],'Cover.offerLost',[E.e],{notes:BODY+'page.fail is the fail function of boot.ts (theory opn-failures executes it).'});
  const reason=M.exec(find(w.tree,'why'),'why',w.env,[E.e],{digest:'4121665d2d17a3a4290041c2f5f72e90ac84706a2d664565bd3f483f23b9ea4a',notes:BODY+'e.message of an Error is a text, and String(e) describes any other value.'});
  t.prove('An offer that does not load reports one failure of the page, which starts with ERROR and gives the reason: the message of an error, or the text of any other value',
    and(clean(refused,reason),sameText(reason.value,E.why),bool(sequence(refused)==='page.fail'&&argsOf(refused,'page.fail').length===1),sameText(argsOf(refused,'page.fail')[0],tpl('ERROR: the offer did not load: ',E.why))));

  const rows=[],row=(name,ok,log)=>rows.push({name,ok:!!ok,log});
  const late=(name,broken)=>{
    const x=opened(source,{broken});x.first();
    const early=x.look().bar+x.log.filter(l=>l==='import progress').length;
    x.frame();x.frame();x.frame();
    row(name,early==='progressbar0'&&x.look().bar===(broken?'progressbar':'ui')&&x.log.filter(l=>l==='import progress').length===1&&x.ticks.size===0&&x.errors.length===0&&x.look().failed===undefined,x.log);
    x.end();
  };
  late('bar after the first frame');late('bar that does not load',{progress:true});
  {const x=opened(source);x.first();for(const f of Array.from(x.ticks))f();x.mounted.dispose();x.settle();row('bar after the disposal',x.errors.length===0&&x.log.includes('import progress')&&!x.look().loader,x.log);}
  {const x=opened(source);x.first();x.end();row('disposal before the first frame',x.ticks.size===0&&!x.log.includes('import progress')&&x.errors.length===0,x.log);}
  t.prove('Compiled covers draw the plain bar until the first frame, load the bar of the UI SDK once, keep the plain bar when that fails and set nothing after the disposal',total(rows));
  t.facts={rows};
  return t;
}

export function openingPreview(source){
  const tree=source.tree(files.cover),t=new Theory('opn-preview','The pictures of the approach are released once the cover is lifted and no longer seen'),M=engine(t,source),L=s=>M.lits.code(s);
  const ready=t.bool('coverLifted'),there=t.bool('transitThere'),visibility=text(t.int('computedVisibility')),some=t.bool('anyPicture'),image=t.bool('pictureHasImage'),sources=t.bool('anySource'),tickId={sort:'Int',code:t.int('frameRequest')};
  const drop=name=>host(name,(args,g)=>{M.emit(name,g,{args});return UNDEFINED;});
  const img=object('img',{removeAttribute:drop('img.removeAttribute')},{open:true,given:image}),src=object('source',{removeAttribute:drop('source.removeAttribute')},{open:true});
  const pick=(value,q)=>host('query',(args,g)=>{M.emit('query',g,{args});return args.length===1&&args[0].value===q?value:MISSING;});
  const picture=object('picture',{querySelector:pick(img,'img'),querySelectorAll:pick(each('sources',src,sources),'source'),remove:drop('picture.remove')},{open:true});
  const cover=object('transit',{addEventListener:drop('listen'),removeEventListener:drop('unlisten'),querySelectorAll:pick(each('pictures',picture,some),'picture[data-room]')},{open:true,given:there});
  const env=scopeOf(M.hosts,{document:object('document',{getElementById:host('getElementById',(args,g)=>{M.emit('look up',g,{args});return cover;})},{open:true}),
    getComputedStyle:host('getComputedStyle',args=>args.length===1&&args[0]===cover?object('style',{visibility},{open:true}):MISSING),
    requestAnimationFrame:host('requestAnimationFrame',(args,g)=>{M.emit('next frame',g,{args});return tickId;}),cancelAnimationFrame:drop('cancel frame')});
  const DOM='getComputedStyle gives the present visibility of the element. querySelectorAll gives the matching elements in document order, and removing one does not change the list; one picture and one source stand for each of them. transitionend is sent to the element whose transition ends and rises to its ancestors. ';
  const r=M.exec(fn(tree,'releasePreview'),'releasePreview',env,[Bool(ready)],{digest:'49600117591dce4699e0ce1f1e11dc292a6a9d43ec2a6be90de44afeccf68cf9',notes:BODY+DOM+SOLID+'src/flight/transit.ts owns #transit and shows and hides it with the class of the loader (theories of proofs/transit.mjs).'}),act=and(ready,there);
  t.prove('Only a lifted cover with a transit element waits: for the end of a transition of that element and for the next frame',
    and(clean(r),bool(sequence(r)==='look up listen next frame'),once(r,'listen',act),once(r,'next frame',act),isWord(argsOf(r,'look up')[0],'transit'),isWord(argsOf(r,'listen')[0],'transitionend'),bool(argsOf(r,'listen').length===2&&branch(r.env.cover,'yes')===cover)));
  r.env.cover=cover;
  const clear=argsOf(r,'listen')[1],given=t.bool('byEvent'),own=t.bool('ownTransition'),event=object('event',{target:choose(own,cover,object('child',{},{open:true}))},{open:true,given,nil:'false'});
  const base=act,c=M.call(clear,'releasePreview.clear',[event],{notes:BODY+DOM+'The event is absent when the next frame calls it.'}),hidden=eq(visibility.code,L('hidden')),go=and(hidden,or(not(given),own));
  const under=x=>implies(base,x),safe=and(...c.unmodelled.map(()=>'false'),...c.faults.map(f=>under(not(f.when)))),occurs=(name,when)=>effects(c,name).length===1?under(eq(did(c,name),when)):'false';
  t.prove('The previews are cleared only while the transit element is invisible, at the next frame or at the end of its own transition, never at that of a child, and then the listener is removed',
    and(safe,occurs('unlisten',go),isWord(argsOf(c,'unlisten')[0],'transitionend'),same(argsOf(c,'unlisten')[1],clear)));
  t.prove('Each picture of a room loses the address of its image and of every source and is then removed whole',
    and(safe,occurs('img.removeAttribute',and(go,some,image)),occurs('source.removeAttribute',and(go,some,sources)),occurs('picture.remove',and(go,some)),isWord(argsOf(c,'img.removeAttribute')[0],'src'),isWord(argsOf(c,'source.removeAttribute')[0],'srcset'),
      before(c,'img.removeAttribute','picture.remove'),before(c,'source.removeAttribute','picture.remove')));
  const tick=M.call(argsOf(r,'next frame')[0],'releasePreview.tick',[],{notes:BODY+DOM});
  t.prove('The next frame clears without an event, so exactly when the transit element is invisible by then',
    and(...tick.unmodelled.map(()=>'false'),...tick.faults.map(f=>under(not(f.when))),under(eq(did(tick,'picture.remove'),and(hidden,some)))));
  const undo=branch(r.value,'no')?.sort==='Function'?branch(r.value,'no'):branch(r.value,'yes')?.sort==='Function'?branch(r.value,'yes'):r.value,e=M.call(undo,'releasePreview.cleanup',[],{notes:BODY+DOM+SOLID});
  t.prove('The cleanup cancels the same frame request and removes the same listener',
    and(bool(e.unmodelled.length===0&&sequence(e)==='cancel frame unlisten'),...e.faults.map(f=>under(not(f.when))),same(argsOf(e,'cancel frame')[0],tickId),isWord(argsOf(e,'unlisten')[0],'transitionend'),same(argsOf(e,'unlisten')[1],clear)));

  const rows=[],pictureOf=(name,attrs)=>new Elem('picture',attrs,[new Elem('source',{srcset:name+'.avif'}),new Elem('source',{srcset:name+'.webp'}),new Elem('img',{src:name+'.jpg'})]);
  const play=(name,script,want)=>{
    const anim=frames(),errors=[],style={visibility:'visible'},a=pictureOf('a',{'data-room':'writing'}),b=pictureOf('b',{'data-room':''}),figure=pictureOf('figure',{}),bareImg=new Elem('picture',{'data-room':'bare'}),article=new Elem('section',{class:'first-article'},[figure]),transit=new Elem('div',{id:'transit'},[a,b,article,bareImg]);
    const body=new Elem('body',{},[transit]);
    const exposed={read:p=>p===files.cover?source.read(p)+'\nexport { releasePreview };':source.read(p),tree:p=>source.tree(p)},v=createView(exposed,{globals:{document:{getElementById:id=>body.querySelector('#'+id)},getComputedStyle:()=>style,...anim.globals},modules:Object.fromEntries(['src/app/state/page.ts','src/app/state/station.ts','@solidjs/web'].map(k=>[k,{}]))});
    let undo;const release=on=>{undo=shielded(errors,()=>v.load(files.cover).releasePreview(on));};
    const trace=[],note=()=>trace.push([a,b,bareImg].filter(p=>p.connected).length);
    shielded(errors,()=>script({release,anim,style,transit,child:a,note,undo:()=>undo?.()}));
    const emptied=[a,b].every(p=>!p.connected&&p.kids.length===3&&p.querySelectorAll('[src], [srcset]').length===0),whole=[a,b].every(p=>p.connected&&p.querySelectorAll('[src], [srcset]').length===3);
    rows.push({name,trace,ok:errors.length===0&&JSON.stringify(trace)===JSON.stringify(want)&&(want.at(-1)===0?emptied:whole)&&figure.connected&&figure.querySelectorAll('[src], [srcset]').length===3&&article.connected&&transit.listeners.length===0&&anim.asked.length===0});
  };
  play('invisible at the next frame',w=>{w.release(true);w.note();w.style.visibility='hidden';w.anim.run();w.note();},[3,0]);
  play('at the end of its own transition',w=>{w.release(true);w.anim.run();w.note();w.transit.fire('transitionend');w.note();w.style.visibility='hidden';w.transit.fire('transitionend',w.child);w.note();w.transit.fire('transitionend');w.note();w.transit.fire('transitionend');w.note();},[3,3,3,0,0]);
  play('cancelled by the next room',w=>{w.release(true);w.undo();w.style.visibility='hidden';w.anim.run();w.transit.fire('transitionend');w.note();},[3]);
  play('cancelled during the transition',w=>{w.release(true);w.anim.run();w.undo();w.style.visibility='hidden';w.transit.fire('transitionend');w.note();},[3]);
  play('cover down',w=>{w.release(false);w.style.visibility='hidden';w.anim.run();w.transit.fire('transitionend');w.note();},[3]);
  t.prove('Compiled releases empty and remove every picture of a room, at each step of these visits only when it is due, and leave the pictures of the first article whole',total(rows));
  const css=rules(source.read(files.css)),lifted=css.filter(x=>x.selectors.includes('body:has(#loader.done) > #transit')&&!x.selectors.includes('destination'));
  t.prove('The style sheet makes the transit element invisible exactly through the class of the lifted loader, by a transition of its own or, with reduced motion, at once',
    bool(lifted.some(x=>!x.media&&x.style.visibility==='hidden'&&/visibility 0s \.58s/.test(x.style.transition??''))&&lifted.some(x=>/prefers-reduced-motion: reduce/.test(x.media??'')&&x.style.transition==='none')));
  t.facts={rows};
  return t;
}

export function openingReader(source){
  const tree=source.tree(files.reader),t=new Theory('opn-reader','The reader region: a hidden place from the start, its frame at the first reading, and what it prepares early'),M=engine(t,source),E=err(t),L=s=>M.lits.code(s),empty=L('');
  const pinned=pinImports(source,tree,'Reader region imports','9f99f050788c54b8b6b8a7794dc9e6f7673a22cf567e50e0e102e6566ab37cd9');
  const first=text(t.int('firstPath')),pathOf=new Map();
  const word=(name,nil='true')=>{const code=t.int(name),given=t.bool(name+'Given');return text(code,{present:given,truthy:and(given,ne(code,empty)),nil});};
  const cut=v=>{if(!pathOf.has(v.code)){const p=t.int('pathWithoutAnchor'+pathOf.size);t.assume(implies(eq(v.code,empty),eq(p,empty)),...[...pathOf].map(([code,q])=>implies(eq(code,v.code),eq(q.code,p))));pathOf.set(v.code,text(p,{truthy:ne(p,empty)}));}return pathOf.get(v.code);};
  M.methods.split=v=>host('split',args=>args.length===1&&args[0].value==='#'?object('parts',{},{at:k=>k.sort==='Int'&&k.code==='0'?cut(v):MISSING}):MISSING);
  const state=text(t.int('readerState')),now=object('reader info',{state,url:word('readerUrl')},{open:true}),reading=t.bool('pageHasReading');
  const item=object('focused',{canRead:Bool(t.bool('canRead')),reads:Bool(t.bool('isReading')),offeredPath:word('offeredPath','false')},{given:t.bool('somethingFocused'),open:true});
  const saver=t.bool('dataSaver'),connection=object('connection',{saveData:Bool(saver)},{given:t.bool('connectionKnown'),nil:'false',open:true}),words=text(t.int('readerName'));
  const stops={reader:M.say('stop reader'),focused:M.say('stop focused')};
  const station=object('station',{reader:object('reader',{get:host('get',()=>now),subscribe:M.say('subscribe reader',stops.reader)},{open:true}),focused:object('focused value',{get:host('get',()=>item),subscribe:M.say('subscribe focused',stops.focused)},{open:true})},{open:true});
  const env=scopeOf(M.hosts,E.env,{FIRST_PATH:first,useStation:host('useStation',()=>object('station value',{station},{open:true})),useContent:host('useContent',()=>object('content',{reader:object('reader words',{label:words},{open:true})},{open:true})),
    usePage:host('usePage',()=>object('page',{fail:M.say('page.fail')},{open:true})),navigator:object('navigator',{connection},{open:true}),import:imports(M),
    document:object('document',{documentElement:object('html',{classList:object('classes',{contains:host('contains',args=>args.length===1&&args[0].value==='reading'?Bool(reading):MISSING)},{open:true})},{open:true})},{open:true})});
  const has=t.bool('frameLoaded'),Frame=object('Reader',{},{open:true,given:has,nil:'false'});
  M.first=[Frame];
  const STATION='station.reader and station.focused are Readables: get gives the present value and subscribe calls the function with each later one until the function that it returns is called. ';
  const LINK='The part before the first # of an address is an unknown text, empty for an empty address. FIRST_PATH is the path of the page that was loaded (reader/port.ts). viewFor is proved in proofs/hostLogic.mjs: it forgets a failed request, so asking again fetches again. ';
  const m=M.exec(fn(tree,'ReaderRegion'),'ReaderRegion',env,[],{digest:'3fa926dc132cdebcb21b71874762603eb3ad63241bf927fe14818995b39fa8b7',notes:BODY+SOLID+RUN+STATION+'usePage and useContent give the values of main.tsx. The settled callback is accounted separately.'});
  const show=kid(m.value,0),place=branch(show,'no'),frame=branch(show,'yes');
  t.prove('The reader has its place from the first moment: a hidden region with the name of the reader, which gives way to the frame exactly when that has loaded',
    and(clean(m),once(m,'onSettled'),bool(m.value?.tag===''&&m.value.kids.length===1&&frame?.tag==='Dynamic'&&keysOf(frame)==='component'&&place?.tag==='div'&&keysOf(place)==='aria-label hidden id role'&&place.kids.length===0),
      eq(show?.sort==='Choice'?show.cond:'false',has),same(attr(frame,'component'),Frame),isWord(attr(place,'id'),'reader'),isWord(attr(place,'role'),'region'),sameText(attr(place,'aria-label'),words),isBool(attr(place,'hidden'),'true'),isNothing(M.signals[0]?.args[0],false)));
  const s=M.call(argsOf(m,'onSettled')[0],'ReaderRegion.settled',[],{notes:BODY+SOLID+STATION+LINK+IMPORT}),flags={asked:s.env.asked??cell(MISSING),gone:s.env.gone??cell(MISSING)},starts=or(ne(state.code,L('closed')),reading);
  const READER='./Reader.tsx',VIEWS='./views.ts',link=v=>text(choose(v.present,v,text(empty)).code),pathFor=v=>cut(link(v));
  const open=(v,when)=>{const p=pathFor(v);return and(when,ne(p.code,empty),ne(p.code,first.code));};
  const canPrepare=and(item.given,item.props.canRead.code,not(item.props.reads.code),item.props.offeredPath.truthy,not(and(connection.given,saver)));
  const mainLoad=effects(s,'then').filter(e=>e.of.name===READER);
  t.prove('At the start the reader frame is asked for exactly when the reader is not closed or the page opened on a reading, and otherwise only as preparation for a focused thing',
    and(clean(s),bool(mainLoad.length===1&&mainLoad[0].args.length===2),eq(mainLoad[0]?.pc??'false',starts),eq(holds(flags.asked.value),starts),isBool(flags.gone.value,'false')));
  const readied=effects(s,'catch').filter(e=>e.of.name===READER),viewed=asks(s,VIEWS);
  t.prove('What has the focus at the start is prepared at once under the same conditions as later, next to the article of an open reader',
    and(bool(readied.length===1&&viewed.length===2),eq(readied[0]?.pc??'false',and(canPrepare,not(starts))),eq(viewed[0]?.pc??'false',open(now.props.url,starts)),eq(viewed[1]?.pc??'false',open(item.props.offeredPath,canPrepare))));
  t.prove('The region then follows every change of the reader and of the focus with one subscription each',
    and(once(s,'subscribe reader'),once(s,'subscribe focused'),same(argsOf(s,'subscribe focused')[0],s.env.ahead),bool(argsOf(s,'subscribe reader').length===1),before(s,'import','subscribe reader')));

  const was=t.bool('askedBefore'),isGone=t.bool('regionGone'),opens=t.bool('readerOpens'),url=word('askedUrl');
  const p=M.call(s.env.prepare,'ReaderRegion.prepare',[url],{notes:BODY+LINK+IMPORT}),view=effects(p,'then')[0],path=pathFor(url),seen=open(url,'true');
  t.prove('The view of an article is fetched early for its address without the anchor, never for no address and never for the page that was loaded',
    and(clean(p),asked(p,VIEWS,seen),bool(sequence(p)==='import then catch'&&view?.args.length===1&&effects(p,'catch')[0]?.of===view.of.next&&quiet(argsOf(p,'catch')[0]))));
  const fetched=M.call(view?.args[0],'ReaderRegion.prepare.view',[object('views module',{viewFor:M.say('viewFor',M.promise('view'))},{open:true})],{notes:BODY+LINK});
  t.prove('The early fetch asks for exactly that path',and(clean(fetched),bool(sequence(fetched)==='viewFor'&&argsOf(fetched,'viewFor').length===1),sameText(argsOf(fetched,'viewFor')[0],path)));
  const silent=M.call(argsOf(p,'catch')[0],'ReaderRegion.prepare.lost',[E.e],{notes:BODY+'Reader.tsx asks for the article again and shows its own message.'});

  flags.asked.value=Bool(was);
  const a=M.call(s.env.ahead,'ReaderRegion.ahead',[item],{notes:BODY+STATION+LINK+IMPORT}),early=effects(a,'catch').find(e=>e.of.name===READER);
  t.prove('Only a thing that can be read, is no reading already and offers a path is prepared, and never with the data saver: its article, and the frame when it was not asked for yet',
    and(clean(a),asked(a,VIEWS,open(item.props.offeredPath,canPrepare)),asked(a,READER,and(canPrepare,not(was))),bool(!!early&&quiet(early.args[0])&&!effects(a,'then').some(e=>e.of.name===READER)),eq(holds(flags.asked.value),was)));
  const hush=M.call(early?.args[0],'ReaderRegion.ahead.lost',[E.e],{notes:BODY+'want asks for the frame again at the first reading.'});
  t.prove('A preparation that fails says nothing and stops nothing, because the first reading asks again',and(clean(silent,hush),bool(silent.effects.length===0&&hush.effects.length===0)));

  flags.asked.value=Bool(was);
  const w=M.call(s.env.want,'ReaderRegion.want',[Bool(opens),url],{notes:BODY+STATION+LINK+IMPORT}),load=effects(w,'then').find(e=>e.of.name===READER),goes=and(opens,not(was));
  t.prove('The first reading asks once for the frame, also after a failed preparation, with a callback for the frame and one for the failure, and prepares its article',
    and(clean(w),asked(w,READER,goes),asked(w,VIEWS,open(url,goes)),bool(load?.args.length===2&&w.effects[0]?.name==='assign'),eq(holds(flags.asked.value),or(was,opens))));
  const told=M.call(argsOf(s,'subscribe reader')[0],'ReaderRegion.change',[now],{notes:BODY+STATION}),changed=and(ne(state.code,L('closed')),not(or(was,opens)));
  t.prove('Every later state other than closed counts as a reading, with the address of that state',and(clean(told),asked(told,READER,changed),asked(told,VIEWS,open(now.props.url,changed))));

  flags.gone.value=Bool(isGone);
  const Reader=object('Reader',{},{open:true}),ok=M.call(load?.args[0],'ReaderRegion.loaded',[object('reader module',{Reader},{open:true})],{notes:BODY+SOLID}),put=effects(ok,'write')[0],keep=M.call(put?.args[0],'ReaderRegion.keep',[UNDEFINED],{notes:BODY+'The component is returned and not called.'});
  t.prove('The loaded frame takes its place as the component that it is, unless the region is gone',and(clean(ok,keep),once(ok,'write',not(isGone)),same(put?.signal,M.signals[0]),same(keep.value,Reader)));
  const lost=M.call(load?.args[1],'ReaderRegion.lost',[E.e],{notes:BODY+'page.fail is the fail function of boot.ts (theory opn-failures executes it).'});
  t.prove('A frame that does not load reports one failure of the page with the reason, unless the region is gone',
    and(clean(lost),once(lost,'page.fail',not(isGone)),bool(sequence(lost)==='page.fail'&&argsOf(lost,'page.fail').length===1),sameText(argsOf(lost,'page.fail')[0],tpl('ERROR: the reader did not load: ',E.why))));
  const end=M.call(s.value,'ReaderRegion.cleanup',[],{notes:BODY+SOLID+STATION});
  t.prove('The disposal marks the region as gone and ends both subscriptions',and(clean(end),eq(holds(flags.gone.value),'true'),bool(sequence(end)==='assign stop reader stop focused')));

  const {rows}=readerRuns(source);
  t.prove('Compiled regions load the frame at the first reading and at no other time, prepare only what may be prepared, ask again after a failed preparation and stay silent after the disposal',total(rows));
  t.facts={imports:pinned,rows};
  return t;
}
function readerRuns(source){
  const rows=[],count=(x,l)=>x.log.filter(y=>y===l).length,row=(name,ok,x)=>rows.push({name,ok:!!ok&&x.errors.length===0,log:x.log});
  const start=o=>{const x=opened(source,o);x.first();return x;},thing={canRead:true,reads:false,offeredPath:'/blog/B/#Part'};
  for(const state of ['closed','scanning','open'])for(const reading of [false,true]){
    const x=start({reader:{state,url:state==='closed'?null:'/blog/A/#x#y'},reading}),open=state!=='closed'||reading;
    row(state+(reading?' on a reading':''),count(x,'import reader')===(open?1:0)&&x.look().reader===(open?'frame':'host')&&x.log.filter(l=>l.startsWith('view ')).join()===(state==='closed'?'':'view /blog/A/'),x);
    x.set('reader',{state:'closed',url:null});const n=count(x,'import reader');
    x.set('reader',{state:'scanning',url:'/blog/C/'});x.set('reader',{state:'open',url:'/blog/D/'});
    row('later change after '+state+reading,n===(open?1:0)&&count(x,'import reader')===1&&x.look().reader==='frame',x);x.end();
  }
  for(const url of ['/first/','/first/#part','','#part',null]){const x=start({reader:{state:'scanning',url}});row('no view for '+url,!x.log.includes('import views')&&x.look().reader==='frame',x);x.end();}
  for(const [name,item,options,want] of [['readable',thing,{},[1,1]],['data saver',thing,{saveData:true},[0,0]],['cannot be read',{...thing,canRead:false},{},[0,0]],['already a reading',{...thing,reads:true},{},[0,0]],['no path',{...thing,offeredPath:''},{},[0,0]],
    ['missing path',{canRead:true,reads:false},{},[0,0]],['path of the page',{...thing,offeredPath:'/first/#a'},{},[1,0]]]){
    const x=start(options);x.set('focused',item);
    row('focus '+name,count(x,'import reader')===want[0]&&x.log.filter(l=>l==='view /blog/B/').length===want[1]&&x.look().reader==='host'&&x.look().failed===undefined,x);x.end();
  }
  {const x=start({broken:{reader:true,article:true}});x.set('focused',thing);const quietly=x.look().failed===undefined&&!x.log.some(l=>/^(?:error|unhandled)/.test(l));x.broken.reader=false;x.set('reader',{state:'scanning',url:'/blog/B/'});
    row('second attempt after a failed preparation',quietly&&count(x,'import reader')===2&&x.look().reader==='frame'&&x.look().failed===undefined,x);x.end();}
  {const x=start({broken:{reader:true}});x.set('focused',thing);x.set('reader',{state:'scanning',url:'/blog/B/'});
    row('second attempt fails too',count(x,'import reader')===2&&x.look().failed==='true'&&x.log.includes('error ERROR: the reader did not load: no reader'),x);x.end();}
  for(const broken of [false,true]){const x=start({broken:{reader:broken}});shielded(x.errors,()=>{x.values.reader.set({state:'scanning',url:'/blog/B/'});x.mounted.dispose();});x.settle();x.values.reader.set({state:'open',url:'/blog/E/'});x.values.focused.set(thing);x.settle();
    row('disposal before the frame arrives'+(broken?' or fails':''),!x.log.some(l=>/^(?:error|plain|unhandled)/.test(l))&&!x.look().loader&&count(x,'import reader')===1,x);}
  return {rows};
}

const addressesToTry=['/','/about/','/blog/a-post/?q=1#part','/?view=orbit','/portfolio/?model=clock&try=1','/%E0%A4%A','/%','/caf\u00e9/?q=%zz#%','/a b/','/a/?b=1&b=2&__proto__=3','/constructor/','/./a/../b/','/A/B/','/*rest','/:id','/index.html','/'+'x'.repeat(4000),'/#//','/?//','/blog/%E0%A4%A/','/blog/%E0%A4%A/?q=%E0%A4%A#%E0%A4%A','/blog/%2F%2e%2E%00/','/blog/'+'%F0%9F%9A%80'.repeat(9000)+'/','/blog/\ud800/','/blog/a/;x=1','/blog/a:b@c/'];
export function openingRouter(source){
  const tree=source.tree(files.router),t=new Theory('opn-router','The router reports every address of the page to the shell and writes the addresses of the shell unchanged'),M=engine(t,source);
  const pinned=pinImports(source,tree,'Router imports','11f24a853a97b83b52a926cfd2e94fc057d36f0a3a41b17aa76b2211ee047bab');
  const sink=object('sink',{attach:M.say('attach'),arrived:M.say('arrived')},{open:true}),part=n=>text(t.int(n)),[path,search,hash]=['pathname','search','hash'].map(part),history=object('history',{},{open:true});
  const context=object('SinkContext',{},{open:true}),made=object('Router',{},{open:true});
  const env=scopeOf(M.hosts,{SinkContext:context,useContext:host('useContext',([c])=>c===context?sink:MISSING),useLocation:host('useLocation',()=>object('location',{pathname:path,search,hash},{open:true})),useNavigate:host('useNavigate',()=>M.say('navigate')),createRouter:M.say('createRouter',made)});
  env.Place={sort:'Function',node:fn(tree,'Place'),env};
  const LIB='The pinned @solidjs/router '+routerVersion()+' is executed in the replays. useLocation gives the address of the router and useNavigate the function that changes it. ';
  const p=M.exec(fn(tree,'Place'),'Place',env,[],{digest:'58ce73570b6d19eb9fa074836ae8016eeeb2bedde4dfb086967d2d067b550b7b',notes:BODY+SOLID+LIB+'The context gives the sink that addressRouter provides. attach and arrived are the AddressSink of boot.ts, proved in proofs/dispatch.mjs.'});
  t.prove('The place of the router gives the shell its writer at once and watches the address, and it draws nothing',
    and(clean(p),bool(sequence(p)==='attach createEffect'&&argsOf(p,'attach').length===1&&argsOf(p,'createEffect').length===2),isNothing(p.value,true)));
  const url=part('writtenAddress'),replace=t.bool('replaceEntry'),write=M.call(argsOf(p,'attach')[0],'Place.write',[url,Bool(replace)],{notes:BODY+LIB}),options=argsOf(write,'navigate')[1];
  t.prove('The writer hands the address on unchanged with the given choice to replace the entry, without resolving it against the page and without scrolling',
    and(clean(write),bool(sequence(write)==='navigate'&&argsOf(write,'navigate').length===2&&keysOf(options)==='replace resolve scroll'),sameText(argsOf(write,'navigate')[0],url),isBool(field(options,'replace'),replace),isBool(field(options,'resolve'),'false'),isBool(field(options,'scroll'),'false')));
  const [watch,tell]=argsOf(p,'createEffect'),address=M.call(watch,'Place.address',[],{notes:BODY+LIB}),heard=part('newAddress'),report=M.call(tell,'Place.arrived',[heard],{notes:BODY+SOLID});
  t.prove('The reported address is the path, then the query, then the hash, and the shell hears each new one once as it is',
    and(clean(address,report),sameText(address.value,tpl(path,search,hash)),bool(sequence(report)==='arrived'&&argsOf(report,'arrived').length===1),sameText(argsOf(report,'arrived')[0],heard)));
  const r=M.exec(fn(tree,'addressRouter'),'addressRouter',env,[history,sink],{digest:'4a2527185180b47e94e179c2194e46f40dfbfbfb53d08eded646712a549b0d20',notes:BODY+LIB}),config=argsOf(r,'createRouter')[0],routes=field(config,'routes'),route=routes?.items?.[0];
  t.prove('There is one route for the rest of any path, which draws the place, and the router leaves ordinary links alone and uses the history of the shell',
    and(clean(r),bool(sequence(r)==='createRouter'&&argsOf(r,'createRouter').length===1&&keysOf(config)==='explicitLinks history routes'&&routes?.items?.length===1&&keysOf(route)==='component path'),isWord(field(route,'path'),'*rest'),same(field(route,'component'),env.Place),isBool(field(config,'explicitLinks'),'true'),same(field(config,'history'),history)));
  const a=M.call(r.value,'Addresses',[],{notes:BODY+LIB+'The tag Router stands for the component that createRouter made, a local constant.'}),inner=kid(a.value,0),children=object('children',{},{open:true}),drawn=M.call(kid(inner,0),'Addresses.route',[object('route',{children},{open:true})],{notes:BODY+LIB});
  t.prove('The router component provides the sink of the shell and draws what its route draws',
    and(clean(a,drawn),bool(a.value?.tag==='SinkContext'&&keysOf(a.value)==='value'&&a.value.kids.length===1&&inner?.tag==='Router'&&keysOf(inner)===''),same(attr(a.value,'value'),sink),same(drawn.value,children)));

  const {rows,awkward,gaps,returned}=routerRuns(source);
  t.prove('With the real router the shell gets the writer once and hears the first address, every written one and every step back or forward once, in order, while a write of the present address changes nothing',total(rows));
  t.prove('With the real router no address of this list throws or fails, neither with a plain history nor with the history of the site and an entry state of another page: broken escapes, other alphabets, spaces, strange query names, patterns and long paths are all reported',total(awkward));
  t.goal('A path with an empty segment, also one that a browser makes from backslashes, matches no route, so the router neither attaches to the shell nor reports the address',bool(gaps.every(g=>g.unheard)),'sat','boundary');
  t.prove('A page that starts at a path with an empty segment is not failed by the router, and the router attaches when an ordinary address follows',and(bool(gaps.length>0),total(gaps),total(returned)));
  t.facts={imports:pinned,version:routerVersion(),rows,awkward:awkward.map(x=>[x.name.slice(0,40),x.ok]),gaps};
  return t;
}
function pageHistory(source,start){
  const location={},go=u=>{const {pathname,search,hash}=new URL(u,'http://station.test');Object.assign(location,{pathname,search,hash});},change=function(state,_,u){this.state=state;if(u!==undefined)go(u);};
  go(new URL(start,'http://station.test').href);
  const history={state:{arcadiaReader:'x',arcadiaStop:7,_depth:'far',other:null},length:50,pushState:change,replaceState:change};
  return createView(source,{globals:{history,location,URL,addEventListener(){},removeEventListener(){}}}).load('src/app/routes/history.ts').stationHistory();
}
function routerWorld(source,start,site=false){
  const pack=routerPackage({path:start}),errors=[],view=createView(source,{modules:{'@solidjs/router':pack.router}}),history=site?pageHistory(source,start):pack.router.memoryHistory(start),w={heard:[],log:[],errors,history,pack,sets:[]};
  const set=history.set;history.set=x=>{w.sets.push([x.value,!!x.replace]);return set(x);};
  const sink={attach:f=>{w.log.push('attach');w.write=f;},arrived:a=>{w.log.push('arrived');w.heard.push(a);}};
  const step=f=>{shielded(errors,f);shielded(errors,()=>view.flush());shielded(errors,()=>view.flush());};
  let m;
  step(()=>{const A=view.load(files.router).addressRouter(history,sink);m=view.mount(()=>{const b=view.renderer.createElement('main');view.renderer.insert(b,()=>solid.createComponent(A,{}));return b;});});
  return Object.assign(w,{step,end:()=>step(()=>m?.dispose())});
}
function routerRuns(source){
  const rows=[],row=(name,ok,w)=>rows.push({name,ok:!!ok&&w.errors.length===0&&w.pack.page.errors.length===0});
  {
    const w=routerWorld(source,'/blog/?shot=hero#Top'),list=['/blog/?shot=hero#Top'];
    row('start',w.heard.join()===list.join()&&w.log.join()==='attach,arrived'&&w.sets.length===0,w);
    for(const [to,replace] of [['/A/b/?x=1&y=%20#H',false],['/A/b/?x=1&y=%20#H2',true],['/A/b/',false],['/c/',true]]){
      w.step(()=>w.write?.(to,replace));list.push(to);
      row('write '+to,w.heard.join()===list.join()&&w.history.get()===to&&JSON.stringify(w.sets.at(-1))===JSON.stringify([to,replace]),w);
    }
    w.step(()=>w.write?.('/c/',false));row('write the present address',w.heard.join()===list.join()&&w.sets.length===4,w);
    w.step(()=>w.history.back());list.push('/A/b/?x=1&y=%20#H2');row('back',w.heard.join()===list.join(),w);
    w.step(()=>w.history.forward());list.push('/c/');row('forward',w.heard.join()===list.join()&&w.log.filter(l=>l==='attach').length===1,w);
    w.end();w.step(()=>w.history.back());row('after the disposal',w.heard.length===list.length&&w.pack.page.listeners.length===0,w);
  }
  const encoded=a=>{const u=new URL(a,'http://station.test');return u.pathname+u.search+u.hash;};
  const awkward=[false,true].flatMap(site=>addressesToTry.map(a=>{const w=routerWorld(source,a,site),ok=w.errors.length===0&&w.pack.page.errors.length===0&&w.log.join()==='attach,arrived'&&w.heard.join()===encoded(a);w.end();return {name:(site?'site ':'')+a,ok};}));
  const gaps=[['/a//b/'],['//x/'],['/a//b/',true],['/blog/\\a\\/',true]].map(([a,site])=>{const w=routerWorld(source,a,site),unheard=w.log.length===0,ok=w.errors.length===0&&w.pack.page.errors.length===0;w.end();return {name:(site?'site ':'')+a,unheard,ok};});
  const w=routerWorld(source,'/a//b/');w.step(()=>w.history.set({value:'/about/',replace:false}));
  const returned=[{name:'an ordinary address after /a//b/',ok:w.errors.length===0&&w.log.at(-1)==='arrived'&&w.heard.join()==='/about/'}];w.step(()=>w.write?.('/c/',false));returned.push({name:'a write after it',ok:w.heard.join()==='/about/,/c/'&&w.history.get()==='/c/'});w.end();
  return {rows,awkward,gaps,returned};
}

export function openingLinks(source){
  const t=new Theory('opn-links','Every link of the page is taken by its own component or by the browser, and never by the router');
  const marked=[],links=[];
  for(const [path,,tree] of programFiles(source)){
    if(!path.startsWith('src/app/'))continue;
    for(const n of all(tree,x=>(ts.isJsxOpeningElement(x)||ts.isJsxSelfClosingElement(x))&&x.tagName.getText()==='a')){
      const attrs=Object.fromEntries(n.attributes.properties.map(a=>[a.name?.getText()??'...',a.initializer?.getText()??'true']));
      links.push({path,attrs});
      if('link' in attrs||'...' in attrs)marked.push(path);
    }
    if(/setAttribute\(\s*['"]link['"]|toggleAttribute\(\s*['"]link['"]/.test(tree.text))marked.push(path);
  }
  t.prove('No link of the page layer carries the attribute link, which is the only one that the router would take',bool(links.length>10&&marked.length===0));
  const inReader=p=>p===files.frame||p.startsWith('src/app/components/article/'),kinds=links.map(({path,attrs})=>({path,kind:'onClick' in attrs?'own handler':inReader(path)?'handler of the reader':attrs.target==='"_blank"'?'new window':['"/?view=orbit"','"/station/"'].includes(attrs.href)?'browser':'nobody',href:attrs.href}));
  const reader=source.tree(files.frame),frame=all(reader,n=>ts.isJsxOpeningElement(n)&&n.attributes.properties.some(a=>a.name?.getText()==='id'&&a.initializer?.getText()==='"reader"'))[0];
  t.prove('Every link has a click handler of its own, lies in the reader whose frame handles its links, opens a new window, or leads out of the station page through the browser',
    bool(kinds.every(k=>k.kind!=='nobody')&&frame?.attributes.properties.some(a=>a.name?.getText()==='onClick'&&a.initializer?.getText()==='{onClick}')));
  const w=routerWorld(source,'/about/'),hrefs=['/','/blog/a/','/?view=orbit','/station/','#part','http://evil.test/','/blog/files/a.pdf'],left=hrefs.map(h=>!w.pack.page.link(h));
  const counted=w.sets.length+w.heard.length;let taken=false;
  w.step(()=>{taken=w.pack.page.link('/contact/',{link:''});});
  t.prove('The real router lets the browser follow a click on any link without that attribute, and it takes one with it, so the first claim matters',
    bool(left.every(Boolean)&&counted===1&&taken&&w.heard.at(-1)==='/contact/'&&w.errors.length===0));
  w.end();
  t.facts={links:kinds};
  return t;
}

function bootTail(source,x,{plainPage=true,saveData=false,read=true,scrolled=false,entry}){
  const body=fn(source.tree(files.boot),'boot').body,at=body.statements.findIndex(n=>/^let touched\b/.test(n.getText())),log=[];
  const code=ts.transpileModule('async function tail(){'+body.statements.slice(Math.max(at,0)).map(n=>n.getText()).join('\n')+'}\n;({tail})',{compilerOptions:{target:ts.ScriptTarget.ES2015,module:ts.ModuleKind.None}}).outputText;
  let open=0,most=0,made=0,page=plainPage;
  const mounted={...x.mounted,offer:room=>{open++;made++;most=Math.max(most,open);log.push('offer '+made);const p=x.mounted.offer(room);p.then(()=>{open--;log.push('accepted');});return p;}};
  const context=createContext({Promise:x.Promise,mounted,route:()=>({id:'writing',read:'/blog/a/'}),navigator:{connection:{saveData}},plain:()=>page,addEventListener(){},scrollY:scrolled?500:0,innerHeight:100,scrollTo(){},document:{querySelectorAll:()=>[]},readerPort:{scrollTo(){}},
    entering:saveData?null:entry,enterRoom:()=>{log.push('enter');return entry;},setMode:m=>{log.push('mode '+m);page=m!=='station';},wired:{size(){}},station:{reads:()=>read,setView(){}},readPost:()=>{},exposeLobby:()=>log.push('lobby'),startRoom:(_,later)=>{log.push('start');later();},lead(){},back(){},get failed(){return x.boot.state();}});
  new Script(code).runInContext(context).tail().then(()=>log.push('booted'),e=>log.push('stopped '+(e?.message??e)));
  return {log,counts:()=>({open,most,made}),tail:at>0};
}
function shellRun(x,statements,call,globals){
  const log=[],code=ts.transpileModule('async function part(){'+statements.map(n=>n.getText()).join('\n')+(call?'\nreturn '+call+';':'')+'}\n;({part})',{compilerOptions:{target:ts.ScriptTarget.ES2015,module:ts.ModuleKind.None}}).outputText;
  const context=createContext({Promise:x.Promise,AbortController,Error,busy:()=>false,isRoom:()=>true,inflight:null,selectedModel:'',here:'/',split:v=>v,transit:()=>log.push('transit'),preview:()=>log.push('preview'),route:()=>({id:'writing',read:null}),
    message:e=>e instanceof Error?e.message:String(e?.message??e),fail:x.boot.fail,...globals});
  shielded(x.errors,()=>new Script(code).runInContext(context).part().then(()=>log.push('settled'),e=>log.push('rejected '+e?.message)));
  return {log};
}
export function openingFailures(source){
  const t=new Theory('opn-failures','What a visitor sees when a part of the page does not load: a working page or one clear message, never an endless loader or offer');
  const table={},run=(broken,options={})=>{
    const x=opened(source,{broken:{[broken]:true},room:{label:'Lighting'},...options});
    x.first();x.frame();
    return x;
  },finish=(x)=>{x.set('room',{id:'writing',status:'ready',progress:1,label:'Lighting'});x.call(()=>x.mounted.later());x.idle();},of=(x,re)=>x.log.filter(l=>re.test(l));
  const usual=x=>{const l=x.look();return l.done&&l.failed===undefined&&!x.log.some(m=>m.startsWith('plain')||m.startsWith('unhandled'))&&x.errors.length===0;};
  const failedWith=(x,message)=>{const l=x.look();return !l.done&&l.failed==='true'&&l.hidden===undefined&&l.words===failureText&&!l.offer&&of(x,/^error /).join('|')==='error '+message&&of(x,/^plain /).join()==='plain load'&&x.log.indexOf('active false')>=0&&x.errors.length===0;};
  const note=(name,x,ok)=>{table[name]={ok:!!ok,log:x.log,look:x.look()};x.end();return bool(ok);};
  {const x=run('router');finish(x);t.prove('Without the router the page opens as usual with one warning, and the shell never gets a writer, so it keeps its own',note('router',x,usual(x)&&of(x,/^warn /).join()==='warn The router did not load, so the page keeps the addresses without it: no router'&&x.write===undefined&&!x.log.includes('router attached')));}
  {const x=run('agent');finish(x);t.prove('Without the agent bridge the page opens as usual and only the console says so',note('agent bridge',x,usual(x)&&of(x,/^error /).join()==='error The agent bridge did not start: TypeError: no agent'));}
  {const x=run('progress'),loading=x.look().bar;finish(x);t.prove('Without the bar of the UI SDK the plain bar goes on and the page opens as usual, without a message',note('Progress',x,usual(x)&&loading==='progressbar'&&x.look().bar==='progressbar'&&of(x,/^(?:error|warn) /).length===0));}
  {const x=run('offer');x.call(()=>{x.mounted.offer('writing');});t.prove('Without the offer component the page says that the station did not load, turns into the plain page and shows no offer',note('Offer',x,failedWith(x,'ERROR: the offer did not load: no offer')));}
  {const x=run('reader');x.set('reader',{state:'scanning',url:'/blog/b/'});t.prove('Without the reader frame the page says that the station did not load and turns into the plain page',note('Reader',x,failedWith(x,'ERROR: the reader did not load: no reader')));}
  {const x=run('reader',{page:false,room:{id:'writing',status:'ready',progress:1,label:'x'}});const lifted=x.look().done;x.set('reader',{state:'scanning',url:'/blog/b/'});const l=x.look();
    t.prove('A failure in an open room brings the lifted cover back with the message on a page without standard content, a page that the site does not ship',note('Reader in an open room',x,lifted&&!l.done&&l.failed==='true'&&l.words===failureText&&x.log.includes('cover failure')&&!x.log.some(m=>m.startsWith('plain'))));}
  {const x=run('offer');x.call(()=>{x.mounted.offer('writing');});x.boot.fail('ERROR: again');x.set('room',{id:'writing',status:'ready',progress:1,label:'y'});
    t.prove('A failure stays: neither a second one nor a room that becomes ready later changes the message or lifts the cover',note('after a failure',x,failedWith(x,'ERROR: the offer did not load: no offer')));}

  for(const page of [true,false]){
    const x=opened(source,{page,room:{label:'Lighting'}});x.first();
    const enter=shellRun(x,[fn(source.tree(files.boot),'enterRoom')],'enterRoom("writing")',{station:{...x.station,enter:()=>x.Promise.reject(new TypeError('no room data'))}});
    x.settle();
    const l=x.look(),ok=enter.log.join()==='transit,preview,settled'&&!l.done&&l.failed==='true'&&l.words===failureText&&x.log.includes('error ERROR: no room data')&&x.log.includes(page?'plain load':'cover failure')&&x.errors.length===0;
    t.prove(page?'A first room that does not load ends the wait: the loader stops with the message, and a page with standard content becomes the plain page':'A first room that does not load on a page without standard content, which the site does not ship, shows the message with the ways out over the whole page',note(page?'first room':'first room without standard content',x,ok));
  }
  {
    const x=opened(source),body=fn(source.tree(files.boot),'boot').body.statements,from=body.findIndex(n=>n.getText().startsWith('layer = await')),log=[];
    x.first();
    const never=new x.Promise(()=>{}),run=shellRun(x,body.slice(Math.max(from,0),from+2),null,{pageLayer:x.Promise.reject(new TypeError('no layer')),demo:null,entering:never,layer:null,failed:false,why:'no region',options:{},content:{},sink:{},history:{},cancelEntry:()=>log.push('cancel'),stayPlain:(...a)=>log.push(a.join('|')),station:{setActive:on=>log.push('active '+on),dispose:()=>log.push('dispose')},document:{getElementById:()=>({})}});
    x.settle();
    t.prove('A page layer that does not load asks for the plain page with its reason at once, also while the first room is still on its way',note('page layer',x,from>0&&log.join()==='active false,cancel,The page layer did not start: no layer|load'&&run.log.length===0));
  }

  const article=articleRun(source);
  t.prove('An article that does not load leaves the reader open with the sentence of the content for that, and the reader is reported as ready, so it can be closed',bool(article.ok));
  table['article view']=article;

  const late=[()=>{throw new Error('router threw');},()=>{throw 'router threw';}].map(throwing=>{const x=opened(source,{throwing});x.first();x.call(()=>x.mounted.later());const l=x.look(),ok=l.failed==='true'&&l.words===failureText&&x.log.includes('unhandled router threw')&&!x.log.some(m=>m.startsWith('warn'));x.end();return ok;});
  t.goal('A router that loads but throws is not covered by the warning: it becomes an unhandled rejection, and the page shows its failure message',bool(late.every(Boolean)),'sat','boundary');

  const whole=(options,steps)=>{const v=visited(source,options);for(const s of steps)v[s]();const l=v.look(),r={ok:v.errors.length===0,log:v.log,look:l,plain:l.mode===''&&l.note&&l.mark==='true'&&!l.way&&!l.offer};v.end();return r;};
  const real={'first room':whole({},['layer','broken']),'first room before the page layer':whole({hash:'#skills'},['broken','layer']),'page layer':whole({hash:'#skills'},['noLayer','ready']),Reader:whole({broken:{reader:true}},['layer','ready','read'])};
  t.prove('With the whole shell and the inline script of index.html a first room, a page layer or a reader frame that does not load leaves the standard page with its notice, without the station and without a way into it',bool(Object.values(real).every(r=>r.ok&&r.plain)));
  const moved=whole({path:'/blog/a/',article:true,broken:{reader:true}},['layer','ready','take','read']);
  t.prove('When the article of the page already lies in the reader, such a failure opens the standard page of that article, which then shows the notice',bool(moved.ok&&moved.log.includes('go http://station.test/blog/a/?view=read&failed3d=load')));
  Object.assign(table,Object.fromEntries(Object.entries({...real,'Reader with the article of the page':moved}).map(([k,v])=>['whole shell: '+k,v])));
  t.facts={table:Object.fromEntries(Object.entries(table).map(([k,v])=>[k,{ok:v.ok,log:v.log,look:v.look}]))};
  return t;
}
export function openingLoss(source){
  const t=new Theory('opn-loss','A WebGL context that is lost while the station starts: the real shell, page layer and inline script with stand-ins for the engine, and the start of a room in the real engine with a stand-in for the room loader');
  const rows={},visit=(name,options,steps)=>{
    const v=visited(source,options),looks=steps.map(s=>{v[s]();return v.look();}),r=rows[name]={looks,log:v.log,ok:v.errors.length===0};
    v.end();
    return r;
  };
  const windows=[['before the page layer',['lose','layer']],['after the page layer',['layer','lose']]],places=[['a section',{hash:'#skills'}],['no section',{}]],standard=l=>l.mode===''&&l.note&&!l.way,end=r=>r.looks.at(-1);
  const usual=places.map(([name,o])=>visit('no loss, '+name,o,['layer','ready']));
  t.prove('Without a loss the station opens once the room is ready, with the section of the address in the reader when there is one',
    bool(usual.every(r=>r.ok&&end(r).mode==='station'&&end(r).lifted&&end(r).way&&!end(r).note)&&usual.map(r=>end(r).trace).join(' ')==='read /experience/#skills,start start'));
  const early=windows.flatMap(([at,steps])=>places.map(([place,o])=>{const r=visit('lost '+at+', '+place,o,steps),first=r.looks[steps.indexOf('lose')];return r.ok&&standard(first)&&first.mark==='true'&&standard(end(r))&&r.log.filter(l=>l==='warn The graphics context was lost.').length===1;}));
  t.prove('A context that is lost before the first room is ready turns the page into the standard page at once, with the notice that the station did not load, a loader marked as failed and no way into the station',bool(early.every(Boolean)));
  const after=windows.flatMap(([at,steps])=>places.flatMap(([place,o])=>[['room ready','ready'],['room fails','broken']].map(([name,last])=>visit('lost '+at+', '+place+', '+name,o,[...steps,last]))));
  t.prove('The standard page stays after a loss while the first room loads, on an address with and without a section, both when the room becomes ready and when it fails',bool(after.length===8&&after.every(r=>r.ok&&standard(end(r)))));
  t.prove('The loss cancels the room that is on its way, and after it the shell reads no section, sets no view and starts neither the router nor the agent bridge',bool(after.every(r=>end(r).cancelled&&end(r).trace==='')&&usual.every(r=>!end(r).cancelled)));
  const three=readFileSync(new URL('../node_modules/three/build/three.module.js',import.meta.url),'utf8');
  const sooner=['script','data'].flatMap(dead=>places.map(([place,o])=>visit('lost while the '+dead+' loads, '+place,{...o,dead},['layer'])));
  t.prove('A context that is lost before there is a station, while the start script or the room data loads, gives the same standard page with the same notice and one warning, and no room is entered. three.js throws there, because the browser gives no shader precision for a lost context, and the start ends without a word',
    bool(sooner.length===4&&sooner.every(r=>r.ok&&standard(end(r))&&end(r).mark==='true'&&end(r).trace===''&&r.log.join()==='warn The graphics context was lost.,three.js throws,booted')&&/function getMaxPrecision\( precision \) \{\s*if \( precision === 'highp' \) \{\s*if \( gl\.getShaderPrecisionFormat\( gl\.VERTEX_SHADER, gl\.HIGH_FLOAT \)\.precision > 0 &&/.test(three)));
  const css=rules(source.read('src/styles/page.css')),scrolled=windows.map(([at,steps])=>visit('lost '+at+', scrolled',{hash:'#skills',scrolled:true},[...steps,'ready']));
  t.prove('A visitor who scrolled meanwhile keeps the standard page, and the style sheet hides everything that the page layer draws there',
    bool(scrolled.every(r=>r.ok&&standard(end(r)))&&css.some(r=>!r.media&&r.style.display==='none'&&r.selectors.includes('html:not(.station):not(.reading) :is(#app, #loader)'))));
  const open=visit('lost in an open room',{hash:'#skills'},['layer','ready','lose']),taken=visit('lost with the article in the reader',{path:'/blog/a/',article:true},['take','lose']);
  t.prove('A context that is lost in an open room gives the same standard page, and one that is lost while the article of the page lies in the reader opens the standard page of that article',
    bool(open.ok&&standard(end(open))&&end(open).mark==='true'&&taken.ok&&taken.log.includes('leave for the reading page')&&!end(taken).note));
  const finished=[false,true].map(software=>enteredLost(source,software));
  const heard=programFiles(source).filter(([p])=>p.startsWith('src/engine/')).flatMap(([,,f])=>all(f,n=>ts.isCallExpression(n)&&n.arguments[0]&&ts.isStringLiteral(n.arguments[0])&&n.arguments[0].text.startsWith('webglcontext')).map(n=>n.getText()));
  t.prove('The engine itself does not end the start of a room after a loss, so the shell has to: its own listener only clears its queues, a loaded room is still reported as ready with and without the warm-up of a software renderer, and three.js asks the browser to restore the context',
    bool(finished.every(r=>r.ok)&&heard.join()==="canvas.addEventListener('webglcontextlost', () => { queue.lost(); timer.lost(); })"&&/function onContextLost\( event \) \{\s*event\.preventDefault\(\);/.test(three)));
  t.facts={rows,finished};
  return t;
}
export function openingOffers(source){
  const t=new Theory('opn-offers','The offers of the shell: one at a time, each open until the visitor accepts it or the page fails');
  const boot=source.tree(files.boot),calls=all(boot,n=>ts.isCallExpression(n)&&n.expression.getText()==='offer'),makers=all(boot,n=>ts.isCallExpression(n)&&n.expression.getText()==='mounted.offer'),others=programFiles(source).filter(([p,,f])=>p!==files.boot&&p!==files.main&&all(f,n=>ts.isCallExpression(n)&&/\b(?:mounted|layer)\??\.offer$/.test(n.expression.getText())).length);
  const visits=[],visit=(name,options,play)=>{
    const clock=turns(),x=opened(source,{saveData:!!options.saveData}),entry=new clock.Promise(yes=>{options.ready=yes;});
    x.first();x.Promise=clock.Promise;
    const b=bootTail(source,x,{...options,entry}),turn=()=>{for(let i=0;i<4;i++){shielded(x.errors,()=>clock.run());x.settle();}},trace=[],look=()=>trace.push([x.look().offer?1:0,b.counts().open]);
    turn();look();
    play({x,b,turn,look,ready:()=>{options.ready();turn();look();},accept:()=>{x.click();turn();look();}});
    const c=b.counts();
    visits.push({name,hid:x.hid,log:b.log,trace,made:c.made,ok:b.tail&&x.errors.length===0&&c.most<=1&&trace.every(([shown,open])=>shown===open)&&(options.want===undefined||b.log.join()===options.want)});
    x.end();
  };
  visit('data saver, accepted twice',{saveData:true,scrolled:true,want:'offer 1,accepted,enter,offer 2,lobby,start,booted,accepted,mode station'},w=>{w.accept();w.ready();w.accept();});
  visit('data saver, never accepted',{saveData:true,scrolled:true,want:'offer 1'},w=>{w.ready();w.ready();});
  visit('data saver, failure while the offer is open',{saveData:true,scrolled:true,want:undefined},w=>{w.x.boot.fail('ERROR: x');w.x.settle();w.x.hid=!w.x.look().offer&&w.x.look().words===failureText;});
  visit('reader who scrolled',{scrolled:true,want:'offer 1,lobby,start,booted,accepted,mode station'},w=>{w.ready();w.accept();});
  visit('reader at the top',{want:'mode station,lobby,start,booted'},w=>{w.ready();});
  const failing=visits.find(v=>v.name.includes('failure'));
  if(failing)failing.ok=failing.log.join()==='offer 1'&&failing.trace.length===1&&failing.hid===true;
  t.prove('The shell asks for an offer in two places, one after the other: executed from the real shell, the second is made only after the first was accepted, so two are never open and no promise is lost',
    and(bool(calls.length===2&&makers.length===1&&others.length===0),total(visits)));
  t.facts={visits};
  return t;
}
function articleRun(source){
  const tree=source.tree(files.frame),show=fn(tree,'show'),load=all(tree,n=>ts.isExpressionStatement(n)&&n.getText().startsWith('articleFor(path)'))[0],words=JSON.parse(source.read('public/content.json')).reader?.failed;
  if(!load)return {ok:false};
  const clock=turns(),body={kids:[],replaceChildren(...k){this.kids=k;}},told=[],classes=[],log=[],box={removeAttribute(){},classList:{toggle:(...a)=>classes.push(a)}};
  const code=ts.transpileModule('let heading=null,marks=[],endHeading=0,atEnd=true,ready=false,startTop;const mine=1,token=1,path="/blog/b/";const decorate=()=>{},setTitle=()=>{},setHeads=()=>{},setCurrent=()=>{},setFraction=()=>{},flush=()=>{},place=()=>{log.push("place")};\n'+show.getText()+'\n'+load.getText()+'\n;({ready:()=>ready})',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
  clock.Promise.prototype.finally=function(f){return this.then(v=>{f();return v;},e=>{f();throw e;});};
  const errors=[],out=shielded(errors,()=>new Script(code).runInContext(createContext({log,Object,Error,articleFor:()=>clock.Promise.reject(new TypeError('no article')),console:{error:()=>log.push('error')},document:{createElement:tag=>({tag})},body,words:{failed:words},host:box,content:{rooms:{}},station:{room:{get:()=>({id:null})},setReaderContentReady:(...a)=>told.push(a)},readerPort:{titled(){}}})));
  shielded(errors,()=>clock.run());
  const [p]=body.kids,style=source.read('src/styles/reader.css').includes('.reader-error');
  return {ok:errors.length===0&&body.kids.length===1&&p?.tag==='p'&&p.className==='reader-error'&&typeof words==='string'&&words.trim()!==''&&p.textContent===words&&JSON.stringify(told)==='[[true]]'&&out?.ready()===true&&log.join()==='error,place'&&style&&clock.unhandled.length===0,words,log};
}

export const pageOpening=source=>[openingMount(source),openingCover(source),openingCoverLoads(source),openingPreview(source),openingReader(source),openingRouter(source),openingLinks(source),openingOffers(source),openingFailures(source),openingLoss(source)];
