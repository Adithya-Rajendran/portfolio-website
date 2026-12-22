// Request metadata, concurrency, decoder dispatch and selection of initial texture sources.
import assert from 'node:assert/strict';
import { ts, all, one, fn, method, local, call } from '../lib/source.mjs';
import { Theory, and, or, eq, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';

import { effectValue, outcome } from '../lib/control.mjs';
import { ioReplay } from '../lib/io-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const max=4294967295;

const result=n=>n.body.statements.at(-1).expression;
const external='Ordinary objects, finite timing data and no getters with side effects. The Resource Timing lookup may throw or return no matching entry.';
const shape=(s,t,n,k,expected,notes)=>{assert.equal(n.body.getText(),expected);s.account(t,n,k,'shape',{notes});};

export function textureOrigins(source){
  const tree=source.tree(textureFile),why=v(tree,'why'),save=fn(tree,'saveData'),origin=fn(tree,'transferOrigin');
  const t=new Theory('texture-origin','Selection of error, data-saver flag and transfer timing evidence','QF_LIRA');
  const object=t.bool('object'),nullish=t.bool('isNull'),field=t.bool('hasOwnOrInherited'),enabled=t.bool('enabled'),missing=t.bool('nullMessage');
  t.assume(implies(nullish,object));
  const test=why.body.left.expression;
  assert.equal(test.whenTrue.getText(),'e.message');assert.equal(test.whenFalse.getText(),'undefined');
  assert.equal(why.body.operatorToken.getText(),'??');assert.equal(why.body.right.getText(),'e');
  const message=predicate(test.condition,{"typeof e === 'object'":flag(object),'e !== null':flag(not(nullish)),"'message' in e":flag(field)});
  const replace=and(message,not(missing));
  body(source,t,why,'why',external);
  t.prove('A message is selected only from a non-null object whose message exists and is non-nullish',
    eq(replace,and(object,not(nullish),field,not(missing))));
  assert.equal(v(save,'c').getText(),"Reflect.get(navigator, 'connection')");assert.equal(save.body.statements.length,2);
  const data=predicate(result(save),{"typeof c === 'object'":flag(object),'c !== null':flag(not(nullish)),"'saveData' in c":flag(field),'c.saveData':flag(enabled)});
  body(source,t,save,'saveData',external);
  t.prove('Only a present, truthy connection flag on a non-null object enables data saving',
    eq(data,and(object,not(nullish),field,enabled)));
  const timing=t.bool('hasTiming'),error=t.bool('timingError'),begin=t.real('begin'),start=t.real('reportedStart');
  const decoded=t.int('decoded'),bytes=t.int('bytes'),transfer=t.int('transfer');
  t.assume(between(bytes,0,9007199254740991),between(decoded,0,9007199254740991));
  const choice=origin.body.statements[0].tryBlock.statements[1].thenStatement.statements[0].expression;
  const vars={timing:flag(timing),'timing.startTime':real(start),start:real(begin),'timing.decodedBodySize':num(decoded),
    bytes:num(bytes),'timing.transferSize':num(transfer)};
  const g=guarded(t,source,origin,'transferOrigin',vars,'timestamp classify unknown','f013bb4a1c5b366e3b016d56d8069a682b7fd4e428ab2b414e298166ef847a08',external,
    {holes:[choice.condition],step(k,f,n,pc){if(k==='timestamp')return f.mayThrow(n,pc,error,'resource API failure');}});
  const recognized=and(not(error),timing,op('>=',start,begin),eq(decoded,bytes),op('>=',transfer,0));
  const cache=and(g.did('classify'),predicate(choice.condition,vars));
  t.prove('An exception, missing timing, stale response, size mismatch or invalid transfer returns unknown',
    and(eq(g.did('classify'),recognized),eq(g.did('unknown'),not(recognized)),g.result.done));
  t.prove('Cache and network labels require validated matching metadata and separate zero from positive transfer size',
    and(eq(cache,and(recognized,eq(transfer,0))),eq(and(g.did('classify'),not(cache)),and(recognized,lt(0,transfer)))));
  return t;
}

export function textureWorkers(source){
  const tree=source.tree(textureFile),m=fn(tree,'startKTX2'),n=v(m,'workers');
  const t=new Theory('texture-workers','KTX2 worker limit and decoder reuse');
  const count=t.int('cores'),compact=t.bool('compact'),existing=t.bool('existing');
  t.assume(between(count,0,max));
  const fallback=one(n,x=>ts.isBinaryExpression(x)&&x.operatorToken.getText()==='||','worker fallback');
  assert.equal(fallback.left.getText(),'navigator.hardwareConcurrency');
  const cores=ite(eq(count,0),lower(fallback.right,{}).code,count);
  const workers=lower(n,{'compact()':flag(compact),[fallback.getText()]:num(cores)}).code;
  const g=guarded(t,source,m,'startKTX2',{},'limit loader init return','6d175768d468c799e0e5a6880b321ac1384a98245f5ecd0f4699018c9f904119',
    'Hardware concurrency is an unsigned integer or absent (modeled as zero). KTX2Loader builder methods return the same loader. Normal synchronous return only.',
    {holes:[n]});
  const setup=m.body.statements[1].expression;
  assert.equal(setup.operatorToken.getText(),'??=');assert.equal(setup.left.getText(),'ktx2');
  const before=t.int('initialLimit');t.assume(between(before,1,8));
  const after=ite(existing,before,workers);
  t.prove('Initial decoder reserves one core when possible and caps compact at three and full at eight',
    and(between(workers,1,ite(compact,3,8)),eq(workers,ite(eq(count,0),3,ite(op('<=',count,2),1,
      ite(op('<=',count,ite(compact,4,9)),op('-',count,1),ite(compact,3,8)))))));
  t.prove('An initialized loader keeps its first worker limit across display changes and receives init again',
    and(occurred(g,'loader init return'),implies(existing,eq(after,before)),between(after,1,8)));
  return t;
}

export function bundleFetch(source){
  const tree=source.tree(textureFile),ctor=one(tree,ts.isConstructorDeclaration,'RoomTextures constructor');
  const t=new Theory('texture-reader','Constructor selection and failed-file exclusion across bundle retries');
  const [progress,read,mobileRead]=arrows(ctor);
  const streamed=t.bool('stream'),legacy=t.bool('mobile'),compact=t.bool('compact'),previous=t.bool('earlierFailure'),reject=t.bool('fetchRejected');
  const streaming=t.bool('background'),indexed=t.bool('indexed');
  const notes='Presence flags represent ordinary bundle tables. One reader invocation, with any earlier failure for the same numeric file. A failed fetch includes exhaustion of internal retries.';
  const g=guarded(t,source,ctor,'RoomTextures',{'info.tex_stream':flag(streamed),'info.tex_mobile':flag(legacy),'this.compact':flag(compact)},
    'progress policy transfers small stream mobile','100cd84b2240b4f023be760403bfca6c3a1161b7f943dd6f1a01f81fe7d45dc3',notes,{holes:[progress.body,read.body]});
  const mobile=and(not(streamed),legacy,compact);
  t.prove('Stream tables win regardless of device. A legacy mobile table requires a compact device and no stream',
    and(occurred(g,'progress policy transfers small'),eq(g.did('stream'),streamed),eq(g.did('mobile'),mobile)));
  const size=call(read,'this.fetchUrl').arguments[1];
  assert.equal(size.whenTrue.getText(),'undefined');assert.equal(size.whenFalse.getText(),'this.bundles?.fileSize(file)');
  const f=guarded(t,source,read,'RoomTextures.readStream',{'this.failedFiles.has(file)':flag(previous)},
    'request flag','40b14781fc0766e78a01009b67a042048ded38e0b21508d0ff296a3c4356c0ab',notes,{holes:[size.condition],configure(f){f.thrown=()=>{};},
      step(k,f,node,pc){
        if(k==='request'){
          const result=f.mayThrow(node,pc,reject,'fetchUrl rejects');
          return outcome('false',result.next,result.fail);
        }
      }});
  const requested=f.did('request'),save=or(previous,f.did('flag'));
  const withSize=and(requested,not(predicate(size.condition,{'this.streaming':flag(streaming)})));
  t.prove('A previously rejected file is skipped and fails immediately. A new failure records its file and propagates',
    and(eq(requested,not(previous)),eq(f.did('flag'),and(not(previous),reject)),eq(f.result.fail,or(previous,reject)),eq(save,f.result.fail)));
  t.prove('Only foreground requests include the file-size estimate',
    eq(withSize,and(not(previous),not(streaming))));
  assert.equal(mobileRead.body.expression.getText(),'this.fetchUrl');
  source.account(t,mobileRead,'RoomTextures.readMobile','shape',{notes:'Reviewed mobile URL and direct delegation to the fetch policy.'});
  const fetch=method(tree,'fetchBytes'),route=result(fetch);
  const flagIndex=predicate(route.condition,{'this.bundles?.index[file]':flag(indexed)});
  const choice=guarded(t,source,fetch,'fetchBytes',{},'dispatch','b1e0857a6b8209e4147595c08794249474a5dce064cb7a402fe90ecc0ae8dda7',notes,{holes:[route.condition]});
  t.prove('Exactly one byte source is selected, bundle for an indexed entry and direct URL otherwise',
    and(eq(and(choice.did('dispatch'),flagIndex),indexed),eq(and(choice.did('dispatch'),not(flagIndex)),not(indexed))));
  const fail=method(tree,'fail'),err=fail.body.statements[0].expression,url=method(tree,'url');
  source.review('Texture URL and saved error',[fail,url],'eaa5e9730709855a2ae8920fe88782172d265450f0fdc10865eb6c0c4d1637b7');
  source.account(t,url,'RoomTextures.url','shape',{notes:'Exact relative base, file extension and cache version template. No escaping guarantee for arbitrary filenames.'});
  assert.equal(err.operatorToken.getText(),'??=');assert.equal(err.left.getText(),'this.error');
  const has=t.bool('hasError'),old=t.int('earlier'),next=t.int('newError');
  const n=t.int('completed'),first=t.int('firstErrorIndex'),position=ite(has,first,n);
  const previousError=and(has,between(first,0,op('-',n,1)));
  const after=ite(has,old,next);
  t.prove('At each new failure an existing earlier error stays first or the current index becomes first',
    implies(and(op('>=',n,0),or(not(has),previousError)),and(between(position,0,n),eq(eq(position,n),not(has)))));
  body(source,t,fail,'RoomTextures.fail','The earlier error, if present, and new error are represented by opaque identities. Normal message formatting.');
  t.prove('The first recorded error survives a second failure',and(implies(has,eq(after,old)),implies(not(has),eq(after,next))));
  const exec=arrows(method(tree,'fetchUrl'))[0];
  const delay=call(exec,'setTimeout').arguments[1];
  const backoff=guarded(t,source,exec,'fetchUrl.schedule',{},'resume timer abort','1ad01c32ee6a46efb5d89d864067ac7b8992115027caeba9969f9dab3c54da8f',
    'The surrounding retry guard proves a retry count of zero through two. The resume callback disarms both triggers.',
    {holes:[delay]});
  const i=t.int('retry');t.assume(between(i,0,2));
  const power=delay.right;assert.equal(power.operatorToken.getText(),'**');assert.equal(power.right.getText(),'tries');
  const b=lower(power.left,{}).code;
  const duration=lower(delay,{[power.getText()]:num(ite(eq(i,0),1,ite(eq(i,1),b,op('*',b,b))))}).code;
  t.prove('Abort and timeout share one resume callback and successive delays are 500, 1000 and 2000 milliseconds',
    and(occurred(backoff,'resume timer abort'),eq(duration,ite(eq(i,0),500,ite(eq(i,1),1000,2000)))));
  return t;
}

export function decoder(source){
  const tree=source.tree(textureFile),m=method(tree,'parse'),[exec,callback]=arrows(m);
  const t=new Theory('texture-decode','Disposed and live requests, dropped mip levels and format observation');
  const gone=t.bool('disposed'),prior=t.bool('priorRgba'),levels=t.int('drop'),format=t.int('format'),rgba=t.int('rgbaFormat');
  const pre=t.bool('decoderError'),success=t.bool('success');
  t.assume(between(levels,0,max));
  const notes='A successful KTX2 callback is delivered once or the decoder rejects. Caller provides valid nonnegative drop counts. Format tags are arbitrary integers.';
  const request=call(exec,'this.loader.parse'),buffer=request.arguments[0];
  const outer=guarded(t,source,m,'RoomTextures.parse',{},'promise','62ac70de5669741b40f0b06dfa847dea60dbc8e2e93600094c0a79d09fb838b3',notes,{holes:[exec.body]});
  const f=guarded(t,source,exec,'RoomTextures.decode',{'this.disposed':flag(gone)},'decode','7994ae76be9f4e03fe214358197ac7c9fa84c4b7e57a50a4354ae924dff80370',notes,{
    holes:[buffer.condition,callback.body],configure(f){f.thrown=()=>{};},
    step(k,f,n,pc){return f.mayThrow(n,pc,pre,'synchronous decoder failure');}});
  const useSmall=and(f.did('decode'),predicate(buffer.condition,{levels:num(levels)}));
  t.prove('Disposal prevents synchronous decode. A positive drop count selects the reduced buffer only on a live request',
    and(outer.did('promise'),eq(f.did('decode'),not(gone)),eq(f.result.fail,or(gone,pre)),eq(useSmall,and(not(gone),lt(0,levels)))));
  const complete=guarded(t,source,callback,'RoomTextures.decoded',{format:num(format),'THREE.RGBAFormat':num(rgba)},
    'format mark resolve','f03a321fc74391a4e01786483d0cb5f0996271f115196c05978d8f6d25a854c2',notes);
  const delivered=and(f.result.done,success),marked=or(prior,and(delivered,complete.did('mark')));
  t.prove('The RGBA marker is sticky and only a successful uncompressed result can turn it on',
    and(occurred(complete,'format resolve'),eq(marked,or(prior,and(not(gone),not(pre),success,eq(format,rgba))))));
  return t;
}

export function streamPrep(source){
  const tree=source.tree(textureFile),m=method(tree,'prepare'),load=method(tree,'loadLayer');
  const t=new Theory('texture-prepare','Preparation and selection of the first source detail');
  const table=t.bool('table'),bundle=t.bool('bundle'),indexed=t.bool('indexed'),start=t.bool('start');
  const early=t.bool('startSmall'),len=t.int('names'),maxLevel=t.int('maxLevel');
  t.assume(between(len,1,max),between(maxLevel,0,2));
  const short=v(m,'early'),value=m.body.statements[5].expression.right;
  const depth=effectValue(value,'at');
  const names={'this.info.tex_stream':flag(table),bundles:flag(bundle),'bundles.index[names[0]]':flag(indexed),
    'sources[0].max':num(maxLevel),'sources[0].hasStart':flag(start),'this.early':flag(early),'names.length':num(len)};
  const initialize=predicate(short,names);
  const g=guarded(t,source,m,'prepare',names,'bundles sources early install split','d3899aacd7dbc00acbf3c06cc2626452b18d261f904cdf116d751310aa08fa34',
    'A nonempty list of source names with an aligned bundle index. The first name supplies the start and maximum policy. Allocation succeeds.',
    {holes:[short,depth]});
  const [convert]=arrows(m);
  shape(source,t,convert,'prepare.source','new TextureSource(bundles, n)','Map preserves order. TextureSource constructs the per-key read state.');
  const available=and(table,bundle,indexed),made=and(available,or(start,lt(0,maxLevel)));
  const small=and(made,early,eq(len,1),start);
  assert.equal(depth.whenTrue.getText(),'-1');
  const at=lower(depth,{early:flag(initialize),'-1':num('(- 1)')}).code;
  t.prove('Source construction requires a stream table, bundle reader and indexed first name',eq(g.did('sources'),available));
  t.prove('Only a start prefix or a positive detail limit turns on progressive delivery',
    occurred(g,'early install split',made));
  t.prove('A tiny first read requires a single source with a start prefix. Other prepared entries begin at zero',
    and(eq(and(g.did('install'),eq(at,'(- 1)')),small),eq(and(g.did('install'),eq(at,0)),and(made,not(small)))));
  const branch=load.body.statements[0].thenStatement.statements.at(-1).expression.arguments[0].expression.expression.expression;
  const mode=predicate(branch.condition,{'entry.stream.at':num(at),'-1':num('(- 1)')});
  const failure=t.bool('readRejected'),parse=t.bool('parseRejected');
  const f=guarded(t,source,load,'loadLayer',{'entry.stream':flag(made)},'source fromStream fromFile','49254a7b1a596e8e350d939172b3ca392030af437cf6e695f5e48f99bb3493ff',
    'A fresh entry after prepare. A requested source index is in range. First read and decoder outcomes are arbitrary.',
    {holes:[branch.condition],step(k,f,n,pc){
      if(k==='source')return;
      const got=f.mayThrow(n,pc,failure,k+' transfer');
      f.emit('parse',got.next);
      const decoded=f.mayThrow(n,got.next,parse,k+' parse');
      return outcome('false',decoded.next,or(got.fail,decoded.fail));
    }});
  const first=and(f.did('fromStream'),mode);
  t.prove('Initial transfer chooses exactly start, detail zero, or direct bytes according to preparation',
    and(eq(first,small),eq(and(f.did('fromStream'),not(mode)),and(made,not(small))),eq(f.did('fromFile'),not(made)),eq(f.did('source'),made)));
  t.prove('Only a fulfilled read reaches parse, and any transfer or decoder rejection propagates',
    and(eq(f.did('parse'),not(failure)),eq(f.result.fail,or(failure,parse))));
  return t;
}
export async function textureIo(source){
  const r=bundleFetch(source);
  r.facts=await ioReplay(source);
  return [textureOrigins(source),textureWorkers(source),r,decoder(source),streamPrep(source)];
}
