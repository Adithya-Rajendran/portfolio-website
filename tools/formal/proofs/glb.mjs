// Gzip, little-endian header acceptance, abort windows and the original-model fallback.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gzipSync,gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { ts, fn, fragment, all } from '../lib/source.mjs';
import { Theory, and, or, not, eq, implies, between } from '../lib/logic.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { guarded } from '../lib/guarded.mjs';
import { faults } from '../lib/iteration.mjs';
import { outcome, atMostOne } from '../lib/control.mjs';
import { le } from '../lib/scalars.mjs';

const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));

const selfGuards=m=>all(m,ts.isIfStatement).filter(stmt=>ts.findAncestor(stmt,ts.isFunctionLike)===m).map(stmt=>stmt.expression);

export const binaryModel='src/glb.ts';
const max32=4294967295;
const magic=0x46546c67;
const bytesProof='An ArrayBuffer length is a nonnegative safe integer. DataView returns unsigned 32-bit words. For the compressed payload the contract checks the header only. Mesh validity is separate.';

export function compressed(source){
  const m=fn(source.tree(binaryModel),'unpackGLB');
  const t=new Theory('model-gzip','Compressed model header validation, short buffers and failure recovery');
  const support=t.bool('supportsGzip'),ok=t.bool('httpOK'),stream=t.bool('stream');
  const size=t.int('bytes'),word=t.int('magic'),version=t.int('version'),length=t.int('headerLength');
  const inputs={...flags({"typeof DecompressionStream !== 'function'":not(support),'response.ok':ok,'response.body':stream}),
    'bytes.byteLength':num(size),...Object.fromEntries([word,version,length].map((x,i)=>['header.getUint32('+4*i+', true)',num(x)]))};
  const fail=faults(t,'download inflate view');
  t.assume(...[word,version,length].map(x=>between(x,0,max32)),between(size,0,Number.MAX_SAFE_INTEGER));
  const check=selfGuards(m).at(-1);
  const clauses=[];
  function flatten(n){
    if(ts.isBinaryExpression(n)&&n.operatorToken.getText()==='&&'){flatten(n.left);flatten(n.right);}
    else clauses.push(n);
  }
  flatten(check);
  assert.equal(clauses.length,4);
  assert.deepEqual(clauses.map(n=>n.left.getText()),['bytes.byteLength',...Array.from({length:3},(_,i)=>'header.getUint32('+4*i+', true)')]);
  const f=guarded(t,source,m,'unpackGLB',inputs,'unavailable download inflate view deliver miss','05a72e24d60410724a8297de7a06cf9b983afab1177f3b71cbfe3457fc90bfe8',
    bytesProof+' Unsupported streams, bad status and each request or decoding fault fall back to null.',fail);
  const valid=and(le(20,size),eq(word,magic),eq(version,2),eq(length,size));
  const complete=and(support,fail.clear,ok,stream);
  t.prove('The optional decoder fetches only on supported platforms and inflates only successful nonempty responses',
    and(eq(f.did('download'),support),eq(f.did('inflate'),and(support,not(fail.failed.download),ok,stream))));
  t.prove('All three little-endian reads are fully in range when reached',
    and(...[4,8,12].map((limit,i)=>implies(and(complete,...clauses.slice(0,i+1).map(n=>predicate(n,inputs))),le(limit,size)))));
  t.prove('Bytes are delivered exactly after a successful fetch, inflate, view construction and valid four-part header',
    eq(f.did('deliver'),and(complete,valid)));
  t.prove('Every other case returns null. Failures inside the try block are consumed',
    and(not(f.result.fail),f.result.ret,eq(or(f.did('unavailable'),f.did('miss')),not(and(complete,valid))),atMostOne(f.did('unavailable'),f.did('deliver'),f.did('miss'))));
  t.prove('No short buffer or payload longer than a 32-bit length field can be accepted',
    implies(f.did('deliver'),between(size,20,max32)));
  t.goal('Twenty bytes with the required header pass this gate even if a downstream parser will reject the first chunk',and(eq(size,20),f.did('deliver')),'sat','boundary');
  return t;
}

