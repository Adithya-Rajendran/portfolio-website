// Whole frame scheduling, presentation, timing brackets, focus, pacing and pointer effects.
import assert from 'node:assert/strict';
import { ts, fn, all, local } from '../lib/source.mjs';
import { Flow, outcome } from '../lib/control.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, and, or, eq, not, ite, implies, between } from '../lib/logic.mjs';
import { frameReplay } from '../lib/frame-replay.mjs';
import { stationFile } from './handoff.mjs';

const effects=[
  'consumeFrame schedule quality discard tick unpause advance clearPoint clearWide',
  'testProbe releaseProbe degrade downgrade rescale resetProbe consumeReading pollQuick notifyQuick consumeRepaint calm',
  'clearReading slow calmFlag resetCalm rest drawn motion interval steering change moving preview requested',
  'uploads currentUploads previousUploads samples tier scale resetTier saveChange scaleMotion saveStable stream',
  'turnSource seen turn select seenByHand pose above camera movement view intro ease smooth drift sway hero close look target',
  'projectPath position arc direction trip travelTime focusStep glide inspection placeInspection copyPose swayX swayY',
  'arcIn lerpIn aimIn arcOut lerpOut aimOut shotStep observerScale instrumentScale positionCopy aimCopy cameraLook matrix',
  'update startedTiming begin draw end stillLounge streamStatus pause finish consumeFirst armProbe',
  'clearIris cursorIris clearGone hit hover consumeAim aimTime cursor turnHint polls focused gliding viewPoll readerPoll contact',
  'point wide notify prepare log trim',
].join(' ').split(' ');

