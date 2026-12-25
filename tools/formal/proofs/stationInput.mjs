// Station visibility, frame scheduling, pointer handling and inspection commands.
import assert from 'node:assert/strict';
import { ts, fn, method, local, call, one } from '../lib/source.mjs';
import { Theory, and, or, eq, not, implies, ite, op, between } from '../lib/logic.mjs';
import { flag, num, real } from '../lib/translate.mjs';
import { Flow, expression, assignment, outcome } from '../lib/control.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { stationApi } from './stationTap.mjs';
import { stationFile } from './handoff.mjs';

const observed='Optional calls are checked at the dispatch point. All synchronous operations complete normally and no callback re-enters the caller.';
function visibility(source,root,api){
  const t=new Theory('station-scheduling','Station activation, hidden frames and resumption');
  const active=t.bool('active'),started=t.bool('started'),hidden=t.bool('hidden'),pending=t.bool('framePending');
  const on=t.bool('requestedActive'),now=t.bool('requestedHidden');
  const change=(key,v)=>(f,n,pc)=>{const [name,value]=assignment(expression(n));assert.equal(name,key);f.set(key,v??f.read(value),pc);};
  const a=recordedFlow(t,source,method(api,'setActive'),'setActive',{active:flag(active),on:flag(on)},[
    ['assign','active = on',change('active')],['resume','resume()'],
  ],observed);
  const h=recordedFlow(t,source,method(api,'setHidden'),'setHidden',{hidden:flag(hidden),now:flag(now)},[
    ['assign','hidden = now',change('hidden')],['resume','resume()'],['wake','wake?.()'],['warm','void warmAhead()'],
  ],observed);
  const r=recordedFlow(t,source,fn(root,'resume'),'resumeStation',{started:flag(started),active:flag(active),hidden:flag(hidden),raf:flag(pending)},[
    ['clock','clock.getDelta()'],['reader','readingChanged = true'],['reset','timer.reset()'],['rest','gov.rest(500)'],
    ['frame','raf = requestAnimationFrame(frame)',change('raf',flag(true))],
  ],'The frame scheduler returns a truthy identifier. The clock, governor and timer calls do not change the pending frame token.');
  const start=and(not(active),on),show=and(hidden,not(now)),hide=and(not(hidden),now);
  t.prove('Activation resumes only on an inactive-to-active edge and always leaves the requested flag',
    and(eq(a.get('active'),on),eq(a.did('assign'),not(eq(on,active))),eq(a.did('resume'),start)));
  t.prove('Only a transition to hidden triggers wake and warm-ahead. Only a transition to visible resumes',
    and(eq(h.get('hidden'),now),eq(h.did('assign'),not(eq(now,hidden))),eq(h.did('resume'),show),
      eq(h.did('wake'),hide),eq(h.did('warm'),hide)));
  const live=and(started,active,not(hidden));
  t.prove('Resume touches the clock, reader and timing state only on a started active visible station',
    and(...['clock','reader','reset','rest'].map(k=>eq(r.did(k),live))));
  t.prove('An existing frame is never duplicated. A live station leaves a pending frame',
    and(eq(r.did('frame'),and(live,not(pending))),eq(r.get('raf'),or(live,pending))));
  const handler=method(api,'onFrame'),off=one(handler,ts.isArrowFunction,'frame unsubscribe');
  const member=t.bool('initialMember');
  const ops=(node,name,action,expected,value)=>{
    const f=new Flow(t,source,node,name,{member:flag(member)});
    f.action=(n,pc,row)=>{
      assert.equal(expression(n).getText(),expected);f.set('member',flag(value),pc);row.effect=action;return outcome(pc);
    };
    if(node===handler)f.returned=(e,pc,row)=>{assert.equal(e,off);f.emit('return handle',pc);row.effect='return handle';};
    f.run('body','Set membership is represented for an arbitrary callback. Set.add and delete do not invoke the registered function.');
    return f;
  };
  const add=ops(handler,'onFrame','subscribe','frames.add(fn)',true);
  const remove=ops(off,'unsubscribeFrame','remove','frames.delete(fn)',false);
  t.prove('Registration stores its callback and returns the remover. The remover clears membership even on a repeated call',
    and(add.get('member'),add.did('return handle'),not(remove.get('member'))));
  const view=method(api,'setView'),close=t.bool('close'),still=t.bool('still'),instant=t.bool('instant'),prior=t.int('priorView');
  const v=recordedFlow(t,source,view,'setView',{
    "v === 'close'":flag(close),still:flag(still),'how?.now':flag(instant),viewTarget:num(0),view:num(prior),
  },[['clear','pausedStudy = null'],['target',view.body.statements[1],change('viewTarget')],['view','view = viewTarget',change('view')],
    ['clock','t0 = uTime.value'],['poll','view$.poll()']], 'The prior view is an equality token. Endpoints 0 and 1 mean wide and close. Other values represent intermediate positions.');
  const target=ite(close,1,0),apply=or(still,instant);
  t.prove('Every view change clears study and notifies observers. Only immediate or still mode snaps the view and clock',
    and(v.did('clear'),v.did('poll'),eq(v.get('viewTarget'),target),eq(v.did('clock'),apply),eq(v.did('view'),apply),
      eq(v.get('view'),ite(apply,target,prior))));
  return t;
}

