// Window keys, the room opening, the sound switch and the synthesized cues.
import assert from 'node:assert/strict';
import { ts, fn, all, one, local, call, method } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { atMostOne, expression, assignment } from '../lib/control.mjs';
import { z, u, add, lt, le, formula, decimal } from '../lib/scalars.mjs';
import { keysFile, keysReplay } from '../lib/cue-keys.mjs';
import { openingFile, openingReplay } from '../lib/cue-opening.mjs';
import { soundFile, soundReplay } from '../lib/cue-sound.mjs';
import { tonesFile, tonesReplay } from '../lib/cue-tones.mjs';

export { keysFile, openingFile, soundFile, tonesFile };
const models=new WeakMap();
const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));
const nested=m=>all(m,n=>n!==m&&ts.isFunctionLike(n)&&ts.findAncestor(n.parent,ts.isFunctionLike)===m);

const keysNote='Uses ordinary DOM keydown delivery to a window listener. Key names are partitioned into the eleven names that the handler or the pick key set mentions and all other names. can.keys(), the focused pick, the open dialog query and Element.closest are side-effect-free reads, target is the event target when it is an Element and null otherwise, and e.defaultPrevented changes only through preventDefault. The station commands and can.back() are opaque calls that return normally.';

export function cueKeys(source){
  const tree=source.tree(keysFile),wire=fn(tree,'wireKeys');
  const pickDecl=local(tree,'PICK_KEYS'),set=pickDecl.initializer;
  assert(ts.isNewExpression(set)&&set.expression.getText()==='Set'&&set.arguments.length===1&&ts.isArrayLiteralExpression(set.arguments[0]));
  const list=set.arguments[0],picks=list.elements.map(e=>{assert(ts.isStringLiteral(e));return e.text;});
  const uses=all(tree,n=>ts.isIdentifier(n)&&n.text==='PICK_KEYS');
  assert(uses.length===2&&uses[0].parent===pickDecl&&uses[1].parent.parent.getText()==='PICK_KEYS.has(e.key)','The pick key set is used once and never changed');
  source.review('Pick key set',[pickDecl.parent.parent],'3bb6878c78dc06f74a0cdee5dd112e5c908b0c8418fe3154966cb08a2691b3b8',[list]);
  const handler=call(wire,'addEventListener').arguments[1];
  assert(ts.isArrowFunction(handler)&&handler.parameters.map(p=>p.name.getText()).join()==='e');
  const compared=all(handler,n=>ts.isBinaryExpression(n)&&['===','!=='].includes(n.operatorToken.getText())&&n.left.getText()==='e.key');
  for(const n of compared)assert(ts.isStringLiteral(n.right));
  const names=[...new Set([...picks,...compared.map(n=>n.right.text)])];
  const code=name=>{const i=names.indexOf(name);assert(i>=0,'Unknown key '+name);return i+1;};
  const t=new Theory('cue-keys','Window keys: permission gates, Escape, Enter, V and the tour arrows');
  const key=t.int('key'),is=name=>eq(key,code(name));
  t.assume(between(key,0,names.length));
  const [E,P,D,F,T,C,el,alt,ctrl,meta]=['keysAllowed','defaultPrevented','dialogOpen','focusPresent','focusTyping','focusCanRead',
    'elementTarget','altKey','ctrlKey','metaKey'].map(x=>t.bool(x));
  const view=t.int('currentView');
  t.assume(between(view,1,2));
  const roles={'[data-slot="scene-picks"]':'inPickList','a, button, select, input, [role="button"]':'inControl','input, textarea, select, [contenteditable]':'inField'};
  const closest=all(handler,n=>ts.isCallExpression(n)&&n.expression.getText()==='target?.closest');
  assert.deepEqual(closest.map(n=>n.arguments[0].text).sort(),Object.keys(roles).sort());
  const hit=Object.fromEntries(Object.entries(roles).map(([s,name])=>[s,t.bool(name)]));
  const within=s=>and(el,hit[s]);
  const targetInit=local(handler,'target').initializer;
  assert(ts.isConditionalExpression(targetInit)&&targetInit.condition.getText()==='e.target instanceof Element'&&
    targetInit.whenTrue.getText()==='e.target'&&targetInit.whenFalse.getText()==='null');
  const env={'e.key':num(key),...Object.fromEntries(compared.map(n=>[n.right.getText(),num(code(n.right.text))])),...flags({
    'can.keys()':E,'e.defaultPrevented':P,"document.querySelector('dialog[open]')":D,'f?.typing':and(F,T),'f?.canRead':and(F,C),
    'PICK_KEYS.has(e.key)':or(...picks.map(is)),'e.altKey':alt,'e.ctrlKey':ctrl,'e.metaKey':meta,
    ...Object.fromEntries(closest.map(n=>[n.getText(),within(n.arguments[0].text)])),
  })};
  const setView=call(handler,'station.setView').arguments[0],step=call(handler,'station.step').arguments[0];
  const inner=one(handler,n=>ts.isIfStatement(n)&&n.expression.getText()==='!e.defaultPrevented','repeated prevented test');
  const kd=guarded(t,source,handler,'wireKeys.keydown',env,'focus back read view prevent step','8a32436dd8db8a6833cfe41ac68c746e937d24ab073ac701413df3de5c1507df',
    keysNote+' The pick key set is translated from its initializer. The replay runs the real handler on every key class, permission, prevented, dialog, focus, target, modifier and view combination and compares every effect, its order and its argument with the proved conditions.',{
      holes:[targetInit,setView,step],
      configure(f){const base=f.condition.bind(f);f.condition=(pc,guard,node,kind='if',both=true)=>base(pc,guard,node,kind,both&&node!==inner);},
    });
  const requested=t.int('requestedView',lower(setView,{'station.view.get()':num(view),"'wide'":num(1),"'close'":num(2)}).code);
  const direction=t.int('stepDirection',lower(step,{...env,'-1':num('(- 1)')}).code);
  const did=k=>kd.did(k);
  const esc=is('Escape'),enter=is('Enter'),vee=or(is('v'),is('V')),left=is('ArrowLeft'),right=is('ArrowRight');
  const inPicks=within('[data-slot="scene-picks"]'),inControl=within('a, button, select, input, [role="button"]'),inField=within('input, textarea, select, [contenteditable]');
  const gate=and(E,not(P),not(D)),free=and(gate,not(and(F,T)));
  t.prove('Keys do nothing without permission, inside an open dialog or after another handler consumed the event, and the focused pick is read only with permission',
    and(eq(did('focus'),E),implies(not(gate),not(or(...['back','read','view','prevent','step'].map(did))))));
  t.prove('Escape goes back exactly when keys are allowed, no dialog is open and the event is unclaimed, even while typing or in the pick list',
    eq(did('back'),and(gate,esc)));
  t.prove('Enter reads exactly when the focused pick can be read, nothing is being typed and the target is neither in the pick list nor in a link, button or form control',
    eq(did('read'),and(free,enter,and(F,C),not(inPicks),not(inControl))));
  t.prove('V asks for the other view exactly when no modifier is held, nothing is being typed and the target is outside text fields',
    and(eq(did('view'),and(free,vee,not(alt),not(ctrl),not(meta),not(inField))),between(requested,1,2),ne(requested,view)));
  t.prove('Left and right step the tour by -1 and +1 outside the pick list, and these steps are the only key presses the handler consumes',
    and(eq(did('step'),and(free,or(left,right),not(inPicks))),eq(did('prevent'),did('step')),implies(did('step'),eq(direction,ite(right,1,'(- 1)')))));
  t.prove('Every key press runs at most one command',atMostOne(...['back','read','view','step'].map(did)));
  t.prove('The repeated defaultPrevented test before back always passes where it runs',not(kd.branches.find(b=>!b.both).no));
  t.goal('Alt, Ctrl or Meta with an arrow still steps the tour and consumes the key',and(did('step'),or(alt,ctrl,meta)),'sat','boundary');
  t.goal('An arrow key in a text field outside dialogs and the pick list steps the tour instead of moving the caret',and(did('step'),inField),'sat','boundary');
  const wk=guarded(t,source,wire,'wireKeys',{},'listen','8298470536caff0eaed2bdfe9be0459b1cda543a458b090f5fe704187555080a',
    keysNote+' wireKeys adds the proved handler for keydown on the window, without options, on every call. The replay checks that single registration.',{holes:[handler]});
  t.prove('wireKeys registers the key handler on every call',occurred(wk,'listen'));
  models.set(t,{names,code,selectors:hit,fieldSelector:'input, textarea, select, [contenteditable]',
    symbols:{key,keysEnabled:E,defaultPrevented:P,openDialog:D,focused:F,typing:T,canRead:C,elementTarget:el,altKey:alt,ctrlKey:ctrl,metaKey:meta,view},
    effects:Object.fromEntries(['focus','back','read','view','prevent','step'].map(k=>[k,did(k)])),args:{view:requested,step:direction}});
  return t;
}

