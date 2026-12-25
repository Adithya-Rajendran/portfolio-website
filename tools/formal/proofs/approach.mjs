// Exterior approach gating, link interception, delayed departure and page-transition cleanup.
import assert from 'node:assert/strict';
import { ts, fn, all, one } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ite, between } from '../lib/logic.mjs';
import { num, flag } from '../lib/translate.mjs';
import { outcome, union } from '../lib/control.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { entryFile } from './startup.mjs';

function each(has,query){
  return (f,n,pc)=>{
    assert(ts.isForOfStatement(n));
    assert.equal(n.expression.getText(),query);assert.equal(n.initializer.getText(),'const link');
    const [go,end]=f.condition(pc,has,n,'an arbitrary link');
    const r=f.walk(n.statement,go);
    assert.equal(r.stop,'false');assert.equal(r.fail,'false');assert.equal(r.ret,'false');
    return outcome(union(end,r.next,r.skip));
  };
}
function gestures(source,t,touch,keyboard,inspect,dock){
  const mods=['defaultPrevented','metaKey','altKey','ctrlKey','shiftKey'].map(k=>['e.'+k,t.bool(k)]);
  const primary=t.bool('primaryButton'),mouse=t.bool('mousePointer'),focus=t.bool('focusVisible');
  const env=Object.fromEntries(mods.map(([k,v])=>[k,flag(v)]));env['e.button']=num(ite(primary,0,1));
  const accept=and(primary,not(or(...mods.map(([,v])=>v))));
  for(const [cb,name,valid,key] of [[touch,'mousePreview',mouse,"e.pointerType === 'mouse'"],[keyboard,'focusPreview',focus,"link.matches(':focus-visible')"]]){
    const f=recordedFlow(t,source,cb,name,{[key]:flag(valid)},[['preview','preview()']],'One pointer or keyboard event. The preview timer is modeled in the installation check.');
    t.prove(name+' requests a preview exactly on a qualifying event',eq(f.did('preview'),valid));
  }
  const click=recordedFlow(t,source,inspect,'inspectClick',env,[['cancel','cancel()'],['depart',"link.toggleAttribute('data-departing', true)"]],
    'One delivered click on an eligible model link.');
  t.prove('Only an unmodified and unhandled primary click cancels its pending preview and marks departure',
    and(eq(click.did('cancel'),accept),eq(click.did('depart'),accept)));
  const leaving=t.bool('alreadyLeaving'),id=t.int('dockDestination'),fly=t.bool('flyAccepted');
  t.assume(between(id,0,3));
  const run=recordedFlow(t,source,dock,'dockClick',{...env,leaving:flag(leaving),id:num(id),"'lobby'":num(1),"'projects'":num(2),
    "'writing'":num(3),'fly(id)':flag(fly)},[
    ['block','e.preventDefault()'],['id','const id = link.dataset.dock;'],['consume','e.preventDefault()'],
    ['mark','leaving = true'],['prepare','prepare(id)'],['navigate','window.setTimeout(() => location.assign(link.href), 785)'],
  ],'The flight decision and the current leaving flag are inputs. A scheduled navigation can subsequently be cancelled by browser teardown.');
  const begin=and(accept,not(leaving),between(id,1,3),fly);
  t.prove('Repeat departure clicks are consumed without scheduling a second navigation',
    and(eq(run.did('block'),and(accept,leaving)),eq(run.did('id'),and(accept,not(leaving)))));
  t.prove('A new flight requires an allowed destination and accepted animation before it intercepts navigation',
    and(...['consume','mark','prepare','navigate'].map(n=>and(eq(run.did(n),begin),run.once(n)))));
}

