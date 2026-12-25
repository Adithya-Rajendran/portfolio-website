// End-to-end GLB framing, range cursor induction, compact accessors and skeleton serialization.
import assert from 'node:assert/strict';
import { ts, fn, local, one, all, call, fragment } from '../lib/source.mjs';
import { Theory, and, or, op, eq, ite, implies, not, between } from '../lib/logic.mjs';
import { num, flag, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { outcome } from '../lib/control.mjs';
import { skeletonReplay } from '../lib/skeleton-replay.mjs';

export const skeletonFile='src/engine/room/skeleton.ts';
const plus=(...x)=>op('+',...x),sub=(a,b)=>op('-',a,b),mul=(a,b)=>op('*',a,b);
const lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),min=(a,b)=>ite(le(a,b),a,b);
const max=4194304,u32=4294967295,limit=9007199254740991;
const pad=n=>mul(4,op('div',plus(n,3),4));
function constants(tree){
  const names=['MAGIC','JSON_CHUNK','BIN_CHUNK','FIRST','MAX_JSON','SIZE','ITEMS','DROPPED'];
  const values=fragment([...new Set(names.map(k=>local(tree,k).parent.parent))],names);
  for(const [k,n] of Object.entries({MAGIC:0x46546c67,JSON_CHUNK:0x4e4f534a,BIN_CHUNK:0x004e4942,FIRST:32768,MAX_JSON:max})){
    assert.equal(values[k],n);
  }
  assert.deepEqual([...values.DROPPED],['EXT_meshopt_compression','KHR_draco_mesh_compression']);
  return values;
}
export function headerClaims(source){
  const tree=source.tree(skeletonFile),values=constants(tree);
  const t=new Theory('glb-head','Header checks and the exact padded byte length');
  const n=t.int('length'),w=t.int('word0'),format=t.int('word16'),length=t.int('word12');
  t.assume(between(n,0,u32),...[w,format,length].map(x=>between(x,0,u32)));
  const node=fn(tree,'jsonLength'),read=one(node,n=>ts.isReturnStatement(n)&&ts.isCallExpression(n.expression),'length word').expression;
  const f=guarded(t,source,node,'jsonLength',{
    'head.length':num(n),'view.getUint32(0, true)':num(w),'view.getUint32(16, true)':num(format),
    MAGIC:num(values.MAGIC),JSON_CHUNK:num(values.JSON_CHUNK),
  },'more view size','1328eda5b777f2cc91095bc7c677fc2d65e6b85b41ad493460c2607eccc04281',
    'Every unsigned length and header word. DataView supplies the little-endian words at the requested offsets. The source checks magic and JSON type, with no version or total-file check.',
    {configure(f){f.thrown=()=>{};},holes:[read]});
  const returned=lower(read,{'view.getUint32(12, true)':num(length)}).code;
  const ok=and(eq(w,0x46546c67),eq(format,0x4e4f534a));
  t.prove('Every short prefix returns null and never constructs a view or reads a header word',
    and(eq(f.did('more'),lt(n,20)),eq(f.did('view'),le(20,n))));
  t.prove('A complete prefix returns the unsigned length only after both identifying words match',
    and(eq(f.result.fail,and(le(20,n),not(ok))),eq(f.did('size'),and(le(20,n),ok))));
  t.prove('Every read on an accepted 20-byte prefix including the last four-byte word is in bounds',
    implies(f.did('size'),and(le(plus(16,4),n),le(plus(12,4),n),le(plus(4,0),n),eq(returned,length),between(returned,0,u32))));
  const pad4=local(tree,'pad4').initializer,expr=pad4.body;
  assert(ts.isBinaryExpression(expr)&&expr.operatorToken.getText()==='*');
  const ceil=call(expr,'Math.ceil'),div=ceil.arguments[0];
  assert.equal(div.getText(),'n / 4');
  const result=lower(expr,{[ceil.getText()]:num(op('div',plus(n,3),4))}).code;
  t.prove('Padding yields the unique multiple of four between the input and three extra bytes',
    and(eq(result,pad(n)),between(result,n,plus(n,3)),eq(op('mod',result,4),0),lt(result,limit)));
  t.prove('Padding an already aligned nonnegative length is an identity',implies(eq(op('mod',n,4),0),eq(result,n)));
  source.account(t,pad4,'pad4','body',{notes:'Unsigned 32-bit input. Division by a power of two is exact here. Ceiling is integer division of n + 3 by four.'});
  return t;
}

