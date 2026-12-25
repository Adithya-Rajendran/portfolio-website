// The three cameras of the Fabrication Bay: instrument view, clock demonstration and drag inspection.
import assert from 'node:assert/strict';
import { ts, all, fn, local, one, method } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, ite, implies, between } from '../lib/logic.mjs';
import { real, flag, num } from '../lib/translate.mjs';
import { z, u, add, sub, mul, div, le, lt, neg, abs, min, max } from '../lib/scalars.mjs';
import { effectValue, lineOf } from '../lib/control.mjs';
import { guarded } from '../lib/guarded.mjs';
import { Model, easeNote, exact, pi, vectorState } from '../lib/exc-model.mjs';
import {
  instrumentFile, occlusionFile, showcaseFile, kitFile, pickingFile, clockStyles,
  cameraModules, clockBox, mediaRules, roomTest, instrumentReplay, clockReplay, inspectionReplay,
} from '../lib/exc-replay.mjs';

const stationFile='src/engine/station.ts',axes=['x','y','z'];
const cls=(source,path,name)=>one(source.tree(path),n=>ts.isClassDeclaration(n)&&n.name?.text===name,'class '+name);
const ctor=c=>one(c,ts.isConstructorDeclaration,'constructor');
const holds=value=>value?'true':'false';
const same=(a,b)=>and(...a.map((v,i)=>eq(v,b[i])));
const triple=(t,name)=>axes.map(c=>t.real(name+c.toUpperCase()));
const at=(f,name)=>axes.map(c=>f.get(name+'.'+c));
const half=x=>div(x,'2.0');
const share=(k,from,to)=>mul(k,sub(to,from));
const own='Exact real arithmetic on finite numbers; floating-point rounding is outside the model.';
const declared=(node,name)=>node.body.statements.find(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText()===name));
const between2=(node,first,end)=>{const list=[...node.body.statements];return list.slice(list.indexOf(declared(node,first)),list.indexOf(declared(node,end)));};
const returned=node=>{
  assert(node.body.statements.length===1&&ts.isReturnStatement(node.body.statements[0]));
  return node.body.statements[0].expression;
};
const pinModules=(source,path,label,digest)=>source.review(label,source.tree(path).statements.filter(n=>ts.isImportDeclaration(n)||ts.isExportDeclaration(n)),digest);
const zeroVector=v=>axes.every(k=>v[k]===0);
function steeringTime(source,name,pick=n=>n){
  const call=all(method(source.tree(stationFile),name),n=>ts.isCallExpression(n)&&n.expression.getText()==='steering')[0];
  return exact(Number(pick(call.arguments[0]).getText())/1000);
}

export function productRules(){
  const t=new Theory('exc-products','Rules for products used by the camera proofs','QF_NRA'),[a,b,c]=['a','b','c'].map(k=>t.real(k));
  t.prove('A product of two numbers that are not negative is not negative',implies(and(le(z,a),le(z,b)),le(z,mul(a,b))));
  t.prove('A product of two positive numbers is positive',implies(and(lt(z,a),lt(z,b)),lt(z,mul(a,b))));
  t.prove('Equal numbers have equal products with a third number',implies(eq(a,b),eq(mul(a,c),mul(b,c))));
  return t;
}
const ruleNote='Instances of the product rules proved in exc-products are given to the solver as facts.';

const parts=['fullWidth','fullHeight','offsetX','offsetY','width','height'];
function opticsBefore(t){
  const optics={lens:t.real('lensBefore'),drawn:t.real('projectedLensBefore'),enabled:t.bool('viewBefore'),...Object.fromEntries(parts.map(k=>[k,t.real(k+'Before')]))};
  t.assume(eq(optics.fullWidth,optics.width),eq(optics.fullHeight,optics.height),eq(optics.drawn,optics.lens));
  return optics;
}
const opticsState=o=>({'this.camera.fov':real(o.lens),'this.camera.projected':real(o.drawn),'this.camera.view.enabled':flag(o.enabled),...Object.fromEntries(parts.map(k=>['this.camera.view.'+k,real(o[k])]))});
const opticsOf=f=>({lens:f.get('this.camera.fov'),drawn:f.get('this.camera.projected'),enabled:f.get('this.camera.view.enabled'),...Object.fromEntries(parts.map(k=>[k,f.get('this.camera.view.'+k)]))});
const opticsNote='setViewOffset(fullWidth, fullHeight, x, y, width, height) enables the view with these six numbers and clearViewOffset() disables it, as in Three.js; both compute the projection matrix from the lens of that moment. setViewOffset also sets the aspect ratio to fullWidth / fullHeight, which the station gives the camera anyway. A camera without a view reads as a disabled view. Before the call the matrix matches the lens, and the full size of a view offset is the size of its window; every call keeps both, and only these two classes set a view offset in the station.';
function opticsEffects(m){
  return {
    'this.camera.setViewOffset':(args,f,pc)=>{
      parts.forEach((k,i)=>f.set('this.camera.view.'+k,args[i]?m.value(args[i],f):m.unknown(k),pc));
      f.set('this.camera.view.enabled',flag('true'),pc);
      f.set('this.camera.projected',real(f.get('this.camera.fov')),pc);
    },
    'this.camera.clearViewOffset':(args,f,pc)=>{
      f.set('this.camera.view.enabled',flag('false'),pc);
      f.set('this.camera.projected',real(f.get('this.camera.fov')),pc);
    },
  };
}
const sameOptics=(a,b)=>and(eq(a.lens,b.lens),eq(a.enabled,b.enabled),...parts.map(k=>eq(a[k],b[k])));
const otherPicture=(a,b)=>or(ne(a.lens,b.lens),ne(a.enabled,b.enabled),and(a.enabled,or(...parts.map(k=>ne(a[k],b[k])))));
const matched=s=>eq(s.drawn,s.lens);
const easing=m=>m.eases[0]??{at:m.fresh('Eased'),value:m.fresh('Eased')};
const wantedPicture=(a,wanted,w,h)=>and(a.enabled,eq(a.lens,wanted.lens),eq(a.offsetX,wanted.x),eq(a.offsetY,wanted.y),eq(a.width,w),eq(a.height,h),eq(a.fullWidth,w),eq(a.fullHeight,h));

function instrumentBefore(t){
  const s={open:t.bool('openBefore'),amount:t.real('amountBefore'),model:t.int('modelBefore'),rect:t.int('rectBefore'),frame:t.int('frameBefore'),wheel:t.int('wheelBefore'),
    center:triple(t,'centerBefore'),to:triple(t,'directionBefore'),...opticsBefore(t)};
  t.assume(...['model','rect','frame','wheel'].map(k=>le('0',s[k])));
  return s;
}
const instrumentEnv=s=>({'this.open':flag(s.open),'this.amount':real(s.amount),'this.model':num(s.model),'this.rect':num(s.rect),'this.frame':num(s.frame),wheel:num(s.wheel),
  ...vectorState('this.center',s.center),...vectorState('this.to',s.to),...opticsState(s)});
const instrumentOf=f=>({open:f.get('this.open'),amount:f.get('this.amount'),model:f.get('this.model'),rect:f.get('this.rect'),frame:f.get('this.frame'),wheel:f.get('wheel'),
  center:at(f,'this.center'),to:at(f,'this.to'),...opticsOf(f)});
const consistent=(s,when=implies)=>and(between(s.amount,z,u),when(lt(z,s.amount),ne(s.model,0)),when(ne(s.model,0),ne(s.rect,0)),
  when(ne(s.frame,0),and(s.open,ne(s.model,0),eq(s.amount,u))));
const plainly=(a,b)=>or(not(a),b);
const framed=s=>and(ne(s.model,0),ne(s.rect,0));
const instrumentNote='Models, windows, point arrays and wheel controls are integer identities; 0 stands for null and undefined, which the code tests only by truth. '+own;
function wheelEffects(m){
  const camera=n=>n&&m.key(n.getText())==='this.camera';
  return {
    'wheelControls.set':(args,f,pc)=>f.set('wheel',camera(args[0])&&args[1]?m.value(args[1],f):m.unknown('wheel','Int'),pc),
    'wheelControls.delete':(args,f,pc)=>f.set('wheel',camera(args[0])?num(0):m.unknown('wheel','Int'),pc),
  };
}

