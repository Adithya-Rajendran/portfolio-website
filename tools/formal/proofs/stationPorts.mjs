// Complete station device adapters, public geometry, cursor selection and debug surfaces.
import assert from 'node:assert/strict';
import { ts, fn, local, method, one, call } from '../lib/source.mjs';
import { Theory, and, eq, ne, not, or, ite, op, between, implies } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { effectValue, assignment } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { stationFile } from './handoff.mjs';
import { stationApi } from './stationTap.mjs';

const main=source=>fn(source.tree(stationFile),'createStation');
const v=(n,k)=>local(n,k).initializer;
const member=(n,key)=>n.properties.find(p=>p.name?.getText()===key);
const raw=n=>ts.isParenthesizedExpression(n)?raw(n.expression):n;
const minus='(- 1)',lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),mul=(a,b)=>op('*',a,b);
const contract='Standard JS property access and direct call on ordinary typed room objects. Callback results are observed when invoked. External functions return normally unless an explicit rejection edge is shown.';
function body(t,s,n,name,notes=contract){s.account(t,n,name,'body',{notes});}
function fallback(n,env,none=0){
  if(ts.isParenthesizedExpression(n))return fallback(n.expression,env,none);
  if(ts.isConditionalExpression(n))return ite(predicate(n.condition,env),fallback(n.whenTrue,env,none),fallback(n.whenFalse,env,none));
  if(ts.isBinaryExpression(n)&&n.operatorToken.getText()==='??'){
    const lhs=fallback(n.left,env,none);
    return ite(eq(lhs,none),fallback(n.right,env,none),lhs);
  }
  return lower(n,env).code;
}
function relay(node,target,env,expected){
  assert(ts.isCallExpression(node)&&node.arguments.length===expected.length,'Wrong arity for '+target);
  assert.equal(node.expression.getText(),target);
  return and(...node.arguments.map((n,i)=>eq(lower(n,env).code,expected[i])));
}
export function turnPorts(source){
  const t=new Theory('station-turn-ports','Public turn handle lifetime, input forwarding and readiness');
  const root=main(source),api=stationApi(source),handle=v(root,'turnApi');
  const offered=t.bool('turnAtCapture'),present=t.bool('currentTurn'),busy=t.bool('busy'),leaving=t.bool('leaving'),reads=t.bool('reads');
  const object=handle.body.statements.at(-1).expression,usable=effectValue(object,'usable');
  const keys=['angle','grab','drag','release','step','moving','grip'];
  const methods=keys.map(k=>effectValue(object,k));
  const f=guarded(t,source,handle,'turnApi',{t:flag(offered)},'capture absent export',
    '6814ae68573424904e4e46ca5a4ba1478ff9733170c375675f94117a6759d00d',contract+' The returned object closes over the turn captured at construction. A retained handle must be retired by the caller when changing rooms.',{
      holes:[usable.body,...methods.map(n=>n.body)]});
  t.prove('Only a room with a turn at the time of access publishes a turn handle',
    and(occurred(f,'capture'),occurred(f,'absent',not(offered)),occurred(f,'export',offered)));
  const ready=predicate(usable.body,{'room?.turn':flag(present),busy:flag(busy),leaving:flag(leaving),'focus.pick?.reads':flag(reads)});
  t.prove('Turning is enabled only when a turn exists now, handoff is idle and the reader does not have focus',
    eq(ready,and(present,not(busy),not(leaving),not(reads))));
  t.cover('A handle captured before leaving a room can subsequently report unavailable',and(offered,not(present),not(ready)));
  body(t,source,usable,'turn.usable','Uses the current room. It checks availability and does not compare controller identity.');
  const args=['a','v','lean','d','camera','H'],env=Object.fromEntries(args.map(key=>[key,num(t.int('input_'+key))]));
  const inputs=[[],[],['a'],['v','lean'],['d'],[],['camera','H']];
  const families=[];
  for(const [index,name] of keys.entries()){
    const arrow=methods[index],names=inputs[index];
    assert.deepEqual(arrow.parameters.map(x=>x.name.getText()),name==='grip'?[]:names);
    const forwards=relay(arrow.body,'t.'+name,env,names.map(k=>env[k].code));
    if(names.length)families.push(forwards);
    source.account(t,arrow,'turn.'+name,names.length?'body':'shape',{notes:'The handler invokes the corresponding captured method directly. Arity and positional arguments are checked. Method effects are covered by the separate turn model.'});
  }
  t.prove('Drag, release, step and grip receive all arguments unchanged and in order',and(...families));
  const accessor=member(api,'turn');
  assert.equal(accessor.body.getText(),'{ return turnApi(); }');
  source.account(t,accessor,'station.turn','shape',{notes:'Returns a fresh turnApi lookup. The lookup and exposed commands have separate obligations.'});
  return t;
}

