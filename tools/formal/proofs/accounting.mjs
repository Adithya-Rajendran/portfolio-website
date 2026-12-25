// Structural induction over the FIFO queue, step folds, callbacks and resource accounting.
import assert from 'node:assert/strict';
import { method, one, ts } from '../lib/source.mjs';
import { Flow, outcome, expression, union } from '../lib/control.mjs';
import { lower, num, flag } from '../lib/translate.mjs';
import { Theory, op, and, or, eq, not, ite, between, implies } from '../lib/logic.mjs';
import { uploadFile } from './uploads.mjs';

const add=(x,y)=>op('+',x,y), sub=(x,y)=>op('-',x,y), gt=(x,y)=>op('>',x,y), ge=(x,y)=>op('>=',x,y);
function fold(t,loop,bytes,total,additive,name) {
  assert(ts.isForOfStatement(loop)&&!loop.awaitModifier);
  assert.equal(loop.expression.getText(),'s.steps');
  const binding=loop.initializer.declarations[0].name.getText();
  const body=expression(loop.statement);
  assert(ts.isBinaryExpression(body)&&body.left.getText()==='this.bytes');
  assert.equal(body.right.getText(),binding+'.bytes');
  const symbol=body.operatorToken.getText();
  assert(['+=','-='].includes(symbol));
  const update=symbol==='+='?add:sub;
  const target=additive?add:sub;
  const prefix=t.int(name+'Prefix'), step=t.int(name+'Step');
  const init=target(bytes,0);
  t.prove('Empty '+name+' fold preserves the counter',eq(init,bytes));
  t.prove('Each '+name+' iteration advances the prefix sum invariant',
    implies(and(ge(prefix,0),gt(step,0),op('<=',add(prefix,step),total)),
      eq(update(target(bytes,prefix),step),target(bytes,add(prefix,step)))));
  t.cover('A nonempty '+name+' fold can execute',and(ge(prefix,0),gt(step,0),op('<=',add(prefix,step),total)));
  return update(bytes,total);
}

function lifecycle(source,tree) {
  const t=new Theory('queue-api','Enqueue, entire-list clear and byte counter conservation');
  const item=one(tree,ts.isClassDeclaration,'UploadQueue');
  assert.deepEqual(item.members.filter(ts.isPropertyDeclaration).map(m=>[m.name.getText(),m.initializer.getText()]),
    [['budget','Infinity'],['list','[]'],['bytes','0']]);
  const bytes=t.int('waiting'), length=t.int('queueSize'), total=t.int('addedBytes'), j=t.int('itemIndex');
  t.assume(ge(bytes,0),ge(length,0),ge(total,0),implies(eq(length,0),eq(bytes,0)));
  const size=method(tree,'size'), waiting=method(tree,'waitingBytes'), insert=method(tree,'add'), clear=method(tree,'clear');
  const read=(method,values)=>{
    const [ret]=method.body.statements;
    assert.equal(method.body.statements.length,1);
    assert(ts.isReturnStatement(ret));
    return lower(ret.expression,values).code;
  };
  const env={'this.list.length':num(length),'this.bytes':num(bytes)};
  const [push,sum]=insert.body.statements;
  assert.equal(insert.body.statements.length,2);
  assert.equal(push.getText(),'this.list.push(s);');
  const appended=fold(t,sum,bytes,total,true,'enqueue');
  const [reset,drop]=clear.body.statements;
  assert.equal(clear.body.statements.length,2);
  assert.equal(reset.getText(),'this.bytes = 0;');
  assert(ts.isForOfStatement(drop)&&!drop.awaitModifier);
  assert.equal(drop.expression.getText(),'this.list.splice(0)');
  assert.equal(drop.initializer.getText(),'const s');
  assert.equal(drop.statement.getText(),'s.drop();');
  t.prove('Queue accessors report exactly the current length and byte counter',
    and(eq(read(size,env),length),eq(read(waiting,env),bytes)));
  t.prove('Adding a stage preserves the old bytes and adds precisely the new step total',
    and(eq(appended,add(bytes,total)),ge(appended,bytes)));
  const resetTo=lower(reset.expression.right,{}).code;
  const start=lower(drop.expression.arguments[0],{}).code;
  const remaining=ite(op('<=',start,length),start,length);
  t.prove('Clearing resets the byte counter and removes the entire queue',and(eq(resetTo,0),eq(remaining,0)));
  t.prove('Every previously queued stage is included in the disposal traversal',
    implies(between(j,0,sub(length,1)),between(j,start,sub(length,1))));
  for (const fn of [size,waiting,insert,clear])
    source.account(t,fn,'UploadQueue.'+fn.name.getText(),'body',{notes:'Uses the FIFO array contracts, exact counter arithmetic and ordinary callbacks. The add loop uses induction over arbitrary positive step sizes.'});
  return t;
}

