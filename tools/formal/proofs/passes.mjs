// GPU timer queries, the first-frame brightness probe, cover painters, the paired lamp template and band measurement.
import assert from 'node:assert/strict';
import { ts, fn, one, all, local, method } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { outcome, effectValue as field, expression, assignment } from '../lib/control.mjs';
import { timerReplay, probeReplay, coverReplay, pairExecutions, roomReplays } from '../lib/pass-replay.mjs';
import { programFiles } from '../lib/coverage.mjs';

export const timerFile='src/engine/gpu-timer.ts';
export const stationFile='src/engine/station.ts';
export const probeFile='src/engine/first-frame.ts';
export const screensFile='src/engine/screens.ts';
export const pairFile='src/engine/room/pointPair.ts';
export const bandsFile='src/engine/room/bands.ts';
const add=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b),lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),gt=(a,b)=>op('>',a,b),ge=(a,b)=>op('>=',a,b);
const mul=(a,b)=>op('*',a,b),asReal=x=>x.sort==='Int'?op('to_real',x.code):x.code;
const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));
const glNote='WebGL 2 calls return normally unless an exception is modeled and do not call back into the timer. A query object and the extension object are truthy when present. Array length, push and shift follow ECMAScript. Query availability, results and the disjoint flag are GPU inputs.';

function counter(f,n,pc){
  const e=expression(n);
  if(ts.isPostfixUnaryExpression(e)){
    assert.equal(e.operator,ts.SyntaxKind.PlusPlusToken);
    const key=e.operand.getText();
    f.set(key,num(add(f.get(key),1)),pc);
    return;
  }
  const [key,rhs]=assignment(e);
  f.set(key,f.read(rhs),pc);
}

function reachable(tree,start){
  const named=new Map();
  for(const n of all(tree,n=>ts.isFunctionDeclaration(n)&&!!n.name||ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&!!n.initializer&&
    (ts.isArrowFunction(n.initializer)||ts.isFunctionExpression(n.initializer)))){
    const k=n.name.text;named.set(k,[...named.get(k)??[],n]);
  }
  const seen=new Set([start]),queue=[start];
  while(queue.length)for(const id of all(queue.pop(),ts.isIdentifier)){
    if(ts.isPropertyAccessExpression(id.parent)&&id.parent.name===id)continue;
    for(const d of named.get(id.text)??[])if(!seen.has(d)){seen.add(d);queue.push(d);}
  }
  return [...seen];
}

function frameProtocol(source){
  const tree=source.tree(stationFile);
  const started=one(tree,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='q'&&!!n.initializer?.getText().startsWith('timer.begin('),'timer.begin call');
  assert.equal(started.initializer.getText(),'timer.begin(!calm && !gov.allPinned)');
  const statement=started.parent.parent,block=statement.parent;
  const guard=block.statements[block.statements.indexOf(statement)+1];
  assert(ts.isTryStatement(guard)&&!guard.catchClause);
  assert.equal(guard.tryBlock.getText(),'{\n      draw(t);\n    }');
  assert.equal(guard.finallyBlock.getText(),'{\n      timer.end(q, gov.excluded);\n    }');
  const created=one(tree,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='timer','timer binding');
  assert.equal(created.initializer.getText(),'createGpuTimer(gl)');
  assert(created.parent.flags&ts.NodeFlags.Const);
  const uses=all(tree,n=>ts.isIdentifier(n)&&n.text==='timer'&&n!==created.name);
  const calls=uses.filter(n=>ts.isPropertyAccessExpression(n.parent)&&ts.isCallExpression(n.parent.parent)&&n.parent.parent.expression===n.parent);
  assert(uses.every(n=>ts.isPropertyAccessExpression(n.parent)&&n.parent.expression===n&&(calls.includes(n)||n.parent.name.text==='has')));
  assert.equal(calls.filter(n=>n.parent.name.text==='begin').length,1);
  assert.equal(calls.filter(n=>n.parent.name.text==='end').length,1);
  const draw=fn(tree,'draw'),reach=reachable(tree,draw);
  const touching=reach.filter(d=>calls.some(c=>c.getStart()>=d.getStart()&&c.end<=d.end));
  assert.deepEqual(touching.map(d=>d.name.text),[]);
  source.record('Frame protocol around the GPU timer',[statement,guard],undefined,'translated');
  return {calls:calls.length,drawReaches:reach.length};
}

