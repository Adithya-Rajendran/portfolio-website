// Fetch retries, balanced transfer accounting and rejection after room disposal.
import assert from 'node:assert/strict';
import { method, ts, local, call } from '../lib/source.mjs';
import { Flow, outcome, expression } from '../lib/control.mjs';
import { Theory, and, not, eq, op, between, implies } from '../lib/logic.mjs';
import { flag, num } from '../lib/translate.mjs';
import { textureFile } from './layout.mjs';

export function retries(source) {
  const tree=source.tree(textureFile), fetch=method(tree,'fetchUrl');
  const t=new Theory('retries','Texture fetch retries and transfer accounting');
  const tries=t.int('tries'),gone=t.int('disposalStage'),stream=t.bool('streaming'),paused=t.bool('suspended');
  const reject=t.bool('fetchRejected'),ok=t.bool('httpOK'),corrupt=t.bool('bodyRejected');
  t.assume(between(tries,0,3),between(gone,0,3));
  const initial=eq(gone,0),afterPause=op('<=',gone,1),later=op('<=',gone,2);
  const f=new Flow(t,source,fetch,'fetchUrl',{
    'this.disposed':flag(initial),'this.streaming':flag(stream),'this.suspended()':flag(paused),tries:num(tries),'r.ok':flag(ok),
  });
  let repeat;
  f.thrown=(e,pc,item)=>{
    assert(ts.isNewExpression(e)||e.getText()==='e');
    item.effect='throw';f.emit('throw',pc);
  };
  f.returned=(e,pc,item)=>{
    assert.equal(e.getText(),'buf');item.effect='return buffer';f.emit('buffer',pc);
  };
  f.action=(node,pc,item)=>{
    const mark=(name)=>{item.effect=name;f.emit(name,pc);};
    if(ts.isForStatement(node)) {
      assert.equal(node.initializer.getText(),'let tries = 0');
      assert(!node.condition);assert.equal(node.incrementor.getText(),'tries++');
      const body=f.walk(node.statement,pc);
      repeat=body.next;
      item.effect='inductive retry step';
      return body;
    }
    if(ts.isVariableStatement(node)){
      const [decl]=node.declarationList.declarations,name=decl.name.getText();
      const text=decl.initializer.getText();
      assert.equal(node.declarationList.declarations.length,1);
      if(name==='read')assert.equal(text,'this.streaming ? null : this.progress.download(size)');
      else if (name==='r'){
        assert.equal(text,"await fetch(url, { signal: this.abort.signal, priority: this.streaming ? 'low' : 'auto' })");
        mark('fetch');f.set('this.disposed',flag(later),pc);
        return f.mayThrow(node,pc,reject,'request rejection');
      } else if(name==='buf'){
        assert.equal(text,'read ? await read(r) : await r.arrayBuffer()');
        mark('body');return f.mayThrow(node,pc,corrupt,'body rejection');
      } else assert.deepEqual([name,text],[name,({start:'performance.now()',bytes:'0',origin:"'unknown'"})[name]]);
      mark(name);return outcome(pc);
    }
    const e=expression(node);
    if(ts.isAwaitExpression(e)){
      if(ts.isCallExpression(e.expression)){
        assert.equal(e.getText(),'await this.pause()');
        f.set('this.disposed',flag(afterPause),pc);mark('pause');
      }else{
        assert(ts.isNewExpression(e.expression));
        assert.equal(call(e,'setTimeout').getText(),'setTimeout(resume, 500 * 2 ** tries)');
        assert.equal(call(e,'this.abort.signal.addEventListener').getText(),"this.abort.signal.addEventListener('abort', resume)");
        mark('backoff');
      }
    } else if(ts.isCallExpression(e)){
      assert(['this.policy.begin(start)','this.policy.end(bytes, performance.now(), origin)'].includes(e.getText()));
      mark(e.expression.getText());
    }else{
      assert(['bytes = buf.byteLength','origin = transferOrigin(r.url, bytes, start)'].includes(e.getText()));
      mark(e.left.getText()+' written');
    }
    return outcome(pc);
  };
  const result=f.run('control','One iteration with a decreasing remaining-attempt count. External fetch and body promises can reject. Pause and retry timers settle. Synchronous policy and origin callbacks do not throw.');
  const delayed=and(not(initial),stream,paused);
  const request=and(not(initial),not(and(delayed,afterPause)));
  const got=and(request,not(reject),ok),success=and(got,not(corrupt),not(later));
  const mayRetry=and(request,not(success),not(later),op('<',tries,3));
  t.prove('A suspended live stream waits and rechecks disposal before starting',
    and(eq(f.did('pause'),delayed),eq(f.did('fetch'),request)));
  t.prove('Every started fetch balances one begin with one end across every exception edge',
    and(eq(f.did('this.policy.begin'),request),eq(f.did('this.policy.end'),request),
      f.once('this.policy.begin'),f.once('this.policy.end')));
  t.prove('A buffer is returned only after HTTP success, complete body and a live room',
    and(eq(f.did('body'),got),eq(f.did('buffer'),success),eq(result.ret,success),eq(f.did('bytes written'),success)));
  t.prove('Only a failed live attempt before the fourth try schedules a retry',
    and(eq(f.did('backoff'),mayRetry),eq(repeat,mayRetry),eq(result.fail,and(not(success),not(mayRetry)))));
  t.prove('Every retry advances to a valid attempt and decreases remaining retries',
    implies(repeat,and(between(op('+',tries,1),1,3),op('<',op('-',3,op('+',tries,1)),op('-',3,tries)))));
  t.cover('An initial failure can retry',and(eq(tries,0),reject,repeat));
  t.cover('A fourth failure reaches the caller',and(eq(tries,3),request,reject,result.fail));
  const resume=local(fetch,'resume').initializer;
  assert.equal(resume.body.getText(),"{ clearTimeout(timer); this.abort.signal.removeEventListener('abort', resume); ok(); }");
  source.account(t,resume,'resume retry','shape',{notes:'Checks timer cancellation, removal of the abort listener and promise resolution.'});
  return t;
}
