// loadRoom lifecycle from input validation through the final Room and late download events.
import assert from 'node:assert/strict';
import { ts, fn, local, call, one, all } from '../lib/source.mjs';
import { Flow, outcome, expression, effectValue } from '../lib/control.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, and, or, not, eq, op, implies, between, ite } from '../lib/logic.mjs';
import { assemblyFile, infoFile } from '../lib/assembly-replay.mjs';
import { textureFile } from './layout.mjs';

const unusedVars=new Set(['{ renderer, camera, mirror, maxAniso, onProgress, want, words, display }','{ signal }','base/loader',
  'company','phases/code','bindings','gltfPromise','LIVE','abandon','scene','CAM/TGT/SUN/sunNow/PORTAL','floors/hidden','k/glass',
  '{ volumes, shelf }','screens','{ screenMeshes, pivots, liveCam, survey, arm }','sky','rp','unused',
  '{ probe, probeU, chart, shadow, liveRT, liveBlank }','fixedProbe','machines','disposed/clock/started','dock','shift',
  'release','commsLit','shadowDepth','frame']);
const ordinaryCalls=new Set(['code.catch','tex.predict','tex.forget','dispose','tex.progress.modelReady','hidden.push','scene.updateMatrixWorld',
  'screenPicks','routeMap.face','routeMap.stations.forEach','holoPick','(info.focus || []).forEach','scene.add','telescopePick',
  'contactPick','readingPick','doorPick','programsOf(renderer).adopt','drone.setEnv','comms.setEnv']);
const beforeOrAt=(x,limit)=>op('<=',x,limit);