const openingNote='The station onFrame adds the callback to a set and returns its delete function, and every frame calls a snapshot of that set. View subscriptions come from the polled readable, whose subscribe adds to a set and whose emissions call a snapshot. Both are checked against the pinned station.ts and readable.ts. Timers and idle callbacks run later as separate tasks, and a cleared timer never fires. The kit activation rules show that first, timeout and stop are initialized before any callback can use them. The view is wide or close.';

function openingEnvironment(source){
  const station=source.tree('src/engine/station.ts'),readable=source.tree('src/engine/readable.ts');
  assert.equal(method(station,'onFrame').body.getText(),'{ frames.add(fn); return () => { frames.delete(fn); }; }');
  assert.equal(local(station,'callFrames').initializer.getText(),'(t: number) => { for (const fn of Array.from(frames)) fn(t); }');
  assert.equal(local(station,'view$').initializer.getText(),"polled((): ViewName => (viewTarget >= 0.5 ? 'close' : 'wide'))");
  one(station,n=>ts.isPropertyAssignment(n)&&n.getText()==='view: view$','station view');
  const emitter=fn(readable,'emitter'),polled=fn(readable,'polled');
  assert.equal(method(emitter,'emit').body.getText(),'{ for (const fn of Array.from(fns)) fn(value); }');
  assert.equal(method(emitter,'subscribe').body.getText(),'{ fns.add(fn); return () => { fns.delete(fn); }; }');
  one(polled,n=>ts.isPropertyAssignment(n)&&n.getText()==='subscribe: e.subscribe','polled subscribe');
}