export function prefixClaims(source){
  const t=new Theory('glb-prefix','Every prefix copied across an arbitrary number of chunks');
  const node=fn(source.tree(skeletonFile),'flat');
  const n=t.int('requested'),total=t.int('available'),parts=t.int('parts'),prefix=t.int('consumed'),size=t.int('chunkLength');
  const go=t.bool('hasChunk');
  t.assume(between(parts,0,u32),between(n,0,total),between(total,0,u32),between(prefix,0,total),
    between(size,0,sub(total,prefix)),implies(eq(parts,0),eq(total,0)),
    implies(go,lt(0,parts)),implies(not(go),eq(prefix,total)));
  const at=t.int('copied',min(prefix,n));
  const offset=call(local(node,'take'),'p.subarray').arguments[1];
  const take=t.int('amount',min(size,lower(offset,{at:num(at),n:num(n)}).code));
  const f=guarded(t,source,node,'flat',{'parts.length':num(parts),n:num(n),at:num(at)},
    'fast allocate start scan slice set advance output','c4d3bef7823ec0e44c6ef77df82a5602b0d8aef07307cdc4a7dd2bcdb0caf385',
    'The requested size fits the total. One arbitrary loop prefix carries the already-copied byte count. Each Uint8Array is a stable byte sequence. Empty chunks are allowed.',{
      holes:[offset],step(k,f,n,pc){
        if(k==='scan')return iteration(f,n,pc,go,'arbitrary next chunk');
      },
    });
  const fast=or(eq(parts,1),eq(n,0)),copy=and(not(fast),go,lt(at,n));
  t.prove('Only zero bytes or a single part return through the direct prefix slice',
    and(eq(f.did('fast'),fast),occurred(f,'allocate start scan output',not(fast))));
  t.prove('A copy runs exactly while there is another part and the prefix is not full',
    occurred(f,'slice set advance',copy));
  t.prove('Each copy is in bounds and preserves the requested prefix length by induction',
    implies(f.did('set'),and(between(take,0,size),le(plus(at,take),n),eq(at,prefix),
      eq(plus(at,take),min(plus(prefix,size),n)))));
  const i=t.int('outputByte');
  t.prove('Every newly written byte has the original concatenated index and later chunks cannot overwrite it',
    implies(and(f.did('set'),le(at,i),lt(i,plus(at,take))),and(eq(plus(prefix,sub(i,at)),i),between(sub(i,at),0,sub(size,1)),lt(i,n))));
  t.prove('An empty prefix starts at zero and both exhaustion and early exit give the requested length',
    and(implies(eq(prefix,0),eq(at,0)),implies(or(not(go),le(n,at)),eq(at,n))));
  return t;
}

