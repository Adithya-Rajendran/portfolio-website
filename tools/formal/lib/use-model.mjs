// A result may be wrapped by the language, shorted by an optional call or passed unchanged to a consumer.
import assert from 'node:assert/strict';
import { Theory, and, or, eq, not, ite, implies, between } from './logic.mjs';
import { NIL, UNDEF, OBJ, members } from './result-tags.mjs';

export const needs=new Set(['receiver','iterate','spread','array','object']);
export function transferKind(s){
  return (s.through??[]).map(([k])=>k).filter(k=>k!=='wrap').join(' ');
}
export const wrapped=e=>e.kind==='async'||e.kind==='generator';
export const resultMask=(entry,s,k)=>(s.optional?UNDEF:0)|(wrapped(entry)?OBJ:entry.tags[k]);
export const useGoal=i=>'Call use '+(i+1)+' ';
const member=(mask,value)=>or(...members(mask).map(tag=>eq(value,tag)));
export function useTheory(rules,numbers=rules.map((_,i)=>i)){
  const t=new Theory('result-use','Immediate result handling, stable references and undefined forwarding');
  const value=t.int('value'),which=t.int('form'),skipped=t.bool('skipped');
  t.assume(between(value,0,12),between(which,0,2));
  const out=t.int('out',ite(skipped,0,ite(eq(which,0),value,11)));
  t.prove('A skipped optional expression yields undefined. Invoked async and generator functions deliver an object',
    and(implies(skipped,eq(out,0)),implies(and(not(skipped),not(eq(which,0))),eq(out,11)),
      implies(and(not(skipped),eq(which,0)),eq(out,value))));
  const before=t.int('priorValue'),after=t.int('nextValue'),written=t.bool('bindingWritten');
  t.assume(between(before,0,12),between(after,0,12));
  const later=t.int('laterRead',ite(written,after,before));
  t.prove('An initialized binding retains its value through every step without a write',
    implies(not(written),eq(later,before)));
  t.prove('A non-nullish value remains present on a later read across an arbitrary prefix without a write',
    implies(and(not(written),not(member(NIL,before))),not(member(NIL,later))));

  const joins={yes:'chooseFirst',no:'chooseSecond','||':'leftFalsy'};
  rules.forEach(([purpose,mask,wrap,optional,mode],j)=>{
    const n=numbers[j],prefix='u'+n+'_',key=useGoal(n);
    const raw=t.int(prefix+'raw'),skip=optional?t.bool(prefix+'skipped'):'false';
    assert(mask||wrap);
    t.assume(member(mask||OBJ,raw));
    const actual=t.int(prefix+'actual',ite(skip,0,wrap?11:raw));
    if(purpose==='presence'){
      assert(['linked','contract','element'].includes(mode));
      t.prove(key+'has a non-nullish base under the '+mode+' assumptions',not(member(NIL,actual)));
    }else{
      assert(purpose==='undefined');
      if(mode==='unused'){
        t.prove(key+'has no available result except undefined before its value is discarded',eq(actual,0));return;
      }
      const [role,branch,parent]=mode.split('/');
      assert(['forward','test','receiver','binary','argument'].includes(role));
      let result=actual,condition='true';
      if(branch){
        assert(Object.hasOwn(joins,branch));
        const test=t.bool(prefix+joins[branch]);
        condition=test;
        result=ite(test,actual,12);
      }
      const permitted=role==='forward'?member(+parent,result):'false';
      const conclusion=and(eq(actual,0),eq(result,0),permitted);
      t.prove(key+'transmits undefined to an enclosing body that explicitly allows it',
        branch?implies(condition,conclusion):conclusion);
    }
  });
  return t;
}