export function cueOpening(source){
  openingEnvironment(source);
  const tree=source.tree(openingFile),m=fn(tree,'startRoom');
  const idleFn=local(m,'idle').initializer,frame=call(m,'station.onFrame').arguments[0];
  assert(ts.isArrowFunction(idleFn)&&ts.isArrowFunction(frame));
  const timer=call(frame,'setTimeout'),viewCb=call(frame,'station.view.subscribe').arguments[0],ready=fn(frame,'ready');
  const target=timer.arguments[0],callee=one(viewCb,n=>ts.isCallExpression(n),'view callback call').expression;
  const later=all(tree,n=>ts.isIdentifier(n)&&n.text==='later');
  assert(later.every(n=>n===m.parameters[1].name||ts.findAncestor(n,x=>x===idleFn)),'later is only passed on by idle');
  const t=new Theory('cue-opening','Room opening: first frame, wait for the wide view, fallback timer and idle start');
  const idleType=t.int('idleCallbackType'),firstView=t.int('firstFrameView'),emitted=t.int('emittedView');
  t.assume(between(idleType,1,2),between(firstView,1,2),between(emitted,1,2));
  const views={"'wide'":num(1),"'close'":num(2)},fns={ready:num(1),idle:num(2)};
  const st=guarded(t,source,m,'startRoom',{},'defineIdle register start','0bd66232d7c57d94c8b5ed40382463bdb49edda6aef1ca7e0181787afc5f1bc5',
    openingNote+' startRoom defines idle, registers the first-frame callback and then starts the station. It calls neither idle nor later itself.',{holes:nested(m)});
  const id=guarded(t,source,idleFn,'startRoom.idle',{'typeof requestIdleCallback':num(idleType),"'function'":num(1)},'idleCallback timer','0da219bfee84e145340852efdb98e49f6cfcb868538fb1d04e5ae67b693c7ec8',
    openingNote+' The type of requestIdleCallback is 1 for function and 2 for any other result. Each call hands later to exactly one scheduler and never calls it directly.');
  const fr=guarded(t,source,frame,'startRoom.frame',{...views,'station.view.get()':num(firstView)},'unregister idleNow timer subscribe declareReady','cdf86d5b2bb0e97ac22181a1530790836448b7f181503d41311537cb4f8db830',
    openingNote+' The view read by the first frame is an input. The timer callback is translated by identity, 1 for ready and 2 for idle.',{holes:[target,...nested(frame)]});
  const vw=guarded(t,source,viewCb,'startRoom.view',{...views,v:num(emitted)},'ready','ee94735cdcb3976c4b002a5512425ce227a44b77837db4a15addc51c9c1da4b8',
    openingNote+' The emitted view is an input. The called function is translated by identity, 1 for ready and 2 for idle.',{holes:[callee]});
  const rd=guarded(t,source,ready,'startRoom.ready',{},'clear unsubscribe idle','86d33cdc3b40a964012cdff0b1b431cdb3f2b857cbf1d8076fbb14be90d5f4b3',
    openingNote+' clearTimeout cancels the fallback timer when it has not fired, and stop removes the view subscription.');
  const timerTarget=t.int('timerCallback',lower(target,fns).code),viewTarget=t.int('viewCallback',lower(callee,fns).code);
  const R=t.bool('frameRegistered'),A=t.bool('timerArmed'),S=t.bool('viewSubscribed'),N=t.int('laterScheduled');
  const I=(r,a,s,n)=>or(and(r,not(a),not(s),eq(n,0)),and(not(r),a,s,eq(n,0)),and(not(r),not(a),not(s),eq(n,1)));
  const holds=o=>I(o.r,o.a,o.s,o.n),count=x=>ite(x,1,0);
  const invoke=(c,a,s,n)=>({
    a:ite(eq(c,1),and(a,not(rd.did('clear'))),a),
    s:ite(eq(c,1),and(s,not(rd.did('unsubscribe'))),s),
    n:add(n,ite(eq(c,1),count(rd.did('idle')),ite(eq(c,2),1,0))),
  });
  const init={r:st.did('register'),a:'false',s:'false',n:'0'};
  const frameNext={r:and(R,not(fr.did('unregister'))),a:or(A,fr.did('timer')),s:or(S,fr.did('subscribe')),n:add(N,count(fr.did('idleNow')))};
  const fired=invoke(timerTarget,'false',S,N),timerNext={r:R,...fired};
  const heard=invoke(viewTarget,A,S,N),fire=vw.did('ready');
  const emitNext={r:R,a:ite(fire,heard.a,A),s:ite(fire,heard.s,S),n:ite(fire,heard.n,N)};
  const pre={r:R,a:A,s:S,n:N};
  t.prove('Each idle start makes exactly one scheduling call, an idle callback when the browser has requestIdleCallback and a timer otherwise',
    and(eq(id.did('idleCallback'),eq(idleType,1)),eq(id.did('timer'),eq(idleType,2))));
  t.prove('The first frame unregisters its callback, then starts at once on a wide view or arms the fallback timer and the view subscription on a close view',
    and(fr.did('unregister'),eq(fr.did('idleNow'),eq(firstView,1)),eq(fr.did('timer'),eq(firstView,2)),eq(fr.did('subscribe'),eq(firstView,2))));
  t.prove('Registration, frames, timer expiries and view emissions keep the opening waiting, armed or started, so later is scheduled at most once and never before the first frame',
    and(holds(init),implies(and(holds(pre),R),holds(frameNext)),implies(and(holds(pre),A),holds(timerNext)),implies(and(holds(pre),S),holds(emitNext)),
      implies(holds(pre),and(le(N,1),implies(R,eq(N,0))))));
  const waiting=and(R,not(A),not(S),eq(N,0)),armed=and(not(R),A,S,eq(N,0));
  t.prove('A wide first frame, the timer expiry or a wide emission while armed starts later, and a close emission keeps waiting',
    and(implies(and(waiting,eq(firstView,1)),eq(frameNext.n,1)),implies(armed,eq(timerNext.n,1)),implies(and(armed,eq(emitted,1)),eq(emitNext.n,1)),
      implies(and(armed,eq(emitted,2)),and(eq(emitNext.n,0),emitNext.a,emitNext.s))));
  models.set(t,{symbols:{idleType,firstView,emitted,registered:R,armed:A,subscribed:S,scheduled:N},
    init,frame:frameNext,timer:timerNext,emit:emitNext,idleCallback:id.did('idleCallback')});
  return t;
}

