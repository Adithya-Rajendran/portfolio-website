// Request lifecycle from speculative scene fetch through the model loader.
import assert from 'node:assert/strict';
import { fn, local, ts, call, all } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment, effectValue } from '../lib/control.mjs';
import { Theory, and, or, eq, ne, not, ite, op, implies, between } from '../lib/logic.mjs';
import { flag, num } from '../lib/translate.mjs';
import { modelFile } from './ownership.mjs';

function http(source,tree) {
  const t=new Theory('transport','Scene HTTP errors and model decoding');
  const read=fn(tree,'readScene'), load=fn(tree,'loadModel');
  const network=t.bool('networkFailure'), httpOK=t.bool('httpOK'), invalid=t.bool('jsonRejected');
  const f=new Flow(t,source,read,'readScene',{'response.ok':flag(httpOK)});
  f.action=(stmt,pc,item)=>{
    assert(ts.isVariableStatement(stmt));
    const init=local(stmt,'response').initializer;
    assert(ts.isAwaitExpression(init));
    const fetch=call(init,'fetch');
    assert.equal(fetch.arguments[0].getText(),'`${base}/scene.json`');
    assert.equal(effectValue(fetch.arguments[1],'cache').getText(),"'no-cache'");
    assert.equal(effectValue(fetch.arguments[1],'signal').getText(),'signal');
    item.effect='fetch';
    f.emit('fetch',pc);
    return f.mayThrow(stmt,pc,network,'request rejection');
  };
  f.thrown=(n,pc,item)=>{
    assert(ts.isNewExpression(n)&&n.expression.getText()==='Error');
    item.effect='throw HTTP error';
    f.emit('error',pc);
  };
  f.returned=(n,pc,item)=>{
    assert.equal(n.getText(),'response.json()');
    item.effect='parse JSON';
    f.emit('parse',pc);
  };
  const output=f.run('control','The fetch and JSON promises may reject. Non-OK responses raise an error without parsing the body.');
  const parsed=t.bool('sceneAvailable',and(output.done,not(invalid)));
  t.prove('Every direct scene read makes one request with the supplied signal',and(f.did('fetch'),f.once('fetch')));
  t.prove('HTTP errors never enter the JSON parser',and(eq(f.did('error'),and(not(network),not(httpOK))),
    eq(f.did('parse'),and(not(network),httpOK))));
  t.prove('A scene result requires network, HTTP and JSON success',eq(parsed,and(not(network),httpOK,not(invalid))));
  const badBytes=t.bool('bytesRejected'), aborted=t.bool('abortedAtLoad'), bytes=t.bool('decompressed');
  const g=new Flow(t,source,load,'loadModel',{bytes:flag(bytes)});
  g.action=(stmt,pc,item)=>{
    if (ts.isVariableStatement(stmt)) {
      assert.equal(stmt.getText(),'const bytes = await model.bytes;');
      item.effect='await bytes';
      return g.mayThrow(stmt,pc,badBytes,'byte rejection');
    }
    assert.equal(expression(stmt).getText(),'model.signal?.throwIfAborted()');
    item.effect='check cancellation';
    return g.mayThrow(stmt,pc,aborted,'cancellation');
  };
  g.returned=(n,pc,item)=>{
    assert(ts.isCallExpression(n));
    const op=n.expression.getText();
    if (op==='loader.parseAsync') assert.deepEqual(n.arguments.map(a=>a.getText()),['bytes',"model.url.slice(0, model.url.lastIndexOf('/') + 1)"]);
    else assert.equal(n.getText(),'loader.loadAsync(model.url)');
    item.effect=op;
    g.emit(op,pc);
  };
  const result=g.run('control','The loader promise returned by parseAsync or loadAsync belongs to the loader and may itself reject.');
  const parse=g.did('loader.parseAsync'),fetch=g.did('loader.loadAsync'), allowed=and(not(badBytes),not(aborted));
  t.prove('A rejected byte source or cancelled model reaches neither loader operation',
    and(eq(result.fail,not(allowed)),implies(not(allowed),and(not(parse),not(fetch)))));
  t.prove('A live model goes to exactly one loader operation according to byte availability',
    and(eq(parse,and(allowed,bytes)),eq(fetch,and(allowed,not(bytes)))));
  return t;
}

