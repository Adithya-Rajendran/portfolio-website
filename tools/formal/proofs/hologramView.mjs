// Final lobby and Experience framing, directional support of the station and the camera envelope.
import assert from 'node:assert/strict';
import { projectionReplay } from '../lib/projection-replay.mjs';
import { ts, fn, local, one, call } from '../lib/source.mjs';
import { Theory, eq, and, or, implies, not, between, ite } from '../lib/logic.mjs';
import { real, flag } from '../lib/translate.mjs';
import { z,u,decimal,formula,scalar,add,sub,mul,div,le,lt,neg,abs } from '../lib/scalars.mjs';
import { effectValue } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';

const lobby='src/engine/hologram.ts',experience='src/engine/routemap.ts';
const v=(n,key)=>local(n,key).initializer;
const realInputs=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const assumptions='Exact real arithmetic, positive finite dimensions, positive radius and field-of-view tangent. Standard Three.js vector operations and normal return. Trigonometric and vector components are inputs where indicated.';
function declarations(t,root,env,keys,prefix=''){
  for(const key of keys.split(' ')){
    const term=scalar(v(root,key),env);
    env[key]={sort:term.sort,code:t.declare(prefix+key,term.sort,term.code)};
  }
  return keys.split(' ').map(key=>env[key].code);
}

export function apertureClaims(source){
  const tree=source.tree(lobby),root=fn(tree,'stationFrame'),limits=fn(root,'limits');
  const t=new Theory('station-aperture','Available screen space and control margins for the Lobby station projection','QF_LRA');
  const w=t.real('width'),h=t.real('height');
  t.assume(lt(z,w),lt(z,h));
  const keys='short panels side compact top controls bottom r y',env=realInputs({w,h});
  const [short,panels,side,compact,top,controls,bottom,r,y]=declarations(t,root,env,keys);
  const distance=v(root,'distance'),p=v(root,'p'),scale=v(root,'scale');
  const f=guarded(t,source,root,'stationFrame',{},'layout sides compact top controls bottom radius centre scale limits axes distance result',
    '6eb4e958dffb6893d4da81f3db0be0c740a591871f3ef277553bfff24e34044f',assumptions+' The nested limits, support and distance equations are verified independently.',{
      holes:[...keys.split(' ').map(k=>v(root,k)),limits,distance,p,scale]});
  const normal=and(le('320.0',w),le('320.0',h));
  t.prove('The layout uses both panel thresholds, the short-height threshold and the 800-pixel compact break',
    and(occurred(f,'layout sides compact top controls bottom radius centre scale axes distance result'),
      eq(panels,and(le('920.0',w),le('625.0',h))),eq(short,le(h,'500.0')),eq(compact,and(panels,lt(h,'800.0')))));
  t.prove('A side panel is reserved only in panel mode, with both side margins below half the screen width',
    and(eq(eq(side,z),not(panels)),between(side,z,'329.0'),lt(mul('2.0',side),w)));
  t.prove('The projection aperture is positive in both dimensions on every nonzero viewport',
    and(lt(z,r),le(r,mul('0.44',w)),le(r,mul('0.44',h)),le(add(r,side),div(w,'2.0')),le(mul('2.0',r),sub(bottom,top))));
  t.prove('The chosen centre keeps the circle inside the selected top and bottom limits',
    and(le(top,sub(y,r)),le(add(y,r),bottom),eq(sub(y,top),sub(bottom,y))));
  t.prove('At 320 pixels or more on both axes the circle fits between the reserved controls without vertical overflow',
    implies(normal,and(le('40.0',r),le('54.0',sub(y,r)),le(add(add(y,r),controls),h),lt(add(y,r),h))));
  for(const [label,condition] of [['short',short],['compact',compact],['full panel',and(panels,not(compact))],
    ['narrow',and(not(short),le(w,'720.0'))],['intermediate',and(not(short),not(panels),lt('720.0',w))]])
    t.cover('A normal window with '+label+' controls',and(normal,condition));
  return t;
}