export function timerClaims(source){
  const tree=source.tree(timerFile),make=fn(tree,'createGpuTimer');
  const [reset,drain,begin,end,lost]=['reset','drain','begin','end','lost'].map(k=>fn(make,k));
  const t=new Theory('pass-timer','GPU timer queries, sample filtering, stall recovery and the frame protocol','QF_LIRA');
  const ext=t.bool('hasExtension'),P=t.int('pendingBefore'),E=t.int('epochBefore'),S=t.int('stallBefore');
  t.assume(ge(P,0),ge(S,0));
  const state={ext:flag(ext),'pending.length':num(P),epoch:num(E),stall:num(S)};

  const has=field(make.body.statements.at(-1).expression,'has');
  const start={};
  const g=guarded(t,source,make,'createGpuTimer',{ext:flag(ext)},'extension queue counters reset drain begin end lost give','05a7fb8de4648fc725f208b7bed466fed08899507549c434840b6687c959044b',
    glNote+' The nested functions are checked separately.',{holes:[reset,drain,begin,end,lost,has],step(k,f,n){
      if(k==='queue'){
        const d=n.declarationList.declarations[0];
        assert(ts.isArrayLiteralExpression(d.initializer));
        start.pending=String(d.initializer.elements.length);
      }
      if(k==='counters')for(const d of n.declarationList.declarations)start[d.name.getText()]=lower(d.initializer,{}).code;
    }});
  assert.deepEqual(Object.keys(start),['pending','epoch','stall']);
  t.prove('The timer reports the extension exactly when the lookup returns one, and starts with an empty queue, epoch zero and no stalls',
    and(eq(predicate(has,{ext:flag(ext)}),ext),eq(start.pending,0),eq(start.epoch,0),eq(start.stall,0),occurred(g,'extension queue counters give')));

  const want=t.bool('want'),lostB=t.bool('beginContextLost'),active=t.bool('activeTimerQuery'),made=t.bool('queryAllocated');
  const b=guarded(t,source,begin,'begin',{...state,...flags({want,'gl.isContextLost()':lostB,'gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)':active,q:made})},
    'refuse create start give','58e6d82ae1e4e0d02aff610e9e18cae5cedf86739874c41b0d107723e6194525',glNote+' getQuery reports the active TIME_ELAPSED query.');
  const ok=and(want,ext,lt(P,24),not(lostB),not(active)),gave=and(b.did('give'),made);
  t.prove('Begin allocates a query only for a wanted sample with the extension, fewer than 24 pending, a live context and no active timer query, and starts exactly the allocated one',
    and(eq(b.did('refuse'),not(ok)),eq(b.did('create'),ok),eq(b.did('start'),and(ok,made)),eq(gave,b.did('start'))));

  const q=t.bool('endQuery'),upload=t.bool('upload'),lostE=t.bool('endContextLost'),Eend=t.int('epochAtEnd');
  const push=one(end,n=>ts.isCallExpression(n)&&n.expression.getText()==='pending.push','queue push').arguments[0];
  const e=guarded(t,source,end,'end',{...state,epoch:num(Eend),...flags({q,upload,'gl.isContextLost()':lostE})},'finish record','be3f20b1685ed137b6aac422bb6d89e7ec7d75d1e25a3d36f8764425cbe1c84a',glNote,
    {holes:[push],step(k,f,n,pc){if(k==='record')f.set('pending.length',num(add(f.get('pending.length'),1)),pc);}});
  const stamp=lower(field(push,'epoch'),e.env()).code,mark=predicate(field(push,'upload'),e.env()),held=predicate(field(push,'q'),e.env());
  const recorded=and(q,ext,not(lostE));
  t.prove('End closes the timer query and queues it with the epoch current at that moment and its upload flag exactly for a live query on a live context with the extension',
    and(occurred(e,'finish record',recorded),eq(stamp,Eend),eq(mark,upload),implies(e.did('record'),held),
      eq(e.get('pending.length'),add(P,ite(recorded,1,0))),eq(e.get('epoch'),Eend)));

  const l=guarded(t,source,lost,'lost',{...state},'clear advance','acc79c161315baaeb1c8bfeb5be116f896ed9fe52d4f10d9149d3083ad750a5b',glNote+' The context is lost, so its queries need no deletion.',{step:(k,f,n,pc)=>counter(f,n,pc)});

  const lostR=t.bool('resetContextLost'),fails=t.bool('deleteThrows'),Rk=t.int('resetRemaining');
  t.assume(between(Rk,0,P));
  const resetLoop=one(reset,ts.isWhileStatement,'reset loop');
  const resetSteps={};
  const r=guarded(t,source,reset,'reset',{...state,'gl.isContextLost()':flag(lostR)},'advance calm loop shift delete','0a7d8308ee86dda854210af960e39efb30259612a1fa4314d07bb342889e39e8',
    glNote+' One arbitrary iteration with Rk entries left stands for every iteration. deleteQuery may throw.',{holes:[resetLoop.expression],step(k,f,n,pc){
      if(k==='advance'||k==='calm')return counter(f,n,pc);
      if(k==='loop'){
        f.set('pending.length',num(Rk),pc);
        const [go,done]=f.condition(pc,f.test(n.expression),n,'one arbitrary reset iteration');
        const body=f.walk(n.statement,go);
        assert.equal(body.stop,'false');assert.equal(body.skip,'false');assert.equal(body.ret,'false');
        Object.assign(resetSteps,{go,done,after:f.get('pending.length'),pc});
        f.set('pending.length',num(0),pc);
        return outcome(pc,body.ret,body.fail);
      }
      if(k==='shift'){f.set('pending.length',num(sub(f.get('pending.length'),1)),pc);return;}
      if(k==='delete')return f.mayThrow(n,pc,fails,'deleteQuery exception');
    }});
  t.prove('Each reset iteration removes one entry and strictly decreases the remaining count, and the loop ends exactly at an empty queue',
    and(implies(resetSteps.go,and(eq(resetSteps.after,sub(Rk,1)),ge(resetSteps.after,0))),eq(resetSteps.done,and(resetSteps.pc,eq(Rk,0)))));
  t.prove('Reset advances the epoch, clears the stall count and empties the queue, deleting each removed query only on a live context, and no deletion error escapes',
    and(eq(r.get('epoch'),add(E,1)),eq(r.get('stall'),0),eq(r.get('pending.length'),0),eq(r.did('delete'),and(resetSteps.go,not(lostR))),
      not(r.result.fail),r.result.done));

  const lostD=t.bool('drainContextLost'),Dk=t.int('drainRemaining'),avail=t.bool('headAvailable'),unknown=t.bool('disjointUnknown');
  const prior=t.bool('disjointEarlier'),fresh=t.bool('disjointRead'),hE=t.int('headEpoch'),hUp=t.bool('headUpload');
  const raw=t.real('queryResult'),isNum=t.bool('resultIsNumber'),finite=t.bool('resultFinite'),Pend=t.int('pendingAfterLoop'),nS=t.int('sampleCount');
  t.assume(between(Dk,0,P),between(Pend,0,P),between(nS,0,sub(P,Pend)));
  const drainLoop=one(drain,ts.isWhileStatement,'drain loop');
  const measure=one(drain,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='ns','result read').initializer;
  const flagRead=one(drain,n=>ts.isBinaryExpression(n)&&n.left.getText()==='disjoint'&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken,'disjoint read').right;
  const pushed=one(drain,n=>ts.isCallExpression(n)&&n.expression.getText()==='samples.push','sample push').arguments[0];
  const stallTest=one(drain,n=>ts.isIfStatement(n)&&n.expression.getText().includes('++stall'),'stall test').expression;
  const seen={};
  const d=guarded(t,source,drain,'drain',{...state,'gl.isContextLost()':flag(lostD),'samples.length':num(0),disjoint:flag('false'),'disjoint === null':flag('false'),
    'gl.getQueryParameter(head.q, gl.QUERY_RESULT_AVAILABLE)':flag(avail),'head.epoch':num(hE),'head.upload':flag(hUp),
    'gl.getQueryParameter(head.q, gl.QUERY_RESULT)':real(raw),ns:real('0.0'),"typeof ns === 'number'":flag('true'),'Number.isFinite(ns)':flag('true')},
    'idle samples unknown loop head shift disjoint result delete sample calm stalled give','5c911bddee2a9bb8b107f350b157ccc70366b8fe9898563f2d7bb3dc603693bf',
    glNote+' One arbitrary iteration stands for every iteration. Its entry count and disjoint state are arbitrary. After the loop the remaining count and the number of samples are arbitrary within the removed entries. The stalled reset uses the reset summary proved above.',
    {holes:[drainLoop.expression,measure,flagRead,pushed],
      configure(f){f.guard=(x,pc)=>{
        if(x!==stallTest)return f.test(x);
        assert(ts.isBinaryExpression(x)&&x.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken);
        const bump=x.right.left;
        assert(ts.isPrefixUnaryExpression(bump)&&bump.operator===ts.SyntaxKind.PlusPlusToken&&bump.operand.getText()==='stall');
        const live=f.test(x.left),bumped=add(f.get('stall'),1);
        const over=predicate(x.right,{...f.env(),'++stall':num(bumped)});
        f.set('stall',num(bumped),and(pc,live));
        return and(live,over);
      };},
      step(k,f,n,pc){
        if(k==='unknown'){
          assert.equal(n.declarationList.declarations[0].initializer.kind,ts.SyntaxKind.NullKeyword);
          f.set('disjoint === null',flag('true'),pc);seen.startUnknown=f.get('disjoint === null');return;
        }
        if(k==='loop'){
          f.set('pending.length',num(Dk),pc);f.set('disjoint === null',flag(unknown),pc);f.set('disjoint',flag(prior),pc);
          const [go,done]=f.condition(pc,f.test(n.expression),n,'one arbitrary drain iteration');
          const body=f.walk(n.statement,go);
          assert.equal(body.ret,'false');assert.equal(body.fail,'false');assert.equal(body.skip,'false');
          Object.assign(seen,{go,done,loopPc:pc,afterUnknown:f.get('disjoint === null'),afterCount:f.get('pending.length')});
          f.set('pending.length',num(Pend),pc);f.set('samples.length',num(nS),pc);
          return outcome(pc);
        }
        if(k==='shift'){f.set('pending.length',num(sub(f.get('pending.length'),1)),pc);return;}
        if(k==='disjoint'){
          const value=predicate(flagRead,{'gl.getParameter(ext.GPU_DISJOINT_EXT)':flag(fresh)});
          f.set('disjoint',flag(value),pc);f.set('disjoint === null',flag('false'),pc);return;
        }
        if(k==='result'){
          const cond=f.test(measure.condition);
          seen.disjointNow=f.get('disjoint');seen.cond=cond;
          f.emit('read',and(pc,cond));
          f.set('ns',f.read(measure),pc);
          f.set("typeof ns === 'number'",flag(ite(cond,isNum,'true')),pc);
          f.set('Number.isFinite(ns)',flag(ite(cond,finite,'true')),pc);
          return;
        }
        if(k==='sample'){seen.sample=f.read(pushed).code;return;}
        if(k==='calm')return counter(f,n,pc);
        if(k==='stalled'){
          assert.equal(n.getText(),'reset();');
          f.set('pending.length',num(0),pc);f.set('stall',num(0),pc);f.set('epoch',num(add(f.get('epoch'),1)),pc);
        }
      }});
  const idle=or(not(ext),eq(P,0),lostD),clear=not(seen.disjointNow);
  t.prove('Drain returns null without touching a query when the extension is missing, nothing is pending or the context is lost',
    and(eq(d.did('idle'),idle),implies(idle,and(not(d.did('head')),not(d.did('read')),eq(d.get('pending.length'),P),eq(d.get('stall'),S),eq(d.get('epoch'),E)))));
  t.prove('A query result is read only after the head reports it available, with no disjoint event reported in this drain and an entry of the current epoch, and an unavailable head stops the drain without removing it',
    and(implies(d.did('read'),and(avail,clear,eq(hE,E))),eq(d.did('read'),and(seen.go,avail,clear,eq(hE,E))),eq(d.did('shift'),and(seen.go,avail))));
  t.prove('The disjoint flag starts unknown, is read from the GPU only while unknown after removing an entry, is known after every removal and is then reused unchanged, so each drain reads it at most once',
    and(implies(d.did('unknown'),seen.startUnknown),eq(d.did('disjoint'),and(d.did('shift'),unknown)),implies(d.did('shift'),not(seen.afterUnknown)),
      implies(and(d.did('result'),unknown),eq(seen.disjointNow,fresh)),implies(and(d.did('result'),not(unknown)),eq(seen.disjointNow,prior))));
  t.prove('Each drain iteration either stops at an unavailable head or removes and deletes exactly one entry, so the loop terminates',
    and(eq(d.did('delete'),d.did('shift')),implies(seen.go,and(eq(seen.afterCount,ite(avail,sub(Dk,1),Dk)),ge(seen.afterCount,0))),
      implies(and(seen.go,not(avail)),not(d.did('shift')))));
  t.prove('The drain loop test enters an iteration exactly while entries are pending and fails exactly at an empty queue, so the drain leaves entries pending only when it stops at an unavailable head',
    and(eq(seen.go,and(seen.loopPc,ne(Dk,0))),eq(seen.done,and(seen.loopPc,eq(Dk,0)))));
  t.prove('A sample is recorded exactly for a finite positive result of a current-epoch entry that was not an upload frame, with no disjoint event, and it is that result in milliseconds',
    and(eq(d.did('sample'),and(d.did('delete'),clear,not(hUp),eq(hE,E),isNum,finite,gt(raw,'0.0'))),
      implies(d.did('sample'),and(eq(op('*',seen.sample,'1000000.0'),raw),gt(seen.sample,'0.0')))));
  const looped=not(d.did('idle')),bump=add(S,1);
  t.prove('Any sample clears the stall count. A drain without samples that leaves entries pending counts one stall, and passing 90 resets the timer, emptying the queue and advancing the epoch',
    and(implies(looped,eq(d.get('stall'),ite(ne(nS,0),0,ite(ne(Pend,0),ite(gt(bump,90),0,bump),S)))),
      eq(d.did('stalled'),and(looped,eq(nS,0),ne(Pend,0),gt(bump,90))),
      implies(looped,and(eq(d.get('pending.length'),ite(d.did('stalled'),0,Pend)),eq(d.get('epoch'),ite(d.did('stalled'),add(E,1),E))))));

  const protocol=frameProtocol(source);
  const linked=and(eq(q,gave),eq(Eend,E));
  const inv=(p,s)=>and(between(p,0,24),between(s,0,90));
  t.prove('From an empty queue and no stalls, every reset, context loss, drain and begin-end frame keeps at most 24 pending queries and a stall count of at most 90',
    and(inv(start.pending,start.stall),implies(inv(P,S),and(inv(r.get('pending.length'),r.get('stall')),inv(l.get('pending.length'),S),
      inv(d.get('pending.length'),d.get('stall')),implies(linked,le(e.get('pending.length'),24))))));
  t.prove('Reset, context loss and a stalled drain discard every pending query and advance the epoch, nothing else advances it, and end stamps the current epoch, so by induction every pending entry carries the current epoch',
    and(eq(r.get('epoch'),add(E,1)),eq(r.get('pending.length'),0),eq(l.get('epoch'),add(E,1)),eq(l.get('pending.length'),0),eq(l.get('stall'),S),
      eq(b.get('epoch'),E),implies(ne(d.get('epoch'),E),eq(d.get('pending.length'),0)),eq(e.get('epoch'),Eend),eq(stamp,Eend)));
  t.prove('Within a frame, end closes exactly the query begin started unless the context is lost during the draw, so timer queries never nest',
    implies(linked,and(eq(e.did('finish'),and(b.did('start'),not(lostE))),implies(active,not(b.did('start'))))));
  t.goal('A query begun before a reset and ended after it is stamped with the new epoch and kept. The station never resets between begin and end',
    and(eq(P,0),b.did('start'),eq(q,gave),eq(Eend,add(E,1)),e.did('record'),eq(stamp,add(E,1))),'sat','boundary');
  t.facts={protocol};
  return t;
}