function preload(source,tree) {
  const prime=fn(tree,'primeRoom');
  const t=new Theory('preload','Single-use first request and delayed compression callback');
  const first=t.int('first'), fresh=t.int('newIdentity'), seen=t.int('slotAtCallback');
  const sceneOK=t.bool('sceneOK'), compressed=t.bool('hasGzip');
  t.assume(op('>=',first,0),op('>=',seen,0),op('>=',fresh,2),ne(fresh,first));
  const f=new Flow(t,source,prime,'primeRoom',{first:num(first),request:num(fresh),undefined:num(0)});
  let callback,onError;
  f.action=(stmt,pc,item)=>{
    if (ts.isVariableStatement(stmt)) {
      const [d]=stmt.declarationList.declarations;
      const name=d.name.getText();
      assert.equal(stmt.declarationList.declarations.length,1);
      if (name==='base') assert.equal(d.initializer.getText(),'`assets/${id}`');
      else if (name==='controller') assert.equal(d.initializer.getText(),'new AbortController()');
      else {
        assert.equal(name,'request');
        assert.equal(d.initializer.getText(),'{ base, reading: readScene(base, controller.signal), controller }');
      }
      item.effect=name; f.emit(name,pc);
    } else {
      const e=expression(stmt);
      if(ts.isBinaryExpression(e)) {
        const [left,right]=assignment(e);
        assert.equal(left,'first');
        f.set(left,f.read(right),pc);
        item.effect='own slot';f.emit('own',pc);
      } else {
        assert(ts.isVoidExpression(e));
        const down=call(e,'request.reading.then');
        callback=down.arguments[0];
        onError=e.expression.arguments[0];
        assert.equal(onError.getText(),'() => {}');
        item.effect='attach callback';f.emit('attach',pc);
      }
    }
    return outcome(pc);
  };
  f.run('control','The first slot distinguishes undefined, consumed null and live request identity.');
  const start=eq(first,0);
  t.prove('Exactly one untouched slot permits creation, installation and callback registration',
    and(...['base','controller','request','own','attach'].map(n=>and(eq(f.did(n),start),f.once(n))),
      eq(f.get('first'),ite(start,fresh,first))));
  const g=new Flow(t,source,callback,'primeRoom.then',{first:num(seen),request:num(fresh),gzip:flag(compressed)});
  g.action=(stmt,pc,item)=>{
    if(ts.isVariableStatement(stmt)){
      assert.equal(call(stmt,'roomDetail').arguments[0].getText(),'base');
      item.effect='detail';g.emit('detail',pc);
    } else {
      const [left,right]=assignment(expression(stmt));
      assert.equal(left,'request.packed');
      assert.equal(effectValue(right,'url').getText(),'gzip');
      assert.equal(effectValue(right,'bytes').getText(),"unpackGLB(gzip, { priority: 'low', signal: controller.signal })");
      item.effect='pack';g.emit('pack',pc);
    }
    return outcome(pc);
  };
  g.run('control','The callback is checked at the time it runs. A rejected scene calls the empty failure handler instead.');
  const execute=and(f.did('attach'),sceneOK);
  assert.equal(onError.body.statements.length,0);
  source.account(t,onError,'primeRoom.catch','body',{notes:'Empty callback with no writes or throw. Rejection cannot reach the success callback.'});
  t.prove('A rejected initial scene cannot launch the packing callback',
    implies(not(sceneOK),not(and(execute,g.did('pack')))));
  t.prove('Only the same live first request may compute the speculative detail',
    eq(g.did('detail'),eq(seen,fresh)));
  t.prove('Speculative decompression requires a fulfilled scene, unchanged owner and gzip path',
    eq(and(execute,g.did('pack')),and(start,sceneOK,eq(seen,fresh),compressed)));
  t.cover('A consumed slot can suppress a delayed result',and(execute,eq(seen,1),compressed,not(g.did('pack'))));
  return t;
}