export function supportClaims(source){
  const root=fn(source.tree(lobby),'extent'),wing=v(root,'wing'),out=root.body.statements.at(-1).expression;
  const t=new Theory('station-support','Support bound for the five components of the configured station','QF_NIRA');
  const design=JSON.parse(source.read('station/design.json'));
  const env={};
  function constants(prefix,spec){
    return Object.fromEntries(Object.entries(spec).filter(([key,x])=>typeof x==='number'&&(prefix!=='spec'||['chord','root','span'].includes(key))).map(([k,x])=>[prefix+'.'+k,real(decimal(x))]));
  }
  const along=t.real('along'),across=t.real('across'),axis=t.real('axis'),radial=t.real('radial');
  t.assume(le(abs(along),radial),le(abs(across),radial),or(lt(z,abs(axis)),lt(z,radial)));
  Object.assign(env,constants('dim',design.structure),constants('spin',design.spin),
    realInputs({'n.dot(axis)':axis,'Math.hypot(n.dot(across), n.dot(along))':radial}));
  const [axial,,ring,habitat]=declarations(t,root,env,'axial radial ring habitat','view_');
  for(const [key,direction,amount] of [['solar','along',along],['thermal','across',across]]){
    const spec=design[key];
    assert(spec.stations.length&&spec.stations.every(Number.isFinite));
    const stations=decimal(Math.max(...spec.stations.map(Math.abs)));
    const extent=formula(wing.body,{...env,...constants('spec',spec),...realInputs({
      'Math.max(...spec.stations.map(Math.abs))':stations,'n.dot(direction)':amount})});
    env['wing(design.'+key+', '+direction+')']=real(t.real(key,extent));
  }
  const total=t.real('support',formula(out,env));
  const solar=env['wing(design.solar, along)'].code,thermal=env['wing(design.thermal, across)'].code;
  const components=[ring,habitat,solar,thermal,formula(out.arguments[4],env)];
  const expected=[['56.0','241.0',radial],['72.5','234.0',radial],['166.0','106.0',abs(along)],
    ['164.0','98.0',abs(across)],['210.0','3.2',radial]].map(([a,b,c])=>add(mul(a,abs(axis)),mul(b,c)));
  const g=guarded(t,source,root,'hologram.extent',{},'axes rim habitat wing result','0c5c941cb039f3483e51481809fd42c79bd826a944fdab6e8387abd24462a95f',
    assumptions+' The axial and radial projections come from a nonzero direction in an orthonormal basis. The proof concerns the analytical envelopes in design.json, excluding decorative shader effects.',{
      holes:['axial','radial','ring','habitat','wing'].map(k=>v(root,k)).concat(out)});
  source.account(t,wing,'extent.wing','body',{notes:'All configured solar and thermal stations are read. The wing limits include their maximum axial station, half chord, root and span.'});
  t.prove('Rim, habitat, solar, thermal and axial port supports use their configured half extents',
    and(occurred(g,'axes rim habitat wing result'),eq(axial,abs(axis)),...components.map((s,i)=>eq(s,expected[i]))));
  t.prove('The chosen support is positive, dominates every component and is attained by at least one',
    and(lt(z,total),...expected.map(x=>le(x,total)),or(...expected.map(x=>eq(x,total)))));
  const point=t.real('projectedPoint'),index=t.real('part');
  t.assume(or(...components.map((_,i)=>eq(index,decimal(i)))));
  const cap=expected.reduceRight((v,x,i)=>ite(eq(index,decimal(i)),x,v),z);
  t.prove('Every point within any of the five symmetric component envelopes lies inside the common bound',
    implies(between(point,neg(cap),cap),between(point,neg(total),total)));
  t.cover('A radial view uses the projected rim',and(eq(axis,z),lt(z,radial),eq(total,ring)));
  t.cover('An axial view uses the end ports',and(eq(radial,z),lt(z,axis),eq(total,components[4])));
  return t;
}

