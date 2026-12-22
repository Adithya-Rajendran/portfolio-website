// Reader article views and experiment records: one cached view request per normalized path, drawn articles without
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { ts, fn, all, one, local, call, fragment } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate, decisions } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { expression, assignment, effectValue } from '../lib/control.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { documents } from '../lib/page-schema.mjs';
import { browserSolid as solid } from '../lib/ui-components.mjs';
import { NodeFilter, createDocument, describe, nodesOf, kinds } from '../lib/rec-dom.mjs';

export const recordFiles={views:'src/app/reader/views.ts',data:'src/content/experiment-data.ts',experiments:'src/content/experiments.ts',
  types:'src/app/components/article/types.ts',memory:'src/content/scene-memory.ts',clock:'src/engine/room/clock-view.ts',
  figures:'src/station/figures.ts',tools:'src/content/experiment-tools.ts',locations:'src/content/locations.ts',
  station:'src/pages/site/station.tsx',trials:'src/app/components/Trials.tsx',model:'public/station/model.json'};
const F=recordFiles;
const bool=x=>x?'true':'false';
const int=n=>n<0?'(- '+(-n)+')':String(n);
const table=(k,values)=>values.slice(0,-1).reduceRight((rest,v,i)=>ite(eq(k,i),int(v),rest),int(values.at(-1)));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const unwrap=n=>ts.isParenthesizedExpression(n)||ts.isAsExpression(n)?unwrap(n.expression):n;
const statementOf=decl=>decl.parent.parent;
const topLevel=(tree,name)=>{
  const found=tree.statements.filter(s=>ts.isVariableStatement(s)&&s.declarationList.declarations.some(d=>d.name.getText()===name));
  assert.equal(found.length,1,'Expected one top-level binding '+name+' in '+tree.fileName);
  return found[0];
};
const attempt=run=>{try{return run();}catch(e){return {failed:String(e?.message??e)};}};

function locationValues(source){
  const tree=source.tree(F.locations);
  return fragment([topLevel(tree,'bootFailure'),topLevel(tree,'exhibits')],['bootFailure','exhibits']);
}
function experimentValues(source){
  const tree=source.tree(F.experiments);
  assert.deepEqual(tree.statements.filter(ts.isImportDeclaration).map(n=>n.getText()),["import { bootFailure } from './locations.ts';"]);
  const {bootFailure}=locationValues(source);
  const names=['detector','configurations','priorities','bestRun','commissioning','stack','bootLayers','benchmarkTasks','differenceAP','versusFastest','online','startLayer'];
  return {tree,bootFailure,...fragment(tree.statements.filter(n=>!ts.isImportDeclaration(n)),names,{bootFailure})};
}
function viewFile(source){
  return fragment([topLevel(source.tree(F.types),'VIEW_FILE')],['VIEW_FILE']).VIEW_FILE;
}

function exact(text){
  assert.match(text,/^(?:\d+|\d*\.\d+)$/);
  const [w,f='']=text.split('.');
  return {n:BigInt(w||'0')*10n**BigInt(f.length)+BigInt(f||'0'),scale:f.length};
}
function fixedText(n,den,digits){
  const negative=n<0n,a=negative?-n:n,scale=10n**BigInt(digits);
  let q=a*scale/den;
  if(2n*(a*scale%den)>=den)q+=1n;
  const s=q.toString().padStart(digits+1,'0');
  return (negative?'-':'')+(digits?s.slice(0,-digits)+'.'+s.slice(-digits):s);
}
function roundedDifference(a,b,digits){
  const x=exact(a),y=exact(b),s=Math.max(x.scale,y.scale);
  return Number(fixedText(x.n*10n**BigInt(s-x.scale)-y.n*10n**BigInt(s-y.scale),10n**BigInt(s),digits));
}
const numberField=(obj,key)=>{
  const p=unwrap(obj).properties.find(p=>p.name?.getText()===key);
  assert(p&&ts.isPropertyAssignment(p)&&ts.isNumericLiteral(p.initializer),'Expected a numeric literal for '+key);
  return p.initializer.text;
};
const contract='Number.prototype.toFixed(f) returns the decimal digits of the integer n that brings n / 10^f closest to the value, the larger n on a tie, with a minus sign for a negative value, for magnitudes below 1e21 (ECMA-262). Number() of that string is the nearest double. ';

function pinViews(source,tree){
  source.review('Article view module bindings',tree.statements.filter(n=>ts.isImportDeclaration(n)||ts.isVariableStatement(n)),'4b7c7fff8ecff6be0ef00c1bff12cfbfd10dbab7ed0610417081e71e68023f75');
}
const viewNote='String values are identities: the requested path, the normalized path, the map entries and every promise are integers, zero for no entry. '+
  'Map get, set and delete return normally. get(key) gives the entry under the normalized path when the key equals it and the entry under another key otherwise, so a lookup under the requested spelling is modelled too. fetch(url) returns a promise, and then(callback) returns a new promise, distinct from every cached one, that rejects when the request rejects, the callback throws or the promise the callback returns rejects (ECMA-262 PerformPromiseThen). '+
  'JavaScript runs viewFor to completion, so no other call runs between the lookup and the store. The path normalization and the request URL are string operations that rec-views-address and the aggregate replay check by execution.';
function cacheModel(source){
  const tree=source.tree(F.views),vf=fn(tree,'viewFor');
  pinViews(source,tree);
  const t=new Theory('rec-views-cache','Article view requests: one promise per normalized path, failed responses rejected and forgotten');
  const at=t.int('requestedPath'),path=t.int('normalizedPath'),cached=t.int('cachedPromise'),other=t.int('otherEntry'),started=t.int('startedPromise');
  const ok=t.bool('responseOk'),status=t.int('responseStatus');
  t.assume(ne(started,0),ne(started,cached),ne(started,other),eq(ok,between(status,200,299)));
  const [norm,decl,gate,give]=vf.body.statements;
  assert(vf.body.statements.length===4&&ts.isVariableStatement(norm)&&ts.isVariableStatement(decl)&&ts.isIfStatement(gate)&&ts.isReturnStatement(give)&&ts.isBlock(gate.thenStatement));
  const normalize=local(vf,'path').initializer,lookup=local(vf,'found').initializer;
  const [startStmt,storeStmt,evictStmt]=gate.thenStatement.statements;
  const start=expression(startStmt),startRhs=start.right,store=expression(storeStmt),evict=expression(evictStmt);
  assert.equal(start.left.getText(),'found');
  assert(ts.isCallExpression(startRhs)&&ts.isPropertyAccessExpression(startRhs.expression)&&startRhs.expression.name.text==='then'&&startRhs.arguments.length===1);
  const response=startRhs.arguments[0];
  assert(ts.isArrowFunction(response)&&ts.isBlock(response.body));
  assert(ts.isPropertyAccessExpression(evict.expression)&&evict.arguments.length===1&&ts.isArrowFunction(evict.arguments[0]));
  const forget=evict.arguments[0],methods=['catch','then','finally'];
  const requests=[],given=[];let stored,catchOn,catchMethod;
  const promise=(f,x,pc)=>{
    const u=unwrap(x);
    if(ts.isCallExpression(u)&&u.expression.getText()==='known.get'){
      assert.equal(u.arguments.length,1);
      return num(ite(eq(f.read(u.arguments[0]).code,path),cached,other));
    }
    const calls=all(x,n=>ts.isCallExpression(n)&&n.expression.getText()==='fetch');
    assert(calls.length<=1,'Two requests in one expression '+x.getText());
    if(!calls.length)return f.read(x);
    assert.equal(calls[0].arguments.length,1);
    const id=requests.length?t.int('laterPromise'+requests.length):started;
    if(requests.length)t.assume(ne(id,0),ne(id,cached),...requests.map(r=>ne(id,r.id)));
    requests.push({id,pc});
    return num(id);
  };
  const env={at:num(at),path:num(0),found:num(0),[normalize.getText()]:num(path)};
  const a=guarded(t,source,vf,'viewFor',env,'normalize lookup start remember evict give','52395b9342efd64e83533a5cb9e686989d581044b0f006a291eda4d399a2bdbd',viewNote,{
    holes:[normalize,lookup,startRhs,...store.arguments,evict.expression,forget,give.expression],
    step(key,f,n,pc){
      if(key==='normalize')f.set('path',f.read(normalize),pc);
      if(key==='lookup')f.set('found',promise(f,lookup,pc),pc);
      if(key==='start')f.set('found',promise(f,startRhs,pc),pc);
      if(key==='remember'){assert.equal(store.expression.getText(),'known.set');stored=store.arguments.map(x=>promise(f,x,pc).code);}
      if(key==='evict'){catchOn=promise(f,evict.expression.expression,pc).code;catchMethod=methods.indexOf(evict.expression.name.text);}
      if(key==='give')given.push(promise(f,n,pc).code);
    }});
  assert.equal(given.length,1);
  const returned=t.int('viewPromise',given[0]);
  const made=requests.length?op('+','0',...requests.map(r=>ite(r.pc,1,0))):'0';
  t.prove('A cached view promise is returned as is without another request',
    implies(ne(cached,0),and(eq(returned,cached),eq(made,0),not(a.did('start')),not(a.did('remember')),not(a.did('evict')))));
  t.prove('A missing path requests its view once, caches the promise under the normalized path and forgets it on rejection before returning it',
    implies(eq(cached,0),and(eq(made,1),occurred(a,'start remember evict'),eq(stored[0],path),eq(stored[1],started),eq(catchOn,started),eq(int(catchMethod),0),eq(returned,started))));
  let failure;
  const r=guarded(t,source,response,'viewFor.response',{'r.ok':flag(ok),'r.status':num(status)},'parse','7d61fd1858ed37995436e65cb0d95f3cf6ad082e6cf8bb0d2804705a8fcd67e7',
    'The response callback of viewFor. r.ok and r.status are the ok flag and the integer status of the Fetch Response, and ok holds exactly for a status from 200 to 299 (Fetch Standard). A throw inside a then callback rejects the promise that then returned, and returning r.json() adopts its promise, which rejects for an unreadable body. The error text with the path and the status is pinned by the digest and checked in the aggregate replay.',{
      configure(f){f.thrown=x=>{failure=x;};},
      step(key,f,n){assert.equal(unwrap(n).getText(),'r.json()');}});
  assert(failure&&ts.isNewExpression(failure)&&failure.expression.getText()==='Error');
  t.prove('A response that is not ok rejects the view promise and only an ok response is parsed as JSON',and(eq(r.result.fail,not(ok)),eq(r.did('parse'),ok)));
  const del=call(forget,'known.delete');
  let forgot;
  const e=guarded(t,source,forget,'viewFor.forget',{at:num(at),path:num(path)},'forget','5dfc36037bffd278d381549b3253275e7765f5683b739ba41c78b8aa9400c4b7',
    'The rejection handler of the cached promise. catch registers it to run only when that promise rejects. Its closure sees the requested and the normalized path. It deletes the normalized path, so the next call for the same path requests the view again; the aggregate replay checks this for failed responses, network failures, unreadable JSON and late rejections.',{
      holes:[...del.arguments],step(key,f,n){forgot=f.read(expression(n).arguments[0]).code;}});
  t.prove('A rejected request forgets exactly the path its promise was cached under',and(e.did('forget'),eq(forgot,stored[0])));
  return {t,tree,vf};
}
export const viewCache=source=>cacheModel(source).t;

