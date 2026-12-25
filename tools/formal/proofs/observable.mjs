// Record comparison, snapshot subscriptions and actual store and poll semantics.
import assert from 'node:assert/strict';
import { ts, local, fn, method, call, fragment } from '../lib/source.mjs';
import { Flow, outcome, assignment, expression } from '../lib/control.mjs';
import { flag, num, decisions } from '../lib/translate.mjs';
import { Theory, op, and, or, not, eq, ne, implies, ite, between } from '../lib/logic.mjs';

export const observableFile='src/engine/readable.ts';

function comparator(source,tree) {
  const same=fn(tree,'same');
  const t=new Theory('same','Record equivalence, room identity and a missing-key counterexample');
  const identity=t.bool('sameIdentity'), a=t.bool('truthyLeft'),b=t.bool('truthyRight');
  const objA=t.bool('objectLeft'),objB=t.bool('objectRight'),arrayA=t.bool('arrayLeft'),arrayB=t.bool('arrayRight');
  const countA=t.int('leftCount'),countB=t.int('rightCount');
  t.assume(op('>=',countA,0),op('>=',countB,0),implies(identity,and(eq(a,b),eq(objA,objB),eq(arrayA,arrayB),eq(countA,countB))));
  const records=and(not(identity),a,b,objA,objB,not(arrayA),not(arrayB));
  const scalar=(x,y,name,nullable=false)=>{
    const stmts=same.body.statements.filter(n=>!ts.isVariableStatement(n));
    return decisions(t,{statements:stmts},{
      'Object.is(a, b)':flag(eq(x,y)),a:flag(ne(x,0)),b:flag(ne(y,0)),
      "typeof a !== 'object'":flag(nullable?ne(x,0):'true'),"typeof b !== 'object'":flag(nullable?ne(y,0):'true'),
      'Array.isArray(a)':flag(false),'Array.isArray(b)':flag(false),'ka.length':num(0),'kb.length':num(0),
      'ka.every((k) => same(ra[k], rb[k]))':flag(false),
    },name);
  };
  const oldStatus=t.int('priorStatus'),oldRoom=t.int('priorRoomId');
  const newStatus=t.int('nextStatus',ite(identity,oldStatus,t.int('otherStatus')));
  const newRoom=t.int('nextRoomId',ite(identity,oldRoom,t.int('otherRoomId')));
  const statusRecord=t.bool('bothHaveRequiredRoomFields');
  t.assume(implies(statusRecord,and(a,b,objA,objB,not(arrayA),not(arrayB),op('>=',countA,2),op('>=',countB,2),
    op('>',oldStatus,0),op('>',newStatus,0),op('>=',oldRoom,0),op('>=',newRoom,0))));
  const oldMatches=and(scalar(oldStatus,newStatus,'matchStatus'),scalar(oldRoom,newRoom,'matchRoom',true),t.bool('restMatches'));
  const left=t.int('valueAtLeftKey'),right=t.int('valueAtRightKey'),equalKey=t.bool('sameKey');
  const oneEach=and(records,eq(countA,1),eq(countB,1));
  const forward=scalar(left,ite(equalKey,right,0),'matchLeft'),reverse=scalar(right,ite(equalKey,left,0),'matchRight');
  const children=t.bool('leftChildrenEqual',ite(statusRecord,oldMatches,ite(oneEach,forward,t.bool('otherChildrenEqual'))));
  const f=new Flow(t,source,same,'same',{
    'Object.is(a, b)':flag(identity),a:flag(a),b:flag(b),
    "typeof a !== 'object'":flag(not(objA)),"typeof b !== 'object'":flag(not(objB)),
    'Array.isArray(a)':flag(arrayA),'Array.isArray(b)':flag(arrayB),'ka.length':num(countA),'kb.length':num(countB),
    'ka.every((k) => same(ra[k], rb[k]))':flag(children),result:flag(false),
  });
  f.action=(stmt,pc,item)=>{
    assert(['const ka = Object.keys(a), kb = Object.keys(b);','const ra = a as Record<string, unknown>, rb = b as Record<string, unknown>;'].includes(stmt.getText()));
    item.effect='read own keys or bind records';return outcome(pc);
  };
  f.returned=(expr,pc)=>f.set('result',f.read(expr),pc);
  f.run('body','Recursive calls are summarized by all left-key matches, for terminating inputs with plain property access. Includes a separate scalar instance for the one-key example.');
  const child=call(same,'ka.every').arguments[0];
  assert.equal(child.body.getText(),'same(ra[k], rb[k])');
  source.account(t,child,'compareLeftKeys','body',{notes:'Iteration is over the left own keys. The right lookup is allowed to be missing.'});
  const result=f.get('result');
  t.prove('Identical inputs pass immediately',implies(identity,result));
  t.prove('For primitive inputs comparison reduces to Object.is',
    implies(or(not(objA),not(objB)),eq(result,identity)));
  t.prove('Distinct records require equal key counts and all projected left values to match',
    implies(records,eq(result,and(eq(countA,countB),children))));
  t.prove('Array and non-array inputs cannot compare equal',implies(ne(arrayA,arrayB),not(result)));
  t.prove('A changed required status or id cannot be suppressed when both room records contain them',
    implies(and(statusRecord,or(ne(oldStatus,newStatus),ne(oldRoom,newRoom))),not(result)));
  t.cover('A status change can trigger a notification',and(statusRecord,ne(oldStatus,newStatus),not(result)));
  t.cover('A null room id can be replaced with an assigned id',and(statusRecord,eq(oldRoom,0),ne(newRoom,0),not(result)));
  t.cover('Separate records can agree on both required fields and their remaining fields',and(statusRecord,not(identity),result));
  t.prove('For one shared scalar key the comparison is symmetric',implies(and(oneEach,equalKey),eq(result,reverse)));
  t.goal('Distinct keys with a missing value can compare equal in only one direction',
    and(oneEach,not(equalKey),eq(left,0),ne(right,0),result,not(reverse)),'sat','boundary');
  return t;
}