export function cursorPorts(source){
  const root=main(source),api=stationApi(source),hit=v(root,'hitAt'),set=v(root,'setCursor');
  const t=new Theory('station-pointer-projection','Picking camera, cursor, screen rectangle and sound source placement');
  const crop=t.int('crop'),camera=t.int('camera'),mesh=t.int('pickedMesh'),drone=t.int('drone'),key=t.int('lookup');
  const picked=t.int('pick'),visible=t.bool('pickedVisible'),droneVisible=t.bool('droneVisible');
  t.assume(lt(0,camera),le(0,crop),le(0,mesh),le(0,drone),le(0,key),le(0,picked),implies(eq(key,0),eq(picked,0)),
    eq(eq(picked,0),eq(mesh,0)),implies(visible,lt(0,mesh)),implies(droneVisible,lt(0,drone)));
  const cameraEnv={crop:num(crop),camera:num(camera)},view=ite(eq(crop,0),camera,crop);
  const args=['picks','x','y','W','H','focus.pick'],params=Object.fromEntries(args.map(k=>[k,num(t.int('hit_'+k.replace('.','_')))]));
  const hitCam=hit.body.arguments[1],rawView=fallback(hitCam,cameraEnv);
  const ray=relay(hit.body,'pickHit',{...params,[hitCam.getText()]:num(rawView)},[params.picks.code,view,...args.slice(1).map(k=>params[k].code)]);
  const rect=method(api,'rectOf'),ret=rect.body.statements.at(-1).expression;
  const rectCam=ret.whenTrue.arguments[1],draw=fallback(rectCam,cameraEnv);
  const use=predicate(ret.condition,{p:num(picked)}),empty=lower(ret.whenFalse,{null:num(0)}).code;
  const geometry=relay(ret.whenTrue,'rectOfPick',{p:num(picked),[rectCam.getText()]:num(draw),...params},[picked,view,params.W.code,params.H.code]);
  const q=guarded(t,source,rect,'station.rectOf',{},'lookup result','c1eaf453a3f617b7ae898c930095eba3a588ec635c6f8384ff8a5e3f029ed0cb',contract,{holes:[ret]});
  t.prove('Hit testing and rectangle lookup pass the same crop or camera and the current viewport unchanged',
    and(ray,geometry,occurred(q,'lookup result'),eq(use,ne(picked,0)),eq(empty,0),lt(0,rawView),eq(rawView,draw)));
  body(t,source,hit,'hitAt','Forwards the list, pointer, viewport, camera and current focus to the separately checked picker.');
  const exists=t.bool('hasHit'),same=t.bool('sameFocus'),custom=t.bool('hasCustom'),style=t.int('returnedStyle'),current=t.int('priorStyle');
  const code=v(set,'c');
  const cursor=lower(code,{ph:flag(exists),"''":num(0),"'pointer'":num(1),'ph.pick':flag(same),'focus.pick':flag(true),
    'ph.pick.cursor':flag(custom),'ph.pick.cursor(ph.hit.uv!)':num(style)}).code;
  const f=guarded(t,source,set,'setCursor',{'canvas.style.cursor':num(current),c:num(cursor)},'select assign',
    '572e1edb0dc225d568413cac00782dc0962cc270f80439c4224f3273fc4f440e',contract+' A custom cursor returns the observed style token. Empty and pointer have fixed style tokens.',{holes:[code]});
  const intended=ite(exists,ite(and(same,custom),style,1),0),after=ite(f.did('assign'),cursor,current);
  t.prove('No hit clears the cursor. Only the focused hit may supply a custom style, with redundant writes suppressed',
    and(eq(cursor,intended),eq(after,intended),eq(f.did('assign'),ne(current,intended))));
  const sound=method(api,'soundPoint'),sourceExpr=v(sound,'source'),original=t.bool('cachedSphere'),produced=t.bool('calculatedSphere');
  const env={id:num(key),null:num(0),'room?.drone':num(drone),mesh:num(mesh)};
  const src=lower(sourceExpr,env).code;
  const seen=ite(eq(key,0),droneVisible,visible);
  const sphere='mesh.geometry.boundingSphere';
  const soundView=one(sound,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='??','sound camera');
  const g=guarded(t,source,sound,'station.soundPoint',{...env,'source?.visible':flag(seen),[sphere]:flag(original)},
    'mesh source empty origin compute copy project','dc92e9a1b365cd8a9b8b1cb416fee535a43d8d2c1c1cd04824251287de20b989',contract+
      ' The source needs visibility. Sphere computation may leave a missing value. Matrix and array operations follow Three.js contracts.',{
      holes:[sourceExpr,soundView],
      step(name,self,n,pc){if(name==='compute')self.set(sphere,flag(produced),pc);}
    });
  const selectable=and(seen,ne(key,0)),cached=or(original,produced);
  t.prove('The null identifier targets the drone. A missing or invisible source has no sound point',
    and(eq(src,ite(ne(key,0),mesh,drone)),occurred(g,'empty',not(seen)),occurred(g,'origin project',seen),implies(seen,lt(0,src))));
  t.prove('Only a visible picked mesh with no sphere starts a computation. Copy requires a sphere afterwards',
    and(occurred(g,'compute',and(selectable,not(original))),occurred(g,'copy',and(selectable,cached)),
      implies(g.did('copy'),g.get(sphere))));
  t.prove('Both world and inverse-view transforms use the visible source and the same view selection as hit testing',
    and(eq(fallback(soundView,cameraEnv),rawView),implies(g.did('project'),and(lt(0,src),lt(0,rawView)))));
  t.cover('A visible mesh may fall back to its origin after a missing sphere',and(selectable,not(cached)));
  return t;
}

