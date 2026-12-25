// Choice indexing, optional reader transitions, telescope zoom and dispatch to room devices.
import assert from 'node:assert/strict';
import { ts, local, fn, method, call, one } from '../lib/source.mjs';
import { Theory, op, eq, ne, not, and, implies, between, ite } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { effectValue, assignment } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { pickFile } from './sceneData.mjs';

const minus='(- 1)',lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b);
const object=(tree,name)=>one(fn(tree,name),n=>ts.isObjectLiteralExpression(n)&&n.properties.some(p=>p.name?.getText()==='pose'),'pick literal');
const note='Ordinary array iteration on dense data. Callback results are observed at the call and there is no throw or synchronous re-entry. Objects and text have equality tokens.';
const account=(t,s,n,name,notes=note)=>s.account(t,n,name,'body',{notes});
function fallback(n,env,absent){
  if(ts.isBinaryExpression(n)&&n.operatorToken.getText()==='??'){
    const lhs=lower(n.left,env).code;
    return ite(eq(lhs,absent),lower(n.right,env).code,lhs);
  }
  return lower(n,env).code;
}

export function deviceClaims(source){
  const tree=source.tree(pickFile);
  const t=new Theory('pick-controls','Reader exit, terminal choices and device callbacks');
  const on=t.bool('entering'),reads=t.bool('nextReads'),active=t.bool('parentVisible'),available=t.bool('available');
  const from=t.int('offeredBy'),next=t.int('nextPick'),label=t.int('returnLabel'),left=t.bool('canNotify'),closed=t.bool('closed');
  t.assume(le(0,from),le(0,next),le(0,label),implies(eq(from,0),eq(label,0)),implies(left,ne(from,0)));
  const reading=object(tree,'readingPick'),live=effectValue(reading,'live'),typing=effectValue(reading,'typing');
  const isLive=predicate(live.body,{'reader.hit.parent?.visible':flag(active),'reader.available()':flag(available)});
  const isTyping=predicate(typing.body,{'reader.state()':flag(closed),"'closed'":flag(true)});
  t.prove('Only a visible parent and available reader make the reading surface live. Nonclosed states suppress typing elsewhere',
    and(eq(isLive,and(available,active)),eq(isTyping,not(closed))));
  account(t,source,live,'reading.live');account(t,source,typing,'reading.typing');
  const back=method(reading,'backLabel'),ret=back.body.statements[0].expression;
  assert.equal(ret.getText(),'reader.offeredBy()?.returnLabel');
  const backValue=ite(ne(from,0),label,0);
  t.prove('A detached reader has no back label. An attached one uses its source label',and(eq(backValue,label),implies(eq(from,0),eq(backValue,0))));
  account(t,source,back,'reading.backLabel','An absent backing pick or label gives an undefined result. No label text is fabricated.');
  const focus=effectValue(reading,'onFocus');
  const r=guarded(t,source,focus,'reading.onFocus',{on:flag(on),by:num(from),next:num(next)},'read source close clear notify',
    '0ebfc8a9e551e0491324e3d31710170ecb80f1b21a3f8d128b317e2a74282109',note);
  const leave=not(on),restore=and(leave,ne(from,0),eq(next,from)),abandon=and(leave,not(restore));
  t.prove('Entering calls read once. Leaving closes first and preserves the offer only when returning to its source',
    and(occurred(r,'read',on),occurred(r,'source close',leave),occurred(r,'clear notify',abandon),
      eq(and(leave,not(r.did('clear'))),restore),r.once('read'),r.once('close')));
  t.prove('A left callback runs only for a departed, present source that supplies the hook',
    eq(and(r.did('notify'),ne(from,0),left),and(leave,ne(next,from),left)));

  const terminal=object(tree,'terminalPick'),map=effectValue(terminal,'options');
  const count=t.int('volumeCount'),i=t.int('index'),selected=t.int('selected'),shelf=t.bool('shelf');
  t.assume(between(count,1,4294967295),le(0,i),lt(i,count),le(minus,selected),lt(selected,count));
  const options=map.arguments[0],handler=options.body.elements[1];
  assert.equal(map.expression.getText(),'volumes.map');
  assert.equal(options.body.elements[0].getText(),'v.title');
  const invoke=call(handler,'rp.call');
  const k=lower(invoke.arguments[0],{i:num(i)}).code;
  const current=effectValue(terminal,'current'),none='(- 2)';
  const highlighted=fallback(current.body,{'shelf?.selected':num(ite(shelf,selected,none)),'-1':num(minus)},none);
  t.prove('A catalogue option dispatches its own in-bounds index. Zero remains a valid highlight',
    and(eq(k,i),le(0,k),lt(k,count),eq(highlighted,ite(shelf,selected,minus)),implies(and(shelf,eq(selected,0)),eq(highlighted,0))));
  account(t,source,options,'catalogue.option','An array map retains each title and index in order. Date formatting is reviewed as part of the literal.');
  account(t,source,handler,'catalogue.select');account(t,source,current,'catalogue.current');
  const target=effectValue(terminal,'enterTarget'),parent=t.int('bookParent'),hasBook=t.bool('hasBook');
  t.assume(le(0,parent));
  const enter=fallback(target.body,{'rp.book()?.sheet.parent':num(ite(hasBook,parent,0)),null:num(0)},0);
  t.prove('A missing book never supplies an entry target',
    and(implies(not(hasBook),eq(enter,0)),implies(hasBook,eq(enter,parent))));
  account(t,source,target,'catalogue.enterTarget');
  const exit=effectValue(terminal,'left'),watch=effectValue(terminal,'onFocus'),test=watch.body;
  assert.equal(test.operatorToken.getText(),'||');
  assert.equal(test.right.getText(),'rp.call(null)');
  assert.equal(exit.body.getText(),test.right.getText());
  const callOnLeave=not(predicate(test.left,{on:flag(on),'next?.reads':flag(reads)}));
  t.prove('The terminal releases the pending selection on departure except when transitioning to reading',
    and(eq(callOnLeave,and(leave,not(reads))),implies(and(leave,reads),not(callOnLeave))));
  account(t,source,watch,'catalogue.onFocus');account(t,source,exit,'catalogue.left','Unconditionally delegates the null selection to RoomPicks.call.');
  const contact=object(tree,'contactPick'),send=effectValue(contact,'onFocus');
  const camera=t.int('camera'),mode=t.bool('linkMode');
  const verb=lower(effectValue(contact,'verb'),{'comms.mode':flag(mode),"'links'":flag(true),"rp.say('open')":num(1),"rp.say('write')":num(2)}).code;
  assert.equal(send.body.expression.getText(),'comms.setExpanded');
  const [state,view]=send.body.arguments;
  t.prove('Contact forwards focus and camera unchanged and uses the link verb only in links mode',
    and(eq(predicate(state,{on:flag(on)}),on),eq(lower(view,{camera:num(camera)}).code,camera),eq(verb,ite(mode,1,2))));
  account(t,source,send,'contact.onFocus');
  const looks=method(tree,'looks'),urlOf=local(tree,'urlOf').initializer,src=t.bool('hasSource'),isText=t.bool('isString'),u=t.int('urlValue');
  t.assume(lt(0,u));
  const readKey=lower(looks.body.statements[0].expression,{src:flag(src),"this.say('read')":num(1),"this.say('inspect')":num(2)}).code;
  const check=urlOf.body.statements.at(-1).expression;
  const url=lower(check,{'typeof u':flag(isText),"'string'":flag(true),u:num(u),undefined:num(0)}).code;
  const reflect=guarded(t,source,urlOf,'urlOf',{},'lookup test','d4f9fa64299dd7ec6fc44c5188951691b4496b6f361858c67e131900f2c99491',note,{holes:[check]});
  t.prove('Only string addresses pass through the URL filter. The source flag selects read versus inspect',
    and(occurred(reflect,'lookup test'),eq(url,ite(isText,u,0)),eq(readKey,ite(src,1,2))));
  account(t,source,looks,'RoomPicks.looks','The result is the selected display key. The separate say check covers lookup.');
  return t;
}

