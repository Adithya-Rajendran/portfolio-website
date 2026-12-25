// Binding and teardown of canvas input, ownership of pointer streams and window-level forwarding.
import assert from 'node:assert/strict';
import { clientReplay } from '../lib/client-replay.mjs';
import { ts, one, all, call, fn, local } from '../lib/source.mjs';
import { Theory, op, ite, eq, ne, and, or, not, between, implies } from '../lib/logic.mjs';
import { real, flag, num, lower, predicate } from '../lib/translate.mjs';
import { effectValue } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { scalar, formula, z,u,lt,le,mul,sub,abs,max,min } from '../lib/scalars.mjs';

export const inputFile='src/app/shell/input.ts';
const v=(node,key)=>local(node,key).initializer;
const root=s=>fn(s.tree(inputFile),'wireInput');
const events=(owner,source)=>all(owner,n=>ts.isCallExpression(n)&&n.expression.getText()===source);
const termination=['pointerup','pointercancel','lostpointercapture'];
const contract='Standard synchronous event handlers with normal return. Event values stay stable during a listener. Abort removes all registrations on its own signal. Clearing a timer prevents its pending callback. Capture failure is explicitly included where modeled.';
export function inputNodes(source){
  const wire=root(source),turn=fn(wire,'turning');
  const handlers=(node,name,keys)=>{
    const list=events(node,name);
    assert.deepEqual(list.map(n=>n.arguments[0].text),keys);
    return list.map(n=>n.arguments[1]);
  };
  const [down,move,end,wheel]=handlers(turn,'on',['pointerdown','pointermove','type','wheel']);
  const [orbitDown,orbitMove,orbitEnd]=handlers(wire,'canvas.addEventListener',['type','pointerdown','pointermove','type']).slice(1);
  const [size,windowDown,out,blur,pointer,tilt]=handlers(wire,'addEventListener',['resize','pointerdown','pointerout','blur','pointermove','deviceorientation']);
  assert.equal(size.getText(),'size');
  const focus=call(wire,'station.focused.subscribe').arguments[0],tap=call(wire,'onTap').arguments[1];
  const [hidden]=handlers(wire,'document.addEventListener',['visibilitychange']);
  const close=turn.body.statements.at(-1).expression;
  return {wire,turn,down,move,end,wheel,orbitDown,orbitMove,orbitEnd,windowDown,out,blur,pointer,tilt,focus,tap,hidden,close};
}

