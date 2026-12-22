// Disjoint JavaScript result classes and finite transfer functions for normal evaluations.
import assert from 'node:assert/strict';

export const UNDEF=1,NULL=2,FALSE=4,TRUE=8,BOOL=FALSE|TRUE,NUM=48,STR=192,BIG=768,SYM=1024,OBJ=2048,FN=4096;
export const ANY=8191,NIL=UNDEF|NULL,FALSEY=NIL|FALSE|16|64|256,TRUTH=ANY^FALSEY;
export const NUMERIC=NUM|BIG,REFERENCE=OBJ|FN;
export const names=['undefined','null','false','true','0 or NaN','nonzero number','empty string','nonempty string','0n','nonzero bigint','symbol','object','function'];
export const tags=Array.from({length:13},(_,i)=>i);
export const valid=x=>{assert(Number.isInteger(x)&&x>0&&x<=ANY,'Invalid result class '+x);return x;};
export const includes=(mask,id)=>!!(mask&(1<<id));
export const subset=(a,b)=>(a&b)===a;
export const modes=['local','linked','conditional'];
export const members=mask=>tags.filter(t=>includes(mask,t));
export function display(mask){
  if(mask===ANY)return 'Any value';
  if(!mask)return 'No normal return';
  if(mask===ANY-NIL)return 'Any non-nullish value';
  if(mask===FALSEY)return 'Any falsy value';
  if(mask===TRUTH)return 'Any truthy value';
  const items=[];
  for(const [group,label] of [[BOOL,'boolean'],[NUM,'number'],[STR,'string'],[BIG,'bigint'],[REFERENCE,'object or function']]){
    if((mask&group)===group){items.push(label);mask^=group;}
  }
  return [...items,...members(mask).map(i=>names[i])].join(' · ');
}

export function transfer(term,x=ANY){
  if(typeof term==='number')return valid(term);
  if(term==='x')return x;
  const [op,a,b,c]=term,read=t=>transfer(t,x);
  if(op==='where'){
    const candidates=read(a);
    let allowed=0;
    for(const i of members(candidates)){
      const value=1<<i;
      if(b.every(([expect,condition])=>transfer(condition,value)&expect))allowed|=value;
    }
    return allowed;
  }
  const lo=read(a);
  const choose=(yes,no)=>((lo&TRUTH)?yes:0)|((lo&FALSEY)?no:0);
  switch(op){
    case 'not':return choose(FALSE,TRUE);
    case 'has':return ((lo&b)?TRUE:0)|((lo&~b)?FALSE:0);
    case 'if':return choose(read(b),read(c));
    case '&&':return choose(read(b),lo&FALSEY);
    case '||':return choose(lo&TRUTH,read(b));
    case '??':return (lo&~NIL)|((lo&NIL)?read(b):0);
    case 'opt':return UNDEF|lo;
    case '+':case 'math':{
      const hi=read(b);
      const big=(lo&(BIG|REFERENCE))&&(hi&(BIG|REFERENCE));
      const text=op==='+'&&((lo|hi)&(STR|REFERENCE));
      return NUM|(big?BIG:0)|(text?STR:0);
    }
    case 'unary':return (lo&(BIG|REFERENCE))?NUMERIC:NUM;
    default:throw Error('Unknown result rule '+op);
  }
}

export function pattern(term,mode,values){
  if(typeof term==='number'||term==='x')return term;
  const [op,a,b]=term;
  const visit=t=>pattern(t,mode,values);
  switch(op){
    case 'read':return mode===2?a:ANY;
    case 'call':return mode===0?ANY:b?OBJ:values.get(a)||ANY;
    case 'binding':return visit(a);
    case 'where':{
      const target=visit(a);
      const p=['where',target,b.map(([expect,test])=>[expect,visit(test)])];
      assert(transfer(p),'Uninhabited stable guard');
      return p;
    }
    case 'has':return ['has',visit(a),b];
    default:return [op,...term.slice(1).map(visit)];
  }
}