export function timer(source){
  const t=timerClaims(source);
  t.facts={...t.facts,replay:timerReplay(source)};
  return t;
}

function loopParts(n){
  assert(ts.isForStatement(n)&&ts.isVariableDeclarationList(n.initializer)&&n.initializer.declarations.length===1);
  const d=n.initializer.declarations[0];
  assert.equal(d.name.getText(),'i');
  const inc=n.incrementor;
  const unit=ts.isPostfixUnaryExpression(inc)&&inc.operator===ts.SyntaxKind.PlusPlusToken&&inc.operand.getText()==='i';
  if(!unit)assert(ts.isBinaryExpression(inc)&&inc.operatorToken.kind===ts.SyntaxKind.PlusEqualsToken&&inc.left.getText()==='i');
  return {init:d.initializer,condition:n.condition,step:unit?null:inc.right,holes:[d.initializer,n.condition,...unit?[]:[inc.right]]};
}
function header(f,n,K,pc){
  const p=loopParts(n),init=f.read(p.init).code,step=p.step?f.read(p.step).code:'1';
  const I=add(init,mul(step,K));
  f.set('i',num(I),pc);
  return {I,init,step,enter:predicate(p.condition,{...f.env(),i:num(I)})};
}
const loops=node=>all(node.body,n=>ts.isForStatement(n)&&ts.findAncestor(n.parent,ts.isFunctionLike)===node);