export function loadBinary(source){
  const m=fn(source.tree(binaryModel),'readGLB');
  const t=new Theory('model-fallback','Abort checks, response precedence and one original model fetch');
  const before=t.bool('abortedBefore'),later=t.bool('abortedAfterInflate'),packed=t.bool('compressedBytes'),ok=t.bool('httpOK');
  const bad=t.bool('fetchRejected'),readError=t.bool('bodyRejected');
  t.assume(implies(before,later));
  const [,second]=selfGuards(m);
  const vars={'signal.aborted':flag(before),packed:flag(packed),'response.ok':flag(ok)};
  const f=guarded(t,source,m,'readGLB',vars,'inflate packed fetch body','7a7c16a31725338b521a6654cf78bcf778d5ccac2f7beb8b2c333d311f89bfda',
    'Assumes standard AbortSignal and eventual settlement of the requested promises. The gzip helper resolves to bytes or null. Aborting during the final response depends on the fetch implementation.',{
      configure(flow){
        flow.guard=n=>predicate(n,{...vars,'signal.aborted':flag(n===second?later:before)});
        flow.thrown=(n,pc,item)=>{item.effect=n.getText()==='signal.reason'?'abort':'httpError';flow.emit(item.effect,pc);};
      },
      step(k,f,n,pc){
        if(k==='fetch')return f.mayThrow(n,pc,bad,'request');
        if(k==='body'){
          const {next,fail}=f.mayThrow(n,pc,readError,'body read');
          return outcome('false',next,fail);
        }
      },
    });
  const fallback=and(not(later),not(packed));
  t.prove('An already cancelled request makes no download. Cancellation during decompression blocks the original request and byte return',
    and(eq(f.did('inflate'),not(before)),eq(f.did('abort'),later),f.once('abort'),implies(later,and(f.result.fail,not(f.did('body'))))));
  t.prove('Only a current request with no packed bytes fetches the original. Packed bytes always win without a second fetch',
    and(eq(f.did('fetch'),fallback),eq(f.did('packed'),and(not(later),packed)),atMostOne(f.did('fetch'),f.did('packed'))));
  t.prove('An HTTP error is thrown precisely on a completed failed-status fallback and the body is only read on success',
    and(eq(f.did('httpError'),and(fallback,not(bad),not(ok))),eq(f.did('body'),and(fallback,not(bad),ok))));
  t.prove('Resolving the outer promise requires packed data or a successful body read. Otherwise a signal, HTTP or network error propagates',
    eq(f.result.ret,and(not(later),or(packed,and(not(bad),ok,not(readError))))));
  return t;
}
async function replay(source){
  const tree=source.tree(binaryModel),methods=[fn(tree,'unpackGLB'),fn(tree,'readGLB')];
  const path='/station/arcadia.glb',glb=source.asset('public'+path);
  const packed=source.asset('public'+path+'.gz');
  assert(gunzipSync(packed).equals(glb));
  const small=Buffer.from(glb.subarray(0,20));
  small.writeUInt32LE(20,8);
  const size=glb.length;
  let payload,failure,controller,urls;
  const abort=Error('abort'),network=Error('network'),read=Error('reading');
  const fetch=async(url,{signal})=>{
    urls.push(url);assert.equal(signal,controller.signal);
    const original=url===path;if(!original)assert.equal(url,path+'.gz');
    if(!original&&failure==='cancel')controller.abort(abort);
    if(!original&&failure==='no-body')return new Response(null);
    if(!original&&failure==='reject'||original&&failure==='network')throw network;
    if(!original&&failure==='404'||original&&failure==='503')return new Response(null,{status:original?503:404});
    if(original&&failure==='body')return {ok:true,arrayBuffer:()=>Promise.reject(read)};
    return new Response(original?glb:payload);
  };
  const resolve=enabled=>fragment(methods,['readGLB','unpackGLB'],{fetch,Response,DecompressionStream:enabled?DecompressionStream:undefined});
  const normal=resolve(true),plain=resolve(false);
  const setup=(input,key=null)=>{
    payload=input;failure=key;urls=[];controller=new AbortController();
    if(key==='before')controller.abort(abort);
  };
  async function probe(raw,accept){
    setup(gzipSync(raw));
    const result=await normal.unpackGLB(path+'.gz',{signal:controller.signal});
    if(accept)assert(Buffer.from(result).equals(raw));else assert.equal(result,null);
    assert.deepEqual(urls,[path+'.gz']);
  }
  for(let i=0;i<=20;i++)await probe(small.subarray(0,i),i===20);
  for(let i=0;i<96;i++){
    const changed=Buffer.from(small);
    changed[i>>3]^=1<<(i%8);
    await probe(changed,false);
  }
  const trace={};
  for(const key of ['before','cancel','network','body','503','404','no-body','reject','bad-header','corrupt','unsupported','valid','short-chunk']){
    setup(key==='bad-header'?gzipSync(glb.subarray(0,20)):key==='short-chunk'?gzipSync(small):
      ['network','503','body','corrupt'].includes(key)?Buffer.of(42):packed,key);
    const api=key==='unsupported'?plain:normal;
    const bytes=api.readGLB(path,controller.signal);
    if(['before','cancel','network','body'].includes(key))await assert.rejects(bytes,e=>e===({before:abort,cancel:abort,network,body:read})[key]);
    else if(key==='503')await assert.rejects(bytes,/HTTP 503/);
    else if(key==='short-chunk'){
      const incomplete=await bytes;
      assert(Buffer.from(incomplete).equals(small));
      await assert.rejects(new GLTFLoader().parseAsync(incomplete,''),e=>e instanceof SyntaxError||e instanceof RangeError);
    }else assert(Buffer.from(await bytes).equals(glb));
    const expected=[];
    if(!['unsupported','before'].includes(key))expected.push(path+'.gz');
    if(!['valid','before','cancel','short-chunk'].includes(key))expected.push(path);
    assert.deepEqual(urls,expected,key);
    trace[key]=urls.length;
  }
  return {size,lengths:21,bitFlips:96,trace};
}
export async function glb(source){
  const a=compressed(source),b=loadBinary(source);
  b.facts=await replay(source);
  return [a,b];
}