export function inputLifetime(source){
  const t=new Theory('input-lifetime','Registration, abort and timer ownership of the route map controls');
  const {wire,turn,down,move,end,wheel,orbitDown,orbitMove,orbitEnd,windowDown,out,blur,pointer,tilt,focus,tap,hidden,close}=inputNodes(source);
  const turnable=v(wire,'turnable'),on=v(turn,'on'),size=v(wire,'size'),finish=fn(wire,'endOrbit'),release=fn(turn,'letGo');
  const turnLoop=one(turn,ts.isForOfStatement,'release registrations'),orbitLoop=one(wire.body,n=>ts.isForOfStatement(n)&&n!==turnLoop,'orbit registrations');
  for(const loop of [turnLoop,orbitLoop]){
    assert.equal(loop.initializer.getText(),'const type');
    assert.deepEqual(loop.expression.expression.elements.map(n=>n.text),termination);
  }
  const prefix=t.int('registeredReleaseEvents'),hiddenNow=t.bool('hiddenAtStart');
  t.assume(between(prefix,0,termination.length));
  const loop=(key,f,n,pc)=>{
    if(key==='loop')return iteration(f,n,pc,lt(prefix,3),'registration prefix');
  };
  const a=guarded(t,source,wire,'wireInput',{'document.hidden':flag(hiddenNow)},
    'hand swept still turnable turning orbit endOrbit focus down move loop end size resize windowDown out blur visibility hide windowMove tilt tap api',
    '11e438ca2dbfafc72cfb6eec4c45d01f31495b1e83a85ff9b4e389e1b6a5a50c',contract,{holes:[turnable,turn,finish,focus,orbitDown,orbitMove,orbitEnd,size,windowDown,out,blur,hidden,pointer,tilt,tap],step:loop});
  const b=guarded(t,source,turn,'turning',{},'controller on timer class release down move loop end wheel cleanup',
    'c2cac6c399ddf97ee2372baf03f189c8d1791ba3dca6f82078906eea5c0ab2e4',contract,{holes:[on,release,down,move,end,wheel,close],step:loop});
  const reg=on.body;
  assert.equal(reg.expression.getText(),'canvas.addEventListener');
  assert.deepEqual(reg.arguments.slice(0,2).map(x=>x.getText()),['type','fn']);
  assert.equal(reg.arguments[2].properties[0].getText(),'...o');
  assert.equal(reg.arguments[2].properties.length,2);
  const selected=effectValue(reg.arguments[2],'signal');
  const ours=t.int('newSignal'),external=t.int('otherSignal');
  t.assume(lt(0,ours),lt(0,external),ne(ours,external));
  const id=lower(selected,{'ac.signal':num(ours),'o.signal':num(external)}).code;
  const clear=call(close,'clearTimeout').arguments[0],lastId=t.int('pendingTimer');
  t.assume(lt(0,lastId));
  const cancelId=lower(clear,{idle:num(lastId)}).code;
  const c=guarded(t,source,close,'unturn',{},'abort cancel class hand swept','f1426709800054730facc1a4aac064152fd08348fc16f89d16181516cdbb032e',contract,{holes:[clear]});
  const listen=and(b.did('down'),b.did('move'),b.did('wheel'),eq(id,ours));
  const timer=t.bool('timerLive'),load=t.bool('loading'),empty=t.bool('nullRoomId'),bound=t.bool('bound');
  const hook=call(source.tree('src/app/shell/boot.ts'),'station.room.subscribe').arguments[0];
  const guard=one(hook,ts.isIfStatement,'room removal').expression;
  const stop=predicate(guard,{'s.status':flag(load),"'loading'":flag(true),'s.id':flag(empty),null:flag(true)});
  assert.equal(hook.body.statements[0].thenStatement.getText(),'{ unturn?.(); unturn = null; }');
  t.assume(implies(timer,bound));
  const invoke=and(bound,stop),removed=and(invoke,c.did('abort'),eq(id,ours)),survives=and(bound,not(removed));
  const stays=and(timer,not(and(invoke,c.did('cancel'),eq(cancelId,lastId))));
  t.prove('A single input setup registers the canvas and window channels, reflecting an initially hidden page immediately',
    and(occurred(a,'hand swept still turnable orbit focus down move size resize windowDown out blur visibility windowMove tilt tap api'),
      occurred(a,'hide',hiddenNow),a.once('focus'),a.once('tap')));
  t.prove('Down, move, wheel and the three terminal pointer events share one controller and override any option signal',
    and(listen,occurred(b,'controller on timer class release cleanup'),eq(b.did('end'),lt(prefix,3)),
      eq(a.did('end'),lt(prefix,3)),implies(lt(prefix,3),between(op('+',prefix,1),1,3))));
  t.prove('On an empty loading notification, the shell unbinds a live turn and removes every controlled listener and timer',
    and(eq(survives,and(bound,not(and(load,empty)))),eq(stays,and(timer,not(and(load,empty)))),
      implies(invoke,and(not(survives),not(stays),occurred(c,'abort cancel class hand swept')))));
  t.prove('Repeated loading notifications cannot invoke an already retired binding',
    implies(invoke,not(and(stop,survives))));
  t.cover('A listener and scheduled wheel release can be retired together',and(load,empty,bound,timer));
  t.cover('An earlier loading notification retaining a non-null room keeps the listener bound',and(load,not(empty),survives));
  source.account(t,on,'turn.register','body',{notes:contract+' The final signal field is checked after the options spread.'});
  source.record('Turn binding removal on empty loading state',[hook]);
  return t;
}