export function displayPorts(source){
  const t=new Theory('station-interface','Reader and route frames, selection, clock source and dimensions');
  const api=stationApi(source),reads=effectValue(api,'reads'),count=method(api,'volumesCount'),frame=effectValue(api,'frameOf');
  const room=t.bool('room'),supported=t.bool('canRead'),books=t.bool('hasVolumes'),length=t.int('volumeCount');
  t.assume(between(length,0,4294967295),implies(books,room));
  const allowed=predicate(reads.body,{'room?.reads(url)':flag(and(room,supported))});
  const available=fallback(count.body.statements[0].expression,{'room?.volumes?.length':num(ite(books,length,minus))},minus);
  t.prove('Missing room features are unavailable. A present volume list reports its exact length including zero',
    and(eq(allowed,and(room,supported)),eq(available,ite(and(room,books),length,0)),between(available,0,4294967295)));
  body(t,source,reads,'station.reads');body(t,source,count,'station.volumesCount');
  const pending=t.bool('pending'),preview=t.int('preview'),live=t.int('liveFrame');
  t.assume(lt(0,preview),le(0,live),implies(not(room),eq(live,0)));
  const displayed=fallback(frame.body,{pendingRead:flag(pending),'readerFrame(W, readerBounds(W, H))':num(preview),'room?.reader?.frame()':num(live),null:num(0)});
  t.prove('A pending preview takes precedence and an absent reader without a preview produces an empty frame',
    and(eq(displayed,ite(pending,preview,live)),implies(and(not(room),not(pending)),eq(displayed,0))));
  body(t,source,frame,'station.frameOf','Preview uses the dedicated reader layout proof. An absent frame is the null token.');
  const card=method(api,'routeCard'),ret=card.body.statements.at(-1).expression;
  const i=t.int('stationNumber'),busy=t.bool('busy'),leaving=t.bool('leaving'),route=t.int('routeResult');
  t.assume(le(minus,i),le(0,route),implies(not(room),eq(route,0)));
  const ask=and(not(busy),not(leaving),ne(i,minus));
  const vars={busy:flag(busy),leaving:flag(leaving),'i != null':flag(ne(i,minus)),'room?.routeCard?.(i)':num(route),null:num(0)};
  const shown=fallback(ret,vars);
  const f=guarded(t,source,card,'station.routeCard',{},'station result','7ff36bf79c28dfe0c6329dddf2f357bf3c61a8bb5fec6e873200d87fd25fea86',contract,{holes:[ret]});
  t.prove('Only an idle station with a selected route stop may return its card, including stop zero',
    and(occurred(f,'station result'),eq(predicate(ret.condition,vars),ask),eq(shown,ite(ask,route,0)),
      implies(and(not(busy),not(leaving),eq(i,0)),eq(shown,route))));
  t.cover('A first-stop card is actually shown',and(eq(i,0),lt(0,shown)));
  const choice=method(api,'choose'),cmd=choice.body.statements[0].expression;
  assert.equal(cmd.expression.expression.expression.getText(),'focus.pick?.options');
  assert(cmd.expression.questionDotToken&&cmd.expression.expression.questionDotToken);
  const opt=cmd.expression.expression.argumentExpression,slot=cmd.expression.argumentExpression;
  const option=t.int('option'),n=t.int('choices'),has=t.bool('hasChoices');
  t.assume(between(n,0,4294967295));
  const actual=lower(opt,{i:num(option)}).code,field=lower(slot,{}).code;
  const g=guarded(t,source,choice,'station.choose',{},'invoke poll','b1403e298d293cf173c7e83d022f93158969dd2332fecd6657c6817ac29db75b',contract+
    ' Options are dense tuples with an action at index one. The callback must return for the poll to follow.',{holes:[opt,slot]});
  const dispatch=and(g.did('invoke'),has,le(0,actual),lt(actual,n));
  t.prove('Selection invokes only the requested in-range action and polls once, even for a missing option',
    and(eq(dispatch,and(has,le(0,option),lt(option,n))),implies(dispatch,and(eq(actual,option),eq(field,1))),
      g.once('poll'),g.did('poll')));
  const clock=effectValue(api,'clockView'),marks=effectValue(api,'annotations');
  const software=t.bool('software'),cached=t.int('displayedClock'),observed=t.int('observedClock');
  const dims={W:num(t.int('width')),H:num(t.int('height'))};
  const viewport=[dims.W.code,dims.H.code];
  const clockValue=lower(clock.body,{software:flag(software),displayedClock:num(cached),'observer.read(W, H)':num(observed)}).code;
  t.prove('Software exposes the displayed clock. Hardware clock and annotation reads receive current width and height',
    and(eq(clockValue,ite(software,cached,observed)),relay(clock.body.whenFalse,'observer.read',dims,viewport),relay(marks.body,'instrument.read',dims,viewport)));
  body(t,source,clock,'station.clockView');body(t,source,marks,'station.annotations');
  const content=method(api,'setReaderContentReady'),cover=method(api,'setCovered');
  const ready=t.bool('ready'),head=t.int('heading'),region=t.int('region'),rect=t.int('rectangle');
  const write=content.body.statements[0].expression,notify=content.body.statements[1].expression;
  assert.equal(assignment(write)[0],'readingChanged');
  const h=guarded(t,source,content,'station.setReaderContentReady',{},'dirty deliver','41a9128edb0d5b7c318117d6838e3ac0c8795b9b9e898fcbdfb951be19d1b209',contract,
    {holes:[write.right,...notify.arguments]});
  const set=cover.body.statements[0].expression;
  assert.equal(assignment(set)[0],'covered');
  const k=guarded(t,source,cover,'station.setCovered',{},'store','8a257b4482a61b4c0fbe634e12c7ba732ee41fdd5bb4d259b4182c0fef399503',contract,{holes:[set.right]});
  const after=lower(set.right,{rect:num(rect),_region:num(region)}).code;
  t.prove('Content readiness always dirties the reader and forwards readiness and heading height. Cover stores the supplied rectangle',
    and(occurred(h,'dirty deliver'),predicate(write.right,{}),
      relay(notify,'room?.reader?.content',{ready:flag(ready),headHeight:num(head)},[ready,head]),
      occurred(k,'store'),eq(after,rect)));
  for(const name of ['jump','readerScrollTo']){
    const node=method(api,name);
    assert.equal(node.body.statements.length,0);
    source.account(t,node,'station.'+name,'shape',{notes:'This is an empty method. No scroll or navigation behavior is implemented here.'});
  }
  return t;
}

