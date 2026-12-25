// Progressive texture assembly, prefix caching and complete unrolling of the three detail levels.
import assert from 'node:assert/strict';
import { method, local, ts, one, all, fragment } from '../lib/source.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { Theory, between, eq, or, and, op, ite, implies, not } from '../lib/logic.mjs';
import { bundleClasses } from './bundles.mjs';

const minus='(- 1)',lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),plus=x=>op('+',x,1);
function extend(source,root){
  const t=new Theory('extension','Progressive texture level selection and prefix sharing');
  const ctor=one(root,ts.isConstructorDeclaration,'source constructor'),node=method(root,'extend');
  const start=t.bool('startAvailable'),mid=t.bool('midAvailable'),tail=t.bool('tailAvailable');
  const [hasStart,keys,max]=ctor.body.statements.map(n=>n.expression);
  assert.equal(ctor.body.statements.length,3);assert.equal(keys.getText(),"this.keys = [name, name + '.mid', name + '.tail']");
  const has=predicate(hasStart.right,{"bundles.index[name + '.start']":flag(start)});
  const top=t.int('maxLevel',lower(max.right,{'bundles.index[this.keys[2]]':flag(tail),'bundles.index[this.keys[1]]':flag(mid)}).code);
  const x=t.int('level'),pending=t.bool('alreadyPending'),prefix=t.bool('hasPrefix'),error=t.bool('assemblyRejected');
  t.assume(between(x,minus,top));
  const env={level:num(x),'this.max':num(top),'this.hasStart':flag(has),loading:flag(pending)};
  const [init,existing,key,head,task,terminal,cache]=node.body.statements;
  assert.equal(node.body.statements.length,7);
  const slot=lower(local(init,'slot').initializer,env).code;
  assert.equal(local(init,'loading').initializer.getText(),'this.pending[slot]');
  assert.equal(existing.thenStatement.getText(),'return loading;');
  const name=local(key,'key').initializer;
  assert.equal(name.whenTrue.getText(),"this.name + '.start'");assert.equal(name.whenFalse.getText(),'this.keys[level]');
  const isStart=predicate(name.condition,env);
  const previous=local(head,'head').initializer;
  assert.equal(previous.left.getText(),'this.prefix');assert.equal(previous.operatorToken.getText(),'??');
  const request=previous.right.expression;
  assert.equal(request.whenTrue.getText(),'this.extend(-1)');assert.equal(request.whenFalse.getText(),'undefined');
  assert.equal(task.getText(),'const task = this.bundles.bytes(key, head);');
  assert.equal(terminal.thenStatement.getText(),'return task;');
  const reuse=predicate(existing.expression,env),allocate=not(reuse),first=and(allocate,not(prefix),predicate(request.condition,env));
  const full=and(allocate,predicate(terminal.expression,env)),remember=and(allocate,not(full));
  assert.equal(cache.expression.left.getText(),'this.pending[slot]');
  assert.equal(cache.expression.right.expression.name.text,'finally');
  const [save,clear]=all(cache,ts.isArrowFunction);
  assert.deepEqual(save.body.statements.map(n=>n.getText()),['this.prefix = bytes;','this.through = level;','return bytes;']);
  assert.equal(clear.body.getText(),'{ this.pending[slot] = undefined; }');
  const was=t.int('previousThrough');
  const next=ite(and(remember,not(error)),x,was);
  t.prove('Only existing index entries select higher levels, with the tail taking precedence',
    and(eq(top,ite(tail,2,ite(mid,1,0))),between(top,0,2),eq(has,start)));
  t.prove('Start, base, middle and tail use disjoint consecutive cache slots within zero through three',
    and(between(slot,0,3),eq(slot,plus(x)),eq(isStart,eq(x,minus))));
  t.prove('A pending request is reused without another file request',and(eq(reuse,pending),implies(pending,not(allocate))));
  t.prove('Only a missing prefix on a fresh base request can recursively request the optional start',
    eq(first,and(not(pending),not(prefix),eq(x,0),start)));
  t.prove('A recursive extension strictly decreases the level and cannot recurse again',
    implies(first,and(lt(minus,x),not(predicate(request.condition,{...env,level:num(minus)})))));
  t.prove('Only successful intermediate levels replace the saved prefix and through marker',
    and(eq(remember,and(not(pending),lt(x,top))),eq(next,ite(and(not(pending),lt(x,top),not(error)),x,was))));
  t.cover('A complete texture can be returned without saving it as the prefix',and(full,not(remember)));
  t.cover('A failed intermediate extension can leave the old level in place',and(remember,error,eq(next,was)));
  for(const [fn,name,scope] of [[ctor,'TextureSource','body'],[node,'extend','control'],[save,'cachePrefix','shape'],[clear,'clearExtension','shape']])
    source.account(t,fn,name,scope,{notes:'One extension across a finite three-level index and optional start. Promise handlers settle once. Concurrent callers can share the same intermediate request. The complete file is returned directly. Index integrity and byte decoding are independent contracts.'});
  return t;
}

