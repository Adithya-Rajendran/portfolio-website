// Complete update and GPU upgrade control paths, sampled loop bodies and pin invariants.
import assert from 'node:assert/strict';
import { ts, method, local, all } from '../lib/source.mjs';
import { Theory, and, or, eq, not, ite, implies, op, between } from '../lib/logic.mjs';
import { flag, num, real, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { outcome, atMostOne } from '../lib/control.mjs';
import { governorReplay } from '../lib/governor-replay.mjs';
import { governorFile } from './modeStorage.mjs';

const notes='Finite positive timing samples. The verifier evaluates every guard and records all effect paths. Numeric estimates, measured comparisons and post-increment counters not given a scalar formula are observations at their test points. These may vary independently. Calls to other controller methods use their own contracts.';
const explain=notes+' Window aggregation uses an arbitrary iteration and an arbitrary loop exit. There is a separate proof of rolling-window bounds. Dense arrays and a controller with exclusive state ownership are required.';
function markers(t,observations){
  const x={},env={};
  for(const [id,text] of Object.entries(observations)){
    const name=t.bool('in_'+id);x[id]=name;
    if(text){assert.equal(env[text],undefined);env[text]=flag(name);}
  }
  return {x,env};
}
const val=(n,k)=>local(n,k).initializer;
export function upgradePolicy(source){
  const t=new Theory('gpu-upgrade','GPU upgrades, sample gates and priority');
  const n=method(source.tree(governorFile),'_gpuUpgrade');
  const {x,env}=markers(t,{
    absent:'gpuMed === null',slow:'slowFrames',spare:'gpuMed < this.gpuRoom',cap:'this.capScale !== null',
    ready:'this._sinceCap >= this.backoffMs',minute:'this._goodMs >= 60000',short:'this._fitMs < this.fitMs',
    cooling:'this.upgradeCool > 0',locked:'this.scalePinned',room:'this.scale < this.max',fast:'g < this.gpuRoom',
    max:'limit === this.max',near:'this.max - nextScale < 0.015',increase:'nextScale > this.scale + 0.01',
    maximum:'nextScale === this.max',above:'nextScale > this.scale',effects:'this.fx',pinned:'this.fxPinned',
    held:'this.fxHeld',costly:'g * this.fxCost >= this.gpuFast',early:'this._fxProbeMs < this.tierProbeMs',
    tierPinned:'this.tierPinned',tierHeld:'this.tierHeld',past:'this._tier0Gpu !== null',
    fit:'this._tier0Gpu < this.gpuSlow',estimated:'g * this.tierCost < this.gpuFast',probe:'this._probeMs >= this.tierProbeMs',
  });
  const tier=t.int('tier');
  t.assume(between(tier,0,1),implies(x.increase,x.above));
  Object.assign(env,{'this.tier':num(tier),'this.capScale === null':flag(not(x.cap)),'this.scale >= this.max':flag(not(x.room))});
  const f=guarded(t,source,n,'_gpuUpgrade',env,[
    'clear reset invalid good backoff collect sample wait median clearFit cooldown blocked',
    'limit cap fixed growth scale snap round increase since resetFx resized',
    'noProbe disabled probeFx early enable time tried resetEnabled restored',
    'probeTier tier tierTried upgraded full resetTier none',
  ].join(' '),'f774bb0c9596b2ffa4c07d6fbb9919ef5c1938f06e2230d54b849a681daf8883',notes);
  const sample=and(not(x.absent),not(x.slow)),fit=and(sample,not(x.short)),eligible=and(fit,not(x.cooling));
  const propose=and(eligible,not(x.locked),x.room,x.fast);
  const raised=and(propose,or(x.increase,and(x.maximum,x.above)));
  const after=and(eligible,not(raised));
  const probeFx=and(after,not(x.effects),not(x.pinned),not(x.held),not(x.costly));
  const probeTier=and(after,x.effects,eq(tier,1),not(x.tierPinned),not(x.tierHeld),not(x.room),ite(x.past,x.fit,x.estimated));
  t.prove('Missing GPU time or a slow frame clears the fit. Incomplete windows and a live cooldown cannot promote quality',
    and(occurred(f,'clear reset invalid',not(sample)),occurred(f,'collect sample',sample),
      occurred(f,'median clearFit',fit),occurred(f,'cooldown blocked',and(fit,x.cooling))));
  t.prove('A full minute of headroom restores the normal backoff only after the cap is clear and the wait has elapsed',
    eq(f.did('backoff'),and(sample,x.spare,not(x.cap),x.ready,x.minute)));
  t.prove('Increasing scale requires unpinned room, a low GPU measurement and either a gain above 0.01 or reaching the maximum',
    and(occurred(f,'limit fixed growth scale round',propose),eq(f.did('cap'),and(propose,x.cap)),eq(f.did('snap'),and(propose,x.max,x.near)),
      occurred(f,'increase since resetFx resized',raised)));
  t.prove('Disabled effects are tested only without a pin, hold or excessive GPU cost. They return after a complete probe',
    and(eq(f.did('probeFx'),probeFx),occurred(f,'enable time tried resetEnabled restored',and(probeFx,not(x.early)))));
  t.prove('A tier upgrade needs the maximum scale, live effects and a long enough probe. Actual past tier cost takes precedence',
    and(eq(f.did('probeTier'),probeTier),occurred(f,'tier tierTried upgraded full',and(probeTier,x.probe))));
  t.prove('A GPU decision changes at most one setting and cannot write a pinned or held setting',
    and(atMostOne(f.did('increase'),f.did('enable'),f.did('tier')),
      implies(x.locked,not(f.did('increase'))),implies(or(x.held,x.pinned),not(f.did('enable'))),
      implies(or(x.tierHeld,x.tierPinned),not(f.did('tier'))),f.result.ret));
  return t;
}

export function adaptivePolicy(source){
  const t=new Theory('adapt','Adaptive controller from raw samples to the final decision','QF_LIRA');
  const n=method(source.tree(governorFile),'update');
  const {x,env}=markers(t,{
    finite:'Number.isFinite(dtMs)',locked:'this.scalePinned',pinned:'this.tierPinned',stall:'this.stalled(dtMs, gpuSamples)',
    warm:'this.warm > 0',cooling:'this.upgradeCool > 0',since:'this._sinceUpgrade < 1e9',cap:'this.capMs > 0',expired:'this.capMs <= 0',
    track:'this._sinceCap < 1e9',skip:'skip',scalar:"typeof gpuSamples === 'number'",array:'Array.isArray(gpuSamples)',
    scalarFinite:'Number.isFinite(gpuSamples)',numeric:"typeof g === 'number'",valid:'Number.isFinite(g)',
    short:'this._winMs < this.windowMs',available:'gpuMed !== null',slow:'dtAvg > this.slow',
    first:'first',historySlow:'avg > this.slow',historyStalled:'avg > this.frameBudget * 1.65',
    slowGpu:'gpuMed > gpuLimit',almost:'nextScale - this.min < 0.05',super:'this.scale > 1',small:'nextScale < 0.85',
    enabled:'this.fx',fxLocked:'this.fxPinned',atMin:'this.scale <= this.min + 1e-4',below:'nextScale < floor - 1e-4',
    decrease:'nextScale < this.scale - 1e-4',timed:'gpuTimed',minute:'this._goodMs >= 60000',
    space:'this.scale < this.max',near:'this.max - nextScale < 0.015',increase:'nextScale > this.scale + 1e-4',
    mature:'this.settledMs >= 4900',enough:'spanMs >= this.dtGraceMs',longSlow:'slowMs >= spanMs * this.dtShare',
    hitch:'hadHitch',streak:'this._slowDtStreak >= 1.5',gpuStreak:'this._slowGpuStreak >= 2',
    prior:'this._recentGpu !== null',slack:'this._recentGpu < this.gpuAim',lightCpu:'stalledMs < spanMs * this.dtShare',
    temporal:'this.temporalFloor !== null',expensive:'this.scale > floor',recent:'this._sinceUpgrade < 60000',
    gpuFast:'gpuMed < this.gpuFast',fast:'dtAvg < this.fast',onlyTier:'this.scale === this.max',
    samples:null,visiting:null,suffix:'this._dtWins.length > 1',timeLeft:'spanMs - this._dtWins[0][0] >= this.dtGraceMs',
    history:null,
  });
  const dt=t.real('elapsed'),cool=t.real('downgradeWait'),tier=t.int('tier'),a=t.real('scalar'),b=t.real('sample');
  t.assume(between(tier,0,1),op('>=',cool,'0.0'),not(and(x.scalar,x.array)));
  const count=t.int('windowCount');t.assume(between(count,0,9007199254740991));
  env['this._dtCount']=num(count);x.few=op('<',count,3);
  const locked=and(x.locked,x.pinned);
  Object.assign(env,{dtMs:real(dt),'this.allPinned':flag(locked),'this.downgradeCool':real(cool),
    'this.tier':num(tier),gpuSamples:real(a),g:real(b),'this.upgradeCool <= 0':flag(not(x.cooling)),
    changed:flag(false),droppedTierOnly:flag(false)});
  const definitions=['settled','sustainedDtOver','gpuOver','overloaded','spare','keepPixels','ease','recent','hasHeadroom'];
  for(const k of definitions)env[k]=flag(t.bool(k,predicate(val(n,k),env)));
  const stem=all(n,ts.isWhileStatement);
  assert.equal(stem.length,1);
  const keys=[
    'invalidReset invalid upload pinned stalled slowDt slowGpu clearHistory fit window late warmup warming',
    'elapsed upgradeClock since cap uncap capClear sinceCap cooldown cooldownWaiting discard cooled',
    'measure total count hitch scalar samples arraySample tooSoon time avg hit median reset gpuSeen fresh gpuTime last aged',
    'timing settled decay slower faster append span sum add trim head subtract lengths each slow stalledTime',
    'sustained gpuLimit gpuWorse clearGpu gpuOver overloaded effective aim fixed factor proposal bottom spare keep cpuFloor',
    'round floor ease fitProposal lift previous recent initial dropped lowerHigh highChanged drop estimate tierGpu dropOnly tierCpu droppedChanged',
    'stop stoppedChanged lower reducedChanged backoff capTime capScale cool changed clearStreak notify same delegate',
    'headroom good normal grow snap rounded raised wait promoted increased unchanged',
  ].join(' ');
  const f=guarded(t,source,n,'updateGovernor',env,keys,
        'add1da3f995dd5fd2816fd93abf1277166e156f3749d973734059a53119e8c0f',explain,{
    holes:[...definitions.map(k=>val(n,k)),stem[0].expression],
    step(key,f,node,pc){
      if(['samples','sum','trim','each'].includes(key)){
        const enter=key==='trim'?f.test(node.expression):key==='samples'?x.samples:key==='sum'?x.visiting:x.history;
        const [yes]=f.condition(pc,enter,node,'iterate '+key);
        const body=f.walk(node.statement,yes);
        assert.equal(body.ret,'false');assert.equal(body.fail,'false');assert.equal(body.skip,'false');
        if(key!=='trim')assert.equal(body.stop,'false');
        return outcome(pc);
      }
      if(key==='cooldown'){
        assert.equal(node.expression.left.getText(),'this.downgradeCool');
        f.set('this.downgradeCool',f.read(node.expression.right),pc);
      }
      if(['highChanged','droppedChanged','stoppedChanged','reducedChanged','dropOnly'].includes(key)){
        const field=node.expression.left.getText();
        assert.equal(field,key==='dropOnly'?'droppedTierOnly':'changed');
        f.set(field,f.read(node.expression.right),pc);
      }
    },
  });
  const ok=and(x.finite,op('>=',dt,'0.0')),entered=and(ok,not(locked)),pass=and(entered,not(x.stall));
  const measured=and(pass,op('<=',dt,'1000.0'),not(x.warm)),active=and(measured,eq(cool,'0.0'));
  const ready=and(active,not(x.short),not(x.few));
  t.prove('Invalid intervals never reach the upload window. A fully pinned controller never invokes stall intervention or the sampling logic',
    and(occurred(f,'invalidReset invalid',not(ok)),eq(f.did('upload'),ok),eq(f.did('pinned'),and(ok,locked)),eq(f.did('stalled'),and(entered,x.stall))));
  t.prove('A long frame resets the windows. Warm-up and cooldown frames cannot contribute ordinary measurements',
    and(occurred(f,'slowDt slowGpu clearHistory fit window late',and(pass,op('>',dt,'1000.0'))),
      occurred(f,'warmup warming',and(pass,op('<=',dt,'1000.0'),x.warm)),eq(f.did('elapsed'),measured),
      eq(f.did('cooldownWaiting'),and(measured,op('>',cool,dt))),eq(f.did('discard'),and(measured,op('>',cool,'0.0'),op('<=',cool,dt))),
      occurred(f,'measure total count',and(active,not(x.skip)))));
  const valid=z=>and(op('>',z,'0.0'),op('<',z,'2000.0'));
  t.prove('Only positive finite GPU samples below two seconds are recorded, including an arbitrary array member',
    and(eq(f.did('scalar'),and(active,x.scalar,x.scalarFinite,valid(a))),
      eq(f.did('arraySample'),and(active,x.array,x.samples,x.numeric,x.valid,valid(b)))));
  t.prove('Both the minimum duration and three frame samples are required before closing a window',
    and(occurred(f,'time avg hit median reset timing append span sum trim each',ready),
      occurred(f,'gpuSeen fresh gpuTime last',and(ready,x.available)),eq(f.did('aged'),and(ready,not(x.available)))));
  t.prove('A window removes a history head only when it retains an entire grace interval. Slow and severely stalled totals use their own comparisons',
    and(eq(f.did('head'),and(ready,x.suffix,x.timeLeft)),eq(f.did('subtract'),and(ready,x.suffix,x.timeLeft,x.first)),
      eq(f.did('slow'),and(ready,x.history,x.historySlow)),eq(f.did('stalledTime'),and(ready,x.history,x.historyStalled))));
  const cpu=ite(x.timed,and(x.mature,x.enough,x.longSlow),ite(or(x.hitch,x.mature),x.streak,x.slow));
  const gpu=and(x.available,x.gpuStreak),over=and(ready,or(cpu,gpu)),idle=and(ready,not(or(cpu,gpu)));
  const spare=and(not(gpu),x.timed,x.prior,x.slack);
  const keep=and(spare,or(and(eq(tier,0),not(x.pinned)),x.lightCpu));
  const ease=and(x.temporal,not(x.locked),x.enabled,x.expensive);
  t.prove('A sustained CPU slowdown or a two-window GPU streak starts a downgrade. Only a spare GPU can preserve the CPU pixel floor',
    and(occurred(f,'effective aim fixed factor proposal keep round floor ease previous',over),
      eq(f.did('cpuFloor'),and(over,spare)),eq(f.did('lift'),and(over,ease))));
  const high=and(over,not(x.locked),x.super);
  const drop=and(over,not(high),eq(tier,0),not(x.pinned),or(x.small,x.locked,keep));
  const stop=and(over,not(high),eq(tier,1),x.enabled,not(x.fxLocked),or(x.atMin,x.locked,x.below));
  const lower=and(over,not(high),not(drop),not(stop),not(keep),not(x.locked),x.decrease);
  const changed=or(high,drop,stop,lower);
  t.prove('The overload response prioritizes supersampling, tier, effects and scale in that order',
    and(eq(f.did('lowerHigh'),high),eq(f.did('drop'),drop),eq(f.did('stop'),stop),eq(f.did('lower'),lower),
      atMostOne(f.did('lowerHigh'),f.did('drop'),f.did('stop'),f.did('lower'))));
  t.prove('A tier change can adjust scale through either the GPU estimate or the CPU proposal, never both',
    and(eq(f.did('tierGpu'),and(drop,not(x.locked),gpu)),eq(f.did('tierCpu'),and(drop,not(x.locked),not(gpu),not(keep)))));
  t.prove('Only a committed downgrade resets counters and returns true. A recent GPU downgrade may add a scale cap',
    and(occurred(f,'changed clearStreak notify',changed),eq(f.did('same'),and(over,not(changed))),
      eq(f.did('backoff'),and(changed,x.recent)),occurred(f,'capTime capScale',and(changed,x.recent,gpu,not(and(drop,not(x.locked),x.onlyTier))))));
  const headroom=and(x.fast,not(x.hitch),or(not(x.available),x.gpuFast));
  const up=and(idle,not(x.timed),headroom,not(x.cooling),not(x.locked),x.space);
  t.prove('Healthy windows use GPU timing when available. Frame-only growth requires headroom, an expired cooldown and an unpinned scale',
    and(eq(f.did('delegate'),and(idle,x.timed)),occurred(f,'grow rounded',up),occurred(f,'raised wait promoted increased',and(up,x.increase))));
  const scaleEffects=or(...['lowerHigh','tierGpu','tierCpu','lower','raised'].map(k=>f.did(k)));
  t.prove('Every direct quality write respects scale, tier and effect pins. Delegated stall and GPU paths have separate checks',
    and(implies(x.locked,not(scaleEffects)),implies(x.pinned,not(f.did('drop'))),implies(x.fxLocked,not(f.did('stop'))),f.result.ret));
  return t;
}

export function denseWindows(source){
  const t=new Theory('window-density','Frame and upload queues cannot lose a present head');
  const file=source.tree(governorFile);
  const refs=all(file,n=>ts.isPropertyAccessExpression(n)&&['_dtWins','_upWins'].includes(n.name.text));
  const writes={_dtWins:[],_upWins:[]};
  for(const ref of refs){
    const member=ref.name.text;
    assert.equal(ref.expression.getText(),'this');
    const p=ref.parent;
    if(ts.isBinaryExpression(p)){
      assert(p.left===ref&&p.operatorToken.kind===ts.SyntaxKind.EqualsToken);
      assert.equal(p.right.getText(),'[]');writes[member].push('clear');
    }else if(ts.isForOfStatement(p)){
      assert(p.expression===ref&&member==='_dtWins');
    }else if(ts.isElementAccessExpression(p)){
      assert.equal(p.argumentExpression.getText(),'0');
      assert(ts.isElementAccessExpression(p.parent)&&p.parent.argumentExpression.getText()==='0');
      assert(ts.findAncestor(p,ts.isWhileStatement));
    }else{
      assert(ts.isPropertyAccessExpression(p));
      if(p.name.text==='length'){assert(ts.findAncestor(p,ts.isWhileStatement));continue;}
      const op=p.parent;assert(ts.isCallExpression(op)&&op.expression===p);
      if(p.name.text==='push'){
        assert.equal(op.arguments.length,1);
        const tuple=op.arguments[0];
        assert(ts.isArrayLiteralExpression(tuple)&&tuple.elements.length===2&&tuple.elements.every(ts.isIdentifier));
        writes[member].push('push');
      }else{
        assert.equal(p.name.text,'shift');assert.equal(op.arguments.length,0);
        const loop=ts.findAncestor(op,ts.isWhileStatement);
        assert(loop.statement.statements[0].declarationList.declarations[0].initializer===op);
        assert.equal(loop.expression.operatorToken.getText(),'&&');
        assert.equal(loop.expression.left.getText(),ref.getText()+'.length > 1');
        writes[member].push('shift');
      }
    }
  }
  assert.deepEqual(writes,{_dtWins:['clear','clear','clear','clear','push','shift'],_upWins:['clear','clear','push','shift']});
  const n=t.int('priorLength'),i=t.int('postIndex'),a=t.int('action');
  const clear=eq(a,0),append=eq(a,1),shift=eq(a,2);
  t.assume(between(a,0,2),between(n,0,4294967295),op('>=',i,0),implies(shift,op('>',n,1)),implies(append,op('<',n,4294967295)));
  const after=ite(clear,0,ite(append,op('+',n,1),op('-',n,1)));
  const existing=ite(shift,op('+',i,1),i),tuple=and(append,eq(i,n));
  const present=and(op('>=',existing,0),op('<',existing,n));
  t.prove('Empty initialization, appending a pair and removing a guarded head preserve dense pair storage at every index',
    and(between(after,0,4294967295),implies(clear,eq(after,0)),implies(op('<',i,after),or(present,tuple))));
  t.prove('Both guarded shifts remove a defined pair and leave at least one pair, so a missing head requires a violated queue contract',
    implies(shift,and(op('<',0,n),op('>=',after,1),op('<',after,n))));
  t.cover('An empty history starts with an appended pair',and(append,eq(n,0),eq(i,0)));
  t.facts={writes};
  return t;
}

export function governorUpdate(source){
  const run=governorReplay(source);
  const missed=run.guards.filter(row=>!row.yes||!row.no);
  const defenses=all(source.tree(governorFile),n=>ts.isIfStatement(n)&&n.expression.getText()==='!first');
  assert.equal(defenses.length,2);
  assert.deepEqual(missed.map(x=>x.line),defenses.map(n=>n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line+1));
  assert(missed.every(row=>row.no&&!row.yes));
  const main=adaptivePolicy(source);
  main.facts=run;
  return [upgradePolicy(source),main,denseWindows(source)];
}
