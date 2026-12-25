// Shell events, activation, reader navigation and subscription eligibility.
import assert from 'node:assert/strict';
import { fn, ts, local, call, one, all } from '../lib/source.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { effectValue } from '../lib/control.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { Theory, and, eq, not, implies, ite, op, or } from '../lib/logic.mjs';
import { bootFile } from './handoff.mjs';

const event=(root,key)=>one(root,n=>ts.isCallExpression(n)&&n.expression.getText()==='addEventListener'&&n.arguments[0].text===key,key).arguments[1];
const localFn=(root,name)=>local(root,name).initializer;
function events(source,root){
  const t=new Theory('shell-events','Errors, activation, focus and reader events');
  const value=t.bool('hasError'),observer=t.bool('observerMessage'),plain=t.bool('plain'),busy=t.bool('busy'),room=t.bool('hasRoom');
  const errors=recordedFlow(t,source,event(root,'error'),'windowError',{'e.error':flag(value),"e.message.startsWith('ResizeObserver loop')":flag(observer)},
    [['fail',"fail('ERROR: ' + (e.message || 'failed to start'))"]],'One error event. The handler recognizes the ResizeObserver message prefix.');
  t.prove('Only a ResizeObserver message without an error object avoids the failure handler',
    eq(errors.did('fail'),or(value,not(observer))));
  const host=localFn(root,'host'),blocked=t.bool('internalLinkDeclined'),href=t.bool('href'),labels=t.bool('hideLabels');
  const nav=recordedFlow(t,source,effectValue(host,'onLink'),'hostLink',{'onLink(href) === false':flag(blocked),href:flag(href)},
    [['open',"window.open(href, '_blank', 'noopener')"]],'A declined link is a strict false return. The browser controls whether a new window actually opens.');
  const shown=recordedFlow(t,source,effectValue(host,'onShown'),'hostShown',{'busy()':flag(busy)},[['sync','syncUrl()']],'The busy predicate is sampled at callback entry.');
  t.prove('Only a declined nonempty link requests a separate window',eq(nav.did('open'),and(blocked,href)));
  t.prove('A newly shown reader synchronizes its URL only when the shell is free',eq(shown.did('sync'),not(busy)));
  const plainFn=localFn(root,'plain'),labelFn=effectValue(host,'labels'),can=localFn(root,'can');
  const isPlain=predicate(plainFn.body,{"html.classList.contains('station')":flag(not(plain))});
  const allow=predicate(can.body,{'station.room.get().id':flag(room),'busy()':flag(busy),'plain()':flag(isPlain)});
  const visible=predicate(labelFn.body,{"html.hasAttribute('data-no-labels')":flag(labels)});
  t.prove('Room commands are enabled exactly for an idle displayed station room',
    eq(allow,and(room,not(busy),not(plain))));
  t.prove('The no-labels flag suppresses host labels',eq(visible,not(labels)));
  for(const [key,node] of [['plain',plainFn],['can',can],['labels',labelFn]])
    source.account(t,node,key,'body',{notes:'Boolean result for the current DOM and station state.'});
  const activate=localFn(root,'activate'),mode=localFn(root,'setMode');
  const active=predicate(local(activate,'active').initializer,{'plain()':flag(isPlain)});
  const set=activate.body.statements[1].expression;
  assert.equal(activate.body.statements.length,3);assert.equal(set.left.getText(),'window.history.scrollRestoration');
  const behavior=lower(set.right,{active:flag(active),"'manual'":num(1),"'auto'":num(0)});
  const assigned=predicate(call(activate,'station.setActive').arguments[0],{active:flag(active)});
  assert.equal(mode.body.statements.length,2);assert.equal(mode.body.statements[0].getText(),'html.className = name;');
  const reapply=predicate(call(mode,'station.setActive').arguments[0],{'plain()':flag(isPlain)});
  t.prove('Both activation paths enable the station only outside plain mode, with matching scroll restoration on activation',
    and(eq(assigned,not(plain)),eq(reapply,assigned),eq(behavior.code,ite(assigned,1,0))));
  for(const [node,name] of [[activate,'activate'],[mode,'setMode']])source.account(t,node,name,'body',
    {notes:'The plain flag is sampled after the class change for setMode. The browser receives the selected scroll mode.'});
  const same=t.bool('sameFocusedPick'),focus=call(root,'station.focused.subscribe').arguments[0];
  const changed=recordedFlow(t,source,focus,'focusChanged',{same:flag(same),'station.room.get().id':flag(room),'busy()':flag(busy)},[
    ['compare','const same = (f?.pick ?? null) === (focusNow?.pick ?? null);'],['remember','focusNow = f'],['sync','syncUrl()']],
  'The previous and new picks are compared by their null-normalized identity.');
  t.prove('A changed focus records the new snapshot and synchronizes only when the room is live and free',
    and(changed.did('remember'),eq(changed.did('sync'),and(not(same),room,not(busy)))));
  const loading=t.bool('loading'),none=t.bool('nullRoomId');
  const state=recordedFlow(t,source,call(root,'station.room.subscribe').arguments[0],'roomChanged',{
    "s.status === 'loading'":flag(loading),'s.id === null':flag(none),
  },[['disconnect','unturn?.()'],['reset','unturn = null']],'The disconnect call is optional when no turn listener is attached.');
  t.prove('Only an empty loading room resets the turn binding',
    and(eq(state.did('disconnect'),and(loading,none)),eq(state.did('reset'),and(loading,none))));
  const escape=t.bool('escape'),handled=t.bool('prevented'),flight=t.bool('pending'),opening=t.bool('opening');
  const key=recordedFlow(t,source,event(root,'keydown'),'cancelOpening',{"event.key === 'Escape'":flag(escape),'event.defaultPrevented':flag(handled),
    inflight:flag(flight),'station.reader.get().opening':flag(opening)},[['consume','event.preventDefault()'],['back','back()']],
    'One keydown event in the shell, separate from list navigation.');
  const cancel=and(escape,not(handled),flight,opening);
  t.prove('An unhandled Escape during an in-flight reader opening requests Back and consumes the key',
    and(eq(key.did('consume'),cancel),eq(key.did('back'),cancel)));
  return t;
}