const soundNote='Session identities are 0 for no session, 1 for the session this toggle creates and 2 for any other session. The AudioContext constructor, the awaited resume and feedback module, and connect may throw or reject. Other toggles, disposals, failure reports and the timer may run while the toggle waits and while connect runs, so current is an arbitrary session after each of those steps. show, clearTimeout, the feedback stop and close return normally, and close rejections are swallowed. Feedback behavior beyond connect is outside this proof.';

export function cueSound(source){
  const tree=source.tree(soundFile),m=fn(tree,'soundSwitch');
  const dispose=fn(m,'dispose'),toggle=fn(m,'toggle'),failed=local(toggle,'failed').initializer;
  const swallow=one(dispose,n=>ts.isArrowFunction(n),'close rejection handler');
  const writes=all(m,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&['current','session'].includes(n.left.getText()));
  assert.deepEqual(writes.map(n=>n.getText().split(' =')[0]+' = '+(n.left.getText()==='session'?'new':n.right.getText())),
    ['current = undefined','session = new','current = session'],'current is only cleared by dispose and claimed by toggle for its new session');
  const t=new Theory('cue-sound','Sound switch: sessions, stale completions, failure reports and disposal');
  const curD=t.int('disposeCurrent');
  t.assume(between(curD,0,2));
  const ds=guarded(t,source,dispose,'soundSwitch.dispose',{current:num(curD)},'read clear clearTimer stop close','7cf55a4b94808e39aba50c7c989b04112494eac041c26c37e24761fa9efef87e',
    soundNote+' The stop call is optional and runs only once feedback is connected.',{step(k,f,n,pc){if(k==='clear')f.set('current',num(0),pc);}});
  const activeD=ne(curD,0);
  t.prove('Disposal clears the current session and cancels its timer, its feedback and its audio context exactly when one exists, and always leaves none',
    and(...['read','clear','clearTimer','stop','close'].map(k=>eq(ds.did(k),activeD)),eq(ds.get('current'),0)));
  assert.equal(swallow.parent.getText(),'audio.close().catch(() => {})');
  assert.equal(swallow.body.getText(),'{}');
  source.account(t,swallow,'soundSwitch.dispose.closeRejected','shape',{notes:soundNote+' The handler ignores a rejected close so disposal never leaves an unhandled rejection. The replay calls it with a rejection reason after every close.'});
  const modes={"'off'":num(1),"'starting'":num(2),"'on'":num(3),"'unavailable'":num(4)};
  const shows=(node,skip)=>all(node,n=>ts.isCallExpression(n)&&n.expression.getText()==='show'&&!(skip&&ts.findAncestor(n,x=>x===skip)));
  const failedShows=shows(failed),toggleShows=shows(toggle,failed);
  assert.equal(failedShows.length,1);assert.equal(toggleShows.length,4);
  for(const s of [...failedShows,...toggleShows])assert.equal(s.arguments.length,1);
  const modeNote=' The shown mode is translated from the show argument: 1 for off, 2 for starting, 3 for on and 4 for unavailable.';
  const curF=t.int('failureCurrent');
  t.assume(between(curF,0,2));
  const fd=guarded(t,source,failed,'soundSwitch.failed',{current:num(curF),session:num(1)},'dispose unavailable','e3082a5d105b0cd3e373cac2ef2585d18ff967723589ced9b400ea08354ffe1d',
    soundNote+' failed belongs to session 1 and may be called by the timer, by connect or by the toggle catch block.'+modeNote,{holes:failedShows.map(s=>s.arguments[0])});
  const failedMode=lower(failedShows[0].arguments[0],modes).code;
  t.prove('A failure report acts only while its session is current, disposing it and showing unavailable, and a stale report does nothing',
    and(eq(fd.did('dispose'),eq(curF,1)),eq(fd.did('unavailable'),eq(curF,1)),eq(failedMode,4)));
  const cur0=t.int('toggleCurrent'),cur1=t.int('currentAfterLoad'),cur2=t.int('currentAfterConnect');
  const [createFails,loadFails,connectFails]=['constructorThrows','loadRejects','connectThrows'].map(x=>t.bool(x));
  t.assume(or(eq(cur0,0),eq(cur0,2)),between(cur1,0,2),between(cur2,0,2));
  const tg=guarded(t,source,toggle,'soundSwitch.toggle',{current:num(cur0),session:num(1),'#shown':num(0)},
    'dispose off declare create unavailable claim starting defineFailed arm load disarm connect stopLate keep on fail','1ae205263d51648a4bfb2558bb249426678bf21c1484a377c73e7164dd362f07',
    soundNote+' The calls to dispose and failed use their own proofs: dispose leaves no current session, and failed disposes only its own current session and then shows its translated mode.'+modeNote+' The last mode a toggle call shows starts at 0 for none.',{
      holes:[failed,...toggleShows.map(s=>s.arguments[0])],
      step(k,f,n,pc){
        if(['off','unavailable','starting','on'].includes(k)){
          const said=expression(n);
          assert(ts.isCallExpression(said)&&said.expression.getText()==='show','Expected the show call named '+k);
          f.set('#shown',lower(said.arguments[0],modes),pc);
        }
        if(k==='dispose')f.set('current',num(0),pc);
        if(k==='create')return f.mayThrow(n,pc,createFails,'construct');
        if(k==='claim'){const [name,value]=assignment(expression(n));assert.equal(name,'current');f.set('current',f.read(value),pc);}
        if(k==='load'){f.set('current',num(cur1),pc);return f.mayThrow(n,pc,loadFails,'load');}
        if(k==='connect'){f.set('current',num(cur2),pc);return f.mayThrow(n,pc,connectFails,'connect');}
        if(k==='fail'){const c=f.get('current');f.set('current',num(ite(eq(c,1),0,c)),pc);f.set('#shown',num(ite(eq(c,1),failedMode,f.get('#shown'))),pc);}
      }});
  const active0=ne(cur0,0),did=k=>tg.did(k);
  t.prove('A toggle with a session disposes it, shows off and stops there',
    and(eq(did('dispose'),active0),eq(did('off'),active0),implies(active0,not(or(...['create','claim','starting','arm','connect','on','unavailable','fail'].map(did))))));
  t.prove('A toggle without a session builds one audio context, shows unavailable if that throws, and otherwise claims the new session, shows starting and arms the failure timer',
    and(eq(did('create'),not(active0)),eq(did('unavailable'),and(not(active0),createFails)),eq(did('claim'),and(not(active0),not(createFails))),
      eq(did('starting'),did('claim')),eq(did('arm'),did('claim'))));
  t.prove('Feedback connects only while the toggle session is still current after loading, and on is shown only if it is still current after connecting, with the timer cleared and stop kept',
    and(eq(did('connect'),and(did('claim'),not(loadFails),eq(cur1,1))),eq(did('disarm'),did('connect')),
      eq(did('on'),and(did('connect'),not(connectFails),eq(cur2,1))),eq(did('keep'),did('on')),implies(did('on'),eq(tg.get('current'),1))));
  t.prove('Feedback that connects after its session went stale is stopped at once',
    eq(did('stopLate'),and(did('connect'),not(connectFails),ne(cur2,1))));
  t.prove('A rejected resume or module load and a throwing connect are reported through failed, and nothing else is',
    eq(did('fail'),and(did('claim'),or(loadFails,and(eq(cur1,1),connectFails)))));
  t.prove('A toggle last shows off after switching a session off, unavailable when its context cannot be built or its own current session fails, on once feedback connects, and starting while it waits or after it is superseded',
    eq(tg.get('#shown'),ite(active0,1,ite(createFails,4,ite(did('on'),3,ite(and(did('fail'),eq(ite(loadFails,cur1,cur2),1)),4,2))))));
  const st=t.int('trackedSession'),closes=t.int('trackedCloses'),otherD=t.int('otherAtDisposal'),otherT=t.int('otherAtToggle');
  const Inv=(s,c)=>and(between(s,0,2),eq(c,ite(eq(s,2),1,0)));
  const disposed={s:ite(and(eq(st,1),eq(ds.get('current'),0)),2,st),c:add(closes,ite(and(eq(st,1),ds.did('close')),1,0))};
  t.prove('Each audio context is closed at most once, exactly when its session stops being current, and no toggle claims a session over a current one',
    and(Inv(0,0),
      implies(and(Inv(st,closes),eq(curD,ite(eq(st,1),1,otherD)),or(eq(otherD,0),eq(otherD,2))),Inv(disposed.s,disposed.c)),
      implies(and(Inv(st,closes),eq(st,0)),Inv(ite(did('claim'),1,st),closes)),
      implies(and(Inv(st,closes),eq(cur0,ite(eq(st,1),2,otherT))),Inv(ite(and(eq(st,1),did('claim')),3,st),closes))));
  const sw=guarded(t,source,m,'soundSwitch',{},'state disposeFunction toggleFunction api',
        '245ebf06ddc53c63c30c0904bceb103e2f285f20d7f55a497ce35136d362dc81',
    soundNote+' Creating the switch declares the session slot without a value, defines dispose and toggle and returns exactly those two closures. The replay checks that construction shows nothing and creates no audio context.',{holes:nested(m)});
  const api=m.body.statements.at(-1).expression;
  assert(ts.isObjectLiteralExpression(api)&&api.properties.map(p=>ts.isShorthandPropertyAssignment(p)&&p.name.text).join()==='dispose,toggle');
  assert(!local(m,'current').initializer);
  t.prove('Creating the switch only declares its empty session slot and returns dispose and toggle',occurred(sw,'state disposeFunction toggleFunction api'));
  return t;
}