export function instrumentState(source){
  const t=new Theory('exc-instrument-state','Instrument view requests, wheel controls, framing and release','QF_LIRA');
  const c=cls(source,instrumentFile,'Instrument'),m=new Model(t,'S'),before=instrumentBefore(t);
  t.assume(consistent(before));
  Object.assign(m.effects,wheelEffects(m),opticsEffects(m));
  pinModules(source,instrumentFile,'Imports of the instrument view','89dde814af6fe30d405d056b223859996981d50774ea5a70d575c373292c0398');

  const M=cameraModules(source),camera={view:null},still={},a=new M.Instrument(camera,still),b=new M.Instrument(camera,still);
  t.prove('A new instrument view keeps its camera and motion setting and starts closed, without a framing, points or progress',
    holds(a.camera===camera&&a.still===still&&a.open===false&&a.amount===0&&a.model===undefined&&a.rect===undefined&&a.frame===null
      &&Object.keys(a).sort().join()==='amount,camera,center,frame,from,model,open,point,rect,still,to'));
  t.prove('Each instrument view has working vectors of its own',
    holds(['center','point','from','to'].every(k=>a[k]!==b[k])&&new Set([a.center,a.point,a.from,a.to]).size===4&&zeroVector(a.center)&&zeroVector(a.point)));
  t.prove('The state of a new instrument view is consistent',
    consistent({amount:exact(a.amount),model:a.model?'1':'0',rect:a.rect?'1':'0',frame:a.frame?'1':'0',open:holds(a.open)},plainly));
  source.account(t,ctor(c),'Instrument.constructor','body',{notes:'Executed once with opaque sentinels for the camera and the motion setting. The body is empty: the field initializers have no input and the two parameters are only stored, so the result holds for every argument.'});

  const given=t.int('givenModel'),window=t.int('givenWindow'),drive=t.int('givenDrive'),width=t.real('windowWidth'),height=t.real('windowHeight');
  const aim=triple(t,'aim'),eye=triple(t,'eye');
  t.assume(le('0',given),le('0',window),le('0',drive),implies(eq(given,0),eq(drive,0)));
  m.arrays={'model.aim':aim,'model.eye':eye};
  m.effects['this.to.setFromVector3']=(args,f,pc)=>{const v=m.vector(args[0],f,pc).value;axes.forEach((k,i)=>f.set('this.to.'+k,real(v[i]),pc));};
  const show=method(c,'show');
  const s=guarded(t,source,show,'Instrument.show',{...instrumentEnv(before),...vectorState('this.point',triple(t,'pointBefore')),model:num(given),rect:num(window),'model.drive':num(drive),
    'rect.width':real(width),'rect.height':real(height)},'drop open drive release model rect aim direction','d9aee1bc6625eb18589459ab26d50a9a4a8b3cd77ca2889e26a4502056c34750',
    instrumentNote+' model?.drive is 0 without a model. The spherical coordinates that setFromVector3 stores are represented by the vector they come from. The window has finite sizes. wheelControls is a WeakMap; the model tracks its entry for the camera of this view.',m.options(show));
  const shown=instrumentOf(s),accepted=and(ne(given,0),ne(window,0),le(u,width),le(u,height));
  t.prove('A request opens the view exactly when it names a model, keeps the progress and always drops the old points',
    and(eq(shown.open,ne(given,0)),eq(shown.amount,before.amount),eq(shown.frame,0)));
  t.prove('The wheel follows the controls of the requested model and has none after any other request',eq(shown.wheel,ite(ne(given,0),drive,0)));
  t.prove('A model with a window of at least one pixel each way replaces the model, window, centre and viewing direction together',
    implies(accepted,and(eq(shown.model,given),eq(shown.rect,window),same(shown.center,aim),same(shown.to,aim.map((v,i)=>sub(eye[i],v))))));
  t.prove('Any other request keeps the complete earlier framing',
    implies(not(accepted),and(eq(shown.model,before.model),eq(shown.rect,before.rect),same(shown.center,before.center),same(shown.to,before.to))));
  t.prove('A request leaves the picture alone until the next frame',sameOptics(shown,before));
  t.prove('A request keeps the state consistent',consistent(shown,plainly));
  t.cover('A closing request keeps the framing for the way back',and(eq(given,0),ne(shown.model,0),lt(z,shown.amount)));

  const rests=x=>m.value(returned(method(c,'settled')),{vars:instrumentEnv(x)}).code;
  t.prove('A closing request is settled exactly when the progress is already back at zero',implies(eq(given,0),eq(rests(shown),eq(shown.amount,z))));
  t.goal('A first window under one pixel opens the view without a framing and leaves it unsettled',
    and(eq(before.model,0),ne(given,0),ne(window,0),lt(z,width),lt(height,u),lt('200.0',width),shown.open,not(framed(shown)),eq(shown.amount,z),not(rests(shown))),'sat','boundary');

  const clear=method(c,'clear'),fov=t.real('roomLens');
  const e=guarded(t,source,clear,'Instrument.clear',{...instrumentEnv(before),fov:real(fov),result:flag(t.bool('resultBefore'))},
    'release absent close reset forget drop plain lens unshift changed','20a8b2450ef206a9058656c5fbddda5153eee634fd330645f0df05eec17f1ef8',instrumentNote+' '+opticsNote,m.options(clear));
  const cleared=instrumentOf(e),report=e.get('result');
  t.prove('A release reports a change exactly when a framed view had a view offset',eq(report,and(ne(before.model,0),before.enabled)));
  t.prove('A reported release puts the room lens back and ends the view offset',implies(report,and(eq(cleared.lens,fov),not(cleared.enabled),matched(cleared))));
  t.prove('A release without a report leaves the picture alone',implies(not(report),sameOptics(cleared,before)));
  t.prove('A release always leaves no progress, framing, points or wheel controls behind',
    and(eq(cleared.amount,z),eq(cleared.model,0),eq(cleared.frame,0),eq(cleared.wheel,0)));
  t.prove('A release closes a framed view and keeps the request of a view without a framing',eq(cleared.open,and(before.open,eq(before.model,0))));
  t.prove('A release keeps the state consistent',consistent(cleared,plainly));
  t.goal('A release before the first usable window leaves the view open and unsettled',
    and(before.open,eq(before.model,0),not(report),cleared.open,not(rests(cleared))),'sat','boundary');
  return t;
}

export function instrumentStep(source){
  const t=new Theory('exc-instrument-step','Progress, release and change report of one instrument frame','QF_LIRA');
  const c=cls(source,instrumentFile,'Instrument'),m=new Model(t,'P'),before=instrumentBefore(t),still=t.bool('reducedMotion');
  t.assume(consistent(before));
  Object.assign(m.effects,wheelEffects(m),opticsEffects(m));
  const fov=t.real('roomLens'),w=t.real('viewWidth'),h=t.real('viewHeight'),dt=t.real('frameTime');
  t.assume(lt(z,w),lt(z,h),le(z,dt));
  const clear=method(c,'clear');
  m.effects['this.clear']=(args,f,pc)=>m.inline(f,source,clear,pc,{fov:m.value(args[0],f)});
  const place=method(c,'place'),ignore=()=>{},wanted={};
  const free=name=>f=>{wanted[name]=m.fresh(name);f.vars[name]=real(wanted[name]);};
  const f=guarded(t,source,place,'Instrument.place',{...instrumentEnv(before),'this.still':flag(still),fov:real(fov),w:real(w),h:real(h),dt:real(dt),result:flag(t.bool('resultBefore'))},
    'unpack absent step advance close ease measure turn bearing radius polar stand gaze shiftX shiftY fit lens view same drop zoom offset changed','826a216c985f8b12ada35dd203c0006a955db2fd5f0c5020ee983a2d7eb9ca74',
    instrumentNote+' '+opticsNote+' The time step is not negative. clear() is executed from its source on the state of the frame. The camera path, the gaze and the values of x, y and lens are arbitrary here; exc-instrument-flight and exc-instrument-framing translate the same statements exactly. They use these contracts: '+easeNote+' Spherical coordinates with the radius and polar angle of a vector and its azimuth, up to whole turns, give that vector back; atan2(sin d, cos d) differs from d by whole turns and lies within half a turn; a lens of 2 atan2(a, b) radians has the half tangent a / b for a positive b. The replay runs the Three.js classes. '+ruleNote,
    m.options(place,{hooks:{ease:ignore,measure:ignore,turn:ignore,bearing:ignore,radius:ignore,polar:ignore,stand:ignore,gaze:ignore,fit:ignore,shiftX:free('x'),shiftY:free('y'),lens:free('lens')}}));
  const after=instrumentOf(f),report=f.get('result'),active=framed(before);
  t.prove('Without a framing a frame changes nothing and reports nothing',
    implies(not(active),and(not(report),sameOptics(after,before),eq(after.open,before.open),...['amount','model','rect','frame','wheel'].map(k=>eq(after[k],before[k])))));
  t.prove('Reduced motion opens or closes a framed view in one frame',implies(and(active,still),eq(after.amount,ite(before.open,u,z))));
  t.prove('A framed view opens or closes at one full way per 0.68 s and stops exactly at the end',
    implies(and(active,not(still)),eq(after.amount,ite(before.open,min(u,add(before.amount,div(dt,'0.68'))),max(z,sub(before.amount,div(dt,'0.68')))))));
  t.prove('The moving mode of the software renderer lasts at least as long as the whole motion of the instrument view',
    implies(and(active,le(steeringTime(source,'demonstrate'),dt)),eq(after.amount,ite(before.open,u,z))));
  t.prove('A frame ends in a release exactly when a framed view reaches zero',
    and(eq(f.did('close'),and(active,eq(after.amount,z))),implies(f.did('close'),and(eq(after.model,0),not(after.open),not(after.enabled),implies(before.enabled,eq(after.lens,fov))))));
  t.prove('Every other framed frame leaves the wanted lens and view offset on the camera',implies(and(active,lt(z,after.amount)),wantedPicture(after,wanted,w,h)));
  t.prove('The projection matrix is computed after the last change of the lens',matched(after));
  t.prove('A frame reports a change exactly when the lens or the view offset differs from before',eq(report,otherPicture(after,before)));
  t.prove('The points survive a frame exactly when the view is not released and its picture is unchanged',
    eq(after.frame,ite(and(active,or(eq(after.amount,z),report)),'0',before.frame)));
  t.prove('Points that survive a frame were made for the same screen, lens and view offset',
    implies(ne(after.frame,0),and(before.enabled,eq(before.lens,wanted.lens),eq(before.offsetX,wanted.x),eq(before.offsetY,wanted.y),eq(before.width,w),eq(before.height,h))));
  t.prove('Points survive a frame only while the same framing stays fully open, where the camera always stands at the same place',
    implies(ne(after.frame,0),and(after.open,eq(before.amount,u),eq(after.amount,u),eq(after.model,before.model),eq(after.rect,before.rect),same(after.center,before.center),same(after.to,before.to))));
  t.prove('A frame keeps the state consistent',consistent(after));
  const settled=method(c,'settled');
  source.review('Instrument settled',[settled],'dc9c7082993cf9596cd37d688e7aafdece23c413833ec89e5111b1070200647d',[returned(settled)]);
  source.account(t,settled,'Instrument.settled','body',{notes:'The returned comparison is translated for every state. It is compared with one execution of place() on the same state.'});
  t.prove('A framed view is settled exactly when a time step cannot change its progress',
    implies(and(active,or(still,lt(z,dt))),eq(m.value(returned(settled),{vars:instrumentEnv(before)}).code,eq(after.amount,before.amount))));
  t.goal('A frame of zero duration right after a request releases the instrument view again',
    and(active,before.open,eq(before.amount,z),not(still),eq(dt,z),not(after.open),eq(after.model,0)),'sat','boundary');
  t.cover('A frame that only moves the window sideways reports a change',and(active,eq(after.lens,before.lens),report,lt(z,after.amount),before.enabled));
  return t;
}

