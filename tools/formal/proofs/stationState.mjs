// Pick identity, current-room lookups, focus values and the UI snapshots emitted by the station.
import assert from 'node:assert/strict';
import { ts, local, fn, one, call, all } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, not, op, ite, implies, between } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { effectValue } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { stationFile } from './handoff.mjs';

const root=source=>fn(source.tree(stationFile),'createStation');
const v=(node,key)=>local(node,key).initializer;
const arrow=(node,key)=>one(v(node,key),ts.isArrowFunction,key+' callback');
const body=n=>ts.isParenthesizedExpression(n)?body(n.expression):n;
const add=(a,b)=>op('+',a,b),lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b);
const minus='(- 1)';
const tags=(names,offset=1)=>Object.fromEntries(names.map((key,i)=>["'"+key+"'",num(i+offset)]));
const domain='Ordinary map, array and callback behavior. External values are observed at the call. Text and object references are represented by equality tokens. Missing optional values have their own token.';
function read(n,env,empty=0){
  if(ts.isParenthesizedExpression(n))return read(n.expression,env,empty);
  if(ts.isBinaryExpression(n)&&n.operatorToken.getText()==='??'){
    const left=read(n.left,env,empty);
    return ite(eq(left,empty),read(n.right,env,empty),left);
  }
  if(ts.isConditionalExpression(n))return ite(predicate(n.condition,env),read(n.whenTrue,env,empty),read(n.whenFalse,env,empty));
  return lower(n,env).code;
}
function account(t,source,node,name,notes=domain){
  source.account(t,node,name,'body',{notes});
}

export function identityClaims(source){
  const t=new Theory('pick-identity','Fresh identifiers and round-trip lookup within a room');
  const station=root(source),id=v(station,'idOf'),lookup=v(station,'pickOf'),order=v(station,'tourOrder');
  const max=9007199254740991,counter=t.int('assigned'),asked=t.int('objectId'),old=t.int('existingId');
  const other=t.int('otherObject'),otherId=t.int('otherId'),k=t.int('lookupKey'),at=t.int('mappedObject');
  const fresh=eq(old,0),same=eq(asked,other),hit=and(lt(0,old),eq(old,k));
  t.assume(between(counter,0,max-1),lt(0,asked),lt(0,other),between(old,0,counter),between(otherId,0,counter),
    between(k,0,max),le(0,at),implies(same,eq(old,otherId)),implies(and(not(same),lt(0,old)),ne(old,otherId)),
    eq(eq(at,asked),hit),implies(or(eq(k,0),lt(counter,k)),eq(at,0)));
  const step=one(id,n=>ts.isPrefixUnaryExpression(n)&&n.operand.getText()==='nextId','pick sequence increment');
  assert.equal(step.operand.getText(),'nextId');
  const delta=step.operator===ts.SyntaxKind.PlusPlusToken?1:step.operator===ts.SyntaxKind.MinusMinusToken?minus:null;
  assert(delta!==null);
  const f=guarded(t,source,id,'idOf',{id:num(old)},'fetch allocate forward reverse output','31a8c212cf78191e7f0993dc419aec536b7714771f969018c881396f481a2239',
    'Any live pick. Zero denotes a missing key. Existing live IDs have a valid inverse. Room replacements use fresh objects. The decimal p prefix is injective on positive safe integers. At most 2^53 − 1 allocations.',{holes:[step]});
  const after=ite(f.did('allocate'),add(counter,delta),counter),result=ite(f.did('allocate'),after,old);
  const otherAfter=ite(and(same,f.did('forward')),result,otherId);
  const reverse=ite(and(f.did('reverse'),eq(k,result)),asked,at);
  const query=body(lookup.body);
  assert.equal(query.condition.getText(),'id == null');
  const from=read(query,{'id == null':flag(eq(k,0)),null:num(0),'byId.get(id)':num(reverse)});
  t.prove('An unseen object allocates once and writes both maps. Reuse leaves the sequence and mappings unchanged',
    and(occurred(f,'fetch output'),occurred(f,'allocate forward reverse',fresh),f.once('allocate'),
      eq(after,ite(fresh,add(counter,1),counter)),eq(result,ite(fresh,add(counter,1),old)),between(result,1,max)));
  t.prove('Distinct live objects retain distinct identifiers. A new identifier is above every previously issued one',
    and(eq(eq(result,otherAfter),same),implies(fresh,lt(counter,result)),implies(not(same),eq(otherAfter,otherId))));
  t.prove('Only the requested identifier resolves back to the registered object. Null and absent keys stay empty',
    and(eq(eq(from,asked),eq(result,k)),implies(or(eq(k,0),lt(after,k)),eq(from,0)),
      implies(ne(k,result),eq(from,at))));
  t.prove('A repeated lookup with the returned identifier always succeeds, including after a fresh insertion',
    implies(eq(k,result),eq(from,asked)));
  account(t,source,lookup,'pickOf','Null and undefined use the missing lookup token. An unknown key is absent from the current reverse map.');
  assert.equal(v(station,'nextId').getText(),'0');
  assert.equal(call(fn(station,'enter'),'byId.clear').getText(),'byId.clear()');
  const tour=body(order.body);
  assert.equal(tour.whenTrue.getText(),'(tour ??= orderOf(room.picks, room.CAM, room.id))');
  assert.equal(tour.whenFalse.getText(),'[]');
  const live=t.bool('roomPresent'),cached=t.int('cachedTour'),calculated=t.int('derivedTour');
  t.assume(le(0,cached),lt(0,calculated));
  const choose=predicate(tour.condition,{room:flag(live)});
  const compute=and(choose,eq(cached,0)),post=ite(compute,calculated,cached),out=ite(choose,post,0);
  t.prove('The tour is empty outside a room. A present room computes an absent tour once and reuses an existing one',
    and(eq(eq(out,0),not(live)),implies(and(live,lt(0,cached)),and(eq(out,cached),not(compute))),
      implies(and(live,eq(cached,0)),and(eq(out,calculated),compute)),implies(live,lt(0,post))));
  account(t,source,order,'tourOrder','A nonzero token is an array object, including an empty array. The real order function has a separate proof. The cache is reset by the handoff.');
  return t;
}

