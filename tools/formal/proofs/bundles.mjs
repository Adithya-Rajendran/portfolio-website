// Shared bundle lifetime, safe offsets, byte ownership and concatenation.
import assert from 'node:assert/strict';
import { ts, local, method, one, call, fragment } from '../lib/source.mjs';
import { Flow, outcome, expression } from '../lib/control.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { Theory, op, eq, and, not, or, implies, ite, between } from '../lib/logic.mjs';

export const bundleFile='src/engine/room/bundles.ts';
const add=(a,b)=>op('+',a,b),gt=(a,b)=>op('>',a,b),le=(a,b)=>op('<=',a,b);
export const bundleClasses=source=>{
  const tree=source.tree(bundleFile);
  return ['TextureBundles','TextureSource'].map(name=>one(tree,n=>ts.isClassDeclaration(n)&&n.name.text===name,name));
};

function index(source,root){
  const ctor=one(root,ts.isConstructorDeclaration,'bundle constructor'),size=method(root,'fileSize'),clear=method(root,'clear');
  const t=new Theory('bundle-index','Bundle counts and largest byte endpoint');
  const count=t.int('priorCount'),seen=t.int('processedEntries'),id=t.int('requestedFile'),key=t.int('file');
  const start=t.int('start'),bytes=t.int('size'),end=t.int('previousMaximum');
  t.assume(between(count,0,seen),le(0,start),gt(bytes,0),le(0,end));
  const loop=ctor.body.statements[0],scan=size.body.statements[1];
  assert.equal(ctor.body.statements.length,1);
  assert.equal(loop.initializer.getText(),'const [file]');assert.equal(loop.expression.getText(),'Object.values(index)');
  const set=call(loop,'this.counts.set');
  assert.equal(set.arguments[0].getText(),'file');
  const update=lower(set.arguments[1],{'this.counts.get(file) ?? 0':num(count)}).code;
  const next=ite(eq(key,id),update,count);
  t.prove('An arbitrary entry contributes exactly one to its own file count and none to another',
    and(eq(next,add(count,ite(eq(key,id),1,0))),between(next,0,add(seen,1))));
  assert.equal(size.body.statements.length,3);
  assert.equal(local(size,'end').initializer.getText(),'0');
  assert.equal(scan.expression.getText(),'Object.values(this.index)');
  assert.equal(scan.initializer.getText(),'const [file, start, size]');
  assert.equal(size.body.statements.at(-1).getText(),'return end;');
  const filter=scan.statement,env={file:num(key),id:num(id),end:num(end),start:num(start),size:num(bytes)};
  assert.equal(filter.thenStatement.expression.left.getText(),'end');
  const candidate=lower(filter.thenStatement.expression.right,env).code;
  const result=t.int('fileEnd',ite(predicate(filter.expression,env),candidate,end));
  t.prove('A file-size step preserves the old maximum and covers every matching span',
    and(le(end,result),implies(eq(id,key),le(add(start,bytes),result))));
  t.prove('The new maximum can only be the old maximum or an endpoint in the requested file',
    or(eq(result,end),and(eq(key,id),eq(result,add(start,bytes)))));
  t.cover('A gap before the final range contributes to total file size',and(eq(id,key),gt(start,end),gt(result,end)));
  assert.equal(clear.body.getText(),'{ this.pending.clear(); }');
  for(const [node,name] of [[ctor,'TextureBundles'],[size,'fileSize']])
    source.account(t,node,name,'body',{notes:'Induction over arbitrary finite index prefixes. Counts start at zero. Valid file entries have nonnegative starts, positive byte sizes and safe integer endpoints.'});
  source.account(t,clear,'clearPendingBundles','shape',{notes:'Clears the map without attempting to cancel already issued network promises.'});
  return t;
}

function span(source,root){
  const load=method(root,'span'),t=new Theory('bundle-span','Byte range safety and stale request eviction');
  const begin=t.int('start'),size=t.int('size'),length=t.int('length'),count=t.int('fileEntries'),used=t.int('usedAfterInsert');
  const validStart=t.bool('safeStart'),validSize=t.bool('safeSize'),previous=t.bool('existingDownload');
  const same=t.bool('samePendingGeneration'),error=t.bool('requestRejected');
  t.assume(between(length,0,'9007199254740991'),between(used,1,count));
  const f=new Flow(t,source,load,'span',{pending:flag(previous),start:num(begin),size:num(size),'bytes.byteLength':num(length),
    'Number.isSafeInteger(start)':flag(validStart),'Number.isSafeInteger(size)':flag(validSize),
    'pending.used.size':num(used),'this.counts.get(file)':num(count),'this.pending.get(file) === pending':flag(same)});
  f.action=(n,pc,row)=>{
    const mark=name=>{row.effect=name;f.emit(name,pc);};
    if(ts.isVariableStatement(n)){
      if(n.getText()==='const bytes = await pending.response;'){
        mark('await');return f.mayThrow(n,pc,error,'download rejection');
      }
      assert(['const [file, start, size] = this.index[name];','let pending = this.pending.get(file);'].includes(n.getText()));
      mark(n.getText());return outcome(pc);
    }
    const text=expression(n).getText();
    const key=new Map([
      ['pending = { response: this.read(file), used: new Set<string>() }','request'],
      ['this.pending.set(file, pending)','store'],['pending.used.add(name)','use'],['this.pending.delete(file)','evict'],
    ]).get(text);
    assert(key);mark(key);return outcome(pc);
  };
  f.returned=(e,pc,row)=>{assert.equal(e.getText(),'new Uint8Array(bytes, start, size)');row.effect='view';f.emit('view',pc);};
  f.thrown=(e,pc,row)=>{assert(ts.isNewExpression(e)||e.getText()==='e');row.effect='throw';};
  const r=f.run('control','Names resolve to entries. The file reader returns a promise and may reject. The pending map can hold a different generation after the wait. Safe integer tags are supplied by Number.isSafeInteger. Buffer allocation succeeds for a valid attached buffer.');
  const allowed=and(validStart,validSize,le(0,begin),gt(size,0),le(add(begin,size),length));
  const ok=and(not(error),allowed);
  t.prove('Only a cache miss initiates a read and records a new pending response',
    and(eq(f.did('request'),not(previous)),eq(f.did('store'),not(previous)),f.did('await')));
  t.prove('A span returns a nonempty in-bounds view exactly after passing all validation checks',
    and(eq(f.did('view'),ok),eq(f.did('use'),ok),eq(r.fail,not(ok)),eq(r.ret,ok)));
  t.prove('The exclusive end and every included byte fit a safe integer buffer on every successful return',
    implies(r.ret,and(between(begin,0,op('-',length,1)),between(add(begin,size),1,length),le(add(begin,size),'9007199254740991'))));
  t.prove('A failed or exhausted shared read evicts exactly its own still-current request',
    and(eq(f.did('evict'),and(same,or(not(ok),eq(used,count)))),f.once('evict')));
  t.prove('A stale wait cannot remove a replacement, even if it fails or uses the final name',
    implies(not(same),not(f.did('evict'))));
  t.cover('An old request can reject after a clear and replacement',and(previous,not(same),error));
  t.cover('A neighbor can still need a successful shared response',and(same,ok,op('<',used,count),not(f.did('evict'))));
  return t;
}