function probeGrid(source){
  const tree=source.tree(probeFile),positions=local(tree,'positions'),count=local(tree,'count');
  for(const d of [positions,count])assert(d.parent.flags&ts.NodeFlags.Const);
  assert(ts.isArrayLiteralExpression(positions.initializer));
  const values=positions.initializer.elements.map(e=>lower(e,{}));
  const e=count.initializer;
  assert(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.AsteriskAsteriskToken&&e.left.getText()==='positions.length'&&ts.isNumericLiteral(e.right));
  const side=values.length,pixels=side**Number(e.right.text);
  source.record('First-frame sample grid',[positions.parent.parent,count.parent.parent],undefined,'translated');
  return {values,side,pixels};
}
const SIGNALED=37146,TIMEOUT=37147,SATISFIED=37148,FAILED=37149;
const probeNote='WebGL 2 calls return normally and keep their documented meaning: readPixels into a bound PIXEL_PACK_BUFFER writes width*height RGBA bytes at the byte offset, clientWaitSync answers one of its four status values, and getBufferSubData copies the buffer into the byte array. Buffer and fence handles are truthy when created. Math.floor is the mathematical floor.';

export function probeClaims(source){
  const tree=source.tree(probeFile),first=fn(tree,'firstFrame'),black=method(first,'black'),dispose=method(first,'dispose');
  const t=new Theory('pass-probe','First-frame readback layout, fence handling, black verdict and disposal','QF_LIRA');
  const grid=probeGrid(source),pixels=grid.pixels,side=grid.side;
  const buffer=t.bool('bufferCreated'),sync=t.bool('fenceCreated'),W=t.int('bufferWidth'),H=t.int('bufferHeight');
  const row=t.int('rowIndex'),column=t.int('columnIndex');
  t.assume(ge(row,0),ge(column,0));
  const bytesInit=local(first,'bytes').initializer;
  assert(ts.isNewExpression(bytesInit)&&bytesInit.expression.getText()==='Uint8Array'&&bytesInit.arguments.length===1);
  const lengthNode=bytesInit.arguments[0],length=lower(lengthNode,{count:num(pixels)}).code,size=side*side*4;
  const read=one(first,n=>ts.isCallExpression(n)&&n.expression.getText()==='gl.readPixels','readPixels'),args=read.arguments;
  assert.equal(args.length,7);assert.equal(args[4].getText(),'gl.RGBA');assert.equal(args[5].getText(),'gl.UNSIGNED_BYTE');
  const advance=one(first,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.PlusEqualsToken&&n.left.getText()==='offset','offset advance');
  const origin=local(first,'offset').initializer,arm=local(first,'pending').initializer;
  const [outer,inner]=all(first,ts.isForOfStatement);
  assert.equal(outer.statement,inner);
  for(const [n,k] of [[outer,'v'],[inner,'u']]){assert.equal(n.expression.getText(),'positions');assert.equal(n.initializer.declarations[0].name.getText(),k);}
  const seen={};
  const g=guarded(t,source,first,'firstFrame',{buffer:flag(buffer),sync:flag(sync),offset:num(0)},
    'bytes create abandon bind allocate origin rows columns read advance unbind fence release unfenced arm give','c58867bfcb3bffaa2f849cfcdd1387799b33969efe9e7172d8f4336a5538e819',
    probeNote+' One arbitrary row and column stand for every pair of sample positions. The offset before a read is the start offset plus the step times the number of earlier reads, which the advance re-establishes. The returned methods are checked separately.',
    {holes:[black,dispose,lengthNode,origin,args[0],args[1],args[2],args[3],args[6],advance.right,arm],step(k,f,n,pc){
      if(k==='origin'){f.set('offset',f.read(origin),pc);seen.origin=f.get('offset');}
      if(k==='rows')return iteration(f,n,pc,lt(row,side),'one arbitrary row of samples');
      if(k==='columns'){
        seen.step=f.read(advance.right).code;
        f.set('offset',num(add(seen.origin,mul(seen.step,add(mul(side,row),column)))),pc);
        const r=iteration(f,n,pc,lt(column,side),'one arbitrary column of samples');
        seen.after=f.get('offset');
        return r;
      }
      if(k==='read'){
        assert.equal(n.expression,read);
        Object.assign(seen,{at:f.read(args[6]).code,bytes:mul(4,mul(f.read(args[2]).code,f.read(args[3]).code))});
      }
      if(k==='advance')f.set('offset',num(add(f.get('offset'),f.read(advance.right).code)),pc);
      if(k==='arm')seen.arm=f.test(arm);
    }});
  t.prove('The probe returns null without binding when no buffer is created, deletes its buffer and returns null when the fence fails, and otherwise unbinds the pack buffer and returns a pending probe',
    and(eq(g.did('abandon'),not(buffer)),occurred(g,'bind allocate origin unbind fence',buffer),eq(g.did('release'),and(buffer,not(sync))),
      eq(g.did('unfenced'),g.did('release')),eq(g.did('give'),and(buffer,sync)),eq(g.did('arm'),g.did('give')),seen.arm));
  t.prove('Each of the '+pixels+' one-pixel reads writes one RGBA quadruple, and the reads fill the readback buffer contiguously from its first byte to its last',
    and(eq(seen.origin,0),eq(length,mul(mul(side,side),seen.bytes)),eq(length,size),
      implies(g.did('read'),and(le(0,seen.at),le(add(seen.at,seen.bytes),length),eq(seen.after,add(seen.at,seen.bytes))))));
  const coordinate=(node,extent,label)=>{
    assert(ts.isCallExpression(node)&&node.expression.getText()==='Math.floor'&&node.arguments.length===1);
    return grid.values.flatMap((pv,r)=>grid.values.map((pu,c)=>{
      const x=lower(node.arguments[0],{u:pu,v:pv,'gl.drawingBufferWidth':num(W),'gl.drawingBufferHeight':num(H)}),k=t.int(label+'Row'+r+'Column'+c);
      return {k,floor:and(le(op('to_real',k),asReal(x)),lt(asReal(x),add(op('to_real',k),'1.0'))),inside:and(le(0,k),lt(k,extent))};
    }));
  };
  const xs=coordinate(args[0],W,'x'),ys=coordinate(args[1],H,'y'),cells=[...xs,...ys];
  t.prove('Every sampled column and row lies inside a drawing buffer of at least one pixel in each direction',
    implies(and(ge(W,1),ge(H,1),...cells.map(c=>c.floor)),and(...cells.map(c=>c.inside))));
  t.goal('A zero-width drawing buffer puts every sampled column outside it',and(eq(W,0),...xs.map(c=>c.floor),...xs.map(c=>not(c.inside))),'sat','boundary');

  const pending=t.bool('probePending'),lost=t.bool('probeContextLost'),status=t.int('waitStatus'),K=t.int('pixelIndex');
  t.assume(or(...[SIGNALED,TIMEOUT,SATISFIED,FAILED].map(s=>eq(status,s))),ge(K,0));
  const bytes=Array.from({length:size},(_,i)=>t.int('byte'+i));
  t.assume(...bytes.map(b=>between(b,0,255)));
  const byteAt=idx=>bytes.slice(0,-1).reduceRight((rest,b,i)=>ite(eq(idx,i),b,rest),bytes.at(-1));
  const rgb=m=>add(add(bytes[4*m],bytes[4*m+1]),bytes[4*m+2]);
  const partial=[0];
  for(let m=0;m<side*side;m++)partial.push(t.int('rgbTotal'+(m+1),add(partial[m],rgb(m))));
  const partialAt=x=>partial.slice(0,-1).reduceRight((rest,v,m)=>ite(eq(x,m),v,rest),partial.at(-1));
  const total=partial.at(-1);
  const [pixelLoop]=loops(black),sumInit=local(black,'sum').initializer,verdict=black.body.statements.at(-1).expression;
  const add1=one(pixelLoop.statement,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.PlusEqualsToken,'pixel sum');
  assert.equal(add1.left.getText(),'sum');
  const b={indices:[]};
  const bf=guarded(t,source,black,'black',{pending:flag(pending),'gl.isContextLost()':flag(lost),result:num(status),'gl.TIMEOUT_EXPIRED':num(TIMEOUT),
    'gl.WAIT_FAILED':num(FAILED),'bytes.length':num(length),count:num(pixels),sum:num(0),i:num(0)},
    'stale wait failed bind copy unbind zero pixels add verdict','97d4465a0a6807bfcc042f18224dd08d556383ce17701bfa5960f2bf4f78c59f',
    probeNote+' The copied bytes are arbitrary values from 0 to 255. One arbitrary loop iteration stands for every pixel, with the running sum equal to the total of the earlier pixels by induction.',
    {holes:[...loopParts(pixelLoop).holes,sumInit,add1.right,verdict],step(k,f,n,pc){
      if(k==='stale'||k==='failed')b[k]=f.test(n);
      if(k==='zero'){f.set('sum',f.read(sumInit),pc);b.start=f.get('sum');}
      if(k==='pixels'){
        const h=header(f,n,K,pc);
        b.enter=h.enter;
        f.set('sum',num(partialAt(K)),pc);
        const r=iteration(f,n,pc,h.enter,'one arbitrary probe pixel');
        b.after=f.get('sum');
        f.set('sum',num(total),pc);
        return r;
      }
      if(k==='add'){
        const env={...f.env()};
        for(const x of all(add1.right,ts.isElementAccessExpression)){
          assert.equal(x.expression.getText(),'bytes');
          const idx=f.read(x.argumentExpression).code;
          b.indices.push(idx);env[x.getText()]=num(byteAt(idx));
        }
        f.set('sum',num(add(f.get('sum'),lower(add1.right,env).code)),pc);
        b.go=pc;
      }
      if(k==='verdict')b.verdict=f.test(n);
    }});
  const live=and(pending,not(lost)),signalled=or(eq(status,SIGNALED),eq(status,SATISFIED));
  t.prove('The probe reads back only while pending on a live context after its fence has signalled, answers undefined while the fence is pending and false after a failed wait, disposal or context loss',
    and(eq(bf.did('stale'),not(live)),not(b.stale),eq(bf.did('wait'),live),eq(bf.did('failed'),and(live,eq(status,FAILED))),not(b.failed),
      eq(and(bf.did('wait'),not(bf.did('failed')),not(bf.did('verdict'))),and(live,eq(status,TIMEOUT))),
      occurred(bf,'bind copy unbind zero verdict',and(live,signalled))));
  t.prove('The pixel loop runs once for each of the '+(side*side)+' pixels and adds its red, green and blue bytes but never alpha, so it ends with their exact total',
    and(eq(b.start,0),eq(b.enter,lt(K,side*side)),implies(b.go,and(eq(b.after,partialAt(add(K,1))),...b.indices.map(x=>between(x,0,size-1))))));
  t.prove('The probe reports black exactly when the mean of the '+(3*side*side)+' sampled colour channels is below 2 of 255',
    implies(bf.did('verdict'),eq(b.verdict,lt(total,2*3*side*side))));

  const disposeAt=t.bool('disposePending'),disarm=one(dispose,n=>ts.isBinaryExpression(n)&&n.left.getText()==='pending','disarm').right;
  const dsp=guarded(t,source,dispose,'dispose',{pending:flag(disposeAt)},'disarm unsync free','5f8c03fc02cfee09f8ddac70adcffd5168d03173b54ef207761687936844362d',probeNote,{holes:[disarm],step(k,f,n,pc){
    if(k==='disarm')f.set('pending',flag(f.test(disarm)),pc);
  }});
  t.prove('Dispose disarms the probe and deletes its fence and buffer only while it is pending, so a second dispose frees nothing and a later check answers false without waiting',
    and(occurred(dsp,'disarm unsync free',disposeAt),not(dsp.get('pending')),implies(eq(pending,dsp.get('pending')),and(bf.did('stale'),not(bf.did('wait'))))));
  return t;
}
export function probe(source){
  const t=probeClaims(source);
  t.facts=probeReplay(source);
  return t;
}

