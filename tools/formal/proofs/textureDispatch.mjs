// Texture dispatch and ownership accounting across pending uploads and promise completion.
import assert from 'node:assert/strict';
import { method, ts, one, local, call } from '../lib/source.mjs';
import { Theory, and, or, not, eq, op, implies, ite, between } from '../lib/logic.mjs';
import { Flow, assignment, expression, outcome } from '../lib/control.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { textureFile } from './layout.mjs';
import { gate, policy, size, positive } from './textureLife.mjs';

const plus=(a,b)=>op('+',a,b),minus=(a,b)=>op('-',a,b);
function increment(f,n,pc,key,up){
  const e=expression(n);
  assert(ts.isPostfixUnaryExpression(e));
  assert.equal(e.operand.getText(),key);
  const change=e.operator===ts.SyntaxKind.PlusPlusToken?1:-1;
  assert.equal(change,up);
  f.set(key,num((up===1?plus:minus)(f.get(key),1)),pc);
}

function step(source,tree){
  const t=new Theory('texture-dispatch','Transfer limits, queue priority and dispatch progress');
  const view=gate(tree,t),settings=policy(t),compact=t.bool('compact'),bytes=t.int('waitingBytes'),count=size(t,'staged');
  t.assume(between(bytes,0,Number.MAX_SAFE_INTEGER));
  const can=method(tree,'canStage');
  assert.equal(can.body.statements.length,1);assert(ts.isReturnStatement(can.body.statements[0]));
  const stage=t.bool('canStage',predicate(can.body.statements[0].expression,{'this.compact':flag(compact),
    'this.staged.waitingBytes':num(bytes),'this.staged.size':num(count)}));
  source.account(t,can,'canStage','body',{notes:'Finite nonnegative integer byte and stage counts measured before dispatch. A later individual upload may exceed the admission threshold.'});
  const cap=ite(compact,3145728,12582912),fits=and(op('<',bytes,cap),op('<=',count,7));
  t.prove('Stage admission requires fewer than eight items and strictly less than 3 or 12 MiB',eq(stage,fits));
  t.cover('One remaining byte and one remaining slot allow dispatch',and(eq(bytes,minus(cap,1)),eq(count,7),stage));
  const next=method(tree,'next'),jobs=size(t,'running'),uploads=size(t,'awaiting'),parallel=t.int('parallel');
  const later=size(t,'later'),refine=size(t,'refinements'),front=t.int('firstDetail'),dead=t.bool('dead');
  t.assume(between(parallel,1,2),between(uploads,0,jobs),between(front,0,2));
  const useRefine=and(positive(refine),or(eq(front,0),eq(later,0))),available=or(positive(refine),positive(later));
  const useLater=and(positive(later),not(useRefine));
  const decl=local(next,'job');
  assert(ts.isConditionalExpression(decl.initializer));
  const expr=decl.initializer;
  assert.equal(expr.whenTrue.getText(),'this.refinements.shift()');
  assert.equal(expr.whenFalse.getText(),'this.later.shift() ?? this.refinements.shift()');
  const takesBase=predicate(expr.condition,{'this.refinements[0]?.detail':num(ite(positive(refine),front,'(- 1)'))});
  const takesRefine=t.bool('dequeueRefinement',and(positive(refine),or(takesBase,eq(later,0))));
  const takesLater=t.bool('dequeueDeferred',and(positive(later),not(takesBase)));
  const present=or(takesRefine,takesLater);
  const f=new Flow(t,source,next,'nextTexture',{
    ...view.inputs,...settings.inputs,'this.running':num(jobs),'this.awaitingUpload':num(uploads),'this.policy.parallel':num(parallel),
    'this.canStage()':flag(stage),job:flag(present),'job.entry.dead':flag(dead),"'stream' in job":flag(takesRefine),
    'job.stream.busy':flag(false),
  });
  let test,body;
  const finallyWork=one(next,ts.isArrowFunction,'job finalizer');
  f.action=(n,pc,row)=>{
    const mark=k=>{row.effect=k;f.emit(k,pc);};
    if(ts.isWhileStatement(n)){
      const [go,done]=f.condition(pc,f.test(n.expression),n,'one arbitrary dispatch iteration');
      test={go,done};body=f.walk(n.statement,go);
      row.effect='one dispatch iteration';
      return outcome(pc);
    }
    if(ts.isVariableStatement(n)){
      const ds=n.declarationList.declarations;
      assert.equal(ds.length,1);
      if(ds[0]===decl){mark('dequeue');}
      else{
        assert.equal(ds[0].name.getText(),'work');
        const choice=ds[0].initializer;assert(ts.isConditionalExpression(choice));
        assert.equal(choice.whenTrue.getText(),'this.refine(job)');assert.equal(choice.whenFalse.getText(),'this.work(job)');
        const [refining,ordinary]=f.condition(pc,f.test(choice.condition),n,'work type');
        f.emit('refine',refining);f.emit('ordinary',ordinary);mark('start');
      }
      return outcome(pc);
    }
    const e=expression(n);
    if(ts.isCallExpression(e)){
      assert.equal(e.getText(),'this.plan()');mark('plan');
    }else if(ts.isPostfixUnaryExpression(e)){
      increment(f,n,pc,'this.running',1);mark('acquire');
    }else if(ts.isBinaryExpression(e)){
      const [k,v]=assignment(e);assert.equal(k,'job.stream.busy');f.set(k,f.read(v),pc);mark('lock');
    }else{
      assert(ts.isVoidExpression(e)&&ts.isCallExpression(e.expression));const x=e.expression;
      assert.equal(x.expression.getText(),'work.finally');assert.deepEqual([...x.arguments],[finallyWork]);mark('register completion');
    }
    return outcome(pc);
  };
  f.run('control','An arbitrary synchronous loop iteration after any policy refresh. Queue heads are dense and detail values are in 0…2. No callback changes queue lengths during selection. Async job starts and registration return normally. Completion is verified separately.');
  const active=minus(jobs,uploads),go=and(view.active,op('<',active,parallel),fits),selected=and(go,available);
  const start=and(selected,not(dead)),startingDetail=and(start,useRefine);
  t.prove('Only live visible dispatchers refresh stale policy and consider another transfer',
    and(eq(f.did('plan'),and(view.active,settings.outdated)),eq(test.go,go),eq(f.did('dequeue'),go)));
  t.prove('Base refinements have priority, then deferred jobs, then higher refinements',
    and(eq(takesRefine,useRefine),eq(takesLater,useLater),eq(present,available),not(and(takesRefine,takesLater))));
  t.prove('An empty selection breaks and a dead selection skips without a new transfer',
    and(eq(body.stop,and(go,not(available))),eq(body.skip,and(selected,dead)),eq(body.next,start),
      not(or(body.fail,body.ret)),eq(f.did('start'),start),eq(f.did('acquire'),start),eq(f.did('register completion'),start)));
  t.prove('A live refinement locks its stream, and an ordinary job never takes that lock',
    and(eq(f.get('job.stream.busy'),startingDetail),eq(f.did('refine'),startingDetail),eq(f.did('ordinary'),and(start,useLater))));
  const after=f.get('this.running');
  t.prove('One launch increases active downloads by exactly one within the policy limit. A lower limit cannot force another launch',
    and(eq(after,plus(jobs,ite(start,1,0))),implies(start,between(minus(after,uploads),1,parallel)),
      implies(op('>=',active,parallel),not(start))));
  const before=plus(later,refine),left=minus(later,ite(and(go,takesLater),1,0)),remaining=minus(refine,ite(and(go,takesRefine),1,0));
  t.prove('Even a dead job shortens the combined queue by one on every continuing iteration',
    implies(or(body.next,body.skip),and(between(left,0,later),between(remaining,0,refine),
      eq(plus(left,remaining),minus(before,1)),op('<',plus(left,remaining),before))));
  t.cover('A pending upload can free the only transfer slot for a base refinement',
    and(eq(parallel,1),eq(jobs,1),eq(uploads,1),positive(later),eq(front,0),f.did('refine')));
  return t;
}

