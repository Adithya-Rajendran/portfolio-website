// Whole-production exit contracts and the loop, catch, sequencing and cleanup laws.
import assert from 'node:assert/strict';
import { exitTrees } from '../lib/exit-tree.mjs';
import { contract } from '../lib/return-policy.mjs';
import { moduleClaims } from '../lib/exit-model.mjs';
import { populateExits } from '../lib/exit-certificate.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { Theory, and, or, eq, not, ite, implies, between } from '../lib/logic.mjs';

export function exitClaims(source,only){
  const records=exitTrees(source,only);
  const list=records.map(moduleClaims);
  if(!only)assert.deepEqual(records.map(g=>g.path),Object.keys(contract),'Function inventory differs from the declared contracts');
  source.exitEvidence=records;
  return list;
}

export function exitRules(){
  const t=new Theory('exit-laws','Function exit rules for finite paths');
  const n=0,v=1,b=2,r=3,k=4,c=5,d=6;
  const a=t.int('first'),z=t.int('second'),p=t.int('pending');
  const pick=t.bool('guard'),ok=t.bool('evaluationSucceeds');
  t.assume(between(a,n,d),between(z,n,d),between(p,n,d));
  const seq=(x,y)=>ite(eq(x,n),y,x);
  const trivial=x=>or(eq(x,n),eq(x,r));
  const finish=(x,y)=>ite(or(eq(x,d),eq(y,n)),x,y);
  t.prove('Grouping consecutive statements preserves every exit code',eq(seq(seq(a,z),p),seq(a,seq(z,p))));
  t.prove('An abrupt completion stops the remainder of its sequence',implies(not(eq(a,n)),eq(seq(a,z),a)));
  const guard=ite(ok,ite(pick,a,z),r);
  t.prove('Grouping ordinary effects or branches introduces no early return, break or continue',
    implies(and(trivial(a),trivial(z)),and(trivial(seq(a,z)),trivial(guard))));
  t.prove('A catch changes only a throwing exit',implies(not(eq(a,r)),eq(ite(eq(a,r),z,a),a)));
  const cleanup=finish(p,z);
  t.prove('Normal cleanup preserves the incoming exit and throwing cleanup may replace it with failure',
    implies(and(not(eq(p,d)),trivial(z)),and(eq(cleanup,ite(eq(z,n),p,r)),or(eq(cleanup,p),eq(cleanup,r)))));
  t.prove('A protected break or return cannot be manufactured by ordinary cleanup',
    implies(and(trivial(z),or(eq(cleanup,v),eq(cleanup,b),eq(cleanup,k),eq(cleanup,c))),eq(cleanup,p)));
  const consumed=x=>or(eq(x,n),eq(x,c));
  const iter=(x,tail)=>ite(eq(x,k),n,ite(consumed(x),tail,x));
  const allowed=t.bool('normalAllowed'),returns=t.bool('valueAllowed'),empty=t.bool('bareAllowed');
  const valid=x=>or(and(eq(x,n),allowed),and(eq(x,v),returns),and(eq(x,b),empty),eq(x,r),eq(x,d));
  t.prove('An immediate break ends the loop normally and a return or error keeps its code',
    and(implies(eq(a,k),eq(iter(a,p),n)),implies(or(eq(a,r),eq(a,b),eq(a,v)),eq(iter(a,p),a))));
  t.prove('The last iteration accounts for the zero-iteration case when the condition becomes false',
    implies(and(consumed(a),allowed),valid(iter(a,n))));
  t.prove('Induction step for any finite prefix of normal iterations and continues',
    implies(and(consumed(a),valid(p)),and(eq(iter(a,p),p),valid(iter(a,p)))));
  t.prove('An unguarded loop cannot fall through on a normal iteration or continue alone',
    implies(consumed(a),not(eq(iter(a,d),n))));
  return t;
}

export function exits(source){
  const claims=exitClaims(source);
  populateExits(source.exitEvidence,Object.fromEntries(programFiles(source)));
  return [exitRules(),...claims];
}