export function screensClaims(source){
  const tree=source.tree(screensFile),paint=fn(tree,'coverPainter');
  const t=new Theory('pass-screens','Cover painter selection and the empty painter');
  const library=t.bool('libraryRequested'),rejects=t.bool('libraryImportRejects');
  const last=paint.body.statements.at(-1);
  assert(ts.isReturnStatement(last)&&ts.isArrowFunction(last.expression)&&last.expression.parameters.length===0);
  const arrow=last.expression,body=arrow.body;
  assert(ts.isParenthesizedExpression(body)&&ts.isObjectLiteralExpression(body.expression));
  const object=body.expression,materials=field(object,'materials');
  assert(ts.isArrayLiteralExpression(materials)&&!materials.elements.some(ts.isSpreadElement));
  assert.deepEqual(object.properties.map(p=>p.name.getText()),['materials','update','dispose']);
  const g=guarded(t,source,paint,'coverPainter',{library:flag(library)},'load empty','93aac6d4f40338944390be24c009156c63ef10ffadab10b30179909a5ad5db40',
    'Module loading is modeled as one asynchronous step that either yields the library module or rejects. The empty painter factory is checked separately. Every production caller in the program inventory (room/index.ts and room/warm.ts) passes !!info.drone, which is translated; info is the room scene JSON, whose drone flags the replay reads.',
    {holes:[arrow],step(k,f,n,pc){
      if(k!=='load')return;
      assert.equal(n.getText(),"(await import('./library.ts')).createLibrary");
      const [fail,ok]=f.condition(pc,rejects,n,'library import rejection');
      return outcome('false',ok,fail);
    }});
  source.review('Empty cover painter',[arrow],'aef217cef99e1301bf16abe4ef6d686af9c2c152194333cc1243511ae5a79efc',[materials]);
  source.account(t,arrow,'callback at 40','body',{notes:'The factory takes no arguments and does not branch, so its result is characterized by translating the returned object literal: a fresh object whose materials list has as many entries as the literal, here none, and whose methods are empty. The replay calls it twice and checks fresh objects.'});
  for(const name of ['update','dispose']){
    const m=method(object,name);
    assert.equal(m.body.getText(),'{}');
    source.account(t,m,name,'shape',{notes:'An empty method of the empty painter. The room calls it on every frame or at disposal, and it does nothing and returns undefined, which the replay executes.'});
  }
  const count=materials.elements.length;
  const graph=source.tree('src/engine/room/graph.ts');
  const hide=one(graph,n=>ts.isIfStatement(n)&&n.expression.getText()==='!screens.materials.length','screen guard');
  assert.equal(hide.thenStatement.getText(),'{ o.visible = false; return; }');
  const next=hide.parent.statements[hide.parent.statements.indexOf(hide)+1];
  assert(next.getText().includes('% screens.materials.length'));
  source.record('Screen meshes without cover materials',[hide],undefined,'translated');
  const hidden=predicate(hide.expression,{'screens.materials.length':num(count)});
  t.prove('Covers load the library painter exactly when the room asks for a library, only that path can reject, and otherwise the empty painter factory is returned',
    and(eq(g.did('load'),library),eq(g.did('empty'),not(library)),eq(g.result.fail,and(library,rejects))));
  t.prove('The empty painter has no cover materials, so room dressing hides every screen mesh before it would index materials modulo their count',
    and(eq(count,0),hidden));
  const drone=t.bool('sceneHasDrone');
  const users=programFiles(source).filter(([p,text])=>p!==screensFile&&/\bcoverPainter\b/.test(text)).map(([p])=>p).sort();
  const calls=users.flatMap(p=>all(source.tree(p),n=>ts.isCallExpression(n)&&n.expression.getText()==='coverPainter'));
  assert(calls.length>0&&calls.every(c=>c.arguments.length===1));
  source.record('Cover painter call sites',calls,undefined,'translated');
  const asked=calls.map(c=>predicate(c.arguments[0],{'info.drone':flag(drone)}));
  t.prove('Rooms load and warm the library painter exactly when their scene has a drone',
    and(...asked.map(a=>implies(eq(library,a),eq(g.did('load'),drone)))));
  t.facts={callers:users,calls:calls.length};
  return t;
}
export async function screens(source){
  const t=screensClaims(source);
  t.facts={...t.facts,...await coverReplay(source)};
  return t;
}