async function cacheReplay(source,{t,tree,vf}){
  const nodes=[statementOf(local(tree,'known')),vf],VIEW_FILE=viewFile(source);
  const settle=()=>new Promise(done=>setImmediate(done));
  const outcome=p=>p.then(v=>['resolved',v],e=>['rejected',e.message]);
  const answer=url=>({ok:true,status:200,json:()=>Promise.resolve({url})});
  const world=()=>{
    const requests=[],late=[];
    const fetch=url=>{
      requests.push(url);
      if(url.startsWith('offline/'))return Promise.reject(new Error('offline'));
      if(url.startsWith('missing/'))return Promise.resolve({ok:false,status:404,json:()=>Promise.reject(new Error('unread'))});
      if(url.startsWith('broken/'))return Promise.resolve({ok:true,status:200,json:()=>Promise.reject(new Error('unreadable'))});
      if(url.startsWith('late/'))return new Promise((yes,no)=>late.push({yes:()=>yes(answer(url)),no:()=>no(new Error('late'))}));
      return Promise.resolve(answer(url));
    };
    return {...fragment(nodes,['viewFor'],{fetch,VIEW_FILE}),requests,late};
  };
  const checks={};
  {
    const w=world(),spellings=['/blog/a','/blog/a/index.html','/blog/a/'],ps=spellings.map(s=>w.viewFor(s));
    const [state,value]=await outcome(ps[0]);
    const again=w.viewFor('/blog/a/');
    const list=w.viewFor('/blog/index.html');
    await outcome(list);
    checks.spellings=ps.every(p=>p===ps[0])&&same(w.requests,['blog/a/'+VIEW_FILE,'blog/'+VIEW_FILE])&&state==='resolved'&&value.url==='blog/a/'+VIEW_FILE;
    checks.kept=again===ps[0];
  }
  {
    const w=world(),p=w.viewFor('/missing/x');
    const shared=w.viewFor('/missing/x/')===p;
    const first=await outcome(p);await settle();
    const q=w.viewFor('/missing/x/index.html');
    const second=await outcome(q);await settle();
    checks.status=shared&&same(first,['rejected','/missing/x/: 404'])&&same(second,first);
    const offline=world(),o=offline.viewFor('/offline/y/'),o1=await outcome(o);await settle();
    const o2=offline.viewFor('/offline/y/');await outcome(o2);await settle();
    const broken=world(),b=broken.viewFor('/broken/z/'),b1=await outcome(b);await settle();
    const b2=broken.viewFor('/broken/z/');await outcome(b2);await settle();
    checks.retry=q!==p&&w.requests.length===2&&o2!==o&&same(o1,['rejected','offline'])&&offline.requests.length===2&&
      b2!==b&&same(b1,['rejected','unreadable'])&&broken.requests.length===2;
  }
  {
    const w=world(),p1=w.viewFor('/late/q/');
    await settle();
    const shared=w.viewFor('/late/q')===p1&&w.requests.length===1;
    w.late[0].no();
    const first=await outcome(p1);await settle();
    const p2=w.viewFor('/late/q/');
    await settle();w.late[1].yes();
    const second=await outcome(p2);await settle();
    checks.late=shared&&same(first,['rejected','late'])&&p2!==p1&&second[0]==='resolved'&&w.viewFor('/late/q/')===p2&&w.requests.length===2;
  }
  t.prove('Every spelling of a path shares one promise and one request for the view file of its directory',bool(checks.spellings));
  t.prove('A resolved view stays cached and is returned without another request',bool(checks.kept));
  t.prove('A response that is not ok rejects with the normalized path and the status',bool(checks.status));
  t.prove('Every rejection forgets the path, so the next call requests the view again',bool(checks.retry));
  t.prove('A pending request is shared until it settles, and a late rejection lets a new request replace it',bool(checks.late));
  t.facts={scenarios:5,checks};
}

const drawNote='Control model of draw. Solid contract (solid-js 2.0 browser build, exercised by the replay): createRoot(fn) calls fn synchronously once with the dispose of a new root and returns its result, and an exception from fn propagates without disposing that root; '+
  'flush() runs pending effects and propagates an exception from an effect; dispose() runs the cleanups of the root. The rendered article is an opaque element identity; Article.tsx is not proved, and the replay stubs it with a view that leaves comment markers, split and empty text, a render effect, a deferred effect and a cleanup. '+
  'Only rendering and flushing may throw in this model: the dispose call returns normally because the cleanups that article(view) registers return normally (part of its assumed contract), and the tree walk, the removals and normalize act on comment nodes inside the rendered element, which the DOM Standard lets them handle without an exception. '+
  'NodeFilter constants are the DOM Standard values. Each loop is one symbolic iteration of its body and the scan test is an opaque Boolean; the replay checks the DOM effects with lib/rec-dom.mjs, which implements the TreeWalker moves except previousNode (whatToShow filtering only), removeChild and normalize as the DOM Standard defines them.';
