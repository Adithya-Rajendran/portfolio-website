// The quality governor at its floor, station resets, concrete binary64 replay and an observable redundant write.
import assert from 'node:assert/strict';
import { ts, fn, one, method, call, local, fragment } from '../lib/source.mjs';
import { Theory, and, or, eq, not, ite, implies, op, between } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { effectValue } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { stationFile } from './handoff.mjs';
import { governorFile } from './modeStorage.mjs';
import { loopReplay } from '../lib/quality-replay.mjs';

const value=(tree,id)=>local(tree,id).initializer;
const normal='Governor and renderer methods return synchronously. A save attempt records the current room independently of whether the storage backend accepts the write.';
export function resetQuality(source){
  const t=new Theory('quality-reset','Station quality changes, saved choices and timer reset');
  const tree=source.tree(stationFile),reset=fn(tree,'resetMode');
  const pin=t.bool('pinned'),software=t.bool('software'),diff=t.bool('different'),keep=t.bool('held');
  const remembered=t.int('priorTier'),defaultTier=t.int('defaultTier'),effects=t.bool('savedEffectsAllowed');
  t.assume(between(remembered,0,1),between(defaultTier,0,1));
  const start=value(reset,'startTier'),settings=call(reset,'gov.reset').arguments[0];
  const held=effectValue(settings,'held'),fx=effectValue(settings,'fx');
  const env={TIER_PINNED:flag(pin),'remembered?.held':flag(keep),'remembered.tier':num(remembered),'firstTier()':num(defaultTier),
    software:flag(software),'remembered?.fx !== false':flag(effects),quality:num(0),choice:num(ite(diff,1,0))};
  const f=guarded(t,source,reset,'resetMode',env,
    'read quality mobile create forget slow configure request retrieve start max reset set','3da260095819eebe7fa0182c2f2e4cbb69f202458b4f009bc2ce7b65e6aa5261',normal,{holes:[start,held,fx]});
  const swap=guarded(t,source,fn(tree,'changeQuality'),'changeQuality',{},
    'discard probe timer temporal reset apply dirty','c261272019a14416bcd710e64974a070068cc1959824adc12bc074a4d71e23f6',normal);
  const save=guarded(t,source,fn(tree,'saveMode'),'saveMode',{},'store record','b6867b29ba7a8a852500c8e025669265e744ace3324c257d41c1b5b7d9090a67',normal);
  t.prove('A quality change alone replaces the controller. A room reset clears saved-room and slow-frame state and reinstalls the tier',
    and(occurred(f,'quality mobile create',diff),occurred(f,'read forget slow configure request retrieve start max reset set')));
  const restore=and(not(pin),keep);
  t.prove('An explicit tier overrides held choices. Software never requests post effects on reset',
    and(eq(predicate(held,env),restore),eq(lower(start,env).code,ite(restore,remembered,defaultTier)),eq(predicate(fx,env),and(not(software),effects))));
  t.prove('Every live quality switch discards pending frames, releases the probe and resets timing before applying the next scale',
    and(occurred(swap,'discard probe timer temporal reset apply dirty'),swap.once('reset')));
  t.prove('Each save attempt records the current room after one call to the storage adapter',and(occurred(save,'store record'),save.once('store')));
  return t;
}

