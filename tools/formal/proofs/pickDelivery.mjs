// Reader dispatch, waiting-slot ownership, book lookup and the guards on completion.
import assert from 'node:assert/strict';
import { ts, one, all, method, call, local, fn } from '../lib/source.mjs';
import { Theory, op, ite, eq, ne, not, and, or, implies, between } from '../lib/logic.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { effectValue } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { pickFile } from './sceneData.mjs';

const neg='(- 1)',lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),inc=a=>op('+',a,1);
const v=(m,name)=>local(m,name).initializer;
const value=n=>ts.isParenthesizedExpression(n)?value(n.expression):n;
const contract='Stable room parts and dense lists. Calls return normally and do not re-enter the room. The arrival callback observes the drone and reader at that instant. These properties do not assume that a future frame runs.';
function account(t,source,node,name,notes=contract){source.account(t,node,name,'body',{notes});}
function fallback(n,env,absent=neg){
  if(ts.isParenthesizedExpression(n))return fallback(n.expression,env,absent);
  if(ts.isConditionalExpression(n))return ite(predicate(n.condition,env),fallback(n.whenTrue,env,absent),fallback(n.whenFalse,env,absent));
  if(ts.isBinaryExpression(n)&&n.operatorToken.getText()==='??'){
    const left=fallback(n.left,env,absent);
    return ite(eq(left,absent),fallback(n.right,env,absent),left);
  }
  if(ts.isCallExpression(n)&&env.find?.has(n))return env.find.get(n);
  return lower(n,env).code;
}

export function waitingClaims(source){
  const tree=source.tree(pickFile),node=method(tree,'call'),arrive=method(tree,'arrive');
  const t=new Theory('book-queue','Book changes cancel superseded waits and only a matching open, available book completes a wait');
  const has=t.bool('hasShelf'),drone=t.bool('hasDrone'),reader=t.bool('hasReader'),still=t.bool('still');
  const n=t.int('count'),i=t.int('selected'),waiting=t.int('awaited'),prev=t.int('previous'),rev=t.int('revision'),open=t.int('openIndex');
  const ready=t.bool('readerAvailable'),pending=ne(waiting,neg),cancel=and(pending,ne(i,waiting));
  t.assume(between(n,0,4294967295),...[i,waiting,prev,open].flatMap(k=>[le(neg,k),lt(k,n)]),between(rev,0,9007199254740990));
  const write=one(node,n=>ts.isBinaryExpression(n)&&n.left.getText()==='shelf.selected','selection');
  assert.equal(write.operatorToken.getText(),'=');
  const step=one(node,ts.isPostfixUnaryExpression,'shelf revision');
  assert.equal(step.operand.getText(),'shelf.rev');
  const delta=step.operator===ts.SyntaxKind.PlusPlusToken?1:step.operator===ts.SyntaxKind.MinusMinusToken?neg:null;
  assert(delta!==null);
  const env={'this.waiting':flag(pending),'this.waiting.i':num(waiting),i:num(i),shelf:flag(has),drone:flag(drone),
    still:flag(still),'i != null':flag(ne(i,neg)),'-1':num(neg),reader:flag(reader),'drone.open()':num(open),'reader.available()':flag(ready)};
  const f=guarded(t,source,node,'RoomPicks.call',env,'inputs cancel clear select rev bring fetch',
    '51ef52e07c2e977c9f1539b77685be0c0cb9985bc84a7ca437770afdca2b9f88',contract,{holes:[write.right,step]});
  const after=ite(f.did('clear'),neg,waiting),choice=ite(f.did('select'),fallback(write.right,env),prev);
  const revision=ite(f.did('rev'),op('+',rev,delta),rev);
  t.prove('Exactly a change away from the pending index cancels its callback and removes it',
    and(occurred(f,'cancel clear',cancel),f.once('cancel'),eq(after,ite(eq(waiting,i),waiting,neg))));
  t.prove('A shelf follows each call, including zero and deselection, with one safe revision increment',
    and(occurred(f,'select rev',has),eq(choice,ite(has,i,prev)),eq(revision,ite(has,inc(rev),rev)),
      between(revision,0,9007199254740991),lt(choice,n),le(neg,choice)));
  t.prove('The stationary mode brings a selected volume directly. Only the other drone requests use fetch',
    and(occurred(f,'bring',and(drone,still,ne(i,neg))),occurred(f,'fetch',and(drone,or(not(still),eq(i,neg)))),
      eq(or(f.did('bring'),f.did('fetch')),drone),not(and(f.did('bring'),f.did('fetch')))));
  const g=guarded(t,source,arrive,'RoomPicks.arrive',env,'inputs resolve clear',
    '38112f1583c58c9fadb58b28a20bd2fb99814e31ca8e89a95a17ebfda9c7bbc8',contract);
  const deliver=and(pending,drone,reader,eq(open,waiting),ready),later=ite(g.did('clear'),neg,waiting);
  t.prove('Only a present reader reporting availability for the requested open index completes a pending read',
    and(occurred(g,'resolve clear',deliver),eq(later,ite(deliver,neg,waiting)),f.once('cancel'),g.once('resolve')));
  const again=t.bool('nextAvailable'),nextOpen=t.int('nextOpen');
  const guard=one(arrive,ts.isIfStatement,'arrival condition').expression;
  function rerun(slot){
    return predicate(guard,{...env,'this.waiting':flag(ne(slot,neg)),'this.waiting.i':num(slot),'drone.open()':num(nextOpen),'reader.available()':flag(again)});
  }
  t.prove('A second arrival cannot re-resolve a completed or cancelled request, even after the open index changes',
    and(implies(g.did('resolve'),not(rerun(later))),implies(f.did('cancel'),not(rerun(after)))));
  t.prove('An unresolved request survives a missed frame and resolves on a subsequent matching available frame',
    implies(and(pending,reader,drone,not(deliver),eq(nextOpen,waiting),again),rerun(later)));
  t.cover('An empty shelf can be deselected without fetching a book',and(eq(n,0),has,drone,f.did('fetch')));
  t.cover('A pending index of zero survives a repeated selection',and(eq(waiting,0),eq(i,waiting),eq(after,0)));
  return t;
}

