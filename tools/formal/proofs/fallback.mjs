// Fallback notices, loader failure state and accessibility of the retained page paths.
import assert from 'node:assert/strict';
import { fn, local, ts, call } from '../lib/source.mjs';
import { Theory, and, or, eq, not, op, ite, implies, between } from '../lib/logic.mjs';
import { flag, num, lower } from '../lib/translate.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { Flow, outcome, expression } from '../lib/control.mjs';

export const plainFile='src/app/shell/plain.ts';

export function fallback(source) {
  const tree=source.tree(plainFile),stay=fn(tree,'stayPlain'),show=fn(tree,'showFailure'),cover=fn(tree,'coverFailure'),walk=local(cover,'walk');
  const text=local(tree,'failureWords').initializer;
  const t=new Theory('fallback','Failure notice, control availability and the inert-page walk');
  const message=t.bool('hasReason'),already=t.bool('alreadyFailed'),load=t.bool('loadError');
  const kind=call(stay,'window.stationPlain').arguments[0];
  const f=recordedFlow(t,source,stay,'stayPlain',{reason:flag(message),"document.getElementById('loader')?.dataset.failed":flag(already)},
    [['warn','console.warn(reason)'],['fallback',kind.parent.parent]],'Per invocation. Console logging and the window fallback are assumed to return normally.');
  assert.equal(stay.parameters[1].initializer.getText(),"'gl'");
  const delivered=lower(kind,{why:num(ite(load,1,0)),"'load'":num(1),"'gl'":num(0)}).code;
  t.prove('Fallback always runs with the supplied failure class while repeated warnings are suppressed',
    and(f.did('fallback'),f.once('fallback'),eq(delivered,ite(load,1,0)),eq(f.did('warn'),and(message,not(already)))));
  const loader=t.bool('loaderPresent'),what=t.bool('whatPresent'),note=t.bool('noticePresent');
  const s=recordedFlow(t,source,show,'showFailure',{loader:flag(loader),what:flag(what)},[
    ['lookup',"const loader = document.getElementById('loader'), what = document.getElementById('what');"],
    ['failed',"loader.dataset.failed = 'true'"],['undo',"loader.classList.remove('done')"],['update','what.textContent = failureWords()'],
  ],'DOM presence is sampled on entry. The three effects are written in source order.');
  t.prove('Only an existing loader and text target can receive the failure flag, class reset and message',
    and(...['failed','undo','update'].map(n=>eq(s.did(n),and(loader,what)))));
  assert.equal(text.body.getText(),"document.querySelector('#nogl [data-why=\"load\"]')?.textContent ?? ''");
  source.account(t,text,'failureWords','shape',{notes:'Exact notice query and empty fallback.'});
  const c=recordedFlow(t,source,cover,'coverFailure',{loader:flag(loader),note:flag(note)},[
    ['lookup',"const loader = document.getElementById('loader'), note = document.getElementById('nogl');"],
    ['cover',"note.classList.add('cover')"],['unhide','note.hidden = false'],['protect','const keep = [loader, note];'],
    ['define',walk.parent.parent],['visit','walk(document.body)'],
  ],'Start of the inert-page walk on a finite, stable DOM. The loader and notice are the protected nodes.');
  t.prove('A missing cover element prevents all inert-state changes',
    and(...['cover','unhide','protect','visit'].map(n=>eq(c.did(n),and(loader,note)))));
  const hasChild=t.bool('hasChild'),isKeep=t.bool('protectedChild'),inside=t.bool('containsProtected');
  const height=t.int('subtreeHeight'),smaller=t.int('childHeight');
  t.assume(between(smaller,0,height),implies(hasChild,op('<',smaller,height)),implies(isKeep,inside));
  const w=new Flow(t,source,walk.initializer,'walkInert',{
    'keep.includes(el as HTMLElement)':flag(isKeep),'keep.some((k) => el.contains(k))':flag(inside),
  });
  w.action=(n,pc,row)=>{
    if(ts.isForOfStatement(n)){
      assert.equal(n.expression.getText(),'parent.children');assert.equal(n.initializer.getText(),'const el');
      const [next,skip]=w.condition(pc,hasChild,n,'an arbitrary child');
      const r=w.walk(n.statement,next);row.effect='visit one child';
      assert.equal(r.fail,'false');return outcome(or(r.next,skip));
    }
    const effect=expression(n).getText();
    assert(["el.removeAttribute('inert')",'walk(el)',"el.toggleAttribute('inert', true)"].includes(effect));
    row.effect=effect;w.emit(effect,pc);return outcome(pc);
  };
  w.run('control','Inductive step for each visited child. DOM containment includes the element itself. Descendants of a protected node are left untouched. The DOM remains finite and stable.');
  t.prove('Each visited element on a protected path has inert removed exactly once',
    and(eq(w.did("el.removeAttribute('inert')"),and(hasChild,inside)),w.once("el.removeAttribute('inert')")));
  t.prove('Only off-path subtrees are made inert and they are never traversed',
    and(eq(w.did("el.toggleAttribute('inert', true)"),and(hasChild,not(inside))),eq(w.did('walk(el)'),and(hasChild,inside,not(isKeep)))));
  t.prove('Every recursive call strictly decreases the finite subtree height',
    implies(w.did('walk(el)'),and(op('>=',smaller,0),op('<',smaller,height))));
  const callback=call(walk,'keep.some').arguments[0];assert.equal(callback.body.getText(),'el.contains(k)');
  source.account(t,callback,'protectedDescendant','shape',{notes:'Direct DOM containment query for each protected element.'});
  return t;
}