export function frameClaims(source){
  const t=new Theory('station-frame','Every rendering decision from frame request to final notification');
  const root=fn(source.tree(stationFile),'createStation'),node=fn(root,'frame');
  const guards=all(node,ts.isIfStatement).map(n=>n.expression);
  source.review('Frame effects and their ordering',[node],'f2bf41fd612026aa5c48c96f2587388421e09a1d7a030d17e90b0758949a2c33',guards);
  const declarations={
    hidden:'hidden',active:'active',browse:"document.documentElement.classList.contains('browse')",
    room:'room',busy:'busy',changed:'quality !== getTextureQuality()',quick:'quickRead',repaint:'repaint',
    ready:'queue.ready()',paused:'pausedStudy',reading:'readingChanged',warming:'warming',
    hold:'holdStudy(room.scene.userData.stream, pausedStudy, performance.now() - presentedAt)',
    probe:'probe',black:'black',measured:'black !== undefined',settled:'focus.f >= 1',calmRequest:'focus.pick?.calm?.()',
    oldCalm:'wasCalm',requestedCalm:"Q.has('calm')",still:'still',mobile:'mobile',delayed:'delayed()',low:'gov.scale < .74',
    recent:'t - drawn < CALM',automatic:'automatic',software:'software',requested:'requestedPreview',different:'view !== viewTarget',
    focusMoving:'focus.f < 1',steering:'steeringFrame',steeringTime:'performance.now() < steeringUntil',turning:'room.turn?.moving()',
    oldMotion:'moving',oldPreview:'preview',governor:'gov.update(rawDt * 1000, gpuSamples, uploadFrame)',
    pin:'gov.scalePinned',locked:'TIER_PINNED',unsaved:'savedRoom !== room.id',warmed:'gov.warm <= 0',stable:'gov.settledMs >= 2000',
    turn:'room.turn',newPick:'focus.pick !== seen',station:'at !== null',same:'by === focus.pick',manual:'room.turn.byHand()',
    rotated:'room.turn.front() !== at',projects:"room.id === 'projects'",target:'focus.to',inspection:'inspection',
    steady:'focus.pick!.steady',arc:'focus.arc',observer:'observer.place(_look, roomFov, W, H, shotStep)',
    instrument:'instrument.place(_look, roomFov, W, H, shotStep)',lounge:'staticLounge',stopped:'focus.pick?.inspection?.settled()',
    observerSettled:'observer.settled()',instrumentSettled:'instrument.settled()',first:'first',iris:'room.eyepiece?.iris.value',
    pointer:'pointer',aim:'aim',due:'t - aimed > 0.15',byHand:'room.turn?.byHand()',fallback:'canPrepareFallback',
    fx:'gov.fx',debug:"Q.has('debug')",large:'series.length > 400',
  };
  const inputs={},env={};
  for(const [key,expr] of Object.entries(declarations)){
    const id=t.bool('in_'+key);
    inputs[key]=id;env[expr]=flag(id);
  }
  const x=inputs;
  const tier=t.int('tier'),newTier=t.int('governorTier');
  const fails=t.bool('updateFailure'),drawFails=t.bool('drawFailure'),timerFails=t.bool('timerEndFailure');
  const remaining=t.bool('stillTravelling'),focusStep=t.bool('travellingAfterTurn');
  t.assume(between(tier,0,1),between(newTier,0,1),implies(x.black,x.measured),eq(x.focusMoving,not(x.settled)));
  assert.equal(fn(root,'changeQuality').body.statements.at(-1).getText(),'repaint = readingChanged = true;');
  const calm=predicate(local(node,'calm').initializer,env);
  const motion=predicate(local(node,'motion').initializer,env);
  const change=predicate(local(node,'change').initializer,{...env,motion:flag(motion)});
  Object.assign(env,{tier:num(tier),calm:flag(calm),change:flag(change)});
  const f=new Flow(t,source,node,'stationFrame',env);
  let at=0;
  f.returned=(n,pc,item)=>{
    assert.equal(n.getText(),'callFrames(t)');
    f.emit('notifyIdle',pc);item.effect='notifyIdle';
  };
  f.action=(n,pc,item)=>{
    const effect=effects[at++];
    assert(effect,'Unmodeled action in frame');
    f.emit(effect,pc);item.effect=effect;
    switch(effect){
      case 'quality':
        f.set('readingChanged',flag(true),pc);f.set('repaint',flag(true),pc);break;
      case 'downgrade':f.set('tier',num(1),pc);break;
      case 'tier':f.set('tier',num(newTier),pc);break;
      case 'moving':f.set('moving',flag(motion),pc);break;
      case 'select':f.set('focus.f < 1',flag(focusStep),pc);break;
      case 'focusStep':f.set('focus.f < 1',flag(remaining),pc);break;
      case 'update':return f.mayThrow(n,pc,fails,'room update failure');
      case 'draw':return f.mayThrow(n,pc,drawFails,'draw failure');
      case 'end':return f.mayThrow(n,pc,timerFails,'timer cleanup failure');
    }
    return outcome(pc);
  };
  const result=f.run('control','Translates the entire frame body. Local gates and effects have stable observations during a frame except for the modeled writes. The environment may fail at room update, draw and timer cleanup. Other calls return normally without reentrant navigation. Motion, holds, ray hits, clock readings and graphics are external inputs. Entry begins after a scheduled callback fires.');
  assert.equal(effects.length,at);assert.equal(f.branches.length,guards.length+3);
  const did=key=>f.did(key);
  const run=and(not(x.hidden),or(x.active,not(x.browse)));
  const quality=and(run,x.room,not(x.busy),x.changed);
  const painting=or(x.repaint,quality),read=or(x.reading,quality);
  const quick=and(x.quick,not(painting),not(x.busy));
  const tick=and(run,or(quick,x.ready));
  const hold=and(x.paused,x.room,x.active,not(x.busy),not(painting),not(read),x.hold);
  const advance=and(tick,not(hold));
  const idle=or(not(x.room),not(x.active),x.warming,x.busy);
  const render=and(advance,not(idle));
  const relaxed=and(x.settled,x.calmRequest);
  const throttled=and(relaxed,x.oldCalm,not(read),or(x.recent,and(not(x.requestedCalm),or(x.still,x.mobile,x.delayed,x.low))));
  const updating=and(render,not(quick),not(throttled));
  const drawing=and(updating,not(fails));
  const success=and(drawing,not(drawFails),not(timerFails));
  const gates=(expected,...keys)=>and(...keys.map(k=>eq(did(k),expected)));
  t.prove('Hidden frames and inactive browse pages stop before rescheduling. Other frames consume and renew exactly one request',
    and(did('consumeFrame'),eq(did('schedule'),run),f.once('schedule')));
  t.prove('A texture quality change only runs in an idle loaded room and forces a repaint before a quick read',
    and(eq(did('quality'),quality),implies(quality,not(did('discard')))));
  t.prove('Only a quick read bypasses the queue gate. A held study can stop scheduling work after the clock tick',
    and(eq(did('discard'),and(run,quick)),eq(did('tick'),tick),gates(advance,'advance','unpause')));
  t.prove('An unavailable or transitioning room clears pointer and wide state and calls frame observers without drawing',
    gates(and(advance,idle),'clearPoint','clearWide','notifyIdle'));
  const probing=and(render,x.probe),degrade=and(probing,x.black,eq(tier,0));
  t.prove('A measured probe is released. Only a black result at tier zero downgrades the renderer',
    and(eq(did('testProbe'),probing),eq(did('releaseProbe'),and(probing,x.measured)),gates(degrade,'degrade','downgrade','rescale','resetProbe')));
  t.prove('An unchanged quick read skips the reader and a changed read polls it before returning',
    and(gates(and(render,quick,read),'consumeReading','pollQuick','notifyQuick'),gates(and(render,not(quick)),'consumeRepaint','calm')));
  t.prove('Calm throttling does not suppress the first calm frame or a reading change. The exact gate controls room updates',
    and(gates(updating,'clearReading','drawn','update'),implies(or(not(x.oldCalm),read),not(throttled))));
  const adaptive=and(updating,not(relaxed)),reconfigure=and(adaptive,x.governor);
  t.prove('Only an active non-calm frame advances automatic slow-frame counting and the streaming governor',
    and(eq(did('slow'),and(adaptive,x.automatic)),eq(did('stream'),adaptive),gates(reconfigure,'tier','scale','resetTier')));
  t.prove('A calm transition resets timing and rests the governor',gates(and(updating,not(eq(relaxed,x.oldCalm))),'calmFlag','resetCalm','rest'));
  const intended=and(x.software,or(x.requested,x.different,x.focusMoving,x.steering,x.steeringTime,x.turning));
  const delta=or(not(eq(x.oldMotion,intended)),not(eq(x.oldPreview,x.requested)));
  const writable=and(not(x.locked),not(x.pin));
  const factor=and(updating,not(reconfigure),delta);
  const save=and(adaptive,not(x.governor),not(delta),x.unsaved,writable,x.warmed,x.stable);
  t.prove('A motion scale update runs only without a governor change. Only unpinned modes can be saved',
    and(eq(motion,intended),eq(change,delta),eq(did('scaleMotion'),factor),
      eq(did('saveChange'),and(reconfigure,writable)),eq(did('saveStable'),save),not(and(did('saveChange'),did('saveStable')))));
  const follow=and(updating,x.turn,not(x.newPick),x.station,x.same,x.manual,x.rotated);
  t.prove('A changed focus turns the room. Manual alignment instead selects the new front model',
    and(eq(did('turn'),and(updating,x.turn,x.newPick,x.station)),gates(follow,'select','seenByHand'),not(and(did('select'),did('turn')))));
  t.prove('Only Projects uses the overview flyby. Other rooms use linear interpolation and arc correction',
    and(eq(did('projectPath'),and(updating,x.projects)),gates(and(updating,not(x.projects)),'position','arc','direction')));
  const travelling=ite(follow,focusStep,x.focusMoving),focusIn=and(updating,x.target),out=and(updating,not(x.target),travelling,remaining);
  t.prove('A focus step requires unfinished motion. Only a non-steady target without inspection receives cursor sway',
    and(eq(did('focusStep'),and(updating,travelling)),eq(did('placeInspection'),and(focusIn,x.inspection)),
      eq(did('copyPose'),and(focusIn,not(x.inspection))),gates(and(focusIn,not(x.inspection),not(x.steady)),'swayX','swayY')));
  t.prove('Entering and leaving focus use distinct arc or linear paths and settle without a redundant exit glide',
    and(eq(did('arcIn'),and(focusIn,x.arc)),gates(and(focusIn,not(x.arc)),'lerpIn','aimIn'),
      eq(did('arcOut'),and(out,x.arc)),gates(and(out,not(x.arc)),'lerpOut','aimOut')));
  t.prove('Camera state is committed before the room update. The two optional camera adapters refresh scale independently',
    and(gates(updating,'shotStep','positionCopy','aimCopy','cameraLook','matrix'),
      eq(did('observerScale'),and(updating,x.observer)),eq(did('instrumentScale'),and(updating,x.instrument))));
  t.prove('No draw runs without an active, ready room. Timing ends exactly once even when drawing throws',
    and(gates(drawing,'begin','draw','end'),eq(did('startedTiming'),and(x.software,drawing)),f.once('end'),
      implies(and(drawing,drawFails),and(did('end'),result.fail))));
  t.prove('Failure in update, draw or timer cleanup prevents queue completion and subsequent notifications',
    and(eq(result.fail,and(updating,or(fails,drawFails,timerFails))),gates(success,'finish','polls','focused','gliding','viewPoll','readerPoll','contact','point','wide')));
  const pause=and(success,x.software,not(intended),or(x.lounge,x.stopped),x.observerSettled,x.instrumentSettled);
  t.prove('Only settled software frames with no motion can save a paused study',gates(pause,'streamStatus','pause'));
  const finalTier=ite(reconfigure,newTier,ite(degrade,1,tier));
  t.prove('A new first-frame probe requires an unpinned tier zero after both adaptation decisions',
    and(eq(did('consumeFirst'),and(success,x.first)),eq(did('armProbe'),and(success,x.first,eq(finalTier,0),not(x.locked)))));
  const hit=and(success,not(x.iris),x.pointer,or(x.aim,x.due));
  t.prove('The eyepiece takes precedence over hover. Pointer hits require a fresh aim or an expired interval',
    and(gates(and(success,x.iris),'clearIris','cursorIris'),eq(did('clearGone'),and(success,not(x.iris),not(x.pointer))),
      gates(hit,'hit','hover','consumeAim','aimTime','cursor'),eq(did('turnHint'),and(success,x.byHand))));
  t.prove('A completed hardware frame notifies immediately. Fallback preparation requires tier one with effects enabled',
    and(eq(did('notify'),and(success,not(x.software))),eq(did('prepare'),and(success,x.fallback,eq(finalTier,1),x.fx))));
  t.prove('Only debug frames append a sample. Trimming requires the post-append length to exceed 400',
    and(eq(did('log'),and(success,x.debug)),eq(did('trim'),and(success,x.debug,x.large))));
  const finder=all(node,ts.isArrowFunction);
  assert.equal(finder.length,1);
  const lhs=t.int('pickStation'),rhs=t.int('frontStation');
  const same=predicate(finder[0].body,{'p.station':num(lhs),'room!.turn!.front()':num(rhs)});
  t.prove('A replacement focus must have the front station index',eq(same,eq(lhs,rhs)));
  source.account(t,finder[0],'frontStation','body',{notes:'Checks the station identity predicate for each candidate in the pick search. Missing values have separate tokens.'});
  t.facts={effects:effects.length,guards:guards.length,statements:f.ledger.length};
  return t;
}
export function stationFrame(source){
  const t=frameClaims(source);
  t.facts.replay=frameReplay(source,t);
  return t;
}