export function listClaims(source){
  const t=new Theory('station-picks','Availability, kind precedence and station pick snapshots');
  const station=root(source),kind=v(station,'kindOf'),live=v(station,'livePicks'),filter=one(live.body,ts.isArrowFunction,'live pick');
  const door=t.bool('door'),terminal=t.bool('terminal'),stop=t.bool('station'),contact=t.bool('contact'),exhibit=t.bool('exhibit');
  const classes=['door','terminal','station','contact','exhibit','thing'];
  const category=lower(kind.body,{'p.door':flag(door),'p === room?.terminal':flag(terminal),'p.station != null':flag(stop),
    'p.click':flag(contact),'p.source':flag(exhibit),...tags(classes)}).code;
  const prior=[],bits=[door,terminal,stop,contact,exhibit,'true'];
  const cases=bits.map((b,i)=>{
    const current=and(b,...prior.map(not));
    prior.push(b);
    t.cover('The '+classes[i]+' classification is reachable',current);
    return eq(eq(category,i+1),current);
  });
  t.prove('Kinds follow door, terminal, station, contact, exhibit then thing priority even for overlapping attributes',and(...cases));
  account(t,source,kind,'kindOf');
  const reads=t.bool('reads'),dynamic=t.bool('hasLive'),active=t.bool('live'),room=t.bool('room');
  const test=predicate(filter.body,{'p.reads':flag(reads),'p.live':flag(dynamic),'p.live()':flag(active)});
  const gate=body(live.body);
  assert.equal(gate.whenTrue.expression.getText(),'room.picks.filter');
  assert.equal(gate.whenFalse.getText(),'[]');
  const included=and(predicate(gate.condition,{room:flag(room)}),test);
  const n=t.int('lookedAt'),m=t.int('retained');
  t.assume(between(m,0,n));
  const next=ite(included,add(m,1),m);
  t.prove('Only present, non-reader picks without a veto enter the live list, including static picks',
    eq(included,and(room,not(reads),or(not(dynamic),active))));
  t.prove('A filter step appends a qualifying pick once, preserving the previous order and bounded prefix length',
    and(between(next,m,add(n,1)),implies(included,eq(next,add(m,1))),implies(not(included),eq(next,m))));
  account(t,source,live,'livePicks',domain+' The filter appends in source order.');account(t,source,filter,'includeLivePick');
  const [readList,make,stops,keyList,key]=all(v(station,'picks'),ts.isArrowFunction);
  const item=body(make.body),surface=t.bool('hasSurface');
  const title=arrow(station,'titles');
  assert.equal(title.body.getText(),'[p.url, p.title]');
  const label=fn(station,'label');
  const info=guarded(t,source,label,'label',{'p.surface':flag(surface)},'path label','eba6b595a5e036ab22281ee58cab29fe99decb91673cd3bb160d38fb26dc2363',
    'The surface flag determines whether this helper includes a source path and a title. A lookup uses the portion before the first hash.');
  const primary=t.int('titleUrl'),name=t.int('title'),search=t.int('path'),priorTitle=t.int('priorTitle');
  const lookup=ite(eq(primary,search),name,priorTitle);
  t.prove('Only surface labels consult the source. A title insertion replaces the value exactly for an equal path',
    and(occurred(info,'path label',surface),implies(eq(primary,search),eq(lookup,name)),implies(ne(primary,search),eq(lookup,priorTitle))));
  account(t,source,title,'titlePair','For each post followed by each project the URL is the key, with the latest value winning in the built-in Map.');
  assert.equal(readList.body.expression.getText(),'livePicks().map');assert.equal(keyList.body.expression.getText(),'livePicks().map');
  assert.equal(key.body.elements.length,2);
  const id=t.int('pickId'),entered=t.bool('physical'),rawName=t.int('name'),verb=t.int('verb');
  t.assume(lt(0,id),le(0,rawName),le(0,verb));
  const env={'idOf(p)':num(id),'p.enter?.()':flag(entered),'p.name':num(rawName),'p.verb':num(verb),"''":num(0),'kindOf(p)':num(category)};
  const field=k=>read(effectValue(item,k),env);
  const keyId=read(key.body.elements[0],env),keyEntry=read(key.body.elements[1],env);
  t.prove('Every public pick and its polling key agree on identity and immediate readability',
    and(eq(field('id'),id),eq(field('canRead'),entered),eq(keyId,field('id')),eq(keyEntry,field('canRead')),eq(field('kind'),category)));
  t.prove('Name and verb pass through with empty labels for absent text',
    and(eq(field('name'),rawName),eq(field('verb'),verb)));
  const spreads=item.properties.filter(ts.isSpreadAssignment).map(e=>body(e.expression));
  assert.equal(spreads.shift().getText(),'label(p)');
  const extras=['p.door?.stops','p.cta','p.cue'];
  assert.equal(spreads.length,3);
  const on=extras.map((k,i)=>t.bool('metadata'+i));
  const attach=spreads.map((p,i)=>{
    assert.equal(p.whenFalse.getText(),'{}');assert.equal(p.whenTrue.properties[0].name.getText(),['stops','cta','cue'][i]);
    return eq(predicate(p.condition,{[extras[i]]:flag(on[i])}),on[i]);
  });
  t.prove('Stops, call-to-action and input cue are included only when their own marker is present',and(...attach));
  assert.equal(stops.parameters[0].name.getText(),'[, to]');assert.equal(stops.body.getText(),'to');
  const destination=t.int('stopId');
  t.assume(between(destination,1,6));
  t.prove('Displayed stop IDs project the destination without substituting the label',eq(read(stops.body,{to:num(destination)}),destination));
  source.review('UI pick and key mapping',[readList,keyList],'2ed528922662f2d1a9848370089dc6400016976fb98dbd188c8407b743a88230',[...spreads.map(s=>s.condition),effectValue(item,'canRead'),key.body.elements[1]]);
  for(const [n,title] of [[readList,'publicPicks'],[make,'publicPick'],[stops,'stopDestination'],[keyList,'pickKeys'],[key,'pickKey']]){
    account(t,source,n,title,domain+' Mapping preserves order. Subscription comparisons assume stable metadata and a stable enter callback result during the poll.');
  }
  return t;
}