export function cacheClaims(source){
  const t=new Theory('book-source','A book offer is addressable only through an open volume and stays bound to its own index');
  const tree=source.tree(pickFile),root=method(tree,'bookSource');
  const n=t.int('books'),index=t.int('openIndex'),k=t.int('arbitraryIndex');
  const present=t.bool('dronePresent'),terminal=t.bool('terminalPresent'),info=t.bool('droneInfo');
  const old=t.int('cachedSource'),other=t.int('otherSource'),next=t.int('newSource');
  t.assume(between(n,0,4294967295),le(neg,index),lt(index,n),between(k,0,4294967294),le(0,old),le(0,other),lt(old,next),lt(other,next),
    implies(eq(k,index),eq(old,other)));
  const valid=and(present,terminal,info),usable=and(valid,le(0,index));
  const cache=value(root.body.statements.at(-1).expression);
  assert.equal(cache.operatorToken.getText(),'??=');
  const book=effectValue(cache.right,'url').expression;
  assert.equal(book.expression.getText(),'volumes');
  assert.equal(cache.left.expression.getText(),'this.bookSources');
  const env={drone:flag(present),'info.terminal':flag(terminal),'info.drone':flag(info),i:num(index)};
  const f=guarded(t,source,root,'RoomPicks.bookSource',env,'inputs empty index unavailable source',
    'd9ec28143dff146e3f26ca27d2d889db1b61ef92ccc62d547aa18a066379d41c',contract+' The drone open index is −1 or a valid volume index. A zero source token means no cache entry.',{holes:[cache.left.argumentExpression,book.argumentExpression]});
  const slot=lower(cache.left.argumentExpression,env).code,urlIndex=lower(book.argumentExpression,env).code;
  const miss=and(f.did('source'),eq(old,0)),returned=ite(f.did('source'),ite(miss,next,old),0);
  const post=ite(and(miss,eq(k,slot)),next,other);
  t.prove('Missing metadata or a closed drone returns null before dereferencing an index',
    and(occurred(f,'index',valid),occurred(f,'source',usable),eq(eq(returned,0),not(usable))));
  t.prove('Every cache and URL index is in range and both refer to the same open book',
    implies(f.did('source'),and(eq(slot,index),eq(urlIndex,index),le(0,slot),lt(slot,n),le(0,urlIndex),lt(urlIndex,n))));
  t.prove('A miss populates only the selected slot. Returning to an occupied slot reuses its identity',
    and(implies(and(eq(k,index),usable),eq(post,returned)),implies(or(not(usable),ne(k,index)),eq(post,other)),
      implies(and(usable,ne(old,0)),eq(returned,old)),implies(and(usable,eq(old,0)),eq(returned,next))));
  const foot=effectValue(cache.right,'foot'),bookArrow=one(tree,n=>ts.isPropertyDeclaration(n)&&n.name.getText()==='book','book alias').initializer;
  assert.equal(bookArrow.body.getText(),'this.bookSource()');
  account(t,source,bookArrow,'RoomPicks.book','Forwards to the proven cache lookup using the current drone state.');
  const position=t.int('bookPosition'),origin=t.int('origin');
  t.assume(le(0,position),lt(0,origin));
  const footValue=fallback(foot.body,{'drone.book()?.getWorldPosition(V())':num(position),'V()':num(origin)},0);
  t.prove('Book placement uses the current world position if available, with a non-null origin as fallback',
    and(lt(0,footValue),eq(footValue,ite(eq(position,0),origin,position))));
  account(t,source,foot,'book.foot','World coordinates are opaque object references. The position is queried when the callback runs.');
  return t;
}

