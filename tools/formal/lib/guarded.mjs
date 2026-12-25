// Ordered, reviewed effects and symbolic branch execution for a complete block body.
import assert from 'node:assert/strict';
import { ts } from './source.mjs';
import { Flow, outcome } from './control.mjs';
import { and,eq } from './logic.mjs';

export function guarded(t,source,node,name,env,actions,digest,notes,options={}){
  const guards=[],holes=options.holes??[];
  function visit(n){
    if(n!==node&&ts.isFunctionLike(n))return;
    if(ts.isIfStatement(n))guards.push(n.expression);
    ts.forEachChild(n,visit);
  }
  visit(node);
  source.review('Effect order for '+name,[node],digest,[...guards,...holes]);
  const f=new Flow(t,source,node,name,env);
  const names=actions.split(' ').filter(Boolean);
  let index=0;
  function record(n,pc,item){
    const key=names[index++];
    assert(key,'Unexpected action in '+name+' '+n.getText());
    item.effect=key;f.emit(key,pc);
    return options.step?.(key,f,n,pc,item);
  }
  f.action=(n,pc,item)=>record(n,pc,item)??outcome(pc);
  f.returned=(n,pc,item)=>record(n,pc,item);
  options.configure?.(f);
  f.result=f.run('control',notes);
  assert.equal(index,names.length,'Missing action in '+name);
  const paths=f.branches.filter(r=>r.kind==='if');
  assert.equal(paths.length,guards.length,'Inconsistent branch coverage for '+name);
  return f;
}
export const occurred=(f,keys,test='true')=>and(...keys.split(' ').map(k=>eq(f.did(k),test)));
