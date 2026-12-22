// Quality telemetry, rolling upload budget, sorted sample positions and stall intervention.
import assert from 'node:assert/strict';
import { ts, fn, one, method, local, call } from '../lib/source.mjs';
import { Theory, and, or, eq, not, ite, implies, op, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { outcome } from '../lib/control.mjs';
import { governorFile } from './modeStorage.mjs';

const lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),add=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b);
const value=(o,k)=>local(o,k).initializer;
function median(source){
  const t=new Theory('timing-median','Sample selection and bounded median','QF_LIRA');
  const node=fn(source.tree(governorFile),'median'),compare=one(node,ts.isArrowFunction,'median sort comparison');
  const [copy,index,ret]=node.body.statements;
  assert.equal(node.body.statements.length,3);
  assert.equal(copy.getText(),'const s = [...values].sort((a, b) => a - b);');
  assert.equal(index.getText(),'const mid = s.length >> 1;');
  assert.equal(ret.getText(),'return s.length & 1 ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;');
  const n=t.int('samples'),i=t.int('midpoint'),odd=t.bool('odd');
  const a=t.real('lower'),b=t.real('upper'),result=lower(ret.expression.whenFalse,{'s[mid - 1]':real(a),'s[mid]':real(b)}).code;
  t.assume(between(n,1,2147483647),op('>=',i,0),eq(n,add(op('*',i,2),ite(odd,1,0))),le(a,b));
  const diff=lower(compare.body,{a:real(a),b:real(b)}).code;
  t.prove('On a positive signed 32-bit sample count the right middle index is valid, as is the left middle index for even counts',
    and(between(i,0,sub(n,1)),implies(not(odd),between(sub(i,1),0,sub(n,1)))));
  t.prove('The comparison respects sorted order and the even median lies between its adjacent samples',
    and(le(diff,'0.0'),eq(eq(a,b),eq(diff,'0.0')),between(result,a,b)));
  source.account(t,node,'median','body',{notes:'Dense nonempty finite samples with signed 32-bit length. Ordinary numeric sort, mathematical real arithmetic and the quotient/remainder meaning of the positive bit operations.'});
  source.account(t,compare,'medianOrder','body',{notes:'Compares the two sorted real samples.'});
  return t;
}

export function uploadWindow(source){
  const t=new Theory('upload-window','Rolling upload time accounting','QF_LIRA');
  const tree=source.tree(governorFile),node=method(tree,'_uploadSkip'),loop=one(node,ts.isWhileStatement,'trim loop');
  const size=t.int('length'),live=t.bool('upload'),dt=t.real('dt'),prior=t.real('priorSpan'),work=t.real('priorWork');
  const has=t.bool('firstExists'),previous=t.bool('oldestWasUpload'),head=t.real('oldestMs');
  const span=t.real('span'),uploads=t.real('uploadTime');
  const threshold='3000.0';
  t.assume(between(size,1,4294967295),op('>=',dt,'0.0'),between(work,'0.0',prior),between(head,'0.0',span),
    between(uploads,'0.0',span),implies(previous,le(head,uploads)),implies(not(previous),le(uploads,sub(span,head))));
  const elapsed=lower(value(node,'ms'),{dtMs:real(dt)}).code;
  const env={upload:flag(live),'this._upWins.length':num(size),'this._upSpan':real(span),'this._upMs':real(uploads),
    'this._upWins[0][0]':real(head),'this.dtGraceMs':real(threshold),'this.uploadShare':real('0.5'),first:flag(has),u:flag(previous)};
  const ret=node.body.statements.at(-1).expression;
  const skip=predicate(ret,env);
  const trim=predicate(loop.expression,env);
  const f=guarded(t,source,node,'_uploadSkip',env,'limit append total work trim shift pair remove debit decide','0451c1031f5bf95027d4c943dbab6bd14caff55e9ae6b5b961c5754c16d2559c',
    'Nonnegative finite durations and a dense queue. The loop takes an arbitrary head and suffix. The defensive missing-head branch is also checked using a separate failure input. The final decision reads the retained totals. The constructor sets a three-second grace period and a half-window share.',
    {holes:[value(node,'ms'),loop.expression,ret],step(key,f,n,pc){
      if(key==='trim'){
        assert.equal(n,loop);
        const [yes]=f.condition(pc,trim,n,'trim oldest');
        const b=f.walk(n.statement,yes);
        assert.equal(b.ret,'false');assert.equal(b.fail,'false');
        return outcome(pc);
      }
    }});
  const appended=add(prior,elapsed),newWork=add(work,ite(live,elapsed,'0.0'));
  t.prove('Appending a frame charges at most one second, and only an upload increases the upload total',
    and(between(elapsed,'0.0','1000.0'),le(elapsed,dt),eq(f.did('work'),live),between(newWork,'0.0',appended),occurred(f,'limit append total decide')));
  const suffix=sub(span,head),debit=sub(uploads,ite(previous,head,'0.0'));
  const removed=and(op('>',size,1),le(threshold,suffix));
  t.prove('Every removed head leaves at least one element and three seconds. The step decreases length and preserves the upload bound',
    and(eq(trim,removed),eq(f.did('shift'),trim),occurred(f,'pair remove',and(removed,has)),eq(f.did('debit'),and(removed,has,previous)),
      implies(removed,and(le(1,sub(size,1)),lt(sub(size,1),size),le(threshold,suffix),between(debit,'0.0',suffix)))));
  t.prove('Only uploads can be excluded and a charge exactly at the half-window threshold is allowed',
    eq(skip,and(live,or(le(op('*','2.0',uploads),span),le(uploads,'1500.0')))));
  t.cover('An upload with a 1.5 second charge is still eligible',and(skip,eq(span,threshold),eq(uploads,'1500.0')));
  return t;
}