function drawModel(source){
  const tree=source.tree(F.views),d=fn(tree,'draw');
  pinViews(source,tree);
  const t=new Theory('rec-views-draw','Article drawing: a root disposed after its effects ran, comment markers removed and text merged');
  const view=t.int('drawnView'),dispose=t.int('rootDispose'),placeholder=t.int('placeholderCompletion'),element=t.int('articleElement'),walker=t.int('commentWalker');
  const page=t.int('documentNode');
  t.assume(ne(placeholder,dispose),ne(element,0),ne(page,element));
  const body=d.body.statements;
  assert.equal(body.length,9);
  const [,,,,,scan,sweep,norm,give]=body;
  const hold=local(d,'done').initializer,rootInit=local(d,'el').initializer,walkInit=local(d,'walk').initializer;
  assert(ts.isArrowFunction(hold)&&ts.isAsExpression(rootInit)&&ts.isCallExpression(rootInit.expression)&&rootInit.expression.expression.getText()==='createRoot'&&rootInit.expression.arguments.length===1);
  const cb=rootInit.expression.arguments[0];
  assert(ts.isArrowFunction(cb)&&ts.isBlock(cb.body)&&cb.parameters.length===1&&cb.body.statements.length===2);
  assert(ts.isCallExpression(walkInit)&&walkInit.expression.getText()==='document.createTreeWalker'&&walkInit.arguments.length===2);
  assert(ts.isWhileStatement(scan)&&ts.isForOfStatement(sweep)&&ts.isReturnStatement(give));
  const normalizeCall=expression(norm);
  assert(ts.isCallExpression(normalizeCall)&&ts.isPropertyAccessExpression(normalizeCall.expression)&&normalizeCall.expression.name.text==='normalize'&&normalizeCall.arguments.length===0);
  const [keepStmt,renderStmt]=cb.body.statements;
  const keepRhs=assignment(expression(keepStmt))[1],renderCall=renderStmt.expression;
  let kept,rendered,rootValue;
  const c=guarded(t,source,cb,'draw.root',{done:num(placeholder),dispose:num(dispose),view:num(view),'article(view)':num(element)},'keep render','0127fb3c5c1caeef76ec556cb244c5914514df05e18aec938a70328bf996084e',
    'The root callback of draw. It assigns the dispose it receives to the done variable of draw and then calls article(view). article is opaque here: its contract is to build and return one element synchronously inside the root, registering its effects and cleanups with that root.',{
      holes:[keepRhs,renderCall],
      step(key,f,n,pc){
        if(key==='keep'){const [lhs,rhs]=assignment(expression(n));assert.equal(lhs,'done');f.set('done',f.read(rhs),pc);kept=f.get('done');}
        if(key==='render'){
          assert(ts.isCallExpression(n)&&n.expression.getText()==='article'&&n.arguments.length===1);
          rendered=f.read(n.arguments[0]).code;rootValue=f.read(n).code;
        }
      }});
  t.prove('The root callback stores the dispose it receives and renders the view that draw was given',
    and(c.did('keep'),c.did('render'),eq(kept,dispose),eq(rendered,view),eq(rootValue,element)));
  const stop=faults(t,'root flush','drawFailure'),marks=t.bool('anyMark');
  const env={done:num(0),el:num(0),walk:num(0),document:num(page),[hold.getText()]:num(placeholder),[scan.expression.getText()]:flag(t.bool('anotherComment')),
    'NodeFilter.SHOW_ALL':num(NodeFilter.SHOW_ALL),'NodeFilter.SHOW_ELEMENT':num(NodeFilter.SHOW_ELEMENT),
    'NodeFilter.SHOW_TEXT':num(NodeFilter.SHOW_TEXT),'NodeFilter.SHOW_COMMENT':num(NodeFilter.SHOW_COMMENT)};
  let called,scanRoot,scanMask,normalized,returned;
  const r=guarded(t,source,d,'draw',env,'hold root flush dispose walker scan collect sweep remove normalize give','4e5627aa426a7e04cbe4be577650f12040244bbde855f545cf82b6af5aaa148e',drawNote,{
    holes:[hold,cb,...walkInit.arguments,scan.expression,normalizeCall.expression.expression,give.expression],
    step(key,f,n,pc){
      if(key==='hold')f.set('done',f.read(hold),pc);
      if(key==='root'){
        const o=stop.step(key,f,n,pc);
        f.set('done',{sort:'Int',code:kept},pc);
        f.set('el',{sort:'Int',code:rootValue},o.next);
        return o;
      }
      if(key==='flush')return stop.step(key,f,n,pc);
      if(key==='dispose'){const x=expression(n);assert(ts.isCallExpression(x)&&x.arguments.length===0);called=f.read(x.expression).code;}
      if(key==='walker'){scanRoot=f.read(walkInit.arguments[0]).code;scanMask=f.read(walkInit.arguments[1]).code;f.set('walk',num(walker),pc);}
      if(key==='scan')return iteration(f,n,pc,f.test(n.expression),'comment scan');
      if(key==='sweep')return iteration(f,n,pc,marks,'mark removal');
      if(key==='normalize')normalized=f.read(normalizeCall.expression.expression).code;
      if(key==='give')returned=f.read(n).code;
    }});
  t.prove('Draw disposes the root exactly when rendering and flushing return, and it calls the dispose that the root passed to its callback',
    and(eq(r.did('dispose'),stop.clear),implies(r.did('dispose'),eq(called,dispose))));
  t.prove('Draw throws exactly when rendering or flushing throws',eq(r.result.fail,not(stop.clear)));
  t.goal('A rendering or flush failure leaves the root that draw created undisposed',
    and(not(stop.clear),r.result.fail,not(r.did('dispose'))),'sat','boundary');
  t.prove('The comment scan starts at the rendered element and shows only comment nodes',
    implies(r.did('walker'),and(eq(scanRoot,element),eq(scanMask,NodeFilter.SHOW_COMMENT))));
  t.prove('Draw normalizes and returns the rendered element',
    implies(stop.clear,and(r.did('normalize'),r.did('give'),eq(normalized,element),eq(returned,element))));
  source.review('Draw placeholder completion',[hold],'5fa8c711247d70f5c653bac436acb6b2959231e50344d054ff9cf6093cc71a2c');
  source.account(t,hold,'draw.done','body',{notes:'The placeholder completion of draw has no parameters and an empty block body, pinned by its digest, so every call returns undefined without effects (parametricity: there is no input to branch on). '+
    'Under Solid the root callback replaces it with the dispose of the root before draw calls done, so it only runs with a root that never calls back; the replay executes that case with a stand-in root.'});
  drawReplay(source,t,d);
  return {t,tree};
}
export const viewDraw=source=>drawModel(source).t;

