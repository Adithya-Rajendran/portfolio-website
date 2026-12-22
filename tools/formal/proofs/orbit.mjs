// Orbital inspector setup and release, part layout, display, labels, frames, selection flights and camera controls.
import assert from 'node:assert/strict';
import { ts, fn, all, one, local, call } from '../lib/source.mjs';
import { Theory, and, or, not, eq, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { effectValue as field, expression, assignment, atMostOne } from '../lib/control.mjs';
import { z, u, add, sub, mul, neg, lt, le, abs, min, max, formula } from '../lib/scalars.mjs';
import { viewerReplay } from '../lib/viewer-replay.mjs';

export const orbitFile='src/station/orbit.ts';
const note='Uses the generated inspector markup with ordinary DOM event delivery. DOM, Three.js and browser calls are synchronous and return normally unless a rejection is modeled. WebGL execution is outside the model.';
const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const v=(m,key)=>local(m,key).initializer;
const dot=(a,b)=>a.map((x,i)=>mul(x,b[i])).reduce((p,q)=>add(p,q));
const effect=(m,key)=>one(m,n=>ts.isBinaryExpression(n)&&n.left.getText()===key&&n.operatorToken.getText()==='=',key+' assignment').right;
const listen=(m,target,type)=>one(m,n=>ts.isCallExpression(n)&&n.expression.getText()===target+'.addEventListener'&&n.arguments[0].getText()==="'"+type+"'",target+' '+type+' listener').arguments[1];
const each=enter=>(k,f,n,pc)=>{if(Object.hasOwn(enter,k))return iteration(f,n,pc,enter[k],k);};
const nested=m=>all(m,n=>n!==m&&ts.isFunctionLike(n)&&ts.findAncestor(n.parent,ts.isFunctionLike)===m);
const scope=source=>fn(source.tree(orbitFile),'orbit');
const limits=m=>['controls.minDistance','controls.maxDistance'].map(k=>formula(effect(m,k),{}));
function shape(source,t,n,name,text,notes){
  assert.equal(n.body.getText(),text);
  source.account(t,n,'orbit.'+name,'shape',{notes:note+' '+notes});
}
function identity(source,t,n,name,env,digest,notes){
  source.review('Identity test for '+name,[n],digest,[n.body]);
  source.account(t,n,'orbit.'+name,'body',{notes:note+' '+notes});
  return predicate(n.body,env);
}

export function viewerSetup(source){
  const m=scope(source);
  const t=new Theory('viewer-setup','Inspector installation order, cancellation, register check, listener scope and release');
  const aborted=t.bool('abortedDuringParse'),mismatch=t.bool('registerMismatch'),stop=faults(t,'parse');
  const pinLoop=t.bool('pinButtons'),zoomLoop=t.bool('zoomButtons');
  const before='find previous canvas replace stage renderer tone exposure scene camera home up controls pan nearest farthest rotate zoom light materials pins pinType hidePin frame abort contextLost';
  const after='buttons media state motion held project speed button position display moveParts placeLabels request draw select interrupt change start assembly pinLoop spinClick labelClick explodeClick resetClick changeView zoomLoop keys tap visibility observer observe show place first';
  const keys=before+' parse add options groups '+after.replace('pinLoop','pinLoop pinDown pinLost pinClick').replace('zoomLoop','zoomLoop zoomClick');
  const f=guarded(t,source,m,'orbit',flags({'signal.aborted':aborted,'groups.length !== options.size - 1':mismatch}),keys,
        '4fa7449146afb4b5686e15292b2f6dcfa7c2f6838e6677f9b6227d5e51071ff7',
    note+' Model parsing resolves or rejects. Cancellation is observed at the explicit check after parsing.',{
      holes:nested(m),
      configure(f){f.thrown=(e,pc,item)=>{
        assert.equal(e.getText(),"new Error('The drawing register and the model do not match.')");
        item.effect='mismatch';f.emit('mismatch',pc);
      };},
      step(k,f,n,pc){
        if(k==='parse')return stop.step(k,f,n,pc);
        if(k==='pinLoop')return iteration(f,n,pc,pinLoop,'pin listeners');
        if(k==='zoomLoop')return iteration(f,n,pc,zoomLoop,'zoom buttons');
      },
    });
  const loaded=and(stop.clear,not(aborted)),ready=and(loaded,not(mismatch));
  t.prove('Every viewer resource and both cancellation listeners exist before the model is parsed',occurred(f,before+' parse'));
  t.prove('Only a parse that resolves before cancellation adds the model and builds the part groups',occurred(f,'add options groups',loaded));
  t.prove('A model that differs from the drawing register stops the viewer before any control is installed',
    and(eq(f.did('mismatch'),and(loaded,mismatch)),occurred(f,after,ready),
      occurred(f,'pinDown pinLost pinClick',and(ready,pinLoop)),eq(f.did('zoomClick'),and(ready,zoomLoop))));
  t.prove('The viewer rejects exactly when parsing rejects or the register check fails',
    eq(f.result.fail,or(stop.failed.parse,and(loaded,mismatch))));
  const listeners=all(m,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==='addEventListener');
  const loose=listeners.filter(n=>n.arguments[2]?.getText()!=='{ signal }').map(n=>[n.expression.expression.getText(),n.arguments[0].getText(),n.arguments[2]?.getText()??null]);
  assert.deepEqual(loose,[['signal',"'abort'",'{ once: true }'],['controls',"'change'",null],['controls',"'start'",null]]);
  assert.equal(listeners.length,15);
  assert.equal(call(m,'onTap').arguments[2].getText(),'signal');
  const abort=listen(m,'signal','abort'),sweep=call(abort,'scene.traverse').arguments[0];
  const declared=new Map(m.body.statements.filter(ts.isVariableStatement).flatMap(s=>s.declarationList.declarations.map(d=>[d.name.getText(),d.getStart()])));
  const used=[...new Set(all(abort,ts.isIdentifier).map(n=>n.text))].filter(k=>declared.has(k)).sort();
  assert.deepEqual(used,['controls','focus','frame','hidePin','light','normal','pins','renderer','scene','size']);
  assert(used.every(k=>declared.get(k)<abort.getStart()));
  assert.equal(abort.body.statements[1].getText(),'size?.disconnect();');
  source.record('Listener scope and bindings released on cancellation',[...listeners.map(n=>n.arguments[2]??n),call(m,'onTap')],undefined,'translated');
  const lost=t.bool('contextLost'),visit=t.bool('releasePin'),mesh=t.bool('meshNode');
  const a=guarded(t,source,abort,'orbit.abort',flags({'renderer.getContext().isContextLost()':lost}),
    'cancel disconnect pins hide traverse light normal focus controls renderer lose','142d30834c2cecb4e72e89e398d25646417306f90c62876b9cad0edb78aaf874',
    note+' The listener runs at most once. The resize observer may not exist yet. Controls dispose removes their own DOM listeners.',
    {holes:[sweep],step:each({pins:visit})});
  const g=guarded(t,source,sweep,'orbit.sweep',flags({'node instanceof Mesh':mesh}),'geometry','6dec71b64a335556500f877f46c519e27e01fdaa6eaac8275057f13e0a0bc58d',note);
  t.prove('Cancellation stops the frame loop and the observer, hides every pin and releases every GPU resource',
    and(occurred(a,'cancel disconnect pins traverse light normal focus controls renderer'),eq(a.did('hide'),visit),eq(g.did('geometry'),mesh)));
  t.prove('Cancellation forces context loss only for a live context',eq(a.did('lose'),not(lost)));
  const hide=v(m,'hidePin'),hidden=t.bool('pinHidden');
  const h=guarded(t,source,hide,'orbit.hidePin',flags({'pin.button.hidden':hidden}),'hide detach forget','336752ed204e6122262f034bed9e82dc7ed8ad41a2d9f5014c184de28bd35975',note);
  t.prove('Hiding a visible pin also removes its leader transform and smoothing offset. A hidden pin is left unchanged',
    occurred(h,'hide detach forget',not(hidden)));
  const made=v(m,'pins');
  assert.equal(made.expression.getText(),'Array.from');
  const record=made.arguments[1];
  const r=guarded(t,source,record,'orbit.pinRecord',{},'leader record','c00c92ae04a3329ca6aeaaa4db603a7c23ca6920aee683d1bd2018c8c1897197',note+' Every pin button has a leader group with a path.');
  assert.equal(v(record,'leader').arguments[0].getText(),`'[data-leader="' + button.dataset.pin + '"]'`);
  assert.equal(field(record.body.statements.at(-1).expression,'offset').getText(),'undefined as Point | undefined');
  t.prove('Each pin record pairs its button with the leader of the same room before any offset exists',occurred(r,'leader record'));
  const options=v(m,'options').arguments[0];
  assert.equal(options.expression.getText(),'Array.from');
  shape(source,t,options.arguments[1],'option','[item.value, item]','Maps each register value to its option. The replay checks that values are distinct.');
  t.facts=viewerReplay(source);
  return t;
}

export function viewerParts(source){
  const m=scope(source),t=new Theory('viewer-parts','Part directions, separation offsets, adopted meshes, lookups and part motion','QF_NRA');
  const groups=v(m,'groups');
  assert.equal(groups.expression.getText(),'gltf.scene.children.map');
  const cb=groups.arguments[0],adopt=call(cb,'obj.traverse').arguments[0],finder=call(cb,'pins.find').arguments[0];
  const [A,B,R,PV,HX]=['forwardPrefix','aftPrefix','rimLetter','solarPrefix','radiatorPrefix'].map(k=>t.bool(k));
  t.assume(atMostOne(A,B,PV,HX));
  const tests=flags({"id.startsWith('A')":A,"id.startsWith('B')":B,"id.includes('R')":R,"id.startsWith('PV')":PV,"id.startsWith('HX')":HX});
  const turn=v(cb,'direction'),shift=v(cb,'offset');
  const d=t.real('direction',formula(turn,tests)),o=t.real('offset',formula(shift,{...tests,direction:real(d)}));
  const p=guarded(t,source,cb,'orbit.group',{},'id option direction offset centre meshes traverse record','39b57b797b7b116eefe0367ce5c3507e8f6ac643945b5833a1b0ac4632a9c454',
    note+' Model children have unique names that are register values. A string starts with at most one of the tested prefixes.',{holes:[turn,shift,adopt,finder]});
  t.prove('Forward parts turn positively, aft parts negatively and every other part stays still',
    and(eq(d,ite(A,u,ite(B,neg(u),z))),occurred(p,'id option direction offset centre meshes traverse record')));
  t.prove('Rims separate 256 units and drums 154 units along their wheel. Solar wings move to -140, radiators to 140 and the spine stays',
    and(eq(o,ite(or(A,B),mul(d,ite(R,'256.0','154.0')),ite(PV,'(- 140.0)',ite(HX,'140.0',z)))),between(o,'(- 256.0)','256.0')));
  const mesh=t.bool('meshPart');
  const k=guarded(t,source,adopt,'orbit.adopt',flags({'node instanceof Mesh':mesh}),'release share tag collect','f9bb928e5d02b5a8e5f0d749ec89ce82850a4724a7f317337c9d33057fca30fe',
    note+' Materials loaded with the model belong to the viewer.');
  t.prove('Each loaded mesh releases its own material and joins its part with the shared surface and assembly tag',
    occurred(k,'release share tag collect',mesh));
  const room=t.real('pinRoom'),part=t.real('partName');
  const accepts=identity(source,t,finder,'pinLookup',vars({'pin.button.dataset.pin':room,id:part}),'fd88462b2d27e498487f59396be35f6c362c3ad36123973f54fbd770e2b2f8cc','Distinct room names are represented by distinct numbers.');
  t.prove('The pin lookup accepts exactly the pin of the same room',eq(accepts,eq(room,part)));
  const position=fn(m,'position');
  const q=guarded(t,source,position,'orbit.position',{},'return','bc6a428cdf7172ece08d3b4f79021e894295dd84004932f73b98b037cb17f14b',
    note+' The result is the shared scratch vector. Each caller projects it before the next call.');
  t.prove('Every anchor request returns the part center moved by the part transform',q.did('return'));
  const move=fn(m,'moveParts'),xs=effect(move,'obj.position.x'),roll=effect(move,'obj.rotation.x');
  const spread=t.real('spread'),angle=t.real('angle'),base=t.real('baseX'),visit=t.bool('movePart');
  t.assume(between(spread,z,u));
  const env=vars({baseX:base,spread,offset:o,direction:d,angle});
  const x=formula(xs,env),rot=formula(roll,env);
  const w=guarded(t,source,move,'orbit.moveParts',{},'parts shift roll','85f6cca5b9993bf50814c5b6ae8ab62e180dcda7808aeb968e1be4bf1b55feba',note+' The frame proof keeps the separation in [0, 1].',{holes:[xs,roll],step:each({parts:visit})});
  t.prove('Each part moves from its rest position toward its full offset as the separation goes from zero to one',
    and(occurred(w,'shift roll',visit),eq(x,add(base,mul(spread,o))),implies(eq(spread,z),eq(x,base)),implies(eq(spread,u),eq(x,add(base,o))),
      between(sub(x,base),min(z,o),max(z,o))));
  t.prove('The two wheels counter-rotate by the same angle. Static parts keep zero rotation',
    eq(rot,ite(A,angle,ite(B,neg(angle),z))));
  shape(source,t,v(m,'button'),'button',"element.setAttribute('aria-pressed', String(active))",'Writes the pressed state as the string true or false.');
  return t;
}

export function viewerDisplay(source){
  const m=scope(source),d=fn(m,'display');
  const t=new Theory('viewer-display','Toolbar states, part text, room link and highlighted meshes');
  const running=t.bool('running'),selected=t.bool('partSelected'),markers=t.bool('markers'),separate=t.bool('separate');
  const path=t.bool('roomPage'),focused=t.bool('selectedGroup'),groupLoop=t.bool('groupVisited'),meshLoop=t.bool('meshVisited');
  const detail=v(d,'detail'),story=effect(d,"find('#part-detail').textContent");
  assert(detail.whenTrue.text.startsWith('Exploded view.'));
  assert.equal(detail.whenFalse.getText(),'option.dataset.story!');
  assert.equal(story.whenFalse.getText(),'detail');
  assert(story.whenTrue.getText().startsWith("'Counter-rotation at ' + assembly.dataset.rpm"));
  const env={...flags({running,markers,separate,'assembly.value':selected,'option.value':selected,'option.dataset.path':path,'group.id === option.value':focused}),
    "'Pause'":num(1),"'Spin'":num(0),"'All rooms'":num(1),"'Labels'":num(0),[detail.whenTrue.getText()]:num(1),[detail.whenFalse.getText()]:num(2),
    [story.whenTrue.getText()]:num(3),focus:num(1),normal:num(0)};
  const words=['spin.textContent','labels.textContent'].map(k=>effect(d,k));
  const presses=all(d,n=>ts.isCallExpression(n)&&n.expression.getText()==='button');
  assert.deepEqual(presses.map(n=>n.arguments[0].getText()),['spin','labels','explode']);
  const pressed=presses.map(n=>n.arguments[1]),cover=effect(d,'room.hidden'),paint=effect(d,'mesh.material');
  const f=guarded(t,source,d,'orbit.display',env,'spinText labelText spinPressed labelPressed explodePressed option name detail story plan room roomHidden href unlink groups meshes material','82079ecc8f6b2f18e3d7a814a71a4cd495357c534eb72f84f8d63457e8a8c4e1',
    note+' The selected option has the select value. Text choices are represented by their position in each conditional.',{
      holes:[...words,...pressed,detail,story,cover,paint],step:each({groups:groupLoop,meshes:meshLoop})});
  assert.equal(effect(d,"find<HTMLAnchorElement>('#part-plan').href").getText(),"'#ar-' + option.dataset.code");
  assert.equal(effect(d,'room.href').getText(),"option.dataset.path + '?view=3d'");
  const [spinWord,labelWord]=words.map(n=>lower(n,env).code),[spinOn,labelsOn,explodeOn]=pressed.map(n=>predicate(n,env));
  const chosen=t.int('detailText',lower(detail,env).code),shown=lower(story,{...env,detail:num(chosen)}).code;
  t.prove('Spin reads Pause and is pressed exactly while spinning. Separate is pressed exactly while separated',
    and(eq(spinWord,ite(running,1,0)),eq(spinOn,running),eq(explodeOn,separate)));
  t.prove('With a part selected the label control offers All rooms and is not pressed. Otherwise it shows the label state',
    and(eq(labelWord,ite(selected,1,0)),eq(labelsOn,and(markers,not(selected)))));
  t.prove('The whole station shows the spin notice while spinning, else the separation notice while separated. A selected part shows its own story',
    eq(shown,ite(and(running,not(selected)),3,ite(and(separate,not(selected)),1,2))));
  t.prove('The room link is visible with an address exactly when the selection has a room page',
    and(eq(predicate(cover,env),not(path)),eq(f.did('href'),path),eq(f.did('unlink'),not(path))));
  t.prove('Exactly the meshes of the selected part use the highlight material',
    and(eq(f.did('material'),and(groupLoop,meshLoop)),eq(lower(paint,env).code,ite(focused,1,0))));
  t.prove('Every refresh writes all toolbar states, the part name and both links',
    occurred(f,'spinText labelText spinPressed labelPressed explodePressed option name detail story plan room roomHidden'));
  return t;
}

export function viewerLabels(source){
  const m=scope(source),pl=fn(m,'placeLabels');
  const t=new Theory('viewer-labels','Visible anchors, hidden pins and placed labels','QF_LIRA');
  const W=t.real('width'),H=t.real('height'),x=t.real('pixelX'),y=t.real('pixelY'),depth=t.real('clipZ');
  const hasPin=t.bool('hasPin'),markers=t.bool('markers'),selected=t.bool('partSelected'),placed=t.bool('placed'),hidden=t.bool('pinHidden');
  const groupLoop=t.bool('groupVisited'),labelLoop=t.bool('anchorVisited');
  t.assume(le(z,W),le(z,H));
  const env={...vars({width:W,height:H,'p.z':depth,x,y}),'-1':num('(- 1)'),...flags({pin:hasPin,markers,'assembly.value':selected,label:placed,'pin.button.hidden':hidden})};
  const translated=[v(pl,'x'),v(pl,'y'),v(pl,'end')];
  const f=guarded(t,source,pl,'orbit.placeLabels',env,'anchors groups hideOff project coords hideOut anchor layout labels label hideFull delta end offset show move leader line','e191beadf663ad414410ceff4b795b03a88f91aa8e71344f76a3e96fcd518f60',
    note+' Projection and leader arithmetic are proved in viewer-leaders. layoutPins is proved separately.',{
      holes:translated,step:each({groups:groupLoop,labels:labelLoop})});
  const sized=and(lt(z,W),lt(z,H)),candidate=and(sized,groupLoop,hasPin);
  const inside=and(between(depth,'(- 1.0)',u),between(x,u,W),between(y,u,H));
  t.prove('A stage without size leaves every pin as it is',implies(not(sized),and(not(f.did('anchors')),not(f.did('hideOff')),not(f.did('anchor')),not(f.did('move')))));
  t.prove('With labels off or a part selected every pin is hidden and none is anchored',
    eq(f.did('hideOff'),and(candidate,or(not(markers),selected))));
  t.prove('A pin is anchored exactly when its projected center is inside the depth range and the stage from (1, 1) to (width, height)',
    and(eq(f.did('anchor'),and(candidate,markers,not(selected),inside)),eq(f.did('hideOut'),and(candidate,markers,not(selected),not(inside)))));
  t.prove('A placed label is shown, moved and given a leader. An anchor without a place hides its pin',
    and(occurred(f,'delta end offset move leader line',and(sized,labelLoop,placed)),eq(f.did('hideFull'),and(sized,labelLoop,not(placed))),
      eq(f.did('show'),and(sized,labelLoop,placed,hidden))));
  return t;
}

export function viewerLeaders(source){
  const m=scope(source),pl=fn(m,'placeLabels');
  const t=new Theory('viewer-leaders','Projection to stage pixels and leader endpoints at the label edge','QF_NIRA');
  const W=t.real('width'),H=t.real('height'),px=t.real('clipX'),py=t.real('clipY');
  t.assume(le(z,W),le(z,H));
  const x=formula(v(pl,'x'),vars({'p.x':px,width:W})),y=formula(v(pl,'y'),vars({'p.y':py,height:H}));
  t.prove('Clip coordinates in [-1, 1] map onto the stage. X grows to the right and Y grows downward',
    and(implies(between(px,neg(u),u),between(x,z,W)),implies(between(py,neg(u),u),between(y,z,H)),
      implies(eq(px,neg(u)),eq(x,z)),implies(eq(px,u),eq(x,W)),implies(eq(py,u),eq(y,z)),implies(eq(py,neg(u)),eq(y,H))));
  const end=v(pl,'end'),quotients=all(end,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='/'&&ts.isCallExpression(n.right));
  assert.deepEqual(quotients.map(n=>n.right.getText()),['Math.abs(dx)','Math.abs(dy)']);
  const PW=t.real('pinWidth'),PH=t.real('pinHeight'),dx=t.real('dx'),dy=t.real('dy'),qa=t.real('horizontalReach'),qb=t.real('verticalReach');
  const inset=[formula(quotients[0].left,vars({pinWidth:PW})),formula(quotients[1].left,vars({pinHeight:PH}))];
  t.assume(lt('4.0',PW),lt('4.0',PH));
  for(const [q,delta,limit] of [[qa,dx,inset[0]],[qb,dy,inset[1]]])t.assume(implies(not(eq(delta,z)),eq(mul(q,abs(delta)),limit)),implies(eq(delta,z),le(u,q)));
  const e=t.real('leaderEnd',formula(end,{[quotients[0].getText()]:real(qa),[quotients[1].getText()]:real(qb)}));
  source.record('Stage projection and leader endpoint',[v(pl,'x'),v(pl,'y'),end],undefined,'translated');
  const reach=[mul(abs(dx),sub(u,e)),mul(abs(dy),sub(u,e))];
  t.prove('The leader end fraction lies in [0, 1]',between(e,z,u));
  t.prove('A drawn leader ends on the label box edge inset by two pixels and never enters the label',
    implies(lt(z,e),and(le(reach[0],inset[0]),le(reach[1],inset[1]),or(eq(reach[0],inset[0]),eq(reach[1],inset[1])))));
  t.prove('A leader is drawn exactly when the anchor lies outside the inset label box',
    eq(lt(z,e),or(lt(inset[0],abs(dx)),lt(inset[1],abs(dy)))));
  return t;
}

export function viewerFrames(source){
  const m=scope(source),req=fn(m,'request'),draw=fn(m,'draw');
  const t=new Theory('viewer-frames','Single pending frame, throttling, spin angle, flight landing and separation','QF_NIRA');
  const pending=t.real('pendingFrame'),hiddenPage=t.bool('pageHidden'),aborted=t.bool('cancelled');
  const r=guarded(t,source,req,'orbit.request',{frame:real(pending),...flags({'document.hidden':hiddenPage,'signal.aborted':aborted})},'schedule','bb7300da8def663f152ab31e47cf9f1c30cc761d2bc10a7047afeb5e7fc454bc',
    note+' A handle is zero exactly when no frame is pending.');
  t.prove('A frame is requested only when none is pending, the page is visible and the viewer is live',
    eq(r.did('schedule'),and(eq(pending,z),not(hiddenPage),not(aborted))));
  const held=t.bool('pinHeld'),running=t.bool('running'),resized=t.bool('resized'),flying=t.bool('flying'),reduced=t.bool('reducedMotion'),separate=t.bool('separate');
  const time=t.real('time'),last=t.real('last'),W=t.real('width'),angle=t.real('angle'),speed=t.real('speed'),spread=t.real('spread');
  const start=t.real('flightStart'),from=t.real('flightSpread');
  const tau=t.real('tau','6.283185307179586231995926937088370323181152343750');
  assert.equal(local(source.tree(orbitFile),'tau').initializer.getText(),'Math.PI * 2');
  assert.equal(Math.PI*2,6.283185307179586);
  t.assume(le(z,last),le(last,time),le(z,speed),between(spread,z,u),between(from,z,u),le(z,angle),lt(angle,tau),le(z,W));
  const advance=effect(draw,'angle');
  assert(ts.isBinaryExpression(advance)&&advance.operatorToken.getText()==='%'&&advance.right.getText()==='tau');
  const turned=t.real('turned',formula(advance.left,vars({angle,last,time,speed})));
  const whole=t.int('wholeTurns'),next=t.real('nextAngle');
  t.assume(implies(le(z,turned),and(le(z,next),lt(next,tau),le(0,whole),eq(turned,add(next,mul(tau,op('to_real',whole)))))));
  const ease=v(draw,'t'),smooth=ease.whenFalse;
  assert.equal(smooth.expression.getText(),'MathUtils.smootherstep');
  const elapsed=t.real('elapsed',formula(smooth.arguments[0],vars({time,'flight.start':start})));
  const [lo,hi]=smooth.arguments.slice(1).map(n=>formula(n,{}));
  const smoothed=t.real('smoothed');
  t.assume(implies(le(elapsed,lo),eq(smoothed,z)),implies(le(hi,elapsed),eq(smoothed,u)),implies(and(lt(lo,elapsed),lt(elapsed,hi)),and(lt(z,smoothed),lt(smoothed,u))));
  const eased=t.real('eased',formula(ease,{...flags({'media.matches':reduced}),[smooth.getText()]:real(smoothed)}));
  const blend=effect(draw,'spread');
  const landing=t.real('nextSpread',formula(blend,vars({'flight.spread':from,'Number(separate)':ite(separate,u,z),t:eased})));
  let cast;
  const env={...flags({'document.hidden':hiddenPage,'signal.aborted':aborted,'heldPointer !== undefined':held,running,resized,flight:flying,'media.matches':reduced}),
    ...vars({last,time,width:W,t:eased,angle,spread})};
  const f=guarded(t,source,draw,'orbit.draw',env,'clear throttle advance stamp ease cameraLerp targetLerp spreadLerp land update settle move cast render labels again','bcaf9dbe0da7989c8782dad3f57fc96719bc662be81758b114d3c24e7432a2ff',
    note+' Frame timestamps never decrease and the spin speed is nonnegative. JavaScript remainder of a nonnegative dividend by a positive divisor is the Euclidean remainder. smootherstep follows the Three.js contract proved in viewer-easing.',{
      holes:[advance.left,ease,blend],
      step(k,f,n,pc){
        if(k==='advance')f.set('angle',real(next),pc);
        if(k==='spreadLerp')f.set('spread',real(landing),pc);
        if(k==='land')f.set('flight',flag('false'),pc);
        if(k==='cast')cast=expression(n).arguments.map(a=>f.read(a).code);
      },
    });
  const go=and(not(hiddenPage),not(aborted),not(held));
  const throttled=and(go,running,not(resized),not(eq(last,z)),lt(sub(time,last),ite(lt(W,'720.0'),'31.0','15.0')));
  t.prove('A hidden page, a cancelled viewer or a held pin clears the frame handle and renders nothing',
    and(f.did('clear'),implies(not(go),and(not(f.did('throttle')),not(f.did('render')),not(f.did('again'))))));
  t.prove('A spinning frame within 15 ms of the previous one, or 31 ms below 720 pixels, only requests the next frame',
    and(eq(f.did('throttle'),throttled),eq(f.did('render'),and(go,not(throttled)))));
  t.prove('The spin angle advances by the elapsed time at the configured speed and stays in [0, 2π)',
    and(eq(f.did('advance'),and(go,running,not(throttled))),implies(f.did('advance'),le(z,turned)),implies(f.did('cast'),and(le(z,cast[0]),lt(cast[0],tau)))));
  t.prove('Every depth pass receives a separation in [0, 1]. A landed flight leaves exactly the requested separation',
    and(implies(f.did('cast'),between(cast[1],z,u)),implies(f.did('land'),eq(cast[1],ite(separate,u,z)))));
  t.prove('A flight lands exactly when 760 ms have elapsed or reduced motion is requested',
    eq(f.did('land'),and(go,not(throttled),flying,or(reduced,le(hi,elapsed)))));
  t.prove('A rendered frame requests a successor exactly while spinning or still flying',
    eq(f.did('again'),and(f.did('render'),or(running,and(flying,not(f.did('land')))))));
  return t;
}

export function viewerEasing(source){
  const draw=fn(scope(source),'draw'),smooth=v(draw,'t').whenFalse;
  const t=new Theory('viewer-easing','The Three.js smootherstep contract used by camera flights','QF_NIRA');
  const [lo,hi]=smooth.arguments.slice(1).map(n=>formula(n,{}));
  const w=t.real('fraction'),S=x=>mul(mul(mul(x,x),x),add(mul(x,sub(mul(x,'6.0'),'15.0')),'10.0')),p=S(w);
  t.prove('The flight interval starts at zero and lasts 760 ms',and(eq(lo,z),eq(hi,'760.0')));
  t.prove('The smootherstep polynomial is zero at the start and one at the end',and(implies(eq(w,z),eq(p,z)),implies(eq(w,u),eq(p,u))));
  t.prove('The smootherstep polynomial is positive at every fraction strictly inside the interval',implies(and(lt(z,w),lt(w,u)),lt(z,p)));
  t.prove('Mirrored fractions give values that sum to one, so every value strictly inside the interval is also below one',eq(add(p,S(sub(u,w))),u));
  t.prove('The smootherstep slope is the nonnegative polynomial 30 w^2 (w - 1)^2',
    eq(add(add(mul('30.0',mul(mul(w,w),mul(w,w))),mul('(- 60.0)',mul(mul(w,w),w))),mul('30.0',mul(w,w))),mul('30.0',mul(mul(w,w),mul(sub(w,u),sub(w,u))))));
  return t;
}

export function viewerSelect(source){
  const m=scope(source),sel=fn(m,'select'),stop=fn(m,'interrupt');
  const t=new Theory('viewer-select','Selection flights, interruption, pin holds and toolbar commands','QF_LIRA');
  const group=t.bool('groupFound'),pinned=t.bool('roomPart'),hub=t.bool('hubPart'),rim=t.bool('rimPart');
  const finder=call(sel,'groups.find').arguments[0];
  const s=guarded(t,source,sel,'orbit.select',flags({group,'group.pin':pinned,"id.endsWith('00')":hub,"id.includes('R')":rim}),
    'value stop destination group overview unpack target shift radial tangent forward room hub ring utility flight display request','d0c5a28ebd5c53862b5b184925470d8c138706b6351d338064ffbcc33a60f9a9',
    note+' Destination distances and directions are proved in viewer-views and viewer-overview. Room targets lie off the wheel axis, so normalize returns a unit radial vector.',{holes:[finder]});
  t.prove('Every selection records the value, stops spinning and starts a redrawn flight',occurred(s,'value stop destination group overview flight display request'));
  t.prove('Rooms, hubs, rims and utilities each get exactly one close view. A missing part keeps the overview',
    and(occurred(s,'unpack target shift',group),occurred(s,'radial tangent forward room',and(group,pinned)),eq(s.did('hub'),and(group,not(pinned),hub)),
      eq(s.did('ring'),and(group,not(pinned),not(hub),rim)),eq(s.did('utility'),and(group,not(pinned),not(hub),not(rim)))));
  const item=t.real('itemName'),wanted=t.real('wantedName');
  const accepts=identity(source,t,finder,'groupLookup',vars({'item.id':item,id:wanted}),'f0338949488a17c1f74ac4eb78752327ff7c12639dcfa774a1f5744ff202a145','Distinct part names are represented by distinct numbers.');
  t.prove('The group lookup accepts exactly the part with the selected name',eq(accepts,eq(item,wanted)));
  const flying=t.bool('flying'),separate=t.bool('separate'),spread=t.real('spread');
  const i=guarded(t,source,stop,'orbit.interrupt',{...flags({flight:flying,separate}),spread:real(spread),'Number(separate)':real(ite(separate,u,z))},'cancel snap request','5ccbb7b14ae8de1d1a5de3eb66437708e57d619134ea26b518170ad88218bc87',note,{
    step(k,f,n,pc){
      if(k==='cancel')f.set('flight',flag('false'),pc);
      if(k==='snap')f.set('spread',f.read(expression(n).right),pc);
    }});
  t.prove('Interrupting a flight cancels it, snaps the separation to its target and redraws. Without a flight nothing changes',
    and(occurred(i,'cancel snap request',flying),eq(i.get('flight'),'false'),eq(i.get('spread'),ite(flying,ite(separate,u,z),spread))));
  shape(source,t,listen(m,'assembly','change'),'assemblyChange','select(assembly.value)','Forwards the chosen register value to selection.');
  const primary=t.bool('primary'),button=t.int('button'),running=t.bool('running'),other=t.bool('otherPointer');
  const down=guarded(t,source,listen(m,'pin','pointerdown'),'orbit.pinDown',{...flags({'event.isPrimary':primary,running,flight:flying}),'event.button':num(button)},
    'capture hold','d12320151c04ee756ebe9ac5c0efb4ef1dc2cccce424a6d36a8673145470609e',note+' Pointer capture succeeds for an active primary pointer.');
  t.prove('Only a primary main-button press on a pin while the view moves captures the pointer and holds the frame loop',
    occurred(down,'capture hold',and(primary,eq(button,0),or(running,flying))));
  const lost=guarded(t,source,listen(m,'pin','lostpointercapture'),'orbit.pinLost',flags({'heldPointer !== event.pointerId':other}),'release restart request','2e5e570e2fa79a2ad772d328d18d2996560e599914dbc145a7d1f70eef00048e',note);
  t.prove('Only the held pointer releases the hold. The spin clock restarts so the angle does not jump',occurred(lost,'release restart request',not(other)));
  const click=guarded(t,source,listen(m,'pin','click'),'orbit.pinClick',{},'select focus','df70b1fa273521c94259b2eff6f4db37e625cead23935d7091742c94f286318e',note);
  t.prove('A pin click selects its room and returns focus to the register',occurred(click,'select focus'));
  const selected=t.bool('partSelected'),markers=t.bool('markers');
  const spin=guarded(t,source,listen(m,'spin','click'),'orbit.spinClick',flags({'assembly.value':selected,running}),'deselect toggle restart display request','fbcddd56700b60b366dd932b69fa791242257329c9c77f6082d722d90581b0a8',
    note+' Selecting the whole station stops spinning.',{step(k,f,n,pc){
      if(k==='deselect')f.set('running',flag('false'),pc);
      if(k==='toggle')f.set('running',flag(not(f.get('running'))),pc);
    }});
  t.prove('With a part selected the spin control returns to the whole station and starts spinning. Otherwise it toggles spinning',
    and(eq(spin.get('running'),or(selected,not(running))),eq(spin.did('deselect'),selected),occurred(spin,'toggle restart display request')));
  const labels=guarded(t,source,listen(m,'labels','click'),'orbit.labelClick',flags({'assembly.value':selected,markers}),'toggle show deselect display request','8390a9e9b1087b801ffa29ae1226ca41b5508a62c6eee63950c1d01aa4ae61e1',note,{
    step(k,f,n,pc){
      if(k==='toggle')f.set('markers',flag(not(f.get('markers'))),pc);
      if(k==='show')f.set('markers',flag('true'),pc);
    }});
  t.prove('With a part selected the label control returns to the whole station with labels on. Otherwise it toggles the labels',
    and(eq(labels.get('markers'),or(selected,not(markers))),occurred(labels,'show deselect',selected),occurred(labels,'toggle display request')));
  const split=guarded(t,source,listen(m,'explode','click'),'orbit.explodeClick',flags({separate}),'toggle deselect','807569a538768ff8a58b3e8b168bd278a5419a1698d514085b8d3067f675608f',note,{
    step(k,f,n,pc){if(k==='toggle')f.set('separate',flag(not(f.get('separate'))),pc);}});
  t.prove('Separate toggles the separation and flies to the overview at the new separation',and(eq(split.get('separate'),not(separate)),occurred(split,'toggle deselect')));
  const angle=t.real('angle'),visit=t.bool('resetPin');
  const reset=guarded(t,source,listen(m,"find('[data-reset]')",'click'),'orbit.resetClick',{...flags({separate,markers}),angle:real(angle)},
    'together still labels pins forget deselect','4fcbfe4f4f310656e8e2da8e7fda670d8308359c5f2184ac2ee49a79d541c03b',note,{
      step(k,f,n,pc){
        if(['together','still','labels'].includes(k)){const [name,value]=assignment(expression(n));f.set(name,name==='angle'?real(formula(value,{})):f.read(value),pc);}
        return each({pins:visit})(k,f,n,pc);
      }});
  t.prove('Reset joins the parts, zeroes the spin angle, shows labels, clears every pin offset and flies to the overview',
    and(eq(reset.get('separate'),'false'),eq(reset.get('angle'),z),eq(reset.get('markers'),'true'),occurred(reset,'together still labels pins deselect'),eq(reset.did('forget'),visit)));
  return t;
}

export function viewerViews(source){
  const file=source.tree(orbitFile),m=fn(file,'orbit'),sel=fn(m,'select');
  const t=new Theory('viewer-views','Camera placement and close views along nonzero directions','QF_NRA');
  const view=v(file,'view');
  assert.equal(view.parameters[2].initializer.getText(),'new Vector3()');
  source.review('Camera placement',[view],'32652bd350174dd005548a86c46a2cc7b35017cf97ee6c696ef45374bf5d833e');
  source.account(t,view,'orbit.view','body',{notes:note+' setLength divides a nonzero vector by its Euclidean length and multiplies it by the requested distance. add translates it by the target. The length relation is also stated multiplied by the squared scale.'});
  const dir=['X','Y','Z'].map(a=>t.real('direction'+a)),L=t.real('distance'),n=t.real('directionLength'),sc=t.real('lengthScale'),sq=mul(sc,sc);
  t.assume(lt(z,n),eq(mul(n,n),dot(dir,dir)),le(z,L),eq(mul(sc,n),L),eq(mul(sq,mul(n,n)),mul(sq,dot(dir,dir))));
  const gap=dir.map(c=>mul(c,sc));
  t.prove('A view places the camera at exactly the requested distance from its target along any nonzero direction',eq(dot(gap,gap),mul(L,L)));
  const literal=all(sel,n=>ts.isNewExpression(n)&&n.expression.getText()==='Vector3'&&n.arguments?.length===3&&!n.getText().includes('target'));
  assert.equal(literal.length,5);
  const forward=v(sel,'forward'),steps=all(forward,ts.isCallExpression);
  assert.deepEqual(steps.map(c=>c.expression.name.getText()),['addScaledVector','addScaledVector','multiplyScalar']);
  assert.deepEqual(steps.slice(0,2).map(c=>c.arguments[0].getText()),['radial','xAxis']);
  assert.equal(steps[2].expression.expression.getText(),'tangent');
  assert.equal(v(sel,'radial').getText(),'new Vector3(0, target.y, target.z).normalize()');
  assert.equal(v(sel,'tangent').getText(),'new Vector3().crossVectors(xAxis, radial)');
  const ry=t.real('radialY'),rz=t.real('radialZ');
  t.assume(eq(add(mul(ry,ry),mul(rz,rz)),u));
  const radial=[z,ry,rz],tangent=[z,neg(rz),ry];
  source.record('Close view directions',[...literal,forward,v(sel,'radial'),v(sel,'tangent')],undefined,'translated');
  const cases=['(- 1.0)','0.0','1.0'].map(wheel=>{
    const env={direction:real(wheel)};
    const norms=literal.map(n=>{const c=n.arguments.map(a=>formula(a,env));return dot(c,c);});
    const [cr,cx,ct]=[steps[0].arguments[1],steps[1].arguments[1],steps[2].arguments[0]].map(a=>formula(a,env));
    const aim=[add(mul(ct,tangent[0]),cx),add(mul(ct,tangent[1]),mul(cr,radial[1])),add(mul(ct,tangent[2]),mul(cr,radial[2]))];
    return and(...norms.map(q=>lt(z,q)),eq(dot(aim,aim),add(add(mul(ct,ct),mul(cx,cx)),mul(cr,cr))),lt(z,dot(aim,aim)));
  });
  t.prove('Every close view looks from a nonzero direction for each wheel direction. A room view direction has squared length 0.6929 plus the wheel term',and(...cases));
  return [t,viewerOverview(source)];
}

function viewerOverview(source){
  const file=source.tree(orbitFile),m=fn(file,'orbit'),sel=fn(m,'select');
  const t=new Theory('viewer-overview','Overview flights and flight destinations inside the orbit limits','QF_NIRA');
  const overview=v(file,'orbitView'),body=overview.body;
  assert.equal(body.expression.getText(),'view');
  const blend=body.arguments[0];
  assert.equal(blend.expression.getText(),'home.clone().lerp');
  assert.equal(blend.arguments[1].getText(),'spread');
  source.review('Overview flight',[overview],'abed09fe364d142052700d70fbd3fa1513095b235d7b2f970db700e4dcb3b3c8',[blend.arguments[0],body.arguments[1]]);
  source.account(t,overview,'orbit.orbitView','body',{notes:note+' normalize returns a positive multiple of the home direction. lerp moves linearly from it to the separated direction.'});
  const home=v(file,'home');
  assert.equal(home.expression.name.getText(),'normalize');
  const raw=home.expression.expression.arguments.map(a=>formula(a,{})),toward=blend.arguments[0].arguments.map(a=>formula(a,{}));
  const k=t.real('homeScale'),s=t.real('spread');
  t.assume(lt(z,k));
  const sight=raw.map((c,i)=>add(mul(sub(u,s),mul(k,c)),mul(s,toward[i]))),reach=formula(body.arguments[1],vars({spread:s}));
  t.prove('Every overview between joined and separated parts looks from a positive direction at a distance from 1330 to 1930',
    implies(between(s,z,u),and(...sight.map(c=>lt(z,c)),eq(reach,add('1330.0',mul('600.0',s))),between(reach,'1330.0','1930.0'))));
  const [lo,hi]=limits(m),close=all(sel,n=>ts.isCallExpression(n)&&n.expression.getText()==='view');
  assert.equal(close.length,5);
  const lengths=close.map(c=>formula(c.arguments[1],{}));
  t.prove('Every flight destination lies inside the orbit distance limits, so the controls never snap at landing',
    and(lt(z,lo),...lengths.map(l=>between(l,lo,hi)),implies(between(s,z,u),between(reach,lo,hi))));
  return t;
}

export function viewerCamera(source){
  const m=scope(source),cv=fn(m,'changeView');
  const t=new Theory('viewer-camera','View steps, keyboard commands, taps, visibility and resize effects','QF_NRA');
  const [lo,hi]=limits(m),phiExpr=effect(cv,'orbit.phi'),radExpr=effect(cv,'orbit.radius');
  const phi=t.real('polar'),vertical=t.real('vertical'),pi=t.real('pi'),r0=t.real('radius'),k=t.real('multiplier');
  t.assume(lt('3.14159',pi),lt(pi,'3.1416'),lt(z,k),le(z,r0));
  const env=vars({'orbit.phi':phi,vertical,'Math.PI':pi,'orbit.radius':r0,multiplier:k,'controls.minDistance':lo,'controls.maxDistance':hi});
  const P=formula(phiExpr,env),R=formula(radExpr,env);
  const g=guarded(t,source,cv,'orbit.changeView',{},'interrupt spherical theta phi radius place update request','6654fb6f9b29d6ffb40cc5d9b3071c3d543f43c7ce7ada49d8a2399d561b13a4',
    note+' Spherical coordinates are measured from the control target.',{holes:[phiExpr,radExpr]});
  t.prove('Every view change keeps the polar angle at least 0.015 rad away from both poles',
    and(between(P,'0.015',sub(pi,'0.015')),occurred(g,'interrupt spherical theta phi radius place update request')));
  t.prove('Every view change keeps the camera distance inside the orbit limits and applies the exact factor inside them',
    and(between(R,lo,hi),implies(between(mul(r0,k),lo,hi),eq(R,mul(r0,k)))));
  shape(source,t,listen(m,'zoom','click'),'zoomButton','changeView(1.25 ** Number(zoom.dataset.distance))',
    'Raises 1.25 to the button distance. The replay checks 1 for zoom out and -1 for zoom in.');
  const keys=listen(m,'canvas','keydown');
  const mods=Object.fromEntries(['ctrlKey','metaKey','altKey'].map(x=>['event.'+x,flag(t.bool(x))]));
  const key=t.real('key'),is=i=>eq(key,i+'.0');
  const [plus,equal,minus,left,right,up,down,arrow,other]=[1,2,3,4,5,6,7,8,9].map(is);
  t.assume(or(plus,equal,minus,left,right,up,down,arrow,other));
  const kenv={...mods,...flags({"key === '+'":plus,"key === '='":equal,"key === '-'":minus,"key.startsWith('Arrow')":or(left,right,up,down,arrow),
    "key === 'ArrowLeft'":left,"key === 'ArrowRight'":right,"key === 'ArrowUp'":up,"key === 'ArrowDown'":down})};
  const steps=all(keys,n=>ts.isCallExpression(n)&&n.expression.getText()==='changeView');
  assert.deepEqual(steps.map(n=>n.arguments.length),[1,1,3]);
  const args=steps.flatMap(n=>Array.from(n.arguments));
  const kd=guarded(t,source,keys,'orbit.keys',kenv,'key zoomIn zoomOut turn consume','2bad783c3211de3756028d3316c509768b2c37e8b3fb4346641486fb86b9d4ec',
    note+' Key names are partitioned into the seven commands, other names that start with Arrow and all other strings.',{holes:args});
  const [zin,zout,step,dl,dv]=args.map(a=>formula(a,kenv));
  const neutral=not(or(...Object.values(mods).map(x=>x.code)));
  t.prove('Only unmodified plus, equals, minus and Arrow keys act, and only those keys are consumed',
    and(eq(kd.did('consume'),and(neutral,or(plus,equal,minus,left,right,up,down,arrow))),eq(kd.did('zoomIn'),and(neutral,or(plus,equal))),
      eq(kd.did('zoomOut'),and(neutral,minus)),eq(kd.did('turn'),and(neutral,or(left,right,up,down,arrow)))));
  t.prove('Plus and equals zoom in by 0.8 and minus zooms out by the reciprocal. Arrows turn by 0.12 rad on their own axis',
    and(lt(zin,u),eq(mul(zin,zout),u),eq(step,u),eq(dl,ite(left,'(- 0.12)',ite(right,'0.12',z))),eq(dv,ite(up,'(- 0.12)',ite(down,'0.12',z)))));
  const tap=call(m,'onTap').arguments[1],[ax,ay]=v(tap,'pointer').arguments,hit=t.bool('hit');
  const tp=guarded(t,source,tap,'orbit.tap',flags({hit}),'rect pointer pick aim hit select close','60d93d552c6cc75f5b48347ae0689ee0123e48efcfdf0d28200cc1ce7131ef43',
    note+' The tap filter has accepted the gesture. Every mesh carries its assembly name. The pointer coordinates are proved in viewer-stage.',{holes:[ax,ay]});
  t.prove('A tap on a part selects its assembly and a tap on empty space closes the inspector',
    and(occurred(tp,'rect pointer pick aim hit'),eq(tp.did('select'),hit),eq(tp.did('close'),not(hit))));
  const hiddenPage=t.bool('pageHidden');
  const vis=guarded(t,source,listen(m,'document','visibilitychange'),'orbit.visibility',flags({'document.hidden':hiddenPage}),'release restart cancel clear request','e94243995d646f7407b76ed76307cd3e675183bb9aee8f1800f1e37e925bd67a',note);
  t.prove('Hiding the page cancels the pending frame and clears its handle. Showing it requests a frame. Both release a held pin and restart the spin clock',
    and(occurred(vis,'release restart'),occurred(vis,'cancel clear',hiddenPage),eq(vis.did('request'),not(hiddenPage))));
  const ro=one(m,n=>ts.isNewExpression(n)&&n.expression.getText()==='ResizeObserver','observer').arguments[0],visit=t.bool('resetPin');
  const [wExpr,hExpr,aExpr,fovExpr]=['width','height','camera.aspect','camera.fov'].map(x=>effect(ro,x));
  const quotient=one(fovExpr,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='/','half-angle tangent');
  const rz=guarded(t,source,ro,'orbit.resize',{},'resized width height style pinWidth pinHeight pins forget aspect fov projection scale size request','1fcc5f8daaea444ca7e816990f3bfe12ce338e8b343fec45edc2813ab7ecf74d',
    note+' Stage sizes are finite and nonnegative. A zero device ratio falls back to one. PerspectiveCamera uses the tangent of half the vertical angle, so radToDeg and atan cancel. Math.floor rounds down. The size arithmetic is proved in viewer-stage and viewer-backing.',{
      holes:[wExpr,hExpr,aExpr,quotient,v(ro,'scale')],step:each({pins:visit})});
  t.prove('A resize marks the next frame, refreshes pin metrics, clears every smoothing offset and requests a frame',
    and(occurred(rz,'resized width height style pinWidth pinHeight pins aspect fov projection scale size request'),eq(rz.did('forget'),visit)));
  return [t,viewerStage(source),viewerBacking(source)];
}

function stageSize(m,t){
  const ro=one(m,n=>ts.isNewExpression(n)&&n.expression.getText()==='ResizeObserver','observer').arguments[0];
  const cw=t.real('stageWidth'),ch=t.real('stageHeight');
  const [wExpr,hExpr]=['width','height'].map(x=>effect(ro,x));
  return {ro,W:t.real('width',formula(wExpr,vars({'stage.clientWidth':cw}))),H:t.real('height',formula(hExpr,vars({'stage.clientHeight':ch})))};
}

function viewerStage(source){
  const m=scope(source);
  const t=new Theory('viewer-stage','Tap coordinates, stage aspect and the vertical field of view','QF_NIRA');
  const [ax,ay]=v(call(m,'onTap').arguments[1],'pointer').arguments;
  const cx=t.real('clientX'),cy=t.real('clientY'),rl=t.real('rectLeft'),rt=t.real('rectTop'),rw=t.real('rectWidth'),rh=t.real('rectHeight');
  t.assume(lt(z,rw),lt(z,rh));
  const tenv=vars({'event.clientX':cx,'event.clientY':cy,'rect.left':rl,'rect.top':rt,'rect.width':rw,'rect.height':rh});
  const nx=formula(ax,tenv),ny=formula(ay,tenv);
  t.prove('A tap inside the canvas maps to normalized device coordinates in [-1, 1] with Y pointing up',
    and(implies(and(between(cx,rl,add(rl,rw)),between(cy,rt,add(rt,rh))),and(between(nx,neg(u),u),between(ny,neg(u),u))),
      implies(eq(cx,rl),eq(nx,neg(u))),implies(eq(cx,add(rl,rw)),eq(nx,u)),implies(eq(cy,rt),eq(ny,u)),implies(eq(cy,add(rt,rh)),eq(ny,neg(u)))));
  const {ro,W,H}=stageSize(m,t);
  const [aExpr,fovExpr]=['camera.aspect','camera.fov'].map(x=>effect(ro,x));
  const aspect=t.real('aspect',formula(aExpr,vars({width:W,height:H})));
  const quotient=one(fovExpr,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='/','half-angle tangent');
  assert.equal(fovExpr.getText(),'2 * MathUtils.radToDeg(Math.atan('+quotient.getText()+'))');
  const T=t.real('halfTangent',formula(quotient,vars({'camera.aspect':aspect})));
  t.prove('Both stage dimensions are at least one pixel, so the aspect ratio is positive',and(le(u,W),le(u,H),lt(z,aspect)));
  t.prove('The narrower axis always has a half-angle tangent of exactly 0.222 and the wider axis at least that',
    and(eq(min(T,mul(aspect,T)),'0.222'),le('0.222',max(T,mul(aspect,T)))));
  return t;
}

function viewerBacking(source){
  const m=scope(source);
  const t=new Theory('viewer-backing','The canvas backing store budget','QF_NIRA');
  const {ro,W,H}=stageSize(m,t);
  const ratio=t.real('deviceRatio'),root=t.real('budgetRoot'),fw=t.real('backingWidth'),fh=t.real('backingHeight');
  const scale=v(ro,'scale'),sq=one(scale,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.sqrt','root');
  assert.equal(sq.arguments[0].getText(),'2_000_000 / (width * height)');
  assert.equal(Number(sq.arguments[0].left.text),2e6);
  t.assume(lt(z,ratio),lt(z,root),le(mul(mul(root,root),mul(W,H)),'2000000.0'));
  const S=t.real('scale',formula(scale,{...vars({width:W,height:H}),'window.devicePixelRatio || 1':real(ratio),[sq.getText()]:real(root)}));
  const size=call(ro,'renderer.setSize').arguments;
  assert.deepEqual(Array.from(size,a=>a.getText()),['Math.floor(width * scale)','Math.floor(height * scale)','false']);
  t.assume(le(z,fw),le(fw,mul(W,S)),lt(sub(mul(W,S),u),fw),le(z,fh),le(fh,mul(H,S)),lt(sub(mul(H,S),u),fh));
  t.prove('The canvas backing store stays within two million pixels at no more than twice the stage resolution',
    and(lt(z,S),le(S,'2.0'),le(mul(fw,fh),'2000000.0')));
  return t;
}

export function viewer(source){
  return [viewerSetup(source),viewerParts(source),viewerDisplay(source),viewerLabels(source),viewerLeaders(source),
    viewerFrames(source),viewerEasing(source),viewerSelect(source),...viewerViews(source),...viewerCamera(source)];
}