function compareInSource(tree) {
  const api=fragment(['emitter','same','store'].map(name=>fn(tree,name)),['same','store']);
  const x={left:undefined},y={right:1}, box=api.store(x);
  let notified=0;
  const off=box.subscribe(()=>notified++);
  box.set(y);
  assert.equal(api.same(x,y),true);
  assert.equal(api.same(y,x),false);
  assert.equal(box.get(),x);
  assert.equal(notified,0);
  off();
  return {forward:api.same(x,y),reverse:api.same(y,x),notifications:notified,retainsOld:box.get()===x};
}

function subscriptions(source,tree) {
  const t=new Theory('observable','Observable storage, polling and subscription snapshots');
  const emitter=fn(tree,'emitter'), store=fn(tree,'store'), polled=fn(tree,'polled');
  const send=method(emitter,'emit'),subscribe=method(emitter,'subscribe'),write=method(store,'set'),poll=method(polled,'poll');
  const read=store.body.statements.at(-1).expression.properties[0].initializer;
  const off=subscribe.body.statements.at(-1).expression;
  assert.equal(emitter.body.statements[0].getText(),'const fns = new Set<(value: T) => void>();');
  assert.equal(send.body.getText(),'{ for (const fn of Array.from(fns)) fn(value); }');
  assert.equal(subscribe.body.statements[0].getText(),'fns.add(fn);');
  assert.equal(off.body.getText(),'{ fns.delete(fn); }');
  assert.equal(read.body.getText(),'value');
  assert.equal(local(store,'value').initializer.getText(),'initial');
  assert.equal(local(polled,'last').initializer.getText(),'key()');
  for(const obj of [store,polled]){
    assert.equal(local(obj,'e').initializer.getText(),'emitter<T>()');
    assert.equal(obj.body.statements.at(-1).expression.properties.at(-1).getText(),'subscribe: e.subscribe');
  }
  const subscribed=t.bool('subscribed'), action=t.int('action'), start=t.bool('memberAtSnapshot');
  const added=t.bool('addedAfterSnapshot'),removed=t.bool('removedAfterSnapshot');
  t.assume(between(action,0,2));
  const after=t.bool('memberAfter',ite(eq(action,1),'true',ite(eq(action,2),'false',subscribed)));
  const delivered=t.bool('calledFromSnapshot',start);
  t.prove('Subscribe activates, unsubscribe removes and emitting alone preserves membership',
    and(implies(eq(action,1),after),implies(eq(action,2),not(after)),implies(eq(action,0),eq(after,subscribed))));
  t.cover('A subscription removed after snapshotting can still receive this emission',and(start,removed,delivered));
  t.cover('A newly added listener can miss an emission already in progress',and(not(start),added,not(delivered)));
  const old=t.int('oldValue'),next=t.int('nextValue'),equal=t.bool('sameResult'),readValue=t.int('readValue');
  for(const [node,name,stored,arg,compare] of [[write,'store.set','value','next','same(value, next)'],[poll,'polled.poll','last','k','same(k, last)']]){
    const f=new Flow(t,source,node,name,{[stored]:num(old),[arg]:num(next),[compare]:flag(equal),'read()':num(readValue)});
    f.action=(stmt,pc,item)=>{
      if(ts.isVariableStatement(stmt)){
        assert.equal(stmt.getText(),'const k = key();');item.effect='sample key';return outcome(pc);
      }
      const expr=expression(stmt);
      if(ts.isCallExpression(expr)){
        assert.equal(expr.expression.getText(),'e.emit');
        f.emit('notify',pc,{stored:f.get(stored),payload:f.read(expr.arguments[0]).code});
        item.effect='notify';
      }else{
        const [key,rhs]=assignment(expr);assert.equal(key,stored);f.set(key,f.read(rhs),pc);item.effect='update';
      }
      return outcome(pc);
    };
    f.run('control','Comparison result is a parameter. Subscribers are assumed nonthrowing. The state before callbacks is checked independently of reentry.');
    const event=f.calls('notify')[0];
    t.prove(name+' changes its stored token and emits once exactly when comparison fails',
      and(eq(f.get(stored),ite(equal,old,next)),eq(event.pc,not(equal)),f.once('notify')));
    t.prove(name+' installs the new token before emitting the correct value',implies(event.pc,
      and(eq(event.data.stored,next),eq(event.data.payload,node===write?next:readValue))));
  }
  for(const [node,name] of [[emitter,'emitter'],[send,'emit'],[subscribe,'subscribe'],[off,'unsubscribe'],[store,'store'],[read,'store.get'],[polled,'polled']]){
    source.account(t,node,name,'shape',{notes:'Constructor, projection or snapshot pattern checked against the Set and Array.from contracts. One membership bit represents any subscriber. Assumes ordinary callbacks and normal termination.'});
  }
  return t;
}

export function observableClaims(source) {
  const tree=source.tree(observableFile);
  return [comparator(source,tree),subscriptions(source,tree)];
}

export function observable(source) {
  const theories=observableClaims(source);
  theories[0].facts=compareInSource(source.tree(observableFile));
  return theories;
}