export function readClaims(source){
  const tree=source.tree(skeletonFile),node=fn(tree,'readHead'),constantsIn=constants(tree);
  const t=new Theory('glb-ranges','Progress and exact byte accounting for every header request');
  const initial=constantsIn.FIRST,empty='(- 1)',prefix=t.int('received'),declared=t.int('jsonBytes');
  const known=le(20,prefix),standard=t.bool('magicAndTypeOK'),length=ite(known,declared,empty);
  const required=plus(20,declared),need=ite(known,required,initial);
  t.assume(between(declared,0,u32),between(prefix,0,u32),implies(known,and(standard,le(declared,max))));
  const status=t.int('status'),body=t.int('bodyBytes'),start=t.int('reportedStart');
  const abort=t.bool('aborted'),type=t.int('parsedKind');
  const ok=between(status,200,299),partial=eq(status,206);
  t.assume(between(status,100,599),between(body,0,u32),between(start,empty,u32),between(type,0,2));
  const effects=faults(t,'wait fetch body parse');
  const at=effects.failed;
  const loop=one(node,ts.isWhileStatement,'range read');
  const rawPartial=local(node,'partial').initializer;
  const assign=one(node,n=>ts.isBinaryExpression(n)&&n.left.getText()==='need'&&n.operatorToken.getText()==='=','new goal');
  const range=one(node,n=>ts.isTemplateExpression(n)&&n.head.text==='bytes=','range header');
  assert.equal(range.templateSpans[0].expression.getText(),'have');
  const last=range.templateSpans[1].expression;
  const rangeEnd=lower(last,{need:num(need)}).code;
  const outputs=['aborted','httpError','offsetError','tooLarge','tooShort','wrongType'];
  const env={have:num(prefix),need:num(need),length:num(length),bytes:num(prefix),null:num(empty),
    'signal?.aborted':flag(abort),'response.status':num(status),'response.ok':flag(ok),
    start:num(start),undefined:num(empty),'+start':num(start),partial:lower(rawPartial,{'response.status':num(status)}),
    'body.byteLength':num(body),MAX_JSON:num(max),'typeof json':num(ite(eq(type,2),2,1)),
    "'object'":num(1),json:num(ite(eq(type,0),empty,1))};
  let failures=0;
  const f=guarded(t,source,node,'readHead',env,
    'parts init range wait fetch content body count reset clear push extend read need collect parse success','de897a41b8a304c34f65fa74894cf9f89f46034dd7d10fec0cf87482a20b1b71',
    'Induction over an arbitrary prefix of a stable response. Normal step completion includes reaching the next iteration. Header bytes come from flat and jsonLength. Network, wait, body and parse failures are separate exits. The server may ignore a range. A 206 must describe the correct start. Standard typed arrays and no allocation failure.',{
      holes:[loop.expression,rawPartial,assign.right,last],
      configure(f){f.thrown=(node,pc,item)=>{item.effect=outputs[failures++];f.emit(item.effect,pc);};},
      step(k,f,n,pc){
        if(k==='range'){
          const [enter,exit]=f.condition(pc,f.test(n.expression),n,'loop head');
          const body=f.walk(n.statement,enter);
          assert.equal(body.ret,'false');
          const resume=f.def('resume',and(body.next,f.test(n.expression)));
          f.emit('repeat',resume);
          return outcome(or(exit,body.stop,and(body.next,not(resume))),resume,body.fail);
        }
        if(k==='count')f.set('bytes',num(plus(f.get('bytes'),body)),pc);
        if(k==='clear')f.set('have',num(0),pc);
        if(k==='extend')f.set('have',num(plus(f.get('have'),body)),pc);
        if(k==='read'){
          const ready=le(20,f.get('have'));
          const step=f.mayThrow(n,pc,and(ready,not(standard)),'invalid binary header');
          f.set('length',num(ite(ready,declared,empty)),step.next);return step;
        }
        if(k==='need')f.set('need',f.read(assign.right),pc);
        return effects.step(k,f,n,pc);
      },
    });
  assert.equal(failures,outputs.length);
  const request=lt(prefix,need),wait=and(request,lt(0,prefix)),ready=and(request,not(and(wait,at.wait)));
  const get=and(ready,not(abort)),received=and(get,not(at.fetch)),rangeOK=or(not(partial),eq(start,prefix));
  const accepted=and(received,ok,rangeOK),arrived=and(accepted,not(at.body));
  const have=f.get('have'),bytes=f.get('bytes'),size=f.get('length'),goal=f.get('need'),again=f.did('repeat');
  const stop=f.did('collect'),done=f.did('success'),readable=and(eq(size,declared),le(required,have));
  t.prove('The first request starts at zero. All later requests pause and respect cancellation before fetching',
    and(eq(f.did('wait'),wait),eq(f.did('aborted'),and(ready,abort)),eq(f.did('fetch'),get),
      implies(and(get,eq(prefix,0)),eq(rangeEnd,32767))));
  t.prove('Every requested inclusive byte range is nonempty and within the maximum header span',
    implies(get,and(between(prefix,0,rangeEnd),eq(plus(rangeEnd,1),need),lt(rangeEnd,max+20))));
  t.prove('A 416 ends collection. Other failures or missing and mismatched partial offsets reject before reading the body',
    and(eq(f.did('httpError'),and(received,not(ok),not(eq(status,416)))),
      eq(f.did('offsetError'),and(received,ok,not(rangeOK))),eq(f.did('body'),accepted),
      implies(and(received,eq(status,416)),and(stop,f.did('tooShort')))));
  t.prove('An ignored range restarts the buffer. Previous network bytes stay charged once in either mode',
    and(occurred(f,'count push extend',arrived),occurred(f,'reset clear',and(arrived,not(partial))),
      eq(bytes,ite(arrived,plus(prefix,body),prefix)),
      eq(have,ite(arrived,plus(ite(partial,prefix,0),body),prefix)),le(have,bytes),lt(bytes,limit)));
  t.prove('The first complete header fixes the exact target and rejects every oversized JSON chunk',
    and(eq(f.did('read'),and(arrived,not(known))),
      eq(f.did('tooLarge'),and(arrived,le(20,have),standard,lt(max,declared))),
      implies(and(arrived,le(20,have),standard,le(declared,max)),and(eq(size,declared),eq(goal,required)))));
  t.prove('Every back edge preserves the header and byte-count invariant and reduces the remaining maximum capacity',
    implies(again,and(arrived,partial,lt(0,body),eq(bytes,have),lt(prefix,have),lt(have,goal),
      lt(have,max+20),lt(sub(max+20,have),sub(max+20,prefix)),
      eq(size,ite(le(20,have),declared,empty)),eq(goal,ite(le(20,have),required,initial)),
      implies(le(20,have),and(standard,le(declared,max))))));
  t.prove('Every positive valid partial chunk either reaches its full JSON goal or advances to another range',
    implies(and(arrived,partial,lt(0,body),standard,le(declared,max)),eq(again,lt(have,required))));
  t.prove('A zero-length or final nonpartial body never triggers another range',
    implies(and(arrived,or(eq(body,0),not(partial))),not(again)));
  t.prove('Parsing requires the entire declared JSON block, valid header words and a bounded declared length',
    and(eq(f.did('parse'),and(stop,readable)),eq(f.did('tooShort'),and(stop,not(readable))),
      implies(f.did('parse'),and(standard,le(declared,max),le(20,have),le(plus(20,size),have)))));
  t.prove('A completed read returns precisely a parsed non-null object and the charged fetch count',
    and(eq(done,and(stop,readable,not(at.parse),eq(type,1))),eq(f.result.done,or(again,done)),
      implies(done,and(le(required,have),le(have,bytes),not(again)))));
  t.cover('A one-byte first reply keeps collecting before a complete header',and(again,eq(prefix,0),eq(body,1)));
  t.cover('A server can replace a partial header by a full response and finish successfully',
    and(done,eq(status,200),lt(20,prefix),lt(have,bytes)));
  return t;
}