function completion(source,tree){
  const t=new Theory('texture-completion','Balancing texture jobs and upload waits');
  const running=size(t,'running'),pending=size(t,'pending'),disposed=t.bool('disposed'),refinement=t.bool('refinement');
  t.assume(positive(running),op('<',pending,running));
  const node=one(method(tree,'next'),ts.isArrowFunction,'job finalizer');
  const f=new Flow(t,source,node,'finishTextureJob',{'this.running':num(running),"'stream' in job":flag(refinement),
    'job.stream.busy':flag(true),'this.disposed':flag(disposed)});
  f.action=(n,pc,row)=>{
    const e=expression(n);row.effect=e.getText();
    if(ts.isPostfixUnaryExpression(e))increment(f,n,pc,'this.running',-1);
    else if(ts.isBinaryExpression(e)){
      const [k,v]=assignment(e);assert.equal(k,'job.stream.busy');f.set(k,f.read(v),pc);f.emit('unlock',pc);
    }else{
      assert(['this.plan()','this.next()'].includes(e.getText()));f.emit(e.getText(),pc,{running:f.get('this.running'),busy:f.get('job.stream.busy')});
    }
    return outcome(pc);
  };
  f.run('control','A native finally callback runs once, after any associated upload wait has unregistered. The completed job owns a running slot. Subsequent plan and next calls are separate transitions.');
  t.prove('All fulfilled and rejected jobs release one running slot without touching another upload reservation',
    and(eq(f.get('this.running'),minus(running,1)),between(pending,0,f.get('this.running'))));
  t.prove('Job completion unlocks only its own refinement even after disposal',
    and(eq(f.did('unlock'),refinement),implies(refinement,not(f.get('job.stream.busy')))));
  assert.deepEqual(f.effects.map(e=>e.name),['unlock','this.plan()','this.next()']);
  t.prove('Only live jobs replan and restart dispatch, after releasing the slot',
    and(...['this.plan()','this.next()'].map(name=>and(eq(f.did(name),not(disposed)),
      implies(f.did(name),eq(f.calls(name)[0].data.running,minus(running,1)))))));
  const staged=size(t,'staged'),wait=method(tree,'afterDownload'),callback=one(wait,ts.isArrowFunction,'upload completion');
  const w=new Flow(t,source,wait,'afterDownload',{'this.staged.size':num(staged),'this.disposed':flag(disposed),'this.awaitingUpload':num(pending)});
  w.action=(n,pc,row)=>{
    const e=expression(n);row.effect=e.getText();
    if(ts.isPostfixUnaryExpression(e))increment(w,n,pc,'this.awaitingUpload',1);
    else{assert.equal(e.getText(),'this.next()');w.emit('dispatch',pc,{count:w.get('this.awaitingUpload')});}
    return outcome(pc);
  };
  w.returned=(e,pc,row)=>{
    if(ts.isIdentifier(e)){assert.equal(e.getText(),'upload');row.effect='direct';w.emit('direct',pc);}
    else{
      assert.equal(call(e,'upload.finally'),e);assert.deepEqual([...e.arguments],[callback]);
      row.effect='register release';w.emit('registered',pc);
    }
  };
  const out=w.run('control','A running job enters once before registering the upload. The upload promise is native and next returns normally.');
  const reserve=and(positive(staged),not(disposed)),newCount=w.get('this.awaitingUpload');
  t.prove('Only a live staged upload reserves a slot, calls next and registers a finalizer',
    and(out.ret,eq(w.did('direct'),not(reserve)),eq(w.did('registered'),reserve),eq(w.did('dispatch'),reserve),
      eq(newCount,plus(pending,ite(reserve,1,0))),between(newCount,0,running),
      implies(reserve,eq(w.calls('dispatch')[0].data.count,plus(pending,1)))));
  const count=size(t,'otherTimeWaiting'),capacity=size(t,'otherTimeRunning');
  t.assume(between(count,1,capacity));
  const end=new Flow(t,source,callback,'endUploadWait',{'this.awaitingUpload':num(count)});
  end.action=(n,pc,row)=>{increment(end,n,pc,'this.awaitingUpload',-1);row.effect='release';return outcome(pc);};
  end.run('body','Other jobs may have changed the counters in the interim. This particular waiting reservation is still live.');
  const left=end.get('this.awaitingUpload');
  t.prove('Completion unregisters one wait with no underflow and leaves room for its running job to finish',
    and(eq(left,minus(count,1)),between(left,0,minus(capacity,1))));
  t.prove('An isolated upload round trip preserves the initial waiting count',
    implies(and(reserve,eq(count,newCount)),eq(left,pending)));
  return t;
}

export function textureDispatch(source){
  const tree=source.tree(textureFile);
  return [step(source,tree),completion(source,tree)];
}
