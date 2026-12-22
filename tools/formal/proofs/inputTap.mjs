// Source-level transition proof for the primary tap handler and dialog actions.
import assert from 'node:assert/strict';
import { ts, all, fn, local, call } from '../lib/source.mjs';
import { Theory, eq, ite, not, and, or, implies, between, op } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';

const file='src/tap.ts',v=(node,key)=>local(node,key).initializer;
const contract='Standard event delivery in registration order and a working AbortSignal. Distances are the observed Math.hypot results. Each event is processed synchronously with no re-entry. The proof covers the callback decision, independently of what the tap action does.';
const le=(a,b)=>op('<=',a,b);

export function tapEvents(source){
  const tree=source.tree(file),root=fn(tree,'onTap'),moved=v(root,'moved'),modified=v(root,'modified');
  const t=new Theory('canvas-tap','Primary tap recognition and one-shot consumption across arbitrary pointer histories','QF_LIRA');
  const on=all(root,n=>ts.isCallExpression(n)&&n.expression.getText()==='element.addEventListener');
  assert.deepEqual(on.map(n=>n.arguments[0].text),['pointerdown','pointermove','pointercancel','click']);
  assert(on.every(n=>n.arguments[2].getText()==='options'));
  const [down,move,cancel,click]=on.map(n=>n.arguments[1]);
  const start=t.bool('hasStart'),primary=t.bool('primary'),button=t.int('button'),other=t.bool('differentPointer');
  const keys=['altKey','ctrlKey','metaKey','shiftKey'].map(k=>[k,t.bool(k)]);
  const same=t.bool('sameTarget'),blocked=t.bool('prevented'),distance=t.real('distance');
  t.assume(le('0.0',distance));
  const slop=lower(v(tree,'TAP_SLOP'),{});assert.equal(slop.sort,'Int');
  const mods=predicate(modified.body,{'event.button':num(button),...Object.fromEntries(keys.map(([k,val])=>['event.'+k,flag(val)]))});
  const far=predicate(moved.body,{start:flag(start),TAP_SLOP:slop,
    'Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY)':real(distance)});
  const clean=and(eq(button,0),...keys.map(([,k])=>not(k))),within=le(distance,'6.0');
  const env={'event.isPrimary':flag(primary),'modified(event)':flag(mods),event:flag(true),undefined:flag(false),
    'moved(event)':flag(far),start:flag(start),'start.pointerId':flag(other),'event.pointerId':flag(false),
    'start.target':flag(same),'event.target':flag(true),'event.defaultPrevented':flag(blocked)};
  const top=guarded(t,source,root,'onTap',{},'start options moved modified down move cancel click','5276c3501394878d45ab05050745798046881e73157d17e41bffcfcc0b8fd1ac',contract,
    {holes:[moved,modified,down,move,cancel,click]});
  t.prove('The gesture records all four transitions. Each modifier and any nonzero button veto a primary tap',
    and(occurred(top,'start options moved modified down move cancel click'),eq(mods,not(clean))));
  t.prove('A missing start or displacement strictly greater than six CSS pixels fails the movement test',
    eq(far,or(not(start),not(within))));
  source.account(t,moved,'tap.moved','body',{notes:contract});
  source.account(t,modified,'tap.modified','body',{notes:contract});
  const rhs=down.body.statements[0].expression.right,ok=predicate(rhs,env);
  const d=guarded(t,source,down,'tap.pointerDown',env,'store','db949e5082b126b7f0f4dee82ecffbf50fb9c2490b9e967ff0f391d33ed87502',contract,{holes:[rhs]});
  const m=guarded(t,source,move,'tap.pointerMove',env,'discard','e8c07b4ed675994665a6c33c7bd42afd5a0a8d71768ca66a47902a0941e84582',contract);
  const c=guarded(t,source,cancel,'tap.cancel',{},'discard','6bff8f44382bf2f3c013e8340ea5053415f94f3e9f7a8668edf2cdb04cd2271f',contract);
  const valid=v(click,'valid'),accept=predicate(valid,env);
  const k=guarded(t,source,click,'tap.click',{valid:flag(accept),...env},'valid consume activate',
    'dcf05baef4ba0dd9b78e57c63aa638198d06d8bcfc836a8170de5839fe7bc652',contract,{holes:[valid]});
  const type=t.int('eventKind');
  t.assume(between(type,0,3));
  const press=eq(type,0),motion=eq(type,1),abort=eq(type,2),finish=eq(type,3);
  const after=ite(press,ite(d.did('store'),ok,start),ite(motion,and(start,not(m.did('discard'))),
    ite(abort,and(start,not(c.did('discard'))),and(start,not(k.did('consume'))))));
  const next=or(and(press,primary,clean),and(motion,start,not(other),within));
  const action=and(finish,k.did('activate'));
  t.prove('An arbitrary event leaves a start only after a clean primary press or an in-range move by its pointer',
    eq(after,next));
  t.prove('Only an unprevented, unmodified click on the same target within the limit can consume a valid start as a tap',
    eq(action,and(finish,start,same,clean,within,not(blocked))));
  t.prove('Every click and every cancellation consume the start even if a tap is suppressed. A second click cannot repeat it',
    and(implies(or(finish,abort),not(after)),implies(action,not(after)),k.once('activate')));
  t.prove('A movement from a different pointer or beyond the limit cannot be undone by another move',
    and(implies(and(motion,or(other,not(within))),not(after)),implies(and(not(start),not(press)),not(after))));
  t.cover('The inclusive six-pixel boundary can produce a tap',and(action,eq(distance,'6.0')));
  t.cover('A modified click consumes the start without dispatch',and(finish,start,not(clean),not(after),not(action)));
  return t;
}