export function floorPolicy(source){
  const t=new Theory('quality-floor','Scale rounding and repeated unchanged quality updates');
  const tree=source.tree(governorFile),station=source.tree(stationFile),update=method(tree,'update');
  const block=one(update,n=>ts.isIfStatement(n)&&n.expression.getText()==='overloaded','overload case');
  const steps=block.thenStatement.statements;
  const chain=steps[18],trim=chain.elseStatement.elseStatement.elseStatement;
  const clip=call(fn(station,'applyScale'),'THREE.MathUtils.clamp');
  const frame=ts.findAncestor(call(fn(station,'frame'),'gov.update'),ts.isIfStatement);
  const persist=frame.thenStatement.statements[3];
  assert.equal(clip.getText(),'THREE.MathUtils.clamp(gov.scale, gov.min, gov.max)');
  assert.equal(steps[9].getText(),'nextScale = Math.round(nextScale * 1000) / 1000;');
  assert.equal(trim.thenStatement.getText().replace(/\s+/g,' '),'{ this.scale = nextScale; changed = true; }');
  source.review('Floor proposal and frame side effects',[block,frame.thenStatement],'de67ea4fdeced519d782644dc5b395d0fa2faff8aa397368a308961cc1e00dd8',[trim.expression,persist.expression]);
  const floor=t.int('minTenThousandths'),thousandths=t.int('roundedThousandths');
  const rounded=t.int('proposal',op('*',thousandths,10)),gap=t.int('gap',op('-',floor,rounded));
  const tie=t.bool('boundaryRoundsUp');
  t.assume(between(floor,0,5000),between(gap,'(- 5)',4));
  const strict=predicate(trim.expression,{keepPixels:flag(false),'this.scalePinned':flag(false),nextScale:num(rounded),
    'this.scale':num(floor),'1e-4':num(1),'1e-3':num(10)});
  const changed=t.bool('reportedChange',or(strict,and(eq(gap,1),tie)));
  const clamped=t.int('visibleScale',ite(and(changed,op('>=',rounded,floor)),rounded,floor));
  const save=predicate(persist.expression,{'gov.scalePinned':flag(false),TIER_PINNED:flag(false),room:flag(true)});
  const enters=predicate(frame.expression,{calm:flag(false),busy:flag(false),'gov.update(rawDt * 1000, gpuSamples, uploadFrame)':flag(changed)});
  const writes=t.bool('storageAttempt',and(enters,save));
  t.prove('At the stable floor a proposal two to four units below the floor forces a reported change. A one-unit gap depends on binary rounding',
    eq(changed,or(between(gap,2,4),and(eq(gap,1),tie))));
  t.prove('When the overloaded floor decision reports a change, the station restores exactly the old scale and attempts a save',
    and(eq(writes,changed),eq(clamped,floor),implies(changed,op('<',rounded,floor))));
  t.goal('A 0.4393 floor produces an unchanged resize and settings write after rounding to 0.439',
    and(eq(floor,4393),eq(rounded,4390),changed,writes,eq(clamped,floor)),'sat','defect');
  return t;
}

export function qualityLoop(source){
  const t=floorPolicy(source),tree=source.tree(governorFile);
  const {Governor}=fragment([local(tree,'clamp').parent.parent,fn(tree,'median'),one(tree,ts.isClassDeclaration,'Governor')],['Governor']);
  let actual=0,extraTies=0;
  const byGap={};
  for(let units=0;units<=5000;units++){
    const min=units/10000,g=new Governor({min,tier:1});
    g.reset({tier:1,scale:min,warm:0,fx:false});
    for(let i=0;i<3;i++)assert.equal(g.update(75,null),false);
    const result=g.update(75,null),proposal=Math.round(min*1000)/1000;
    const gap=units-Math.round(proposal*10000);
    assert(gap>=-5&&gap<=4);
    assert.equal(result,proposal<min-1e-4);
    assert.equal(g.scale,result?proposal:min);
    assert.equal(result,gap>=2||gap===1&&min-1e-4>proposal);
    actual+=Number(result);extraTies+=Number(result&&gap===1);
    const entry=byGap[gap]??={tested:0,changed:0};
    entry.tested++;entry.changed+=Number(result);
  }
  const trace=loopReplay(source);
  assert.equal(actual,1607);assert.equal(extraTies,107);
  assert.equal(trace.stableWrites,15);assert.equal(trace.controlWrites,0);
  t.facts={trace,byGap,tested:5001,actual,extraTies};
  return [resetQuality(source),t];
}
