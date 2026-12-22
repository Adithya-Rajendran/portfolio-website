// Internal and external link dispatch, Back behavior and guarded reader completion.
import assert from 'node:assert/strict';
import { fn, ts, local, all } from '../lib/source.mjs';
import { Flow, expression, outcome, effectValue } from '../lib/control.mjs';
import { Theory, op, eq, ne, ite, and, or, not, between, implies } from '../lib/logic.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { bootFile, stationFile } from './handoff.mjs';

function linksInternal(source,boot){
  const t=new Theory('links','Link dispatch, in-flight redirection and Back');
  const node=fn(boot,'onLink');
  const present=t.bool('hasHref'),sameSite=t.bool('sameOrigin'),at=t.bool('knownRoomPath'),home=t.bool('homePath');
  const room=t.int('room'),to=t.int('destination'),backLink=t.bool('readerRoomLink'),pending=t.bool('inflight');
  const model=t.bool('modelLink'),failed=t.bool('failed'),read=t.bool('read'),same=t.bool('sameArticle'),can=t.bool('readable');
  const opening=t.bool('opening');
  t.assume(between(room,0,6),between(to,1,6),implies(model,and(at,eq(to,2),not(home))),implies(home,and(not(at),eq(to,1),not(read))));
  const busy=predicate(local(boot,'busy').initializer.body,{inflight:flag(pending),failed:flag(failed)});
  const f=new Flow(t,source,node,'onLink',{
    'href === null':flag(not(present)),'u.origin !== location.origin':flag(not(sameSite)),
    at:flag(at),"u.pathname !== '/'":flag(not(home)),"link?.classList.contains('reader-room')":flag(backLink),
    inflight:flag(pending),room:num(room),'to.id':num(to),'linkedModel(u.pathname, u.search)':flag(model),
    'busy()':flag(busy),'to.read':flag(read),"now === to.read.split('#')[0]":flag(same),'station.reads(to.read)':flag(can),
  });
  function emit(e,pc,item) {
    assert(ts.isCallExpression(e));
    const name=e.expression.getText();
    assert(['back','remember','go','transit','reconcile','lead','station.focus','readerPort.jump','readPost'].includes(name));
    if(name==='lead')assert.equal(e.arguments[0].getText(),'to.id');
    if(name==='readPost')assert.equal(e.getText(),'readPost(to.read, true)');
    item.effect=name;f.emit(name,pc,{code:e.getText()});
  }
  f.action=(stmt,pc,item)=>{
    if(ts.isVariableStatement(stmt)){
      const name=stmt.declarationList.declarations[0].name.getText();
      assert(['room','u','now'].includes(name));
      item.effect='lookup '+name;
      if (name==='u') assert.deepEqual(stmt.declarationList.declarations.map(d=>d.initializer.getText()),
        ['new URL(href, location.origin)',"roomAt(u.pathname.replace(/\\/?$/, '/'))",'routeOf(u)']);
    }else emit(expression(stmt),pc,item);
    return outcome(pc);
  };
  f.returned=(expr,pc,item)=>{
    if(expr.kind===ts.SyntaxKind.FalseKeyword){f.emit('decline',pc);item.effect='decline';}
    else if(ts.isConditionalExpression(expr)){
      const [yes,no]=f.condition(pc,f.test(expr.condition),expr,'room equality');
      emit(expr.whenTrue,yes,item);emit(expr.whenFalse,no,item);
    } else emit(expr,pc,item);
  };
  f.run('control','The URL constructor succeeds and supplies origin, route and model classification. Verifies dispatch, not the behavior of the clicked destination or browser.');
  const did=n=>f.did(n), sameRoom=eq(room,to);
  const inside=and(present,sameSite,or(at,home)), invalid=and(present,not(inside)), back=and(inside,backLink), link=and(inside,not(backLink));
  const simple=and(link,not(pending),not(model)), article=and(simple,read), within=and(article,sameRoom);
  const redirect=or(and(inside,pending),and(link,not(pending),model,not(failed)),and(article,not(sameRoom)));
  t.prove('Cross-origin or unrecognized addresses decline without internal effects',
    implies(invalid,and(did('decline'),not(or(...f.effects.filter(x=>x.name!=='decline').map(e=>e.pc))))));
  t.prove('Only invalid links and unreadable distinct articles in the same room decline',
    eq(did('decline'),or(invalid,and(within,not(same),not(can)))));
  t.prove('A missing href or a regular current-room link calls Back',
    eq(did('back'),or(not(present),and(simple,not(read),sameRoom))));
  t.prove('Every accepted in-flight link redirects without starting a second direct command',
    implies(and(inside,pending),and(did('go'),did('remember'),did('reconcile'),not(did('lead')))));
  t.prove('All URL redirections run reconciliation exactly once',and(eq(did('go'),redirect),eq(did('reconcile'),redirect),
    f.once('go'),f.once('reconcile')));
  t.prove('Only an in-flight reader return resets the transit screen',eq(did('transit'),and(back,pending)));
  t.prove('Reader return in a settled identical room clears focus',
    eq(did('station.focus'),and(back,not(pending),sameRoom)));
  t.prove('Only a different room outside a transfer can be sent to lead',
    eq(did('lead'),and(not(sameRoom),not(pending),or(back,and(simple,not(read))))));
  t.prove('An existing article jumps, and a distinct readable article requests a flight',
    and(eq(did('readerPort.jump'),and(within,same)),eq(did('readPost'),and(within,not(same),can))));
  const host=effectValue(local(boot,'host').initializer,'onLink'),gate=host.body.statements[0];
  assert(ts.isIfStatement(gate)&&!gate.elseStatement&&host.body.statements.length===1);
  assert.equal(gate.thenStatement.getText(),"window.open(href, '_blank', 'noopener');");
  assert.equal(all(gate,n=>ts.isCallExpression(n)&&n.expression.getText()==='onLink').length,1);
  const nonempty=t.bool('nonemptyHref'),answer=t.int('returnedTag',ite(did('decline'),2,0));
  t.assume(implies(nonempty,present));
  function consumer(n){
    if(n.getText()==='href')return nonempty;
    if(n.getText()==='onLink(href)')return and(ne(answer,0),ne(answer,2));
    if(ts.isParenthesizedExpression(n))return consumer(n.expression);
    if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.ExclamationToken)return not(consumer(n.operand));
    assert(ts.isBinaryExpression(n));const op=n.operatorToken.getText();
    if(op==='&&'||op==='||')return (op==='&&'?and:or)(consumer(n.left),consumer(n.right));
    assert.equal(n.left.getText(),'onLink(href)');
    const tag=({false:2,undefined:0})[n.right.getText()];
    assert(Number.isInteger(tag)&&['===','!=='].includes(op));
    return (op==='==='?eq:ne)(answer,tag);
  }
  const launch=consumer(gate.expression);
  t.cover('A rejected nonempty href can request a separate window',launch);
  t.cover('An accepted nonempty href can return undefined',and(nonempty,eq(answer,0)));
  t.prove('Host callback requests a separate window exactly for nonempty invalid links or unreadable articles declined in this room',
    eq(launch,and(nonempty,or(invalid,and(within,not(same),not(can))))));
  t.prove('Forwarded Back, lead and reader jump results never request a new window',
    implies(or(did('back'),did('lead'),did('readerPort.jump')),not(launch)));
  const b=new Flow(t,source,fn(boot,'back'),'back',{inflight:flag(pending),'station.reader.get().opening':flag(opening)});
  b.action=(stmt,pc,item)=>{
    const e=expression(stmt),name=e.expression.getText();
    assert(['remember()','go(urlFor(route().id))','reconcile()','station.back()'].includes(e.getText()));
    b.emit(name,pc);item.effect=name;return outcome(pc);
  };
  b.run('control','Back delegates to the station except during a pending reader opening.');
  const restoring=and(pending,opening);
  t.prove('Back while opening a reader restores the route and otherwise delegates to the station',
    and(eq(b.did('station.back'),not(restoring)),...['remember','go','reconcile'].map(n=>eq(b.did(n),restoring))));
  return t;
}