const tonesNote='renderCue runs in a VM with the engine Math and Float32Array. It only writes samples and creates no Web Audio nodes. playback.ts turns the buffer into an AudioBuffer and is outside this proof.';

export function cueTones(source){
  const r=tonesReplay(source),tree=source.tree(tonesFile),render=fn(tree,'renderCue');
  const parts=Object.fromEntries(['tone','air','latch','bell'].map(k=>[k,fn(render,k)]));
  for(const [name,node] of Object.entries(parts))for(const ref of all(tree,n=>ts.isIdentifier(n)&&n.text===name))
    assert(ref===node.name||ts.isCallExpression(ref.parent)&&ref.parent.expression===ref&&ts.findAncestor(ref,x=>x===render),name+' is used outside a direct call in renderCue');
  const t=new Theory('cue-tones','Synthesized cues: duration, zero ends, level, fade, and every tone and noise burst');
  const sr=t.int('sampleRate',String(r.sampleRate)),fade=t.int('fadeSamples',String(r.fadeLength));
  const BIG=10**15,clamp=v=>Math.max(-BIG,Math.min(BIG,v));
  const zero=x=>Number.isFinite(x)?clamp(Math.ceil(Math.abs(x)*1e12)):BIG;
  const up=(x,s)=>Number.isFinite(x)?clamp(Math.ceil(x*s)+1):BIG;
  const down=(x,s)=>Number.isFinite(x)?clamp(Math.floor(x*s)-1):-BIG;
  const int=(name,v)=>{assert(Number.isSafeInteger(v));return t.int(name,v<0?'(- '+(-v)+')':String(v));};
  const rate=String(r.sampleRate),durations=[],ends=[],levels=[],fades=[];
  for(const c of r.cues){
    const p='cue_'+c.name+'_';
    const n=int(p+'samples',c.length),us=int(p+'microseconds',Math.round(c.seconds*1e6));
    durations.push(lt(fade,n),lt(n,sr),le(op('*',rate,us),op('*','1000000',n)),lt(op('*','1000000',op('-',n,'1')),op('*',rate,us)));
    ends.push(eq(int(p+'firstSample',zero(c.first)),'0'),eq(int(p+'lastSample',zero(c.last)),'0'));
    levels.push(t.bool(p+'finite',String(c.finite)),lt(int(p+'peakMicro',up(c.peak,1e6)),'220000'),le('8000',int(p+'rmsMicroLow',down(c.rms,1e6))),
      le(int(p+'rmsMicroHigh',up(c.rms,1e6)),'40000'),lt(int(p+'offsetMicro',up(Math.abs(c.mean),1e6)),'500'));
    fades.push(t.bool(p+'fadeExact',String(c.fadeExact)));
  }
  t.prove('Every cue lasts longer than its fade and less than one second, with exactly its stated duration in whole samples',and(...durations));
  t.prove('Every cue starts and ends on an exact zero sample',and(...ends));
  t.prove('Every cue stays finite, peaks below 0.22 and keeps its RMS level between 0.008 and 0.04 with a DC offset below 0.0005',and(...levels));
  t.prove('The final fade multiplies the last '+r.fadeLength+' samples by i/'+r.fadeLength+' exactly',and(...fades));
  const choice=one(render,ts.isSwitchStatement,'cue switch');
  assert.equal(choice.expression.getText(),'name');
  const written=new Map();
  for(const clause of choice.caseBlock.clauses){
    assert(ts.isCaseClause(clause)&&ts.isStringLiteral(clause.expression),'Expected a string label on every cue clause');
    const list=[];
    for(const s of clause.statements){
      if(ts.isBreakStatement(s))break;
      assert(ts.isExpressionStatement(s)&&ts.isCallExpression(s.expression)&&ts.isIdentifier(s.expression.expression),'Expected only synthesis calls in a cue clause');
      list.push({name:s.expression.expression.text,args:s.expression.arguments.map(a=>{assert(ts.isNumericLiteral(a));return Number(a.text);})});
    }
    written.set(clause.expression.text,[...(written.get(clause.expression.text)??[]),list]);
  }
  const dispatch=r.cues.flatMap(c=>{
    const p='cue_'+c.name+'_',lists=written.get(c.name)??[],want=lists[0]??[];
    const stray=Math.abs(c.calls.length-want.length)+want.filter((w,i)=>{const got=c.calls[i];return !got||got.name!==w.name||w.args.some((v,j)=>!Object.is(got.args[j],v));}).length;
    return [eq(int(p+'caseClauses',lists.length),'1'),eq(int(p+'strayCalls',stray),'0')];
  });
  t.prove('Every cue has exactly one case clause and makes exactly the synthesis calls written in it, in order and with those arguments',and(...dispatch));
  const toneStart=[],tonePitch=[],toneEnd=[];
  for(const [k,x] of r.tones.entries()){
    const p='tone'+(k+1)+'_',[,hz,amplitude,,,from]=x.args,n=int(p+'cueSamples',x.length);
    toneStart.push(lt(int(p+'offset',x.locals.offset),n),eq(int(p+'firstChange',zero(x.start)),'0'),
      le(int(p+'largestChangeNano',up(x.max,1e9)),int(p+'amplitudeNano',down(amplitude,1e9))),eq(int(p+'changesOutside',x.outside),'0'));
    const low=int(p+'lowestMilliHz',down(x.hertz[0],1e3)),high=int(p+'highestMilliHz',up(x.hertz[1],1e3));
    tonePitch.push(lt('0',low),lt(high,op('*','500',sr)),
      le(int(p+'glideLowMilliHz',down(Math.min(hz,from),1e3)),add(low,'9')),le(high,add(int(p+'glideHighMilliHz',up(Math.max(hz,from),1e3)),'9')),
      lt('0',int(p+'glideNanoLow',down(x.locals.sweep,1e9))),lt(int(p+'glideNanoHigh',up(x.locals.sweep,1e9)),'1000000000'));
    toneEnd.push(lt('0',int(p+'decayNanoLow',down(x.locals.tail,1e9))),lt(int(p+'decayNanoHigh',up(x.locals.tail,1e9)),'1000000000'),
      or(le(int(p+'stopLevelNano',up(x.locals.power,1e9)),'100000'),le(n,int(p+'loopExit',x.exit))));
  }
  t.prove('Every tone starts inside its cue on an exact zero and never changes a sample by more than its amplitude or outside its span',and(...toneStart));
  t.prove('Every tone sounds, and every sample it writes advances its phase at a frequency below the Nyquist limit and within 0.01 Hz of the range between its two glide frequencies, with a glide factor in (0, 1)',and(...tonePitch));
  t.prove('Every tone decays by a factor in (0, 1) per sample and stops only below 0.0001 or at the end of its cue, where the final fade silences it',and(...toneEnd));
  const airFit=[],airCoefficient=[];
  for(const [k,x] of r.airs.entries()){
    const p='air'+(k+1)+'_',[,,amplitude,cutoff,to]=x.args;
    airFit.push(le(add(int(p+'offset',x.locals.offset),int(p+'samples',x.locals.count)),int(p+'cueSamples',x.length)),eq(int(p+'firstChange',zero(x.start)),'0'),
      le(int(p+'lastChangeNano',up(x.end,1e9)),int(p+'hundredthAmplitudeNano',down(amplitude/100,1e9))),
      le(int(p+'largestChangeNano',up(x.max,1e9)),int(p+'amplitudeNano',down(amplitude,1e9))),eq(int(p+'changesOutside',x.outside),'0'));
    const low=int(p+'lowestCoefficientMicro',down(x.range[0],1e6)),high=int(p+'highestCoefficientMicro',up(x.range[1],1e6));
    airCoefficient.push(lt('0',low),le(high,'1000000'),
      le(int(p+'sweepLowMicro',down(Math.min(cutoff,to),1e6)),add(low,'9')),le(high,add(int(p+'sweepHighMicro',up(Math.max(cutoff,to),1e6)),'9')));
  }
  t.prove('Every noise burst fits inside its cue, starts on an exact zero, ends within 1% of its amplitude and never changes a sample by more than its amplitude or outside its span',and(...airFit));
  t.prove('Every executed noise sample is smoothed with a filter coefficient in (0, 1) and within 0.00001 of the range between the burst start and end coefficients',and(...airCoefficient));
  const scale='Values are encoded as integers in the named units, rounded outward with one unit of margin, and an exact zero stays zero.';
  source.account(t,render,'renderCue','finite',{notes:tonesNote+' The domain is the Cue type, which is the eleven keys of the executed lengths table. Every cue was rendered twice with identical samples, and with probes that left the samples unchanged. The level and offset limits are the site test limits in tones.test.ts. The replay also compares the top-level synthesis calls of every cue with the calls written in its case clause, so a missing break or a wrong label fails. '+scale});
  source.account(t,parts.tone,'renderCue.tone','finite',{notes:tonesNote+' tone is a closure local to renderCue that is only called directly from renderCue, latch and bell, so its reachable domain is the '+r.tones.length+' calls that the eleven cues make. A probe records every call, its change to the buffer, the phase advance of every sample it writes and the sample index at which its loop stops. The frequency of a sample is its executed phase advance times the sample rate divided by 2π, the period of Math.sin. The envelope at the stop is the executed power local. '+scale});
  source.account(t,parts.air,'renderCue.air','finite',{notes:tonesNote+' air is a closure local to renderCue that is only called directly from renderCue and latch, so its reachable domain is the '+r.airs.length+' calls that the eleven cues make. A probe records every call, its change to the buffer and the executed filter coefficient of every noise sample. '+scale});
  t.facts={sampleRate:r.sampleRate,fade:r.fadeLength,tones:r.tones.length,airs:r.airs.length,latches:r.latches.length,bells:r.bells.length,
    toneHertz:[Math.min(...r.tones.map(x=>x.hertz[0])),Math.max(...r.tones.map(x=>x.hertz[1]))],tonesToEnd:r.tones.filter(x=>x.exit>=x.length).length,
    loudestStop:+Math.max(...r.tones.filter(x=>x.exit<x.length).map(x=>x.locals.power)).toExponential(3),
    noiseCoefficient:[Math.min(...r.airs.map(x=>x.range[0])),Math.max(...r.airs.map(x=>x.range[1]))],
    cues:Object.fromEntries(r.cues.map(c=>[c.name,{samples:c.length,calls:c.calls.length,peak:+c.peak.toFixed(5),rms:+c.rms.toFixed(5),offset:+Math.abs(c.mean).toExponential(2)}]))};
  const q=new Theory('cue-parts','Latch and bell voicing: shared onsets, glides, levels and partials below the Nyquist limit','QF_LRA');
  const nyquist=q.real('nyquist',decimal(r.sampleRate/2));
  const span=(calls,i)=>[Math.min(...calls.map(c=>c.args[i])),Math.max(...calls.map(c=>c.args[i]))].map(decimal);
  assert.deepEqual(parts.tone.parameters.map(p=>p.name.getText()),['start','hz','amplitude','decay','rise','from']);
  assert.equal(parts.tone.parameters[5].initializer?.getText(),'hz');
  const calls=node=>node.body.statements.map(s=>{assert(ts.isExpressionStatement(s)&&ts.isCallExpression(s.expression));return s.expression;});
  const toneOf=(c,env)=>{const a=c.arguments.map(x=>formula(x,env));assert(a.length>=4&&a.length<=6);return {start:a[0],hz:a[1],amp:a[2],decay:a[3],from:a[5]??a[1]};};
  const airOf=(c,env)=>{const a=c.arguments.map(x=>formula(x,env));assert.equal(a.length,5);return {start:a[0],amp:a[2],cutoff:a[3],to:a[4]};};
  const partNote=(name,count,ranges)=>tonesNote+' '+name+' is a closure local to renderCue that is only called directly from renderCue. Its parameters range over the smallest and largest values among the '+count+' recorded calls after defaults ('+ranges+'). Exact real arithmetic stands for the double products, and the called tone and air are proved in cue-tones.';
  const lc=calls(parts.latch);
  assert.deepEqual(lc.map(c=>c.expression.getText()),['tone','tone','air']);
  const at=q.real('latchStart'),pitch=q.real('latchPitch'),force=q.real('latchForce');
  const [aLo,aHi]=span(r.latches,0),[pLo,pHi]=span(r.latches,1),[fLo,fHi]=span(r.latches,2);
  q.assume(between(at,aLo,aHi),between(pitch,pLo,pHi),between(force,fLo,fHi));
  const lenv={at:real(at),pitch:real(pitch),force:real(force)};
  const la=guarded(q,source,parts.latch,'renderCue.latch',{},'click tick burst','4aec2d7e5c9315edf215ab7a62c6faa325e3010d9056caaf73dfb4c0a1f42230',
    partNote('latch',r.latches.length,'start '+aLo+' to '+aHi+', pitch '+pLo+' to '+pHi+', force '+fLo+' to '+fHi),{holes:lc.flatMap(c=>[...c.arguments])});
  const [click,tick]=lc.slice(0,2).map(c=>toneOf(c,lenv)),burst=airOf(lc[2],lenv);
  q.prove('A latch strikes its click, tick and air burst at the same instant, and the click glides down onto its pitch',
    and(occurred(la,'click tick burst'),eq(click.start,at),eq(tick.start,at),eq(burst.start,at),lt(z,click.hz),lt(click.hz,click.from)));
  q.prove('Every latch part stays below the Nyquist limit, every latch level is positive and the burst filter coefficients lie in (0, 1]',
    and(...[click.hz,click.from,tick.hz,tick.from].map(f=>lt(f,nyquist)),...[click.amp,tick.amp,burst.amp].map(a=>lt(z,a)),
      lt(z,burst.cutoff),le(burst.cutoff,u),lt(z,burst.to),le(burst.to,u)));
  const bc=calls(parts.bell);
  assert.deepEqual(bc.map(c=>c.expression.getText()),['tone','tone','tone']);
  const bat=q.real('bellStart'),bp=q.real('bellPitch'),lv=q.real('bellLevel');
  const [bLo,bHi]=span(r.bells,0),[hLo,hHi]=span(r.bells,1),[vLo,vHi]=span(r.bells,2);
  q.assume(between(bat,bLo,bHi),between(bp,hLo,hHi),between(lv,vLo,vHi));
  const benv={at:real(bat),pitch:real(bp),level:real(lv)};
  const be=guarded(q,source,parts.bell,'renderCue.bell',{},'fundamental second third','075e017e79a4efedf17e0651b961fac5b331e3ff1981791c38131c3cb60476af',
    partNote('bell',r.bells.length,'start '+bLo+' to '+bHi+', pitch '+hLo+' to '+hHi+', level '+vLo+' to '+vHi),{holes:bc.flatMap(c=>[...c.arguments])});
  const [f1,f2,f3]=bc.map(c=>toneOf(c,benv));
  q.prove('A bell rings its three partials at the same instant, the fundamental glides down from slightly sharp, and each higher partial is quieter and dies away faster',
    and(occurred(be,'fundamental second third'),eq(f1.start,bat),eq(f2.start,bat),eq(f3.start,bat),lt(f1.hz,f1.from),
      lt(f2.amp,f1.amp),lt(f3.amp,f2.amp),lt(f2.decay,f1.decay),lt(f3.decay,f2.decay)));
  q.prove('Every bell partial stays below the Nyquist limit for every bell pitch the cues use',
    and(lt(z,f1.hz),...[f1,f2,f3].flatMap(f=>[lt(f.hz,nyquist),lt(f.from,nyquist)])));
  q.facts={latchCalls:r.latches.length,bellCalls:r.bells.length,latchPitch:[pLo,pHi],latchForce:[fLo,fHi],bellPitch:[hLo,hHi],bellLevel:[vLo,vHi]};
  return [t,q];
}

export async function cues(source){
  const keys=cueKeys(source),opening=cueOpening(source),sound=cueSound(source),tones=cueTones(source);
  keys.facts=keysReplay(source,keys,models.get(keys));
  opening.facts=openingReplay(source,opening,models.get(opening));
  sound.facts=await soundReplay(source);
  return [keys,opening,sound,...tones];
}