function doors(source,root){
  const t=new Theory('shell-doors','Reader titles, connected doors and transition into an article','QF_LIRA');
  const failed=t.bool('failed'),plain=t.bool('plain'),read=t.bool('reading'),known=t.bool('knownTitle');
  const door=recordedFlow(t,source,call(root,'connectDoors').arguments[0],'travelFromPreview',{
    failed:flag(failed),'plain()':flag(plain),'to.read':flag(read),'titles.has(to.read)':flag(known),
  },[['lookup',"const to = routeOf({ pathname: path, hash: '' });"],['assign',"location.assign(path + '?view=read' + hash)"],
    ['go','go(path + search + hash)'],['reconcile','reconcile()']],
  'Door path, hash and title lookup are inputs. Checks the local route request and fallback navigation.');
  const pass=and(not(failed),not(plain)),external=and(read,not(known)),route=and(pass,not(external));
  t.prove('A failed or plain shell ignores connected preview doors',
    and(eq(door.did('lookup'),pass),implies(not(pass),and(not(door.did('assign')),not(door.did('go'))))));
  t.prove('Unknown reading targets navigate directly, otherwise an eligible door updates and reconciles once',
    and(eq(door.did('assign'),and(pass,external)),eq(door.did('go'),route),eq(door.did('reconcile'),route),door.once('reconcile')));
  const match=t.bool('focusedPathMatches'),title=t.bool('alreadyTitled');
  const named=recordedFlow(t,source,call(root,'readerPort.setTitled').arguments[0],'readerTitled',{
    "f?.url?.split('#')[0] === path":flag(match),'f.title':flag(title),'titles.has(path)':flag(known)},
    [['record','named.set(path, title)'],['current','const f = station.focused.get();'],['title','document.title = title']],
    'An incoming title can fill a missing title on the currently focused article.');
  t.prove('An incoming article title is recorded and only changes the document for an otherwise untitled matching focus',
    and(named.did('record'),eq(named.did('title'),and(match,not(title),not(known)))));
  const step=fn(root,'stepIn'),anchor=t.bool('headingFound'),error=t.bool('readRejects');
  const begin=recordedFlow(t,source,step,'stepIn',{failed:flag(failed),read:flag(read),at:flag(anchor)},[
    ['where',step.body.statements[1]],['station',"setMode('station')"],['scroll','scrollTo(0, 0)'],['size','wired.size()'],
    ['view',"station.setView('wide', { now: true })"],['anchor','readerPort.scrollTo(at)'],
    ['read','await readPost(read, false)',(f,n,pc)=>f.mayThrow(n,pc,error,'read rejection')],
  ],'A transition begins on a nonfailed shell. Position selection is taken from the heading search and reading can reject.');
  t.prove('A failed shell causes no station transition, scroll, resize or view change',
    and(...['station','scroll','size','view'].map(k=>eq(begin.did(k),not(failed)))));
  t.prove('A live transition honors a found heading, reads only a requested article and propagates its rejection',
    and(eq(begin.did('anchor'),and(not(failed),anchor)),eq(begin.did('read'),and(not(failed),read)),eq(begin.result.fail,and(not(failed),read,error))));
  const filter=one(step,ts.isArrowFunction,'step-in marker filter'),height=t.real('viewport'),top=t.real('heading');
  const pick=predicate(filter.body,{'h.getBoundingClientRect().top':real(top),innerHeight:real(height)});
  t.prove('Step-in applies the same forty-percent marker threshold as manual entry',
    eq(pick,op('<',op('*','5.0',top),op('*','2.0',height))));
  source.account(t,filter,'headingFilter','body',{notes:'Real-valued marker positions, with selection of the last eligible heading by the caller.'});
  return t;
}