export function approach(source){
  const tree=source.tree(entryFile),main=fn(tree,'approach');
  const [unavailable,cancel,preview,prepare,mouse,keyboard,inspect,clear,flight,reset,dock,go,rejected]=all(main,ts.isArrowFunction);
  const swap=one(tree,n=>ts.isCallExpression(n)&&n.arguments[0]?.text==='pageswap','page swap listener').arguments[1];
  const t=new Theory('approach','Exterior animation eligibility, model preview and departure handling');
  const [root,skip,, ,error,loop,,,,,,,,,,launch]=main.body.statements;
  const keys=['skipAnchor','webgl','hasRoot','hasLinks','isAnchor','knownModel','saveData','dataSaver','reducedMotion','decoder','inspectEnabled','exterior'];
  const [anchor,webgl,exists,links,isLink,known,save,saver,reduce,decoder,enabled,exterior]=keys.map(k=>t.bool(k));
  const linksBody=loop.statement.statements,install=linksBody.find(ts.isIfStatement);
  assert(install);
  const [hover,cancelHover,onFocus,onBlur]=linksBody[6].thenStatement.statements;
  const env={
    'skip instanceof HTMLAnchorElement':flag(anchor),"typeof WebGL2RenderingContext !== 'function'":flag(not(webgl)),
    root:flag(exists),"document.querySelector('.inspect-link')":flag(links),'link instanceof HTMLAnchorElement':flag(isLink),
    slug:flag(known),dataSaver:flag(saver),'root instanceof HTMLElement':flag(exists),
    "document.documentElement.hasAttribute('data-inspect')":flag(enabled),'navigator.connection?.saveData':flag(save),
    "matchMedia('(prefers-reduced-motion: reduce)').matches":flag(reduce),"typeof DecompressionStream !== 'function'":flag(not(decoder)),
    "document.documentElement.hasAttribute('data-exterior')":flag(exterior),
  };
  const f=recordedFlow(t,source,main,'approach',env,[
    ['root',root],['skip',skip],['href',"skip.href = location.pathname + location.search + '#projects'"],['error',error],
    ['inspect',loop,each(links,"document.querySelectorAll('.inspect-link')")],
    ['slug','const slug = linkedModel(link.pathname, link.search);'],['timer','let timer = 0;'],
    ['cancel',linksBody[4]],['preview',linksBody[5]],['hover',hover],['clearHover',cancelHover],['focus',onFocus],['blur',onBlur],
    ['inspectClick',linksBody[7]],['reset',linksBody[8]],['static',"root.querySelector('.orbit-preview')?.removeAttribute('hidden')"],
    ['link',"const start = document.createElement('link');"],['preload',"start.rel = 'preload'"],['fetch',"start.as = 'fetch'"],
    ['source',"start.href = '/flight/approach.arc'"],['anonymous',"start.crossOrigin = 'anonymous'"],['low',"start.fetchPriority = 'low'"],
    ['append','document.head.append(start)'],['launch',launch],
  ],'DOM queries are stable during this call. A present orbit root is an HTMLElement. Link processing is per arbitrary candidate. Network and reduced-motion observations are supplied independently.');
  const capable=and(webgl,exists,enabled,not(save),not(reduce),decoder);
  const eligible=and(webgl,links,isLink,known);
  t.prove('Model links receive departure handling only for recognized anchors with WebGL available',
    and(eq(f.did('inspectClick'),eligible),eq(f.did('reset'),eligible)));
  t.prove('Saver mode suppresses hover and keyboard prefetch listeners on all model links',
    and(...['hover','clearHover','focus','blur'].map(n=>eq(f.did(n),and(eligible,not(saver))))));
  t.prove('The exterior preload and import require a capable page, data saving off and motion allowed',
    and(...['launch','link','source','fetch','low','append'].map(n=>eq(f.did(n),and(capable,exterior)))));
  t.prove('The static orbit preview is revealed only on eligible pages outside exterior mode',
    and(eq(f.did('static'),and(capable,not(exterior))),eq(f.did('href'),anchor)));
  const [fly,, ,pageshow,docks]=flight.body.statements;
  const factory=t.bool('flightAvailable'),hasDock=t.bool('dockLink'),valid=t.bool('dockIsAnchor'),failed=t.bool('flyRejects');
  const start=recordedFlow(t,source,flight,'bindFlight',{fly:flag(factory),'link instanceof HTMLAnchorElement':flag(valid)},[
    ['fly',fly,(g,n,pc)=>g.mayThrow(n,pc,failed,'flight creation rejected')],
    ['leaving','let leaving = false;'],['reset',pageshow],['docks',docks,each(hasDock,"document.querySelectorAll('a[data-dock]')")],
    ['click',docks.statement.statements[1]],
  ],'One flight initialization and an arbitrary dock anchor. The chained catch consumes a rejected import or initialization.');
  t.prove('Only a successful flight factory can register dock navigation on an anchor',
    eq(start.did('click'),and(not(failed),factory,hasDock,valid)));
  gestures(source,t,mouse,keyboard,inspect,dock);
  const hasTransition=t.bool('hasTransition'),departing=t.bool('departureInProgress');
  const page=recordedFlow(t,source,swap,'pageSwap',{'e.viewTransition':flag(hasTransition),
    "document.querySelector('.approach[data-departing], .inspect-link[data-departing]')":flag(departing)},[
      ['caught','void e.viewTransition.ready.catch(() => {})'],['skip','e.viewTransition.skipTransition()']],
    'Checks the skip request. Transition implementation and browser timing are external.');
  t.prove('A page swap skips an existing transition only when no departure is in progress',
    and(eq(page.did('skip'),and(hasTransition,not(departing))),eq(page.did('caught'),page.did('skip'))));
  const suppress=all(swap,ts.isArrowFunction)[1];
  for(const [cb,name,body] of [
    [unavailable,'disableInspect',"{\n    document.documentElement.removeAttribute('data-inspect');\n  }"],
    [cancel,'cancelPreview','clearTimeout(timer)'],
    [preview,'delayPreview',"{\n      cancel();\n      timer = window.setTimeout(() => prepare('projects', slug), 160);\n    }"],
    [prepare,'prepareProject',"prepare('projects', slug)"],[clear,'clearDeparture',"link.removeAttribute('data-departing')"],
    [reset,'resetLeaving','{ leaving = false; }'],[go,'navigateAfterFlight','location.assign(link.href)'],
    [rejected,'ignoreFlightFailure','{}'],[suppress,'ignoreTransitionFailure','{}'],
  ]){
    assert.equal(cb.body.getText(),body);
    source.account(t,cb,name,'shape',{notes:'Exact callback body. Browser delivery, scheduling and the called function are outside this structural check.'});
  }
  source.review('Approach listener wiring',[main,swap],'c1a4b703d44bd292d00b808feae7833a81f82dacf254608cba42db4f4fd58806',all(main,ts.isIfStatement).map(n=>n.expression));
  return t;
}