function cleaned(node){
  let out='<'+node.localName+'>',text='';
  for(const c of node.childNodes){
    if(c.nodeType===kinds.COMMENT)continue;
    if(c.nodeType===kinds.TEXT){text+=c.data;continue;}
    if(text){out+=JSON.stringify(text);text='';}
    out+=cleaned(c);
  }
  return out+(text?JSON.stringify(text):'')+'</'+node.localName+'>';
}
function standIn(doc,note){
  return view=>{
    note('render '+view.slug);
    const el=doc.createElement('article');
    el.appendChild(doc.createComment('first'));
    const h1=el.appendChild(doc.createElement('h1'));
    h1.appendChild(doc.createTextNode('Title: '));h1.appendChild(doc.createComment(''));
    const slot=h1.appendChild(doc.createTextNode(''));h1.appendChild(doc.createComment('/'));
    const p=el.appendChild(doc.createElement('p'));
    p.appendChild(doc.createComment('start'));
    const later=p.appendChild(doc.createTextNode(''));
    p.appendChild(doc.createComment('a'));p.appendChild(doc.createComment('b'));
    p.appendChild(doc.createTextNode(''));p.appendChild(doc.createTextNode(' and more'));
    const ul=el.appendChild(doc.createElement('ul'));
    for(const k of ['one','two']){
      const li=ul.appendChild(doc.createElement('li'));
      li.appendChild(doc.createComment(''));
      const em=li.appendChild(doc.createElement('em'));em.appendChild(doc.createTextNode(k));em.appendChild(doc.createComment(''));
      li.appendChild(doc.createTextNode(k));li.appendChild(doc.createComment(''));li.appendChild(doc.createTextNode('!'));
    }
    el.appendChild(doc.createComment('last'));
    const [title,setTitle]=solid.createSignal(view.title);
    solid.createRenderEffect(()=>title(),v=>{slot.data=v;});
    solid.createEffect(()=>title(),v=>{note('effect '+v);later.data='Effect: '+v;});
    solid.onCleanup(()=>note('cleanup '+view.slug));
    el.setTitle=setTitle;
    return el;
  };
}
const countOf=(node,type)=>nodesOf(node).filter(n=>n.nodeType===type).length;
function drawReplay(source,t,d){
  const doc=createDocument();
  const drawWith=globals=>fragment([d],['draw'],{document:doc,NodeFilter,...globals}).draw;
  const reference=solid.createRoot(dispose=>({el:standIn(doc,()=>{})({slug:'reference',title:'Hello'}),dispose}));
  solid.flush();
  const expected=cleaned(reference.el),markers=countOf(reference.el,kinds.COMMENT);
  reference.dispose();
  const merged=n=>n.childNodes.every((c,i)=>c.nodeType!==kinds.TEXT||(c.data!==''&&n.childNodes[i+1]?.nodeType!==kinds.TEXT))&&n.childNodes.every(merged);
  const log=[];let made;
  const render=standIn(doc,x=>log.push(x));
  const live=attempt(()=>{
    const draw=drawWith({createRoot:solid.createRoot,flush:()=>{log.push('flush');solid.flush();},article:v=>(made=render(v))});
    const out=draw({slug:'x',title:'Hello'});
    const first={same:out===made,markup:describe(out),comments:countOf(out,kinds.COMMENT),merged:merged(out),log:[...log]};
    out.setTitle('Later');solid.flush();
    return {...first,after:describe(out),lateLog:log.slice(first.log.length)};
  });
  const kept=doc.createElement('section');
  kept.appendChild(doc.createTextNode('a'));kept.appendChild(doc.createComment(''));kept.appendChild(doc.createTextNode('b'));
  const calls=[];
  const idle=attempt(()=>{
    const out=drawWith({createRoot:()=>{calls.push('root');return kept;},flush:()=>calls.push('flush'),article:()=>{calls.push('article');return null;}})({slug:'idle'});
    return {same:out===kept,markup:describe(out),calls:[...calls]};
  });
  const failing=[];
  const broken=attempt(()=>{
    const draw=drawWith({createRoot:solid.createRoot,flush:()=>{failing.push('flush');solid.flush();},
      article:()=>{solid.onCleanup(()=>failing.push('cleanup'));throw new Error('render failed');}});
    try{draw({slug:'bad'});return {thrown:null};}catch(e){return {thrown:e.message};}
  });
  solid.flush();
  t.prove('Drawing returns the element that the article view rendered',bool(live.same===true));
  t.prove('Effects scheduled while rendering run before the root is disposed, and the root is disposed once',
    bool(same(live.log,['render x','flush','effect Hello','cleanup x'])));
  t.prove('Every comment marker is removed and the text it split is merged without empty text',
    bool(markers>0&&live.comments===0&&live.merged===true&&live.markup===expected));
  t.prove('The drawn element no longer reacts once draw returns',bool(typeof live.after==='string'&&live.after===live.markup&&same(live.lateLog,[])));
  t.prove('A root that never calls back leaves the placeholder completion, which does nothing',
    bool(idle.same===true&&idle.markup==='<section>"ab"</section>'&&same(idle.calls,['root','flush'])));
  t.prove('A rendering error propagates out of draw before any flush',bool(broken.thrown==='render failed'&&!failing.includes('flush')));
  t.facts={markers,expected,drawn:live.markup??live.failed,order:live.log??null,idle:idle.markup??idle.failed,
    renderError:{thrown:broken.thrown??broken.failed,rootCleanupRan:failing.includes('cleanup')},ownerAfter:solid.getOwner()===null?'none':'set'};
}