export function instrumentFlight(source){
  const t=new Theory('exc-instrument-flight','Camera path and gaze between the room and an exhibit','QF_NRA');
  const place=method(cls(source,instrumentFile,'Instrument'),'place'),m=new Model(t,'F');
  const progress=t.real('progress'),aim=triple(t,'aim'),eye=triple(t,'eye'),stand=triple(t,'cameraBefore'),gaze=triple(t,'gazeBefore');
  const target={radius:t.real('targetRadius'),phi:t.real('targetPolar'),theta:t.real('targetAzimuth'),at:aim.map((v,i)=>sub(eye[i],v))},known=[target];
  t.assume(lt(z,progress),le(progress,u),lt(z,target.radius));
  m.effects['this.from.setFromVector3']=(args,f,pc)=>{
    const row={radius:m.fresh('Radius'),phi:m.fresh('Polar'),theta:m.fresh('Azimuth'),at:m.vector(args[0],f,pc).value};
    t.assume(le(z,row.radius));
    known.push(row);
    for(const k of ['radius','phi','theta'])f.set('this.from.'+k,real(row[k]),pc);
  };
  m.methods.setFromSpherical=(args,old,f)=>{
    const name=m.key(args[0].getText()),[radius,phi,theta]=['radius','phi','theta'].map(k=>f.vars[name+'.'+k]?.code??m.unknown(k).code),p=axes.map(()=>m.fresh('Point'));
    for(const row of known)t.assume(implies(and(eq(radius,row.radius),eq(phi,row.phi),or(eq(theta,row.theta),...(m.turn?[eq(theta,add(row.theta,m.turn.whole))]:[]))),same(p,row.at)));
    return p;
  };
  const spherical=(name,row)=>Object.fromEntries(['radius','phi','theta'].map(k=>[name+'.'+k,real(row?row[k]:t.real('old'+k))]));
  const f=m.run(source,place,'Instrument.place path',{'this.amount':real(progress),...vectorState('this.center',aim),...vectorState('this.point',triple(t,'pointBefore')),
    ...vectorState('this.camera.position',stand),...vectorState('look',gaze),...spherical('this.to',target),...spherical('this.from')},
    [place.body.statements[0],...between2(place,'k','x')]);
  const start=known[1]??{radius:m.fresh('Radius'),phi:m.fresh('Polar'),theta:m.fresh('Azimuth')},whole=m.turn?.whole??m.fresh('WholeTurns');
  const {at:eased,value:k}=easing(m),radius=f.get('this.from.radius'),polar=f.get('this.from.phi'),azimuth=f.get('this.from.theta'),look=at(f,'look'),turn=m.turn?.value??m.fresh('Turn');
  const rest=sub(u,k),nearer=sub(target.radius,start.radius),farther=sub(start.radius,target.radius);
  m.sign([k,sub(pi,turn)],[k,add(pi,turn)],[k,nearer],[k,farther],[rest,nearer],[rest,farther]);
  t.prove('At full progress the camera stands at the instrument position of the exhibit and looks at its centre, from any start',
    implies(eq(progress,u),and(same(at(f,'this.camera.position'),eye),same(look,aim))));
  t.prove('Distance, polar angle and gaze have covered the eased share of their way',
    and(eq(eased,progress),eq(sub(radius,start.radius),share(k,start.radius,target.radius)),eq(sub(polar,start.phi),share(k,start.phi,target.phi)),...axes.map((c,i)=>eq(sub(look[i],gaze[i]),share(k,gaze[i],aim[i])))));
  t.prove('The camera turns by at most half a turn, in step with the eased progress',between(sub(azimuth,start.theta),neg(mul(pi,k)),mul(pi,k)));
  t.prove('The camera covers the eased share of the shorter turn to the bearing of the instrument position',
    and(eq(sub(azimuth,start.theta),mul(k,turn)),eq(add(start.theta,turn),add(target.theta,whole)),between(turn,neg(pi),pi)));
  t.prove('The camera keeps a distance between those at both ends of its path',between(radius,min(start.radius,target.radius),max(start.radius,target.radius)));
  t.cover('A turn that passes the back of the exhibit',and(lt(pi,sub(target.theta,start.theta)),lt(sub(azimuth,start.theta),z)));
  return t;
}

export function instrumentFraming(source){
  const t=new Theory('exc-instrument-framing','Window centre, scale and annotation pixels of the instrument view','QF_NRA');
  const c=cls(source,instrumentFile,'Instrument'),place=method(c,'place'),m=new Model(t,'W');
  const progress=t.real('progress'),fov=t.real('roomLens'),w=t.real('viewWidth'),h=t.real('viewHeight'),radius=t.real('targetRadius');
  const [left,top,width,height]=['Left','Top','Width','Height'].map(k=>t.real('window'+k)),[wide,tall]=['Wide','Tall'].map(k=>t.real('span'+k));
  t.assume(lt(z,progress),le(progress,u),lt(z,w),lt(z,h),lt(z,radius),le(u,width),le(u,height),lt(z,wide),lt(z,tall));
  const f=m.run(source,place,'Instrument.place framing',{'this.model':num(1),'this.rect':num(1),'this.amount':real(progress),fov:real(fov),w:real(w),h:real(h),'this.to.radius':real(radius),
    'rect.left':real(left),'rect.top':real(top),'rect.width':real(width),'rect.height':real(height),'rect.right':real(t.real('windowRight')),'rect.bottom':real(t.real('windowBottom')),
    'model.span[0]':real(wide),'model.span[1]':real(tall)},
    [place.body.statements[0],declared(place,'k'),...between2(place,'x','v')]);
  const x=f.get('x'),y=f.get('y'),{at:eased,value:k}=easing(m),lens=f.get('lens'),goal=m.lenses[0]??{value:m.fresh('Lens'),half:m.fresh('HalfTangent')};
  const middle=[add(left,half(width)),add(top,half(height))];
  t.prove('The view shifts by the eased share of the way from the middle of the screen to the middle of the window',
    and(eq(eased,progress),eq(x,mul(k,sub(half(w),middle[0]))),eq(y,mul(k,sub(half(h),middle[1])))));
  t.prove('The lens covers the eased share of the way from the room lens to the lens for the window',eq(sub(lens,fov),share(k,fov,goal.value)));
  const metres=t.real('metresPerPixel');
  t.assume(eq(mul(metres,h),mul(mul('2.0',radius),goal.half)));
  const [across,down]=[...m.quotients.values(),m.fresh('Quotient'),m.fresh('Quotient')];
  m.positive([sub(metres,across),h],[sub(across,metres),h],[sub(metres,down),h],[sub(down,metres),h]);
  m.scaled([metres,across,width],[metres,down,height]);
  m.sign([sub(metres,across),width],[sub(metres,down),height]);
  t.prove('The window shows at least the whole span of the exhibit in both directions',and(le(wide,mul(metres,width)),le(tall,mul(metres,height))));
  t.prove('The span of the exhibit fills the window in one direction',or(eq(mul(metres,width),wide),eq(mul(metres,height),tall)));

  const mark=one(method(c,'read'),ts.isArrowFunction,'annotation callback'),[project,point]=mark.body.statements;
  const source3=triple(t,'mark'),ndc=triple(t,'projected');
  let projected;
  m.arrays={mark:source3};
  m.methods.project=(args,old)=>{projected=m.key(args[0].getText())==='this.camera'?old:old.map(()=>m.fresh('Unmodelled'));return ndc;};
  let pixel;
  m.literals.result=(node,g)=>{pixel=['x','y'].map(k=>m.number(effectValue(node,k),g));};
  assert(ts.isVariableStatement(project)&&ts.isReturnStatement(point));
  const g=m.run(source,mark,'Instrument annotation',{w:real(w),h:real(h),...vectorState('this.point',triple(t,'pointBefore'))},[project]);
  m.perform(g,point.expression,'true');
  source.review('Instrument annotation',[mark],'2809f80dca383566d5d1a3f94cd9728bb8fd7327910069f57c7847ab7c52c851',[project.declarationList.declarations[0].initializer,effectValue(point.expression,'x'),effectValue(point.expression,'y')]);
  source.account(t,mark,'Instrument annotation','body',{notes:'Translated for an arbitrary mark. Vector3.project(camera) gives normalized device coordinates for the current projection and pose of the camera, -1 to 1 from left to right and from bottom to top. setViewOffset(w, h, x, y, w, h) moves the picture x pixels to the left and y pixels up, so a point on the axis of the camera has the device coordinates -2x / w and 2y / h; the replay measures the centre of every model with Three.js. '+ruleNote+' '+own});
  t.prove('An annotation is the projection of its own mark, measured in pixels from the top left corner of the screen',
    and(same(projected??ndc.map(()=>m.fresh('Unmodelled')),source3),eq(mul('2.0',pixel[0]),add(mul(w,ndc[0]),w)),eq(mul('2.0',pixel[1]),sub(h,mul(h,ndc[1])))));
  t.prove('A mark on the axis of the camera lands on the middle of the window at full progress',
    implies(and(eq(progress,u),eq(mul(ndc[0],w),neg(mul('2.0',x))),eq(mul(ndc[1],h),mul('2.0',y))),and(eq(pixel[0],middle[0]),eq(pixel[1],middle[1]))));
  t.cover('An exhibit that is limited by the width of a tall window',and(lt(mul('2.0',width),height),eq(mul(metres,width),wide)));
  return t;
}

export function instrumentRead(source){
  const t=new Theory('exc-instrument-read','When the annotations of an exhibit are given and kept','QF_LIRA');
  const c=cls(source,instrumentFile,'Instrument'),m=new Model(t,'R'),before=instrumentBefore(t),filled=t.int('newPoints'),w=t.real('viewWidth'),h=t.real('viewHeight');
  t.assume(consistent(before),lt('0',filled),ne(filled,before.frame));
  m.calls['this.model.marks.map']=()=>num(filled);
  const read=method(c,'read');
  const f=guarded(t,source,read,'Instrument.read',{...instrumentEnv(before),w:real(w),h:real(h),result:num(t.int('resultBefore'))},
    'hidden fill given','b76b5ab22cc826298015f753e24c40875c2c97462e8a21c6f1ca32d31e973769',instrumentNote+' marks.map(...) gives a new array with one entry per mark; exc-instrument-framing proves its callback.',m.options(read));
  const after=instrumentOf(f),result=f.get('result'),visible=and(before.open,ne(before.model,0),eq(before.amount,u));
  t.prove('Annotations are given exactly while a framed view is fully open',eq(ne(result,0),visible));
  t.prove('The kept array is given again and a new one is made only when there is none',implies(visible,eq(result,ite(ne(before.frame,0),before.frame,filled))));
  t.prove('The given array is kept for the next reading and a hidden view keeps nothing new',eq(after.frame,ite(visible,result,before.frame)));
  t.prove('A reading keeps the state consistent',consistent(after));
  t.goal('A reading for another screen before the next frame gives the points of the last frame',
    and(visible,before.enabled,lt(z,w),lt(z,h),lt(z,before.width),ne(w,before.width),ne(before.frame,0),eq(result,before.frame)),'sat','boundary');
  return t;
}