export function inputWindow(source){
  const t=new Theory('window-input','Global pointer, visibility, tap, tilt, viewport and orbit termination decisions');
  const {wire,windowDown,out,blur,pointer,tilt,focus,tap,hidden}=inputNodes(source);
  const finish=fn(wire,'endOrbit'),size=v(wire,'size'),turnable=v(wire,'turnable');
  const orbit=t.bool('hasOrbit'),moved=t.bool('orbitMoved'),hand=t.bool('hasHand'),dragging=t.bool('handDragging'),swept=t.bool('wasSwept');
  const target=t.bool('onCanvas'),exists=t.bool('hasRelatedTarget'),spin=t.bool('canRotate'),allowed=t.bool('canTap'),plain=t.bool('plain'),usable=t.bool('usable');
  const screen=t.bool('isHidden'),gamma=t.bool('hasGamma'),beta=t.bool('hasBeta');
  t.assume(implies(dragging,hand),implies(moved,orbit));
  const env={hand:flag(hand),orbit:flag(orbit),'orbit?.moved':flag(moved),'hand?.on':flag(dragging),swept:flag(swept),
    'e.target':flag(target),canvas:flag(true),'pick?.rotatable':flag(spin),'e.relatedTarget':flag(exists),
    'can.tap()':flag(allowed),'e.gamma != null':flag(gamma),'e.beta != null':flag(beta),'document.hidden':flag(screen)};
  const s=guarded(t,source,finish,'endOrbit',env,'mark release orbitClass','df894561db2d4e8ede34c890d4a8cf631888cfd42a8d70b0b190fb77d6bc23ac',contract);
  const d=guarded(t,source,windowDown,'window.pointerDown',env,'reset gone','8235f2e37168bd3a120d38e443faaa45b9bfb02e939bef1d3b62baac40e5a3fa',contract);
  const away=guarded(t,source,out,'window.pointerOut',env,'gone','4c15366df46fc55a14f8e6c38a8da360292f07dd3f12da09ba6062fedd076a0a',contract);
  const b=guarded(t,source,blur,'window.blur',env,'end gone','4825b05307339a6c166a8920c97a2dc0f6fe05812752242acea0cb8ab365a566',contract);
  const toggle=call(focus,'canvas.classList.toggle').arguments[1];
  const pick=guarded(t,source,focus,'focus.orbit',env,'end toggle','0531a40ba498a4df135e0cb8f2781492a45589a1dd618acbf25131b5a9819859',contract,{holes:[toggle]});
  t.prove('Ending a moved orbit suppresses tap until the next reset. Blur and focus changes always end the orbit',
    and(occurred(s,'mark',moved),occurred(s,'release orbitClass'),occurred(b,'end gone'),occurred(pick,'end toggle'),
      eq(predicate(toggle,env),spin)));
  t.prove('A window press clears the pointer and resets the sweep only when neither interaction owns it',
    and(occurred(d,'gone'),occurred(d,'reset',and(not(orbit),not(hand))),occurred(away,'gone',not(exists))));
  const opts=call(pointer,'station.pointer').arguments[3];
  const send=guarded(t,source,pointer,'window.pointerMove',env,'notify','92809a43ac1185df0fbf0e08fa9ce4b2197952cc5f9c1c5e14ee59e85e12b057',contract,{holes:[opts]});
  const scene=predicate(effectValue(opts,'scene'),env),steer=predicate(effectValue(opts,'steer'),env);
  assert.equal(effectValue(opts,'at').getText(),'e.timeStamp');
  t.prove('A moving orbit consumes the pointer. Only non-dragging moves over the canvas request steering',
    and(occurred(send,'notify',not(moved)),eq(scene,target),eq(and(send.did('notify'),steer),and(not(moved),not(dragging),target))));
  const r=guarded(t,source,tilt,'window.orientation',env,'tilt','6b50a26f3f30413c9fb128ea0de634450f188086c2a9c373925d0a6d132e336b',contract);
  const u=guarded(t,source,tap,'canvas.tap',env,'tap','13054ceff01792b2da3df18a4b208da06b90ab1023aa53980b2729eb239a47f5',contract);
  const visibility=call(hidden,'station.setHidden').arguments[0];
  const h=guarded(t,source,hidden,'window.hidden',env,'hidden','b4a7ea2ba4739a0ebdd94445b46cbff80256c6ca4b5264965d1156feda955a7f',contract,{holes:[visibility]});
  const turning=predicate(turnable.body,{'turn.usable()':flag(usable),'can.plain()':flag(plain)});
  t.prove('A tilt needs both angles and no route drag. A tap needs permission and no prior sweep. Plain mode prevents turning',
    and(occurred(r,'tilt',and(gamma,beta,not(dragging))),occurred(u,'tap',and(allowed,not(swept))),
      eq(turning,and(usable,not(plain)))));
  t.prove('The hidden flag is forwarded on visibility changes',and(h.did('hidden'),eq(predicate(visibility,env),screen)));
  const view=['innerWidth','innerHeight','devicePixelRatio'],vars=Object.fromEntries(view.map(k=>[k,num(t.int(k))]));
  assert.equal(size.body.expression.getText(),'station.resize');assert.equal(size.body.arguments.length,3);
  t.prove('Resize preserves the positional order of client width, client height and device ratio',
    and(...size.body.arguments.map((n,k)=>eq(lower(n,vars).code,vars[view[k]].code))));
  source.account(t,size,'input.size','body',{notes:'The three arguments are equality tokens, including an arbitrary device ratio.'});
  source.account(t,turnable,'turnable','body',{notes:contract});
  return t;
}