function pointer(source,root,api){
  const t=new Theory('pointer','Hover rate, touch exclusion and inspection controls','QF_LIRA');
  const motion=t.bool('still'),steer=t.bool('steerDisabled'),touch=t.bool('touch'),scene=t.bool('scene'),iris=t.bool('iris');
  const active=t.bool('active'),room=t.bool('room'),elapsed=t.real('elapsedMs'),busy=t.bool('busy'),leaving=t.bool('leaving');
  t.assume(implies(iris,room));
  const p=method(api,'pointer');
  const env={still:flag(motion),'how.steer !== false':flag(not(steer)),"type !== 'touch'":flag(not(touch)),
    'how.scene':flag(scene),'room?.eyepiece?.iris.value':flag(iris),'room.eyepiece?.iris.value':flag(iris),
    'at - hovered':real(elapsed),active:flag(active),room:flag(room),pointer:flag(t.bool('priorPointer')),onScene:flag(t.bool('priorScenePoint'))};
  const coordinate=(key,yes)=>(f,n,pc)=>{
    const [name,expr]=assignment(expression(n));assert.equal(name,key);
    assert.equal(expr.whenTrue.getText(),yes);assert.equal(expr.whenFalse.getText(),'null');
    f.set(name,flag(f.test(expr.condition)),pc);
  };
  const f=recordedFlow(t,source,p,'updatePointer',env,[
    ['steer','mouse.set((x / W) * 2 - 1, (y / H) * 2 - 1)'],
    ['pointer',p.body.statements[1],coordinate('pointer','{ x, y }')],['aim','aim = true'],
    ['scene',p.body.statements[3],coordinate('onScene','[x, y]')],['timestamp','const at = how.at ?? performance.now();'],
    ['hover','hovered = at'],['cursor','setCursor(hitAt(room.picks, x, y))'],
  ],'The elapsed time is the observed finite JS difference. Coordinates are preserved in the scene and pointer records. Steering is checked at dispatch with positive dimensions.');
  const tracked=and(scene,not(touch)),hover=and(room,not(iris),active,op('>',elapsed,'60.0'));
  t.prove('Only ordinary motion with steering enabled moves the mouse. Touch never creates a desktop pointer',
    and(eq(f.did('steer'),and(not(motion),not(steer))),f.did('aim'),eq(f.get('pointer'),tracked)));
  t.prove('The telescope accepts scene coordinates even for touch input',eq(f.get('onScene'),and(scene,or(not(touch),iris))));
  t.prove('Cursor updates require an active room, closed telescope and more than sixty elapsed milliseconds',
    and(eq(f.did('hover'),hover),eq(f.did('cursor'),hover)));
  t.cover('An active touch away from the scene may still run hit testing',and(touch,not(scene),f.did('cursor')));
  const gone=recordedFlow(t,source,method(api,'pointerGone'),'pointerGone',{},[['pointer','pointer = null'],['scene','onScene = null']],observed);
  t.prove('Pointer departure clears both coordinate records',and(gone.did('pointer'),gone.did('scene')));
  const clock=t.bool('clock'),clear=t.bool('clearClock'),animate=t.bool('animated');
  const clockNode=method(api,'observeClock'),timing=call(clockNode,'steering').arguments[0];
  const c=recordedFlow(t,source,clockNode,'observeClock',{'value === null':flag(clear),animate:flag(animate),busy:flag(busy),leaving:flag(leaving),
    "focus.pick?.inspection?.key === 'clock'":flag(clock)},
    [['clear','displayedClock = null'],['steer','steering(animate ? 1180 : 470)'],['set','observer.set(value, animate)']],observed);
  const allowed=not(or(busy,leaving));
  t.prove('The live clock receives updates only outside travel. Clearing the display remains possible during travel',
    and(eq(c.did('clear'),clear),eq(c.did('set'),and(allowed,clock)),c.did('steer'),eq(c.read(timing).code,ite(animate,1180,470))));
  const model=t.bool('model'),match=t.bool('matchingModel');
  const d=recordedFlow(t,source,method(api,'demonstrate'),'demonstrate',{model:flag(model),busy:flag(busy),leaving:flag(leaving),
    'model.key !== focus.pick?.inspection?.key':flag(not(match))},[['steer','steering(700)'],['show','instrument.show(model, rect)']],observed);
  const accepted=or(not(model),and(allowed,match));
  t.prove('Displaying an instrument needs a matching live model. Clearing it is always allowed',
    and(eq(d.did('steer'),accepted),eq(d.did('show'),accepted)));
  const orbit=recordedFlow(t,source,method(api,'orbit'),'orbit',{busy:flag(busy),leaving:flag(leaving)},
    [['steer','steering(420)'],['move','focus.pick?.inspection?.move(dx, dy)']],observed);
  t.prove('Orbit always updates steering but never attempts a move during entry or departure',and(orbit.did('steer'),eq(orbit.did('move'),allowed)));
  const tilt=recordedFlow(t,source,method(api,'tilt'),'tilt',{still:flag(motion)},[
    ['move','mouse.set(THREE.MathUtils.clamp(gamma / 30, -1, 1), THREE.MathUtils.clamp((beta - 45) / 30, -1, 1))'],
  ],'Checks the dispatch gate and both clamp arguments. Device sensor accuracy and the library clamp implementation are external.');
  t.prove('Still mode suppresses tilt movement',eq(tilt.did('move'),not(motion)));
  const software=t.bool('software');
  const steering=recordedFlow(t,source,fn(root,'steering'),'steering',{software:flag(software),still:flag(motion)},
    [['clear','pausedStudy = null'],['until','steeringUntil = performance.now() + ms'],['frame','steeringFrame = true']],observed);
  t.prove('Steering releases a paused study and only moving software rendering enters the timed steering state',
    and(steering.did('clear'),eq(steering.did('until'),and(software,not(motion))),eq(steering.did('frame'),and(software,not(motion)))));
  return t;
}

