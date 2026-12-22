// Symbolic result rules over arbitrary tags, each with a fixed bound from the policy.
import assert from 'node:assert/strict';
import { Theory, and, or, eq, ite, implies, between } from './logic.mjs';
import { NIL,BIG,STR,REFERENCE,TRUTH,members,valid,display } from './result-tags.mjs';

function has(mask,x){
  const runs=[];
  for(const tag of members(valid(mask))){
    const r=runs.at(-1);
    if(r&&r[1]+1===tag)r[1]=tag;
    else runs.push([tag,tag]);
  }
  return or(...runs.map(([a,b])=>a===b?eq(x,a):between(x,a,b)));
}

const batch=12;
export const blockId=i=>'results-'+(Math.floor(i/batch)+1);
export const resultGoal=(i,mask)=>'Result rule '+(i+1)+' stays within '+display(mask);

function translate(t,rule,i){
  const [root,mask]=rule;
  let k=0;
  const fresh=()=>'r'+(i+1)+'_'+(++k);
  const coin=()=>t.bool(fresh());
  const within=[];
  const choice=m=>{
    const values=members(m);
    if(values.length===1)return String(values[0]);
    const x=t.int(fresh());
    t.assume(has(m,x));
    return x;
  };
  const truth=x=>has(TRUTH,x);
  const pick=id=>ite(coin(),id,id+1);
  function leaf(term,binding){
    if(typeof term==='number')return choice(valid(term));
    if(term==='x'){assert(binding);return binding;}
    const [op,a,b,c]=term;
    const left=leaf(a,binding),right=()=>leaf(b,binding);
    let result;
    switch(op){
      case 'where':{
        for(const [expect,condition] of b)within.push(has(expect,leaf(condition,left)));
        return left;
      }
      case 'not':result=ite(truth(left),2,3);break;
      case 'has':result=ite(has(b,left),3,2);break;
      case 'if':result=ite(truth(left),right(),leaf(c,binding));break;
      case '&&':result=ite(truth(left),right(),left);break;
      case '||':result=ite(truth(left),left,right());break;
      case '??':result=ite(has(NIL,left),right(),left);break;
      case 'opt':result=ite(coin(),0,left);break;
      case 'unary':result=ite(and(has(BIG|REFERENCE,left),coin()),pick(8),pick(4));break;
      case 'math':case '+':{
        const r=right();
        const big=and(coin(),has(BIG|REFERENCE,left),has(BIG|REFERENCE,r));
        result=ite(big,pick(8),pick(4));
        if(op==='+'){
          const text=or(has(STR|REFERENCE,left),has(STR|REFERENCE,r));
          result=ite(and(coin(),text),pick(6),result);
        }
        break;
      }
      default:throw Error('Unsupported result operator '+op);
    }
    return t.int(fresh(),result);
  }
  const out=leaf(root);
  const bound=has(mask,out);
  t.prove(resultGoal(i,mask),within.length?implies(and(...within),bound):bound);
}

export function resultTheories(rules,numbers=rules.map((_,i)=>i)){
  const data=new Map();
  rules.forEach((rule,index)=>{
    const n=numbers[index],id=blockId(n);
    if(!data.has(id))data.set(id,new Theory(id,'Return values under arbitrary operands, starting at rule '+(n+1)));
    translate(data.get(id),rule,n);
  });
  return [...data.values()];
}
