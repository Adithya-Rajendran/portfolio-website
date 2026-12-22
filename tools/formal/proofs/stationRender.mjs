// Station viewport, display handoff, layer selection and renderer submission contracts.
import assert from 'node:assert/strict';
import { ts, fn, one, call, local } from '../lib/source.mjs';
import { Theory, and, or, eq, not, ite, implies, op, between } from '../lib/logic.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { stationFile } from './handoff.mjs';
import { craneView } from '../lib/door-replay.mjs';
import { renderReplay } from '../lib/render-replay.mjs';

const completes='Renderer, queue and callback effects are synchronous and complete normally. Optional dispatches mean the expression is evaluated. No reentrant change to camera, room or rendering flags.';
const effects=(f,keys,test='true')=>and(...keys.split(' ').map(k=>eq(f.did(k),test)));

export function projection(source){
  const t=new Theory('viewport','Viewport changes, camera caps and dirty flags');
  const root=source.tree(stationFile),resize=fn(root,'resize'),crane=local(root,'fromCrane').initializer;
  const w=t.int('width'),h=t.int('height'),room=t.int('room'),angle=t.int('rawNanodegrees');
  const viewed=t.bool('offset'),pinned=t.bool('pinned'),maximum=t.bool('atMaximum'),target=t.bool('hasFocus');
  const ceiling=craneView(source).fov;
  assert.equal(ceiling,108);
  t.assume(between(w,1,2147483647),between(h,1,2147483647),between(room,0,6),between(angle,1,179999999999));
  const above=t.bool('overhead',predicate(crane.body,{'room?.id':num(room),"'projects'":num(1),W:num(w),H:num(h)}));
  const aspect=op('<=',op('*',w,4),op('*',h,3));
  t.prove('Only Projects can select the crane. Exactly three quarters is included in the narrow layout',
    eq(above,and(eq(room,1),aspect)));
  t.cover('A Projects viewport exactly on the boundary selects the crane',and(above,eq(op('*',w,4),op('*',h,3))));
  t.cover('One extra pixel at 750 by 1000 selects the ordinary Projects view',and(eq(room,1),eq(w,751),eq(h,1000),not(above)));
  source.account(t,crane,'fromCrane','body',{notes:'Dimensions are positive signed 32-bit integers. The room tag includes the unloaded state.'});
  const raw=call(resize,'THREE.MathUtils.radToDeg');
  assert.equal(raw.getText(),'THREE.MathUtils.radToDeg(2 * Math.atan(base * Math.max(1, (16 / 9) / camera.aspect)))');
  const cap=call(resize,'Math.min');
  const f=recordedFlow(t,source,resize,'resizeViewport',{
    'camera.view?.enabled':flag(viewed),'gov.scalePinned':flag(pinned),'gov.scale':num(ite(maximum,1,0)),
    'gov.max':num(1),'focus.pick':flag(target),
  },[
    ['discard','queue.discard()'],['clock','displayedClock = null'],['dirty','readingChanged = repaint = true'],
    ['aspect','camera.aspect = W / H'],['base','const base = tanHalf(room?.info.fov ?? 50);'],['clear','camera.clearViewOffset()'],
    ['fov','roomFov = camera.fov = '+cap.getText()],['limit','gov.scale = limit(tier)'],
    ['matrix','camera.updateProjectionMatrix()'],['apply','applyScale()'],['pose','focus.to = focus.pick.pose()'],
  ],completes+' The trigonometric result is a positive angle below 180 degrees, represented here in billionths of a degree for the cap decision.');
  const billion=1000000000;
  const capValue=lower(cap,{'fromCrane()':flag(above),'crane.fov':num(ceiling*billion),'96':num(96*billion),[raw.getText()]:num(angle)}).code;
  const result=t.int('effectiveNanodegrees',capValue);
  t.prove('A resize always discards the old frame, resets the reading clock and updates the projection before applying scale',
    effects(f,'discard clock dirty aspect base fov matrix apply'));
  t.prove('Only a current offset is cleared, only unpinned maximum scale is reset and only an active focus is retargeted',
    and(eq(f.did('clear'),viewed),eq(f.did('limit'),and(not(pinned),maximum)),eq(f.did('pose'),target)));
  const bound=ite(and(eq(room,1),aspect),108*billion,96*billion);
  t.prove('The camera keeps the smaller of its requested angle and the correct cap, 108 degrees overhead and 96 elsewhere',
    and(between(result,1,bound),op('<=',result,angle),or(eq(result,angle),eq(result,bound))));
  t.cover('The two camera caps are distinguishable',and(above,op('>',result,96*billion)));
  return t;
}