export function packingClaims(source){
  const t=new Theory('glb-accessors','Skeleton accessor packing for each GLB scalar and item type');
  const tree=source.tree(skeletonFile),skeleton=fn(tree,'skeleton'),v=constants(tree);
  const [callback]=all(skeleton,ts.isArrowFunction);
  const cap=local(callback,'count').initializer,bytes=local(callback,'byteLength').initializer.arguments[0];
  assert.equal(bytes.left.getText(),'(SIZE[a.componentType] ?? 4) * (ITEMS[a.type] ?? 4)');
  assert.equal(bytes.operatorToken.getText(),'*');
  assert.deepEqual({...v.SIZE},{5120:1,5121:1,5122:2,5123:2,5125:4,5126:4});
  assert.deepEqual({...v.ITEMS},{SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16});
  const raw=t.int('rawCount'),component=t.int('componentType'),item=t.int('shape'),words=t.int('priorWords');
  const count=t.int('kept',lower(cap,{'a.count':num(raw)}).code),at=mul(4,words);
  const sized=lower(bytes.right,{count:num(count)}).code;
  const dims=Object.values(v.ITEMS);
  const byWidth=Object.entries(v.SIZE);
  t.assume(between(raw,1,u32),between(item,0,dims.length-1),or(...byWidth.map(([code])=>eq(component,code))),
    between(words,0,Math.floor((u32-192)/4)));
  const cost=(n)=>byWidth.reduceRight((tail,[code,width])=>ite(eq(component,code),
    dims.reduceRight((e,amount,i)=>ite(eq(item,i),mul(width*amount,n),e),0),tail),0);
  const length=t.int('byteLength',pad(cost(sized))),end=t.int('nextOffset',plus(at,length));
  const f=guarded(t,source,callback,'compact accessor',{},
    'dimensions append advance omit output','a9d5c2ee5cde42a65db16309b7fd71942320ad4c210a6fa2deff9b851025e33c',
    'Each positive input count and every listed GLB type and scalar size. The cursor is a multiple of four with room for the largest single view. The accessor drops sparse storage and indexes its own new view.',{holes:[cap,bytes.right]});
  t.prove('Every compact record stores one to three original elements and no more than the source count',
    and(occurred(f,'dimensions append advance omit output'),eq(count,min(raw,3)),between(count,1,raw),le(count,3)));
  t.prove('A compact accessor has space for every retained component and fewer than four padding bytes',
    and(between(length,cost(count),plus(cost(count),3)),between(length,4,192)));
  t.prove('The next view starts after the previous view on a four-byte boundary, preserving the packing invariant',
    and(lt(at,end),eq(op('mod',end,4),0),le(end,u32),eq(sub(end,at),length)));
  const nth=t.int('element');
  t.prove('No retained element straddles the end of the compact view',
    implies(between(nth,0,sub(count,1)),and(le(at,plus(at,cost(nth))),le(plus(at,cost(plus(nth,1))),end))));
  t.cover('The largest record is an actual matrix layout',eq(length,192));
  t.facts={types:byWidth.length,items:dims.length};
  return t;
}