export function orbitEvents(source){
  const {orbitDown:down,orbitMove:move,orbitEnd:end}=inputNodes(source);
  const t=new Theory('orbit-input','Orbit ownership, pointer capture failures and drag thresholds','QF_NIRA');
  const primary=t.bool('primary'),button=t.bool('secondaryButton'),allowed=t.bool('permitted'),rotatable=t.bool('rotatable');
  const present=t.bool('orbit'),own=t.bool('samePointer'),contact=t.bool('buttons'),drag=t.bool('dragging'),error=t.bool('captureRejected');
  const length=t.real('stepDistance'),slop=scalar(v(source.tree('src/tap.ts'),'TAP_SLOP'),{});
  t.assume(le(z,length),implies(drag,present));
  const env={'e.isPrimary':flag(primary),'e.button':flag(button),'can.tap()':flag(allowed),'station.focused.get()?.rotatable':flag(rotatable),
    orbit:flag(present),'orbit.id':flag(own),'e.pointerId':flag(true),'e.buttons':flag(contact),'orbit.moved':flag(drag),
    'Math.hypot(dx, dy)':real(length),TAP_SLOP:slop};
  const start=guarded(t,source,down,'orbit.pointerDown',env,'reset claim','8f0ea411c515ebd9ddc3aed7b041dd0edf22dd1cd44b05c1f4ccda117d099a10',contract);
  const speed=v(move,'speed'),deltas=call(move,'station.orbit').arguments;
  const f=guarded(t,source,move,'orbit.pointerMove',env,'finish delta begin capture class x y speed orbit',
    'a248a4095312dbced0b5edf236a251f464186471531d0c874090c65d67aff0cb',contract,{holes:[speed,...deltas],step(key,self,n,pc){if(key==='capture')return self.mayThrow(n,pc,error,'capture failure');}});
  const last=guarded(t,source,end,'orbit.pointerEnd',env,'finish','1b720106cbd2d5c115c77606d420db2a214c3596ca11989f69c4e8776f8defa7',contract);
  const match=and(present,own),active=and(match,contact,allowed),begins=and(active,not(drag),lt('6.0',length));
  const change=and(active,or(drag,lt('6.0',length)));
  t.prove('A new orbit needs a permitted primary press with the main button on a rotatable object',
    occurred(start,'reset claim',and(primary,not(button),allowed,rotatable)));
  t.prove('A move cannot end or change another pointer’s orbit. Every matching terminal event ends it',
    and(occurred(last,'finish',match),occurred(f,'finish',and(match,or(not(contact),not(allowed)))),
      implies(not(match),not(or(f.did('finish'),f.did('orbit'),f.did('capture'))))));
  t.prove('A first motion must exceed six pixels. Pointer capture failure does not cancel an accepted move',
    and(occurred(f,'begin capture class',begins),occurred(f,'x y speed orbit',change),
      implies(and(error,begins),f.did('orbit')),not(f.result.fail)));
  const w=t.real('width'),h=t.real('height'),dx=t.real('horizontal'),dy=t.real('vertical'),scale=t.real('sensitivity');
  t.assume(lt(z,w),lt(z,h));
  assert.equal(speed.operatorToken.getText(),'/');
  const den=formula(speed.right,{innerWidth:real(w),innerHeight:real(h)}),top=formula(speed.left,{});
  t.assume(eq(mul(scale,den),top));
  const args=deltas.map(d=>formula(d,{dx:real(dx),dy:real(dy),speed:real(scale)}));
  t.prove('The angular sensitivity is positive and capped at 3/320 for every viewport',
    and(lt(z,scale),le(mul('320.0',scale),'3.0'),eq(mul(max('320.0',min(w,h)),scale),'3.0')));
  t.prove('Accepted orbit deltas reverse horizontal motion and retain 58 percent of vertical motion',
    and(eq(args[0],mul(op('-',dx),scale)),eq(args[1],mul('0.58',mul(dy,scale)))));
  t.cover('A failed capture still delivers the first orbit step',and(error,begins,f.did('orbit')));
  return t;
}