export function pairClaims(source){
  const tree=source.tree(pairFile),pair=fn(tree,'pointPair');
  const t=new Theory('pass-pair','Paired lamp loop bound and lamp uniform array sizes');
  assert.equal(pair.body.statements.length,1);
  const ret=pair.body.statements[0];
  assert(ts.isReturnStatement(ret)&&ts.isTemplateExpression(ret.expression)&&ret.expression.templateSpans.length===1);
  const span=ret.expression.templateSpans[0],head=ret.expression.head.text,tail=span.literal.text;
  source.review('Paired lamp template',[pair],'52cda94e871ceb65358cc394980ce61df6eac3d4d4a91e851a48dedfab24398c',[span.expression]);
  assert(head.endsWith('for (int i = 0; i < ')&&tail.startsWith('; i++) {'));
  assert.equal(head.match(/\bfor\b/g).length,1);assert.equal(tail.match(/\bfor\b/g),null);
  const loop=tail.slice(0,tail.lastIndexOf('}',tail.lastIndexOf('}')-1));
  const indexed=[...tail.matchAll(/\b(u[A-Z][A-Za-z]*)\[([^\]]*)\]/g)];
  assert(indexed.length>0&&indexed.every(m=>m[2]==='i'&&m.index<loop.length));
  assert.deepEqual([...new Set(indexed.map(m=>m[1]))].sort(),['uLI','uLP','uLS']);
  const n=t.int('lampCount'),i=t.int('loopIndex'),bound=lower(span.expression,{lamps:num(n)});
  const mats=source.tree('src/engine/room/materials.ts'),live=fn(mats,'liveMat');
  const site=one(live,x=>ts.isCallExpression(x)&&x.expression.getText()==='pointPair','pointPair call');
  assert.equal(site.arguments.length,1);
  const pairs=local(live,'pairs').initializer;
  const list=local(mats,'LAMPS').initializer;
  assert(ts.isConditionalExpression(list)&&ts.isCallExpression(list.whenTrue)&&list.whenTrue.expression.getText()==='(info.lights || []).slice'&&list.whenFalse.getText()==='[]');
  const [from,cap]=list.whenTrue.arguments.map(a=>lower(a,{}).code);
  const liveRoom=t.bool('liveRoom'),lampsSkipped=t.bool('lampsSkipped'),sceneLights=t.int('sceneLights'),hasProbe=t.bool('roomHasProbe');
  t.assume(ge(sceneLights,0));
  const kept=predicate(list.condition,{LIVE:flag(liveRoom),"SKIP.has('lamps')":flag(lampsSkipped)});
  const upto=ite(le(sceneLights,cap),sceneLights,cap),roomLamps=t.int('roomLamps',ite(kept,ite(le(upto,from),0,sub(upto,from)),0));
  const skip=t.bool('pairSkipped'),gridded=t.bool('lampGridBuilt'),omni=t.bool('allOmni');
  const env={'lamps.length':num(n),'k.LAMPS.length':num(roomLamps),"SKIP.has('pair')":flag(skip),'k.lampGrid()':flag(gridded),'lamps.every(l => !l.dir)':flag(omni)};
  const enabled=predicate(pairs,env),passed=lower(site.arguments[0],env);
  const makePars=local(mats,'makeLivePars').initializer;
  assert(ts.isArrowFunction(makePars)&&ts.isBlock(makePars.body)&&makePars.body.statements.length===4);
  const [exit,counted,cached,answer]=makePars.body.statements;
  assert(ts.isIfStatement(exit)&&!exit.elseStatement);assert.equal(exit.thenStatement.getText(),"return '';");
  assert.equal(local(makePars,'n').parent.parent,counted);assert.equal(local(makePars,'n').initializer.getText(),'lamps.length');
  assert(cached.getText().startsWith('if (!liveParsCache.has(n)) liveParsCache.set(n, liveSpecPars('));
  assert.equal(answer.getText(),"return liveParsCache.get(n) ?? '';");
  const emitted=not(predicate(exit.expression,{LIVE:flag(liveRoom),probe:flag(hasProbe)}));
  const call=one(makePars,x=>ts.isCallExpression(x)&&x.expression.getText()==='liveSpecPars','liveSpecPars call');
  const lights=field(call.arguments[0],'lights');
  const refl=fn(source.tree('src/engine/reflections.ts'),'liveSpecPars');
  const NL=local(refl,'NL').initializer;
  const decl=one(refl,x=>ts.isTemplateExpression(x)&&x.head.text==='uniform vec3 uLP[','lamp uniform declaration');
  assert.deepEqual(decl.templateSpans.map(s=>s.expression.getText()),['NL','NL','NL','NL']);
  assert.deepEqual(decl.templateSpans.map(s=>s.literal.text),['], uLI[','], uLD[','], uLS[','];']);
  const guard=decl.parent;
  assert(ts.isConditionalExpression(guard)&&guard.condition.getText()==='NL');
  source.record('Lamp count sources for the paired loop',[site,pairs,list,makePars,NL,guard],undefined,'translated');
  const lightCount=lower(lights,{n:lower(local(makePars,'n').initializer,env)});
  const size=lower(NL,{lights:lightCount});
  const declared=predicate(guard.condition,{NL:size});
  t.assume(between(n,0,roomLamps));
  t.prove('Paired lamps are compiled only for between 1 and '+cap+' omnidirectional lamps without a lamp grid, which only a live room provides',
    implies(enabled,and(between(passed.code,1,cap),omni,not(gridded),liveRoom)));
  t.prove('Whenever paired lamps are compiled in a room with a probe, makeLivePars emits the lamp uniform arrays and the loop bound equals their declared size, so each index stays in bounds and every lamp is visited',
    implies(and(enabled,hasProbe),and(emitted,declared,eq(lower(span.expression,{lamps:passed}).code,size.code),implies(between(i,0,sub(bound.code,1)),and(le(0,i),lt(i,size.code))))));
  source.account(t,pair,'pointPair','body',{notes:'The function has one template span and no branches. The span is the lamp count and is translated, the rest of the GLSL text is pinned by the review. The count passed to it is at most the length of LAMPS, which the theory translates from its slice and its live-room condition, because a per-mesh list from lampsForMesh keeps each LAMPS entry at most once and the default list is LAMPS itself (assumed from lamps.ts and graph.ts). makeLivePars emits the lamp arrays only in a live room with a probe; the second claim takes the probe as a premise, which every shipped room meets because the packer merges probe.json into the scene info. Executions for every count from 1 to 16 check the produced text, and dressed rooms check the compiled shaders. GLSL compilation is outside the model.'});
  return t;
}
export function pair(source){
  const t=pairClaims(source);
  t.facts=pairExecutions(source);
  return t;
}