export function contactPorts(source){
  const api=stationApi(source),t=new Theory('contact-field','Contact surface activation and conversion of client rectangles to screen coordinates','QF_NIRA');
  const w=t.real('width'),h=t.real('height'),progress=t.real('focusProgress'),image=t.int('bitmap');
  const available=t.bool('contact'),visible=t.bool('field'),link=t.bool('linkPresent');
  t.assume(lt('0.0',w),lt('0.0',h),between(progress,'0.0','1.0'),lt(0,image),implies(visible,available),implies(link,available));
  const args=['left','top','span','height'].map(k=>t.real('normalized_'+k));
  t.assume(le('0.0',args[2]),le('0.0',args[3]));
  const projected=args.map((a,i)=>mul(a,i%2?h:w));
  const env={W:real(w),H:real(h),'focus.f':real(progress),'f[0]':num(image),null:num(0)};
  args.forEach((a,i)=>Object.assign(env,{['f['+(i+1)+']']:real(a),['r['+i+']']:real(a)}));
  const field=method(api,'contactField'),input=v(field,'f'),data=field.body.statements[1].expression;
  const linkRect=method(api,'contactLinkRect'),r=linkRect.body.statements[1].expression;
  const ok=predicate(input.condition,env);
  assert.equal(input.whenTrue.getText(),'room?.comms?.field()');assert.equal(input.whenFalse.getText(),'null');
  const ready=predicate(data.condition,{f:flag(and(visible,ok))}),shown=predicate(r.condition,{r:flag(link)});
  const f=guarded(t,source,field,'station.contactField',{},'field result','b8443e6df36edf1a7e33e2b79a4acf138a313514f84a3088e5a436cb3a261a7f',contract+' Positive width and height, nonnegative field sizes, real arithmetic.',{holes:[input.condition,data]});
  const g=guarded(t,source,linkRect,'station.contactLinkRect',{},'link result','8b1c5c65854186092652ed9c29cb246775d0170678a6a4f35046e9b83feee6c1',contract,{holes:[r]});
  const pixels=effectValue(data.whenTrue,'rect'),picture=effectValue(data.whenTrue,'image');
  t.prove('Only the completed focus exposes a present contact surface. Link hit areas remain independently queryable',
    and(occurred(f,'field result'),occurred(g,'link result'),eq(ready,and(visible,eq(progress,'1.0'))),eq(shown,link),
      eq(lower(data.whenFalse,env).code,0),eq(lower(r.whenFalse,env).code,0)));
  t.prove('The image reference is preserved and both rectangle conversions use the right dimension for every coordinate',
    and(eq(lower(picture,env).code,image),relay(pixels,'toRect',env,projected),relay(r.whenTrue,'toRect',env,projected)));
  t.prove('Nonnegative normalized screen extents preserve their sign and strictly positive sizes remain positive',
    and(...[2,3].flatMap(i=>[le('0.0',projected[i]),eq(lt('0.0',projected[i]),lt('0.0',args[i]))])));
  const set=method(api,'setContactLinkState'),invoke=set.body.statements[0].expression;
  const i=t.int('index'),style=t.int('style');
  const m=guarded(t,source,set,'station.setContactLinkState',{},'notify','6000bf71fc6117cefd2cb42cd2b661848e0b779de4e0efd41d559d98705441cc',contract,{holes:[...invoke.arguments]});
  t.prove('The contact device receives both the requested link index and state in order when present',
    and(occurred(m,'notify'),relay(invoke,'room?.comms?.setLinkState',{i:num(i),state:num(style)},[i,style])));
  return t;
}

