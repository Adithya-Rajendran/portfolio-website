// Progress monotonicity, per-file accounting and the live progress publication boundary.
import assert from 'node:assert/strict';
import { ts, fn, method, local, call, one } from '../lib/source.mjs';
import { effectValue } from '../lib/control.mjs';
import { Theory, eq, and, not, op, ite, implies, between } from '../lib/logic.mjs';
import { num, real, flag, predicate, lower } from '../lib/translate.mjs';
import { stationFile } from './handoff.mjs';
import { textureFile } from './layout.mjs';

export const progressFile='src/engine/room/progress.ts';
const add=(a,b)=>op('+',a,b), sub=(a,b)=>op('-',a,b), gt=(a,b)=>op('>',a,b), ge=(a,b)=>op('>=',a,b);
const unit=x=>between(x,'0.0','1.0');

function counting(source,tree){
  const download=method(tree,'download');
  const report=local(download,'report').initializer;
  const response=download.body.statements.at(-1).expression;
  const transform=method(response,'transform');
  const t=new Theory('downloads','File-progress peaks, streaming thresholds and final report','QF_LIRA');
  const peak=t.real('previousPeak'), current=t.real('totalBefore'), files=t.real('registeredFiles'), amount=t.real('amount');
  const size=t.int('expectedBytes'), received=t.real('receivedRatio'), api=t.bool('canTransform'), body=t.bool('hasBody');
  t.assume(unit(peak),unit(amount),ge(files,'1.0'),between(sub(current,peak),'0.0',sub(files,'1.0')),ge(received,'0.0'));
  const [increment,publish,init]=download.body.statements;
  assert.equal(download.body.statements.length,5);
  assert.equal(increment.getText(),'this.files++;');assert.equal(publish.getText(),'this.publish();');
  assert.equal(init.getText(),'let peak = 0;');
  const [guard,increase,remember,notify]=report.body.statements;
  assert.equal(report.body.statements.length,4);
  assert.equal(guard.thenStatement.getText(),'return;');
  assert.equal(notify.getText(),'this.publish();');
  assert.equal(increase.expression.left.getText(),'this.transferred');
  assert.equal(increase.expression.operatorToken.getText(),'+=');
  assert.equal(remember.expression.left.getText(),'peak');
  const update=value=>{
    const env={amount:real(value),peak:real(peak)};
    const run=not(predicate(guard.expression,env));
    return {run,aggregate:ite(run,add(current,lower(increase.expression.right,env).code),current),
      peak:ite(run,lower(remember.expression.right,env).code,peak)};
  };
  const next=update(amount),done=update('1.0');
  t.prove('Registering a file preserves the aggregate upper bound and initializes a zero peak',
    and(ge(add(files,'1.0'),current),eq(init.declarationList.declarations[0].initializer.getText(),0)));
  t.prove('Each report retains the greater of the old peak and the new fraction',
    eq(next.peak,ite(gt(amount,peak),amount,peak)));
  t.prove('Only new bytes contribute, even after an interrupted transfer is retried',
    and(eq(sub(next.aggregate,next.peak),sub(current,peak)),between(next.aggregate,current,files)));
  t.prove('A final report completes the file exactly once without changing other files',
    and(eq(done.peak,'1.0'),eq(done.aggregate,add(sub(current,peak),'1.0'))));
  const [s,stream,start,bytes,finish,out]=response.body.statements;
  assert.equal(response.body.statements.length,6);
  assert.equal(s.declarationList.declarations[0].initializer.getText(),"expected ?? (response.body && !response.headers.has('content-encoding') ? Number(response.headers.get('content-length')) : 0)");
  assert.equal(start.getText(),'let received = 0;');
  assert.equal(finish.getText(),'report(1);');assert.equal(out.getText(),'return bytes;');
  const branch=local(bytes,'bytes').initializer;
  assert(ts.isConditionalExpression(branch)&&branch.condition.getText()==='stream');
  assert.equal(branch.whenFalse.getText(),'await response.arrayBuffer()');
  assert(ts.isAwaitExpression(branch.whenTrue));
  const use=t.bool('monitor',predicate(local(stream,'stream').initializer,{
    size:num(size),"typeof TransformStream === 'function'":flag(api),'response.body':flag(body),
  }));
  const [enqueue,increaseBytes,progress]=transform.body.statements;
  assert.equal(transform.body.statements.length,3);
  assert.equal(enqueue.getText(),'out.enqueue(chunk);');assert.equal(increaseBytes.getText(),'received += chunk.byteLength;');
  const ratio=lower(call(progress,'report').arguments[0],{'received / size':real(received)}).code;
  t.prove('Stream measurement requires a body, TransformStream and at least 64 KiB',eq(use,and(body,api,ge(size,65536))));
  t.prove('Chunk reports cannot reach the final fraction',between(ratio,'0.0','0.99'));
  const rejected=t.bool('bodyReadFails');
  const final=t.bool('reportCompletion',not(rejected));
  t.cover('A full read can finish with monitoring disabled',and(not(use),final));
  t.cover('Only partial progress may remain when the stream rejects',and(use,rejected,gt(ratio,'0.0')));
  for(const [node,name,scope] of [[download,'download','body'],[report,'report','body'],[response,'readResponse','control'],[transform,'transform','body']])
    source.account(t,node,name,scope,{notes:'Per-file real arithmetic with amounts from zero to one. The read promise supplies success or failure. Size is the resolved expected size. Header parsing and stream implementations are external.'});
  return t;
}

