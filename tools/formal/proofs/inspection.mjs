// Return navigation, inspector readiness and cancellation using the actual station callbacks.
import { inspectorReplay } from '../lib/inspection-replay.mjs';
import assert from 'node:assert/strict';
import { ts, fn, fragment, all, one, local } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { faults } from '../lib/iteration.mjs';
import { lt, le } from '../lib/scalars.mjs';

const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));
const arrows=m=>all(m,ts.isArrowFunction);
const selfGuards=m=>all(m,ts.isIfStatement).filter(stmt=>ts.findAncestor(stmt,ts.isFunctionLike)===m).map(stmt=>stmt.expression);

const file='src/station/main.ts';
const io='Ordinary synchronous DOM calls on the station HTML. The listener attaches once. Other callbacks can run between awaits. Event delivery and transport are external.';
const a=m=>arrows(m);

export function stationReturn(source){
  const ui=source.tree(file),m=fn(ui,'returnToRoom');
  const t=new Theory('station-referrer','Same-origin room return, allowed referrers and noninteractive gutters','QF_LIRA');
  const ref=t.bool('referrer'),own=t.bool('sameOrigin'),read=t.bool('readingMode'),room=t.bool('roomRoute'),project=t.bool('siteProject');
  t.assume(not(and(room,project)));
  const env=flags({'document.referrer':ref,'from.origin !== location.origin':not(own),
    "from.searchParams.get('view') === 'read'":read,room,"from.pathname !== '/portfolio/personal-website/'":not(project)});
  const [match,tap]=a(m);
  const f=guarded(t,source,m,'returnToRoom',env,'url match lookup mark listen','28a6c8cac4c4447e2b2ef7a77256236227a06462d5a79827d4571b4670fee567',
    io+' The referrer must be a valid absolute URL when present. Origins and paths are compared after URL parsing.',{holes:[match,tap]});
  t.prove('A reader, another origin or an unknown route cannot install a return gesture',
    eq(f.did('listen'),and(ref,own,not(read),or(room,project))));
  t.prove('The room directory test requires an eligible origin. A return hint and its handler are installed together',
    and(eq(f.did('match'),and(ref,own,not(read))),occurred(f,'lookup mark',f.did('listen'))));
  const rooms=fragment([local(source.tree('src/content/locations.ts'),'roomCodes').parent.parent],['roomCodes']).roomCodes;
  const paths=Object.values(rooms).map(v=>v[3]?'/'+v[3]+'/':'/');
  assert.deepEqual(Array.from(paths),['/','/portfolio/','/blog/','/about/','/experience/','/contact/']);
  const envIndex=t.int('roomIndex'),requested=t.int('requestedRoute');
  t.assume(between(envIndex,0,5),between(requested,0,6));
  assert.equal(match.body.left.getText(),'from.pathname');
  const rhs=one(match,ts.isConditionalExpression,'optional section');
  assert.equal(rhs.whenTrue.getText(),"'/' + path + '/'");
  assert.equal(rhs.whenFalse.text,'/');
  source.review('Joining public paths',[match],'b5b9105a592e82676465b88a719e8527a20508e91157be0b7a855b90eac16f8c',[rhs.condition,match.body.left]);
  source.account(t,match,'returnToRoom.room','body',{notes:io+' Each of the six verified path components has a unique route number. A seventh value denotes any different path.'});
  const pathPresent=predicate(rhs.condition,{path:flag(ne(envIndex,0))});
  const test=predicate(match.body,{'from.pathname':num(requested),[match.body.right.getText()]:num(ite(pathPresent,envIndex,0))});
  t.prove('For the six unique public routes the path predicate accepts exactly the requested member',
    eq(test,eq(requested,envIndex)));
  const x=t.real('x'),y=t.real('y'),left=t.real('left'),right=t.real('right'),top=t.real('top'),bottom=t.real('bottom');
  t.assume(lt(left,right),lt(top,bottom));
  const el=t.bool('element'),allowed=t.bool('allowedTarget'),isBody=t.bool('body');
  t.assume(implies(isBody,and(el,allowed)));
  const input={...flags({'target instanceof Element':el,"target.matches('body, #guide, .approach, .mission, .specs')":allowed,
    'target === document.body':isBody}),...vars({'event.clientX':x,'event.clientY':y,left,right,'bounds.top':top,'bounds.bottom':bottom})};
  const g=guarded(t,source,tap,'returnToRoom.tap',input,'target edges bounds assign','d99cb89ae5bbfc8b7fa693ab9985fd52bc6d38dc756f7a9a91c97a89d0131adb',io);
  const outside=or(lt(x,left),le(right,x));
  const inside=and(le(top,y),lt(y,bottom));
  t.prove('Only an eligible element outside the transfer column navigates. Body taps also require a vertical position inside the guide',
    eq(g.did('assign'),and(el,allowed,outside,or(not(isBody),inside))));
  t.prove('The guide bounds are read only for body taps outside the transfer column',
    eq(g.did('bounds'),and(isBody,outside)));
  t.prove('An installed gesture never returns to a reading referrer or a different origin',
    implies(and(f.did('listen'),g.did('assign')),and(own,not(read),or(room,project))));
  return t;
}