function pumping(source,tree) {
  const node=method(tree,'pump');
  const t=new Theory('queue-step','FIFO pump invariant and termination on success, death and exceptions');
  const n=t.int('stages'), k=t.int('headSteps'), tailSteps=t.int('tailSteps');
  const b=t.int('bytesInStep'), rest=t.int('remainingHeadBytes'), tail=t.int('tailBytes');
  const budget=t.int('budget'), spent=t.int('spent'), dead=t.bool('dead'), error=t.bool('runThrows');
  const has=gt(k,0), more=gt(k,1);
  t.assume(ge(n,0),ge(k,0),ge(tailSteps,0),ge(rest,0),ge(tail,0),gt(b,0),gt(budget,0),ge(spent,0),
    implies(eq(n,0),eq(k,0)),implies(op('<=',n,1),eq(tailSteps,0)),
    eq(eq(tail,0),eq(tailSteps,0)),eq(eq(rest,0),not(more)),ge(tail,tailSteps),ge(rest,sub(k,1)));
  const head=t.int('headBytes',ite(has,add(b,rest),0));
  const total=t.int('waiting',add(head,tail)), left=t.int('available',sub(budget,spent));
  const rank=t.int('initialRank',add(n,add(k,tailSteps)));
  const f=new Flow(t,source,node,'UploadQueue.pump',{
    'this.list.length':num(n),'s.steps.length':num(k),'this.bytes':num(total),'this.budget':num(budget),
    'step.bytes':num(b),'s.dead()':flag(dead),left:num(left),step:flag(has),
  });
  let loop,summary=null;
  f.action=(stmt,pc,item)=>{
    const mark=(name,data={})=>{item.effect=name;f.emit(name,pc,data);};
    if(ts.isWhileStatement(stmt)) {
      assert(!loop);
      const [enter,exit]=f.condition(pc,f.test(stmt.expression),stmt,'loop test');
      const body=f.walk(stmt.statement,enter);
      assert.equal(body.ret,'false');
      loop={enter,exit,advance:union(body.next,body.skip),stop:body.stop};
      item.effect='induction over iterations';
      return outcome(union(exit,body.stop,body.next,body.skip),'false',body.fail);
    }
    if(ts.isForOfStatement(stmt)) {
      const name=stmt.initializer.declarations[0].name.getText();
      const whole=name==='step';
      assert(whole||name==='rest');
      summary=fold(t,stmt,f.get('this.bytes'),whole?head:rest,false,whole?'deadStage':'exception');
      item.effect='inductive removal of '+name+' bytes';
      const result=f.walk(stmt.statement,pc);
      summary=null;
      return result;
    }
    if(ts.isVariableStatement(stmt)){
      const code=stmt.getText();
      assert(['let left = this.budget;','const s = this.list[0];','const step = s.steps[0];'].includes(code));
      item.effect=code;
      if(code.startsWith('let left')) t.prove('The initial frame has its full budget',implies(eq(spent,0),eq(left,budget)));
      return outcome(pc);
    }
    const expr=expression(stmt);
    if(ts.isBinaryExpression(expr)){
      const key=expr.left.getText();
      assert(['this.bytes','left'].includes(key));
      assert.equal(expr.operatorToken.getText(),'-=');
      const after=summary??sub(f.get(key),f.read(expr.right).code);
      f.set(key,num(after),pc);mark('debit '+key);
      return outcome(pc);
    }
    assert(ts.isCallExpression(expr));
    const name=expr.expression.getText();
    if(name==='this.list.shift'||name==='s.steps.shift') {
      const key=name==='this.list.shift'?'this.list.length':'s.steps.length';
      f.set(key,num(sub(f.get(key),1)),pc);
    } else assert(['s.done','s.drop','step.run'].includes(name));
    mark(name,{bytes:f.get('this.bytes'),length:f.get('this.list.length'),args:expr.arguments.length});
    if(name==='step.run')return f.mayThrow(stmt,pc,error,'step exception');
    return outcome(pc);
  };
  f.run('control','Induction over any finite queue. The loop transfer starts at an arbitrary reachable byte balance. Each for-of is a separately proved sum fold. Only run may throw. Callbacks cannot reenter or edit the queue.');
  const enabled=and(gt(n,0),gt(left,0)), eligible=and(enabled,not(dead));
  const block=and(eligible,has,gt(b,left),gt(spent,0)), execute=and(eligible,has,not(block));
  const skip=and(enabled,dead), thrown=and(execute,error);
  const done=and(eligible,not(block),not(thrown),op('<=',k,1));
  const remove=or(skip,thrown,done);
  const afterBytes=f.get('this.bytes'), afterN=f.get('this.list.length');
  const afterK=ite(f.did('this.list.shift'),0,f.get('s.steps.length'));
  const afterRank=add(afterN,add(afterK,tailSteps));
  const expectedBytes=ite(remove,tail,ite(execute,sub(total,b),total));
  t.prove('The loop stops when empty or spent and defers an oversized later step',
    and(eq(loop.enter,enabled),eq(loop.stop,block),eq(loop.advance,and(enabled,not(block)))));
  t.prove('A live eligible step is removed once, charged once and run once',
    and(eq(f.did('step.run'),execute),eq(f.did('s.steps.shift'),execute),eq(f.get('left'),ite(execute,sub(left,b),left))));
  t.prove('A dead stage is dropped without execution, and a thrown step drops its remainder',
    and(eq(f.did('s.drop'),or(skip,thrown)),f.once('s.drop'),...f.calls('s.drop').map(e=>eq(e.pc,e.data.args?thrown:skip))));
  t.prove('Only a completed live stage receives done and no stage gets both callbacks',
    and(eq(f.did('s.done'),done),not(and(f.did('s.done'),f.did('s.drop')))));
  t.prove('The head leaves precisely on death, an exception or normal completion',
    and(f.once('this.list.shift'),eq(f.did('this.list.shift'),remove),eq(afterN,ite(remove,sub(n,1),n))));
  t.prove('The counter always equals the exact unprocessed byte total and stays nonnegative',
    and(eq(afterBytes,expectedBytes),ge(afterBytes,0),implies(eq(afterN,0),eq(afterBytes,0))));
  t.prove('Blocked or exhausted iterations leave queue state intact',
    implies(not(loop.advance),and(eq(afterBytes,total),eq(afterN,n),eq(afterK,k),eq(f.get('left'),left))));
  t.prove('Remaining stages plus remaining steps strictly decrease on every continued iteration',
    implies(loop.advance,and(ge(afterRank,0),op('<',afterRank,rank))));
  t.cover('An exception can remove several unfinished steps while preserving another stage',
    and(thrown,gt(n,1),gt(k,2),gt(tail,0)));
  return t;
}

export function accounting(source) {
  const tree=source.tree(uploadFile);
  return [lifecycle(source,tree),pumping(source,tree)];
}