const answered=(t,r,claims)=>{for(const [key,name] of Object.entries(claims))t.prove(name,holds(r[key]===true));};
export function instrumentReplays(source){
  const t=new Theory('exc-instrument-replay','The instrument view executed with Three.js on the four exhibit models');
  const tests=roomTest(source,instrumentFile),r=instrumentReplay(source);
  t.prove('Every test of the instrument view passes',holds(tests.tests>0&&!tests.failed.length));
  answered(t,r,{
    path:'Every executed frame leaves the camera, its gaze, lens and view offset where an independent formula puts them',
    stands:'The executed camera stands at the instrument position of each model and looks at its centre',
    centred:'The centre of each model lands on the middle of every replayed window',
    spans:'The span of each model fits every replayed window and fills it in one direction',
    annotated:'Every annotation lands where an independent perspective formula puts its mark',
    turns:'The executed camera turns the shorter way from every replayed bearing with even distance and height angle',
    report:'Executed frames report a change exactly when the lens or view offset of the camera changes',
    settles:'Executed views are settled exactly when their progress has reached its end with a framing',
    current:'Every executed reading after a frame shows the marks of the current model through the camera of that frame',
    identity:'Executed readings keep their array exactly until a request, a release or a reported change',
    repeats:'A repeated frame changes nothing and keeps the annotations',
    wheel:'The wheel controls of the camera are those of the last requested model',
    restores:'Executed releases report and undo exactly the view offset and lens of a framed view',
    waits:'A window under one pixel leaves a new view unsettled for every replayed frame until a usable window or a closing request',
    clean:'A used instrument view and a new one show the next exhibit alike from the first frame',
    together:'On the one camera of the station only the requested view acts, and releasing both restores the room lens',
  });
  t.facts={tests:tests.tests,checks:tests.checks,...r.counts};
  source.record('Instrument replay',[cls(source,instrumentFile,'Instrument')]);
  return t;
}

function clockBefore(t){
  const s={opened:t.bool('openedBefore'),...Object.fromEntries(['amount','at','goal','start','time'].map(k=>[k,t.real(k+'Before')])),frame:t.int('frameBefore'),...opticsBefore(t)};
  t.assume(le('0',s.frame));
  return s;
}
const clockKeys=['amount','at','goal','start','time'];
const clockEnv=s=>({'this.opened':flag(s.opened),...Object.fromEntries(clockKeys.map(k=>['this.'+k,real(s[k])])),'this.frame':num(s.frame),...opticsState(s)});
const clockOf=f=>({opened:f.get('this.opened'),...Object.fromEntries(clockKeys.map(k=>[k,f.get('this.'+k)])),frame:f.get('this.frame'),...opticsOf(f)});
const steady=(s,when=implies)=>and(...clockKeys.map(k=>between(s[k],z,u)),when(ne(s.frame,0),and(s.opened,eq(s.amount,u))));
const kept=(a,b,keys)=>and(...keys.map(k=>eq(a[k],b[k])));
const clockNote='The bracket record is an integer identity; 0 stands for null. '+own;

export function clockState(source){
  const t=new Theory('exc-clock-state','Requests, preparation and release of the clock demonstration','QF_LIRA');
  const c=cls(source,occlusionFile,'Observation'),m=new Model(t,'S'),before=clockBefore(t),still=t.bool('reducedMotion');
  t.assume(steady(before));
  Object.assign(m.effects,opticsEffects(m));
  m.calls['Number.isFinite']=(args,read,f)=>flag(f.vars[m.key(args[0]?.getText()??'')]?.finite??m.unknown('finite','Bool').code);

  pinModules(source,occlusionFile,'Imports and exports of the clock view','7b82c509642afb6e482f37a88557b0019abedb9b91fb67053ae7b120725bbc6d');
  const M=cameraModules(source),camera={view:null},setting={},a=new M.Observation(camera,setting),b=new M.Observation(camera,setting);
  t.prove('A new clock view keeps its camera and motion setting and starts closed at the first view, without a bracket or a motion',
    holds(a.camera===camera&&a.still===setting&&a.opened===false&&a.amount===0&&a.at===0&&a.goal===0&&a.start===0&&a.time===1&&a.frame===null
      &&Object.keys(a).sort().join()==='amount,at,camera,eye,frame,goal,opened,point,start,still,time'));
  t.prove('Each clock view has working vectors of its own',holds(a.point!==b.point&&a.eye!==b.eye&&a.point!==a.eye&&zeroVector(a.point)&&zeroVector(a.eye)));
  t.prove('The state of a new clock view is consistent',
    steady({...Object.fromEntries(clockKeys.map(k=>[k,exact(a[k])])),frame:a.frame?'1':'0',opened:holds(a.opened)},plainly));
  source.account(t,ctor(c),'Observation.constructor','body',{notes:'Executed once with opaque sentinels for the camera and the motion setting. The body is empty: the field initializers have no input and the two parameters are only stored, so the result holds for every argument.'});

  const set=method(c,'set'),absent=t.bool('valueIsNull'),finite=t.bool('valueIsFinite'),value=t.real('givenValue'),animate=t.bool('askedToAnimate');
  t.assume(implies(absent,not(finite)));
  const s=guarded(t,source,set,'Observation.set',{...clockEnv(before),'this.still':flag(still),value:{...real(value),absent,finite},animate:flag(animate)},
    'close drop goal start time open','420f63b02b22345dd369f72928e214ff9f6079dbaafc473e3699ab48b4367f84',clockNote+' The value is null, a finite number, or another number (NaN or an infinity), for which Number.isFinite is false; null is not finite.',m.options(set));
  const asked=clockOf(s);
  t.prove('A null request closes the view, drops the bracket and keeps the rest',implies(absent,and(not(asked.opened),eq(asked.frame,0),kept(asked,before,clockKeys))));
  t.prove('A value that is not finite changes nothing',implies(and(not(absent),not(finite)),and(eq(asked.opened,before.opened),kept(asked,before,[...clockKeys,'frame']))));
  t.prove('A finite value opens the view toward that value within 0 and 1, from the present view',
    implies(finite,and(asked.opened,eq(asked.goal,max(z,min(u,value))),eq(asked.start,before.at),kept(asked,before,['amount','at','frame']))));
  t.prove('A finite value is approached in steps exactly when an open view is asked to and motion is allowed, and otherwise at once',
    implies(finite,eq(asked.time,ite(and(before.opened,animate,not(still)),z,u))));
  t.prove('A request leaves the picture of the clock view alone until the next frame',sameOptics(asked,before));
  t.prove('A clock request keeps the state consistent',steady(asked,plainly));

  const prime=method(c,'prime');
  m.effects['this.set']=(args,f,pc)=>{
    const v=args[0]?m.value(args[0],f):m.unknown('value'),initial=set.parameters[1]?.initializer;
    m.inline(f,source,set,pc,{value:{...v,absent:'false',finite:'true'},animate:args[1]?m.value(args[1],f):initial?m.value(initial,f):flag('false')});
  };
  const p=guarded(t,source,prime,'Observation.prime',{...clockEnv(before),'this.still':flag(still)},'request open','3cf853f43dfe877fac590f9613c679c70094cb43a13a71fb8747d7d170cbbf54',
    clockNote+' set() is executed from its source on the state of the view, with its default second argument.',m.options(prime));
  const ready=clockOf(p);
  t.prove('Preparation gives a fully open view that shows the first view at once',and(ready.opened,eq(ready.amount,u),eq(ready.goal,z),eq(ready.time,u)));
  t.prove('Preparation leaves the picture of the clock view alone and keeps the state consistent',and(sameOptics(ready,before),steady(ready,plainly)));

  const clear=method(c,'clear'),fov=t.real('roomLens');
  const e=guarded(t,source,clear,'Observation.clear',{...clockEnv(before),fov:real(fov),result:flag(t.bool('resultBefore'))},'close reset drop plain lens unshift changed','32a682bbbcb6753f49b24b90b1a871b9549e9305f2fc20790cc0840c2cabca72',
    clockNote+' '+opticsNote,m.options(clear));
  const cleared=clockOf(e),report=e.get('result');
  t.prove('A release closes the clock view and leaves no progress or bracket behind',and(not(cleared.opened),eq(cleared.amount,z),eq(cleared.frame,0)));
  t.prove('A release reports a change exactly when the camera had a view offset, and then puts the room lens back and ends the offset',
    and(eq(report,before.enabled),implies(report,and(eq(cleared.lens,fov),not(cleared.enabled),matched(cleared))),implies(not(report),sameOptics(cleared,before))));
  t.prove('A release keeps the state of the clock view consistent',steady(cleared,plainly));
  return t;
}