export function focusedClaims(source){
  const station=root(source),node=fn(station,'focusedNow'),out=node.body.statements.at(-1).expression;
  const t=new Theory('focus-snapshot','All focused pick fields and reading availability');
  const provided=t.bool('hasSelectionCallback'),missing='(- 2)',nil='(- 3)';
  const enabled=t.bool('focused'),physical=t.bool('entryAvailable'),terminal=t.bool('terminal');
  const index=t.int('selected'),count=t.int('volumes'),id=t.int('id'),order=t.int('tourIndex'),size=t.int('tourCount');
  t.assume(implies(not(provided),eq(index,minus)),between(index,minus,4294967294),between(count,0,4294967295),between(order,minus,op('-',size,1)),lt(0,id));
  const available=between(index,0,op('-',count,1)),book=t.int('volumePath'),external=t.int('sourcePath');
  t.assume(le(0,book),eq(lt(0,book),available),le(0,external));
  const env={p:flag(enabled),'idOf(p)':num(id),'idOf(focus.pick)':num(id),
    'p === room?.terminal':flag(terminal),'room?.volumes[current]':flag(available),
    'p.enter?.()':flag(physical),'focus.pick.enter?.()':flag(physical),'focus.pick':flag(enabled),
    'room.volumes[current]?.url':num(book),'p.source?.()?.url':num(external),
    'order.length':num(size),'order.indexOf(p)':num(order),"'←  BACK'":num(minus),"''":num(0),null:num(nil),
    'p.current?.()':num(ite(provided,index,missing)),'focus.pick.current?.()':num(ite(provided,index,missing)),'-1':num(minus)};
  const labels=['name','verb','backLabel','readLabel','url','title'];
  const names=['p.name','p.verb','p.backLabel','p.enterLabel','p.url?.()','p.title?.()'];
  for(const [i,key] of labels.entries()){
    const token=t.int('optional_'+key);
    t.assume(or(eq(token,missing),le(0,token)));
    env[names[i]]=num(token);
  }
  const bits=['aside','steady','rotatable','list','typing','reads'];
  const accesses=['p.aside','p.steady','p.inspection','p.list','p.typing?.()','p.reads'];
  for(const [i,label] of bits.entries())env[accesses[i]]=flag(t.bool('is_'+label));
  env['focus.pick.typing?.()']=env['p.typing?.()'];
  const holes=[],value=n=>{holes.push(n);return read(n,env,missing);};
  env.current=num(value(v(node,'current')));
  env.physical=flag(value(v(node,'physical')));
  env.retrieving=flag(value(v(node,'retrieving')));
  const field=k=>effectValue(out,k);
  const result=Object.fromEntries(['pick','current','retrieving','canRead','offeredPath',...bits,...labels].map(k=>[k,value(field(k))]));
  const tour=field('tour'),position=value(effectValue(tour,'index')),total=value(effectValue(tour,'count'));
  const typing=env['p.typing?.()'].code;
  const door=t.bool('door'),stops=t.bool('stops'),options=t.bool('options'),description=t.bool('subLabel');
  Object.assign(env,{door:flag(door),'p.options':flag(options),sub:flag(description)});
  const ways=v(node,'ways'),opt=field('options');
  const empty=value(ways.condition),withOptions=value(opt.condition);
  assert.equal(ways.whenTrue.getText(),'[]');assert.equal(ways.whenFalse.left.getText(),'door.stops');
  assert.equal(ways.whenFalse.operatorToken.getText(),'??');
  const grouped=t.int('groupSize');
  t.assume(between(grouped,0,4294967295));
  const wayCount=ite(empty,0,ite(stops,grouped,1));
  const [way,option]=all(node,ts.isArrowFunction),detail=value(body(option.body).condition);
  const destination=t.int('wayDestination'),caption=t.int('wayLabel');
  t.assume(or(eq(destination,missing),between(destination,0,6)),le(0,caption));
  env.to=num(destination);env.label=num(caption);
  const wayDestination=value(effectValue(body(way.body),'to')),wayLabel=value(effectValue(body(way.body),'label'));
  const f=guarded(t,source,node,'focusedNow',env,
    'pick empty order availability retrieving snapshot','2795fb1651071e89381fee8b557a015618906f7ca7d7d08a34b3e0887c479b42',domain+
    ' Every output field is checked. ID, tour index, callbacks, labels and the arrays come from the current pick. Volumes form a dense array with nonempty URL tokens. The optional index defaults to minus one. The current selection and callback values are stable during the snapshot.',{holes});
  assert.equal(out.properties.length,20);
  const present=and(terminal,available,not(physical));
  t.prove('No focus returns null. A focus constructs exactly one complete snapshot with the assigned ID',
    and(eq(f.did('empty'),not(enabled)),occurred(f,'order availability retrieving snapshot',enabled),eq(result.pick,id)));
  t.prove('The focused selection, tour size and index preserve the supplied order, including an absent pick',
    and(eq(result.current,index),eq(position,order),eq(total,size),between(position,minus,op('-',total,1))));
  t.prove('Retrieval happens exactly for a selected terminal volume without a physical entry. Either route permits reading',
    and(eq(result.retrieving,present),eq(result.canRead,or(physical,and(terminal,available))),
      implies(and(terminal,not(available),not(physical)),not(result.canRead))));
  t.prove('Terminal offers use the selected book URL. Other picks use the source URL regardless of the physical state',
    and(eq(result.offeredPath,ite(terminal,book,external)),implies(and(terminal,not(available)),eq(result.offeredPath,0))));
  t.prove('All six Boolean flags match their individual source fields or callbacks',
    and(...bits.map((k,i)=>eq(result[k],env[accesses[i]].code))));
  t.prove('Name, verb, back label, reading label, URL and title preserve supplied values including the empty string',
    and(...labels.map((k,i)=>eq(result[k],ite(eq(env[names[i]].code,missing),i===2?minus:i>=4?nil:0,env[names[i]].code)))));
  t.prove('No door gives no ways. A group keeps its count. A direct or sealed door gets one fallback way',
    eq(wayCount,ite(door,ite(stops,grouped,1),0)));
  t.prove('Each way preserves the label and maps a missing room ID to the empty destination',
    and(eq(wayDestination,ite(eq(destination,missing),0,destination)),eq(wayLabel,caption)));
  t.prove('Options are included precisely when available. Only an option with a nonempty sublabel exposes it',
    and(eq(withOptions,options),eq(detail,description)));
  account(t,source,way,'doorWay');account(t,source,option,'focusOption');
  const key=arrow(station,'focused'),valueKey=body(key.body),items=valueKey.whenTrue.elements;
  assert.equal(valueKey.whenFalse.getText(),'null');assert.equal(items.length,4);
  const keyOn=predicate(valueKey.condition,env),values=items.map(x=>read(x,env,missing));
  t.prove('The poll key is null exactly when the focus is absent and otherwise contains ID, physical entry, selection and typing',
    and(eq(keyOn,enabled),eq(values[0],id),eq(values[1],physical),eq(values[2],index),eq(values[3],typing)));
  const prior=t.int('oldSelection'),had=t.bool('previouslyPhysical');
  const sameKey=and(eq(prior,values[2]),eq(had,values[1]));
  t.prove('For a fixed pick and volume list a change in reading availability cannot hide behind an equal poll key',
    implies(and(enabled,sameKey),and(eq(result.retrieving,and(terminal,between(prior,0,op('-',count,1)),not(had))),
      eq(result.canRead,or(had,and(terminal,between(prior,0,op('-',count,1))))))));
  account(t,source,key,'focusedKey','Assumes the same room and immutable volume list until the next poll. Only the four polled fields and derived availability are covered by the change-detection result.');
  return t;
}