function first(t,label,actual,wanted){
  const len=t.int(label+'Prefix'),old=t.int(label+'Earlier'),k=t.int(label+'Any'),wasEligible=t.bool(label+'Eligible');
  t.assume(between(len,0,4294967294),le(neg,old),lt(old,len),between(k,0,len),
    implies(and(lt(k,len),eq(k,old)),wasEligible),
    implies(and(lt(k,len),wasEligible),and(le(0,old),le(old,k))));
  const chosen=t.int(label+'First',ite(and(eq(old,neg),actual),len,old));
  const eligible=ite(eq(k,len),wanted,wasEligible);
  t.prove(label+' search preserves the earliest matching index and cannot skip a qualifying item',
    and(eq(actual,wanted),le(neg,chosen),le(chosen,len),
      implies(eq(len,0),eq(chosen,ite(wanted,0,neg))),
      implies(eq(chosen,k),eligible),implies(eligible,and(le(0,chosen),le(chosen,k))),
      implies(le(0,old),eq(chosen,old)),eq(eq(chosen,neg),and(eq(old,neg),not(wanted)))));
  return chosen;
}

export function sourceClaims(source){
  const tree=source.tree(pickFile),read=method(tree,'read'),reads=method(tree,'reads'),afloat=method(tree,'afloat');
  const t=new Theory('reader-choice','Source restoration, URL fragment precedence and first-match searches on arbitrary dense lists');
  const sameName=t.bool('sameName'),samePath=t.bool('samePath'),exact=t.bool('sameFullUrl'),anchor=t.bool('hasFragment');
  const isStop=t.bool('stopped'),specified=t.bool('nameSupplied'),matched=t.bool('volumeUrlEqualsPath');
  const reader=t.bool('readerPresent'),drone=t.bool('hasDrone'),nonempty=t.bool('urlPresent');
  const of=v(read,'of'),path=v(read,'path');
  assert.equal(path.getText(),"url.split('#')[0]");
  const offered=t.int('offerIdentity');
  t.assume(le(0,offered),implies(exact,samePath),implies(samePath,lt(0,offered)));
  const fromMap=fallback(of.body,{'this.sources.get(p)?.()':num(offered),null:num(0)},0);
  t.prove('A missing source normalizes to null and an available source retains its reference',eq(fromMap,offered));
  account(t,source,of,'read.of','Each source callback is assumed stable during the synchronous lookup. Missing callbacks and missing results share a null token.');
  const previous=v(read,'previous'),by=v(read,'by'),stop=v(read,'stop');
  const pairs=all(read,n=>ts.isCallExpression(n)&&['picks.find','volumes.findIndex'].includes(n.expression.getText()));
  const some=call(reads,'volumes.some');
  assert.deepEqual(pairs.map(n=>n.expression.getText()),['picks.find','volumes.findIndex','picks.find','picks.find','picks.find']);
  const matches={source:flag(true),'p.name':flag(sameName),'of(p)?.url':flag(exact),url:flag(true),
    "of(p)?.url.split('#')[0]":flag(samePath),path:flag(true),"url.includes('#')":flag(anchor),'p.station != null':flag(isStop)};
  const books={'v.url':flag(matched),path:flag(true),"url.split('#')[0]":flag(true)};
  const find=new Map(),cases=[
    ['named',and(sameName,exact),matches],['volume',matched,books],['compatible',and(samePath,or(exact,not(anchor))),matches],
    ['path',samePath,matches],['station',and(isStop,exact),matches],['available',matched,books],
  ];
  const nodes=[...pairs,some];
  for(const [j,node] of nodes.entries()){
    const cb=node.arguments[0],[label,wanted,env]=cases[j];
    assert(ts.isArrowFunction(cb)&&node.arguments.length===1);
    const result=first(t,label,predicate(cb.body,env),wanted);
    find.set(node,result);
    account(t,source,cb,'find.'+label,'One arbitrary item. Equality of the full URL implies equality of its prefix before the first #. The scan proof handles arbitrary prefix lengths including zero.');
  }
  const [named,,compatible,onPath,station,volume]=nodes.map(n=>find.get(n));
  const preferred=t.int('previous',fallback(previous,{find,source:flag(specified),null:num(neg)}));
  const chosen=t.int('by',fallback(by,{find,previous:num(preferred),null:num(neg)}));
  const priority=and(specified,le(0,named)),firstFallback=and(not(priority),le(0,compatible)),lastFallback=and(not(priority),eq(compatible,neg));
  t.prove('A matching named source wins, then the first compatible source, then the first path match',
    and(eq(preferred,ite(specified,named,neg)),implies(priority,eq(chosen,named)),
      implies(firstFallback,eq(chosen,compatible)),implies(lastFallback,eq(chosen,onPath))));
  const stopAt=t.int('stationOfChosen'),other=t.int('firstExactStation');
  t.assume(le(neg,stopAt),le(neg,other),implies(eq(chosen,neg),eq(stopAt,neg)),eq(eq(station,neg),eq(other,neg)));
  assert.equal(stop.right.expression,pairs[4]);
  assert.equal(stop.right.name.text,'station');
  const target=fallback(stop,{'by?.station':num(stopAt),[stop.right.getText()]:num(other)});
  t.prove('The selected station, including station zero, wins over a fallback full-URL station',
    and(eq(target,ite(le(0,stopAt),stopAt,other)),eq(eq(target,neg),and(eq(stopAt,neg),eq(station,neg)))));
  const own=v(read,'own'),src=v(read,'src'),getSource=all(read,n=>ts.isCallExpression(n)&&n.expression.getText()==='reader.offer').at(-1).arguments;
  assert.equal(own.getText(),'by && of(by)');
  assert.equal(getSource.length,2);
  const old=t.int('sourceUrl'),url=t.int('requestedUrl'),exists=ne(old,0);
  t.assume(le(0,old),lt(0,url),implies(eq(chosen,neg),not(exists)));
  const keep=predicate(src.condition,{own:flag(exists),'own.url':num(old),url:num(url)});
  assert.equal(src.whenTrue.getText(),'own');
  const clone=src.whenFalse;
  assert.equal(clone.properties.length,2);
  assert.equal(clone.properties[0].getText(),'...(own ?? this.afloat(url))');
  const next=lower(effectValue(clone,'url'),{url:num(url),'own.url':num(old)}).code;
  const offeredBy=getSource[1],offer=getSource[0];
  assert.equal(offer.body.getText(),'src');
  assert.equal(offeredBy.getText(),'by');
  const urlOut=ite(keep,old,next);
  t.prove('Cloning a partial match changes its URL to the full requested URL. Exact sources keep their identity',
    and(eq(urlOut,url),eq(keep,and(exists,eq(old,url)))));
  account(t,source,offer,'read.offerSource','Closes over the complete source constructed before the offer.');
  const portfolio=t.bool('portfolioPath'),ret=afloat.body.statements.at(-1).expression;
  const how=lower(effectValue(ret,'how'),{"url.split('#')[0]":flag(portfolio),"'/portfolio/'":flag(true),"'assembly'":num(1),"'receive'":num(2)}).code;
  const foot=effectValue(ret,'foot');
  assert.equal(foot.body.getText(),'foot');
  const h=guarded(t,source,afloat,'RoomPicks.afloat',{},'inputs geometry output',
    '7f0a4a952fa95d0cdd5c92d3b9cc651f0af2196245d8fa091c7503bc4ac7aae1','Vector operations are reviewed. The route, URL, attachment and choice of reading animation are symbolic.',{holes:[effectValue(ret,'how')]});
  const parent=effectValue(effectValue(ret,'sheet'),'parent');
  t.prove('Unattached fallback sources preserve the URL and use assembly only for the portfolio root',
    and(occurred(h,'inputs geometry output'),eq(how,ite(portfolio,1,2)),eq(lower(effectValue(ret,'url'),{url:num(url)}).code,url),
      eq(lower(parent,{null:num(0)}).code,0)));
  account(t,source,foot,'afloat.foot','Returns the same captured foot vector on every invocation.');
  const check=reads.body.statements.at(-1).expression;
  const g=guarded(t,source,reads,'RoomPicks.reads',{},'inputs result','00697465e5d96edcfa824b2c89a5cdec81f34297ca90681f297ecb2bf59ea270',contract,{holes:[check]});
  const allowed=predicate(check,{reader:flag(reader),url:flag(nonempty),drone:flag(drone),[some.getText()]:flag(le(0,volume))});
  t.prove('Only a present reader and nonempty URL are eligible, and the drone also needs a matching volume path',
    and(occurred(g,'result'),eq(allowed,and(reader,nonempty,or(not(drone),le(0,volume))))));
  t.cover('A station at index zero is retained with a later fallback candidate',and(eq(stopAt,0),lt(0,other)));
  t.cover('A fragment request can reach the final path fallback',and(anchor,lastFallback,le(0,onPath)));
  return t;
}