export function presentation(source){
  const t=new Theory('presentation','Canvas resize, presentation, timing and subscriber delivery');
  const tree=source.tree(stationFile);
  const mismatch=t.bool('widthDiffers'),vertical=t.bool('heightDiffers'),ratio=t.bool('ratioDiffers');
  const busy=t.bool('busy'),room=t.bool('room'),active=t.bool('active'),start=t.bool('timed');
  const size=recordedFlow(t,source,fn(tree,'sizeOutput'),'sizeOutput',{
    'canvas.width':num(ite(mismatch,1,0)),'Math.floor(W * outputRatio)':num(0),
    'canvas.height':num(ite(vertical,1,0)),'Math.floor(H * outputRatio)':num(0),
    'outputRatio':num(1),'renderer.getPixelRatio()':num(ite(ratio,2,1)),
  },[['resize','renderer.setDrawingBufferSize(W, H, outputRatio)']],completes+' The three independent comparisons use representative equal and unequal finite values.');
  const present=recordedFlow(t,source,fn(tree,'present'),'present',{
    renderStart:flag(start),busy:flag(busy),room:flag(room),active:flag(active),
  },[
    ['time','presentedAt = performance.now()'],['elapsed','renderTime = (presentedAt - renderStart) / 1000'],
    ['reset','renderStart = 0'],['size','sizeOutput()'],['send','post.present()'],['copy','displayed?.copy(camera, false)'],
    ['snapshot','displayedClock = observer.read(W, H)'],['clear','crop = null'],['notify','callFrames(uTime.value)'],
  ],completes);
  t.prove('A drawing buffer is resized exactly on a dimensions or pixel ratio mismatch',eq(size.did('resize'),or(mismatch,vertical,ratio)));
  t.prove('Presentation measures only a started render and clears its start time before resizing and displaying once',
    and(eq(present.did('elapsed'),start),effects(present,'time reset size send copy snapshot clear'),present.once('send')));
  t.prove('Presentation notifies subscribers only for a ready, active, nonbusy room',
    and(eq(present.did('notify'),and(not(busy),room,active)),present.once('notify')));
  const invoke=local(tree,'callFrames').initializer;
  const [loop]=invoke.body.statements;
  assert.equal(invoke.body.statements.length,1);
  assert(ts.isForOfStatement(loop)&&ts.isVariableDeclarationList(loop.initializer));
  assert.equal(loop.initializer.getText(),'const fn');
  assert.equal(loop.expression.getText(),'Array.from(frames)');
  assert.equal(loop.statement.getText(),'fn(t);');
  const n=t.int('snapshotLength'),i=t.int('alreadyDelivered'),where=t.int('subscriberIndex');
  t.assume(between(n,0,4294967295),between(i,0,n),between(where,0,4294967294));
  const delivered=op('<',where,i),more=op('<',i,n),hit=and(more,eq(where,i)),after=ite(more,op('+',i,1),i);
  t.prove('The empty prefix has no deliveries. A step visits precisely the next snapshot subscriber and cannot repeat one',
    and(implies(eq(i,0),not(delivered)),not(and(hit,delivered)),eq(or(delivered,hit),op('<',where,after)),between(after,i,n)));
  t.prove('When iteration ends every original subscriber and no later addition has received the frame',
    implies(not(more),eq(delivered,op('<',where,n))));
  source.account(t,invoke,'callFrames','control',{notes:'Induction on iteration of the Array.from snapshot. A Set contains distinct callbacks. Each returns normally and leaves this local snapshot intact. Recursive dispatch is a separate delivery.'});
  return t;
}