export function publicationClaims(source){
  const station=root(source),now=v(station,'readerNow'),key=arrow(station,'reader'),contact=v(station,'contactNow');
  const t=new Theory('reader-snapshot','Pending reading, contact links and phone layout snapshots','QF_LIRA');
  const pending=t.bool('opening'),W=t.int('width'),phone=le(W,720);
  const preview=t.int('pendingUrl'),room=t.int('pendingRoom'),previewTitle=t.int('previewTitle');
  const active=t.int('readerState'),url=t.int('readerUrl'),title=t.int('readerTitle'),offer=t.int('readerSource');
  t.assume(between(W,1,2147483647),lt(0,preview),between(room,1,6),le(0,previewTitle),between(active,0,4),
    le(0,url),le(0,title),le(0,offer));
  const env={W:num(W),pendingRead:flag(pending),opening:num(room),url:num(preview),null:num(0),
    "'open'":num(2),"'closed'":num(1),"titles.get(url.split('#')[0])":num(previewTitle),
    'r?.offeredBy()?.name':num(offer),'r?.state()':num(active),'room?.reader?.state()':num(active),
    'r?.url()':num(url),'room?.reader?.url()':num(url),'r?.title()':num(title)};
  const [early,late]=all(now,ts.isReturnStatement).map(r=>r.expression);
  const keys=['state','url','title','phone'];
  const holes=[...keys.flatMap(k=>[effectValue(early,k),effectValue(late,k)]),effectValue(early,'opening'),effectValue(late,'source')];
  const readField=(r,k)=>read(effectValue(r,k),env);
  const p=guarded(t,source,now,'readerNow',env,'unpack preview current reader','8249d78fd81cabc913528f5ea26b86ec98f47cda7efa40e0796a0e7241b159e9',domain+
    ' A preview has a positive URL token. The pending title lookup uses the portion before the hash. A missing active reader gives a closed state.',{holes});
  const value=k=>ite(p.did('preview'),readField(early,k),readField(late,k));
  const state=ite(eq(active,0),1,active);
  t.prove('A pending preview takes precedence over the current reader for room, URL, state and title',
    and(occurred(p,'unpack preview',pending),occurred(p,'current reader',not(pending)),
      implies(pending,and(eq(readField(early,'opening'),room),eq(value('state'),2),eq(value('url'),preview),eq(value('title'),previewTitle)))));
  t.prove('Without a pending preview the snapshot falls back to the reader and uses closed when the reader is absent',
    implies(not(pending),and(eq(value('state'),state),eq(value('url'),url),
      eq(value('title'),title),eq(readField(late,'source'),offer))));
  const [current,stateKey,urlKey,small]=key.body.elements;
  assert.equal(current.getText(),'pendingRead');assert.equal(key.body.elements.length,4);
  t.prove('The phone classification and reader key use the same inclusive 720 pixel boundary for all snapshots',
    and(eq(value('phone'),phone),eq(read(small,env),phone),eq(read(stateKey,env),state),eq(read(urlKey,env),url)));
  account(t,source,key,'readerKey',domain+' A title or source change alone does not change this poll key.');
  const status=arrow(station,'contact'),has=t.bool('contactOpen'),links=t.int('linkList');
  t.assume(le(0,links));
  const contactEnv={'room?.comms?.expanded()':flag(has),'room?.comms?.links()':num(links),'[]':num(0)};
  const object=body(contact.body);
  t.prove('The contact snapshot and poll key agree on open state. Missing link data yields an empty list',
    and(eq(read(effectValue(object,'open'),contactEnv),has),eq(read(status.body,contactEnv),has),
      eq(read(effectValue(object,'links'),contactEnv),links)));
  account(t,source,contact,'contactNow',domain+' Zero represents the empty list.');
  account(t,source,status,'contactKey',domain+' Only the expanded flag participates in this key.');
  const glide=arrow(station,'gliding'),view=arrow(station,'view$'),progress=t.real('fraction'),target=t.real('target');
  t.assume(between(progress,'0.0','1.0'));
  const moving=predicate(glide.body,{'focus.f':real(progress)});
  const choice=lower(view.body,{viewTarget:real(target),...tags(['wide','close'])}).code;
  t.prove('Gliding ends at one and a view target exactly one half already selects close',
    and(eq(moving,lt(progress,'1.0')),eq(choice,ite(lt(target,'0.5'),1,2))));
  account(t,source,glide,'gliding','The focus fraction lies between zero and one.');
  account(t,source,view,'viewName','The target is a finite real, including unbounded numeric query settings.');
  return t;
}

export function stationState(source){
  return [identityClaims(source),listClaims(source),focusedClaims(source),publicationClaims(source)];
}
