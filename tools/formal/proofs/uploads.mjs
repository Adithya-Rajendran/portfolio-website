// Inductive byte accounting and block-row partitioning in texture uploads.
import assert from 'node:assert/strict';
import { fn, method, one, local, call, ts } from '../lib/source.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { Theory, op, eq, and, not, implies, between, ite } from '../lib/logic.mjs';

export const uploadFile = 'src/engine/room/uploads.ts';
const plus = (x,y) => op('+',x,y), minus = (x,y) => op('-',x,y), times = (x,y) => op('*',x,y);
const lt = (a,b) => op('<',a,b), ge = (a,b) => op('>=',a,b), gt = (a,b) => op('>',a,b), le = (a,b) => op('<=',a,b);

function pump(source) {
  const run = method(source.tree(uploadFile),'pump');
  const loop = one(run,ts.isWhileStatement,'pump loop');
  const cut = one(run,n=>ts.isIfStatement(n)&&ts.isBreakStatement(n.thenStatement),'budget guard');
  const debit = one(run,n=>ts.isBinaryExpression(n)&&n.left.getText()==='left'&&ts.isExpressionStatement(n.parent),'budget decrement');
  assert.equal(debit.operatorToken.kind,ts.SyntaxKind.MinusEqualsToken);
  source.review('Upload queue scheduling and accounting',[run],
    'b7f1aa79bb728bf169e118856a55ddb33db5ee51e683ee58538c611c5dbe20a2',[loop.expression,cut.expression,debit.right]);
  const t = new Theory('queue','Per-frame upload accounting and oversized steps');
  const cap = t.int('budget'), spent = t.int('spent'), bytes = t.int('nextBytes');
  t.assume(gt(cap,0),ge(spent,0),gt(bytes,0));
  const left = t.int('remaining',minus(cap,spent));
  const env = {left:num(left), 'this.list.length':num(1),'this.budget':num(cap),step:flag(true),'step.bytes':num(bytes)};
  const pumping = t.bool('loopOpen',predicate(loop.expression,env));
  const can = t.bool('runStep',and(pumping,not(predicate(cut.expression,env))));
  const after = t.int('newRemaining',ite(can,minus(left,lower(debit.right,env).code),left));
  const total = t.int('newSpent',ite(can,plus(spent,bytes),spent));
  const more = t.bool('canReenter',predicate(loop.expression,{...env,left:num(after)}));
  t.prove('Debits preserve remaining plus spent equal to the budget',eq(plus(after,total),cap));
  t.prove('The first live positive step is always eligible',implies(eq(spent,0),can));
  t.prove('Reaching or passing the budget ends the loop',implies(ge(spent,cap),not(pumping)));
  t.prove('After spending any bytes the next step must fit',implies(and(can,gt(spent,0)),le(total,cap)));
  t.prove('An overrun must come from the first positive step alone',
    implies(and(can,gt(total,cap)),and(eq(spent,0),gt(bytes,cap),eq(bytes,total),not(more))));
  t.prove('An eligible step strictly reduces remaining bytes',implies(can,lt(after,left)));
  t.prove('A step that fits is never blocked for budget reasons',implies(le(bytes,left),can));
  t.cover('A first oversized step can exceed the configured budget',and(can,gt(total,cap)));
  t.cover('A later step can be deferred even with some bytes remaining',and(gt(left,0),not(can)));
  return t;
}

function partition(source) {
  const bands = fn(source.tree(uploadFile),'bands');
  const step = local(bands,'n').initializer;
  const body = call(bands,'out.push').arguments[0];
  assert(ts.isObjectLiteralExpression(body));
  const [y,rows,from,to] = body.properties;
  assert.equal(y.getText(),'y');
  const yExpr = local(bands,'y').initializer, endExpr = local(bands,'end').initializer;
  source.review('Texture band iteration',[bands],
    '21096c61ddbc28b398a96d5ef6ccc0bbfec12082a1348f18d93cae10d053e7ec',[step,yExpr,endExpr,rows.initializer,from.initializer,to.initializer]);
  const t = new Theory('bands','Contiguous texture row and byte ranges','QF_NIA');
  source.account(t,bands,'bands','body',{notes:'Any positive height with four-row blocks, a positive integral block-row byte count, a finite positive budget or Infinity and exact integer intermediates. The separate fallback analysis tests fractional block sizes.'});
  const finite = t.bool('finiteBudget');
  const height = t.int('height'), per = t.int('bytesPerBlock'), budget = t.int('budget'), blocks = t.int('blockCount');
  const b = t.int('offset'), q = t.int('wholeBlocksThatFit');
  t.assume(gt(height,0),gt(per,0),gt(budget,0),gt(blocks,0),ge(q,0),
    lt(times(minus(blocks,1),4),height),le(height,times(blocks,4)),
    le(times(q,per),budget),lt(budget,times(plus(q,1),per)),between(b,0,minus(blocks,1)));
  const env = {height:num(height),blocks:num(blocks),per:num(per),b:num(b),block:num(4),budget:num(budget),
    'Number.isInteger(per)':flag(true),'Number.isFinite(budget)':flag(finite),'Math.floor(budget / per)':num(q)};
  const take = (name,expr) => {
    const x = lower(expr,env);
    assert.equal(x.sort,'Int');
    env[name] = num(t.int(name,x.code));
    return name;
  };
  const n = take('n',step), y0 = take('y',yExpr), end = take('end',endExpr);
  const count = take('rows',rows.initializer), first = take('startByte',from.initializer), last = take('endByte',to.initializer);
  const total = times(blocks,per), next = plus(b,n);
  t.prove('Every band advances the loop by a positive number of blocks',and(gt(n,0),gt(next,b),gt(end,b),le(end,blocks)));
  t.prove('The first band starts at the first row and byte',implies(eq(b,0),and(eq(y0,0),eq(first,0))));
  t.prove('Every band covers at least one row without passing the image height',
    and(ge(y0,0),gt(count,0),le(plus(y0,count),height)));
  t.prove('An interior band ends exactly at the next row and byte origin',
    implies(lt(next,blocks),and(eq(plus(y0,count),times(next,4)),eq(last,times(next,per)))));
  t.prove('The last band ends at the image height and total byte count',
    implies(ge(next,blocks),and(eq(plus(y0,count),height),eq(last,total))));
  t.prove('Byte intervals are positive and inside the buffer',and(ge(first,0),lt(first,last),le(last,total)));
  t.prove('A normal band fits its budget whenever one block does',
    implies(and(finite,le(per,budget)),le(minus(last,first),budget)));
  t.prove('If one block exceeds the budget it is still emitted by itself',
    implies(and(finite,gt(per,budget)),and(eq(n,1),eq(minus(last,first),per))));
  t.prove('An unlimited budget emits one complete interval from the initial offset',
    implies(and(not(finite),eq(b,0)),and(eq(n,blocks),eq(count,height),eq(first,0),eq(last,total))));
  t.cover('An unlimited budget can cover a complete texture',and(not(finite),eq(b,0),gt(blocks,1)));
  t.cover('A partial final block can close a multi-band image',and(gt(b,0),lt(height,times(blocks,4)),ge(next,blocks)));
  t.cover('A band can span more than one block',and(gt(n,1),lt(next,blocks)));
  return t;
}

export function uploads(source) {
  return [pump(source),partition(source)];
}