function reading(source,root){
  const t=new Theory('mip-read','Texture read loop, early rejection and full-detail return');
  const read=method(root,'read'),start=method(root,'start');
  const [init,loop,drop,missing,ret]=read.body.statements;
  assert.equal(read.body.statements.length,5);
  assert(ts.isForStatement(loop));assert.equal(loop.incrementor.getText(),'i++');
  assert.equal(loop.statement.statements.length,2);
  const [load,offer]=loop.statement.statements;
  assert.equal(load.getText(),'const bytes = await this.extend(i);');
  assert.equal(offer.thenStatement.getText(),'return [bytes, 0];');
  assert.equal(drop.getText(),'const drop = this.bundles.index[this.keys[level]][3];');
  assert(ts.isThrowStatement(missing.thenStatement));assert.equal(ret.getText(),'return [this.prefix, drop];');
  const max=t.int('max'),wanted=t.int('requested'),through=t.int('cachedThrough'),bad=t.int('failureOrdinal');
  const saved=t.bool('savedPrefix'),omit=t.bool('positiveDrop');
  t.assume(between(max,0,2),between(wanted,0,2),between(through,minus,op('-',max,1)),between(bad,0,3),implies(le(0,through),saved));
  const env={'this.through':num(through),'this.max':num(max),detail:num(wanted)};
  const level=t.int('target',lower(local(init,'level').initializer,env).code);
  let i=t.int('initialIndex',lower(local(loop.initializer,'i').initializer,env).code);
  let active='true',prefix=saved;
  const full=[],calls=[],fails=[];
  t.prove('The requested level is clamped to the available maximum',
    and(eq(level,ite(le(wanted,max),wanted,max)),between(level,0,max)));
  for(let n=0;n<3;n++){
    const bindings={...env,i:num(i),level:num(level)};
    const step=t.bool('extend'+n,and(active,predicate(loop.condition,bindings)));
    const rejected=and(step,eq(bad,n+1)),ok=and(step,not(rejected));
    const last=t.bool('returnFull'+n,and(ok,predicate(offer.expression,bindings)));
    full.push(last);fails.push(rejected);calls.push({i,step});
    t.prove('Extension '+(n+1)+' addresses exactly the next uncached level within the requested range',
      implies(step,and(eq(i,op('+',through,n+1)),between(i,0,level))));
    t.cover('The loop can perform extension '+(n+1),step);
    active=t.bool('noReturn'+n,and(active,not(or(last,rejected))));
    prefix=t.bool('prefix'+n,or(prefix,and(ok,not(last))));
    i=t.int('nextIndex'+n,ite(and(ok,not(last)),plus(i),i));
  }
  const failure=or(...fails),complete=or(...full);
  const invalid=and(active,predicate(missing.expression,{'this.prefix':flag(prefix),drop:flag(omit)}));
  t.prove('Three extensions exhaust the loop on every input, including an empty initial cache',
    implies(active,lt(level,i)));
  t.prove('The first failed extension precludes all subsequent requests',
    and(...fails.slice(0,-1).map((f,k)=>implies(f,and(...calls.slice(k+1).map(c=>not(c.step)))))));
  t.prove('Only a fulfilled request for the maximum level returns a full buffer with no dropped levels',
    eq(complete,and(not(failure),eq(level,max))));
  t.prove('The partial return always has a prefix and rejects a missing drop count',
    and(implies(active,prefix),eq(invalid,and(active,not(omit)))));
  t.prove('Already cached lower detail needs no additional file',
    eq(not(calls[0].step),le(level,through)));
  const [fallback,span,guard,bytes,result]=start.body.statements;
  assert.equal(start.body.statements.length,5);
  assert.equal(fallback.thenStatement.getText(),'return this.read(0);');
  assert.equal(span.getText(),"const [, , size, drop] = this.bundles.index[this.name + '.start'];");
  assert.equal(bytes.getText(),'const bytes = this.prefix ?? await this.extend(-1);');
  assert(ts.isThrowStatement(guard.thenStatement));
  const has=t.bool('separateStart'),safe=t.bool('dropSafe'),value=t.int('startDrop'),base=t.int('baseDrop');
  const direct=predicate(fallback.expression,{'this.hasStart':flag(has)});
  const reject=predicate(guard.expression,{'Number.isSafeInteger(drop)':flag(safe),drop:num(value),'this.bundles.index[this.name][3]':num(base)});
  const length=t.int('prefixSize'),size=t.int('startSize');
  t.assume(between(size,1,length));
  const [choice,dropCount]=result.expression.elements;
  assert.equal(choice.whenTrue.getText(),'bytes');assert.equal(choice.whenFalse.getText(),'bytes.slice(0, size)');assert.equal(dropCount.getText(),'drop');
  const use=predicate(choice.condition,{'bytes.byteLength':num(length),size:num(size)});
  t.prove('An independent start is used only when its integer drop exceeds the base drop',
    and(eq(direct,not(has)),eq(and(not(direct),not(reject)),and(has,safe,lt(base,value)))));
  t.prove('A longer stored prefix is truncated exactly to the requested start length',
    and(eq(ite(use,length,size),size),eq(use,eq(length,size))));
  t.cover('A cached higher prefix may satisfy a lower requested tier',and(active,lt(level,through),omit));
  t.cover('An invalid optional start can be rejected',and(has,reject));
  source.account(t,read,'read','body',{notes:'Unrolls all three possible extensions. The maximum level is 0, 1 or 2. A cached intermediate level has a prefix and through is less than the maximum. Each extension may reject. This checks buffer selection and drop classification, not KTX2 parser behavior.'});
  source.account(t,start,'start','body',{notes:'A separate fulfilled prefix has at least its declared start length. Number.isSafeInteger is the actual Boolean classification. Index names and base entries exist.'});
  return t;
}