function projections(source,root){
  const t=new Theory('shell-bindings','Shell mount, index and data projections');
  const current=t.int('requestedPath'),path=t.int('postPath');
  const match=call(root,'site.posts.some').arguments[0];
  t.prove('A post matches the requested article only by exact URL',
    eq(predicate(match.body,{url:num(path),requested:num(current)}),eq(path,current)));
  source.account(t,match,'postMatches','body',{notes:'URL identity in the article-index membership test.'});
  const title=one(local(root,'titles'),ts.isArrowFunction,'title projection'),host=localFn(root,'host'),opts=localFn(root,'options');
  const expose=call(root,'exposeLobby').arguments[1],layer=one(root,n=>ts.isBinaryExpression(n)&&n.left.getText()==='layer','layer assignment');
  const [mount,error]=all(layer,ts.isArrowFunction);
  const touched=one(root,n=>ts.isArrowFunction(n)&&n.body.getText()==='{ touched = true; }','input marker');
  const message=localFn(root.getSourceFile(),'message');
  const caught=t.bool('nativeError'),native=t.int('errorMessage'),str=t.int('stringConversion');
  const outcome=lower(message.body,{'e instanceof Error':flag(caught),'e.message':num(native),'String(e)':num(str)});
  t.prove('Native errors supply their message and other values use string conversion',
    eq(outcome.code,ite(caught,native,str)));
  source.account(t,message,'message','body',{notes:'Represents the two resulting string values by identity. Conversion is assumed to succeed.'});
  for(const [node,name,expected] of [
    [title,'indexTitle','[p.url, p.title]'],[effectValue(host,'travel'),'hostTravel','{ lead(to); }'],
    [event(root,'unhandledrejection'),'unhandledRejection',"fail('ERROR: ' + ((e.reason as Error | undefined)?.message || e.reason || 'failed to load'))"],
    [effectValue(opts,'enter'),'pageEnter','{ lead(id); }'],[effectValue(opts,'readPost'),'pageReadPost','{ readPost(url, false); }'],
    [mount,'mountLayer',"page.mount(document.getElementById('app') as HTMLElement, { station, page: options, demo: Demo, content, addresses: sink, history })"],
    [error,'mountFailure','{ why = message(e); return null; }'],[localFn(root,'offer'),'offerEntry','mounted.offer(route().id)'],
    [touched,'markTouched','{ touched = true; }'],[effectValue(expose,'enter'),'debugEnter','lead(id)'],
    [effectValue(expose,'readPost'),'debugReadPost','{ void readPost(url, fly); }'],[effectValue(expose,'marks'),'displayMarks','mounted.display()'],
    [call(root,'startRoom').arguments[1],'startLater','mounted.later()'],
  ]){
    assert.equal(node.body.getText(),expected);
    source.account(t,node,name,'shape',{notes:'Exact callback projection or forwarding operation. The invoked callee or browser is a separate contract.'});
  }
  return t;
}

export function hooks(source) {
  const root=fn(source.tree(bootFile),'boot');
  return [events(source,root),doors(source,root),projections(source,root)];
}
