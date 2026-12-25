// Independent finite and symbolic evaluations of null guards, optional chains and receiver expressions.
import assert from 'node:assert/strict';
import { Theory, and, or, not, eq, op, ite, implies, between } from './logic.mjs';

const domain=[0,1,2,3];
const absent=x=>x===0||x===1||x===4;
const actual=x=>x===4?1:x;
const unique=xs=>[...new Set(xs)];
function possible(term,x){
  if(term==='x')return [x];
  if(term==='?')return domain;
  if(term==='p')return [2,3];
  if(Number.isInteger(term)){assert(domain.includes(term));return [term];}
  assert(Array.isArray(term));
  const [op,a,b,c]=term;
  const read=t=>possible(t,x);
  return unique(read(a).flatMap(v=>{
    switch(op){
      case 'end':return [actual(v)];
      case 'optional':return absent(v)?[4]:domain;
      case 'continue':return v===4?[4]:domain;
      case 'test':{
        assert.match(b,/^[01?]{4}$/);
        const result=b[actual(v)];
        return result==='?'?[2,3]:[result==='1'?3:2];
      }
      case '!':return [v===3?2:3];
      case '??':return absent(v)?read(b):[v];
      case '||':return v===3?[3]:read(b);
      case '&&':return v===3?read(b):[actual(v)];
      case 'if':return read(v===3?b:c);
      default:throw Error('Unexpected receiver operation '+op);
    }
  }));
}
const accept=(mode,x)=>({true:x===3,false:x!==3,nil:absent(x),present:!absent(x)})[mode];
export function reachable(rule){
  const [mode,expr,conditions]=rule;
  assert([0,1,2].includes(mode));
  const rows=[];
  for(const x of domain){
    if(conditions.every(([test,gate])=>possible(gate,x).some(v=>accept(test,v)))){
      for(const v of possible(expr,x)){
        if(mode===1&&absent(v)||mode===2&&v===4)continue;
        rows.push([x,actual(v)]);
      }
    }
  }
  return rows;
}
export function safeRule(rule){
  const rows=reachable(rule);
  return rows.length>0&&rows.every(([,v])=>!absent(v));
}

export function receiverTheory(rules,ordinals=rules.map((_,i)=>i)) {
  const t=new Theory('receiver-guards','Short-circuiting and absence of nullish receivers at source-guarded operations');
  const low=v=>op('<',v,2),truth=v=>eq(v,3),nil=v=>or(low(v),eq(v,4));
  const x=t.int('subject');
  t.assume(between(x,0,3));
  let counter=0;
  function choice(){
    const k=t.int('observation'+(++counter));
    t.assume(between(k,0,3));
    return k;
  }
  function scalar(value){
    if(value==='x')return x;
    if(value==='?')return choice();
    if(value==='p')return ite(t.bool('present'+(++counter)),3,2);
    if(Number.isInteger(value))return String(value);
    const [k,a,b,c]=value,A=scalar(a);
    const plain=ite(eq(A,4),1,A);
    let body;
    switch(k){
      case 'end':body=plain;break;
      case 'optional':body=ite(nil(A),4,choice());break;
      case 'continue':body=ite(eq(A,4),4,choice());break;
      case 'test':{
        const uncertain=ite(t.bool('test'+(++counter)),3,2);
        body=[...b].reduceRight((rest,answer,i)=>ite(eq(plain,i),answer==='?'?uncertain:answer==='1'?3:2,rest),2);
        break;
      }
      case '!':body=ite(truth(A),2,3);break;
      case '??':body=ite(nil(A),scalar(b),A);break;
      case '||':body=ite(truth(A),A,scalar(b));break;
      case '&&':body=ite(truth(A),scalar(b),plain);break;
      case 'if':body=ite(truth(A),scalar(b),scalar(c));break;
      default:throw Error('Unknown operator '+k);
    }
    return t.int('result'+(++counter),body);
  }
  const labels={true:truth,false:v=>not(truth(v)),present:v=>not(nil(v)),nil};
  const chain=t.int('chain');
  t.assume(between(chain,0,4));
  const step=t.int('step',ite(nil(chain),4,choice())),later=t.int('later',ite(eq(step,4),4,choice()));
  t.prove('Every absent optional base short-circuits the current link and any unbroken suffix, including argument evaluation',
    and(implies(or(eq(chain,0),eq(chain,1),eq(chain,4)),and(eq(step,4),eq(later,4))),
      implies(between(chain,2,3),and(between(step,0,3),between(later,0,3)))));
  t.prove('Parentheses end an optional chain. The skipped value becomes undefined and all other values are preserved',
    and(implies(eq(chain,4),eq(ite(eq(chain,4),1,chain),1)),implies(not(eq(chain,4)),eq(ite(eq(chain,4),1,chain),chain))));
  for(const [j,[mode,base,gates]] of rules.entries()){
    const i=ordinals[j];
    const pc=and(...gates.map(([kind,term])=>labels[kind](scalar(term))));
    const receiver=scalar(base);
    const enabled=t.bool('access'+i,and(pc,mode===1?not(nil(receiver)):mode===2?not(eq(receiver,4)):'true'));
    t.prove('Receiver pattern '+i+' has a present base whenever the operation executes',
      implies(enabled,between(receiver,2,3)));
  }
  return t;
}
