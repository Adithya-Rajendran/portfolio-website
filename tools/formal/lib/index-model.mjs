// Canonical array-bound obligations, with an independent integer check for each recognized rule.
import assert from 'node:assert/strict';
import { Theory, and, op, eq, not, implies, between } from './logic.mjs';

export const limit=4294967295;
const integer=n=>n<0?'(- '+(-n)+')':String(n);
const lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),add=(a,b)=>op('+',a,b);
const inRange=(index,n)=>and(le(0,index),lt(index,n));

export function captureCount(text){
  if(!/^\/.*\/[dgimsuy]*$/.test(text))return null;
  const src=text.slice(1,text.lastIndexOf('/'));
  let inside=false,total=0;
  for(let p=0;p<src.length;p++){
    const token=src[p];
    if(token==='\\'){p++;continue;}
    if(token==='[')inside=true;
    else if(token===']')inside=false;
    else if(!inside&&token==='('){
      if(src[p+1]!=='?'||src[p+2]==='<'&&!['=','!'].includes(src[p+3]))total++;
    }
  }
  return total;
}

function guardSafe(rule){
  const [,yes,term,kind,b,c]=rule;
  assert.equal(typeof yes,'boolean');
  const cuts=new Set([0,limit]);
  function boundaries(x){
    if(x==='?')return;
    const [op,a,d]=x;
    if(op==='!')boundaries(a);
    else if(op==='||'||op==='&&'){boundaries(a);boundaries(d);}
    else{
      assert(Number.isSafeInteger(a)&&Math.abs(a)<=limit);
      for(const p of [a-1,a,a+1])if(p>=0&&p<=limit)cuts.add(p);
    }
  }
  function may(x,want,n){
    if(x==='?')return true;
    const [op,a,d]=x;
    if(op==='!')return may(a,!want,n);
    if(op==='||'||op==='&&'){
      const mustBoth=(op==='&&')===want;
      return mustBoth?may(a,want,n)&&may(d,want,n):may(a,want,n)||may(d,want,n);
    }
    const truth=({'=':n===a,distinct:n!==a,'<':n<a,'<=':n<=a,'>':n>a,'>=':n>=a})[op];
    assert.equal(typeof truth,'boolean');
    return truth===want;
  }
  boundaries(term);
  const eligible=[...cuts].filter(n=>may(term,yes,n));
  if(!eligible.length||!Number.isSafeInteger(b)||b<0)return false;
  if(kind==='tail')return b>=1&&rule.length===5&&eligible.every(n=>b<=n);
  return kind==='fixed'&&rule.length===6&&Number.isSafeInteger(c)&&b<=c&&eligible.every(n=>c<n);
}

function lengthGuard(t,n,term){
  if(term==='?')return t.bool('unknown'+t.names.size);
  const [kind,a,b]=term;
  const v=x=>lengthGuard(t,n,x);
  if(kind==='!')return not(v(a));
  if(kind==='||'||kind==='&&')return op(kind==='||'?'or':'and',v(a),v(b));
  assert(['=','distinct','<','<=','>','>='].includes(kind));
  return op(kind,n,integer(a));
}

export function validRule(rule){
  if(rule[0]==='guard')return guardSafe(rule);
  const [mode,a,b,c,d]=rule;
  assert(rule.slice(1).every(Number.isSafeInteger)&&rule.slice(1).every(n=>Math.abs(n)<=limit));
  if(mode==='fixed')return rule.length===4&&a>0&&0<=b&&b<=c&&c<a;
  if(mode==='tail')return rule.length===3&&a>=b&&b>=1;
  if(mode==='loop')return rule.length===5&&a>=0&&b>0&&a+d>=0&&c>=1&&c>d&&a+c<=limit;
  if(mode==='block')return rule.length===6&&a===0&&b===rule[5]&&b>0&&c===1&&0<=d&&d<b;
  if(mode==='probe')return rule.length===2&&a>=0&&a<limit;
  if(mode==='suffix')return rule.length===2&&a>0&&a<=limit;
  return false;
}

export function boundTheory(rules,ids=rules.map((_,i)=>i)){
  const t=new Theory('index-bounds','Bounds for bracket access, loop induction and exact missing length requirements');
  const n=t.int('arrayLength'),i=t.int('position'),k=t.int('iteration');
  t.assume(between(n,0,limit),le(0,k));
  const blocks=t.int('blocks');
  t.assume(le(0,blocks));
  for(const [index,rule] of rules.entries()){
    const [kind,...rest]=rule;
    const title='Index pattern '+ids[index]+' · ';
    if(kind==='guard'){
      const [yes,term,mode,lo,hi]=rest;
      const test=lengthGuard(t,n,term),gate=yes?test:not(test);
      const interval=mode==='tail'?[gate,inRange(op('-',n,integer(lo)),n)]:
        [and(gate,between(i,integer(lo),integer(hi))),inRange(i,n)];
      t.prove(title+'the source condition implies the bracket position is in range',implies(...interval));
      continue;
    }
    const [a,b,c,d]=rest.map(integer);
    if(kind==='fixed'){
      t.prove(title+'all supplied positions fit the guaranteed length',
        implies(and(le(a,n),between(i,b,c)),inRange(i,n)));
    }else if(kind==='tail'){
      t.prove(title+'a fixed backward offset remains in range under the preceding length guarantee',
        implies(le(a,n),inRange(op('-',n,b),n)));
    }else if(kind==='loop'||kind==='block'){
      const position=add(a,op('*',b,k)),step=add(i,b);
      const shape=kind==='block'?eq(n,op('*',integer(rest[4]),blocks)):'true';
      const guard=and(eq(i,position),le(add(i,c),n),shape);
      t.prove(title+'an arbitrary loop step has an in-range index and a safe, increasing counter',
        implies(guard,and(inRange(add(i,d),n),le(a,i),lt(i,step),
          eq(step,add(a,op('*',b,add(k,1)))),le(step,9007199254740991))));
    }else if(kind==='probe'||kind==='suffix'){
      const at=kind==='probe'?a:op('-',n,a);
      const large=kind==='probe'?lt(a,n):le(a,n);
      t.prove(title+'the position is in range exactly when the missing length test holds',eq(inRange(at,n),large));
      t.cover(title+'a short input can miss',not(inRange(at,n)));
      t.cover(title+'a long input can fit',inRange(at,n));
    }else assert.fail('Unsupported index contract '+kind);
  }
  return t;
}
