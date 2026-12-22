// Strict ordered-effect translation for the website's small event and DOM handlers.
import assert from 'node:assert/strict';
import { ts } from './source.mjs';
import { Flow, outcome } from './control.mjs';

export function recordedFlow(t,source,node,name,env,plan,notes,configure){
  const f=new Flow(t,source,node,name,env);
  let index=0;
  function record(n,pc,item){
    const row=plan[index++];
    assert(row,'Unexpected '+name+' action '+n.getText());
    const [key,expected,handle]=row;
    const text=ts.isExpressionStatement(n)?n.expression.getText():n.getText();
    if(typeof expected==='string')assert.equal(text,expected,'Unreviewed '+name+' action '+key);
    else assert.equal(n,expected,'Unreviewed node in '+name+' at '+key);
    item.effect=key;f.emit(key,pc);
    return handle?.(f,n,pc,item);
  }
  f.action=(n,pc,item)=>record(n,pc,item)??outcome(pc);
  f.returned=(e,pc,item)=>record(e,pc,item);
  configure?.(f);
  f.result=f.run('control',notes);
  assert.equal(index,plan.length,'Missing action in '+name);
  return f;
}