export function limitClaims(source){
  const tree=source.tree(lobby),root=fn(tree,'stationFrame'),limits=fn(root,'limits');
  const t=new Theory('station-frustum','The final Lobby camera contains every point satisfying the station support envelopes','QF_NIRA');
  const y=t.real('centre'),r=t.real('radiusPixels'),p=t.real('pixelSlope');
  t.assume(lt(z,r),lt(z,p));
  const lo=formula(v(limits,'lo'),realInputs({center:y,r,p})),hi=formula(v(limits,'hi'),realInputs({center:y,r,p}));
  t.prove('The view slopes are ordered and straddle the desired centre on either axis',
    and(lt(lo,hi),eq(sub(hi,lo),mul('2.0',mul(r,p))),lt(lo,mul(y,p)),lt(mul(y,p),hi)));
  const a=t.real('lo'),b=t.real('hi'),near=t.real('upperSupport'),far=t.real('lowerSupport'),required=t.real('axisMinimum');
  t.assume(lt(a,b),lt(z,near),lt(z,far));
  const settings=limits.body.statements.at(-1).expression;
  const distance=effectValue(settings,'distance'),offset=effectValue(settings,'offset');
  assert.equal(distance.operatorToken.getText(),'/');
  const env=realInputs({lo:a,hi:b,near,far});
  const bound=formula(distance.left,env),span=formula(distance.right,env);
  const g=guarded(t,source,limits,'stationFrame.limits',{},'slopes upper lower solution','9c14e57ae5e1adf6d8385cbf03cb88886bc67a5a08b67c18293a0e2505b48bf6',
    assumptions+' The distance quotient is encoded by multiplying by its strictly positive denominator. The scalar input from extent() is a bound for the transformed points.',{
      holes:[v(limits,'lo'),v(limits,'hi'),distance,offset]});
  t.prove('Distance divides the sum of both supports by the positive angular span',
    and(occurred(g,'slopes upper lower solution'),eq(bound,add(near,far)),eq(span,sub(b,a)),lt(z,span)));
  const unitSpan=t.real('unitSpan');
  t.assume(eq(unitSpan,span),eq(mul(required,unitSpan),bound));
  const other=t.real('otherMinimum'),horizontal=t.bool('horizontal');
  t.assume(lt(z,other));
  const d=t.real('distance',formula(v(root,'distance'),realInputs({'horizontal.distance':ite(horizontal,required,other),'vertical.distance':ite(horizontal,other,required)})));
  t.prove('The same distance is used for both axes and reaches both axis requirements',
    and(lt(z,required),le(required,d),le(other,d),or(eq(required,d),eq(other,d))));
  const shift=t.real('shift',formula(offset.body,{...env,d:real(d)}));
  source.account(t,offset,'stationFrame.offset','body',{notes:'The offset is the solution for an arbitrary selected distance, either projection axis and both signed support directions.'});
  const left=add(shift,mul(d,b)),right=sub(neg(shift),mul(d,a));
  t.prove('The camera offset splits the extra room equally between both limits',
    and(eq(sub(left,near),sub(right,far)),eq(mul('2.0',sub(left,near)),sub(mul(d,sub(b,a)),add(near,far)))));
  const dominated=and(le(near,left),le(far,right));
  t.prove('Both image plane inequalities contain their full directional supports at the chosen distance',
    dominated);
  const x=t.real('coordinate'),depth=t.real('axialDepth');
  const inside=and(le(add(x,mul(b,depth)),near),le(neg(add(x,mul(a,depth))),far));
  const eyeDepth=sub(d,depth);
  t.prove('Any enclosed point in front of the camera projects between both requested limits',
    implies(and(inside,lt(z,eyeDepth)),between(sub(x,shift),mul(a,eyeDepth),mul(b,eyeDepth))));
  t.prove('No smaller axis distance can meet both supports, even with an alternative offset',
    implies(lt(other,required),lt(mul(other,unitSpan),add(near,far))));
  t.cover('A point can lie on the upper edge with an exact distance fit',and(inside,lt(z,eyeDepth),eq(d,required),eq(sub(x,shift),mul(b,eyeDepth))));
  return t;
}

export function projectionClaims(source){
  const tree=source.tree(lobby),native=fn(tree,'stationFrame'),camera=fn(tree,'frameCamera');
  const t=new Theory('lobby-camera','Final Lobby eye placement and registration with the inspection field','QF_NIRA');
  const r=t.real('availablePixels'),h=t.real('height'),tan=t.real('tanHalf'),radius=t.real('modelRadius');
  t.assume(lt(z,r),lt(z,h),lt(z,tan),lt(z,radius));
  const dim=JSON.parse(source.read('station/design.json')).structure;
  const lens=realInputs({radius,h,'dim.rimOuter':decimal(dim.rimOuter),magnification:formula(v(tree,'magnification'),{}),'tanHalf(fov)':tan});
  const scale=formula(v(native,'scale'),lens),step=v(native,'p');
  assert.equal(step.operatorToken.getText(),'/');
  const numerator=formula(step.left,lens),denominator=formula(step.right,lens),angular=t.real('slopePerPixel');
  t.assume(eq(mul(denominator,angular),numerator));
  t.prove('The projection slope is positive and the exact model scale agrees with the configured rim radius',
    and(eq(denominator,h),eq(mul(h,angular),mul('2.0',tan)),lt(z,angular),lt(z,scale),
      eq(mul('241.0',scale),mul(radius,'1.36'))));
  const center=t.real('pixelCenter'),y0=t.real('worldY'),offset=t.real('verticalOffset'),l=decimal(.488),distance=t.real('solvedDistance');
  t.assume(lt(z,distance));
  const env=realInputs({h,y:center,lift:formula(v(tree,'lift'),{}),'vertical.offset(distance)':offset});
  const [horizontal,vertical]=['horizontal','vertical'].map(k=>v(native,k));
  const tx=formula(horizontal.arguments[1],env),ty=formula(vertical.arguments[1],env);
  const answer=native.body.statements.at(-1).expression,coords=effectValue(answer,'offset').arguments;
  const relativeY=formula(coords[1],env),relativeZ=formula(coords[2],env);
  assert.equal(coords[0].getText(),'horizontal.offset(distance)');
  assert.equal(horizontal.arguments[0].getText(),'X');assert.equal(vertical.arguments[0].getText(),'Y');
  t.prove('The vertical centre flips from screen to view coordinates and cancels the model lift before projection',
    and(eq(tx,z),eq(add(ty,center),div(h,'2.0')),eq(sub(add(y0,relativeY),add(y0,l)),offset),eq(relativeZ,z)));
  const place=call(camera,'field.place'),move=call(camera,'pos.copy(tgt).addScaledVector');
  const gain=place.arguments[3],travel=move.arguments[1];
  const g=guarded(t,source,camera,'lobby.frameCamera',{},'view solve place aim eye','3b604b9938ef74d05a25109ed8715aa02da1aeb4eda67fb35cbba67502f1f0ac',assumptions+
    ' Solved distance and pixel radius are the positive values from the aperture and station-frustum proofs.',{holes:[gain,travel]});
  const input=realInputs({'frame.r':r,'frame.distance':distance});
  const size=formula(gain,input),push=formula(travel,input);
  assert.equal(v(tree,'Z').getText(),'V(0, 0, 1)');
  t.prove('The field is centred at the solved position and shrunk to 95 percent of its available radius',
    and(occurred(g,'view solve place aim eye'),lt(z,size),lt(size,r),eq(size,mul('0.95',r))));
  assert.equal(move.arguments[0].getText(),'Z');
  t.prove('The Lobby eye ends exactly one solved distance in front of the adjusted target',
    and(eq(push,distance),lt(z,push)));
  return t;
}