export function stalls(source){
  const t=new Theory('stall-action','Stall streak, GPU veto and downgrade priority','QF_LIRA');
  const tree=source.tree(governorFile),node=method(tree,'stalled'),some=call(node,'samples.some'),test=some.arguments[0];
  const excluded=t.bool('excluded'),dt=t.real('elapsed'),budget=t.real('budget'),array=t.bool('array'),quick=t.bool('fastSample');
  const count=t.int('priorStalls'),tier=t.int('tier'),fixed=t.bool('tierPinned'),effects=t.bool('effects'),effectLock=t.bool('effectsPinned');
  const pinned=t.bool('scalePinned'),scale=t.real('scale'),min=t.real('minimum'),numeric=t.bool('numeric'),sample=t.real('sample'),aim=t.real('aim');
  t.assume(between(count,0,2),between(tier,0,1),lt('0.0',budget),lt('0.0',aim));
  const matches=predicate(test.body,{"typeof ms === 'number'":flag(numeric),ms:real(sample),'this.gpuAim':real(aim)});
  t.prove('The veto predicate accepts exactly a positive numeric sample strictly below the GPU target',
    eq(matches,and(numeric,lt('0.0',sample),lt(sample,aim))));
  source.account(t,test,'fastGpuSample','body',{notes:'Finite numeric samples and a positive target. Nonnumeric inputs fail the type check.'});
  const env={'this.excluded':flag(excluded),dtMs:real(dt),'this.frameBudget':real(budget),'Array.isArray(samples)':flag(array),
    [some.getText()]:flag(quick),'++this.stalledFrames':num(add(count,1)),'this.tier':num(tier),'this.tierPinned':flag(fixed),
    'this.fx':flag(effects),'this.fxPinned':flag(effectLock),'this.scalePinned':flag(pinned),'this.scale':real(scale),'this.min':real(min)};
  const f=guarded(t,source,node,'stalled',env,'clear reject samples veto fast early reset drop stop done lower rest changed','3835df4ea7c2b6c3f6df3caab43e293678073b95c3706f5ad7536fb8dee450c9',
    'GPU collection membership is an abstract existential over the checked predicate. The stall streak starts between zero and two. Setter methods, rest and _changed obey their own contracts.');
  const eligible=and(not(excluded),le('200.0',dt),le(op('*','4.0',budget),dt));
  const counted=and(eligible,not(and(array,quick))),hit=and(counted,eq(count,2));
  const first=and(eq(tier,0),not(fixed)),second=and(eq(tier,1),effects,not(effectLock));
  const allow=and(not(pinned),lt(min,scale)),change=and(hit,or(first,second,allow));
  t.prove('An excluded, short or fast-GPU frame clears the streak. Exactly the third uninterrupted stall triggers intervention',
    and(eq(f.did('clear'),not(eligible)),eq(f.did('veto'),and(eligible,array,quick)),eq(f.did('reset'),hit),eq(f.did('early'),and(counted,lt(count,2)))));
  t.prove('Only unpinned tier zero can drop. Only tier one can stop active unpinned effects',
    and(eq(f.did('drop'),and(hit,first)),eq(f.did('stop'),and(hit,second)),not(and(f.did('drop'),f.did('stop')))));
  t.prove('A stall resets the scale only when unpinned. No available downgrade means no change notification',
    and(occurred(f,'rest changed',change),eq(f.did('lower'),and(change,not(pinned))),eq(f.did('done'),and(hit,not(change)))));
  return t;
}
export function governorTiming(source){return [median(source),uploadWindow(source),stalls(source)];}