export function assembly(source){
  const root=fn(source.tree(assemblyFile),'loadRoom'),words=fn(source.tree(infoFile),'isRoomWords');
  const lensInit=local(root,'lens').initializer;
  source.review('Room construction and all nested callbacks',[root,words],'a1b20b97e236b452e5f012c59da0deca07b3347fd1c01c074221b6be5513b52e',
    [...all(root,ts.isIfStatement).map(n=>n.expression),lensInit.condition,words.body.statements[0].expression]);
  const t=new Theory('assembly','Room assembly, abort windows, cleanup and a stale progress callback');
  const object=t.bool('objectType'),absent=t.bool('isNull');
  t.assume(implies(absent,object));
  const valid=t.bool('hasWords',predicate(words.body.statements[0].expression,{
    'typeof text.screens':num(ite(object,1,0)),"'object'":num(1),'text.screens':num(ite(absent,0,1)),null:num(0)}));
  t.prove('The room text guard accepts exactly a non-null object in the screens field',eq(valid,and(object,not(absent))));
  source.account(t,words,'isRoomWords','body',{notes:'Uses the JavaScript typeof classification. No validation of individual screen descriptions is implied.'});
  const stop=t.int('abortStage'),error=t.int('failureStage'),hasSignal=t.bool('signalProvided');
  t.assume(between(stop,0,5),between(error,0,7),implies(not(hasSignal),eq(stop,5)));
  const end=at=>beforeOrAt(stop,at);
  const input=['hasReader','routeMap','hologram','holoText','telescope','skyTexture','comms','commsText','dev','unused',
    'software','fixedProbe','drone','probe','probeUniform','roomChange','doorPresent'].map(k=>t.bool(k));
  const [reader,map,holo,holoText,scope,sky,comms,contact,dev,unused,software,fixed,drone,probe,uniform,change,door]=input;
  const f=new Flow(t,source,root,'loadRoom',{
    'isRoomWords(text)':flag(valid),'signal?.aborted':flag(end(1)),reader:flag(false),routeMap:flag(map),hologram:flag(holo),
    'text.hologram':flag(holoText),'info.telescope':flag(scope),'k.skyTex':flag(sky),lens:flag(false),
    comms:flag(comms),'text.comms':flag(contact),DEV:flag(dev),'unused.length':flag(unused),softwareProbe:flag(false),
    'opts.software':flag(software),fixedProbe:flag(fixed),drone:flag(drone),probe:flag(probe),probeU:flag(uniform),
    commsLit:flag(false),'opts.change':flag(change),registered:flag(false),disposed:flag(false),
  });
  const body=local(root,'[gltf, paint]').initializer.expression;
  const cleanup=body.arguments[0];
  assert.equal(body.expression.getText(),'Promise.all([gltfPromise, bindings]).catch');
  assert.equal(local(root,'abandon').initializer.body.getText(),'tex.dispose()');
  const c=new Flow(t,source,cleanup,'modelRejected');
  c.action=(n,pc,row)=>{
    const text=expression(n).getText();
    assert(["signal?.removeEventListener('abort', abandon)",'tex.dispose()','tex.forget([...tex.cache.keys()])'].includes(text));
    row.effect=text;c.emit(text,pc);return outcome(pc);
  };
  c.thrown=e=>assert.equal(e.getText(),'error');
  const onError=c.run('control','The rejection handler rethrows the supplied error. Texture cleanup is synchronous and nonthrowing.');
  assert.deepEqual(c.effects.map(e=>e.name),["signal?.removeEventListener('abort', abandon)",'tex.dispose()','tex.forget([...tex.cache.keys()])']);
  f.thrown=(expr,pc,row)=>{
    if(ts.isNewExpression(expr)){row.effect='invalid text';f.emit('invalid',pc);}
    else assert.equal(expr.getText(),'error');
  };
  f.returned=(expr,pc,row)=>{
    assert.equal(effectValue(expr,'id').getText(),'id');
    assert.equal(effectValue(expr,'dispose').getText(),'release');
    assert.equal(effectValue(expr,'scene').getText(),'scene');
    row.effect='return room';f.emit('room',pc);
  };
  f.action=(n,pc,row)=>{
    const mark=(what,where=pc)=>{row.effect=what;f.emit(what,where);};
    const risk=(what,fault,where=pc)=>{mark(what,where);return f.mayThrow(n,where,fault,what+' failed');};
    if(ts.isFunctionDeclaration(n)){assert.equal(n.name.text,'compileRoom');mark('declare compileRoom');return outcome(pc);}
    if(ts.isForOfStatement(n)){
      assert.equal(n.expression.getText(),'info.doors || []');assert.equal(n.initializer.getText(),'const door');
      const [yes,no]=f.condition(pc,door,n,'one arbitrary door');
      const action=f.walk(n.statement,yes);assert.deepEqual(action,outcome(yes));mark('door traversal');
      return outcome(or(no,action.next));
    }
    if(ts.isVariableStatement(n)){
      const decls=n.declarationList.declarations,key=decls.map(x=>x.name.getText()).join('/'),init=decls[0].initializer;
      if(key==='{ info, model, shadowSize }'){
        assert.equal(init.getText(),'await roomFiles(base, opts.software, signal)');
        return risk('files',eq(error,1));
      }
      if(key==='tex'){
        assert(ts.isNewExpression(init));assert.equal(init.expression.getText(),'RoomTextures');
        assert.equal(init.arguments[7].getText(),'onProgress');
      }else if(key==='[gltf, paint]'){
        const r=risk('model',eq(error,2));
        f.set('registered',flag(false),and(r.fail,c.did("signal?.removeEventListener('abort', abandon)")));
        f.set('disposed',flag(true),and(r.fail,c.did('tex.dispose()')));
        assert.equal(onError.fail,'true');
        return r;
      }else if(key==='{ hologram, drone, routeMap, comms }'){
        assert.equal(init.getText(),'await addThings(k, scene, text, volumes, { view: opts.view, code })');
        return risk('things',eq(error,3));
      }else if(key==='lens'){
        assert.equal(init.whenFalse.getText(),'null');
        assert.equal(call(init.whenTrue,'import').arguments[0].text,'./eyepiece.ts');
        const [yes,no]=f.condition(pc,f.test(init.condition),n,'eyepiece requested');
        const r=risk('eyepiece',eq(error,4),yes);
        f.set('lens',flag(true),r.next);return outcome(or(no,r.next),'false',r.fail);
      }else if(key==='reader'){
        assert.equal(init.condition.getText(),'words');assert.equal(init.whenFalse.getText(),'null');
        f.set('reader',flag(reader),pc);
      }else if(key==='softwareProbe')f.set(key,flag(f.test(init)),pc);
      else assert(unusedVars.has(key),'Unhandled room declaration '+key);
      mark('bind '+key);return outcome(pc);
    }
    const e=expression(n);
    if(ts.isVoidExpression(e)){assert(e.getText().startsWith('void company?.then('));mark('machine continuation');return outcome(pc);}
    if(ts.isBinaryExpression(e)){
      const key=e.left.getText();
      if(key==='commsLit')f.set(key,flag(f.test(e.right.condition)),pc);
      else assert(['scene.background','scene.userData.stream'].includes(key));
      mark(key);return outcome(pc);
    }
    const callNode=ts.isAwaitExpression(e)?e.expression:e;
    assert(ts.isCallExpression(callNode));
    const name=callNode.expression.getText();
    if(name==='signal?.throwIfAborted'){
      const atFinish=!!ts.findAncestor(n,ts.isTryStatement);
      return risk(atFinish?'abort after finish':'abort after files',end(atFinish?4:0));
    }
    if(name==='signal.throwIfAborted'){
      mark('abort after model');return outcome('false','false',pc);
    }
    if(name==='signal?.addEventListener'){
      assert.equal(e.getText(),"signal?.addEventListener('abort', abandon, { once: true })");
      f.set('registered',flag(hasSignal),pc);
    }else if(name==='signal?.removeEventListener'){
      assert.equal(e.getText(),"signal?.removeEventListener('abort', abandon)");
      f.set('registered',flag(false),pc);
    }else if(name==='release')f.set('disposed',flag(true),pc);
    else if(name==='compileRoom'){assert.equal(e.getText(),'compileRoom(false)');return risk('compile',eq(error,5));}
    else if(name==='tex.finish')return risk('finish',eq(error,6));
    else if(name==='bounded'){
      assert.equal(callNode.arguments[0].getText(),'compileRoom(true)');return risk('prepare',eq(error,7));
    }else if(name==='drained'){assert(ts.isAwaitExpression(e));}
    else assert(ordinaryCalls.has(name),'Unknown construction effect '+name);
    mark(name);return outcome(pc);
  };
  const r=f.run('control','All statements of loadRoom, its inner model/paint catch and modeled suspension or compilation failures. One arbitrary door represents the door loop. The signal is checked after files, model and finish. External scene APIs, timing waits, cleanup and publication are assumed nonthrowing. A rejected import is modeled independently of actual networking.');
  const did=name=>f.did(name),fault=n=>eq(error,n);
  const allocate=and(valid,not(fault(1)),not(end(0)));
  const built=and(allocate,not(fault(2)),not(end(1)));
  const additions=and(built,not(fault(3))),choose=and(scope,sky);
  const assembled=and(additions,not(and(choose,fault(4))));
  const finishing=and(assembled,not(fault(5))),released=and(finishing,or(fault(6),end(4)));
  const post=and(finishing,not(released)),shader=and(post,or(change,and(software,fixed)));
  const success=and(post,not(and(shader,fault(7))));
  const abortNotified=and(allocate,or(end(1),and(built,end(2)),and(additions,choose,end(3)),and(finishing,end(4))));
  const disposed=t.bool('disposedOrAborted',or(abortNotified,f.get('disposed')));
  const registered=t.bool('stillListening',and(f.get('registered'),not(abortNotified)));
  t.prove('Only validated content and a successful, live file lookup reach texture prediction',
    and(eq(did('files'),valid),eq(did('bind tex'),allocate),eq(did('tex.predict'),allocate)));
  t.prove('A model or painter rejection disposes textures, detaches the listener and rethrows',
    implies(and(allocate,fault(2)),and(disposed,not(registered),r.fail)));
  t.prove('A model abandoned after the joint wait releases its scene before reporting cancellation',
    and(eq(did('dispose'),and(allocate,not(fault(2)),end(1))),implies(did('dispose'),and(disposed,r.fail))));
  t.prove('A live model reports geometry before requesting optional scene elements',
    and(eq(did('tex.progress.modelReady'),built),eq(did('things'),built)));
  t.prove('The eyepiece import requires both the telescope and its sky texture',
    and(eq(did('eyepiece'),and(additions,choose)),eq(did('telescopePick'),and(assembled,choose))));
  t.prove('Each optional room interaction is installed only at its own assembly stage',
    and(eq(did('routeMap.face'),and(additions,map)),eq(did('holoPick'),and(additions,holo,holoText)),
      eq(did('contactPick'),and(assembled,comms,contact)),eq(did('readingPick'),and(assembled,reader)),eq(did('doorPick'),and(assembled,door))));
  t.prove('After initial compilation every texture finish failure or observed cancellation invokes release exactly once',
    and(eq(did('finish'),finishing),eq(did('release'),released),f.once('release'),implies(released,and(disposed,r.fail))));
  t.prove('The finish finally block always requests listener removal before the post-processing phase',
    and(eq(did('signal?.removeEventListener'),finishing),implies(finishing,not(registered))));
  t.prove('Software probes gate the drain and room changes or software probes request the second compile',
    and(eq(did('drained'),and(post,software,fixed)),eq(did('prepare'),shader)));
  t.prove('A room returns exactly after all required assembly stages with no terminal failure',
    and(eq(r.ret,success),eq(did('room'),success),eq(r.fail,not(success)),implies(success,and(not(disposed),not(registered)))));
  const gap=and(hasSignal,eq(stop,5),built,or(fault(3),and(choose,fault(4)),fault(5)));
  t.prove('With no cancellation, an assembly exception between model readiness and finish retains the abort registration',
    implies(gap,and(r.fail,registered,not(disposed),not(did('release')))));
  const pending=t.bool('downloadPending'),increase=t.bool('newProgressExceedsPrevious'),live=t.bool('liveFailure',and(r.fail,eq(stop,5)));
  const forward=one(source.tree(textureFile),n=>ts.isNewExpression(n)&&n.expression.getText()==='RoomProgress','forward progress').arguments[0];
  const sends=predicate(forward.body.statements[0].expression,{'this.disposed':flag(disposed)});
  const stale=t.bool('lateLoadingWrite',and(live,allocate,pending,increase,sends));
  t.prove('A handled model or texture finish failure blocks later progress from that manager',
    implies(or(and(allocate,fault(2)),released),not(stale)));
  t.goal('A rejected eyepiece import can be followed by loading after failure',
    and(gap,fault(4),registered,stale),'sat','defect');
  t.cover('A model cancellation and a successful scene allocation can coexist before cleanup',and(allocate,did('dispose')));
  t.cover('A successful room can await both software drain and shader preparation',and(success,did('drained'),did('prepare')));
  return t;
}