export function clockStep(source){
  const t=new Theory('exc-clock-step','Progress, slider, release and change report of one clock frame','QF_NIRA');
  const c=cls(source,occlusionFile,'Observation'),m=new Model(t,'P'),before=clockBefore(t),still=t.bool('reducedMotion');
  t.assume(steady(before));
  Object.assign(m.effects,opticsEffects(m));
  const fov=t.real('roomLens'),w=t.real('viewWidth'),h=t.real('viewHeight'),dt=t.real('frameTime');
  t.assume(lt(z,w),lt(z,h),le(z,dt));
  const clear=method(c,'clear');
  m.effects['this.clear']=(args,f,pc)=>m.inline(f,source,clear,pc,{fov:m.value(args[0],f)});
  const place=method(c,'place'),ignore=()=>{},wanted={};
  const free=name=>f=>{wanted[name]=m.fresh(name);f.vars[name]=real(wanted[name]);};
  const f=guarded(t,source,place,'Observation.place',{...clockEnv(before),'this.still':flag(still),fov:real(fov),w:real(w),h:real(h),dt:real(dt),result:flag(t.bool('resultBefore'))},
    'idle step advance close ease time slide stale arrive camera lift fly rise gaze side shiftX shiftY lens view same drop zoom offset changed','6fcb2a089ab8b3000275d0d5e8553524c059a7b111d4dd3417a5a2008f9026c9',
    clockNote+' '+opticsNote+' '+easeNote+' The time step is not negative. clear() is executed from its source on the state of the frame. The camera path, the gaze and the values of x, y and lens are arbitrary here; exc-clock-path, exc-clock-lift and exc-clock-framing translate the same statements exactly. clockEye and clockFov of clock-view.ts give arbitrary values there; the replay runs the shipped functions. '+ruleNote,
    m.options(place,{hooks:{ease:ignore,lift:ignore,fly:ignore,rise:ignore,gaze:ignore,side:ignore,shiftX:free('x'),shiftY:free('y'),lens:free('lens')}}));
  const after=clockOf(f),report=f.get('result'),active=or(before.opened,lt(z,before.amount)),on=and(active,lt(z,after.amount));
  const {at:moved,value:covered}=easing(m),left=sub(u,covered),onward=sub(before.goal,before.start);
  m.sign([covered,onward],[covered,neg(onward)],[left,onward],[left,neg(onward)]);
  m.scaled([covered,z,before.start],[covered,z,before.goal],[covered,u,before.start],[covered,u,before.goal]);
  t.prove('A closed clock view at rest changes nothing and reports nothing',
    implies(not(active),and(not(report),sameOptics(after,before),eq(after.opened,before.opened),kept(after,before,[...clockKeys,'frame']))));
  t.prove('Reduced motion opens or closes the clock view in one frame',implies(and(active,still),eq(after.amount,ite(before.opened,u,z))));
  t.prove('The clock view opens or closes at one full way per 0.56 s and stops exactly at the end',
    implies(and(active,not(still)),eq(after.amount,ite(before.opened,min(u,add(before.amount,div(dt,'0.56'))),max(z,sub(before.amount,div(dt,'0.56')))))));
  t.prove('A frame ends in a release exactly when the clock view reaches zero',
    and(eq(f.did('close'),and(active,eq(after.amount,z))),implies(f.did('close'),and(not(after.opened),not(after.enabled),implies(before.enabled,eq(after.lens,fov))))));
  t.prove('The motion of the slider takes 1.16 s and stops exactly at the end',implies(on,eq(after.time,min(u,add(before.time,div(dt,'1.16'))))));
  t.prove('The slider has covered the eased share of its way from start to goal',implies(on,and(eq(moved,after.time),eq(sub(after.at,before.start),mul(covered,onward)))));
  t.prove('The slider stays between its start and its goal, begins at the start and ends at the goal',
    implies(on,and(between(after.at,min(before.start,before.goal),max(before.start,before.goal)),implies(eq(after.time,z),eq(after.at,before.start)),implies(eq(after.time,u),eq(after.at,before.goal)))));
  t.prove('A request that jumps shows its own value in the next frame, whatever was shown before',implies(and(on,eq(before.time,u)),eq(after.at,before.goal)));
  t.prove('A prepared view shows the first view fully open in its next frame, even without a time step',
    implies(and(before.opened,eq(before.amount,u),eq(before.goal,z),eq(before.time,u)),and(after.opened,eq(after.amount,u),eq(after.at,z))));
  t.prove('The moving mode of the software renderer lasts at least as long as an animated move of the clock view',
    implies(and(on,le(steeringTime(source,'observeClock',n=>ts.isConditionalExpression(n)?n.whenTrue:n),dt)),eq(after.at,before.goal)));
  t.prove('Every frame of an open or closing clock view leaves the wanted lens and view offset on the camera',implies(on,wantedPicture(after,wanted,w,h)));
  t.prove('The projection matrix of the clock view is computed after the last change of the lens',matched(after));
  t.prove('A clock frame reports a change exactly when the lens or the view offset differs from before',eq(report,otherPicture(after,before)));
  t.prove('The bracket survives a frame exactly when the view is not released and the slider and the picture are unchanged',
    eq(after.frame,ite(and(active,or(eq(after.amount,z),report,ne(after.at,before.at))),'0',before.frame)));
  t.prove('A bracket that survives a frame was made for the same slider position, screen, lens and view offset',
    implies(ne(after.frame,0),and(eq(before.at,after.at),before.enabled,eq(before.lens,wanted.lens),eq(before.offsetX,wanted.x),eq(before.offsetY,wanted.y),eq(before.width,w),eq(before.height,h))));
  t.prove('A bracket survives a frame only while the clock view stays fully open, where the camera stands at the view of its slider position',
    implies(ne(after.frame,0),and(after.opened,eq(before.amount,u),eq(after.amount,u))));
  t.prove('A clock frame keeps the state consistent',steady(after));
  const settled=method(c,'settled');
  source.review('Observation settled',[settled],'dc9c7082993cf9596cd37d688e7aafdece23c413833ec89e5111b1070200647d',[returned(settled)]);
  source.account(t,settled,'Observation.settled','body',{notes:'The returned comparison is translated for every state. It is compared with one execution of place() on the same state.'});
  t.prove('The clock view is settled exactly when a frame of 1.16 s would change neither its progress nor its slider',
    implies(le('1.16',dt),eq(m.value(returned(settled),{vars:clockEnv(before)}).code,and(eq(after.amount,before.amount),eq(after.at,before.at)))));
  t.goal('A frame of zero duration right after a request closes the clock view again',
    and(before.opened,eq(before.amount,z),not(still),eq(dt,z),not(after.opened)),'sat','boundary');
  t.cover('A clock view that opens after an ordinary request is still opening when its moving mode ends',
    and(before.opened,eq(before.amount,z),not(still),eq(dt,steeringTime(source,'observeClock',n=>ts.isConditionalExpression(n)?n.whenFalse:n)),lt(z,after.amount),lt(after.amount,u)));
  t.cover('A frame that moves only the slider',and(on,ne(after.at,before.at),not(report),lt(before.time,u)));
  return t;
}

export function clockPath(source){
  const t=new Theory('exc-clock-path','Camera path, extra height and gaze of the clock demonstration','QF_NRA');
  const place=method(cls(source,occlusionFile,'Observation'),'place'),m=new Model(t,'F');
  const progress=t.real('progress'),slider=t.real('slider'),stand=triple(t,'cameraBefore'),gaze=triple(t,'gazeBefore'),clock=triple(t,'clockCentre'),eye=triple(t,'shippedEye');
  t.assume(lt(z,progress),le(progress,u),between(slider,z,u));
  let asked;
  m.arrays.clockEye=x=>{asked=x;return eye;};
  const list=between2(place,'camera','side');
  const f=m.run(source,place,'Observation.place path',{'this.amount':real(progress),t:real(slider),...vectorState('this.eye',triple(t,'eyeBefore')),...vectorState('center',clock),
    ...vectorState('this.camera.position',stand),...vectorState('look',gaze)},[declared(place,'k'),...list]);
  const {at:eased,value:k}=easing(m),position=at(f,'this.camera.position'),look=at(f,'look'),missing=max(z,sub('1.78',stand[1]));
  const straight=axes.map((c,i)=>add(stand[i],share(k,stand[i],eye[i]))),extra=sub(position[1],straight[1]);
  t.prove('At full progress the camera stands exactly at the shipped view of the slider and looks at the clock, from any start',
    implies(eq(progress,u),and(eq(asked??m.fresh('Unmodelled'),slider),same(position,eye),same(look,clock))));
  t.prove('Sideways the camera and its gaze follow the straight way in step with the eased progress',
    and(eq(eased,progress),eq(position[0],straight[0]),eq(position[2],straight[2]),...axes.map((c,i)=>eq(sub(look[i],gaze[i]),share(k,gaze[i],clock[i])))));
  t.prove('The extra height is the height missing to 1.78 m times 4k(1 - k)',eq(extra,m.times(mul(mul('4.0',k),sub(u,k)),missing)));
  t.prove('A camera that starts at 1.78 m or higher stays on the straight way',implies(le('1.78',stand[1]),eq(extra,z)));
  t.prove('Halfway the camera is above the straight way by the whole missing height',implies(eq(k,'0.5'),eq(extra,missing)));
  t.cover('A lower camera rises above the straight way',and(lt(stand[1],'1.0'),lt(z,extra)));
  return t;
}
export function clockLift(source){
  const t=new Theory('exc-clock-lift','The clock camera never dips below its straight way','QF_NRA');
  const place=method(cls(source,occlusionFile,'Observation'),'place'),m=new Model(t,'L'),progress=t.real('progress'),height=t.real('heightBefore');
  t.assume(lt(z,progress),le(progress,u));
  const rise=between2(place,'lift','side').find(n=>ts.isExpressionStatement(n)&&ts.isBinaryExpression(n.expression));
  const f=m.run(source,place,'Observation.place lift',{'this.amount':real(progress),'this.camera.position.y':real(height)},[declared(place,'k'),declared(place,'camera'),declared(place,'lift'),...(rise?[rise]:[])]);
  const {value:k}=easing(m),gain=sub(f.get('this.camera.position.y'),height),gap=sub('1.78',height),middle=sub(k,'0.5');
  m.sign([k,sub(u,k)],[mul(k,sub(u,k)),gap],[middle,middle],[neg(middle),neg(middle)],[mul(middle,middle),gap]);
  m.scaled([k,z,gap],[k,z,mul(k,gap)],[k,u,mul(k,gap)]);
  t.prove('The extra height is never negative',le(z,gain));
  t.prove('The extra height is never more than the missing height',le(gain,max(z,gap)));
  t.prove('The extra height is zero at both ends of the way',implies(or(eq(k,z),eq(k,u)),eq(gain,z)));
  return t;
}

