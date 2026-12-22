// Quality controller initialization, pinned state, timing windows, cooldowns and persistent holds.
import assert from 'node:assert/strict';
import { ts, one, method, local } from '../lib/source.mjs';
import { Theory, and, or, eq, not, ite, implies, op, between } from '../lib/logic.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { expression, assignment } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { governorFile } from './modeStorage.mjs';

const notes='Ordinary numeric and Boolean fields. The controller has exclusive access to its own arrays and methods. Calls to rest, reset methods and clamp use their separate contracts.';
const lt=(a,b)=>op('<',a,b);
const value=(root,name)=>local(root,name).initializer;
const set=(m,i)=>assignment(expression(m.body.statements[i]))[1];
const join=list=>list.join(' ');

export function governorInit(source){
  const t=new Theory('governor-init','Adaptive controller construction and reset windows');
  const tree=source.tree(governorFile),ctor=one(tree,ts.isConstructorDeclaration,'Governor');
  const pinned=t.bool('pinned'),pick=t.int('pinScale'),request=t.int('inputScale'),lo=t.int('lo'),hi=t.int('hi'),tier=t.int('tier');
  const desired=t.int('requestedTier'),old=t.int('previousTier'),pinTier=t.bool('tierPinned'),pinFx=t.bool('effectsPinned');
  const active=t.bool('previousFx'),newFx=t.bool('requestedFx'),hold=t.bool('hold'),holdFx=t.bool('holdFx');
  const gpu=t.bool('usesTimer'),ms=t.int('restTime');
  t.assume(between(lo,0,5000),between(hi,10000,20000),between(tier,0,1),between(old,0,1),between(desired,0,1));
  const clamp=val=>lower(value(tree,'clamp').body,{lo:num(lo),hi:num(hi),v:num(val)}).code;
  const initArgs={'pinned != null':flag(pinned),pinned:num(pick),tier:num(tier),'clamp(scale ?? max, min, max)':num(clamp(request))};
  const scale=lower(set(ctor,8),initArgs).code;
  const fields=join(['fxPinned min max target scalePinned pinned tierPinned tier scale hasGpuTimer',
    'frameBudget gpuSlow gpuHoldSlow gpuAim gpuFast gpuRoom gpuReach slow fast dtAim',
    'windowMs gpuStaleMs dtGraceMs fitMs gpuUpCoolMs tierProbeMs tierCost cpuFloor uploadShare dtShare',
    'baseBackoffMs maxBackoffMs backoffMs downgradeCool upgradeCool settledMs capScale capMs goodMs sinceUpgrade',
    'slowDtStreak slowGpuStreak dtWins sinceCap gpuSeen sinceGpu tierHeld heldAt excluded startTier recentGpu',
    'upWins upSpan upMs tierByDt tierTried tier0Gpu lastGpu probeMs resetFit resetWindow rest']);
  const c=guarded(t,source,ctor,'Governor',{},fields,'ae1845e033751fafd13ac5d8ea3637e513420b8e1f4f5a806e74ed4faf6b0846',notes+' Scales use ten-thousandths. The optional explicit pin is allowed outside the default range.',
    {holes:[set(ctor,4),set(ctor,7),set(ctor,8)]});
  t.prove('The initial tier is binary and an explicit scale is retained. All unpinned initial scales are clamped',
    and(eq(lower(set(ctor,7),initArgs).code,tier),eq(predicate(set(ctor,4),initArgs),pinned),
      implies(pinned,eq(scale,pick)),implies(not(pinned),between(scale,lo,hi)),occurred(c,fields)));
  const fit=guarded(t,source,method(tree,'_resetFit'),'_resetFit',{},'fit samples','b42ae0198c2a56b139c95b3ac7eeda18e7519f92a7de2bb0c647a414d6191b5b',notes);
  const window=guarded(t,source,method(tree,'_resetWindow'),'_resetWindow',{},'time total count hitch samples','5550d0f87c80747228b1a9a77d4da871145ea3b86935222f427614a2a3bd2a1c',notes);
  const rest=method(tree,'rest'),duration=set(rest,0);
  const r=guarded(t,source,rest,'rest',{},'warm stalled excluded slowDt slowGpu history uploads totals probe effects fit win','8b5bb6b641bbd38121156b658a8bf88cfeb0feb37412e14e08aea458789d42d3',notes,{holes:[duration]});
  t.prove('Rest clears the measurement histories, sample arrays, upload counters, stall streaks and both probes',
    and(occurred(fit,'fit samples'),occurred(window,'time total count hitch samples'),occurred(r,'warm stalled excluded slowDt slowGpu history uploads totals probe effects fit win'),
      eq(lower(duration,{ms:num(ms)}).code,ite(lt(ms,0),0,ms))));
  const reset=method(tree,'reset'),below=value(reset,'restoredBelowMax');
  const changed=guarded(t,source,reset,'resetController',{'this.fxPinned':flag(pinFx),'this.tierPinned':flag(pinTier),'this.scalePinned':flag(pinned)},
    join(['effects fxHeld fxAt tried fxProbe tier scale downtick backoff below up cap duration elapsed held heldAt start',
      'recent byDt tierTried tier0 last good since sinceGpu settled rest']),'bec498c87ca9e59a7894206f6c57e84af4fa3e7ee479e172aa89193da7570628',notes,
    {holes:[set(reset,1),set(reset,2),below,set(reset,10),set(reset,15)]});
  const fx=ite(changed.did('effects'),newFx,active),actual=ite(changed.did('tier'),desired,old);
  const level=ite(changed.did('scale'),clamp(request),pick);
  const props={'this.fx':flag(fx),fxHeld:flag(holdFx),fxAt:num(1),held:flag(hold),heldAt:num(1),null:num(0)};
  t.prove('Reset only writes unpinned settings, clamps the scale and forgets timing history',
    and(eq(changed.did('effects'),not(pinFx)),eq(changed.did('tier'),not(pinTier)),eq(changed.did('scale'),not(pinned)),
      implies(not(pinned),between(level,lo,hi)),occurred(changed,'tried fxProbe downtick backoff cap duration elapsed recent byDt tierTried tier0 last good since sinceGpu settled rest')));
  t.prove('Enabled effects clear their hold and timestamp. Releasing a tier clears its hold timestamp',
    and(eq(predicate(set(reset,1),props),and(not(fx),holdFx)),eq(lower(set(reset,2),props).code,ite(fx,0,1)),eq(lower(set(reset,15),props).code,ite(hold,1,0))));
  const restored=predicate(below,{'this.scalePinned':flag(pinned),'this.scale':num(level),'this.max':num(hi),'this.tierPinned':flag(pinTier),'this.tier':num(actual)});
  const cool=lower(set(reset,10),{restoredBelowMax:flag(restored),'this.hasGpuTimer':flag(gpu),'this.gpuUpCoolMs':num(1000),'this.backoffMs':num(28000)}).code;
  const reduced=or(and(not(pinned),lt(level,hi)),and(not(pinTier),eq(actual,1)));
  t.prove('A lower restored setting starts the GPU or frame-only cooldown. A full-speed reset has no upgrade delay',
    eq(cool,ite(reduced,ite(gpu,1000,28000),0)));
  return t;
}