function files(source,tree) {
  const read=fn(tree,'roomFiles');
  const t=new Theory('fetch','Ownership, retry and cancellation across roomFiles');
  const first=t.int('initialSlot'), base=t.int('base'), old=t.int('originalBase');
  const signal=t.bool('withSignal'), cancel=t.int('abortStep'), badPrime=t.bool('primeRejected'), badRead=t.bool('freshRejected');
  const packed=t.int('packedURL'), gzip=t.int('desiredURL'), has=op('>=',first,2);
  const same=and(has,eq(base,old)), stopped=stage=>and(signal,op('<=',cancel,stage));
  t.assume(op('>=',first,0),op('>',base,0),op('>',old,0),between(cancel,0,3),op('>=',packed,0),op('>=',gzip,0),
    implies(ne(packed,0),has));
  const f=new Flow(t,source,read,'roomFiles',{
    first:num(first),null:num(1),request:flag(has),'request.base':num(old),'request?.base':num(ite(has,old,0)),base:num(base),
    signal:flag(signal),'signal.aborted':flag(stopped(0)),'request?.packed':flag(ne(packed,0)),
    'request.packed.url':num(packed),'request?.packed?.url':num(packed),gzip:num(gzip),
  });
  const fresh=local(read,'fresh').initializer;
  const starts=local(read,'info').initializer;
  const choice=all(starts,ts.isConditionalExpression)[0];
  assert(ts.isAwaitExpression(starts));
  assert.equal(choice.whenTrue.getText(),'request.reading.catch(fresh)');
  assert.equal(choice.whenFalse.getText(),'fresh()');
  const reuse=t.bool('usePrimedScene',f.test(choice.condition));
  const retry=t.bool('invokeFresh',or(not(reuse),badPrime));
  const aborted=t.bool('abortedWhenFresh',ite(reuse,stopped(1),stopped(0)));
  const g=new Flow(t,source,fresh,'roomFiles.fresh');
  g.action=(stmt,pc,item)=>{
    assert.equal(expression(stmt).getText(),'signal?.throwIfAborted()');
    item.effect='preflight';return g.mayThrow(stmt,pc,aborted,'preflight cancellation');
  };
  g.returned=(expr,pc,item)=>{
    assert.equal(expr.getText(),'readScene(base, signal)');
    item.effect='readScene';g.emit('readScene',pc);
  };
  const direct=g.run('control','Preflight is sampled at the initial read or after a rejected speculative read.');
  const error=t.bool('noScene',and(retry,or(direct.fail,badRead)));
  const cached=t.bool('compressedAlready',ne(packed,0));
  f.action=(stmt,pc,item)=>{
    const emit=(name,guard=pc)=>{item.effect=name;f.emit(name,guard);};
    if(ts.isVariableStatement(stmt)){
      assert.equal(stmt.declarationList.declarations.length,1);
      const d=stmt.declarationList.declarations[0], name=d.name.getText();
      if (name==='request') {assert.equal(d.initializer.getText(),'first');emit('claim');}
      else if (name==='fresh') emit('define fresh');
      else if (name==='info') {
        emit('await scene');
        return f.mayThrow(stmt,pc,error,'scene rejection');
      } else if (name==='{ url, gzip, shadowSize }') {
        assert.equal(d.initializer.getText(),'roomDetail(base, info, software)');
        emit('detail');
      } else {
        assert.equal(name,'bytes');
        const [outer,inner]=all(d,ts.isConditionalExpression);
        assert.equal(outer.whenFalse.getText(),'null');
        assert.equal(inner.whenTrue.getText(),'request.packed.bytes');
        assert.equal(inner.whenFalse.getText(),"unpackGLB(gzip, { priority: 'auto', signal })");
        const [yes]=f.condition(pc,f.test(outer.condition),outer,'compressed URL');
        const [cache,download]=f.condition(yes,f.test(inner.condition),inner,'compressed reuse');
        emit('cachedBytes',cache);emit('downloadBytes',download);
      }
      return outcome(pc);
    }
    const e=expression(stmt);
    if (ts.isBinaryExpression(e)) {
      const [left,right]=assignment(e);
      assert.equal(left,'first');
      f.set(left,f.read(right),pc);
      emit('consume');
    } else {
      const name=e.expression.getText();
      if (name==='signal?.throwIfAborted') {
        emit('check signal');
        return f.mayThrow(stmt,pc,stopped(2),'cancellation after scene');
      }
      if (name==='signal.addEventListener') {
        assert.equal(e.getText(),"signal.addEventListener('abort', () => request.controller.abort(), { once: true })");
        emit('subscribe');
      } else {assert.equal(name,'request.controller.abort');emit('abort');}
    }
    return outcome(pc);
  };
  f.returned=(expr,pc,item)=>{
    assert.equal(expr.getText(),'{ info, shadowSize, model: { url, bytes, signal } }');
    item.effect='return files';f.emit('return files',pc);
  };
  const result=f.run('control','Network promises may fail. The signal can change during either wait. The returned byte promise is consumed by loadModel. Handles are compared by identity.');
  const did=n=>f.did(n);
  const registration=call(read,'signal.addEventListener');
  const handler=registration.arguments[1];
  assert(ts.isArrowFunction(handler)&&ts.isCallExpression(handler.body));
  assert.equal(handler.body.expression.getText(),'request.controller.abort');
  assert.equal(effectValue(registration.arguments[2],'once').getText(),'true');
  source.account(t,handler,'forwardAbort','body',{notes:'The registered operation aborts the captured controller once when its signal fires.'});
  const forwarded=t.bool('forwardedAbort',and(did('subscribe'),stopped(2)));
  t.prove('A forwarded abort reaches only the matching initial request',
    implies(forwarded,and(same,signal,not(stopped(0)))));
  t.cover('The linked abort listener can fire after subscription',forwarded);
  const expectedReady=and(not(stopped(2)),or(and(same,not(badPrime)),not(badRead)));
  t.prove('Every request consumes the speculative slot even on cancellation or failure',
    and(did('claim'),did('consume'),eq(f.get('first'),1)));
  t.prove('Only a matching speculative request can be observed, and only until its first rejection',
    and(eq(reuse,same),eq(retry,or(not(same),badPrime))));
  t.prove('An already cancelled retry does not start a fresh network read',
    eq(and(retry,g.did('readScene')),and(retry,not(aborted))));
  t.prove('Only a live matching request gets a future abort listener',
    eq(did('subscribe'),and(same,signal,not(stopped(0)))));
  t.prove('Abort requests select another base, prior cancellation or incompatible packed data',
    eq(did('abort'),or(and(has,ne(base,old)),and(same,stopped(0)),and(expectedReady,cached,ne(packed,gzip)))));
  t.prove('Success means a noncancelled scene with a successful direct read or reusable promise',
    and(eq(result.done,expectedReady),eq(did('detail'),expectedReady),eq(did('return files'),expectedReady)));
  t.prove('Only a nonempty matching URL reaches the cached byte branch',
    eq(did('cachedBytes'),and(expectedReady,cached,eq(gzip,packed))));
  t.prove('A fresh byte request requires success and an unmatched nonempty compressed URL',
    eq(did('downloadBytes'),and(expectedReady,ne(gzip,0),ne(gzip,packed))));
  t.cover('A speculative failure can succeed by retry',and(same,badPrime,did('return files')));
  t.cover('A signal can interrupt a failed speculative read before fallback',and(same,badPrime,signal,eq(cancel,1),not(g.did('readScene'))));
  return t;
}

export function pipeline(source) {
  const tree=source.tree(modelFile);
  return [http(source,tree),preload(source,tree),files(source,tree)];
}