export function wheelEvents(source){
  const {wheel}=inputNodes(source),turn=v(source.tree('src/engine/turn.js'),'TURN');
  const t=new Theory('route-wheel','Direction, scale, reduced motion accumulation and trailing release for the route wheel','QF_NIRA');
  const x=t.real('deltaX'),y=t.real('deltaY'),w=t.real('pageWidth'),kind=t.real('deltaMode'),saved=t.real('banked');
  const shift=t.bool('shift'),plain=t.bool('plain'),hand=t.bool('handDragging'),still=t.bool('still'),can=t.bool('mayTurn');
  const constants=Object.fromEntries(['LINE','STEP','WHEEL','LEAN','IDLE','VERTICAL'].map(key=>['TURN.'+key,scalar(effectValue(turn,key),{})]));
  const env={...constants,'e.deltaX':real(x),'e.deltaY':real(y),'e.deltaMode':real(kind),innerWidth:real(w),'e.shiftKey':flag(shift)};
  const code=v(wheel,'d'),delta=t.real('wheelDelta',formula(code,env));
  const sum=t.real('total',op('+',saved,delta)),truncated=t.int('stepCount'),n=op('to_real',truncated);
  const update=one(wheel,z=>ts.isBinaryExpression(z)&&z.operatorToken.getText()==='-=','bank subtraction');
  assert.equal(update.left.getText(),'banked');
  assert.equal(v(wheel,'n').getText(),'Math.trunc(banked / TURN.STEP)');
  const rem=t.real('remainder',sub(sum,formula(update.right,{...constants,n:real(n)})));
  const step=constants['TURN.STEP'].code;
  t.assume(lt(z,w),lt(abs(saved),step),lt(z,step),
    ite(le(z,sum),and(le(mul(n,step),sum),lt(sum,mul(op('+',n,u),step))),
      and(lt(mul(sub(n,u),step),sum),le(sum,mul(n,step)))));
  const [idle,finish]=all(wheel,ts.isArrowFunction).filter(cb=>cb!==wheel);
  const motion=call(wheel,'turn.drag').arguments[0];
  const vars={'can.plain()':flag(plain),d:real(delta),'turnable(turn)':flag(can),'hand?.on':flag(hand),still:flag(still),n:num(truncated)};
  const f=guarded(t,source,wheel,'turn.wheel',vars,'select prevent cancel add count subtract step reset drag finish',
    'e41354761b2e4d69acebb59941a2341f4efd538be47c49a7389c3b9c6c968b13',contract+' Exact arithmetic before JavaScript rounding. The truncation result is an integer characterized by inequalities in each sign case.',{
      holes:[code,update.right,idle,finish,motion]});
  const base=ite(lt(abs(y),abs(x)),x,ite(shift,y,z));
  const actual=mul(base,ite(eq(kind,u),'33.0',ite(eq(kind,'2.0'),w,u)));
  const used=and(not(plain),ne(delta,z)),accepted=and(used,can,not(hand));
  t.prove('Only dominant horizontal movement or shift-modified vertical movement contributes, scaled in lines, pages or pixels',
    eq(delta,actual));
  t.prove('Only a nonzero selected delta outside plain mode suppresses the default. Turning also requires permission and no hand drag',
    and(occurred(f,'prevent',used),occurred(f,'cancel',accepted),occurred(f,'add count subtract reset',and(accepted,still)),
      occurred(f,'step',and(accepted,still,ne(truncated,0))),occurred(f,'drag finish',and(accepted,not(still)))));
  t.prove('The reduced-motion bank retains a signed remainder strictly smaller than a 100-pixel step',
    and(eq(step,'100.0'),lt(abs(rem),'100.0'),implies(le(z,sum),le(z,rem)),implies(le(sum,z),le(rem,z)),
      eq(eq(truncated,0),lt(abs(sum),'100.0'))));
  const position=t.real('startingAngle'),adjusted=formula(motion,{...constants,d:real(delta),'turn.angle()':real(position)});
  const reset=guarded(t,source,idle,'wheel.reset',{},'clear','9c839590087212807a9c17d8c7744b04295f57b1c7de155a86204575b8f7b85d',contract);
  const release=call(finish,'turn.release'),lean=release.arguments[1];
  const handLater=t.bool('laterDrag'),tail=guarded(t,source,finish,'wheel.release',{'hand?.on':flag(handLater)},'release','748de563690d24dade3acb25502cb9ea8cddd892289daa7adb589f3cca0d6b04',contract,{holes:[lean]});
  const amount=formula(lean,{...constants,'Math.sign(d)':real(ite(lt(z,delta),u,ite(lt(delta,z),'(- 1.0)',z)))});
  t.prove('Moving mode adjusts the angle by 0.005 per pixel and the final timer cannot release an active hand drag',
    and(eq(adjusted,sub(position,mul(delta,'0.005'))),occurred(tail,'release',not(handLater)),reset.did('clear'),
      eq(constants['TURN.IDLE'].code,'160.0'),implies(ne(delta,z),eq(amount,ite(lt(delta,z),'0.5','(- 0.5)')))));
  for(const [k,label] of [[1,'line'],[2,'page'],[0,'pixel']])
    t.cover('A '+label+' event can add a whole step',and(eq(kind,k+'.0'),accepted,still,lt(0,truncated)));
  return t;
}