export function inspectEvents(source){
  const root=source.tree(file),m=fn(root,'inspection');
  const t=new Theory('inspector-events','Feature detection, backdrop hit testing, cancellation and recovery controls');
  const support=t.bool('supportsDialog'),active=t.bool('modalOpen');
  const [fail,close,tap,closed,plan,open,download]=a(m);
  const env=flags({"typeof modal.showModal !== 'function'":not(support)});
  const f=guarded(t,source,m,'inspection',env,'open modal progress toolbar select close state fail show dismiss tap closed plan request',
    '8f5754726df74f62a868a55a9a19faa278a15c885ed08fb3848fbe9c268c7ca3',io,{holes:[tap,closed,fail,open]});
  t.prove('Only a supported native dialog exposes the launcher, close buttons, backdrop handler and asynchronous loader',
    and(occurred(f,'open modal'),occurred(f,'progress toolbar select close state fail show dismiss tap closed plan request',support)));
  const background=t.bool('backdrop'),canvas=t.bool('onModel'),ready=t.bool('ready');
  t.assume(not(and(background,canvas)));
  const handlers=flags({'event.target === modal':background,"modal.hasAttribute('data-ready')":ready,"event.target === el('model')":canvas});
  const g=guarded(t,source,tap,'inspection.tap',handlers,'close','cca89f86aeec9911b7a94a1fb1382a9b69a3b7ccca052f9d5c0ac22707263096',io);
  t.prove('A valid backdrop gesture dismisses the viewer. A canvas tap dismisses only during loading or failure',
    eq(g.did('close'),or(background,and(canvas,not(ready)))));
  const c=guarded(t,source,closed,'inspection.close',flags({'modal.open':active}),'abort forget unready','bb5be6acd65c0d90906b714975c6ed8e2f0f1d2968941587cb6ef19bc46af5d2',io);
  t.prove('A delayed close after reopening cannot abort the new session. An effective close clears readiness and cancels any current controller',
    occurred(c,'abort forget unready',not(active)));
  const has=t.bool('hasController');
  const r=guarded(t,source,fail,'inspection.fail',{},'show message hide disable focus abort','6117051669b64603e5b465e032d2e4942918d560c16de8b7e6fb04a01c796202',io);
  t.prove('Failure reveals the fallback, hides tools, blocks selection, focuses close and attempts cancellation',
    occurred(r,'show message hide disable focus abort'));
  const ended=t.bool('controllerAborted'),after=or(ended,and(has,or(c.did('abort'),r.did('abort'))));
  t.prove('Failure retires any active instance. No dismissal or failure can revive a controller',
    and(implies(has,after),implies(ended,after)));
  const key=a(root).at(-1);
  for(const [n,label,expr] of [[close,'closeButton','modal.close()'],[plan,'planButton','modal.close()'],
    [key,'assemblyKeys','navigateItems(event)'],[download,'download',"readGLB('/station/arcadia.glb', signal)"]]){
    assert.equal(n.body.getText(),expr);
    source.account(t,n,'inspection.'+label,'shape',{notes:io+' Exact delegated call and arguments checked. The browser controls listener delivery.'});
  }
  source.review('Navigation key registration',[key.parent],'59bbe256f95b76887460a6e917cf31d7c2377b454f61058f2d8dfce253dfa2fd');
  return t;
}

export function inspectorLoad(source){
  const m=fn(source.tree(file),'inspection'),open=a(m)[5];
  const t=new Theory('inspector-load','No stale readiness or error publication after either asynchronous boundary');
  const first=t.bool('abortedAtDownload'),second=t.bool('abortedAtEngine');
  t.assume(implies(first,second));
  const fail=faults(t,'download orbit');
  const failed=fail.failed;
  const [g0,g1,g2]=selfGuards(open);
  const f=guarded(t,source,open,'inspection.launch',{},
    'retire acquire signal unready title progress selection disable hide part detail room drawings dialog download orbit enable quiet show ready focus warn fail',
    'ac1137242df7b058cec25c5149a8651f9c1730116f2b64b255ef60b5e5913afe',io+' The module and byte requests and the engine construction can reject. Closes retire the signal when the close event runs. The synchronous DOM steps and logging are assumed total.',{
      configure(flow){
        flow.guard=n=>{
          assert([g0,g1,g2].includes(n));
          const aborted=n===g0?first:n===g1?second:ite(failed.download,first,second);
          return predicate(n,flags({'signal.aborted':aborted}));
        };
      },
      step:fail.step,
    });
  const boot=and(not(first),not(failed.download));
  const publish=and(not(second),fail.clear);
  const failure=or(and(failed.download,not(first)),and(failed.orbit,not(second)));
  t.prove('The previous controller is retired and a fresh signal and noninteractive loading state are installed before either request',
    occurred(f,'retire acquire signal unready title progress selection disable hide part detail room drawings dialog download'));
  t.prove('The engine starts only after the paired fetch succeeds for a current signal',
    eq(f.did('orbit'),boot));
  t.prove('Only a successful, current engine exposes the live controls, hides progress and focuses the canvas',
    occurred(f,'enable quiet show ready focus',publish));
  t.prove('Failures reach the fallback only if the associated signal was still active at the failing boundary',
    and(occurred(f,'warn fail',failure),not(f.result.fail),not(and(f.did('ready'),f.did('fail')))));
  const cancelled=or(first,and(boot,second));
  t.prove('Resolving or rejecting after a cancellation leaves the newer display untouched',
    and(eq(cancelled,not(or(f.did('ready'),f.did('fail')))),f.result.done));
  t.cover('Closing while the engine is parsing suppresses a later successful completion',and(boot,fail.clear,second));
  t.cover('Reopening while the engine is parsing suppresses a later failure too',and(boot,failed.orbit,second));
  return t;
}
export async function inspection(source){
  const load=inspectorLoad(source);
  load.facts=await inspectorReplay(source);
  return [stationReturn(source),inspectEvents(source),load];
}