function copies(source,root){
  const node=method(root,'bytes'),t=new Theory('bundle-copy','Contiguous, independent texture buffers');
  const prefix=t.bool('prefixPresent'),head=t.int('prefixLength'),part=t.int('spanLength'),i=t.int('offset');
  t.assume(le(0,head),gt(part,0),le(add(head,part),'9007199254740991'));
  const [request,early,wait,allocate,first,last,out]=node.body.statements;
  assert.equal(node.body.statements.length,7);
  assert.equal(request.getText(),'const span = this.span(name);');
  assert.equal(early.thenStatement.getText(),'return (await span).slice().buffer;');
  assert.equal(wait.getText(),'const [head, part] = await Promise.all([prefix, span]);');
  assert.equal(first.getText(),'result.set(new Uint8Array(head));');
  assert.equal(last.expression.arguments[0].getText(),'part');
  assert.equal(out.getText(),'return result.buffer;');
  const env={prefix:flag(prefix),'head.byteLength':num(head),'part.byteLength':num(part)};
  const direct=predicate(early.expression,env),len=lower(local(allocate,'result').initializer.arguments[0],env).code;
  const offset=lower(last.expression.arguments[1],env).code;
  const before=and(le(0,i),op('<',i,head)),after=and(le(offset,i),op('<',i,add(offset,part)));
  t.prove('A missing prefix selects an independent span copy, while a prefix selects a fresh combined buffer',
    and(eq(direct,not(prefix)),eq(ite(direct,part,len),ite(prefix,add(head,part),part))));
  t.prove('Every destination byte is covered once with no overlap or gap between the two copies',
    and(eq(or(before,after),and(le(0,i),op('<',i,len))),not(and(before,after)),eq(add(offset,part),len)));
  t.prove('A copied span byte maps to its original zero-based index',implies(after,between(op('-',i,offset),0,op('-',part,1))));
  t.cover('The first span byte can immediately follow a nonempty prefix',and(prefix,gt(head,0),eq(i,head),after));
  source.account(t,node,'bytes','body',{notes:'Assumes the awaited promises resolve to attached buffers, allocation succeeds and TypedArray slice and set have their normal copying semantics. The offset ranges use exact safe integers.'});
  return t;
}

export function bundleClaims(source) {
  const [root]=bundleClasses(source);
  return [index(source,root),span(source,root),copies(source,root)];
}

export async function bundles(source){
  const [root]=bundleClasses(source);
  const theories=bundleClaims(source);
  const {TextureBundles}=fragment([root],['TextureBundles']);
  let samples=0,invalid=0;
  for(const begin of [-1,0,1,4,8,9,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER])
    for(const size of [-1,0,1,4,8,9,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER]){
      const b=new TextureBundles({x:[0,begin,size,0]},async()=>new ArrayBuffer(8));
      if(Number.isSafeInteger(begin)&&Number.isSafeInteger(size)&&begin>=0&&size>0&&begin+size<=8)
        assert.equal((await b.bytes('x')).byteLength,size);
      else{await assert.rejects(b.bytes('x'),/Invalid texture span/);invalid++;}
      samples++;
    }
  const gates=[Promise.withResolvers(),Promise.withResolvers()];
  let reads=0;
  const b=new TextureBundles({a:[0,0,2,0],b:[0,2,2,0]},()=>gates[reads++].promise);
  const stale=b.bytes('a');b.clear();const replacement=b.bytes('a');
  gates[0].reject(Error('stale'));await assert.rejects(stale,/stale/);
  const neighbor=b.bytes('b');assert.equal(reads,2);
  gates[1].resolve(Uint8Array.of(1,2,3,4).buffer);
  const data=await replacement,other=await neighbor;
  assert.notEqual(data,other);assert.deepEqual([...new Uint8Array(data)],[1,2]);assert.deepEqual([...new Uint8Array(other)],[3,4]);
  theories[1].facts={samples,invalid,readsAcrossReplacement:reads};
  return theories;
}