export function experienceClaims(source){
  const tree=source.tree(experience),camera=fn(tree,'frameCamera'),above=v(tree,'aboveModel'),compact=v(tree,'compact');
  const t=new Theory('route-camera','Experience target shift and preservation of the proposed eye','QF_NIRA');
  const w=t.real('windowWidth'),h=t.real('windowHeight'),ratio=t.real('cardFraction');
  t.assume(lt(z,w),lt(z,h),lt(z,ratio));
  const env=realInputs({w,h});
  const stacked=formula(above.body,env,'Bool'),small=formula(compact.body,env);
  source.account(t,above,'aboveModel','body',{notes:'The guard is shared by camera, card position and station display.'});
  source.account(t,compact,'compact','body',{notes:'Continuous compactness over arbitrary positive viewport widths.'});
  t.prove('The above-model arrangement switches strictly below an aspect of 1.04',
    eq(stacked,lt(w,mul('1.04',h))));
  t.prove('Compactness stays between zero and one, saturated below 740 and above 900 pixels',
    and(between(small,z,u),implies(le(w,'740.0'),eq(small,u)),implies(le('900.0',w),eq(small,z))));
  const input=v(camera,'offset'),fraction=one(input,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='/','card width ratio');
  assert.equal(fraction.getText(),'MAX_CARD_WIDTH / w');
  const maxWidth=formula(v(tree,'MAX_CARD_WIDTH'),{});
  t.assume(eq(mul(ratio,w),maxWidth));
  const offset=formula(input,{[fraction.getText()]:real(ratio),'compact(w)':real(small)});
  const g=guarded(t,source,camera,'experience.frameCamera',{'aboveModel(w, h)':flag(stacked)},'view offset shift target','6bce46a293b61ea692aefeaea9a2c5b29807b26d03571e18d1b78a55bf8895cf',
    assumptions+' A zero horizontal view gives zero shift. Otherwise the lateral direction is normalized and perpendicular to the incoming view.',{holes:[input]});
  t.prove('A stacked card leaves the eye and target alone. A side card keeps the proposed eye and shifts only the target',
    and(occurred(g,'view'),occurred(g,'offset shift target',not(stacked))));
  t.prove('The requested side displacement is between zero and 0.95 and becomes zero for a sufficiently wide screen',
    and(between(offset,z,'0.95'),implies(le('2264.0',w),eq(offset,z)),implies(le('900.0',w),le(offset,'0.6'))));
  const x=t.real('viewX'),y=t.real('viewY'),az=t.real('viewZ'),a=t.real('shiftX'),b=t.real('shiftZ');
  const initial=add(add(mul(x,x),mul(y,y)),mul(az,az)),after=add(add(mul(sub(x,a),sub(x,a)),mul(y,y)),mul(sub(az,b),sub(az,b)));
  const lateral=add(mul(a,a),mul(b,b));
  t.prove('Perpendicular adjustment can only increase squared eye-to-target distance by the squared displacement',
    implies(eq(add(mul(x,a),mul(az,b)),z),eq(after,add(initial,lateral))));
  t.prove('The squared camera distance never decreases under either a normalized or zero lateral adjustment',
    implies(and(eq(add(mul(x,a),mul(az,b)),z),le(lateral,'0.9025')),between(after,initial,add(initial,'0.9025'))));
  return t;
}

export function hologramView(source){
  const eye=projectionClaims(source);
  eye.facts=projectionReplay(source);
  return [apertureClaims(source),supportClaims(source),limitClaims(source),eye,experienceClaims(source)];
}