export function zoomClaims(source){
  const tree=source.tree(pickFile),lens=fn(tree,'telescopePick'),device=object(tree,'telescopePick');
  const t=new Theory('telescope-zoom','All magnification commands, focus resets and repeated changes');
  const levels=local(lens,'levels').initializer.elements.map(e=>lower(e,{}).code);
  const initial=lower(local(lens,'zoom').initializer,{}).code;
  const observe=t.bool('observerPresent'),active=t.bool('focused'),i=t.int('option'),prior=t.int('existingIndex');
  t.assume(between(i,0,levels.length-1),between(prior,0,levels.length-1));
  const options=effectValue(device,'options'),make=options.arguments[0],change=make.body.elements[1],reset=method(device,'onFocus'),current=effectValue(device,'current');
  assert.equal(options.expression.getText(),'levels.map');
  assert.equal(make.body.elements[0].getText(),"factor + '×'");
  assert.equal(levels.length,3);
  const lookup=k=>levels.reduceRight((result,factor,n)=>ite(eq(k,n),factor,result),0);
  const factor=lookup(i);
  const env={active:flag(active),i:num(i),zoom:num(prior),factor:num(factor)};
  function command(node,key,digest){
    const [lhs,write]=assignment(node.body.statements[0].expression);
    const send=node.body.statements[1].expression;
    assert.equal(lhs,'zoom');
    assert.equal(send.expression.getText(),'observe');assert(send.questionDotToken);
    const [state,scale]=send.arguments;
    const f=guarded(t,source,node,key,env,'index send',digest,note,{holes:[write,state,scale]});
    const index=lower(write,env).code;
    const selected=lower(current.body,{zoom:num(index)}).code;
    return {index:selected,active:predicate(state,env),factor:lower(scale,env).code,sent:and(observe,f.did('send')),changed:f.did('index')};
  }
  const set=command(change,'zoom.select','b4c0d45086a4b79060c8f33f6d955fb19594095cb25fc329f88e249543915cf2'),clear=command(reset,'zoom.onFocus','6b06be9ec72c80022c66013a0c304d621ab1c2e85bd90c5258e32e725045e540');
  t.prove('The initial index and every focus change reset to one times magnification, preserving focus direction',
    and(eq(initial,0),eq(clear.index,0),eq(clear.factor,1),eq(clear.active,active),eq(clear.sent,observe),clear.changed));
  t.prove('Every option sets the matching in-range index and advertises its exact power-of-two magnification',
    and(eq(set.index,i),between(set.index,0,2),eq(set.factor,ite(eq(i,0),1,ite(eq(i,1),2,4))),set.active,set.changed,eq(set.sent,observe)));
  t.prove('Visible current index and notified magnification agree across selection and reset',
    and(eq(lookup(set.index),set.factor),eq(lookup(clear.index),clear.factor)));
  for(let j=0;j<levels.length;j++)t.cover('Reach the '+levels[j]+'× option after a different selection',and(eq(i,j),ne(prior,i),observe));
  account(t,source,make,'zoom.option','The built-in map binds factor and index and emits the corresponding text label.');
  account(t,source,current,'zoom.current');
  return t;
}

export function pickControls(source){return [deviceClaims(source),zoomClaims(source)];}
