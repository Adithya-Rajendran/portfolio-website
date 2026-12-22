// Additional satisfiability obligations for each statement and theorem antecedent.
import assert from 'node:assert/strict';
import { and } from './logic.mjs';

export function terms(source) {
  const values=[];
  let start=-1,depth=0,quoted=false;
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(quoted){
      if(c==='"'&&source[i+1]==='"'){i++;continue;}
      if(c==='"')quoted=false;
      continue;
    }
    if(c==='"')quoted=true;
    if(depth===1&&(c===' '||c===')')&&start!==-1){
      values.push(source.slice(start,i));start=-1;
    }
    if(depth===1&&c!==' '&&c!==')'&&start===-1)start=i;
    if(c==='(')depth++;
    if(c===')')depth--;
    assert(depth>=0);
  }
  assert(!quoted&&depth===0);
  return values;
}

export function premises(formula,under=[]) {
  if(!formula.startsWith('(=> ')&&!formula.startsWith('(and '))return [];
  const [kind,...args]=terms(formula);
  if(kind==='and')return args.flatMap(s=>premises(s,under));
  assert.equal(args.length,2);
  const next=[...under,args[0]];
  return [and(...next),...premises(args[1],next)];
}

export function inhabited(theories,coverage){
  for(const t of theories){
    const map=new Map(t.goals.filter(g=>g.expected==='sat').map(g=>[g.predicate,g.name]));
    const fresh=(formula,title,kind)=>{
      if(!map.has(formula)){
        t.goal(title,formula,'sat',kind);
        map.set(formula,title);
      }
      return map.get(formula);
    };
    for(const record of coverage.filter(c=>c.id===t.id)){
      for(const row of record.ledger??[]){
        row.reachedBy=fresh(row.pc,record.name+' L'+row.line+' statement path '+(map.size+1),'branch');
      }
    }
    for(const g of Array.from(t.goals)){
      if(g.kind!=='property')continue;
      assert(g.predicate.startsWith('(not '));
      const guards=[...new Set(premises(g.predicate.slice(5,-1)))];
      if(!guards.length)continue;
      g.premises=guards.map((p,i)=>fresh(p,'Premise '+(i+1)+' for '+g.name,'witness'));
    }
  }
}