function mediaTest(text,w,h){
  return and(...text.split(' and ').map(part=>{
    const [,name,value]=/^\(([a-z-]+): ([0-9/]+)(?:px)?\)$/.exec(part);
    if(name==='min-aspect-ratio'){const [a,b]=value.split('/').map(n=>exact(Number(n)));return le(mul(a,h),mul(b,w));}
    const number=exact(Number(value)),rules={'max-height':le(h,number),'min-width':le(number,w),'max-width':le(w,number)};
    assert(Object.hasOwn(rules,name),'Unmodelled media feature '+name);
    return rules[name];
  }));
}
export function clockFraming(source){
  const t=new Theory('exc-clock-framing','Screen shape, shift and lens of the clock demonstration','QF_NRA');
  const place=method(cls(source,occlusionFile,'Observation'),'place'),m=new Model(t,'W');
  const progress=t.real('progress'),fov=t.real('roomLens'),w=t.real('viewWidth'),h=t.real('viewHeight');
  t.assume(lt(z,progress),le(progress,u),lt(z,w),lt(z,h));
  let aspect;
  const shipped=t.real('clockLens');
  m.calls.clockFov=(args,read)=>{aspect=read(args[0]).code;return real(shipped);};
  const f=m.run(source,place,'Observation.place framing',{'this.amount':real(progress),fov:real(fov),w:real(w),h:real(h)},[declared(place,'k'),...between2(place,'side','v')]);
  const {at:eased,value:k}=easing(m),side=f.vars.side.sort==='Bool'?f.get('side'):ne(f.get('side'),z),x=f.get('x'),y=f.get('y');
  const rules=mediaRules(source.read(clockStyles)).filter(r=>/^ {2}#clock-test section \{/m.test(r.body));
  const beside=rules.filter(r=>/#clock-test section \{[^}]*margin: auto max\(8px, [^}]* auto 0;/.test(r.body)),below=rules.filter(r=>/#clock-test section \{[^}]*margin: 0; width: 100%;/.test(r.body));
  assert(beside.length===1&&below.length===1,'Expected one layout beside the picture and one across the bottom');
  t.prove('The picture moves sideways exactly on the screens where the style sheet puts the controls beside it',eq(side,mediaTest(beside[0].conditions,w,h)));
  t.prove('Beside the controls the picture moves left by 20.5 % of the width, at most 178 px, in step with the eased progress',
    implies(side,and(eq(x,m.times(k,min(mul('0.205',w),'178.0'))),eq(y,z))));
  const narrow=/^\(max-width: (\d+)px\)$/.exec(below[0].conditions)[1];
  t.prove('Above the controls the picture moves up by 14.8 % of the height, at most 104 px where the controls span the screen and 78 px on wider screens',
    implies(not(side),and(eq(x,z),implies(le(w,exact(Number(narrow))),eq(y,m.times(k,min('104.0',mul('0.148',h))))),implies(le(exact(Number(narrow)+1),w),eq(y,m.times(k,min('78.0',mul('0.148',h))))))));
  t.prove('The lens covers the eased share of the way from the room lens to the clock lens for the shape of the screen',
    and(eq(eased,progress),eq(sub(f.get('lens'),fov),share(k,fov,shipped)),eq(mul(aspect??m.fresh('Unmodelled'),h),w)));
  t.cover('A low wide screen',and(side,lt('178.0',mul('0.205',w))));
  t.cover('A narrow screen above the controls',and(not(side),lt(w,'400.0'),lt('104.0',mul('0.148',h))));
  return t;
}

export function clockRead(source){
  const t=new Theory('exc-clock-read','The bracket around the clock and when it is given and kept','QF_NIRA');
  const c=cls(source,occlusionFile,'Observation'),m=new Model(t,'R'),before=clockBefore(t),filled=t.int('newBracket');
  const w=t.real('viewWidth'),h=t.real('viewHeight'),limit=t.real('infinity'),corners=[...Array(8)].map((_,i)=>triple(t,'corner'+i)),views=corners.map((_,i)=>triple(t,'projected'+i));
  t.assume(steady(before),lt('0',filled),ne(filled,before.frame),lt(z,w),lt(z,h));
  const pixels=views.map(v=>[half(mul(w,add(v[0],u))),half(mul(h,sub(u,v[1])))]);
  t.assume(...pixels.flat().map(p=>and(lt(neg(limit),p),lt(p,limit))));
  const shown=t.real('shownPercent');
  let measured,index=0,record={};
  const projected=[];
  m.calls.visibility=(args,read)=>{measured=read(args[0]).code;return real(shown);};
  m.methods.project=(args,old)=>{projected.push([index,m.key(args[0].getText())==='this.camera'?old:old.map(()=>m.fresh('Unmodelled'))]);return views[index];};
  const shape=returned(fn(source.tree(pickingFile),'toRect')),names=fn(source.tree(pickingFile),'toRect').parameters.map(p=>p.name.getText());
  m.literals['this.frame']=(node,f)=>{
    const call=effectValue(node,'rect'),args=ts.isCallExpression(call)&&call.expression.getText()==='toRect'?[...call.arguments].map(n=>m.value(n,f)):names.map(()=>m.unknown('rect'));
    const vars=Object.fromEntries(names.map((k,i)=>[k,args[i]]));
    record={at:m.number(effectValue(node,'at'),f),percent:m.number(effectValue(node,'percent'),f),
      ...Object.fromEntries(['left','top','right','bottom','width','height'].map(k=>[k,m.value(effectValue(shape,k),{vars}).code]))};
    return num(filled);
  };
  const read=method(c,'read');
  const f=guarded(t,source,read,'Observation.read',{...clockEnv(before),w:real(w),h:real(h),Infinity:real(limit),...vectorState('this.point',triple(t,'pointBefore')),result:num(t.int('resultBefore'))},
    'hidden kept bounds corners fill given','0c7af16e31e70abe66bcedce1c71383bf34ba993321fdb269c526cea0e9b3ddd',
    clockNote+' The loop is unrolled over the eight corners of the module constant. Vector3.project(camera) gives normalized device coordinates for the current projection and pose of the camera. Infinity is a number beyond every projected corner. toRect is translated from picking.ts. visibility() of clock-view.ts gives an arbitrary number; the replay runs the shipped function.',
    m.options(read,{hooks:{corners:(f,n,pc)=>{
      assert(ts.isForOfStatement(n)&&ts.isBlock(n.statement)&&n.expression.getText()==='corners');
      const name=n.initializer.declarations[0].name.getText();
      for(const s of all(n.statement,ts.isStatement)){
        f.seen.add(s);
        if(!ts.isBlock(s))f.ledger.push({line:lineOf(s),kind:ts.isVariableStatement(s)?'VariableStatement':ts.SyntaxKind[s.kind],pc});
      }
      corners.forEach((corner,i)=>{
        index=i;
        Object.assign(f.vars,vectorState(name,corner));
        for(const s of n.statement.statements)m.perform(f,s,pc);
      });
    }}}));
  const after=clockOf(f),result=f.get('result'),visible=and(before.opened,eq(before.amount,u)),fresh=and(visible,eq(before.frame,0));
  t.prove('The bracket is given exactly while the clock view is fully open',eq(ne(result,0),visible));
  t.prove('The kept bracket is given again and a new one is made only when there is none',implies(visible,eq(result,ite(ne(before.frame,0),before.frame,filled))));
  t.prove('The given bracket is kept for the next reading and a hidden view keeps nothing new',eq(after.frame,ite(visible,result,before.frame)));
  t.prove('A new bracket tells the slider position and the share of the clock that is visible there',
    implies(fresh,and(eq(record.at,before.at),eq(record.percent,shown),eq(measured??m.fresh('Unmodelled'),before.at))));
  t.prove('Each corner of the clock is projected once through the camera of the view',implies(fresh,and(holds(projected.length===8),...projected.map(([i,p])=>same(p,corners[i])))));
  const xs=pixels.map(p=>p[0]),ys=pixels.map(p=>p[1]);
  t.prove('The left and right sides of the bracket enclose all eight corners and each touches one',
    implies(fresh,and(...xs.map(p=>and(le(record.left,p),le(p,record.right))),or(...xs.map(p=>eq(record.left,p))),or(...xs.map(p=>eq(record.right,p))))));
  t.prove('The top and bottom sides of the bracket enclose all eight corners and each touches one',
    implies(fresh,and(...ys.map(p=>and(le(record.top,p),le(p,record.bottom))),or(...ys.map(p=>eq(record.top,p))),or(...ys.map(p=>eq(record.bottom,p))))));
  t.prove('The size of the bracket is the distance between its sides',and(eq(record.width,sub(record.right,record.left)),eq(record.height,sub(record.bottom,record.top))));
  t.prove('A reading keeps the state of the clock view consistent',steady(after));
  t.goal('A reading for another screen before the next frame gives the bracket of the last frame',
    and(visible,before.enabled,lt(z,before.width),ne(w,before.width),ne(before.frame,0),eq(result,before.frame)),'sat','boundary');

  const M=cameraModules(source),box=clockBox(source),angle=box.turn,[cos,sin]=[Math.cos(angle),Math.sin(angle)];
  const expected=[-1,1].flatMap(a=>[-1,1].flatMap(b=>[-1,1].map(d=>{
    const [x,y,q]=[a,b,d].map((s,i)=>s*(box.size[i]/2+.012));
    return [M.clockAim[0]+x*cos+q*sin,M.clockAim[1]+y,M.clockAim[2]-x*sin+q*cos];
  })));
  const close=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))<1e-12,made=Array.from(M.corners,v=>v.toArray());
  t.prove('The eight corners are those of the clock box of the visibility measurement with 12 mm to spare on every side',
    holds(made.length===8&&expected.every(p=>made.filter(q=>close(p,q)).length===1)));
  t.prove('The gaze point of the module is the measured centre of the clock',holds(M.center.toArray().every((v,i)=>v===M.clockAim[i])));
  const build=one(local(source.tree(occlusionFile),'corners'),ts.isArrowFunction,'corner callback');
  source.account(t,build,'Clock corners','finite',{notes:'Executed for all eight indices that Array.from({ length: 8 }) gives. The result is compared, without order, with the box and the mount of tools/clock-visibility.mjs, which measured the shipped visibility table.'});
  return t;
}

export function clockReplays(source){
  const t=new Theory('exc-clock-replay','The clock demonstration executed with Three.js');
  const tests=roomTest(source,occlusionFile),r=clockReplay(source);
  t.prove('Every test of the clock view passes',holds(tests.tests>0&&!tests.failed.length));
  answered(t,r,{
    path:'Every executed clock frame leaves the camera, its gaze, lens and view offset where an independent formula puts them',
    bracket:'On every replayed screen each slider position shows the shipped view with the bracket that an independent perspective formula gives',
    clear:'On every replayed low screen the bracket ends before the controls beside it begin',
    report:'Executed clock frames report a change exactly when the lens or view offset of the camera changes',
    settles:'Executed clock views are settled exactly when progress and slider have reached their ends',
    current:'Every executed reading after a frame gives the bracket of the present slider position, screen and camera',
    identity:'Executed readings keep their bracket exactly until a closing request, a release, a move of the slider or a reported change',
    primed:'A prepared view gives its bracket at the first view in a frame without a time step',
    jumps:'Only a move that an open view is asked to animate takes time, and none with reduced motion',
    clean:'A used clock view and a new one show the next request alike from the first frame',
    repeats:'A repeated clock frame changes nothing and keeps the bracket',
    restores:'Executed releases report and undo exactly the view offset and lens',
  });
  t.facts={tests:tests.tests,checks:tests.checks,...r.counts};
  source.record('Clock replay',[cls(source,occlusionFile,'Observation')]);
  return t;
}

const studyRows={rover:[69,68,1.24,2.52,3.42,1.7],clock:[78,30,1.28,2.25,2.31,1.7],compute:[82,86,.96,2.53,3.37,1.7],cloud:[81,80,.95,2.51,3.51,1.7],wheel:[71,34,1.04,5.83,6.46,2.94]};

