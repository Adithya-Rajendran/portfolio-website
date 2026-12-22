// Concrete evaluation of the SMT-LIB terms of a theory, for the comparison of source replays with the proved formulas.
import assert from 'node:assert/strict';

function parse(text){
  const list=text.match(/\(|\)|[^\s()]+/g);
  let i=0;
  const node=()=>{
    const token=list[i++];
    assert(token!==undefined&&token!==')','Malformed term '+text.slice(0,80));
    if(token!=='(')return token;
    const out=[];
    while(list[i]!==')'){assert(i<list.length,'Unclosed term');out.push(node());}
    i++;
    return out;
  };
  const value=node();
  assert.equal(i,list.length,'Trailing text in term');
  return value;
}

export function evaluator(theory){
  const inputs=new Map(),defined=new Map(),parsed=new Map();
  for(const line of theory.lines){
    const e=parse(line);
    if(e[0]==='declare-const')inputs.set(e[1],e[2]);
    else if(e[0]==='define-fun'){assert.deepEqual(e[2],[]);defined.set(e[1],e[4]);}
    else assert.equal(e[0],'assert');
  }
  const term=x=>{
    if(!parsed.has(x))parsed.set(x,x.startsWith('(')?parse(x):x);
    return parsed.get(x);
  };
  function evaluate(formula,values,memo=new Map()){
    const ev=x=>{
      if(typeof x==='string'){
        if(x==='true')return true;
        if(x==='false')return false;
        if(/^\d+(?:\.\d+)?$/.test(x))return Number(x);
        if(inputs.has(x)){
          assert(Object.hasOwn(values,x),'No concrete value for '+x);
          const v=values[x];
          assert.equal(typeof v,inputs.get(x)==='Bool'?'boolean':'number','Wrong sort for '+x);
          return v;
        }
        assert(defined.has(x),'Unknown symbol '+x);
        if(!memo.has(x))memo.set(x,ev(defined.get(x)));
        return memo.get(x);
      }
      const [h,...a]=x;
      switch(h){
        case 'and':return a.every(ev);
        case 'or':return a.some(ev);
        case 'not':return !ev(a[0]);
        case '=>':return !ev(a[0])||ev(a[1]);
        case 'ite':return ev(a[0])?ev(a[1]):ev(a[2]);
        case '=':{const v=a.map(ev);return v.every(y=>y===v[0]);}
        case 'distinct':{const v=a.map(ev);return new Set(v).size===v.length;}
        case '<':return ev(a[0])<ev(a[1]);
        case '<=':return ev(a[0])<=ev(a[1]);
        case '>':return ev(a[0])>ev(a[1]);
        case '>=':return ev(a[0])>=ev(a[1]);
        case '+':return a.map(ev).reduce((p,q)=>p+q);
        case '-':return a.length===1?-ev(a[0]):a.map(ev).reduce((p,q)=>p-q);
        case '*':return a.map(ev).reduce((p,q)=>p*q);
        case 'to_real':return ev(a[0]);
        default:throw new Error('Unsupported operator '+h);
      }
    };
    return ev(term(formula));
  }
  return {evaluate,inputs:[...inputs.keys()]};
}
