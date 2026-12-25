// Finite sets of possible statement completions and independent composition over every branch.
import assert from 'node:assert/strict';

const union=(...sets)=>new Set(sets.flatMap(s=>[...s]));
const omit=(s,x)=>new Set([...s].filter(item=>!x.includes(item)));
const replace=(s,x,by)=>s.has(x)?union(omit(s,x),by):s;
const then=(a,b)=>replace(a,'n',b);
const each=(op,items,min,max=min)=>assert(items.length>=min&&items.length<=max,'Unexpected operands for '+op);
const leaves={value:'vr',expression:'vr',bare:'b',throw:'r',never:'r',break:'k',continue:'c',evaluate:'nr',pass:'n'};
const words={if:'if',switch:'switch',while:'while',do:'do',for:'for','for-of':'for',forever:'for',case:'case',default:'default',never:'this.doc.error(',
  'catch-finally':'try',catch:'try',finally:'try',bare:'return',value:'return',throw:'throw',break:'break',continue:'continue',block:'{'};

export function outcomes(root,text=null){
  const counts={statements:0,decisions:0,loops:0,handlers:0,cleanup:0,closed:0,switches:0,arms:0,expressions:0};
  const issues=[];
  const total=(nodes,initial=new Set('n'))=>nodes.reduce((acc,next)=>then(acc,next),initial);
  function visit(node){
    const {op,parts=[]}=node;
    if(text!==null){
      assert(Number.isSafeInteger(node.start)&&Number.isSafeInteger(node.end)&&node.end>node.start&&node.end<=text.length);
      if(Object.hasOwn(words,op))assert(text.startsWith(words[op],node.start),'Wrong statement at '+node.start);
      let previous=node.start;
      for(const child of parts){
        assert(child.start>=previous&&child.end<=node.end,'Non-nested source ranges');
        previous=child.end;
      }
    }
    if(op==='expression')counts.expressions++;
    else if(op!=='block'&&op!=='case'&&op!=='default')counts.statements++;
    const subs=parts.map(visit);
    if(Object.hasOwn(leaves,op)){
      each(op,subs,0);return new Set(leaves[op]);
    }
    if(['case','block','default'].includes(op))return total(subs);
    if(op==='if'){
      each(op,subs,1,2);counts.decisions++;
      return union('r',subs[0],subs[1]??'n');
    }
    if(['while','for','for-of','forever','do'].includes(op)){
      each(op,subs,1);counts.loops++;
      const [body]=subs;
      const result=union('r',omit(body,'knc'));
      if(body.has('k')||op!=='forever'&&(op!=='do'||body.has('n')||body.has('c')))result.add('n');
      return result;
    }
    if(['catch','finally','catch-finally'].includes(op)){
      each(op,subs,op==='catch-finally'?3:2);
      const catches=op!=='finally',finishes=op!=='catch';
      if(catches)counts.handlers++;
      const before=catches?replace(subs[0],'r',union(subs[1],'r')):subs[0];
      if(!finishes)return before;
      counts.cleanup++;
      const cleanup=subs.at(-1);
      if(omit(cleanup,'nr').size)issues.push({start:parts.at(-1).start,exits:[...cleanup].sort().join('')});
      const result=new Set();
      for(const prior of before)for(const after of cleanup)result.add(after==='n'?prior:after);
      return result;
    }
    if(op==='switch'){
      assert(subs.length>0);
      counts.switches++;counts.arms+=subs.length;
      assert(parts.every(part=>['case','default'].includes(part.op)));
      const handles=parts.some(p=>p.op==='default')||!!node.declared?.values.every(v=>parts.some(p=>p.tag===v));
      if(node.declared){counts.closed++;assert(node.declared.values.length>0);}
      let result=new Set(handles?'r':'nr');
      for(let i=0;i<subs.length;i++)result=union(result,total(subs.slice(i)));
      return replace(result,'k','n');
    }
    assert.fail('Unknown exit node '+op);
  }
  const labels=visit(root);
  assert(!labels.has('k')&&!labels.has('c'),'A loop label escaped the body');
  const empty=labels.has('b')||labels.has('n'),value=labels.has('v');
  const category=value?(empty?'M':'V'):(empty?'D':'X');
  return {labels:[...labels].sort().join(''),category,counts,issues};
}