export function detailClaims(source){
  const [,root]=bundleClasses(source);
  return [extend(source,root),reading(source,root)];
}

export async function detail(source){
  const [bundles,root]=bundleClasses(source),theories=detailClaims(source);
  const {TextureBundles,TextureSource}=fragment([bundles,root],['TextureBundles','TextureSource']);
  let runs=0;
  for(let max=0;max<3;max++)for(const start of [false,true])for(const order of [[0,1,2],[2,1,0],[1,0,2]]){
    const index={};
    if(start)index['name.start']=[0,0,1,max+1];
    for(let i=0;i<=max;i++)index['name'+['','.mid','.tail'][i]]=[i+1,0,1,max-i];
    const b=new TextureBundles(index,async n=>Uint8Array.of(n).buffer),stream=new TextureSource(b,'name');
    assert.equal(stream.max,max);assert.equal(stream.hasStart,start);
    const [initial,drop]=await stream.start();
    assert.deepEqual([...new Uint8Array(initial)],[start?0:1]);
    assert.equal(drop,start?max+1:max);
    for(const detail of order){
      const [data,d]=await stream.read(detail),level=Math.min(max,detail);
      assert.equal(d,max-level);
      const values=[...(start?[0]:[]),...Array.from({length:level+1},(_,n)=>n+1)];
      assert.deepEqual([...new Uint8Array(data)].slice(0,values.length),values);
    }
    runs++;
  }
  theories[1].facts={sequences:runs};
  return theories;
}