export function dragEvents(source){
  const {turn,down,move,end}=inputNodes(source);
  const t=new Theory('route-drag','Mouse and touch ownership, horizontal capture and trail safety');
  const exists=t.bool('hand'),drag=t.bool('isDragging'),own=t.bool('samePointer'),allowed=t.bool('turnable'),held=t.bool('held');
  const primary=t.bool('primary'),mouse=t.bool('isMouse'),button=t.bool('notMainButton'),active=t.bool('hasButton');
  const captured=t.bool('captureFailure'),moved=t.bool('beyondTapSlop'),steep=t.bool('steeperThanLimit');
  const len=t.int('priorTrailLength'),expired=t.bool('secondSampleExpired'),flying=t.bool('wasMoving');
  t.assume(between(len,0,4294967294),implies(or(held,drag),exists));
  const env={hand:flag(exists),'e.isPrimary':flag(primary),'e.pointerType':flag(mouse),"'mouse'":flag(true),'e.button':flag(button),
    'turnable(turn)':flag(allowed),'e.pointerId':flag(own),'hand.id':flag(true),'e.buttons':flag(active),'hand.on':flag(drag),
    'Math.hypot(dx, dy) <= TAP_SLOP':flag(not(moved)),'Math.abs(dx) < Math.abs(dy) * TURN.SLOPE':flag(steep)};
  const acquire=v(down,'held');
  assert.equal(acquire.left.getText(),'swept');
  assert.equal(acquire.operatorToken.getText(),'=');
  const grip=predicate(acquire.right,{'turn.moving()':flag(flying),'turn.grab(), true':flag(true)});
  const start=guarded(t,source,down,'turn.pointerDown',env,'release reset hold record','d7ee9ba17e367f17f20fd4acd77b0c5d9d695216f02f155d43fce98ded3f725f',contract,{holes:[acquire.right]});
  const loop=one(move,ts.isWhileStatement,'trail trimming');
  const afterPush=op('+',len,1);
  assert.equal(loop.expression.operatorToken.getText(),'&&');
  assert.equal(loop.expression.left.left.getText(),'tr.length');
  const trim=predicate(loop.expression,{'tr.length':num(afterPush),'e.timeStamp - tr[1][0] > TURN.FLING * 1000':flag(expired)});
  const motion=guarded(t,source,move,'turn.pointerMove',env,'release delta decline begin angle start capture drag trail sample loop shift',
    '8099c73c898dd7895e2345e957ac637e03e80c5967a5b25477903e7f609b7587',contract+' One loop iteration represents an arbitrary remaining trail. Length after push is from one through the maximum array length. The separate proof covers the scalar tests.',{
      holes:[loop.expression],
      step(key,f,node,pc){
        if(key==='capture')return f.mayThrow(node,pc,captured,'pointer capture failure');
        if(key==='loop')return iteration(f,node,pc,trim,'arbitrary trail suffix');
      }
    });
  const stop=guarded(t,source,end,'turn.pointerEnd',env,'release','c33d50e27d5442bc672febd3da471f2aeee2883c5108f5379ae0655ce73323ef',contract);
  const match=and(exists,own),can=and(match,active,allowed),begin=and(can,not(drag),moved,not(steep));
  const step=or(and(can,drag),begin);
  t.prove('A new gesture releases the old one first and accepts only a primary, permitted pointer with a valid mouse button',
    and(occurred(start,'release',exists),occurred(start,'reset'),occurred(start,'hold record',and(primary,allowed,or(not(mouse),not(button))))));
  t.prove('An accepted press holds and suppresses the subsequent tap exactly when the turn was moving',
    eq(and(start.did('hold'),grip),and(start.did('record'),flying)));
  t.prove('Only the owning pointer can release or drive a selected route',
    and(occurred(stop,'release',match),occurred(motion,'release',and(match,or(not(active),not(allowed)))),
      occurred(motion,'decline',and(can,not(drag),moved,steep)),occurred(motion,'begin angle start capture',begin),
      occurred(motion,'drag trail sample loop',step)));
  t.prove('An accepted drag keeps running when capture fails. A first vertical swipe or a small motion never drags',
    and(implies(and(begin,captured),and(motion.did('sample'),not(motion.result.fail))),
      implies(and(not(drag),or(steep,not(moved))),not(motion.did('drag')))));
  const after=ite(trim,op('-',afterPush,1),afterPush);
  t.prove('The trimming guard reads index one only with three or more samples. Every removal preserves two and decreases length',
    and(eq(trim,and(lt(2,afterPush),expired)),implies(trim,and(lt(after,afterPush),le(2,after),lt(1,afterPush))),
      implies(le(afterPush,2),eq(after,afterPush)),le(1,after)));
  const release=fn(turn,'letGo'),endEnv={...env,'h?.on':flag(drag),'h?.held':flag(held)};
  const velocity=call(release,'turn.release').arguments[0];
  const done=guarded(t,source,release,'turn.letGo',endEnv,'snapshot clear samples release','bae3f8117b194ad5b68b168817a076aac45c5420d2085932b2ce02e57df7aba8',contract,{holes:[velocity]});
  t.prove('Every release forgets the hand, including a press that never moved. Only held or dragged turns are released',
    and(occurred(done,'snapshot clear'),occurred(done,'samples release',or(drag,held)),done.once('release')));
  t.cover('A moving controller may be grabbed and released before collecting a trail',and(start.did('record'),grip,flying,held,not(drag),eq(len,0),done.did('release')));
  return t;
}