export function readClaims(source){
  const tree=source.tree(pickFile),root=method(tree,'read');
  const t=new Theory('room-read','Complete read dispatch and cancellation, including immediate software delivery');
  const reader=t.bool('reader'),drone=t.bool('drone'),fly=t.bool('fly'),shelf=t.bool('shelf'),route=t.bool('route');
  const n=t.int('length'),i=t.int('findIndex'),opened=t.int('opened'),prior=t.int('previousPick'),terminal=t.int('terminal'),stop=t.int('stop');
  const waiting=t.bool('wasPending'),software=t.bool('timestampGiven'),ready=t.bool('readyAfterUpdate'),matches=t.bool('openAfterUpdate');
  t.assume(between(n,0,4294967295),...[i,opened].flatMap(k=>[le(neg,k),lt(k,n)]),le(0,prior),le(0,terminal),le(neg,stop));
  const isBook=and(reader,drone,or(eq(prior,0),eq(prior,terminal))),unknown=and(isBook,eq(i,neg));
  const accepted=and(isBook,le(0,i)),ordinary=and(reader,not(isBook)),change=and(accepted,ne(opened,i));
  const offers=all(root,n=>ts.isCallExpression(n)&&n.expression.getText()==='reader.offer');
  const [sourceFn]=offers[0].arguments,editor=sourceFn.whenFalse;
  const promise=one(root,ts.isNewExpression,'waiting promise');
  assert.equal(promise.expression.getText(),'Promise');
  const executor=promise.arguments[0];
  assert.equal(executor.parameters[0].getText(),'done');
  const turn=call(root,'routeMap?.turn.to'),[index,immediate]=turn.arguments;
  const env={reader:flag(reader),drone:flag(drone),previous:num(prior),'this.terminal':num(terminal),i:num(i),'drone.open()':num(opened),
    fly:flag(fly),shelf:flag(shelf),'stop != null':flag(ne(stop,neg)),stop:num(stop),'softwareTime !== undefined':flag(software)};
  const f=guarded(t,source,root,'RoomPicks.read',env,
    'inputs noReader path of previous find noVolume cancel clear book call select increment bring promise by offerSource stop turn offer resolve',
    '3ffdcd7292dfa7ed4a05d693981e6ae8cb580875a81904ee690220cdcf8567f8',contract+' Search results are the outputs of the separate first-match proof. Zero denotes an absent pick, −1 an absent index. Promises use the standard synchronous executor.',{
      holes:[executor,sourceFn,index,immediate]});
  const no=or(not(reader),unknown),request=and(change,fly),direct=and(change,not(fly));
  t.prove('A missing reader or unknown catalogue path resolves null without disturbing a prior request',
    and(occurred(f,'noReader',not(reader)),occurred(f,'find',isBook),occurred(f,'noVolume',unknown),
      implies(no,not(or(f.did('promise'),f.did('offer'),f.did('book'),f.did('cancel'),f.did('clear'))))));
  t.prove('A valid book cancels and removes any older wait before installing exactly one new wait',
    and(occurred(f,'cancel clear book promise',accepted),eq(and(waiting,f.did('cancel')),and(accepted,waiting)),
      f.once('cancel'),f.once('promise'),implies(accepted,and(le(0,i),lt(i,n)))));
  t.prove('Only an unopened requested book triggers movement. Flying and direct delivery are mutually exclusive',
    and(occurred(f,'call',request),occurred(f,'bring',direct),occurred(f,'select increment',and(direct,shelf)),
      not(and(f.did('call'),f.did('bring'))),eq(change,or(f.did('call'),f.did('bring')))));
  t.prove('Every non-book read selects one resolved source and offers it without taking the waiting slot',
    and(occurred(f,'by offerSource stop offer resolve',ordinary),eq(or(f.did('resolve'),f.did('promise')),not(no)),
      not(and(f.did('promise'),f.did('resolve')))));
  const turns=and(route,f.did('turn')),goal=lower(index,env).code,now=predicate(immediate,env);
  t.prove('A route turns only for a present stop and bypasses animation exactly for instant requests',
    and(eq(turns,and(ordinary,route,ne(stop,neg))),implies(turns,and(eq(goal,stop),eq(now,not(fly))))));
  const g=guarded(t,source,executor,'read.waitForBook',env,'install update arrive',
    'eec323f881cd93c31cf1e11d7b2157c7543a030247db99eeb36965cb9949d72b',contract+' The executor starts only on a successful book path.');
  const immediateDelivery=and(accepted,not(fly),software),tries=and(f.did('promise'),g.did('arrive'));
  t.prove('A software timestamp and a non-flying request are both necessary for an inline arrival attempt',
    and(occurred(g,'install'),eq(and(f.did('promise'),g.did('update')),immediateDelivery),eq(tries,immediateDelivery)));
  const guard=one(method(tree,'arrive'),ts.isIfStatement,'arrival guard').expression;
  const after=predicate(guard,{'this.waiting':flag(g.did('install')),reader:flag(reader),drone:flag(drone),
    'drone.open()':num(ite(matches,i,neg)),'this.waiting.i':num(i),'reader.available()':flag(ready)});
  const resolves=and(tries,after),pending=ite(f.did('promise'),not(resolves),and(waiting,not(f.did('clear'))));
  t.prove('Only a matching available inline arrival resolves immediately. Other accepted reads remain pending',
    and(eq(resolves,and(immediateDelivery,ready,matches)),eq(pending,ite(accepted,not(resolves),waiting))));
  const address=t.int('url'),base=t.int('basePath'),book=t.int('offeredBookUrl');
  t.assume(lt(0,address),lt(0,base),le(0,book));
  const pickBook=predicate(sourceFn.condition,{path:num(base),url:num(address)});
  assert.equal(sourceFn.whenTrue.getText(),'this.book');
  const patch=editor.body.statements.at(-1).expression;
  assert.equal(patch.whenTrue.getText(),'{ ...book, url }');
  assert.equal(patch.whenFalse.getText(),'book');
  const decorate=predicate(patch.condition,{'book?.url':num(book),path:num(base)});
  const h=guarded(t,source,editor,'read.withFragment',{},'find adapt',
    'a5d998ea14804e86edae500e624b0bf9d0b1f8e9c712caa6963c60047ea7277e',contract,{holes:[patch.condition]});
  const adapted=ite(pickBook,book,ite(decorate,address,book));
  t.prove('The fragment adapter rewrites only the requested volume and leaves a missing or different volume alone',
    and(occurred(h,'find adapt'),eq(pickBook,eq(address,base)),eq(adapted,ite(eq(book,base),address,book)),
      eq(eq(adapted,0),eq(book,0))));
  t.cover('An immediate software read cancels one pending wait and completes the replacement',and(waiting,resolves));
  t.cover('A matching hardware delivery is deferred until a later arrival',and(accepted,not(fly),not(software),ready,matches,pending));
  t.cover('A named nonterminal restores a source without starting a drone',and(drone,ordinary,lt(0,prior),ne(prior,terminal)));
  const load=fn(source.tree('src/engine/room/index.ts'),'loadRoom');
  const teardown=call(load,'rp.waiting?.done');
  assert.equal(teardown.getText(),'rp.waiting?.done(null)');
  source.record('Room release can settle the remaining book promise with null',[teardown]);
  return t;
}

export function pickDelivery(source){
  return [waitingClaims(source),cacheClaims(source),sourceClaims(source),readClaims(source)];
}