export function dialogEvents(source){
  const tree=source.tree(file),open=fn(tree,'openDialog'),close=fn(tree,'closeOnBackdrop'),tap=call(close,'onTap').arguments[1];
  const t=new Theory('dialog-buttons','Dialog launch order and backdrop dismissal');
  const own=t.bool('isDialog'),defined=t.bool('hasBackgroundSelector'),element=t.bool('element'),match=t.bool('matches'),can=t.bool('canRequest');
  const env={target:flag(own),dialog:flag(true),background:flag(defined),'target instanceof Element':flag(element),
    'target.matches(background)':flag(match),'typeof dialog.requestClose':flag(can),"'function'":flag(true)};
  const focus=t.bool('focusFailed');
  const x=guarded(t,source,open,'openDialog',{},'focus launch','91902eb56a5cf481eeac7478b456de5f997a5f04f0ad27470d61d58f226912bb','An opener failure stops execution. showModal is modeled as a synchronous call.',{
    step(key,f,node,pc){if(key==='focus')return f.mayThrow(node,pc,focus,'opener failure');}
  });
  const y=guarded(t,source,close,'closeOnBackdrop',{},'register','573ab32af1ceba6b52c8f6fd7b93bb744419a785632028dbad91938d1c33e052','The only event source is the separately checked tap handler.',{holes:[tap]});
  const f=guarded(t,source,tap,'dialog.backdrop',env,'capture request close','2f9e51beeca1fe5f8231e458057f1d6127332914123299cec2976036c30dae77',contract);
  const accepted=or(own,and(defined,element,match));
  t.prove('A modal launch requires prior opener focus and a backdrop listener is registered once',
    and(occurred(x,'focus'),occurred(x,'launch',not(focus)),y.did('register'),y.once('register')));
  t.prove('Only the dialog itself or a matching background element dispatches a close, preferring requestClose',
    and(occurred(f,'request',and(accepted,can)),occurred(f,'close',and(accepted,not(can))),
      eq(or(f.did('request'),f.did('close')),accepted),not(and(f.did('request'),f.did('close')))));
  return t;
}

export function inputTap(source){return [tapEvents(source),dialogEvents(source)];}