export function dragMath(source){
  const {turn,move}=inputNodes(source),root=fn(turn,'letGo'),constants=v(source.tree('src/engine/turn.js'),'TURN');
  const t=new Theory('route-motion','Velocity eligibility, slope and touch thresholds and a continuous grab','QF_NIRA');
  const x=t.real('dx'),y=t.real('dy'),dist=t.real('length'),span=t.real('sampleSpan'),age=t.real('msSinceLast');
  const speed=t.real('measuredVelocity'),samples=t.bool('hasSamples'),per=t.real('pixelsPerRadian'),angle=t.real('originalAngle');
  const captured=t.real('angleAtGrab'),observed=t.real('angleBeforeGrab');
  t.assume(le(z,dist),lt(z,per));
  const vars={dx:real(x),dy:real(y),'Math.hypot(dx, dy)':real(dist),TAP_SLOP:scalar(v(source.tree('src/tap.ts'),'TAP_SLOP'),{}),
    'TURN.SLOPE':scalar(effectValue(constants,'SLOPE'),{}),'TURN.FLING':scalar(effectValue(constants,'FLING'),{})};
  const tests=all(move,ts.isIfStatement).map(n=>n.expression);
  const small=formula(tests[3],vars,'Bool'),steep=formula(tests[4],vars,'Bool');
  t.prove('A first gesture of at most six pixels stays a tap. A tie at the unit slope belongs to horizontal motion',
    and(eq(small,le(dist,'6.0')),eq(steep,lt(abs(x),abs(y))),implies(eq(abs(x),abs(y)),not(steep))));
  const release=call(root,'turn.release').arguments[0];
  const input={...vars,b:flag(samples),span:real(span),'e.timeStamp - b[0]':real(age),'(b[1] - a[1]) / span':real(speed)};
  const allowed=formula(release.condition,input,'Bool'),value=formula(release,input);
  const accept=and(samples,lt('0.008',span),lt(age,'100.0'));
  t.prove('Only a nonempty recent trail spanning over eight milliseconds supplies velocity, so division by zero is unreachable',
    and(eq(allowed,accept),eq(value,ite(accept,speed,z)),implies(allowed,lt(z,span))));
  const initial=one(move,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='='&&n.left.getText()==='hand.a0','drag origin').right;
  const delta=t.real('delta');
  t.assume(eq(mul(per,delta),x));
  const start=formula(initial,{a:real(observed),'hand.a0':real(angle),'turn.grab()':real(captured),'dx / hand.per':real(delta)});
  const dragged=formula(call(move,'turn.drag').arguments[0],{'hand.a0':real(start),'dx / hand.per':real(delta)});
  t.prove('A turn already moving at grab time is not displaced a second time. A stationary grab includes the full delta',
    eq(dragged,ite(eq(angle,observed),op('+',captured,delta),captured)));
  return t;
}
export function inputEvents(source){
  const bindings=inputLifetime(source);
  bindings.facts=clientReplay(source);
  return [bindings,inputWindow(source),orbitEvents(source),wheelEvents(source),dragEvents(source),dragMath(source)];
}