export function debugPorts(source){
  const t=new Theory('station-diagnostics','Current debug snapshots and the optional light-frame command');
  const api=stationApi(source),debug=effectValue(api,'debug');
  const room=t.bool('hasRoom'),turn=t.bool('hasTurn'),volumes=t.bool('hasVolumes'),n=t.int('n'),k=t.int('held');
  t.assume(implies(turn,room),implies(volumes,room),between(n,0,4294967295),le(minus,k));
  const getter=method(debug,'turn'),choice=getter.body.statements.at(-1).expression,grip=effectValue(choice.whenTrue,'grip');
  const f=guarded(t,source,getter,'debug.turn',{},'capture return','01ccb5ed9023c338ef95eb28491f361c9502ce6615449b3e1418a7e28826491b',contract,{holes:[choice.condition,grip]});
  const camera=t.int('camera'),h=t.int('height');
  t.prove('A debug turn snapshot requires the current turn and its grip uses the station camera and height',
    and(occurred(f,'capture return'),eq(predicate(choice.condition,{t:flag(turn)}),and(room,turn)),
      relay(grip.body,'t.grip',{camera:num(camera),H:num(h)},[camera,h])));
  body(t,source,grip,'debug.grip');
  const list=effectValue(debug,'volumes'),held=effectValue(debug,'held'),entry=list.body.arguments[0];
  const slug=t.int('slug'),title=t.int('title'),item=raw(entry.body);
  t.assume(lt(0,slug),lt(0,title));
  const env={slug:num(slug),title:num(title)};
  assert.equal(list.body.expression.name.text,'map');
  assert.equal(entry.parameters[0].name.getText(),'{ slug, title }');
  assert.equal(item.properties.length,2);
  const size=fallback(list.body.expression.expression,{'room?.volumes':num(ite(volumes,n,minus)),'[]':num(0)},minus);
  const valid=and(volumes,le(0,k),lt(k,n));
  const heldValue=fallback(held.body,{'room?.volumes?.[room.heldVolume()]?.slug':num(ite(valid,slug,0)),null:num(0)});
  t.prove('Volume snapshots preserve exactly the slug and title, with no selected slug for any absent index',
    and(eq(size,ite(volumes,n,0)),eq(lower(effectValue(item,'slug'),env).code,slug),eq(lower(effectValue(item,'title'),env).code,title),
      eq(heldValue,ite(and(room,volumes,le(0,k),lt(k,size)),slug,0))));
  body(t,source,entry,'debug.volume');body(t,source,list,'debug.volumes','Dense standard array map. A missing list falls back to a new empty array.');
  body(t,source,held,'debug.held','The optional lookup is empty for a missing room, missing volumes or a negative or out-of-range index.');
  const focus=effectValue(debug,'setFocus'),pick=t.int('pick');
  t.assume(le(minus,pick));
  const command=fallback(focus.body.arguments[0],{pick:num(pick),null:num(0)},minus);
  assert.equal(focus.body.expression.getText(),'setFocus');
  t.prove('A missing debug target becomes null and selected objects are forwarded unchanged',eq(command,ite(lt(0,pick),pick,0)));
  body(t,source,focus,'debug.setFocus','Negative one is undefined and zero denotes null.');
  const mode=effectValue(debug,'mode'),state=raw(mode.body);
  const level=t.int('lighting'),active=t.bool('lights'),disabled='(- 2)';
  t.assume(le(0,level));
  const result=fallback(effectValue(state,'fx'),{'lighting?.level':num(ite(active,level,minus)),"'off'":num(disabled)},minus);
  t.prove('No lighting instance reports off, even when zero is a possible active level',eq(result,ite(active,level,disabled)));
  for(const [node,name] of [[mode,'mode'],[effectValue(debug,'ready'),'ready'],...[ 'gov','room','DSCALE'].map(key=>[method(debug,key),key])]){
    source.account(t,node,'debug.'+name,'shape',{notes:'A reviewed diagnostic projection. No numerical claim for the formatted scale or diagnostic dimensions.'});
  }
  const light=method(debug,'lightFrame');
  const fails=t.bool('updateThrows'),drawFail=t.bool('drawThrows'),clock=t.int('time');
  const update=call(light,'room!.update').arguments[0],draw=call(light,'draw').arguments[0];
  const timing={t:num(clock)};
  const g=guarded(t,source,light,'debug.lightFrame',{},'eye aim world time update draw','0feb6fd36cfd863d8e8ffd6c876cac342efc0e2e0f7fb2c231880ecde56a5ab1',
    'A manual frame command with valid eye and target tuples. Three.js camera operations succeed. A missing room, update failure or draw failure aborts the command.',{
      holes:[update,draw],
      step(name,self,node,pc){
        if(name==='update')return self.mayThrow(node,pc,or(not(room),fails),'missing room or update failure');
        if(name==='draw')return self.mayThrow(node,pc,drawFail,'draw failure');
      }
    });
  t.prove('A light-frame command cannot draw after a missing or failing update, and both phases share the requested time',
    and(occurred(g,'eye aim world time update'),occurred(g,'draw',and(room,not(fails))),
      eq(g.result.done,and(room,not(fails),not(drawFail))),eq(lower(update,timing).code,clock),eq(lower(draw,timing).code,clock)));
  source.review('Read-only debug fields',[mode,effectValue(debug,'ready'),...['gov','room','DSCALE'].map(k=>method(debug,k))],'8501c91ec92f2fd83ef09d09d673c4b12ef18bab88fc6ff16f1755e467be22cd');
  return t;
}

export function stationPorts(source){
  return [turnPorts(source),cursorPorts(source),displayPorts(source),contactPorts(source),debugPorts(source)];
}