export function serializationClaims(source){
  const tree=source.tree(skeletonFile),node=fn(tree,'skeleton'),v=constants(tree);
  const [mapper,...filters]=all(node,ts.isArrowFunction);
  assert.equal(filters.length,2);
  const t=new Theory('glb-skeleton','All writes and both chunk boundaries of a generated room skeleton');
  const text=t.int('encodedBytes'),payload=t.int('payloadBytes'),ext=t.int('extensionClass');
  const jsonPad=t.int('paddedJson',pad(text)),binPad=t.int('paddedBinary',pad(payload));
  const size=plus(28,jsonPad,binPad);
  t.assume(between(text,1,u32),between(payload,0,u32),le(size,u32),eq(op('mod',payload,4),0),between(ext,0,2));
  const env={jsonPad:num(jsonPad),binPad:num(binPad),'text.length':num(text),MAGIC:num(v.MAGIC),JSON_CHUNK:num(v.JSON_CHUNK),BIN_CHUNK:num(v.BIN_CHUNK)};
  const allocation=local(node,'out').initializer.arguments[0];
  const total=t.int('allocation',lower(allocation,env).code);
  env['out.length']=num(total);
  const writes=all(node,n=>ts.isCallExpression(n)&&n.expression.getText()==='view.setUint32');
  const copy=call(node,'out.set'),fill=call(node,'out.fill');
  const head=plus(20,jsonPad),expected=[[0,0x46546c67],[4,2],[8,size],[12,jsonPad],[16,0x4e4f534a],
    [head,binPad],[plus(head,4),0x004e4942]];
  assert.equal(writes.length,expected.length);
  const holes=[mapper,...filters,allocation,...writes.flatMap(n=>[...n.arguments]),copy.arguments[1],...fill.arguments];
  const g=guarded(t,source,node,'skeleton',{},
    'views cursor map json strip remove used required encode allocate magic version total jsonSize jsonType copy fill binSize binType output',
    '744aa2fda6916f1d4c32bad28d053b085495631715021aecf262bb7152d2968e','Each serialization step and every header field. Input accessors follow the checked packing profile. Requires a JSON-serializable source, writable object, aligned payload, sufficient allocation, and a file fitting the 32-bit total-size field.',{
      holes,step(k,f,n,pc){
        if(k==='strip'){
          assert.equal(n.expression.getText(),"['images', 'textures', 'samplers']");
          return f.walk(n.statement,pc);
        }
      },
    });
  t.prove('All material-preserving preparation and header writes precede the one output buffer',
    and(occurred(g,'views cursor map json strip remove used required encode allocate magic version total jsonSize jsonType copy fill binSize binType output'),
      eq(total,size),eq(payload,binPad),eq(op('mod',size,4),0)));
  const correct=writes.map(({arguments:args},i)=>{
    const [offset,value,little]=args.map(n=>lower(n,env).code);
    return and(eq(offset,expected[i][0]),eq(value,expected[i][1]),little,between(offset,0,sub(total,4)),between(value,0,u32));
  });
  t.prove('All seven little-endian words encode exact sizes, version and tags at in-bounds offsets',and(...correct));
  const start=lower(copy.arguments[1],env).code,[space,from,to]=fill.arguments.map(n=>lower(n,env).code);
  t.prove('The UTF-8 bytes fit exactly between the first header and padding. Only spaces fill the remaining gap',
    and(eq(start,20),eq(plus(start,text),from),eq(space,32),eq(to,head),between(sub(to,from),0,3),le(head,sub(total,8))));
  t.prove('The binary payload starts after the final word and ends exactly at the allocation boundary',
    and(eq(plus(head,8,binPad),total),eq(op('mod',head,4),0),le(plus(head,8),total)));
  for(const [i,n] of filters.entries()){
    assert.equal(n.parameters[0].name.text,'e');
    const allowed=lower(n.body,{'DROPPED.has(e)':flag(or(eq(ext,1),eq(ext,2)))}).code;
    const name=i?'extensionsRequired':'extensionsUsed';
    t.prove(name+' drops meshopt and Draco while retaining every other extension',eq(allowed,eq(ext,0)));
    source.account(t,n,name+' filter','body',{notes:'All string names split into the two excluded extension names and the complement. The set is read from the module.'});
  }
  return t;
}

export async function skeleton(source){
  const t=serializationClaims(source);
  t.facts=await skeletonReplay(source,skeletonFile);
  return [headerClaims(source),prefixClaims(source),readClaims(source),packingClaims(source),t];
}