function reading(source,boot) {
  const tree=source.tree(stationFile);
  const read=fn(fn(tree,'createStation'),'readAt'),post=fn(boot,'readPost');
  const t=new Theory('reading','Reading across awaits and suppression of synchronous URL writes');
  const supports=t.bool('roomReads'),fly=t.bool('fly'),terminal=t.bool('hasTerminal'),focus=t.bool('focusedReader');
  const a=t.int('originalRoom'),b=t.int('currentRoom'),url=t.int('requestedURL'),next=t.int('pendingURL');
  const result=t.bool('hasPick'),reject=t.bool('readRejected');
  t.assume(op('>',a,0),op('>=',b,0),op('>',url,0),op('>=',next,0));
  const f=new Flow(t,source,read,'readAt',{
    'room?.read':flag(supports),fly:flag(fly),'room.terminal':flag(terminal),'focus.pick?.reads':flag(focus),
    room:num(b),here:num(a),pick:flag(result),pendingRead:num(next),'pendingRead.url':num(next),url:num(url),out:flag(false),
  });
  f.action=(stmt,pc,item)=>{
    if (ts.isVariableStatement(stmt)){
      assert.equal(stmt.getText(),'const here = room, pick = await room.read(url, fly, source);');
      item.effect='read';f.emit('read',pc);return f.mayThrow(stmt,pc,reject,'read rejection');
    }
    const call=expression(stmt);
    const name=call.arguments[0].getText()==='pick'?'focus pick':'focus terminal';
    assert.equal(call.expression.getText(),'setFocus');
    item.effect=name;f.emit(name,pc);return outcome(pc);
  };
  f.returned=(expr,pc)=>f.set('out',f.read(expr),pc);
  const status=f.run('control','Room object identity and pending URL are resampled after await. The underlying read operation may reject.');
  const complete=and(supports,not(reject),result), allowed=and(eq(a,b),or(eq(next,0),eq(next,url)));
  t.prove('A room without a reader returns false and does not call read',
    and(eq(f.did('read'),supports),eq(status.fail,and(supports,reject)),eq(f.get('out'),complete)));
  t.prove('Only a terminal flight or a focused reader selects the preliminary terminal',
    eq(f.did('focus terminal'),and(supports,or(and(fly,terminal),focus))));
  t.prove('Only a matching live room without a conflicting pending URL receives focus',
    eq(f.did('focus pick'),and(complete,allowed)));
  t.cover('An obsolete pick can return true without changing focus',and(f.get('out'),ne(a,b),not(f.did('focus pick'))));
  const initial=t.int('silentBefore');
  t.assume(op('>=',initial,0));
  const g=new Flow(t,source,post,'readPost',{silent:num(initial)});
  g.action=(stmt,pc,item)=>{
    const e=expression(stmt);
    assert(ts.isPostfixUnaryExpression(e)&&e.operand.getText()==='silent');
    const opName=ts.tokenToString(e.operator);
    assert(['++','--'].includes(opName));
    g.set('silent',num(op(opName[0],g.get('silent'),1)),pc);
    item.effect='silent '+opName;return outcome(pc);
  };
  g.returned=(expr,pc,item)=>{
    assert.equal(expr.getText(),'station.readAt(url, { fly, source: fly ? undefined : savedReading(url)?.source })');
    item.effect='readAt';g.emit('readAt',pc,{depth:g.get('silent')});
  };
  g.run('control','The finally block runs immediately after obtaining the readAt promise. The counter does not span the asynchronous wait.');
  t.prove('Reading suppresses synchronous writes during the call and restores the original nesting depth',
    and(g.did('readAt'),eq(g.calls('readAt')[0].data.depth,op('+',initial,1)),eq(g.get('silent'),initial)));
  return t;
}

export function links(source) {
  const boot=fn(source.tree(bootFile),'boot');
  return [linksInternal(source,boot),reading(source,boot)];
}
