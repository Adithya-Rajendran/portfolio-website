// Adaptive streaming frame classifications and induction over quality and streak counters.
import assert from 'node:assert/strict';
import { method, ts } from '../lib/source.mjs';
import { Flow, expression, outcome, assignment } from '../lib/control.mjs';
import { flag, num, real } from '../lib/translate.mjs';
import { Theory, or, and, not, op, eq, ne, implies, between } from '../lib/logic.mjs';
import { policyFile } from './streaming.mjs';

const add=(a,b)=>op('+',a,b), ge=(a,b)=>op('>=',a,b), gt=(a,b)=>op('>',a,b);

export function frames(source) {
  const fn=method(source.tree(policyFile),'frame');
  const t=new Theory('frames','Frame collection, adaptive quality and streak invariants','QF_LIRA');
  const elapsed=t.real('elapsedAfterAdd'), ms=t.real('frameSample'), finite=t.bool('finiteFrame'), exclude=t.bool('excluded');
  const sample=t.real('gpuSample'), sampleOK=t.bool('finiteSample'), list=t.bool('hasGPUList'), nonempty=t.bool('hasElement');
  const prior=t.int('priorGPUCount'), further=t.int('otherValidSamples'), count=t.int('priorFrameCount');
  const linkChanged=t.bool('downlinkChanged'), networkChanged=t.bool('networkChanged'), measured=t.bool('hasThroughput');
  const oldFast=t.int('fast'),oldSlow=t.int('slow'),automatic=t.int('automatic');
  const dt=t.real('frameAverage'),gpu=t.real('gpuAverage'),scale=t.real('scale'),tier=t.int('tier');
  t.assume(between(oldFast,0,4),between(oldSlow,0,2),between(automatic,0,2),ge(prior,0),ge(count,0),ge(further,0),
    ge(dt,'0.0'),ge(gpu,'0.0'),ge(elapsed,'0.0'),implies(nonempty,list),implies(not(nonempty),eq(further,0)));
  const f=new Flow(t,source,fn,'frame',{
    'this.mbps !== null':flag(measured),'link?.downlink !== this.downlink':flag(linkChanged),
    'link?.effectiveType !== this.network':flag(networkChanged),excluded:flag(exclude),'Number.isFinite(dtMs)':flag(finite),
    dtMs:real(ms),'this.elapsed':real(elapsed),'this.frames':num(count),'this.samples':num(prior),
    'Number.isFinite(ms)':flag(sampleOK),ms:real(sample),gpuSamples:flag(list),scale:real(scale),tier:num(tier),
    'this.fast':num(oldFast),'this.slow':num(oldSlow),'this.automatic':num(automatic),dt:real(dt),gpu:real(gpu),
    smooth:flag(false),stressed:flag(false),hasGPU:flag(false),throughputValid:flag(measured),
  });
  f.inputs=()=>({'gpu !== null':f.vars.hasGPU,'gpu === null':flag(not(f.get('hasGPU')))});
  f.action=(stmt,pc,item)=>{
    const mark=(name,data={})=>{item.effect=name;f.emit(name,pc,data);};
    if(ts.isForOfStatement(stmt)){
      assert.equal(stmt.expression.getText(),'gpuSamples');
      assert.equal(stmt.initializer.getText(),'const ms');
      const [iter]=f.condition(pc,nonempty,stmt,'nonempty GPU sample sequence');
      const body=f.walk(stmt.statement,iter);
      assert.equal(body.fail,'false');
      f.set('this.samples',num(add(f.get('this.samples'),further)),pc);
      mark('sample fold',{after:f.get('this.samples')});
      return outcome(pc);
    }
    if(ts.isVariableStatement(stmt)){
      const [d]=stmt.declarationList.declarations;
      assert.equal(stmt.declarationList.declarations.length,1);
      const name=d.name.getText();
      if(name==='link')assert.equal(d.initializer.getText(),'this.hints.connection');
      else if(name==='dt'){
        assert.equal(d.initializer.getText(),'this.frameMs = this.elapsed / this.frames');
        mark('frame average',{denominator:f.get('this.frames')});
        return outcome(pc);
      } else if(name==='gpu'){
        assert.equal(d.initializer.getText(),'this.gpuMs = this.samples ? this.gpuTime / this.samples : null');
        f.set('hasGPU',flag(ne(f.get('this.samples'),0)),pc);
      } else {
        assert(['smooth','stressed'].includes(name));
        f.set(name,flag(f.test(d.initializer)),pc);
      }
      mark(name);
      return outcome(pc);
    }
    let e=expression(stmt);
    if(ts.isPostfixUnaryExpression(e)){
      const key=e.operand.getText();
      assert.equal(e.operator,ts.SyntaxKind.PlusPlusToken);
      assert(['this.frames','this.samples'].includes(key));
      f.set(key,num(add(f.get(key),1)),pc);
      mark(key);return outcome(pc);
    }
    assert(ts.isBinaryExpression(e));
    if(e.operatorToken.getText()==='+='){
      const key=e.left.getText();
      assert.equal(e.right.getText(),key==='this.elapsed'?'dtMs':'ms');
      assert(['this.elapsed','this.gpuTime'].includes(key));
      mark(key);return outcome(pc);
    }
    if(e.left.getText()==='this.elapsed'){
      const keys=[];
      while(ts.isBinaryExpression(e)) {
        const [name,rhs]=assignment(e);
        assert(['this.elapsed','this.gpuTime','this.frames','this.samples','this.fast','this.slow'].includes(name));
        keys.push(name);e=rhs;
      }
      assert.equal(e.getText(),'0');
      assert.deepEqual(keys.slice(0,4),['this.elapsed','this.frames','this.gpuTime','this.samples']);
      for(const key of keys)if(key!=='this.elapsed'&&key!=='this.gpuTime')f.set(key,num(0),pc);
      mark('reset',{keys});return outcome(pc);
    }
    const [name,rhs]=assignment(e);
    if(name==='this.mbps'){
      assert.equal(rhs.getText(),'null');
      f.set('throughputValid',flag(false),pc);
    } else {
      assert(['this.fast','this.slow','this.automatic'].includes(name));
      f.set(name,f.read(rhs),pc);
    }
    mark(name);return outcome(pc);
  };
  f.run('control','Arbitrary measured frame duration, post-add elapsed value and averaged timings. The GPU fold checks a representative element and summarizes all other valid samples by count. Floating point summation is outside the claim.');
  const good=and(not(exclude),finite,gt(ms,'0.0'));
  const pause=and(good,gt(ms,'1000.0')), take=and(good,not(pause)), decide=and(take,ge(elapsed,'450.0'));
  const validSample=and(take,nonempty,sampleOK,gt(sample,'0.0'));
  const gpuData=or(gt(prior,0),gt(further,0),validSample);
  const fast=f.get('this.fast'),slow=f.get('this.slow'),level=f.get('this.automatic');
  const smooth=f.get('smooth'),stress=f.get('stressed');
  t.prove('A connection change invalidates the throughput estimate even on an excluded frame',
    eq(f.get('throughputValid'),and(measured,not(linkChanged),not(networkChanged))));
  t.prove('Collection ignores excluded, invalid and very long frames',
    and(eq(f.did('this.frames'),take),eq(f.did('this.elapsed'),take)));
  t.prove('Only positive finite GPU samples can contribute once to time and count',
    and(eq(f.did('this.samples'),validSample),eq(f.did('this.gpuTime'),validSample),f.once('this.samples')));
  t.prove('A frame decision requires a 450 ms window and a nonzero frame count',
    and(eq(f.did('frame average'),decide),implies(decide,gt(f.calls('frame average')[0].data.denominator,0))));
  t.prove('GPU timing is available only when this window contains a valid sample',eq(f.get('hasGPU'),and(decide,gpuData)));
  t.prove('A long pause resets both streaks and all sampling counts without changing quality',
    implies(pause,and(eq(fast,0),eq(slow,0),eq(f.get('this.frames'),0),eq(f.get('this.samples'),0),eq(level,automatic))));
  t.prove('Sampling or an excluded frame cannot change quality before a decision',
    implies(not(decide),eq(level,automatic)));
  t.prove('The two classifications are disjoint and both streak counters remain bounded',
    and(not(and(smooth,stress)),between(fast,0,4),between(slow,0,2)));
  t.prove('The automatic setting remains within its three-value domain for every frame',between(level,0,2));
  t.prove('Two stressed intervals force economy',implies(and(stress,ge(oldSlow,1)),eq(level,0)));
  t.prove('Four smooth intervals restore full adaptive detail',implies(and(smooth,ge(oldFast,3)),eq(level,2)));
  t.prove('A sustained recovery outside the stressed class exits economy',
    implies(and(decide,not(stress),eq(automatic,0)),ne(level,0)));
  t.prove('Every evaluated window clears the frame and GPU sample counts',
    implies(decide,and(eq(f.get('this.frames'),0),eq(f.get('this.samples'),0))));
  t.cover('A stressed second interval can reduce full detail',and(stress,eq(oldSlow,1),eq(automatic,2),eq(level,0)));
  t.cover('A fourth smooth interval can promote balanced detail',and(smooth,eq(oldFast,3),eq(automatic,1),eq(level,2)));
  return t;
}