export function governorHolds(source){
  const t=new Theory('governor-holds','Held modes, pin checks and repeated downgrades');
  const tree=source.tree(governorFile),pinned=t.bool('scalePinned'),fixed=t.bool('tierPinned'),fxLock=t.bool('fxPinned');
  const seen=t.bool('seenGpu'),gpu=t.bool('timer'),elapsed=t.int('sinceGpu'),stable=t.int('stableMs'),stale=t.int('timeoutMs');
  const held=t.bool('tierHeld'),fx=t.bool('fx'),tier=t.int('tier'),start=t.int('initialTier'),dt=t.bool('byDt');
  const tried=t.bool('triedTier'),triedFx=t.bool('triedFx'),force=t.bool('holdRequested');
  t.assume(between(tier,0,1),between(start,0,1),op('>',stale,0));
  const fully=method(tree,'allPinned'),timed=method(tree,'gpuTimed');
  const read=(n,env)=>{
    assert.equal(n.body.statements.length,1);
    const [r]=n.body.statements;assert(ts.isReturnStatement(r));
    const v=predicate(r.expression,env);
    source.account(t,n,n.name.getText(),'body',{notes:'Reads a consistent snapshot of the controller fields.'});return v;
  };
  const lock=read(fully,{'this.scalePinned':flag(pinned),'this.tierPinned':flag(fixed)});
  const time=read(timed,{'this._gpuSeen':flag(seen),'this._sinceGpu':num(elapsed),'this.settledMs':num(stable),
    'this.hasGpuTimer':flag(gpu),'this.gpuStaleMs':num(stale)});
  t.prove('A fully pinned controller requires both scale and tier pins',eq(lock,and(pinned,fixed)));
  t.prove('GPU timing expires at the threshold and uses the initial grace period only before the first sample',
    eq(time,or(and(seen,lt(elapsed,stale)),and(not(seen),gpu,lt(stable,stale)))));
  const drop=guarded(t,source,method(tree,'dropTier'),'dropTier',{hold:flag(force),'this._tierByDt':flag(dt),'this._tierTried':flag(tried)},
    'tier held time first record clear duration','d08ade0dafe46e23e736ad378ebf7b9c8ffdeae396ab660408528008f2086d60',notes);
  const stop=guarded(t,source,method(tree,'stopEffects'),'stopEffects',{'this._fxTried':flag(triedFx)},'disable time hold','d745ec31cf429e8b081b0a94aa7d99dce7083095717346e9de75561f2c7e5c4a',notes);
  const change=guarded(t,source,method(tree,'_changed'),'_changed',{},'stall down up good streak windows probe fit yes','c8e5e5e994986662ce44e8d41ee5eeb29feb325acc0511dbaae332578a20f443',notes);
  const sticky=or(force,dt,tried);
  t.prove('A first unforced tier drop records its sample. A repeated or forced drop holds the tier and clears the cap',
    and(occurred(drop,'tier clear duration'),occurred(drop,'held time',sticky),occurred(drop,'first record',not(sticky))));
  t.prove('Stopping effects resets the timestamp and only sets the hold after a previous effects trial',
    and(occurred(stop,'disable time'),eq(stop.did('hold'),triedFx)));
  t.prove('Every confirmed downgrade resets the fit, stall streak, sample windows and cooldown bookkeeping',
    and(occurred(change,'stall down up good streak windows probe fit yes'),change.result.ret));
  const saved=method(tree,'savedMode'),choice=value(saved,'tier');
  const selection=lower(choice,{'this.tierHeld':flag(held),'this.tier':num(tier),'this._startTier':num(start)}).code;
  const f=guarded(t,source,saved,'savedMode',{'this.tierHeld':flag(held),tier:num(selection),'this.fx':flag(fx),'this.fxPinned':flag(fxLock)},
    'choose transient empty stamp effects time persist','81beb079feac267ee04283a0d4cfa27741b3abbd3e778b9945f5ab7c0335cbe3',notes,{holes:[choice]});
  const stickyTier=and(held,eq(tier,1));
  t.prove('Saving does not increase an unheld tier and stores a hold only on constrained tier one',
    and(implies(not(held),and(op('<=',selection,tier),op('<=',selection,start))),eq(f.did('transient'),not(stickyTier)),
      occurred(f,'time persist',stickyTier)));
  t.prove('A disabled effects preference persists only under a held tier and when the effects choice is unpinned',
    occurred(f,'stamp effects',and(stickyTier,not(fx),not(fxLock))));
  return t;
}
export function governorState(source){return [governorInit(source),governorHolds(source)];}
