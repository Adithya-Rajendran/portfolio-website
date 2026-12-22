// Nested room callbacks for compilation, terminal cleanup, delayed machines and frame updates.
import assert from 'node:assert/strict';
import { ts, fn, local, call, one, all } from '../lib/source.mjs';
import { Flow, expression, assignment, outcome, effectValue } from '../lib/control.mjs';
import { Theory, op, and, or, not, eq, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { assemblyFile } from '../lib/assembly-replay.mjs';

function compilation(source,root){
  const t=new Theory('room-cleanup','Renderer target restoration and room release');
  const original=t.int('originalTarget'),temp=t.int('mirrorTarget'),wait=t.bool('asynchronous'),error=t.bool('compilerThrows');
  const compile=fn(root,'compileRoom');
  const f=new Flow(t,source,compile,'compileRoom',{wait:flag(wait),target:num(original),was:num(0),'mirror.rt':num(temp)});
  f.action=(node,pc,row)=>{
    if(ts.isVariableStatement(node)){
      assert.equal(node.getText(),'const was = renderer.getRenderTarget();');
      f.set('was',f.vars.target,pc);row.effect='snapshot';return outcome(pc);
    }
    const e=expression(node);
    if(e.expression.getText()==='renderer.setRenderTarget'){
      const arg=e.arguments[0];
      f.set('target',f.read(arg),pc);row.effect=arg.getText()==='was'?'restore':'switch';
      f.emit(row.effect,pc);return outcome(pc);
    }
    assert.equal(e.getText(),'renderer.compile(scene, camera)');
    row.effect='synchronous compile';f.emit('sync',pc,{target:f.get('target')});
    return f.mayThrow(node,pc,error,'synchronous exception');
  };
  f.returned=(e,pc,row)=>{
    if(e.kind===ts.SyntaxKind.NullKeyword){row.effect='null';f.emit('null',pc);return;}
    assert.equal(e.getText(),'renderer.compileAsync(scene, camera)');
    row.effect='asynchronous compile';f.emit('async',pc,{target:f.get('target')});
    const [fail,ok]=f.condition(pc,error,e,'throw before promise creation');
    return outcome('false',ok,fail);
  };
  const exit=f.run('control','Compile entry points may throw synchronously. Reading and restoring the target are assumed to succeed. A returned promise settles after synchronous finally cleanup.');
  t.prove('The current render target is restored before any normal or exceptional exit',
    and(f.did('restore'),f.once('restore'),eq(f.get('target'),original),eq(exit.fail,error)));
  t.prove('Only the requested compiler runs, always against the temporary render target',
    and(eq(f.did('sync'),not(wait)),eq(f.did('async'),wait),
      ...[...f.calls('sync'),...f.calls('async')].map(e=>implies(e.pc,eq(e.data.target,temp)))));
  t.prove('The synchronous compiler returns null exactly on normal completion',eq(f.did('null'),and(not(wait),not(error))));
  const shadow=t.bool('hasShadow'),release=local(root,'release').initializer;
  const r=new Flow(t,source,release,'releaseRoom',{disposed:flag(false),shadow:flag(shadow)});
  const ordered=['machines?.dispose','lens?.dispose','tex.dispose','reader?.dispose','rp.waiting?.done','drone?.lit?.dispose',
    'commsLit?.dispose','comms?.dispose','chart?.dispose','liveRT?.dispose','liveBlank?.dispose','dispose','screens.dispose','shadow?.rt.dispose','programsOf(renderer).retire'];
  r.action=(node,pc,row)=>{
    const e=expression(node);
    if(ts.isBinaryExpression(e)){
      const [key,rhs]=assignment(e);r.set(key,r.read(rhs),pc);row.effect='mark disposed';
    }else{
      assert(ts.isCallExpression(e));
      const key=e.expression.getText();row.effect=key;
      r.emit(key,pc,{disposed:r.get('disposed')});
    }
    return outcome(pc);
  };
  r.run('control','One release invocation. Checks call sites even for optional resources. Each present disposer is assumed to return normally. Multiple independent calls are outside the once-per-call property.');
  assert.deepEqual(r.effects.map(e=>e.name),ordered);
  t.prove('Room disposal is visible before any cleanup request, including optional resources',
    and(r.get('disposed'),...r.effects.map(e=>implies(e.pc,e.data.disposed))));
  t.prove('Cleanup visits each resource once per release and retires the shadow material only if present',
    and(...ordered.map((key,i)=>and(r.once(key),eq(r.did(key),i+1===ordered.length?shadow:'true')))));
  const abandon=local(root,'abandon').initializer;
  assert.equal(abandon.body.getText(),'tex.dispose()');
  source.account(t,abandon,'abandon','shape',{notes:'Single abort-listener call on the captured texture manager. Lifecycle is checked in assembly.'});
  return t;
}

function timing(source,root) {
  const t=new Theory('room-update','Loading optional machines, frame clock and room animation callbacks','QF_LIRA');
  const active=t.bool('modulePresent'),disposed=t.bool('disposed'),cancelled=t.bool('aborted'),compact=t.bool('small');
  const started=t.bool('hasStartTime'),last=t.real('firstTime'),now=t.real('currentTime'),still=t.bool('still');
  const install=one(root,n=>ts.isArrowFunction(n)&&n.parameters[0]?.name?.getText()==='module','machine continuation');
  const m=new Flow(t,source,install,'installMachines',{module:flag(active),disposed:flag(disposed),'signal?.aborted':flag(cancelled),
    'started != null':flag(started),small:flag(compact)});
  const actions=['const small = compact(opts.software);','machines = module.machines(id, scene, k, camera, small);','machines.update(clock);','machines.prepare(CAM, TGT, info.fov ?? 50);'];
  m.action=(n,pc,row)=>{row.effect=n.getText();m.emit(row.effect,pc);return outcome(pc);};
  m.run('control','One delayed module delivery with current room, cancellation and frame-start state. No repeated import delivery or synchronous disposal during installation.');
  assert.deepEqual(m.effects.map(e=>e.name),actions);
  const ready=and(active,not(disposed),not(cancelled));
  t.prove('A delayed import cannot attach machines to a disposed or cancelled room',eq(m.did(actions[1]),ready));
  t.prove('Running machines are updated immediately and only an idle full-detail room is prepared',
    and(eq(m.did(actions[2]),and(ready,started)),eq(m.did(actions[3]),and(ready,not(started),not(compact)))));
  const shift=local(root,'shift').initializer;
  const [first,clock,delivery,target,survey,arm]=shift.body.statements;
  assert.equal(shift.body.statements.length,6);
  assert.equal(first.getText(),'started ??= t;');assert.equal(clock.expression.left.getText(),'clock');
  assert.equal(target.getText(),'const target = machines?.update(clock, delivery);');
  assert.equal(survey.getText(),'survey?.(clock, target);');assert.equal(arm.getText(),'arm?.(clock);');
  const tick=lower(clock.expression.right,{still:flag(still),t:real(now),started:real(ite(started,last,now))}).code;
  t.prove('The first frame, reduced motion and backward time yield zero, otherwise the clock is elapsed time',
    eq(tick,ite(or(not(started),still,op('<',now,last)),'0.0',op('-',now,last))));
  t.prove('No optional update receives a negative elapsed time',op('>=',tick,'0.0'));
  const dock=t.bool('dockPresent'),drone=t.bool('dronePresent'),open=t.int('openSlot'),distance=t.real('squaredDistance');
  const select=local(delivery,'delivery').initializer;
  assert.equal(select.whenTrue.getText(),'drone.root.position');assert.equal(select.whenFalse.getText(),'undefined');
  const deliver=predicate(select.condition,{dock:flag(dock),drone:flag(drone),'drone.open()':num(open),
    'drone.root.position.distanceToSquared(dock)':real(distance)});
  t.prove('Delivery coordinates require a closed drone away from its dock',
    eq(deliver,and(dock,drone,op('<',open,0),op('>',distance,'0.025'))));
  const object=root.body.statements.at(-1).expression;
  const update=effectValue(object,'update'),read=effectValue(object,'read'),light=effectValue(object,'light').whenTrue;
  assert.equal(update.body.getText(),'{ shift(t); frame.update(t); lens?.update(t); }');
  const requested=t.bool('softwareRead'),arg=call(read,'rp.read').arguments[2],lastFrame=t.int('lastFrame');
  const projected=lower(arg,{'opts.software':flag(requested),'frame.last':num(lastFrame),undefined:num(0)}).code;
  t.prove('The room read adapter passes its last frame only for software rendering',eq(projected,ite(requested,lastFrame,0)));
  const show=effectValue(light,'showCone'),dust=effectValue(light,'litDust');
  const visible=t.bool('coneVisible'),available=t.bool('hasCone'),want=t.bool('showCone'),power=t.bool('enableDust');
  const c=new Flow(t,source,show,'showCone',{'sky.cone':flag(available),'sky.cone.visible':flag(visible),visible:flag(want)});
  c.action=(n,pc,row)=>{const [lhs,rhs]=assignment(expression(n));c.set(lhs,c.read(rhs),pc);row.effect='set visibility';return outcome(pc);};
  c.run('body','One update of the optional sky cone.');
  t.prove('Only an existing cone changes to the requested visibility',eq(c.get('sky.cone.visible'),ite(available,want,visible)));
  const [key,value]=assignment(expression(dust.body.statements[0]));assert.equal(key,'sky.beams.value');
  t.prove('The lighting toggle encodes the dust setting as zero or one',eq(lower(value,{on:flag(power)}).code,ite(power,1,0)));
  for(const [node,name] of [[shift,'shift'],[read,'room.read'],[dust,'litDust']])
    source.account(t,node,name,'body',{notes:'Clock arithmetic uses finite real values. Frame identity and software mode are projections. GPU effects are external.'});
  source.account(t,update,'room.update','shape',{notes:'Ordered shift, frame update and optional lens update. An injected exception at room update is tested in the transfer harness.'});
  t.cover('Machines may resolve after the first frame',and(ready,started));
  return t;
}

function adapters(source,root){
  const t=new Theory('room-adapters','Stream inspection, room queries and static scene callbacks');
  const obj=root.body.statements.at(-1).expression;
  const stream=one(root,n=>ts.isBinaryExpression(n)&&n.left.getText()==='scene.userData.stream','stream adapters').right;
  const state=effectValue(stream,'state'),info=state.body.expression;
  const phases=t.int('phaseCount'),channel=t.int('channelValue');
  t.assume(op('>=',phases,0));
  const result=effectValue(info,'chand');
  assert.equal(effectValue(info,'hold').getText(),'phases.chHold != null');
  const value=lower(result,{'k.PHASES.length':num(phases),'k.uChand.value.toArray()':num(channel),null:num(0)});
  t.prove('Channel values are exposed only for a three-phase material',eq(value.code,ite(eq(phases,3),channel,0)));
  source.account(t,state,'stream.state','body',{notes:'Conditional channel field only. The other values forward the captured scene and stream state.'});
  const proj=[['pump','tex.tick(scene)'],['settled','tex.settled()'],['uploads','tex.uploads'],['bake','info.v || 0']];
  for(const [key,expr] of proj){
    const arrow=effectValue(stream,key);assert.equal(arrow.body.getText(),expr);
    source.account(t,arrow,'stream.'+key,'shape',{notes:'Direct stream projection or method forwarding.'});
  }
  for(const [key,expr] of [['routeCard','routeMap?.stations[i]?.screen() ?? null'],['reads','rp.reads(url)'],['heldVolume','drone?.open() ?? -1']]){
    const arrow=effectValue(obj,key);assert.equal(arrow.body.getText(),expr);
    source.account(t,arrow,'room.'+key,'shape',{notes:'Checked the exact projection, optional call and fallback value where applicable.'});
  }
  const prepass=effectValue(obj,'prepass').whenTrue.arguments[3],capture=effectValue(obj,'capture').whenTrue;
  const lighting=effectValue(effectValue(obj,'light').whenTrue,'readSun');
  for(const [arrow,expr] of [[prepass,'frame.prepass(r)'],[capture,'frame.capture(r)']]){
    assert.equal(arrow.body.getText(),expr);
    source.account(t,arrow,expr.split('(')[0],'shape',{notes:'Forwards the same renderer to the room frame.'});
  }
  assert.deepEqual(lighting.body.statements.map(n=>expression(n).expression.getText()),['into.sunVP.copy','into.sunE.copy','into.sun.copy','into.portal.copy','into.axis.copy']);
  source.account(t,lighting,'readSun','shape',{notes:'Five ordered matrix and vector copy operations. The copied values are supplied by the renderer.'});
  const names={
    '(e: unknown) => { console.warn':'onMachineImportFailure','() => {}':'ignoreOptionalCodeFailure',
    '(m) => programsOf':'retireMaterial','(s, i) =>':'addStationPick','(f, i) =>':'addExhibitPick',
    '(e: unknown) => console.warn':'onMachineFailure',
  };
  const used=source.coverage.filter(c=>c.path===assemblyFile).map(c=>c.start);
  const missing=all(root,ts.isArrowFunction).filter(a=>!used.includes(a.getStart()));
  assert.equal(missing.length,8);
  for(const a of missing){
    const key=Object.keys(names).find(prefix=>a.getText().startsWith(prefix));assert(key,'Unexpected adapter '+a.getText());
    source.account(t,a,names[key],'shape',{notes:'The complete callback text is bound by the assembly review. Imported code, pick geometry and disposal internals are external.'});
  }
  t.cover('A three-phase material can expose a channel value',and(eq(phases,3),op('>',value.code,0)));
  return t;
}

export function roomEffects(source){
  const root=fn(source.tree(assemblyFile),'loadRoom');
  return [compilation(source,root),timing(source,root),adapters(source,root)];
}