export function passes(source){
  const t=new Theory('render-passes','Scene, mirror, eyepiece and final render passes');
  const tree=source.tree(stationFile),base=fn(tree,'basePass'),ref=fn(tree,'reflectionPass'),main=fn(tree,'mainPass'),draw=fn(tree,'draw');
  const iris=t.bool('irisClosed'),light=t.bool('lighting'),skip=t.bool('skipReflection'),sun=t.bool('skipSunlight'),software=t.bool('software');
  const b=recordedFlow(t,source,base,'basePass',{"SKIP.has('sunlight')":flag(sun)},[
    ['reset','renderer.info.reset()'],['world','r.scene.updateMatrixWorld()'],['sun','r.prepass?.(renderer)'],
    ['capture','r.capture?.(renderer)'],['chart','r.chart?.draw(renderer, r.scene, camera)'],
  ],completes);
  const cb=one(ref,ts.isArrowFunction,'mirror pass');
  assert.equal(cb.body.getText(),'renderMirror(renderer, mirror, r, camera)');
  const m=recordedFlow(t,source,ref,'reflectionPass',{"SKIP.has('mirror')":flag(skip),lighting:flag(light)},[
    ['via','lighting.mirror(() => renderMirror(renderer, mirror, r, camera))'],['raw','renderMirror(renderer, mirror, r, camera)'],
  ],completes+' Dispatch to Lighting.mirror is checked at its boundary.');
  source.account(t,cb,'litReflection','shape',{notes:'The supplied callback dispatches one mirror pass. Its invocation is controlled by the lighting subsystem.'});
  const arg=call(main,'renderer.render').arguments[0];
  assert(ts.isConditionalExpression(arg));
  assert.deepEqual([arg.whenTrue.getText(),arg.whenFalse.getText()],['lens.mesh','r.scene']);
  const s=recordedFlow(t,source,main,'mainPass',{},[
    ['read','const lens = r.eyepiece;'],
    ['light','lighting?.prepass(renderer, r.scene, post, lens?.iris.value ?? r.projectionCover?.value)'],
    ['keep','post.setKeep(r.comms?.area(camera, keepArea) ? keepArea : null)'],['target','renderer.setRenderTarget(post.scene)'],
    ['render','renderer.render('+arg.getText()+', camera)'],
  ],completes);
  const lens=predicate(arg.condition,{'lens?.iris.value':num(ite(iris,1,0))});
  const f=recordedFlow(t,source,draw,'draw',{'r.eyepiece?.iris.value':num(ite(iris,1,0)),software:flag(software)},[
    ['room','const r = room!;'],['reset','renderer.info.reset()'],['base','basePass(r)'],['reflect','reflectionPass(r)'],
    ['main','mainPass(r)'],['offscreen',"post.renderOffscreen(t, SKIP.has('bloom'))"],['onscreen',"post.render(t, SKIP.has('bloom'), camera)"],
  ],completes+' The eyepiece state is constant across the passes. An iris value equal to one selects the lens.');
  t.prove('One statistics reset per frame. A fully closed iris substitutes the lens and skips the base and reflection passes',
    and(eq(f.did('reset'),not(and(f.did('base'),b.did('reset')))),eq(f.did('base'),not(iris)),eq(f.did('reflect'),not(iris)),eq(lens,iris)));
  t.prove('The base updates world transforms and evaluates the chart and capture hooks. Only sunlight can suppress the prepass expression',
    and(effects(b,'reset world capture chart'),eq(b.did('sun'),not(sun))));
  const mirror=and(f.did('reflect'),or(m.did('via'),m.did('raw')));
  t.prove('A mirror is dispatched only on a non-lens frame with reflections enabled and uses exactly one lighting path',
    and(eq(mirror,and(not(iris),not(skip))),eq(m.did('via'),and(not(skip),light)),eq(m.did('raw'),and(not(skip),not(light)))));
  t.prove('The main pass selects a render target and submits one scene or lens before post-processing',
    and(f.did('main'),f.once('main'),effects(s,'read light keep target render'),s.once('render')));
  t.prove('Final output uses exactly one path. Software frames go offscreen and hardware frames use the camera',
    and(eq(f.did('offscreen'),software),eq(f.did('onscreen'),not(software)),not(and(f.did('offscreen'),f.did('onscreen')))));
  return t;
}

export function stationRender(source){
  const p=passes(source);p.facts=renderReplay(source);
  return [projection(source),presentation(source),p];
}