function dimensions(source,root,api){
  const t=new Theory('station-dimensions','Resize handling and vertical marker clearance','QF_LIRA');
  const w=t.int('width'),h=t.int('height'),wasW=t.int('oldWidth'),wasH=t.int('oldHeight'),ratio=t.real('ratio');
  const cw=t.int('canvasWidth'),ch=t.int('canvasHeight'),display=t.bool('displayed'),room=t.bool('room'),active=t.bool('active'),busy=t.bool('busy');
  t.assume(...[w,h,wasW,wasH,cw,ch].map(v=>between(v,0,4294967295)),op('>',ratio,'0.0'));
  const node=method(api,'resize'),changed=local(node,'changed');
  const f=new Flow(t,source,node,'resizeStation',{W:num(wasW),H:num(wasH),width:num(w),height:num(h),DPR:real('1.0'),dpr:real(ratio),
    'canvas.width':num(cw),'canvas.height':num(ch),displayed:flag(display),room:flag(room),active:flag(active),busy:flag(busy),changed:flag(false)});
  f.action=(n,pc,row)=>{
    if(ts.isVariableStatement(n)){
      assert.equal(n,changed.parent.parent);assert.equal(n.declarationList.declarations.length,1);
      f.set('changed',flag(f.test(changed.initializer)),pc);row.effect='compare old size';
    }else{
      const e=expression(n),text=e.getText();
      if(['resize()','reader.poll()','crop = coverView(displayed, canvas.width / canvas.height, W / H)','callFrames(uTime.value)'].includes(text)){
        f.emit(text,pc,{w:f.get('W'),h:f.get('H')});
      }else{
        const [k,v]=assignment(e);assert(['W','H','DPR'].includes(k));f.set(k,f.read(v),pc);
      }
      row.effect=text;
    }
    return outcome(pc);
  };
  f.run('control','Viewport sizes are nonnegative integers. The canvas sizes and room flags are sampled after renderer resize. Callbacks return normally without changing the stored dimensions.');
  const resized=not(and(eq(w,wasW),eq(h,wasH))),valid=and(...[w,h,cw,ch].map(n=>op('>',n,0)));
  const crop=and(resized,valid,display,room,active,not(busy));
  const event=f.calls('crop = coverView(displayed, canvas.width / canvas.height, W / H)')[0];
  t.prove('The station stores the complete new size and always invokes resize and the reader poll',
    and(eq(f.get('W'),w),eq(f.get('H'),h),eq(f.get('DPR'),ratio),f.did('resize()'),f.did('reader.poll()')));
  t.prove('Only a changed positive live viewport can recrop the frame and notify listeners',
    and(eq(event.pc,crop),eq(f.did('callFrames(uTime.value)'),crop)));
  t.prove('Both aspect-ratio divisions use positive denominators whenever coverView runs',
    implies(event.pc,and(op('>',event.data.h,0),op('>',ch,0))));
  const covered=t.bool('covered'),has=t.bool('marker'),left=t.real('left'),right=t.real('right'),top=t.real('top'),bottom=t.real('bottom');
  const x0=t.real('start'),x1=t.real('end'),marker=t.real('markerTop');
  t.assume(op('<=',left,right),op('<=',top,bottom),op('<=',x0,x1));
  const c=new Flow(t,source,fn(root,'clearance'),'clearance',{covered:flag(covered),'covered.left':real(left),'covered.right':real(right),
    'covered.top':real(top),'covered.bottom':real(bottom),x0:real(x0),x1:real(x1),'markerTop !== undefined':flag(has),
    markerTop:real(marker),H:num(h),value:real('0.0')});
  c.returned=(e,pc)=>{const v=c.read(e);c.set('value',v.sort==='Int'?real(op('to_real',v.code)):v,pc);};
  const complete=c.run('body','Finite ordered bounds and real arithmetic. The function may give negative clearance if the covered region begins below the viewport.');
  const overlaps=and(covered,op('>',right,x0),op('<',left,x1),or(not(has),op('>',bottom,marker)));
  t.prove('Touching an edge or ending at the marker gives zero. Overlap uses the entire distance from top to viewport bottom',
    and(complete.ret,eq(c.get('value'),ite(overlaps,op('-',op('to_real',h),top),'0.0'))));
  t.prove('A top inside the viewport always gives a clearance within the screen height',
    implies(between(top,'0.0',op('to_real',h)),between(c.get('value'),'0.0',op('to_real',h))));
  t.cover('A below-screen overlay can produce negative clearance',op('<',c.get('value'),'0.0'));
  return t;
}

export function stationInput(source){
  const root=fn(source.tree(stationFile),'createStation'),api=stationApi(source);
  return [visibility(source,root,api),pointer(source,root,api),dimensions(source,root,api)];
}
