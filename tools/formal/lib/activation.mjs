// Callback availability at registration sites and across the station construction boundary.
import assert from 'node:assert/strict';
import { ts, fn, local, call, method } from './source.mjs';
import { bootFile, stationFile } from '../proofs/handoff.mjs';
import { observableFile } from '../proofs/observable.mjs';
import { paceFile } from '../proofs/waits.mjs';

const exact=(n,value)=>assert.equal(n.getText(),value);
function references(node,checker,uses){
  const key=checker.getSymbolAtLocation(node);
  assert(key,'Missing callback binding '+node.getText());
  return uses.get(key)??[];
}
export function callbackContracts(files){
  const station=fn(files.get(stationFile),'createStation'),api=local(station,'station');
  const boot=fn(files.get(bootFile),'boot'),using=local(boot,'station'),start=call(boot,'createStation');
  const host=local(boot,'host');
  assert.equal(station.parameters[3].name.getText(),'host');
  assert.equal(station.body.statements.at(-2),api.parent.parent);exact(station.body.statements.at(-1),'return station;');
  assert(ts.isObjectLiteralExpression(api.initializer));
  exact(start,'createStation(canvas, content, site, host)');
  exact(start.parent,'st = createStation(canvas, content, site, host)');
  assert.equal(start.parent.parent.parent.statements.length,1);
  const attempt=start.parent.parent.parent.parent;
  assert(ts.isTryStatement(attempt)&&!attempt.finallyBlock);
  exact(attempt.catchClause.block.statements.at(-1),'return;');
  const position=boot.body.statements.indexOf(attempt);
  assert(position>=0&&boot.body.statements[position+1]===using.parent.parent);exact(using.parent.parent,'const station = st;');
  exact(method(api,'onFrame').body,'{ frames.add(fn); return () => { frames.delete(fn); }; }');
  const readable=files.get(observableFile);
  exact(method(fn(readable,'emitter'),'subscribe').body,'{ fns.add(fn); return () => { fns.delete(fn); }; }');
  for(const name of ['polled','store']){
    const factory=fn(readable,name);exact(local(factory,'e').initializer,'emitter<T>()');
    exact(factory.body.statements.at(-1).expression.properties.at(-1),'subscribe: e.subscribe');
  }
  const pacing=fn(files.get(paceFile),'frameQueue');
  const queue=local(station,'queue'),ready=call(station,'queue.ready');
  exact(queue.initializer,'frameQueue(gl, software ? present : undefined, 2)');
  const passed=queue.initializer.arguments[1].whenTrue;
  const useOfPresent=call(pacing,'present');
  assert.equal(ts.findAncestor(useOfPresent,ts.isMethodDeclaration),method(pacing,'ready'));
  return {api,using,start,host,station,ready,queue,passed,pacing};
}

export function activationRules(tree,checker,uses,contracts){
  const {api,using,start,host,station,ready,queue,passed,pacing}=contracts;
  const later=new Map(),handoffs=new Map();
  if(tree===station.getSourceFile()){
    const queueUses=references(queue.name,checker,uses);
    assert(queueUses.includes(ready.expression.expression));
    for(const r of queueUses){
      assert(ts.isPropertyAccessExpression(r.parent)&&ts.isCallExpression(r.parent.parent));
      assert(['ready','finish','discard','lost','clear'].includes(r.parent.name.text));
    }
    later.set(passed,ready.expression.expression);
    const ref=references(api.name,checker,uses);
    assert.equal(ref.length,1);exact(ref[0].parent,'return station;');
  }
  if(tree===pacing.getSourceFile()){
    const refs=references(pacing.parameters[1].name,checker,uses);
    assert.deepEqual(refs.map(r=>r.parent.getText()),['present ? 1 : Math.max(1, Math.floor(depth))','present ? 9500 : 1200',
      'if (present) gl.flush();','offscreen && present','present()','!present']);
  }
  if(tree===host.getSourceFile()){
    const r=references(host.name,checker,uses);
    assert.equal(r.length,1);assert.equal(r[0],start.arguments[3]);handoffs.set(r[0],using);
  }
  function delayed(base,gate,site){
    if(!ts.isVariableDeclaration(base)||!ts.isIdentifier(base.name))return;
    if(handoffs.get(site)===base)return 'station-return';
    const p=gate?.parent;
    if(p&&ts.isNewExpression(p)&&p.arguments?.[0]===gate&&['ResizeObserver','IntersectionObserver','MutationObserver'].includes(p.expression.getText())){
      const decl=p.parent;
      if(!ts.isVariableDeclaration(decl)||!ts.isIdentifier(decl.name))return;
      const refs=references(decl.name,checker,uses);
      if(!refs.every(r=>ts.isPropertyAccessExpression(r.parent)&&r.parent.expression===r&&
        ['observe','unobserve','disconnect'].includes(r.parent.name.text)&&ts.isCallExpression(r.parent.parent)))return;
      const subscriptions=refs.filter(r=>r.parent.name.text==='observe');
      if(subscriptions.length!==1)return;
      return subscriptions[0];
    }
    if(p&&ts.isCallExpression(p)&&p.arguments[0]===gate&&p===base.initializer){
      const callee=p.expression.getText();
      if(['station.onFrame','station.room.subscribe','station.view.subscribe'].includes(callee)){
        if(base.parent.declarations.length!==1)return;
        const file=tree.fileName;
        if(callee==='station.onFrame'&&['src/app/components/Cover.tsx','src/app/shell/opening.ts'].includes(file))return 'frame-registration';
        if(callee==='station.room.subscribe'&&file==='src/app/agent/later.ts')return 'store-registration';
        if(callee==='station.view.subscribe'&&file==='src/app/shell/opening.ts')return 'view-registration';
      }
    }
    if(!site)return;
    const timer=site.parent;
    if(!ts.isCallExpression(timer)||timer.expression.getText()!=='setTimeout'||timer.arguments[0]!==site)return;
    const handle=timer.parent;
    if(!ts.isVariableDeclaration(handle)||handle.initializer!==timer||handle.parent.declarations.length!==1)return;
    if(handle===base)return 'timer-return';
    if(tree.fileName==='src/app/shell/opening.ts'&&base.name.text==='stop'){
      const here=handle.parent.parent,body=here.parent;
      if(ts.isBlock(body)&&body.statements[body.statements.indexOf(here)+1]===base.parent.parent&&
        base.initializer?.getText()==="station.view.subscribe((v) => { if (v === 'wide') ready(); })")return 'timer-then-subscribe';
    }
  }
  function stationReferences(){
    if(tree!==station.getSourceFile())return [];
    const sites=references(station.parameters[3].name,checker,uses);
    assert.deepEqual(sites.map(n=>n.parent.getText()),['host.travel','host.travel','host.onShown','host.onLink','host.labels']);
    return sites.map(site=>({site,base:api,origin:station}));
  }
  return {later,delayed,stationReferences};
}
