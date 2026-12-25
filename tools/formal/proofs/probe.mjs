// WebGL capability exceptions, context loss handling and imports at station startup.
import assert from 'node:assert/strict';
import { fn, local, call, all, ts } from '../lib/source.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { Theory, eq, and, or, not, between, op, ite } from '../lib/logic.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { entryFile } from './startup.mjs';

function webgl(source,tree){
  const probe=fn(tree,'hasWebGL2');
  const t=new Theory('webgl','WebGL2 probe and context loss recovery');
  const canvas=t.bool('isCanvas'),context=t.bool('isWebGL2'),fault=t.int('throwAt');
  t.assume(between(fault,0,4));
  const [tryNode]=probe.body.statements;
  const risk=n=>(f,node,pc)=>f.mayThrow(node,pc,eq(fault,n),'probe exception '+n);
  const event=call(probe,'canvas.addEventListener');
  assert.equal(event.arguments[0].text,'webglcontextlost');assert.equal(event.arguments[2].getText(),'{ once: true }');
  const w=recordedFlow(t,source,probe,'hasWebGL2',{
    'canvas instanceof HTMLCanvasElement':flag(canvas),'gl instanceof WebGL2RenderingContext':flag(context),
  },[
    ['canvas',"const canvas = document.querySelector('canvas#scene');",risk(1)],['false','false'],
    ['context',"const gl = canvas.getContext('webgl2', GL_ATTRS);",risk(2)],['false','false'],
    ['register',event.parent,risk(3)],
    ['prime',"void import('./engine/room/model.ts').then(({ primeRoom }) => primeRoom(cabin(location.pathname), gl)).catch(() => {})",risk(4)],
    ['true','true'],['false','false'],
  ],'The browser can fail at either lookup, listener registration or import initiation. A missing WebGL type or failed instanceof is classified as a failed probe. Later import rejection is handled separately.');
  assert.equal(tryNode.catchClause.block.statements.length,1);
  const usable=and(canvas,context,op('>',ite(eq(fault,0),5,fault),2));
  t.prove('An unusable canvas cannot request a graphics context',eq(w.did('context'),and(canvas,not(eq(fault,1)))));
  t.prove('Registration follows both successful type tests and precedes a prime request',
    and(eq(w.did('register'),usable),eq(w.did('prime'),and(usable,not(eq(fault,3))))));
  t.prove('All synchronous probe failures return false and a clean WebGL2 probe returns true',
    and(not(w.result.fail),eq(w.did('true'),and(canvas,context,eq(fault,0))),eq(w.did('false'),not(w.did('true'))),w.once('false')));
  const changed=t.bool('pathChanged'),original=t.bool('originalArticle'),still=t.bool('articlePresent'),enter=t.bool('isEnterButton');
  const lost=recordedFlow(t,source,event.arguments[1],'onContextLoss',{
    'location.pathname !== original':flag(changed),hasArticle:flag(original),'article()':flag(still),
    'enter instanceof HTMLButtonElement':flag(enter),
  },[['read','readHere()'],['lookup',"const enter = document.querySelector('[data-enter]');"],['hide','enter.hidden = true'],
    ['fallback',"stayPlain('The graphics context was lost.', 'load')"]],
  'One registered context loss event. The address and article-presence checks run at callback delivery.');
  const leave=or(changed,and(original,not(still)));
  t.prove('A changed route or removed article triggers reading recovery, otherwise the plain fallback runs',
    and(eq(lost.did('read'),leave),eq(lost.did('fallback'),not(leave)),eq(lost.did('hide'),and(not(leave),enter))));
  const [,prime,ignored]=all(probe,ts.isArrowFunction);
  for(const [node,name] of [[prime,'primeOnProbe'],[ignored,'ignorePreloadFailure']])
    source.account(t,node,name,'shape',{notes:'Import fulfillment forwards the live path and context to primeRoom. The rejected import has an empty catch callback.'});
  return t;
}

function launch(source,tree){
  const root=fn(tree,'start'),t=new Theory('launch','Startup imports and fallback selection');
  const demo=t.bool('demoParameter'),missing=t.bool('shellImportFails'),boot=t.bool('bootRejects');
  const d=local(root,'demo');
  const trial=predicate(d.initializer.condition,{"params().get('ui')":num(ite(demo,1,0)),"'demo'":num(1)});
  assert.equal(d.initializer.whenFalse.getText(),'Promise.resolve(null)');
  assert.equal(d.initializer.whenTrue.getText(),"import('./app/components/Demo.tsx').then((m) => m.Demo)");
  const launch=root.body.statements.at(-1);
  assert.equal(launch.expression.expression.expression.getText().replace(/\s+\./g,'.'),'shell.boot(data, layer, demo).catch');
  const f=recordedFlow(t,source,root,'start',{},[
    ['preview','transit()'],['data','const data = loadData(rooms?.catch(() => loadRooms()));'],['guardData','data.catch(() => {})'],
    ['layer',"const layer = import('./app/main.tsx');"],['guardLayer','layer.catch(() => {})'],['demo',d.parent.parent],
    ['guardDemo','demo.catch(() => {})'],['declare','let shell;'],
    ['shell',"shell = await import('./app/shell/boot.ts')",(flow,n,pc)=>flow.mayThrow(n,pc,missing,'shell import rejection')],
    ['plain',"stayPlain('The station code did not load: ' + (e instanceof Error ? e.message : String(e)), 'load')"],
    ['boot',launch],
  ],'Checks call sites and shell import failure. Promise rejection after shell.boot is modeled at its catch callback. Synchronous setup is assumed to complete normally.');
  const callbacks=all(root,ts.isArrowFunction);
  assert.equal(callbacks.length,6);
  const [fallback,noData,noLayer,pick,noDemo,failed]=callbacks;
  assert.equal(failed.body.getText(),"stayPlain('The station did not start: ' + (e instanceof Error ? e.message : String(e)), 'load')");
  const rejection=and(f.did('boot'),boot);
  t.prove('Only a successful shell import calls boot and a failed import requests the plain fallback',
    and(eq(f.did('boot'),not(missing)),eq(f.did('plain'),missing)));
  t.prove('An import failure and a rejected boot cannot both request fallback for the same invocation',
    and(not(and(f.did('plain'),rejection)),eq(or(f.did('plain'),rejection),or(missing,boot))));
  t.prove('The demo chunk is requested only for the demo parameter',eq(and(f.did('demo'),trial),demo));
  for(const [node,name] of [[fallback,'retryRoomData'],[noData,'ignoreDataFailure'],[noLayer,'ignoreLayerFailure'],[pick,'getDemo'],[noDemo,'ignoreDemoFailure'],[failed,'bootFailure']])
    source.account(t,node,name,'shape',{notes:'Exact callback forwarding, empty catch or plain fallback call. External module behavior is outside this check.'});
  t.cover('A rejected boot after successful import can request the fallback',rejection);
  return t;
}

export function probe(source){
  const tree=source.tree(entryFile);
  return [webgl(source,tree),launch(source,tree)];
}
