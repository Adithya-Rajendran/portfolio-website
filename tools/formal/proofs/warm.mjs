// Symbolic pass order, early returns and exceptions during room warm-up.
import assert from 'node:assert/strict';
import { fn, ts, local } from '../lib/source.mjs';
import { Flow, outcome, expression } from '../lib/control.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, and, or, eq, not, implies, between, ite } from '../lib/logic.mjs';
import { stationFile } from './handoff.mjs';

export function warm(source) {
  const node = fn(fn(source.tree(stationFile),'createStation'),'warm');
  const t = new Theory('warm','Warm-up rendering order, stale passes and update errors');
  const soft = t.bool('software'), pose = t.bool('hasPose'), study = t.bool('study');
  const model = t.int('modelKey'), place = t.bool('placed'), error = t.bool('updateThrows');
  const stale = [], fresh = [];
  const staleBody = local(node,'stale').initializer.body;
  t.assume(between(model,0,2),implies(pose,not(eq(model,0))));
  const f = new Flow(t,source,node,'warm',{
    software:flag(soft),pose:flag(pose),study:flag(study),model:num(model),"'clock'":num(1),
    'observer.place(_look, roomFov, W, H, 0)':flag(place),
  });
  f.guard = e => {
    if (e.getText()!=='stale()') return f.test(e);
    const i=stale.length+1, replaced=t.bool('replaced'+i), lost=t.bool('contextLost'+i);
    const condition=predicate(staleBody,{r:num(1),room:num(ite(replaced,2,1)),'gl.isContextLost()':flag(lost)});
    stale.push(or(replaced,lost));
    fresh.push(not(or(replaced,lost)));
    return condition;
  };
  f.action = (stmt,pc,item) => {
    if (ts.isVariableStatement(stmt)) {
      const key = stmt.declarationList.declarations[0].name.getText();
      assert.equal(stmt.declarationList.declarations.length,1);
      assert(['pose','end','finishPass','stale'].includes(key));
      item.effect=key;
      f.emit('bind_'+key,pc);
      return outcome(pc);
    }
    const e=expression(stmt), awaited=ts.isAwaitExpression(e), call=awaited?e.expression:e;
    assert(ts.isCallExpression(call));
    const name=call.expression.getText();
    assert(['camera.position.copy','_look.copy','observer.prime','pixelScale','camera.lookAt','camera.updateMatrixWorld',
      'r.update','draw','drained','basePass','finishPass','reflectionPass','mainPass','post.renderOffscreen','present'].includes(name));
    assert.equal(awaited,['drained','finishPass'].includes(name));
    item.effect=name;f.emit(name,pc);
    if (name==='r.update') return f.mayThrow(stmt,pc,error,'update exception');
    return outcome(pc);
  };
  const result=f.run('control','Tracks every pass and stale check. Pose values, WebGL availability and observer decisions are inputs. The injected update exception is modeled. Other rendering calls are assumed to return normally.');
  assert.equal(stale.length,4);
  const did=n=>f.did(n), ok=not(error), software=and(soft,ok);
  const preview=and(soft,pose,study,eq(model,1));
  t.prove('The clock study primes the observer only on its software preview path',
    and(eq(did('observer.prime'),preview),eq(did('pixelScale'),and(preview,place))));
  t.prove('Room update runs once and an update exception escapes before any rendering',
    and(did('r.update'),f.once('r.update'),eq(result.fail,error),implies(error,not(or(did('basePass'),did('draw'),did('present'))))));
  t.prove('Hardware uses one draw and bypasses the software pipeline',
    and(eq(did('draw'),and(not(soft),ok)),f.once('draw'),eq(did('basePass'),software)));
  const chain=['basePass','reflectionPass','mainPass','post.renderOffscreen','present'];
  assert.deepEqual(f.effects.filter(e=>chain.includes(e.name)||e.name==='finishPass').map(e=>e.name),
    chain.flatMap((name,i)=>i<4?[name,'finishPass']:[name]));
  for (let i=1;i<chain.length;i++) t.prove('Pass '+chain[i]+' requires every earlier freshness check',
    eq(did(chain[i]),and(software,...fresh.slice(0,i))));
  t.prove('Every completed software pass is drained before the next stale check',
    and(...f.calls('finishPass').map((e,i)=>eq(e.pc,did(chain[i])))));
  t.prove('The final wait follows hardware draw or completed software presentation exactly once',
    and(eq(did('drained'),or(did('draw'),did('present'))),f.once('drained')));
  t.cover('The software path can present a full frame',did('present'));
  return t;
}