function generated(source){
  const pages=documents(source);
  for(const key of Object.keys(pages.build.assets).filter(k=>k.endsWith('.yaml')).sort())source.read(key);
  return pages;
}
function importClosure(source,entry){
  const files=new Map(programFiles(source).map(([p,,tree])=>[p,tree]));
  const seen=new Set(),todo=[entry];
  while(todo.length){
    const p=todo.pop();
    if(seen.has(p))continue;
    const tree=files.get(p);
    assert(tree,'Unknown runtime module '+p);
    seen.add(p);
    const specs=[];
    for(const n of tree.statements){
      if(!(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))||!n.moduleSpecifier)continue;
      if(n.isTypeOnly||n.importClause?.isTypeOnly)continue;
      const clause=n.importClause?.namedBindings??n.exportClause;
      if(!n.importClause?.name&&clause?.elements?.length&&clause.elements.every(x=>x.isTypeOnly))continue;
      specs.push(n.moduleSpecifier.text);
    }
    for(const c of all(tree,ts.isCallExpression)){
      if(c.expression.kind!==ts.SyntaxKind.ImportKeyword)continue;
      assert(ts.isStringLiteral(c.arguments[0]),'A computed import in '+p);
      specs.push(c.arguments[0].text);
    }
    for(const s of specs){
      if(!s.startsWith('.'))continue;
      const ref=posix.join(posix.dirname(p),s);
      if(!/\.(?:css|json|webp)(?:\?inline)?$/.test(ref))todo.push(ref);
    }
  }
  return seen;
}
export function viewAddress(source){
  const t=new Theory('rec-views-address','Article view addresses: the root base URL of every page that loads the views and the published view of every path');
  const {build,record}=generated(source);
  const VIEW_FILE=viewFile(source),tree=source.tree(F.views),nodes=[statementOf(local(tree,'known')),fn(tree,'viewFor')];
  const origin='https://site.test';
  const pages=Object.entries(record.html).map(([route,h])=>({route,base:h.base,script:h.script}));
  const entries=[...new Set(pages.map(p=>p.script))].sort();
  const loads=Object.fromEntries(entries.map(s=>{assert.match(s,/^\/src\//);return [s,importClosure(source,s.slice(1)).has(F.views)];}));
  const baseOf=p=>new URL(p.base,origin+p.route).href;
  const loading=pages.filter(p=>loads[p.script]);
  const views=[...build.outputs.keys()].filter(k=>k===VIEW_FILE||k.endsWith('/'+VIEW_FILE)).map(k=>'/'+k.slice(0,-VIEW_FILE.length)).sort();
  const ask=spellings=>attempt(()=>{
    const world=()=>{
      const urls=[];
      return {urls,...fragment(nodes,['viewFor'],{fetch:u=>{urls.push(u);return new Promise(()=>{});},VIEW_FILE})};
    };
    const together=world(),ps=spellings.map(s=>together.viewFor(s));
    const first=spellings.map(s=>{const w=world();w.viewFor(s);return w.urls;});
    return {urls:together.urls,shared:ps.every(p=>p===ps[0]),first};
  });
  const spell=route=>[route,route.slice(0,-1),route+'index.html'];
  const reaches=(route,asked)=>!asked.failed&&asked.shared&&asked.urls.length===1&&asked.first.every(u=>same(u,asked.urls))&&
    loading.every(p=>new URL(asked.urls[0],baseOf(p)).pathname===route+VIEW_FILE)&&build.outputs.has((route+VIEW_FILE).slice(1));
  const asked=Object.fromEntries(views.map(route=>[route,ask(spell(route))]));
  const memory=source.tree(F.memory);
  const note=fragment([topLevel(memory,'shelfResults')],['shelfResults']).shelfResults.note;
  const fixed=[],passed=[];
  for(const [path,,file] of programFiles(source)){
    for(const c of all(file,n=>ts.isCallExpression(n)&&/(?:^|\.)viewFor$/.test(n.expression.getText()))){
      assert.equal(c.arguments.length,1);
      const x=c.arguments[0];
      if(ts.isStringLiteral(x))fixed.push([path,x.text]);
      else if(x.getText()==='shelfResults.note')fixed.push([path,note]);
      else{assert(ts.isIdentifier(x),'Unclassified view request in '+path);passed.push(path+' '+x.text);}
    }
  }
  const fixedAsked=fixed.map(([,p])=>[p,ask(spell(p))]);
  t.prove('Every page that can load the article views has the site root as its base URL',bool(loading.length>0&&loading.every(p=>baseOf(p)===origin+'/')));
  t.prove('Pages whose base URL is not the site root cannot load the article views',bool(pages.filter(p=>baseOf(p)!==origin+'/').every(p=>!loads[p.script])));
  t.prove('Every spelling of every published article path, asked first or after another spelling, shares one request that resolves to its own view from every page that loads the views',
    bool(views.length>0&&views.every(route=>reaches(route,asked[route]))));
  t.prove('The fixed paths that components request are published article views',bool(fixed.length>0&&fixedAsked.every(([p,a])=>views.includes(p)&&reaches(p,a))));
  const [a,b]=views.filter(v=>v!=='/');
  t.facts={pages:pages.length,loading:loading.length,entries:loads,
    baseURLs:Object.fromEntries(entries.map(s=>[s,[...new Set(pages.filter(p=>p.script===s).map(p=>baseOf(p).slice(origin.length)))].sort()])),
    views:views.length,spellings:views.length*3,
    fixed:fixed.map(([path,p])=>path+' '+p),passed:passed.sort(),
    withoutBase:{page:a,path:b,request:new URL(asked[b].urls?.[0]??'',origin+a).pathname},
    withBase:{page:a,path:b,request:new URL(asked[b].urls?.[0]??'',origin+'/').pathname}};
  return t;
}

const layerNote='Exact integer decision structure of startLayer. Steps and layers are integers: the callers start at step 0, take later steps only from earlier results and pass layer indices of bootLayers (the simulate_homelab tool in experiment-tools.ts through layers.indexOf of a validated label, and the Cloud trial in Trials.tsx through its For index). '+
  'NaN and fractional inputs are outside the model. Each string literal is a distinct integer code, zero for the empty string, so a reason is truthy exactly when its code is nonzero. The callers derive started from !!next && !next.reason and blocked from next?.reason.';
export function layerStart(source){
  const ex=experimentValues(source),m=fn(ex.tree,'startLayer');
  const t=new Theory('rec-start-layer','Homelab layer starts: exact integer decisions, block reasons and the reachable steps');
  const step=t.int('step'),layer=t.int('layer');
  const codes=new Map([['',0]]),code=s=>{if(!codes.has(s))codes.set(s,1000+codes.size);return codes.get(s);};
  const reasonOf=(x,env)=>{
    x=unwrap(x);
    if(ts.isStringLiteral(x)||ts.isNoSubstitutionTemplateLiteral(x))return int(code(x.text));
    if(ts.isConditionalExpression(x))return ite(predicate(x.condition,env),reasonOf(x.whenTrue,env),reasonOf(x.whenFalse,env));
    throw new Error('Unmodelled reason '+x.getText());
  };
  const results=all(m.body,n=>ts.isReturnStatement(n)&&!!n.expression).map(n=>n.expression);
  const exits={};
  const f=guarded(t,source,m,'startLayer',{step:num(step),layer:num(layer)},'advance block','12f0bcc6a1875baa8bc645a38fa07e3bb8844e892e0f23c2d456bc387ea5020b',layerNote,{
    holes:results,
    step(key,f,n,pc){
      assert(ts.isObjectLiteralExpression(n));
      exits[key]={pc,step:f.read(effectValue(n,'step')).code,reason:reasonOf(effectValue(n,'reason'),f.env()),node:n};
    }});
  const advance=f.did('advance'),block=f.did('block'),nothing=and(f.result.done,not(advance),not(block));
  const n=ex.bootLayers.length;
  const next=t.int('nextStep',ite(advance,exits.advance.step,ite(block,exits.block.step,step)));
  const why=t.int('reasonCode',ite(advance,exits.advance.reason,ite(block,exits.block.reason,'0')));
  const blockedReason=unwrap(effectValue(exits.block.node,'reason'));
  assert(ts.isConditionalExpression(blockedReason)&&ts.isStringLiteral(blockedReason.whenTrue)&&ts.isStringLiteral(blockedReason.whenFalse));
  source.review('Homelab block reasons',[blockedReason.whenTrue,blockedReason.whenFalse],'6e7f9061921b95d537f87131286381902178bbf282d452c0c7cd861a30444a6d');
  const maas=code(blockedReason.whenTrue.text),controller=code(blockedReason.whenFalse.text);
  t.prove('A layer that has already started returns nothing',eq(nothing,op('<',layer,step)));
  t.prove('The layer at the current step starts, advancing the step by one with an empty reason',
    and(eq(advance,eq(layer,step)),implies(advance,and(eq(next,op('+',step,1)),eq(why,0)))));
  t.prove('A later layer is blocked at the same step, with the MAAS reason at the empty lab and the controller reason at every other step',
    and(eq(block,op('>',layer,step)),implies(block,and(eq(next,step),ne(why,0))),implies(and(block,eq(step,0)),eq(why,maas)),
      implies(and(block,ne(step,0)),eq(why,controller)),ne(maas,controller),ne(maas,0),ne(controller,0)));
  t.prove('From a reachable step every boot layer keeps the step within the lab',
    implies(and(between(step,0,n),between(layer,0,n-1)),between(next,0,n)));
  t.facts={bootLayers:n,labels:ex.bootLayers.map(l=>l.label),reasons:[...codes.keys()].filter(Boolean).length,
    blocked:[blockedReason.whenTrue.text,blockedReason.whenFalse.text]};
  return t;
}

export function stageNodes(source){
  const ex=experimentValues(source),m=fn(ex.tree,'online');
  const t=new Theory('rec-online','Machines online after each homelab step, and the steps that read past the stack');
  const ret=m.body.statements[0];
  assert(m.body.statements.length===1&&ts.isReturnStatement(ret));
  const x=ret.expression;
  source.review('Machines online by step',[m],'0d36336d6b7ca7c84ad6575cca5201d37571477ce6313a6a63d8a5d9052bc70f',[x]);
  const nodes=ex.stack.map(s=>s.nodes),len=nodes.length;
  const access=one(x,ts.isElementAccessExpression,'stack access'),read=access.parent;
  assert(access.expression.getText()==='stack'&&ts.isPropertyAccessExpression(read)&&read.name.text==='nodes');
  const cond=ts.findAncestor(read,ts.isConditionalExpression);
  const within=(n,part)=>!!part&&!!ts.findAncestor(n,y=>y===part);
  const instance=name=>{
    const s=t.int(name),env={step:num(s)};
    const k=t.int(name+'Index',lower(access.argumentExpression,env).code);
    const evaluated=!cond?'true':within(read,cond.whenTrue)?predicate(cond.condition,env):within(read,cond.whenFalse)?not(predicate(cond.condition,env)):'true';
    const thrown=t.bool(name+'Throws',and(evaluated,not(between(k,0,len-1))));
    const value=t.int(name+'Online',lower(x,{...env,[read.getText()]:num(table(k,nodes))}).code);
    return {s,thrown,value};
  };
  const a=instance('step'),b=instance('laterStep');
  t.prove('Every step from zero to the stack length reads the stack without throwing',implies(between(a.s,0,len),not(a.thrown)));
  t.prove('Online throws exactly for nonzero steps outside the stack',eq(a.thrown,and(ne(a.s,0),or(op('<',a.s,1),op('>',a.s,len)))));
  t.goal('A step past the last layer makes online throw instead of returning a count',and(eq(a.s,len+1),a.thrown),'sat','boundary');
  t.prove('No machine is online before the first layer and each later step counts the machines of the last started layer',
    and(implies(eq(a.s,0),eq(a.value,0)),...nodes.map((v,i)=>implies(eq(a.s,i+1),eq(a.value,v)))));
  t.prove('The online count never decreases along the stack and the last step has the largest count',
    and(implies(and(between(a.s,0,len),between(b.s,a.s,len)),op('<=',a.value,b.value)),implies(eq(a.s,len),eq(a.value,Math.max(...nodes)))));
  source.account(t,m,'online','body',{notes:'The result of online for every integer step. stack is executed from the pinned source. The conditional tests its condition for truthiness, so step 0 gives 0. '+
    'An element access outside the array gives undefined, and reading nodes of undefined throws a TypeError, which the throw flag models. The callers pass stack indices: the cloud record maps over stack (0 to stack.length - 1) and the Cloud trial passes its step signal, which startLayer keeps within 0 to bootLayers.length; the simulate_homelab tool reads the published stages instead of calling online. A boundary goal records that a step past the stack throws. Fractional steps are outside the model.'});
  t.facts={nodes};
  return t;
}

export function bestRows(source){
  const ex=experimentValues(source),tree=ex.tree,m=fn(tree,'bestRun');
  const t=new Theory('rec-best-run','Benchmark priorities: score order with the faster median breaking ties, and the reduction to the best row','QF_LIRA');
  const ret=m.body.statements[0];
  assert(m.body.statements.length===1&&ts.isReturnStatement(ret)&&ts.isCallExpression(ret.expression));
  const reduce=ret.expression;
  assert(reduce.expression.getText()==='configurations.reduce'&&reduce.arguments.length===1);
  const cb=reduce.arguments[0];
  assert(ts.isArrowFunction(cb)&&ts.isBlock(cb.body)&&cb.parameters.map(p=>p.name.getText()).join()==='best,candidate');
  source.review('Benchmark reduction',[m],'2d72a86d6dd582e84602f95d252cc1263307f29ba3c2b6e411b975176b6f567e',[cb]);
  const deltaInit=local(cb,'delta').initializer,choice=cb.body.statements.at(-1);
  assert(ts.isReturnStatement(choice));
  source.review('Benchmark reducer',[cb],'1c0762d191685570672fb0095dc39ee09777380e70aede3380aaf9f3251715bb',[deltaInit,choice.expression]);
  const numeric=Object.keys(ex.configurations[0]).filter(k=>typeof ex.configurations[0][k]==='number');
  const keys=ex.priorities.map(p=>p.key),fields=[...new Set(['minutes',...keys,...numeric])];
  assert(keys.includes('minutes'));
  const sel=keys.map((k,i)=>t.bool('priority'+i));
  t.assume(or(...sel),...sel.flatMap((a,i)=>sel.slice(i+1).map(b=>not(and(a,b)))));
  const scoreOf=R=>keys.slice(0,-1).reduceRight((rest,k,i)=>ite(sel[i],R[k],rest),R[keys.at(-1)]);
  const fastest=sel[keys.indexOf('minutes')];
  const lt=(a,b)=>op('<',a,b),gt=(a,b)=>op('>',a,b);
  const better=(C,B)=>or(and(fastest,lt(C.minutes,B.minutes)),and(not(fastest),or(gt(scoreOf(C),scoreOf(B)),and(eq(scoreOf(C),scoreOf(B)),lt(C.minutes,B.minutes)))));
  const tests=all(cb,n=>ts.isBinaryExpression(n)&&n.left.getText()==='key'&&ts.isStringLiteral(n.right));
  const envFor=(B,C)=>{
    const env={'0':real('0.0'),best:flag('false'),candidate:flag('true'),'best[key]':real(scoreOf(B)),'candidate[key]':real(scoreOf(C)),
      ...Object.fromEntries(fields.flatMap(k=>[['best.'+k,real(B[k])],['candidate.'+k,real(C[k])]]))};
    for(const x of tests){
      const i=keys.indexOf(x.right.text),hit=i<0?'false':sel[i],kind=x.operatorToken.getText();
      assert(['===','!=='].includes(kind));
      env[x.getText()]=flag(kind==='==='?hit:not(hit));
    }
    return env;
  };
  const row=name=>Object.fromEntries(fields.map(k=>[k,t.real(name+'_'+k)]));
  const B=row('best'),C=row('candidate');
  const pick=decisions(t,cb.body,envFor(B,C),'reducer');
  t.prove('The reducer switches to the candidate exactly when it is better for the priority: fewer minutes, or a higher score with the faster median breaking a tie',
    eq(pick,better(C,B)));
  const n=ex.configurations.length;
  const rows=Array.from({length:n},(_,i)=>row('row'+i));
  let acc={...rows[0],index:'0'};
  for(let i=1;i<n;i++){
    const p=decisions(t,cb.body,envFor(acc,rows[i]),'fold'+i);
    acc={...Object.fromEntries(fields.map(k=>[k,t.real('after'+i+'_'+k,ite(p,rows[i][k],acc[k]))])),index:t.int('after'+i+'_index',ite(p,String(i),acc.index))};
  }
  t.prove('Each priority reduction ends with a row that no row beats',and(...rows.map(r=>not(better(r,acc)))));
  t.prove('The reduction ends with one of the rows',
    and(between(acc.index,0,n-1),...rows.map((r,j)=>implies(eq(acc.index,j),and(...fields.map(k=>eq(acc[k],r[k])))))));
  t.prove('Among rows that tie with the result on the priority and the median, the result comes first',
    and(...rows.map((r,j)=>implies(and(eq(scoreOf(r),scoreOf(acc)),eq(r.minutes,acc.minutes)),op('<=',acc.index,j)))));
  const beats=(o,r,key)=>key==='minutes'?o.minutes<r.minutes:o[key]>r[key]||(o[key]===r[key]&&o.minutes<r.minutes);
  const expected=Object.fromEntries(keys.map(k=>[k,ex.configurations.find(r=>!ex.configurations.some(o=>beats(o,r,k)))?.name]));
  const chosen=Object.fromEntries(keys.map(k=>[k,attempt(()=>ex.bestRun(k).name)]));
  t.prove('For every priority the shipped rows give the earliest row that no other row beats',bool(same(chosen,expected)));
  source.account(t,cb,'bestRun.reducer','body',{notes:'The reducer of bestRun for the priority keys of priorities, executed from the source. key === literal is a Boolean over the key, and best and candidate are rows with a real for every numeric field of the configurations. '+
    'For finite doubles, x - y is zero exactly when x === y and otherwise has the sign of the exact difference, so exact real arithmetic decides delta > 0 and delta === 0 as JavaScript does.'});
  source.account(t,m,'bestRun','body',{notes:'Array.prototype.reduce without an initial value starts from the first element and applies the reducer to each later element in index order (ECMA-262). '+
    'The fold over the executed number of configurations is unrolled with symbolic rows, so the claims hold for all finite field values with that number of rows; the shipped rows are also executed for every key.'});
  t.facts={rows:n,keys,chosen};
  return t;
}

function callArguments(source,name){
  const found=[];
  for(const [path,,file] of programFiles(source))
    for(const c of all(file,n=>ts.isCallExpression(n)&&n.expression.getText()===name))found.push(path+': '+c.arguments.map(a=>a.getText()).join(', '));
  return found.sort();
}
export function roundedDifferences(source){
  const ex=experimentValues(source),tree=ex.tree;
  const t=new Theory('rec-differences','Rounded score and benchmark differences for every call the program makes');
  const dap=fn(tree,'differenceAP'),vs=fn(tree,'versusFastest');
  assert.deepEqual(callArguments(source,'differenceAP'),[
    'src/app/components/Trials.tsx: detector.multi, detector.single','src/app/components/Trials.tsx: score()',
    'src/content/experiment-data.ts: ap','src/content/experiment-data.ts: detector.multi, detector.single']);
  const data=source.tree(F.data),trials=source.tree(F.trials);
  assert.deepEqual(all(data,n=>ts.isCallExpression(n)&&n.expression.getText()==='score').map(c=>c.getText()),['score(detector.single)','score(detector.multi)']);
  assert.equal(local(trials,'score').initializer.getText(),'() => multi() ? detector.multi : detector.single');
  assert.deepEqual(callArguments(source,'versusFastest'),['src/app/components/Trials.tsx: row()','src/content/experiment-data.ts: row']);
  assert.equal(local(trials,'row').initializer.getText(),'() => configurations[index()]');
  assert.equal(call(data,'configurations.map').arguments[0].parameters[0].getText(),'row');
  const det=local(tree,'detector').initializer,lit={reference:numberField(det,'reference'),single:numberField(det,'single'),multi:numberField(det,'multi')};
  const scores=[[['single'],ex.detector.single,null],[['multi'],ex.detector.multi,null],[['multi','single'],ex.detector.multi,ex.detector.single]];
  const ap=scores.map(([names,a,b])=>{
    const got=attempt(()=>b===null?ex.differenceAP(a):ex.differenceAP(a,b));
    const want=roundedDifference(lit[names[0]],lit[names[1]??'reference'],2);
    return {call:names.join(' vs ')+(names.length===1?' vs reference':''),got,want,ok:Object.is(got,want)};
  });
  t.prove('Every score difference the program requests is the exact decimal difference to a hundredth',bool(ap.every(x=>x.ok)));
  const list=unwrap(local(tree,'configurations').initializer);
  assert(ts.isArrayLiteralExpression(list));
  const minutes=list.elements.map(e=>numberField(e,'minutes')),rows=ex.configurations;
  t.prove('The first benchmark row has the fastest median',bool(rows.length>1&&rows.slice(1).every(r=>r.minutes>rows[0].minutes)));
  const vs7=rows.map((r,i)=>{
    const got=attempt(()=>ex.versusFastest(r));
    const want={fixes:r.fixes-rows[0].fixes,minutes:roundedDifference(minutes[i],minutes[0],1)};
    return {model:r.name,got,want,ok:!got.failed&&Object.is(got.fixes,want.fixes)&&Object.is(got.minutes,want.minutes)&&same(Object.keys(got),['fixes','minutes'])};
  });
  t.prove('Every benchmark row differs from the fastest median by its exact fix count and its exact median difference to a tenth',bool(vs7.every(x=>x.ok)));
  source.account(t,dap,'differenceAP','finite',{notes:'Executed on every call the program makes: the single and multi scores through score in experiment-data.ts and the Detector trial in Trials.tsx, each against the default reference detector.reference, and detector.multi against detector.single in both files. '+
    contract+'The oracle subtracts the literal decimals of the scores exactly. The call sites are pinned when the domain is read.'});
  source.account(t,vs,'versusFastest','finite',{notes:'Executed for every configuration row, which covers every call: the compute record maps over configurations, and the Compute trial passes configurations[index()], where index stays within 0 to 6 through its select calls (option values, the bestRun row index and the modular step). '+
    contract+'The oracle subtracts the literal medians exactly.'});
  t.facts={differenceAP:ap.map(x=>[x.call,x.got]),versusFastest:vs7.map(x=>[x.model,x.got])};
  return t;
}

function stationDesignOf(source){
  const study=JSON.parse(source.read(F.model)),page=source.tree(F.station);
  const design=topLevel(page,'design'),at=page.statements.indexOf(design);
  const prior=page.statements[at-1],rpm=topLevel(page,'rpm'),out=topLevel(page,'stationDesign');
  assert.equal(prior.getText(),'const { geometry, inputs, orbit, nominalPower, nominalThermal, studyLimits } = study;');
  return {study,...fragment([prior,design,rpm,out],['stationDesign'],{study})};
}
function recordsModel(source){
  const t=new Theory('rec-experiment-records','Experiment records for the six models with the station design');
  const tree=source.tree(F.data),m=fn(tree,'experimentData');
  source.review('Experiment record imports',tree.statements.filter(ts.isImportDeclaration),'12812ef4d891a36edb79bcfebdc414ead5d5383a02105e8840e3c30cbca36de3');
  const sw=m.body.statements[0];
  assert(m.body.statements.length===1&&ts.isSwitchStatement(sw));
  const returned=sw.caseBlock.clauses.flatMap(c=>c.statements.flatMap(s=>ts.isBlock(s)?[...s.statements]:[s])).filter(ts.isReturnStatement);
  const literal=x=>ts.isStringLiteral(x)||(ts.isObjectLiteralExpression(x)&&x.properties.every(p=>ts.isPropertyAssignment(p)&&literal(p.initializer)));
  const computed=[local(m,'score').initializer];
  for(const r of returned){
    const obj=unwrap(r.expression);
    assert(ts.isObjectLiteralExpression(obj));
    for(const p of obj.properties){
      if(ts.isShorthandPropertyAssignment(p))continue;
      assert(ts.isPropertyAssignment(p));
      if(!literal(p.initializer))computed.push(p.initializer);
    }
  }
  source.review('Experiment record literals',[m],'4ce509af2cd60049d454a39269c0165def3fb654aa9c7b5e8bffb6e72869fc31',computed);
  const modelType=one(tree,n=>ts.isTypeAliasDeclaration(n)&&n.name.text==='Model','model type');
  assert.equal(modelType.type.getText(),"typeof exhibits[keyof typeof exhibits] | 'station'");
  const ex=experimentValues(source),{exhibits,bootFailure}=locationValues(source);
  const memory=fragment([topLevel(source.tree(F.memory),'shelfResults')],['shelfResults']);
  const clockTree=source.tree(F.clock),clock=fragment([topLevel(clockTree,'clockVisible'),fn(clockTree,'visibility')],['visibility','clockVisible']);
  const figureTree=source.tree(F.figures);
  const figs=fragment(figureTree.statements,['rotation','balances','metrics','assessment']);
  const toolTree=source.tree(F.tools);
  const tools=fragment([fn(toolTree,'stationResult')],['stationResult'],{rotation:figs.rotation,balances:figs.balances,metrics:figs.metrics,assessment:figs.assessment});
  const {study,stationDesign:st}=stationDesignOf(source);
  const models=[...Object.values(exhibits),'station'];
  const globals={shelfResults:memory.shelfResults,visibility:clock.visibility,rotation:figs.rotation,benchmarkTasks:ex.benchmarkTasks,bestRun:ex.bestRun,
    commissioning:ex.commissioning,configurations:ex.configurations,detector:ex.detector,priorities:ex.priorities,differenceAP:ex.differenceAP,
    online:ex.online,stack:ex.stack,versusFastest:ex.versusFastest,stationResult:tools.stationResult};
  const {experimentData}=fragment([m],['experimentData'],globals);
  const records=Object.fromEntries(models.map(k=>[k,attempt(()=>experimentData(k,st))]));
  const registry=Object.fromEntries(all(toolTree,n=>ts.isCallExpression(n)&&n.expression.getText()==='tool'&&n.arguments.length>2&&ts.isStringLiteral(n.arguments[0])&&ts.isStringLiteral(n.arguments[1]))
    .map(c=>[c.arguments[0].text,c.arguments[1].text]));
  const names=new Set(Object.values(registry));
  t.prove('Every record names a registered tool, the one registered for its own model when there is one, and carries the evidence and scope the tools return',
    bool(models.every(k=>{const r=records[k];return r.model===k&&names.has(r.tool)&&(!Object.hasOwn(registry,k)||registry[k]===r.tool)&&typeof r.evidence==='string'&&r.evidence!==''&&typeof r.scope==='string'&&r.scope!=='';})));
  const c=records.clock,list=c.visiblePercentByCameraPercent,stride=100/(clock.clockVisible.length-1);
  t.prove('The clock record lists the visibility at every whole camera percent and reproduces the measured table at every table step',
    bool(Array.isArray(list)&&list.length===101&&list.every((v,i)=>v===clock.visibility(i/100))&&Number.isInteger(stride)&&
      clock.clockVisible.every((v,k)=>list[k*stride]===v)&&c.shelfResults===memory.shelfResults));
  const r=records.rover,d=ex.detector,det=local(ex.tree,'detector').initializer;
  const lit={reference:numberField(det,'reference'),single:numberField(det,'single'),multi:numberField(det,'multi')};
  const scored=(x,ap,key)=>same(Object.keys(x??{}),['ap','vsNmsFreeAP'])&&x.ap===ap&&Object.is(x.vsNmsFreeAP,roundedDifference(lit[key],lit.reference,2));
  t.prove('The detector record carries the measured scores with their exact differences to a hundredth',
    bool(r.protocol===d.protocol&&r.nmsFreeAP===d.reference&&scored(r.single,d.single,'single')&&scored(r.multi,d.multi,'multi')&&
      Object.is(r.multiVsSingleAP,roundedDifference(lit.multi,lit.single,2))&&r.paired95IntervalsAP?.multiVsSingle===d.paired&&r.paired95IntervalsAP?.multiVsNmsFree===d.versusFree));
  const rows=ex.configurations,cp=records.compute;
  const fastest=rows.reduce((b,x)=>x.minutes<b.minutes?x:b),fi=rows.indexOf(fastest);
  const minutes=unwrap(local(ex.tree,'configurations').initializer).elements.map(e=>numberField(e,'minutes'));
  const beats=(o,x,key)=>key==='minutes'?o.minutes<x.minutes:o[key]>x[key]||(o[key]===x[key]&&o.minutes<x.minutes);
  const bestFor=key=>rows.find(x=>!rows.some(o=>beats(o,x,key)));
  t.prove('The benchmark record lists every setup with its exact difference from the fastest median and names the best setup of each priority',
    bool(cp.tasks===ex.benchmarkTasks&&cp.fastestMedian===fastest.name&&Array.isArray(cp.priorities)&&cp.priorities.length===ex.priorities.length&&
      ex.priorities.every((p,i)=>same(cp.priorities[i],{metric:p.key,definition:p.title,model:bestFor(p.key)?.name}))&&
      Array.isArray(cp.results)&&cp.results.length===rows.length&&rows.every((x,i)=>same(cp.results[i],{model:x.name,engine:x.engine,fixes:x.fixes,medianMinutesPerTask:x.minutes,
        totalGpuWh:x.energy,minimumFreeGiB:x.free,vsFastest:{fixes:x.fixes-fastest.fixes,medianMinutesPerTask:roundedDifference(minutes[i],minutes[fi],1)}}))));
  const cl=records.cloud,boot=ex.bootLayers;
  t.prove('The homelab record has one stage per stack entry with the machines online and the next layer to start',
    bool(cl.commissioning===ex.commissioning&&ex.commissioning.note===bootFailure&&Array.isArray(cl.stages)&&cl.stages.length===ex.stack.length&&
      ex.stack.every((s,i)=>same(cl.stages[i],{title:s.title,hint:s.hint,online:i?ex.stack[i-1].nodes:0,nextLayer:i<boot.length?boot[i].label:null}))));
  const w=records.wheel,s=records.station;
  t.prove('The wheel record reports the design speed and the floor gravity of the station design, which agrees with the station model',
    bool(w.scope===st.status&&w.designRpm===st.rpm&&w.designRpm===study.rotation.rpm&&w.designFloorG===figs.rotation(st.design,st.rpm).floor&&
      Math.abs(w.designFloorG-study.rotation.floorG)<=5e-10));
  t.prove('The station record reports the station design with the calculator results for the nominal case and the wing loss example',
    bool(s.scope===st.status&&s.modelData==='/'+F.model.slice('public/'.length)&&s.issue===st.issue&&s.design===st.design&&s.designRpm===st.rpm&&
      same(s.nominal,tools.stationResult(st.design,st.rpm,{}))&&same(s.wingLossExample,tools.stationResult(st.design,st.rpm,{wingOut:true,extraKW:100}))&&
      same(s.nominal?.inputs,{rpm:st.rpm,extraKW:0,sinkK:st.design.sinkK,wingOut:false,radiatorOut:false})&&s.nominal?.rotation?.floorG===w.designFloorG));
  const seen=[],mark={design:{sentinel:'design'},rpm:2.5,issue:'issue sentinel',status:'status sentinel'};
  const flow=fragment([m],['experimentData'],{...globals,
    rotation:(...args)=>{seen.push(['rotation',...args]);return {floor:'floor sentinel'};},
    stationResult:(...args)=>{seen.push(['stationResult',...args]);return {result:seen.length};}}).experimentData;
  const fw=attempt(()=>flow('wheel',mark)),fs=attempt(()=>flow('station',mark));
  t.prove('The wheel and station records take the design, speed, issue and status from the station argument',
    bool(fw.scope===mark.status&&fw.designRpm===mark.rpm&&fw.designFloorG==='floor sentinel'&&fs.scope===mark.status&&fs.issue===mark.issue&&fs.design===mark.design&&fs.designRpm===mark.rpm&&
      seen.length===3&&seen[0][0]==='rotation'&&seen[0][1]===mark.design&&seen[0][2]===mark.rpm&&seen.slice(1).every(x=>x[0]==='stationResult'&&x[1]===mark.design&&x[2]===mark.rpm)&&
      same(seen[1][3],{})&&same(seen[2][3],{wingOut:true,extraKW:100})&&same(fs.nominal,{result:2})&&same(fs.wingLossExample,{result:3})));
  const mapper=name=>{
    const p=one(m,n=>ts.isPropertyAssignment(n)&&n.name.getText()===name,'field '+name);
    const fns=ts.isCallExpression(p.initializer)?p.initializer.arguments.filter(ts.isArrowFunction):[];
    assert.equal(fns.length,1,'Expected one callback for '+name);
    return fns[0];
  };
  const arrows={sample:mapper('visiblePercentByCameraPercent'),score:local(m,'score').initializer,
    priority:mapper('priorities'),result:mapper('results'),stage:mapper('stages')};
  const domain='experimentData is executed for every member of Model, the five exhibit models of locations.ts and station, with stationDesign from station.tsx executed against public/station/model.json. '+
    'Its only production caller is the page generator, whose publish step in src/pages/site/build.ts calls experimentData(model, stationDesign); the proof cannot read build.ts because it differs between the compared revisions, so the aggregate instead compares the records that the executed generator publishes in pages.json. experiment-tools.test.ts passes stationDesign too, and the WebMCP tools of experiment-tools.ts read the published records rather than calling experimentData. ';
  source.account(t,m,'experimentData','finite',{notes:domain+'Dependencies run as executed site code: scene-memory.ts, clock-view.ts (proved), figures.ts (proved), experiments.ts (proved here) and locations.ts (proved). stationResult of experiment-tools.ts is not proved: its contract is to return the calculator record for the design, speed and inputs it receives, with absent inputs at the design values; '+
    'the records are checked against a separate call and for argument flow with recording stand-ins and a sentinel station. The calculator inputs of the wing loss example (one wing out, 100 kW extra) and of the nominal case (none) are restated from the source text, since nothing else in the site fixes them. '+
    'The literal parts of the records (keys, tool names, evidence labels, scopes, the publication date and the station links) are pinned by a digest whose holes are the computed values; the claims check the tool names against the tool registry and, in the aggregate, every site link against the generated pages, but not the meaning of the other literals.'});
  source.account(t,arrows.sample,'experimentData.clockSample','finite',{notes:'Executed for its 101 calls, which are all of its calls: Array.from with length 101 calls it with the indices 0 to 100. Each result is compared with visibility(i / 100) of clock-view.ts and with the measured table at every table step.'});
  source.account(t,arrows.score,'experimentData.score','finite',{notes:'Executed for its two calls, which are all of its calls: score(detector.single) and score(detector.multi). Each result is compared with the score and its exact difference from the reference. '+contract});
  source.account(t,arrows.priority,'experimentData.priority','finite',{notes:'Executed for each entry of priorities, which are all of its calls. Each result is compared with the key, the title and the earliest configuration that no other configuration beats for that key.'});
  source.account(t,arrows.result,'experimentData.result','finite',{notes:'Executed for each configuration, which are all of its calls. Each result is compared field by field with its row and with the exact fix and median differences from the fastest median.'});
  source.account(t,arrows.stage,'experimentData.stage','finite',{notes:'Executed for each stack entry with its index, which are all of its calls. Each result is compared with the title and hint, the machines of the last started layer and the next boot layer.'});
  t.facts={models,tools:registry,clock:{entries:list?.length,stride},rover:{single:r.single,multi:r.multi,multiVsSingleAP:r.multiVsSingleAP},
    compute:{fastestMedian:cp.fastestMedian,priorities:cp.priorities?.map(p=>[p.metric,p.model])},cloud:cl.stages?.map(x=>[x.online,x.nextLayer]),
    wheel:{designRpm:w.designRpm,designFloorG:w.designFloorG},station:{issue:s.issue,assessment:s.nominal?.assessment??null}};
  return {t,records,models,exhibits};
}
export const exhibitRecords=source=>recordsModel(source).t;

function publishedRecords(source,{t,records,models,exhibits}){
  const {build,record}=generated(source);
  const pages=JSON.parse(build.outputs.get('pages.json').toString());
  const listed=pages.filter(p=>p.experiment).map(p=>({path:p.path,model:p.experiment.model,json:JSON.stringify(p.experiment)}));
  const where=k=>k==='station'?'/station/':'/portfolio/'+Object.keys(exhibits).find(slug=>exhibits[slug]===k)+'/';
  t.prove('The page generator publishes each model record exactly as experimentData returns it for the station design, on the page of its model',
    bool(listed.length===models.length&&models.every(k=>{
      const x=listed.filter(p=>p.model===k);
      return x.length===1&&x[0].path===where(k)&&x[0].json===JSON.stringify(records[k]);
    })));
  const linksOf=x=>typeof x==='string'?(x.startsWith('/')?[x]:[]):x&&typeof x==='object'?Object.values(x).flatMap(linksOf):[];
  const opens=u=>{
    const [path,hash]=u.split('#'),page=record.html[path];
    if(!page)return hash===undefined&&(build.outputs.has(path.slice(1))||build.files.has('/site/public'+path))?'file':'none';
    if(hash===undefined)return 'page';
    if(path==='/station/'&&hash.startsWith('ar-'))return record.sheets.includes(hash.slice(3))?'sheet':'none';
    return page.ids.includes(hash)?'element':'none';
  };
  const links=models.flatMap(k=>linksOf(records[k]).map(u=>[k,u,opens(u)]));
  t.prove('Every site link in the records opens a generated page at the element or drawing sheet it names, or a file that the site ships',
    bool(links.length>0&&links.every(([,,kind])=>kind!=='none')));
  t.facts={...t.facts,published:listed.map(p=>[p.path,p.model]),links};
}

export async function records(source){
  const cache=cacheModel(source);
  await cacheReplay(source,cache);
  const data=recordsModel(source);
  publishedRecords(source,data);
  return [cache.t,viewDraw(source),viewAddress(source),layerStart(source),stageNodes(source),bestRows(source),roundedDifferences(source),data.t];
}