const bandNote='Three.js 0.181 semantics: BufferAttribute.count is the vertex count, Box3.expandByPoint grows a box to contain the point, Float32Array starts at zero, and a box expanded by at least one point has min at most max. Map get, set and the nullish operator follow ECMAScript. Arithmetic is exact real arithmetic: the heights and thresholds are float64 values and the band attribute stores the float32 rounding of each written value, which the replay compares with the oracle within a tolerance.';
export function bandsClaims(source){
  const tree=source.tree(bandsFile),measure=fn(tree,'measureBands'),root=fn(measure,'root');
  const vertex=local(measure,'vertex').initializer;
  const t=new Theory('pass-bands','Island merging, face joins, band thresholds and root finding','QF_LIRA');
  const N=t.int('vertexCount'),IC=t.int('indexCount'),indexed=t.bool('indexed'),hasAlias=t.bool('aliasFound'),alias=t.int('aliasValue');
  const Ka=t.int('aliasStep'),Kf=t.int('faceStep'),Km=t.int('measureStep'),Kw=t.int('writeStep'),hasBox=t.bool('boxFound');
  const [minY,maxY,minZ,maxZ]=['minY','maxY','minZ','maxZ'].map(k=>t.real('island'+k));
  t.assume(ge(N,0),ge(IC,0),ge(Ka,0),ge(Kf,0),ge(Km,0),ge(Kw,0),le(minY,maxY),le(minZ,maxZ));
  const [aliasLoop,faceLoop,measureLoop,writeLoop]=loops(measure);
  const link=one(aliasLoop.statement,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&n.left.getText()==='parent[i]','alias link').right;
  assert(ts.isBinaryExpression(link)&&link.operatorToken.kind===ts.SyntaxKind.QuestionQuestionToken&&link.left.getText()==='aliases.get(key)');
  const corners=all(faceLoop.statement,n=>ts.isCallExpression(n)&&n.expression.getText()==='vertex').map(c=>c.arguments[0]);
  assert.equal(corners.length,3);
  assert(ts.isBlock(faceLoop.statement)&&faceLoop.statement.statements.length===3);
  const [bind,...links]=faceLoop.statement.statements,firstCall=local(faceLoop,'first').initializer;
  assert(ts.isVariableStatement(bind)&&bind.declarationList.declarations[0].initializer===firstCall&&ts.isCallExpression(firstCall)&&firstCall.expression.getText()==='vertex');
  const joined=links.map(st=>{
    const e=expression(st);
    assert(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isElementAccessExpression(e.left)&&e.left.expression.getText()==='parent');
    assert(ts.isCallExpression(e.left.argumentExpression)&&e.left.argumentExpression.expression.getText()==='vertex');
    return e.right;
  });
  const R0=t.int('firstCornerRoot');
  const allocation=local(measure,'band').initializer;
  assert(ts.isNewExpression(allocation)&&allocation.expression.getText()==='THREE.BufferAttribute'&&allocation.arguments.length===2);
  const array=allocation.arguments[0];
  assert(ts.isNewExpression(array)&&array.expression.getText()==='Float32Array'&&array.arguments.length===1);
  const height=local(writeLoop,'height').initializer;
  const setter=one(writeLoop,n=>ts.isCallExpression(n)&&n.expression.getText()==='band.setXYZ','band write');
  const expanded=one(measureLoop,n=>ts.isCallExpression(n)&&n.expression.getText()==='point.fromBufferAttribute','vertex read').arguments[1];
  const s={corners:[],links:[]};
  const f=guarded(t,source,measure,'measureBands',{'position.count':num(N),i:num(0),count:num(0),first:num(0),box:flag('false'),height:real('0.0'),
    'max.y':real(maxY),'min.y':real(minY),'max.z':real(maxZ),'min.z':real(minZ)},
    'attributes forest scratch alias key link remember root vertex corners faces first join1 join2 bounds measure find lookup allocate expand band write box height set attach',
    'c91930b9eb7c232e8fa8b88e6fb993937de6388f7757fc279406c3aec228b4be',bandNote+' One arbitrary iteration of each loop stands for every iteration. Alias lookups return an earlier vertex index, which the stored values maintain by induction. The value vertex returns for the first corner is an opaque root, firstCornerRoot. Each join writes it into the parent slot of a later corner\'s root (structure asserted, value translated); linking one root under another keeps the forest acyclic, which is argued and not proved. The box read for a vertex is the island box its own position expanded, because root only shortens paths. root is checked separately.',
    {holes:[root,...[aliasLoop,faceLoop,measureLoop,writeLoop].flatMap(n=>loopParts(n).holes),link.right,...corners,...joined,array.arguments[0],allocation.arguments[1],height,...setter.arguments,expanded],
      step(k,f,n,pc){
        if(k==='alias'){const h=header(f,n,Ka,pc);s.alias=h;return iteration(f,n,pc,h.enter,'one arbitrary vertex to merge');}
        if(k==='link'){s.parent=ite(hasAlias,alias,f.read(link.right).code);s.linkPc=pc;}
        if(k==='corners'){
          assert.equal(n.declarationList.declarations[0].initializer.getText(),'geometry.index?.count ?? position.count');
          f.set('count',num(ite(indexed,IC,N)),pc);
        }
        if(k==='faces'){const h=header(f,n,Kf,pc);s.face=h;return iteration(f,n,pc,h.enter,'one arbitrary triangle');}
        if(['first','join1','join2'].includes(k)){s.corners.push(f.read(corners[s.corners.length]).code);s.facePc=pc;}
        if(k==='first')f.set('first',num(R0),pc);
        if(k==='join1'||k==='join2')s.links.push(f.read(joined[s.links.length]).code);
        if(k==='measure'){const h=header(f,n,Km,pc);s.measure=h;return iteration(f,n,pc,h.enter,'one arbitrary vertex to measure');}
        if(k==='lookup')f.set('box',flag(hasBox),pc);
        if(k==='allocate')f.set('box',flag('true'),pc);
        if(k==='expand'){s.expanded=f.read(expanded).code;s.measurePc=pc;}
        if(k==='band'){s.size=f.read(array.arguments[0]).code;s.item=f.read(allocation.arguments[1]).code;}
        if(k==='write'){const h=header(f,n,Kw,pc);s.write=h;return iteration(f,n,pc,h.enter,'one arbitrary vertex to write');}
        if(k==='height')f.set('height',f.read(height),pc);
        if(k==='set')s.args=setter.arguments.map(a=>f.read(a).code);
      }});
  const tall=sub(maxY,minY);
  t.prove('Every vertex joins the vertex first recorded under its position key, which is itself or an earlier vertex, so the merged islands start without cycles',
    and(eq(s.alias.enter,lt(Ka,N)),eq(s.alias.I,Ka),implies(and(s.linkPc,implies(hasAlias,between(alias,0,sub(Ka,1)))),
      and(le(0,s.parent),le(s.parent,Ka),implies(not(hasAlias),eq(s.parent,Ka))))));
  t.prove('The face loop visits every complete triangle once, takes its three consecutive corners in range, and writes the root of the first corner into the parent slot of the second and third',
    and(eq(s.face.enter,lt(add(mul(3,Kf),2),f.get('count'))),implies(s.facePc,and(eq(s.corners[0],mul(3,Kf)),eq(s.corners[1],add(s.corners[0],1)),
      eq(s.corners[2],add(s.corners[0],2)),lt(s.corners[2],ite(indexed,IC,N)),eq(s.links[0],R0),eq(s.links[1],R0)))));
  t.prove('Each vertex expands the box of its own island, which is created on first use',
    and(eq(s.measure.enter,lt(Km,N)),eq(s.measure.I,Km),implies(s.measurePc,eq(s.expanded,Km)),eq(f.did('allocate'),and(f.did('find'),not(hasBox))),eq(f.did('expand'),f.did('find'))));
  t.prove('A vertex gets band data exactly when its island is between 0.001 and 0.05 tall, the band attribute holds one triple per vertex, and it is always attached',
    and(eq(s.write.enter,lt(Kw,N)),eq(f.did('set'),and(f.did('height'),le('0.001',tall),le(tall,'0.05'))),eq(s.size,mul(s.item,N)),eq(s.item,3),f.did('attach')));
  const [at,centre,half,depth]=s.args;
  t.prove('A band spans exactly the vertical extent of its island and stores half its depth capped at 0.026',
    implies(f.did('set'),and(eq(at,Kw),eq(sub(centre,half),minY),eq(add(centre,half),maxY),between(half,'0.0005','0.025'),
      le('0.0',depth),le(depth,'0.026'),le(depth,mul(sub(maxZ,minZ),'0.5')))));

  const I=t.int('rootNode'),P1=t.int('rootParent'),P2=t.int('rootGrandparent'),D=t.int('rootDepth'),D1=t.int('parentDepth'),D2=t.int('grandparentDepth');
  const Iend=t.int('rootExitNode'),Pend=t.int('rootExitParent'),Gend=t.int('rootExitGrandparent');
  const forest=and(ge(D,0),ge(D1,0),ge(D2,0),eq(eq(I,P1),eq(D,0)),eq(eq(P1,P2),eq(D1,0)),implies(ne(I,P1),eq(D1,sub(D,1))),implies(ne(P1,P2),eq(D2,sub(D1,1))),implies(eq(P1,P2),eq(D2,D1)));
  const climb=one(root,ts.isWhileStatement,'root loop'),halving=expression(climb.statement),answer=root.body.statements.at(-1).expression;
  const r={};
  const rf=guarded(t,source,root,'root',{i:num(I),'parent[i]':num(P1),'parent[parent[i]]':num(P2)},'climb halve give','138687ed20f4252269e2344454bb32a50c82edcd725ac70f1e5f2ecbcf43fb59',
    'The parent array encodes a forest. Depths count the steps to the root. One arbitrary loop step stands for every step; at the exit the loop test is false for the final node and its parent.',
    {holes:[climb.expression,halving,answer],step(k,f,n,pc){
      if(k==='climb'){
        r.test=f.test(climb.expression);
        const res=iteration(f,n,pc,r.test,'one arbitrary halving step');
        f.set('i',num(Iend),pc);f.set('parent[i]',num(Pend),pc);f.set('parent[parent[i]]',num(Gend),pc);
        r.exit=f.test(climb.expression);
        return res;
      }
      if(k==='halve'){
        const [key,inner]=assignment(halving),[key2,value]=assignment(inner);
        assert.equal(key,'i');assert.equal(key2,'parent[i]');
        const v=f.read(value);
        f.set('parent[i]',v,pc);f.set('i',v,pc);
        r.moved=f.get('i');r.repointed=f.get('parent[i]');r.go=pc;
      }
      if(k==='give')r.value=f.read(n).code;
    }});
  t.prove('Each step of root repoints the node to its grandparent and moves there, strictly lowering the depth, so root terminates and returns a node that is its own parent',
    and(implies(and(forest,r.go),and(eq(r.moved,P2),eq(r.repointed,P2),lt(D2,D),ge(D2,0))),implies(and(rf.did('give'),not(r.exit)),eq(r.value,Pend))));
  assert.equal(vertex.body.getText(),'root(geometry.index?.getX(i) ?? i)');
  source.account(t,vertex,'vertex','shape',{notes:'vertex delegates to root on the index entry of a corner, or on the corner itself for unindexed geometry. The bands replay executes it on indexed and unindexed meshes.'});
  return t;
}
export function bands(source){return bandsClaims(source);}

export async function passes(source){
  const t=timer(source),p=probe(source),c=await screens(source),pr=pair(source),b=bandsClaims(source);
  const rooms=await roomReplays(source);
  pr.facts={...pr.facts,rooms:rooms.pairs};
  b.facts=rooms.bands;
  return [t,p,c,pr,b];
}