function publishing(source,tree) {
  const post=method(tree,'publish'),geometry=method(tree,'modelReady'),images=method(tree,'images');
  const ctor=one(tree,ts.isConstructorDeclaration,'progress constructor');
  assert.deepEqual(ctor.parent.members.filter(ts.isPropertyDeclaration).map(n=>n.initializer.getText()),['0','0','0','false','0']);
  assert.equal(geometry.body.getText(),'{\n    this.geometry = true;\n    this.publish();\n  }');
  assert.equal(images.body.getText(),'{\n    this.decoded = fraction;\n    this.publish();\n  }');
  const t=new Theory('progress','Monotone room progress and the disposed-texture barrier','QF_LIRA');
  const transferred=t.real('perFileAverage'), decoded=t.real('decoded'), have=t.bool('haveFiles'), geometryReady=t.bool('geometry');
  const previous=t.int('lastPercent'),rounded=t.int('rounded');
  t.assume(unit(transferred),unit(decoded),between(previous,0,96));
  const [fraction,value,guard,update,emit]=post.body.statements;
  assert.equal(post.body.statements.length,5);
  assert.equal(fraction.getText(),'const fraction = this.files ? this.transferred / this.files : 0;');
  const portion=ite(have,transferred,'0.0');
  const round=call(value,'Math.round');
  const raw=t.real('unrounded',lower(round.arguments[0],{fraction:real(portion),'this.decoded':real(decoded)}).code);
  t.assume(op('<=',sub(op('to_real',rounded),'0.5'),raw),op('<',raw,add(op('to_real',rounded),'0.5')));
  const percent=t.int('percent',lower(local(value,'percent').initializer,{
    'this.geometry':flag(geometryReady),[round.getText()]:num(rounded),
  }).code);
  assert.equal(guard.thenStatement.getText(),'return;');
  assert.equal(update.getText(),'this.last = percent;');
  assert.equal(emit.getText(),'this.update(percent / 100);');
  const changed=t.bool('publish',not(predicate(guard.expression,{percent:num(percent),'this.last':num(previous)})));
  const after=t.int('nextPercent',ite(changed,percent,previous));
  t.prove('Progress candidates stay between eight and ninety-six percent',between(percent,8,96));
  t.prove('Every emitted value strictly exceeds the previous reading',eq(changed,gt(percent,previous)));
  t.prove('The displayed percentage never falls when a new file changes the average',
    and(ge(after,previous),between(after,0,96)));
  t.prove('Complete decoded and transferred content with geometry reaches exactly 96 percent',
    implies(and(have,geometryReady,eq(transferred,'1.0'),eq(decoded,'1.0')),eq(after,96)));
  t.cover('A new sample may be below the prior high-water mark',and(not(changed),gt(previous,percent)));
  const tex=source.tree(textureFile), station=fn(source.tree(stationFile),'createStation'), enter=fn(station,'enter');
  const progress=one(tex,n=>ts.isNewExpression(n)&&n.expression.getText()==='RoomProgress','progress instance');
  const notify=progress.arguments[0],ifLive=notify.body.statements[0];
  assert.equal(notify.body.statements.length,1);assert.equal(ifLive.thenStatement.getText(),'onProgress(value);');
  const disposed=t.bool('disposed'), live=predicate(ifLive.expression,{'this.disposed':flag(disposed)});
  const handler=effectValue(call(enter,'loadRoom').arguments[2],'onProgress');
  assert.equal(handler.body.expression.getText(),'roomState.set');
  const state=handler.body.arguments[0];
  assert.equal(effectValue(state,'id').getText(),'null');
  assert.equal(effectValue(state,'status').getText(),"'loading'");
  assert.equal(effectValue(state,'progress').getText(),'f');
  const writes=t.bool('writesLoading',and(changed,live));
  t.prove('A disposed texture manager cannot forward a loading update',implies(disposed,not(writes)));
  t.cover('An active texture manager can publish a loading record',writes);
  const got=method(tex,'got');
  assert.equal(got.body.statements[0].getText(),'this.progress.images(++this.arrived / this.pending.length);');
  const arrived=t.int('arrived'), pending=t.int('pending');
  t.assume(between(arrived,0,sub(pending,1)));
  t.prove('One completion per pending item keeps the decode numerator within the positive denominator',
    between(add(arrived,1),1,pending));
  for(const [node,name,scope] of [[ctor,'RoomProgress','shape'],[post,'publish','body'],[geometry,'modelReady','shape'],
    [images,'images','shape'],[notify,'forwardProgress','body'],[handler,'onProgress','body'],[got,'got','body']])
    source.account(t,node,name,scope,{notes:'Decoded and transfer fractions are in [0,1]. Exact real model of weighting and nearest-integer rounding. No general guarantee about how late a still-live manager can deliver a callback.'});
  return t;
}

export function progress(source) {
  const tree=source.tree(progressFile);
  return [counting(source,tree),publishing(source,tree)];
}