export function inspectionSetup(source){
  const t=new Theory('exc-inspect-setup','Study data, addresses and the start of each exhibit camera','QF_LIRA');
  const tree=source.tree(showcaseFile),M=cameraModules(source),m=new Model(t,'V'),b=new Model(t,'K');
  pinModules(source,showcaseFile,'Imports of the exhibit cameras','482248c1f888d6f8daa0607e3e59cf265d4dd08aa19f5d0efa0328bc11bdb775');
  const convert=local(tree,'vector').initializer,names=convert.parameters[0].name.elements.map(e=>e.name.getText()),point=triple(t,'blender');
  const env=Object.fromEntries(names.map((k,i)=>[k,real(point[i])])),made=m.vector(convert.body,{vars:env},'true').value;
  const kitB=local(source.tree(kitFile),'B').initializer,parameter=kitB.parameters[0].name.getText();
  assert(ts.isCallExpression(kitB.body)&&kitB.body.expression.getText()==='V'&&kitB.body.arguments.length===3);
  const reference=[...kitB.body.arguments].map(n=>b.number(n,{vars:Object.fromEntries(point.map((v,i)=>[parameter+'['+i+']',real(v)]))}));
  t.prove('Study points turn from the axes of Blender to those of the station as in the shared kit',same(made,reference));
  t.prove('The height of a study point is its third coordinate',eq(made[1],point[2]));
  source.review('Study vector',[convert],'3e098c2b608b5ed914e770cf8d60d2b25f867ae877e218907e030e2fa4556bb3',[convert.body]);
  source.account(t,convert,'showcase.vector','body',{notes:'The three constructor arguments are translated for every coordinate and compared with the translated arguments of B in the kit. '+own});

  const c=cls(source,showcaseFile,'Inspection'),keys=Object.keys(M.limits),close=(a,b,e=1e-12)=>Math.abs(a-b)<e,camera={},plain=([x,y,q])=>[x,q,-y];
  const items=keys.filter(key=>Object.hasOwn(M.lenses,key)).map(key=>[key,new M.Inspection(key,camera)]),rows=items.map(([key,item])=>{
    const {eye,aim,angle}=M.lenses[key],target=plain(aim),d=plain(eye).map((v,i)=>v-target[i]),length=Math.hypot(...d),unit=d.map(v=>v/length);
    return {key,item,target,unit,half:length*Math.tan(angle*Math.PI/360)};
  });
  t.prove('The five exhibits with study data are exactly those with drag limits',
    holds(keys.join()===Object.keys(studyRows).join()&&Object.keys(M.lenses).filter(k=>k!=='crane').sort().join()===[...keys].sort().join()));
  t.prove('Each camera aims at its study and starts on the axis of the study camera',
    holds(rows.every(({item,target,unit})=>axes.every((k,i)=>close(item.target[k],target[i])&&close(item.direction[k],unit[i])))));
  t.prove('Bearing and elevation describe that axis',
    holds(rows.every(({item,unit})=>close(Math.cos(item.elevation)*Math.sin(item.bearing),unit[0])&&close(Math.sin(item.elevation),unit[1])&&close(Math.cos(item.elevation)*Math.cos(item.bearing),unit[2]))));
  t.prove('The framed size is half the height that the study camera shows at its target',holds(rows.every(({item,half})=>close(item.span,half))));
  t.prove('Each exhibit has its own drag angles, frame width, distances and floor',
    holds(rows.every(({key,item})=>[...item.limits,item.floor].join()===studyRows[key]?.join())));
  t.prove('Each camera keeps its key and lens source and starts without a turn, tilt or moving model',
    holds(rows.every(({key,item})=>item.key===key&&item.camera===camera&&['yaw','tilt','goal','rise','radius'].every(k=>item[k]===0)&&item.rig===undefined)));
  t.prove('No exhibit shares its target or direction with another',holds(new Set(rows.flatMap(({item})=>[item.target,item.direction])).size===2*rows.length));
  t.prove('The floor lies below the nearest distance above every target, so the camera reaches it on its sphere',
    and(...rows.map(({item})=>le(sub(exact(item.floor),exact(item.target.y)),exact(item.limits[3])))));
  t.prove('The shipped studies and limits meet the assumptions of the drag, distance and height proofs',
    and(...rows.map(({key,item})=>{
      const [left,right,width,close,far]=item.limits.map(exact);
      return and(lt(z,exact(item.span)),lt(z,left),lt(z,right),lt(z,width),lt(z,close),lt(close,far),key==='wheel'?lt(far,exact(M.landscapeWheel.far)):'true');
    })));
  source.account(t,ctor(c),'Inspection.constructor','finite',{notes:'Executed for all five keys of the parameter type with the shipped studies.json. The camera is only stored. The expected values are recomputed from the JSON with plain arithmetic to 1e-12.'});

  const study=fn(tree,'study'),url=t.bool('addressGiven'),starts=t.bool('addressStartsWithPortfolio'),found=t.int('knownExhibit'),built=t.int('newInspection');
  t.assume(le('0',found),lt('0',built));
  const passed=[];
  m.calls['url.startsWith']=args=>flag(and(url,args[0]?.getText()==="'/portfolio/'"?starts:m.unknown('prefix','Bool').code));
  m.calls.exhibit=args=>num(args[0]?.getText()==="url.split('/')[2]"?found:m.unknown('part','Int').code);
  m.calls['new Inspection']=(args,read)=>{passed.push([read(args[0]).code,args[1]?.getText()]);return num(built);};
  const f=guarded(t,source,study,'showcase.study',{result:num(0)},'find make','70444da78b617a876a59d7e385a1744f0f59fe8765165f2180b6289662c68d95',
    'The address is given or undefined, starts with /portfolio/ or not, and exhibit() of locations.ts names an exhibit for its third part or none (0); the locations proofs cover that lookup. The replay executes these string operations on every shipped project and article address, on the addresses of the test and on inherited names.',m.options(study));
  t.prove('An exhibit camera is given exactly for an address below /portfolio/ whose name is an exhibit',eq(ne(f.get('result'),0),and(url,starts,ne(found,0))));
  t.prove('The exhibit camera is built for the found exhibit and the given camera',and(holds(passed.length===1&&passed[0][1]==='camera'),implies(f.did('make'),eq(passed[0]?.[0]??m.fresh('Unmodelled','Int'),found))));
  return t;
}

export function inspectionDrag(source){
  const t=new Theory('exc-inspect-drag','Dragging, resetting and settling of an exhibit camera','QF_NRA');
  const c=cls(source,showcaseFile,'Inspection'),m=new Model(t,'D'),names=['yaw','tilt','goal','rise'];
  const before=Object.fromEntries(names.map(k=>[k,t.real(k+'Before')])),env=s=>Object.fromEntries(names.map(k=>['this.'+k,real(s[k])]));
  const after=f=>Object.fromEntries(names.map(k=>[k,f.get('this.'+k)]));
  const reset=method(c,'reset'),r=guarded(t,source,reset,'Inspection.reset',env(before),'zero','ec32e2bd37244bd201529bdbb0de204cf94270ffa57442285d198719934f2b25',own,m.options(reset)),fresh=after(r);
  t.prove('A reset ends every turn and tilt, reached or wanted',and(...names.map(k=>eq(fresh[k],z))));

  const move=method(c,'move'),dx=t.real('turnBy'),dy=t.real('tiltBy'),left=t.real('leftDegrees'),right=t.real('rightDegrees'),degree=exact(Math.PI/180);
  t.assume(lt(z,left),lt(z,right));
  const v=guarded(t,source,move,'Inspection.move',{...env(before),dx:real(dx),dy:real(dy),'this.limits[0]':real(left),'this.limits[1]':real(right)},'limits turn tilt','c3d4d7f56db35caf6a95120082b3ace1598f8cc1709eca6980a4b424eb3ab5ea',
    'The two drag angles are arbitrary positive degrees; exc-inspect-setup pins the shipped ones. degToRad multiplies by the binary64 value of pi / 180. '+own,m.options(move)),moved=after(v);
  t.prove('A drag turns the wanted view by its own amount and stops at the drag angles of the exhibit',
    eq(moved.goal,max(neg(mul(left,degree)),min(mul(right,degree),add(before.goal,dx)))));
  t.prove('A drag tilts the wanted view by its own amount and stops at 0.36 rad down and 0.43 rad up',eq(moved.rise,max(neg('0.36'),min('0.43',add(before.rise,dy)))));
  t.prove('A drag does not move the camera itself',and(eq(moved.yaw,before.yaw),eq(moved.tilt,before.tilt)));

  const settled=method(c,'settled'),rig=t.bool('hasMovingModel'),rests=t.bool('movingModelRests');
  m.calls['this.rig.settled']=()=>({...flag(rests),present:rig});
  const quiet=s=>m.value(returned(settled),{vars:env(s)}).code;
  source.review('Inspection settled',[settled],'dc9c7082993cf9596cd37d688e7aafdece23c413833ec89e5111b1070200647d',[returned(settled)]);
  source.account(t,settled,'Inspection.settled','body',{notes:'Translated for every state. rig?.settled() is undefined without a rig and an arbitrary Boolean with one; picks.ts gives only the wheel a rig. '+ruleNote+' '+own});
  t.prove('An exhibit camera is settled exactly when its model rests, if it has a moving one, and less than 0.0001 rad remains in total',
    eq(quiet(before),and(or(not(rig),rests),lt(add(abs(sub(before.rise,before.tilt)),abs(sub(before.goal,before.yaw))),'0.0001'))));
  t.prove('A reset camera without a moving model is settled',implies(not(rig),quiet(fresh)));

  const place=method(c,'place'),alpha=t.real('approach'),f=m.run(source,place,'Inspection.place approach',{...env(before),alpha:real(alpha)},[...place.body.statements].slice(0,2)),next=after(f);
  t.prove('A frame leaves the unapproached share of the way to the wanted view',
    and(eq(sub(before.goal,next.yaw),mul(sub(u,alpha),sub(before.goal,before.yaw))),eq(sub(before.rise,next.tilt),mul(sub(u,alpha),sub(before.rise,before.tilt)))));
  t.prove('A full approach reaches the wanted view exactly, whatever the start',implies(eq(alpha,u),and(eq(next.yaw,before.goal),eq(next.tilt,before.rise),implies(not(rig),quiet(next)))));
  t.prove('A frame does not change the wanted view',and(eq(next.goal,before.goal),eq(next.rise,before.rise)));
  for(const way of [sub(before.goal,before.yaw),sub(before.rise,before.tilt)])m.sign(...[alpha,sub(u,alpha)].flatMap(part=>[[part,way],[part,neg(way)]]));
  const inside=(a,b,x)=>implies(between(alpha,z,u),between(x,min(a,b),max(a,b)));
  t.prove('A partial approach never passes the wanted view',and(inside(before.yaw,before.goal,next.yaw),inside(before.tilt,before.rise,next.tilt)));
  return t;
}

export function inspectionPose(source){
  const t=new Theory('exc-inspect-pose','Distance and target of an exhibit camera for every screen shape','QF_NRA');
  const c=cls(source,showcaseFile,'Inspection'),pose=method(c,'pose'),m=new Model(t,'Q'),M=cameraModules(source),wide=M.landscapeWheel;
  const wheel=t.bool('isWheel'),[width,close,far,span,aspect,tangent]=['frameWidth','nearLimit','farLimit','framedHalfHeight','aspect','lensTangent'].map(k=>t.real(k));
  const target=triple(t,'target');
  t.assume(...[width,close,span,aspect,tangent].map(x=>lt(z,x)),lt(close,far),implies(wheel,lt(far,exact(wide.far))));
  let asked;
  m.atoms=new Set(['visible','halfHeight']);
  m.calls.tanHalf=args=>m.key(args[0]?.getText()??'')==='this.camera.fov'?real(tangent):m.unknown('lens');
  let turned,aimed;
  m.literals.result=(node,f,pc)=>{
    const call=effectValue(node,'pos');
    if(ts.isCallExpression(call)&&m.key(call.expression.getText())==='this.place'&&call.arguments.length===2){asked=m.vector(call.arguments[0],f,pc);turned=m.number(call.arguments[1],f);}
    aimed=m.vector(effectValue(node,'tgt'),f,pc).value;
  };
  const f=guarded(t,source,pose,'Inspection.pose',{'this.key':{...num(0),strings:{wheel}},'this.limits[2]':real(width),'this.limits[3]':real(close),'this.limits[4]':real(far),'this.span':real(span),
    'this.camera.aspect':real(aspect),'this.radius':real(t.real('radiusBefore')),...vectorState('this.target',target),
    ...Object.fromEntries(['halfHeight','drop','far'].map(k=>['landscapeWheel.'+k,real(exact(wide[k]))]))},'limits visible landscape height distance target drop pose','96b6c15df375aeb3e20e7d009e310f5ffdbaffda2d81dfc937fd60b06900096f',
    'tanHalf(fov) is an arbitrary positive number, as for every lens between 0 and 180 degrees, and the aspect ratio is positive. The frame width, the distances and the framed size are arbitrary positive numbers with near below far; exc-inspect-setup pins the shipped ones. MathUtils.smoothstep is 0 up to its first and 1 from its second bound and strictly between them inside. target.clone() is a new vector. place() is proved in exc-inspect-orbit. '+ruleNote+' '+own,
    m.options(pose));
  const radius=f.get('this.radius'),visible=f.get('visible'),wanted=f.get('halfHeight'),turn=f.get('landscape'),filled=m.times(radius,visible);
  const [part,distance]=[...m.quotients.values(),m.fresh('Quotient'),m.fresh('Quotient')],ramp=m.ramps[0]??m.fresh('Ramp'),farther=sub(exact(wide.far),far);
  m.sign([neg(part),width],[sub(part,u),width],[ramp,farther],[sub(u,ramp),farther],[sub(close,distance),visible]);
  t.assume(m.split([turn],k=>{const over=sub(distance,add(mul(sub(u,k),far),mul(k,exact(wide.far))));return implies(and(le(z,over),le(z,visible)),le(z,mul(over,visible)));}));
  m.positive([sub(u,part),width],[tangent,part]);
  m.scaled([visible,mul(tangent,part),width],[mul(part,width),aspect,tangent],[ramp,z,far]);
  t.prove('The wheel changes from the portrait to the landscape framing between the aspect ratios 1 and 1.4, and no other exhibit does',
    and(between(turn,z,u),eq(eq(turn,z),or(not(wheel),le(aspect,u))),eq(eq(turn,u),and(wheel,le('1.4',aspect)))));
  t.prove('A study is framed with a quarter to spare, and the landscape wheel with its own height',
    eq(wanted,m.mix(mul('1.25',span),exact(3.864612676),turn)));
  const largest=m.mix(far,'7.2',turn);
  t.prove('The camera keeps between the near and far distances of its exhibit, up to 7.2 m for the landscape wheel',
    and(le(close,radius),le(radius,largest),implies(eq(turn,z),le(radius,far)),implies(wheel,le(radius,'7.2'))));
  t.prove('A screen narrower than the frame shows its width and any other screen its height',
    and(implies(le(width,aspect),eq(visible,tangent)),implies(lt(aspect,width),eq(mul(visible,width),mul(tangent,aspect)))));
  t.prove('Between the distance limits the frame exactly fills the screen',
    implies(and(lt(close,radius),lt(radius,largest)),eq(filled,wanted)));
  t.prove('The near distance is used only when the frame is smaller than the screen there',implies(eq(radius,close),le(wanted,filled)));
  t.prove('The largest distance is used only when the frame is larger than the screen there',implies(eq(radius,largest),le(filled,wanted)));
  const drop=sub(target[1],(aimed??target)[1]);
  t.prove('The gaze is lowered by 10.5 % of the framed size, or by 0.467570423 m for the landscape wheel, and not turned aside',
    and(eq(drop,m.mix(mul('0.105',span),exact(.467570423),turn)),eq((aimed??[z])[0],target[0]),eq((aimed??[z,z,z])[2],target[2])));
  t.prove('A pose takes the camera to the wanted view at once and gives its position in a new vector',and(eq(turned??m.fresh('Unmodelled'),u),holds(asked&&asked.name===null)));
  t.prove('A pose does not move the target of the exhibit',same(at(f,'this.target'),target));
  return t;
}

export function inspectionOrbit(source){
  const t=new Theory('exc-inspect-orbit','Height and distance of an exhibit camera for every turn and tilt','QF_NRA');
  const c=cls(source,showcaseFile,'Inspection'),place=method(c,'place'),m=new Model(t,'O'),state=['yaw','tilt','goal','rise'];
  const before=Object.fromEntries(state.map(k=>[k,t.real(k+'Before')])),[bearing,elevation,radius,floor,alpha]=['bearing','elevation','distance','floorHeight','approach'].map(k=>t.real(k));
  const target=triple(t,'target');
  m.atoms=new Set(['theta','dy','r']);
  const f=guarded(t,source,place,'Inspection.place',{...Object.fromEntries(state.map(k=>['this.'+k,real(before[k])])),'this.bearing':real(bearing),'this.elevation':real(elevation),'this.radius':real(radius),'this.floor':real(floor),
    alpha:real(alpha),...vectorState('this.target',target),...vectorState('pos',triple(t,'positionBefore'))},'turn tilt bearing height reach stand','ed253f5041d755d695bb3bac8c5bc2d484d888b10b5f7de90cf8752e53b8d66d',
    'Math.sin and Math.cos of an angle are arbitrary values in [-1, 1], equal for equal angles. Math.sqrt gives the root that is not negative. For every angle the point r sin, r cos lies at the distance r from the axis. '+ruleNote+' '+own,m.options(place));
  const position=at(f,'pos'),[x,y,q]=position.map((v,i)=>sub(v,target[i])),lift=sub(floor,target[1]);
  const turned=m.angles.find(a=>a.code===f.get('theta'))??{},tilted=m.angles.find(a=>a!==turned)??{},reach=f.get('r'),dy=f.get('dy'),sine=tilted.sin??m.fresh('Sine');
  m.sign([sub(u,sine),radius],[add(u,sine),radius],[sub(radius,dy),add(radius,dy)]);
  t.prove('The camera never goes below the floor height of its exhibit, for any turn, tilt, distance and approach',le(floor,position[1]));
  t.prove('The camera has the height of its sphere, or the floor height where the sphere goes lower',
    eq(y,max(lift,mul(radius,sine))));
  t.prove('The angles are those of the study axis plus the reached turn and tilt',
    and(eq(turned.code??m.fresh('Unmodelled'),add(bearing,f.get('this.yaw'))),eq(tilted.code??m.fresh('Unmodelled'),add(elevation,f.get('this.tilt')))));
  t.prove('The camera stands at its bearing, at the horizontal distance that remains',
    and(eq(x,mul(reach,turned.sin??m.fresh('Unmodelled'))),eq(q,mul(reach,turned.cos??m.fresh('Unmodelled'))),le(z,reach)));
  const reachable=and(le(z,radius),le(lift,radius));
  t.prove('The camera keeps its distance from the target, also where the floor lifts it',implies(reachable,eq(add(mul(reach,reach),mul(y,y)),mul(radius,radius))));
  t.prove('The given vector is filled and returned',holds(m.returned?.name==='pos'));
  t.cover('A camera that the floor holds up',and(reachable,lt(z,radius),eq(position[1],floor),lt(z,reach)));
  return t;
}

export function inspectionReplays(source){
  const t=new Theory('exc-inspect-replay','The exhibit cameras executed with Three.js and the shipped data');
  const tests=roomTest(source,showcaseFile),r=inspectionReplay(source);
  t.prove('Every test of the exhibit cameras passes',holds(tests.tests>0&&!tests.failed.length));
  answered(t,r,{
    addresses:'Each shipped exhibit address gives the camera of its own exhibit',
    others:'No other shipped project or article address and no address outside /portfolio/ gives a camera',
    inherited:'Names that every object inherits give no camera',
    poses:'Each replayed pose has the distance, the position and the lowered gaze that an independent formula gives for the study data',
    drags:'Every replayed drag frame leaves the camera where an independent formula puts it',
    floors:'No replayed drag takes a camera below its floor height',
    sphere:'Every replayed drag keeps the distance that the pose gave',
    limits:'Every replayed screen gives a distance within the limits of the exhibit',
    returns:'A reset camera returns to its first pose and is settled',
    settles:'After every replayed drag frame the camera is settled exactly when it has arrived and its moving model rests',
  });
  t.facts={tests:tests.tests,checks:tests.checks,...r.counts};
  source.record('Exhibit camera replay',[cls(source,showcaseFile,'Inspection')]);
  return t;
}

export function exhibitCamera(source){
  return [productRules(),instrumentState(source),instrumentStep(source),instrumentFlight(source),instrumentFraming(source),instrumentRead(source),instrumentReplays(source),
    clockState(source),clockStep(source),clockPath(source),clockLift(source),clockFraming(source),clockRead(source),clockReplays(source),
    inspectionSetup(source),inspectionDrag(source),inspectionPose(source),inspectionOrbit(source),inspectionReplays(source)];
}
