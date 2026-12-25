// Arrival target rectangles and lenses, arrival pictures, share cards, the clock view and Fabrication Bay flights.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fn, local, call, one, all, fragment, parse } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, ite, implies, between } from '../lib/logic.mjs';
import { flag, real, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { effectValue as field } from '../lib/control.mjs';
import { z, add, sub, mul, div, lt, le, abs, max, min, neg, formula } from '../lib/scalars.mjs';
import { cameraApi } from './camera.mjs';
import { roomNames } from './routes.mjs';
import { exact, targetsFile, shotsFile, targetsReplay, clockReplay, clockMeasurement, flybyReplay, clearanceReplay, picturesFile, shareFile, picturesApi, pictureCases, sharePages, shareApi,
  previewShapes } from '../lib/arrival-replay.mjs';

const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const gt=(a,b)=>lt(b,a);
function numerals(node){
  const env={};
  for(const n of all(node,ts.isNumericLiteral)){
    assert.match(n.text,/^(?:\d+(?:\.\d*)?|\.\d+)$/);
    const [a,b='']=n.text.split('.');
    env[n.getText()]=real((a||'0')+'.'+(b||'0'));
  }
  return env;
}

const targetNote='Object.hasOwn and Number.isFinite are opaque Booleans. Real arithmetic: the binary64 rounding of the centre and size fields is measured by the replay.';
const decimal=n=>{assert(ts.isNumericLiteral(n)&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(n.text));const [a,b='']=n.text.split('.');return (a||'0')+'.'+(b||'0');};

export function pickerLimits(source){
  const tree=source.tree('src/engine/picking.ts'),rect=fn(tree,'rectOf');
  const [pad,edge,most]=['PAD','EDGE','MOST'].map(k=>local(tree,k).initializer);
  const clip=all(rect,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&/^Math\.m(?:ax|in)\((?:EDGE|[WH] - EDGE),/.test(n.right.getText()));
  assert.deepEqual(clip.map(n=>n.getText()),['x0 = Math.max(EDGE, x0 - PAD)','y0 = Math.max(EDGE, y0 - PAD)','x1 = Math.min(W - EDGE, x1 + PAD)','y1 = Math.min(H - EDGE, y1 + PAD)']);
  const tests=all(rect,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.LessThanToken&&/^[xy]1 - [xy]0$/.test(n.left.getText()));
  assert.deepEqual(tests.map(n=>n.left.getText()),['x1 - x0','y1 - y0']);
  const least=[...new Set(tests.map(n=>decimal(n.right)))];
  assert.equal(least.length,1);
  const cap=one(rect,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.GreaterThanToken&&n.right.getText().includes('MOST'),'area cap');
  assert.equal(cap.getText(),'(x1 - x0) * (y1 - y0) > MOST * W * H');
  source.record('Live picker rectangle limits',[local(tree,'PAD').parent.parent,...clip,...tests,cap],undefined,'translated');
  return {PAD:decimal(pad),EDGE:decimal(edge),MOST:decimal(most),LEAST:least[0]};
}

export function targetClipping(source){
  const tree=source.tree(targetsFile),m=fn(tree,'arrivalTargets');
  const t=new Theory('arrival-targets','Arrival target rectangles: rejection, 8 px inset, 2 px minimum, 60 percent cap and exact clipping','QF_NRA');
  const {PAD,EDGE,MOST,LEAST}=pickerLimits(source);
  const known=t.bool('knownRoom'),finite=t.bool('finiteSum'),visit=t.bool('boxVisited');
  const W=t.real('width'),H=t.real('height'),S=t.real('scale');
  const [L,T,R,B]=['boxLeft','boxTop','boxRight','boxBottom'].map(k=>t.real(k));
  const nums=numerals(m),v=k=>local(m,k).initializer;
  const box={...nums,...vars({w:W,h:H,left:L,top:T,right:R,bottom:B,scale:S})};
  const X0=t.real('clipLeft',formula(v('x0'),box)),X1=t.real('clipRight',formula(v('x1'),box));
  const Y0=t.real('clipTop',formula(v('y0'),box)),Y1=t.real('clipBottom',formula(v('y1'),box));
  const corners={...nums,...vars({x0:X0,x1:X1,y0:Y0,y1:Y1})};
  const Wd=t.real('clipWidth',formula(v('width'),corners)),Ht=t.real('clipHeight',formula(v('height'),corners));
  const push=call(m,'visible.push'),record=push.arguments[0];
  assert.deepEqual(record.properties.map(p=>p.getText()),['key','x: (x0 + x1) / 2','y: (y0 + y1) / 2','width','height']);
  const [fx,fy]=['x','y'].map(k=>field(record,k));
  const PX=t.real('centerX',formula(fx,corners)),PY=t.real('centerY',formula(fy,corners));
  const lens=['crane','focal','scale'].map(v);
  const env={...nums,...flags({'Object.hasOwn(frames, room)':known,'Number.isFinite(w + h)':finite}),...vars({w:W,h:H,width:Wd,height:Ht})};
  const f=guarded(t,source,m,'arrivalTargets',env,'empty frame crane focal scale list loop x y size push result','8158ea982e7209b69e18819894bb9f75053c6a16ac0c5d1605ed5f043ef3739b',
    targetNote+' Box coordinates and the scale are arbitrary reals here; arrival-lens proves the scale. Object.entries visits each own box once.'+
    ' The inset, padding, minimum size and area cap that the claims require are read from the live picker (EDGE, PAD, the rectOf minimum and MOST in picking.ts), so the targets clip as rectOf does.',
    {holes:[...lens,...['x0','x1','y0','y1','width','height'].map(v),fx,fy],step(k,f,n,pc){if(k==='loop')return iteration(f,n,pc,visit,'box loop');}});
  const valid=and(known,gt(W,z),gt(H,z),finite);
  const halfW=div(Wd,'2.0'),halfH=div(Ht,'2.0'),area=mul(Wd,Ht),cap=mul(MOST,mul(W,H));
  t.prove('Unknown rooms and sizes that are not positive and finite return an empty list before any frame lookup',
    and(eq(f.did('empty'),not(valid)),occurred(f,'frame crane focal scale list loop result',valid)));
  t.prove('Every returned rectangle lies at least 8 px inside each viewport edge, is at least 2 px wide and high and covers at most 60 percent of the viewport',
    implies(f.did('push'),and(le(EDGE,sub(PX,halfW)),le(add(PX,halfW),sub(W,EDGE)),le(EDGE,sub(PY,halfH)),le(add(PY,halfH),sub(H,EDGE)),
      le(LEAST,Wd),le(LEAST,Ht),le(area,cap))));
  const p=t.real('pointX'),q=t.real('pointY');
  const padded=(x,center,a,b)=>and(between(x,sub(add(center,mul(a,S)),PAD),add(add(center,mul(b,S)),PAD)));
  t.prove('Each returned rectangle is exactly the part of its box, padded by 6 px, that lies inside the viewport inset by 8 px',
    implies(f.did('push'),and(eq(between(p,sub(PX,halfW),add(PX,halfW)),and(between(p,EDGE,sub(W,EDGE)),padded(p,div(W,'2.0'),L,R))),
      eq(between(q,sub(PY,halfH),add(PY,halfH)),and(between(q,EDGE,sub(H,EDGE)),padded(q,div(H,'2.0'),T,B))))));
  t.prove('A visited box is returned exactly when its visible part is at least 2 px wide and high and covers at most 60 percent of the viewport',
    eq(f.did('push'),and(valid,visit,le(LEAST,Wd),le(LEAST,Ht),le(area,cap))));
  t.cover('A box wider than the viewport is clipped on both sides and still returned',
    and(f.did('push'),eq(X0,EDGE),eq(X1,sub(W,EDGE))));
  return t;
}

export function targetLens(source){
  const tree=source.tree(targetsFile),m=fn(tree,'arrivalTargets');
  const t=new Theory('arrival-lens','Arrival lens spans, crane boxes and the picture scale for every room','QF_LRA');
  const shots=JSON.parse(source.read(shotsFile)),rooms=Object.keys(shots);
  assert.deepEqual(rooms,roomNames);
  const spanDecl=local(tree,'span');
  const {span}=fragment([spanDecl.parent.parent],['span']);
  const [craneInit,focalInit,scaleInit]=['crane','focal','scale'].map(k=>local(m,k).initializer);
  assert(ts.isConditionalExpression(focalInit));
  const calls=all(focalInit,n=>ts.isCallExpression(n)&&n.expression.getText()==='span');
  const angles=new Set(rooms.map(r=>shots[r].fov));
  const clamp=calls.map(c=>c.arguments[0]).filter(a=>a.getText()!=='frame.fov');
  assert.equal(clamp.length,1);
  const [arg]=clamp;
  assert(ts.isConditionalExpression(arg)&&arg.condition.getText()==='crane');
  const pick=c=>{const n=c?arg.whenTrue:arg.whenFalse;assert(ts.isNumericLiteral(n));return Number(n.text);};
  angles.add(pick(true));angles.add(pick(false));
  const spans=Object.fromEntries([...angles].map(a=>[a,exact(span(a))]));
  const W=t.real('width'),H=t.real('height'),W2=t.real('widerWidth');
  t.assume(lt(z,W),lt(z,H),le(W,W2));
  const nums=numerals(m);
  const lens=(room,w)=>{
    const frame=shots[room];
    const base={...nums,...vars({w,h:H}),'frame.crane':flag(frame.crane?'true':'false')};
    const crane=formula(craneInit,base,'Bool');
    const env=c=>{
      const e={...base,crane:flag(c?'true':'false')};
      for(const k of calls)e[k.getText()]=real(k.arguments[0].getText()==='frame.fov'?spans[frame.fov]:spans[pick(c)]);
      return e;
    };
    const branch=node=>ite(crane,formula(node,env(true)),formula(node,env(false)));
    return {crane,focal:branch(focalInit),wide:branch(focalInit.whenTrue),narrow:branch(focalInit.whenFalse)};
  };
  const at=Object.fromEntries(rooms.map(r=>[r,lens(r,W)])),wider=Object.fromEntries(rooms.map(r=>[r,lens(r,W2)]));
  const focal=Object.fromEntries(rooms.map(r=>[r,t.real('focal_'+r,at[r].focal)]));
  const S=r=>spans[shots[r].fov],clamps=[pick(false),pick(true)].map(a=>spans[a]);
  const station=source.tree('src/engine/station.ts');
  const fromCrane=local(station,'fromCrane').initializer;
  assert(ts.isArrowFunction(fromCrane)&&fromCrane.parameters.length===0);
  const limit=one(station,n=>ts.isConditionalExpression(n)&&n.condition.getText()==='fromCrane()'&&ts.isNumericLiteral(n.whenFalse)&&
    ts.isCallExpression(n.parent)&&n.parent.expression.getText()==='Math.min','live field of view clamp');
  assert.equal(limit.whenTrue.getText(),'crane.fov');
  const craneAngle=JSON.parse(source.read('blender/studies.json')).crane.angle;
  assert.equal(local(source.tree('src/engine/room/showcase.ts'),'crane').initializer.getText(),
    '{ pos: vector(lenses.crane.eye), tgt: vector(lenses.crane.aim), fov: lenses.crane.angle }');
  t.prove('Every room lens span is positive and narrower than the plain clamp span, which is narrower than the crane clamp span',
    and(...rooms.map(r=>and(lt(z,S(r)),lt(S(r),clamps[0]))),lt(clamps[0],clamps[1])));
  t.prove('The arrival clamps are the live station limit of 96 degrees and the crane camera angle',
    and(eq(exact(pick(false)),exact(Number(limit.whenFalse.text))),eq(exact(pick(true)),exact(craneAngle))));
  const {tanHalf}=cameraApi(source);
  const live=rooms.map(r=>JSON.parse(source.read('assets-src/'+r+'/scene.json')).fov);
  t.prove('Each arrival frame uses the field of view of its live room camera, and its span is twice the camera half-angle tangent',
    and(...rooms.map((r,i)=>and(eq(exact(shots[r].fov),exact(live[i])),le(abs(sub(S(r),mul('2.0',exact(tanHalf(live[i]))))),'0.000000000001')))));
  const liveCrane=r=>formula(fromCrane.body,{...numerals(fromCrane),...vars({W,H}),"room?.id === 'projects'":flag(r==='projects'?'true':'false')},'Bool');
  t.prove('Crane boxes apply exactly when the live station camera uses the crane view, which is Projects at most 3:4 wide',
    and(...rooms.map(r=>and(eq(at[r].crane,liveCrane(r)),eq(at[r].crane,r==='projects'?le(mul('4.0',W),mul('3.0',H)):'false')))));
  t.prove('The picture scale is positive for every room and every positive viewport',
    and(...rooms.map(r=>lt(z,formula(scaleInit,{...nums,focal:real(focal[r])})))));
  t.prove('The wide and narrow lenses agree at exactly 16:9, so the scale is continuous where the formula switches',
    implies(eq(mul('9.0',W),mul('16.0',H)),and(...rooms.map(r=>eq(at[r].wide,at[r].narrow)))));
  t.prove('A wider viewport of the same height never shrinks the arrival picture in any room',
    and(...rooms.map(r=>le(focal[r],wider[r].focal))));

  const art=renderGeometry(source),api=picturesApi(source),spanAt=a=>exact(span(a));
  assert(/^import lenses from '\.\.\/\.\.\/\.\.\/blender\/studies\.json' with \{ type: 'json' \};$/m.test(source.read('src/engine/room/showcase.ts')));
  const across=r=>div(div(mul(art.high,W),art.wide),S(r));
  const cover={
    scope:r=>max(div(H,S(r)),div(div(W,art.aspect),S(r))),
    tall:r=>max(div(H,spanAt(art.ceiling)),across(r)),
    crane:r=>max(div(H,spanAt(craneAngle)),across(r)),
  };
  const shown=r=>{
    const list=api.pictures(r).sources.filter((s,i)=>i%2===0).map(s=>{
      const kind=new RegExp('^/arrival/'+r+'-([a-z]+)-\\d+\\.avif').exec(s.srcset)?.[1];
      assert(Object.hasOwn(cover,kind),'Unexpected arrival crop '+s.srcset);
      return [kind,mediaQuery(s.media,W,H)];
    });
    return firstMatch(list.map(([,q])=>q)).map((q,i)=>[list[i][0],q]);
  };
  t.prove('The picture scale is the focal length of the picture the browser shows, cover-fitted to the viewport: the 2.56:1 scope render at the room field of view, or the tall or crane render with its 96 degree or crane ceiling and the 16:9 room width',
    and(...rooms.map(r=>and(...shown(r).map(([kind,q])=>implies(q,eq(focal[r],cover[kind](r))))))));
  const stretch=limit.parent.arguments[1];
  assert.equal(stretch.getText(),'THREE.MathUtils.radToDeg(2 * Math.atan(base * Math.max(1, (16 / 9) / camera.aspect)))');
  const base=one(station,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='base'&&n.initializer?.getText()==='tanHalf(room?.info.fov ?? 50)','live base tangent');
  assert.equal(one(station,n=>ts.isBinaryExpression(n)&&n.left.getText()==='camera.aspect'&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken,'live aspect').right.getText(),'W / H');
  const ratio=one(stretch,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.SlashToken&&ts.isNumericLiteral(n.left)&&ts.isNumericLiteral(n.right),'live stretch ratio');
  const [sn,sd]=[ratio.left,ratio.right].map(decimal);
  const liveFocal=r=>max(ite(liveCrane(r),div(H,spanAt(craneAngle)),div(H,spanAt(Number(limit.whenFalse.text)))),div(min(H,div(mul(sd,W),sn)),S(r)));
  t.prove('Up to the 2.56:1 scope aspect the picture scale is the focal length of the live station camera, and wider screens zoom in to cover the scope picture',
    and(...rooms.map(r=>and(implies(le(W,mul(art.aspect,H)),eq(focal[r],liveFocal(r))),implies(lt(mul(art.aspect,H),W),lt(liveFocal(r),focal[r]))))));
  const test=source.tree('src/flight/targets.test.ts'),gen=fn(test,'bounds');
  const measured=local(gen,'projected').initializer;
  assert(ts.isCallExpression(measured)&&measured.expression.getText()==='project'&&measured.arguments.length===5);
  const [,gw,gh,,gf]=measured.arguments;
  assert(ts.isNumericLiteral(gf)&&Number(gf.text)===90,'The generator lens must be 90 degrees, whose half-angle tangent is 1');
  const offset=one(gen,n=>ts.isBinaryExpression(n)&&n.left.getText()==='n'&&n.operatorToken.kind===ts.SyntaxKind.MinusToken,'centre offset').right;
  const trim=one(gen,n=>ts.isArrayLiteralExpression(n)&&n.elements.length===4,'unpadded box').elements;
  assert.deepEqual(trim.map(e=>e.getText().replace(/\d+$/,'#')),['left + #','top + #','right - #','bottom - #']);
  assert(ts.isBinaryExpression(scaleInit)&&scaleInit.left.getText()==='focal'&&scaleInit.operatorToken.kind===ts.SyntaxKind.SlashToken);
  const {PAD}=pickerLimits(source);
  t.prove('The box bounds are measured by targets.test.ts through a 90 degree lens on a 200000 px square, centred and without the picker padding, so the scale divides by that lens focal length of 100000 px',
    and(eq(div(decimal(gh),'2.0'),decimal(scaleInit.right)),eq(div(decimal(gw),'2.0'),decimal(offset)),eq(div(decimal(gh),'2.0'),decimal(offset)),
      ...trim.map(e=>eq(decimal(e.right),PAD))));
  const previews=previewShapes(source,rooms);
  const tallness={scope:()=>['1.0',art.aspect],tall:r=>[mul(art.high,spanAt(art.ceiling)),mul(art.wide,S(r))],crane:r=>[mul(art.high,spanAt(craneAngle)),mul(art.wide,S(r))]};
  t.prove('Every shipped scope, tall and crane preview is as high as its width over the render aspect, rounded up to whole pixels, so the shipped pictures have the rendered fields of view',
    and(...previews.map(x=>{
      const [n,d]=tallness[x.kind](x.room),e=mul(x.width+'.0',n),h=mul(x.height+'.0',d);
      return and(le(e,h),lt(h,add(e,d)));
    })));
  source.record('Arrival lens, crane choice and scale',[craneInit,focalInit,scaleInit],undefined,'translated');
  source.record('Live station crane test and field of view clamp',[fromCrane,limit],undefined,'translated');
  source.record('Live station lens stretch',[base,stretch],undefined,'translated');
  source.record('Arrival bounds generator',[gen],undefined,'translated');
  assert.deepEqual(all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='span'),calls,'span is called only by the arrival lens');
  source.account(t,spanDecl.initializer,'span','finite',{notes:'Executes the real span on every argument that arrivalTargets passes, its only caller: the frame fields of view '+
    [...new Set(rooms.map(r=>shots[r].fov))].join(', ')+' and the clamp angles '+pick(false)+' and '+pick(true)+'. Each value enters the theory as its exact binary64 rational.'+
    ' The lens claims compare the translated focal length with the picture the browser shows (pictures.ts media; blender/arrival.py render geometry, assumed rendered by the room camera with a vertical sensor fit at the live field of view; CSS object-fit: cover, centred, from cover.css) and with the live station lens (station.ts), using the same binary64 spans on both sides.'+
    ' The live lens is reduced to linear form by hand: tan increases below 90 degrees and tan(atan(x)) = x. The render rounding of the picture heights to whole pixels is outside the model; the shipped previews confirm the aspects to one preview pixel.'});
  t.facts={spans:Object.fromEntries(Object.entries(spans).map(([a])=>[a,Number(span(Number(a)))])),liveFov:live,previews};
  return t;
}

export function renderGeometry(source){
  const py=source.read('blender/arrival.py');
  const find=(re,label)=>{const m=re.exec(py);assert(m,'Unexpected '+label+' in blender/arrival.py');return m;};
  find(/^STUDIES = json\.loads\(Path\(__file__\)\.with_name\('studies\.json'\)\.read_text\(\)\)$/m,'study lenses');
  find(/^def position\(camera, study\):\n    camera\.location = Vector\(study\['eye'\]\)\n    direction = Vector\(study\['aim'\]\) - camera\.location\n    camera\.rotation_euler = direction\.to_track_quat\('-Z', 'Y'\)\.to_euler\(\)\n    return direction\.length\n/m,'camera placement');
  const [,ceiling,wide,high,aspect]=find(new RegExp(['^    if shot in \\(\'tall\', \'crane\'\\):','        if shot == \'crane\':',
    '            if scene\\[\'lobby\'\\]\\[\'room\'\\] != \'projects\':','                raise ValueError\\(\'Crane view outside the fabrication bay\'\\)',
    '            position\\(scene\\.camera, STUDIES\\[\'crane\'\\]\\)','        camera = scene\\.camera\\.data',
    '        ceiling = math\\.radians\\(STUDIES\\[\'crane\'\\]\\[\'angle\'\\] if shot == \'crane\' else (\\d+)\\)',
    '        span = math\\.tan\\(camera\\.angle_y / 2\\) \\* (\\d+) / (\\d+)',
    '        scene\\.render\\.resolution_y = round\\(scene\\.render\\.resolution_x \\* math\\.tan\\(ceiling / 2\\) / span\\)',
    '        camera\\.angle_y = ceiling','    elif shot == \'scope\':',
    '        scene\\.render\\.resolution_y = round\\(scene\\.render\\.resolution_x / (\\d+\\.\\d+)\\)$'].join('\\n'),'m'),'tall, crane and scope frames');
  return {ceiling:Number(ceiling),wide:wide+'.0',high:high+'.0',aspect};
}

export function targetClaims(source){
  return [targetClipping(source),targetLens(source)];
}

export const clockFile='src/engine/room/clock-view.ts';
const toReal=x=>op('to_real',x);
function degree(tree){
  const decl=local(tree,'degree');
  assert.equal(decl.initializer.getText(),'Math.PI / 180');
  return {decl:decl.parent.parent,D:fragment([decl.parent.parent],['degree']).degree};
}

export function clockVisibility(source){
  const tree=source.tree(clockFile),m=fn(tree,'visibility');
  const t=new Theory('arrival-clock-visibility','Clock visibility interpolation: table bounds, samples, clamping and monotone growth','QF_LIRA');
  const list=local(tree,'clockVisible').initializer;
  assert(ts.isArrayLiteralExpression(list)&&list.elements.every(ts.isNumericLiteral));
  const table=list.elements.map(n=>Number(n.text)),last=table.length-1;
  const [position,index,offset]=['position','i','t'].map(k=>local(m,k).initializer);
  const ret=m.body.statements.at(-1),value=ret.expression;
  assert(m.body.statements.length===3&&ts.isReturnStatement(ret)&&ts.isCallExpression(value)&&value.expression.getText()==='Math.round'&&value.arguments.length===1);
  assert.equal(index.getText(),'Math.floor(position)');
  const inner=value.arguments[0];
  assert.deepEqual(all(inner,ts.isElementAccessExpression).map(n=>n.getText()),['clockVisible[i]','clockVisible[Math.ceil(position)]']);
  source.review('Clock visibility interpolation',[m],'a49ed65ff64b92a03955642710a4b2124cf6401c98a88d32178e8298d3ebdd49',[position,index,offset,value]);
  const nums=numerals(m);
  const instance=(name,at)=>{
    const P=t.real(name+'Position',formula(position,{...nums,at:real(at),'clockVisible.length':real(table.length+'.0')}));
    const i=t.int(name+'Floor'),c=t.int(name+'Ceiling');
    t.assume(le(toReal(i),P),lt(P,add(toReal(i),'1.0')),lt(sub(toReal(c),'1.0'),P),le(P,toReal(c)));
    const T=t.real(name+'Fraction',formula(offset,{position:real(P),i:real(toReal(i))}));
    const cases=[];
    for(let k=0;k<=last;k++)for(const j of [k,k+1])if(j<=last)
      cases.push([and(eq(i,k),eq(c,j)),formula(inner,{...nums,t:real(T),'clockVisible[i]':real(table[k]+'.0'),'clockVisible[Math.ceil(position)]':real(table[j]+'.0')})]);
    const blend=t.real(name+'Blend',cases.reduceRight((rest,[when,v])=>ite(when,v,rest),'(- 1000.0)'));
    const r=t.int(name+'Percent');
    t.assume(le(toReal(r),add(blend,'0.5')),lt(add(blend,'0.5'),add(toReal(r),'1.0')));
    return {i,c,r};
  };
  const A=t.real('camera'),A2=t.real('laterCamera');
  const a=instance('first',A),b=instance('second',A2);
  t.prove('Both table lookups stay inside the table for every camera position',and(le(0,a.i),le(a.i,a.c),le(a.c,last)));
  t.prove('The visible percentage is a whole number from 0 to 100',between(a.r,0,100));
  t.prove('Each 5 percent camera step reproduces its measured table entry, and positions outside the arc use the end entries',
    and(...table.map((v,k)=>implies(eq(A,div(k+'.0',last+'.0')),eq(a.r,v))),implies(le(A,z),eq(a.r,table[0])),implies(le('1.0',A),eq(a.r,table[last]))));
  t.prove('The visible percentage never decreases as the camera advances along the arc',implies(le(A,A2),le(a.r,b.r)));
  source.account(t,m,'visibility','body',{notes:'Real camera positions. Math.floor, Math.ceil and Math.round (half up) are integer symbols with their defining inequalities. The two table lookups are split over every pair of in-range indices, and an out-of-range pair yields a sentinel that the bounds claim excludes. NaN input is outside the model.'+
    ' The table entries are read from the source; the aggregate adds the claim that they are what tools/clock-visibility.mjs measures in the pinned room.glb.'});
  return t;
}

export function clockEyeArc(source){
  const tree=source.tree(clockFile),m=fn(tree,'clockEye'),{decl:degreeStatement,D}=degree(tree);
  const t=new Theory('arrival-clock-eye','Clock camera arc: horizontal circle near the clock, angular sweep and height','QF_NRA');
  const angle=local(m,'angle').initializer,ret=m.body.statements.at(-1);
  assert(m.body.statements.length===2&&ts.isReturnStatement(ret)&&ts.isArrayLiteralExpression(ret.expression)&&ret.expression.elements.length===3);
  const parts=[...ret.expression.elements];
  source.review('Clock eye arc',[m],'b492e51f867a3c7beb8f0e687faac36ff6145815c111fb20ae0b8fcccac7a838',[angle,...parts]);
  const aim=local(tree,'clockAim').initializer;
  assert(ts.isArrayLiteralExpression(aim)&&aim.elements.length===3);
  const [aimX,,aimZ]=aim.elements.map(n=>formula(n,numerals(aim)));
  const A=t.real('cameraPosition'),c=t.real('cosine'),s=t.real('sine');
  const nums=numerals(m),turn=at=>formula(angle,{...nums,at:real(at),degree:real(exact(D))});
  const point=(cos,sin)=>parts.map(p=>formula(p,{...nums,at:real(A),'Math.cos(angle)':real(cos),'Math.sin(angle)':real(sin)}));
  const [x,y,w]=point(c,s),[cx,,cz]=point(z,z);
  t.prove('The squared horizontal distance from the arc centre is 2.16 squared times cos squared plus sin squared, so the eye circles at 2.16 m',
    eq(add(mul(sub(x,cx),sub(x,cx)),mul(sub(w,cz),sub(w,cz))),mul('4.6656',add(mul(c,c),mul(s,s)))));
  t.prove('The arc centre lies within 2 mm of the clock aim point horizontally',
    and(le(abs(sub(cx,aimX)),'0.002'),le(abs(sub(cz,aimZ)),'0.002')));
  t.prove('The arc turns from 10 to 53 degrees while the eye rises linearly from 1.22 m to 1.44 m',
    and(eq(turn(z),mul('10.0',exact(D))),eq(turn('1.0'),mul('53.0',exact(D))),eq(y,add(mul(sub('1.0',A),'1.22'),mul(A,'1.44'))),
      implies(between(A,z,'1.0'),between(turn(A),mul('10.0',exact(D)),mul('53.0',exact(D))))));
  const kit=source.tree('src/engine/kit/index.ts');
  assert.equal(local(kit,'B').initializer.getText(),'(v: ArrayLike<number>) => V(v[0], v[2], -v[1])');
  const study=JSON.parse(source.read('blender/studies.json')).clock.eye,[vx,vz]=[exact(study[0]),neg(exact(study[1]))];
  const last=fragment([degreeStatement],['value:((at) => '+angle.getText()+')(1)']).value;
  const [x1,,w1]=parts.map(p=>formula(p,{...nums,at:real('1.0'),'Math.cos(angle)':real(exact(Math.cos(last))),'Math.sin(angle)':real(exact(Math.sin(last)))}));
  const [ux,uz,sx,sz]=[sub(x1,aimX),sub(w1,aimZ),sub(vx,aimX),sub(vz,aimZ)];
  const dot=add(mul(ux,sx),mul(uz,sz)),cross=sub(mul(ux,sz),mul(uz,sx));
  t.prove('At the end of its sweep the eye lies on the bearing of the clock study camera seen from the clock aim, within 0.3 degrees, so the arc turns toward the published clock close-up',
    and(lt(z,dot),le(abs(cross),mul('0.005',dot))));
  source.account(t,m,'clockEye','body',{notes:'degree is the executed binary64 value of Math.PI / 180. The cosine and sine of the angle are free reals, so the circle claim is a polynomial identity that holds wherever cos² + sin² = 1. Real arithmetic.'+
    ' The bearing claim evaluates the translated eye at the end of the sweep with the executed binary64 cosine and sine of the executed end angle, and compares it with the clock study camera of blender/studies.json mapped by the kit B.'});
  return t;
}

export function clockLens(source){
  const tree=source.tree(clockFile),m=fn(tree,'clockFov'),{decl,D}=degree(tree);
  const t=new Theory('arrival-clock-fov','Clock camera field of view: 29 degree floor and a fixed 33 degree horizontal view','QF_NRA');
  const ret=m.body.statements[0],expr=ret.expression;
  assert(m.body.statements.length===1&&ts.isReturnStatement(ret)&&ts.isCallExpression(expr)&&expr.expression.getText()==='Math.max'&&expr.arguments.length===2);
  source.review('Clock field of view',[m],'c23dd63c255870d871e1fff17e55988168f41f9944265f153427bfe0118c1547',[expr]);
  const arc=one(expr,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.atan','arc tangent');
  const tan=one(expr,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.tan','tangent');
  const TT=fragment([decl],['value:'+tan.getText()]).value;
  assert(ts.isNumericLiteral(expr.arguments[0]));
  const F=Number(expr.arguments[0].text),TF=Math.tan(F/2*D),SPEC=Math.tan(16.5*(Math.PI/180));
  const K=t.real('aspect'),A=t.real('arcTangent');
  const nums=numerals(m);
  const q=t.real('tangentRatio',formula(arc.arguments[0],{...nums,[tan.getText()]:real(exact(TT)),aspect:real(K)}));
  const r=t.real('fieldOfView',formula(expr,{...nums,degree:real(exact(D)),[arc.getText()]:real(A)}));
  t.assume(lt(z,K),lt(z,A),lt(A,'1.5708'),eq(le(A,mul(exact(F/2),exact(D))),le(q,exact(TF))));
  t.prove('The vertical field of view is never below 29 degrees',le('29.0',r));
  const ratio=k=>formula(arc.arguments[0],{...nums,[tan.getText()]:real(exact(TT)),aspect:real(k)});
  t.prove('Above the floor the vertical half-angle is exactly the arc tangent, whose argument is tan 16.5 degrees at aspect 1 and halves at aspect 2',
    and(implies(lt(exact(F),r),eq(div(mul(r,exact(D)),'2.0'),A)),eq(ratio('1.0'),exact(SPEC)),eq(mul('2.0',ratio('2.0')),exact(SPEC))));
  t.prove('At the 29 degree floor the tangent ratio is at most tan 14.5 degrees, so the horizontal view is at least 33 degrees wide',
    implies(eq(r,exact(F)),le(q,exact(TF))));
  source.account(t,m,'clockFov','body',{notes:'Positive aspect. The arc tangent is a symbol in (0, π/2) that is at most the floor half-angle exactly when its argument is at most tan '+F/2+'° (the binary64 tangent), the monotonicity of the arc tangent. Real arithmetic with the executed binary64 degree and tan 16.5° constants.'});
  return t;
}

export function clockClaims(source){
  return [clockVisibility(source),clockEyeArc(source),clockLens(source)];
}

export function measuredTable(t,measurement){
  const {sizes,steps,match}=measurement;
  t.prove('The table is what tools/clock-visibility.mjs measures in the pinned Fabrication Bay model: the visible share of the clock silhouette from each of the '+steps+
    ' camera steps at '+sizes.map(s=>s.join(' × ')).join(' and ')+' is its entry',bool(match));
  return t;
}

function expand(node,env,handlers){
  const scope={...env};
  function visit(n){
    if(Object.hasOwn(scope,n.getText()))return;
    ts.forEachChild(n,visit);
    if(ts.isCallExpression(n)&&Object.hasOwn(handlers,n.expression.getText()))
      scope[n.getText()]=real(handlers[n.expression.getText()](n.arguments.map(a=>formula(a,scope)),n));
  }
  visit(node);
  return formula(node,scope);
}
const numeral=/^\d+(?:\.\d+)?$/;
function helpers(t,prefix){
  let n=0;
  return {
    lerp:([a,b,s])=>add(mul(sub('1.0',s),a),mul(s,b)),
    clamp:([x,lo,hi])=>max(lo,min(hi,x)),
    smoothstep:([x,a,b])=>{
      if([x,a,b].every(v=>numeral.test(v)))return exact(THREE.MathUtils.smoothstep(Number(x),Number(a),Number(b)));
      const s=t.real(prefix+'Smooth'+(++n));
      t.assume(implies(le(x,a),eq(s,z)),implies(le(b,x),eq(s,'1.0')),implies(and(lt(a,x),lt(x,b)),and(lt(z,s),lt(s,'1.0'))),between(s,z,'1.0'));
      return s;
    },
    'Math.max':args=>args.reduce((a,b)=>max(a,b)),
    'Math.min':args=>args.reduce((a,b)=>min(a,b)),
  };
}

export const flybyFile='src/engine/room/flyby.ts';
const PI=exact(Math.PI),TAU=exact(2*Math.PI);
function turnExpression(tree){
  const m=fn(tree,'shortTurn'),[ret]=m.body.statements;
  assert(m.body.statements.length===1&&ts.isReturnStatement(ret));
  return {m,expr:ret.expression};
}
function turned(tree,x){
  const {m,expr}=turnExpression(tree);
  return formula(expr,{...numerals(m),angle:real(x),'Math.PI':real(PI),'Math.sign(angle)':real(ite(lt(z,x),'1.0',ite(lt(x,z),'(- 1.0)',z)))});
}

export function turnLimits(source){
  const tree=source.tree(flybyFile),{m,expr}=turnExpression(tree);
  const t=new Theory('arrival-turn','Short turns: whole-turn shifts that bring headings into one half turn','QF_LRA');
  source.review('Short turn',[m],'1779259109e28092af08991ed6d5886f5bf4430ce6fd3f5d5e71f8e71bd88917',[expr]);
  const X=t.real('angle'),r=t.real('turned',turned(tree,X));
  t.prove('A short turn shifts the angle by zero or one whole turn',or(eq(r,X),eq(r,sub(X,TAU)),eq(r,add(X,TAU))));
  t.prove('Angles within three half turns either side land within one half turn',implies(le(abs(X),mul('3.0',PI)),le(abs(r),PI)));
  t.prove('Angles within one half turn are unchanged',implies(le(abs(X),PI),eq(r,X)));
  source.account(t,m,'shortTurn','body',{notes:'Real angles. Math.PI is its exact binary64 value and Math.sign is 1, -1 or 0. NaN is outside the model. The whole-turn shift 2 · Math.PI is exact in binary64, while the subtraction rounds.'});
  return t;
}

export function flybyPath(source){
  const tree=source.tree(flybyFile),m=fn(tree,'flyby');
  const t=new Theory('arrival-flyby','Fabrication Bay flights: endpoint copies, both ends of the in-flight formulas, heading turns and the crest','QF_NRA');
  const v=k=>local(m,k).initializer,position=call(m,'outPos.set'),target=call(m,'outTgt.set');
  const T=t.real('progress'),vec=name=>Object.fromEntries(['x','y','z'].map(c=>[name+'.'+c,real(t.real(name+c.toUpperCase()))]));
  const bounded=(name,lo,hi)=>{const s=t.real(name);t.assume(le(lo,s));if(hi)t.assume(le(s,hi));return s;};
  const span=bounded('span',z),weight=bounded('weight',z,'1.0'),start=bounded('startHeading',neg(PI),PI),end=bounded('endHeading',neg(PI),PI);
  const heading=bounded('anchorHeading',neg(PI),PI),pitchA=t.real('startPitch'),pitchB=t.real('endPitch');
  const rangeA=bounded('startRange',z),rangeB=bounded('endRange',z),overview=t.bool('overviewAnchor'),same=t.bool('defaultAnchor');
  const base={...numerals(m),...vec('fromPos'),...vec('toPos'),...vec('fromTgt'),...vec('toTgt'),t:real(T)};
  const keys=['overhead','travel','crest','rise','lift','arrival','yaw','pitch','range'];
  const f=guarded(t,source,m,'flyby',base,'fromPos fromTgt toPos toTgt span weight overhead travel crest rise lift a b angles arrival yaw pitch range reach position target',
    '16aa5ba4822c06b82f1f7bba1b9cc6c285932f2fa8ff63457f2359ddabeaf976','Real progress and coordinates. The span, the lift weight, the headings, pitches and ranges are symbols: atan2 headings lie in [-π, π] with π the binary64 Math.PI, and the lift weight lies in [0, 1] as arrival-lift proves.'+
    ' smoothstep at constant arguments is its executed three.js value, otherwise its contract; the crest claim replaces the span ramp by 1 under its hypothesis that the span is at least the 3.35 m upper edge, where the contract gives 1.'+
    ' In flight every input vector is read before outPos or outTgt is written; the early returns copy the position before reading the target, so outPos must not alias fromTgt or toTgt.'+
    ' The gaze target (reach and the outTgt.set arguments) is translated with the sines and cosines of the heading and pitch as free reals, so its claims are polynomial identities that become the geometric statements where sin² + cos² = 1.'+
    ' The start and end headings, pitches and ranges are symbols; that atan2 and hypot of the input vectors give them, and so that the gaze meets fromTgt and toTgt at the ends of the flight, rests on the replay of the shipped flights (pinned text).',
    {holes:[...keys.map(v),v('reach'),...position.arguments,...target.arguments]});
  mathUtils(source,tree);
  const H=helpers(t,'flyby');
  const state=(at,extra={})=>{
    const env={...base,t:real(at),span:real(span),weight:real(weight),start:real(start),end:real(end),
      "anchor === 'overview'":flag(overview),'anchor === toPos':flag(same),'Math.atan2(toTgt.x - anchor.x, anchor.z - toTgt.z)':real(heading),
      'Math.atan2(ay, Math.hypot(ax, az))':real(pitchA),'Math.atan2(by, Math.hypot(bx, bz))':real(pitchB),
      'Math.hypot(ax, ay, az)':real(rangeA),'Math.hypot(bx, by, bz)':real(rangeB),...extra};
    const out={};
    for(const k of keys){
      out[k]=expand(v(k),env,{...H,shortTurn:([x])=>turned(tree,x)});
      env[k]=real(out[k]);
    }
    out.position=position.arguments.map(a=>expand(a,env,H));
    if(Object.hasOwn(env,'Math.cos(pitch)')){
      out.reach=expand(v('reach'),env,H);
      env.reach=real(out.reach);
      out.target=target.arguments.map(a=>expand(a,env,H));
    }
    return out;
  };
  const inside=and(lt(z,T),lt(T,'1.0'));
  t.prove('Progress at most 0 copies the start pose, at least 1 copies the end pose, and only progress strictly between interpolates',
    and(occurred(f,'fromPos fromTgt',le(T,z)),occurred(f,'toPos toTgt',le('1.0',T)),
      occurred(f,'span weight overhead travel crest rise lift a b angles arrival yaw pitch range reach position target',inside)));
  const s0=state(z),s1=state('1.0');
  t.prove('The in-flight position meets the start position at progress 0 and the end position at progress 1 for every weight, height and span',
    and(...['X','Y','Z'].map((c,i)=>and(eq(s0.position[i],'fromPos'+c),eq(s1.position[i],'toPos'+c)))));
  t.prove('The gaze starts on the start heading, pitch and range and ends on the end pitch and range, with the end heading up to one whole turn',
    and(eq(s0.yaw,start),eq(s0.pitch,pitchA),eq(s0.range,rangeA),eq(s1.pitch,pitchB),eq(s1.range,rangeB),
      or(eq(s1.yaw,end),eq(s1.yaw,add(end,TAU)),eq(s1.yaw,sub(end,TAU)))));
  t.prove('With the default anchor the camera turns at most half a turn, and overview returns land exactly on the end heading',
    and(implies(and(not(overview),same),le(abs(sub(s1.yaw,start)),PI)),implies(overview,eq(s1.yaw,end))));
  const half=state('0.5',{weight:real('1.0'),'smoothstep(span, 0, 3.35)':real('1.0')});
  t.prove('A full-weight flight of at least 3.35 m is at the crest height 3.4 m plus 7 percent of the span, at most 1 m more, half way',
    implies(le('3.35',span),eq(half.position[1],add('3.4',min(mul(span,'0.07'),'1.0')))));
  const quarter=state('0.25',{'fromPos.x':real('0.0'),'toPos.x':real('1.0')});
  t.prove('At a quarter of the flight a clear flight below 4.5 m with lift weight at most 0.22 has covered 22.9375 percent of the horizontal distance, 78 percent linear and 22 percent eased',
    implies(and(le(weight,'0.22'),le('fromPosY','4.5'),le('toPosY','4.5')),eq(quarter.position[0],add(mul('0.78','0.25'),mul('0.22','0.15625')))));
  t.prove('At a quarter of the flight a flight from or to at least 5.7 m high, or with full lift weight, has covered exactly the eased 15.625 percent of the horizontal distance',
    implies(or(le('5.7','fromPosY'),le('5.7','toPosY'),eq(weight,'1.0')),eq(quarter.position[0],'0.15625')));
  const level=(height,length,extra={})=>state('0.5',{'fromPos.x':real('0.0'),'fromPos.y':real(height),'fromPos.z':real('0.0'),
    'toPos.x':real(length),'toPos.y':real(height),'toPos.z':real('0.0'),span:real(length),...extra});
  const full=level('1.6','5.0',{weight:real('1.0')}),none=level('1.6','5.0',{weight:real('0.0')}),high=level('6.0','5.0');
  t.prove('A level 5 m flight 1.6 m high peaks half way at its 3.75 m crest with full lift weight and 18 percent of the way up with none',
    and(eq(full.position[1],'3.75'),eq(none.position[1],add('1.6',mul('0.18',sub('3.75','1.6'))))));
  t.prove('A level 5 m flight 6 m high, above its 3.75 m crest, comes down to the crest half way whatever its lift weight',
    eq(high.position[1],'3.75'));
  const short=level('1.6','3.0',{weight:real('1.0')}),still=level('1.6','0.0',{weight:real('1.0')});
  t.prove('A full-weight level flight 1.6 m high rises toward but stays below its 3.61 m crest when only 3 m long, and does not rise without horizontal movement',
    and(lt('1.6',short.position[1]),lt(short.position[1],'3.61'),eq(still.position[1],'1.6')));
  t.prove('At the 3.75 m crest of the level 5 m flight 1.6 m high with full lift weight the gaze dips 0.2365 rad below the straight pitch, 0.11 rad for each of its 2.15 m of lift',
    eq(full.pitch,sub(H.lerp([pitchA,pitchB,'0.5']),'0.2365')));
  const [sY,cY,sP,cP]=['sinYaw','cosYaw','sinPitch','cosPitch'].map(k=>t.real(k)),camera=['cameraX','cameraY','cameraZ'].map(k=>t.real(k));
  const moving=state(T,{'Math.sin(yaw)':real(sY),'Math.cos(yaw)':real(cY),'Math.sin(pitch)':real(sP),'Math.cos(pitch)':real(cP),
    ...Object.fromEntries(['x','y','z'].map((c,i)=>['outPos.'+c,real(camera[i])]))}),straight=H.lerp([pitchA,pitchB,T]);
  t.prove('In flight the gaze pitch never rises above the straight interpolation of the end pitches, and dips below it exactly while the camera is lifted above the straight path',
    implies(inside,and(le(moving.pitch,straight),eq(lt(moving.pitch,straight),lt(z,moving.lift)))));
  t.prove('In flight the camera height is the straight interpolation of the end heights at the flight progress plus the lift, whatever the horizontal easing',
    implies(inside,eq(moving.position[1],add(H.lerp(['fromPosY','toPosY',T]),moving.lift))));
  const gaze=moving.target.map((p,i)=>sub(p,camera[i])),sq=x=>mul(x,x),turn=add(sq(sY),sq(cY));
  t.prove('In flight the gaze target is the gaze range times sin(pitch) above the camera and times cos(pitch) ahead along the heading (sin yaw, -cos yaw), the convention of the atan2 headings',
    implies(inside,and(eq(gaze[1],mul(moving.range,sP)),eq(add(mul(gaze[0],cY),mul(gaze[2],sY)),z),
      eq(sub(mul(gaze[0],sY),mul(gaze[2],cY)),mul(mul(moving.range,cP),turn)))));
  t.prove('In flight the squared distance to the gaze target is the squared gaze range times cos squared pitch (sin squared yaw + cos squared yaw) + sin squared pitch, so the target lies exactly the gaze range away',
    implies(inside,eq(add(add(sq(gaze[0]),sq(gaze[1])),sq(gaze[2])),mul(sq(moving.range),add(mul(sq(cP),turn),sq(sP))))));
  return t;
}

function mathUtils(source,tree){
  const decl=one(tree,n=>ts.isVariableDeclaration(n)&&ts.isObjectBindingPattern(n.name),'MathUtils destructuring');
  assert.equal(decl.getText(),'{ clamp, lerp, smoothstep } = MathUtils');
  const {MathUtils}=THREE;
  for(let i=-4;i<=24;i++){
    const x=i/10;
    assert.equal(MathUtils.clamp(x,0,1),Math.max(0,Math.min(1,x)));
    assert.equal(MathUtils.lerp(2,5,x),(1-x)*2+x*5);
    const s=MathUtils.smoothstep(x,.5,1.5);
    assert(x<=.5?s===0:x>=1.5?s===1:s>0&&s<1);
  }
  source.record('MathUtils clamp, lerp and smoothstep',[decl.parent.parent],undefined,'translated');
}

export function liftLimits(source){
  const tree=source.tree(flybyFile),m=fn(tree,'liftWeight');
  const t=new Theory('arrival-lift','Lift weight: full lift near the floor and near obstacles, none when high and clear','QF_LRA');
  const clear=local(m,'clearance').initializer,low=local(m,'low').initializer,ret=m.body.statements.at(-1);
  assert(ts.isArrowFunction(clear)&&ts.isReturnStatement(ret));
  source.review('Lift weight',[m],'04ca81e9fae41644b2c806e20cbf1fabffb9632fd8461252bb83035aae34b976',[clear,low,ret.expression]);
  const H=helpers(t,'lift'),[fy,ty,D1,D2]=['startHeight','endHeight','plinthDistance','machineDistance'].map(k=>t.real(k));
  t.assume(le(z,D1),le(z,D2));
  const back=clear.body.statements.at(-1);
  assert(ts.isReturnStatement(back));
  const calls=all(ret.expression,n=>ts.isCallExpression(n)&&n.expression.getText()==='clearance');
  assert.deepEqual(calls.map(c=>c.arguments[0].getText()),['PLINTHS','machinePositions()']);
  const env={...numerals(m),'from.y':real(fy),'to.y':real(ty)};
  env.low=real(expand(low,env,H));
  for(const [c,D] of calls.map((c,i)=>[c,[D1,D2][i]]))
    env[c.getText()]=real(expand(back.expression,{...numerals(clear),distance:real(D),inner:real(formula(c.arguments[1],numerals(c)))},H));
  const w=t.real('weight',expand(ret.expression,env,H));
  t.prove('The lift weight is between 0 and 1',between(w,z,'1.0'));
  t.prove('A flight from or to at most 1.3 m, or passing within 2.06 m of a plinth or 1.02 m of a machine, lifts fully',
    implies(or(le(fy,'1.3'),le(ty,'1.3'),le(D1,'2.06'),le(D2,'1.02')),eq(w,'1.0')));
  t.prove('A flight with both ends at least 1.75 m high, at least 2.86 m from every plinth and 1.82 m from every machine, keeps the straight path',
    implies(and(le('1.75',fy),le('1.75',ty),le('2.86',D1),le('1.82',D2)),eq(w,z)));
  t.prove('Any flight below 1.75 m at one end or nearer than 2.86 m to a plinth or 1.82 m to a machine lifts at least a little',
    implies(or(lt(fy,'1.75'),lt(ty,'1.75'),lt(D1,'2.86'),lt(D2,'1.82')),lt(z,w)));
  source.account(t,m,'liftWeight','body',{notes:'Real heights and nearest obstacle distances. The two clearance results are the translated clearance return at the nearest plinth and machine distances.'+
    ' That the loop finds those distances is not proved by induction: arrival-clearance proves one running-minimum step symbolically and compares the executed liftWeight with three.js Line3 nearest points on 4000 sampled flights.'+
    ' The dx, dz and span2 declarations are pinned text. smoothstep enters through its contract, checked against three.js.'});
  return t;
}

export function clearanceLoop(source){
  const tree=source.tree(flybyFile),host=fn(tree,'liftWeight'),m=local(host,'clearance').initializer;
  const t=new Theory('arrival-clearance','Obstacle clearance: nearest point on the path, running minimum and the smoothstep lift','QF_NRA');
  const loop=m.body.statements[1],[start,,back]=m.body.statements;
  assert(ts.isForOfStatement(loop)&&ts.isReturnStatement(back)&&start.getText()==='let distance = Infinity;');
  const near=local(m,'t').initializer,[update]=loop.statement.statements.slice(1).map(s=>s.expression);
  assert(ts.isBinaryExpression(update)&&update.left.getText()==='distance');
  const visit=t.bool('obstacleVisited');
  guarded(t,source,m,'clearance',{},'start loop nearest distance result','d8278820771494e4c5847fa62bc5ce1a56c217c451cb85910b78e54458118c65',
    'Real coordinates. Infinity is a symbol above every distance compared with it. Math.hypot is bounded by the larger and the sum of its absolute arguments. smoothstep enters through its contract.'+
    ' The symbolic claims leave the projection geometry free; the nearest-point parameter and distance are checked by executing liftWeight on sampled flights against three.js Line3.',
    {holes:[near,update.right,back.expression],step(k,f,n,pc){if(k==='loop')return iteration(f,n,pc,visit,'obstacle loop');}});
  const H=helpers(t,'clear');
  const [X,Zo,FX,FZ,DX,DZ,span,before,inner]=['obstacleX','obstacleZ','fromX','fromZ','stepX','stepZ','span','before','inner'].map(k=>t.real(k));
  const span2=t.real('span2',formula(local(host,'span2').initializer,{...numerals(host),span:real(span)}));
  const INF=t.real('infinity');
  const env={...numerals(m),x:real(X),z:real(Zo),'from.x':real(FX),'from.z':real(FZ),dx:real(DX),dz:real(DZ),span2:real(span2),inner:real(inner)};
  const T=t.real('nearest',expand(near,env,H));
  const hypot=one(update.right,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.hypot','hypot');
  const [ax,az]=hypot.arguments.map(a=>formula(a,{...env,t:real(T)}));
  const h=t.real('obstacleDistance');
  t.assume(le(abs(ax),h),le(abs(az),h),le(h,add(abs(ax),abs(az))),lt(h,INF),lt(add(inner,'0.8'),INF),lt(z,inner),le(z,before));
  const after=t.real('after',expand(update.right,{...env,distance:real(before),[hypot.getText()]:real(h)},H));
  const first=expand(update.right,{...env,distance:real(INF),[hypot.getText()]:real(h)},H);
  const result=D=>expand(back.expression,{...env,distance:real(D)},H);
  t.prove('The nearest point parameter stays on the path segment and the projection divides by at least 0.00001',
    and(between(T,z,'1.0'),le('0.00001',span2)));
  t.prove('The first obstacle sets the running distance and each later one lowers it to at most its own distance, never raising it',
    and(eq(first,h),le(after,h),le(after,before),or(eq(after,h),eq(after,before))));
  const R=t.real('clearanceAt',result(before));
  t.prove('Clearance is between 0 and 1, is 1 within the inner radius, positive within 0.8 m beyond it and 0 from there on and with no obstacles',
    and(between(R,z,'1.0'),implies(le(before,inner),eq(R,'1.0')),implies(lt(before,add(inner,'0.8')),lt(z,R)),
      implies(le(add(inner,'0.8'),before),eq(R,z)),eq(result(INF),z)));
  const replay=clearanceReplay(source);
  assert(replay.flights>=3900&&replay.fullLift>=100&&replay.partialLift>=100,'The sampled flights must exercise full and partial lift');
  t.prove('The executed lift weight on '+replay.flights+' sampled level flights across the Fabrication Bay floor is the one that the nearest points of the flight segment to every shipped plinth and machine give, as three.js Line3 finds them',
    bool(replay.maxError<=1e-9));
  t.facts=replay;
  return t;
}

export function obstacles(source){
  const tree=source.tree(flybyFile),m=fn(tree,'machinePositions');
  const t=new Theory('arrival-obstacles','Fabrication Bay obstacles: plinths at the exhibit centres and machines where the room places them','QF_LRA');
  const kit=source.tree('src/engine/kit/index.ts'),B=local(kit,'B').initializer;
  assert.equal(B.getText(),'(v: ArrayLike<number>) => V(v[0], v[2], -v[1])');
  assert.equal(local(kit,'V').initializer.getText(),'(x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)');
  source.record('Blender to three.js coordinates',[B],undefined,'translated');
  const floor=(a,b,c)=>{const [x,,w]=B.body.arguments.map(n=>formula(n,{'v[0]':real(a),'v[1]':real(b),'v[2]':real(c)}));return [x,w];};
  const cb=one(m,ts.isArrowFunction,'foot callback');
  assert(ts.isArrayLiteralExpression(cb.body)&&cb.parameters[0].name.getText()==='{ foot }');
  source.review('Machine foot callback',[cb],'04b1c79fe87defc39b8fc91edf6e895943269d5f153bee9da61729448b71d1b5',[cb.body]);
  const [a,b,c]=['footX','footY','footZ'].map(k=>t.real(k));
  const mapped=cb.body.elements.map(n=>formula(n,{'foot[0]':real(a),'foot[1]':real(b)}));
  t.prove('Each machine foot maps to the floor position where B places the machine',and(...floor(a,b,c).map((p,i)=>eq(mapped[i],p))));
  source.account(t,cb,'callback at 9','body',{notes:'Real foot coordinates; the callback is compared with the translated kit B, which maps Blender (x, y, z) to three.js (x, z, -y).'});
  const plinths=local(tree,'PLINTHS').initializer;
  const rows=fragment([plinths.parent.parent],['PLINTHS']).PLINTHS;
  const scene=JSON.parse(source.read('assets-src/projects/scene.json'));
  assert.equal(rows.length,4);
  t.prove('The four plinth obstacles are the first four Projects exhibit centres on the floor plane',
    and(...rows.map((p,i)=>and(...floor(...scene.focus[i].c.map(exact)).map((q,j)=>eq(exact(p[j]),q))))));
  const survey=JSON.parse(source.read('blender/surveyors.json')),fleet=JSON.parse(source.read('src/engine/room/machines.json'));
  const api=fragment([local(tree,'workspaces').parent.parent,m],['machinePositions'],{survey,fleet});
  const first=api.machinePositions(),second=api.machinePositions();
  assert.equal(first,second);
  const expected=[survey.projects,...fleet.projects.map(p=>p.foot)];
  t.prove('The machine obstacles are the Projects surveyor and every Projects machine foot on the floor plane, and the cached list is returned again',
    and(eq(first.length+'.0',expected.length+'.0'),eq(second.length+'.0',first.length+'.0'),
      ...expected.map((p,i)=>and(...floor(...p.map(exact)).map((q,j)=>and(eq(exact(first[i][j]),q),eq(exact(second[i][j]),q)))))));
  source.record('Machine positions',[m],undefined,'executed');
  source.account(t,m,'machinePositions','finite',{notes:'Executes the real function twice on the shipped surveyor and machine data: the first call fills the cache and the second returns the same array.'});
  t.facts={plinths:rows,machines:first,names:['surveyor',...fleet.projects.map(p=>p.name)]};
  return t;
}

export function flybyClaims(source){
  return [turnLimits(source),flybyPath(source),liftLimits(source),clearanceLoop(source),obstacles(source)];
}

function mediaQuery(text,W,H){
  if(text==='all')return 'true';
  const m=/^\((max|min)-aspect-ratio: (\d+)\/(\d+)\)$/.exec(text);
  assert(m,'Unexpected media '+text);
  const [,kind,a,b]=m,width=mul(b+'.0',W),height=mul(a+'.0',H);
  return kind==='max'?le(width,height):le(height,width);
}
const firstMatch=list=>list.map((q,i)=>and(q,...list.slice(0,i).map(not)));
const table=(k,values)=>values.reduceRight((rest,v,i)=>ite(eq(k,i),v,rest),values.at(-1));
const bool=x=>x?'true':'false',int=n=>n<0?'(- '+(-n)+')':String(n);

export function pictureCrops(source){
  const tree=source.tree(picturesFile),m=fn(tree,'pictures');
  const t=new Theory('arrival-pictures','Arrival pictures: crop lists, the browser media choice and agreement with the arrival target lens','QF_LRA');
  const api=picturesApi(source),names=[...roomNames,...Object.values(api.exhibits)];
  const [model,crops]=['model','crops'].map(k=>local(m,k).initializer);
  assert(ts.isConditionalExpression(crops)&&ts.isConditionalExpression(crops.whenFalse));
  guarded(t,source,m,'pictures',{},'model crops base sources result','6de4f22497064df2200ef481ca865e2143ad94445fc43a4f9b9042d0d72b7eda',
    'The room and the exhibit test are opaque Booleans; the crop lists are coded 1 for the exhibit views, 2 for the Projects list and 3 for the plain list. Sources, URLs and the fallback are checked by arrival-sources.',{holes:[model,crops]});
  const proj=t.bool('projectsRoom'),known=t.bool('exhibitSlug');
  const hasModel=t.bool('hasModel',predicate(model,{"room === 'projects'":flag(proj),'exhibit(slug)':flag(known),undefined:flag('false')}));
  const lists=[crops.whenTrue,crops.whenFalse.whenTrue,crops.whenFalse.whenFalse];
  const K=t.real('cropList',formula(crops,{model:flag(hasModel),"room === 'projects'":flag(proj),...Object.fromEntries(lists.map((n,i)=>[n.getText(),real((i+1)+'.0')]))}));
  const rows=lists.map(n=>ts.isIdentifier(n)?api[n.getText()]:n.elements.map(e=>api[e.getText()]));
  t.prove('Exhibit close-up crops are chosen exactly for exhibit slugs in Projects, the crane list for the rest of Projects and the plain list elsewhere',
    and(eq(eq(K,'1.0'),and(proj,known)),eq(eq(K,'2.0'),and(proj,not(known))),eq(eq(K,'3.0'),not(proj))));
  const W=t.real('viewportWidth'),H=t.real('viewportHeight');
  t.assume(lt(z,W),lt(z,H));
  const shown=list=>Object.fromEntries(firstMatch(list.map(([,media])=>mediaQuery(media,W,H))).map((q,i)=>[list[i][0],q]));
  const tm=fn(source.tree(targetsFile),'arrivalTargets'),size={...numerals(tm),w:real(W),h:real(H)};
  const craneBoxes=formula(local(tm,'crane').initializer,{...size,'frame.crane':flag('true')},'Bool');
  const wideLens=formula(local(tm,'focal').initializer.condition,size,'Bool');
  const [close,bay,plain]=rows.map(shown);
  t.prove('In Projects the browser shows the crane picture exactly when the arrival targets use crane boxes and the wide picture exactly when they use the wide lens',
    and(eq(bay.crane,craneBoxes),eq(bay.scope,wideLens),eq(bay.tall,and(not(craneBoxes),not(wideLens)))));
  t.prove('In the other rooms the browser shows the wide picture exactly when the arrival targets use the wide lens and the tall picture otherwise',
    and(eq(plain.scope,wideLens),eq(plain.tall,not(wideLens))));
  const bands=rows[0].map(([,media])=>mediaQuery(media,W,H));
  t.prove('Exhibit crops match nested aspect bands, so each crop takes over as the viewport widens and the last matches every viewport',
    and(...bands.slice(1).map((q,i)=>implies(bands[i],q)),bands.at(-1)));
  for(const [kind,q] of Object.entries(close))t.cover('The '+kind+' close-up shows for some viewport',q);
  const insText=source.read('blender/inspections.mjs'),ins=parse('blender/inspections.mjs',insText);
  for(const line of ["import { Inspection, crane } from '../src/engine/room/showcase.ts';","import { tanHalf } from '../src/engine/kit/view.ts';",
    "import scene from '../assets-src/projects/scene.json' with { type: 'json' };"])assert(insText.includes(line),'Unexpected import in blender/inspections.mjs');
  assert.equal(local(source.tree('src/engine/room/showcase.ts'),'crane').initializer.getText(),'{ pos: vector(lenses.crane.eye), tgt: vector(lenses.crane.aim), fov: lenses.crane.angle }');
  const {tanHalf}=cameraApi(source),fovOf=r=>JSON.parse(source.read('assets-src/'+r+'/scene.json')).fov,craneFov=JSON.parse(source.read('blender/studies.json')).crane.angle;
  const frameNodes=['span','angle','frames'].map(k=>local(ins,k).parent.parent);
  const {frames}=fragment(frameNodes,['frames'],{tanHalf,crane:{fov:craneFov},scene:{fov:fovOf('projects')}});
  const frameRows=Object.fromEntries(local(ins,'frames').initializer.properties.map(p=>[p.name.getText(),p.initializer.elements]));
  assert.deepEqual(Object.keys(frames).map(k=>'view-'+k).sort(),Object.keys(close).sort());
  t.prove('Each exhibit close-up shows at the screen shape that blender/inspections.mjs poses it for: phone 390:844, pad 1:1, book 1.56:1 and wide 16:9',
    and(...Object.entries(frames).map(([k,[aspect]])=>implies(eq(W,mul(exact(aspect),H)),close['view-'+k]))));
  const css=source.read('src/styles/cover.css');
  for(const rule of ['#transit, #loader {\n  position: fixed;\n  inset: 0;','#transit picture[data-room], #transit picture[data-room] > img, #transit::after { position: absolute; width: 100%; height: 100%; inset: 0; }',
    '#transit picture[data-room] > img { object-fit: cover; }'])assert(css.includes(rule),'Unexpected cover.css rule');
  const art=renderGeometry(source),ratio=Number(art.wide)/Number(art.high);
  const R={scope:()=>art.aspect,tall:r=>exact(ratio*tanHalf(fovOf(r))/tanHalf(art.ceiling)),crane:r=>exact(ratio*tanHalf(fovOf(r))/tanHalf(craneFov))};
  for(const [k,f] of Object.entries(frames))R['view-'+k]=()=>ts.isNumericLiteral(frameRows[k][1])?decimal(frameRows[k][1]):exact(f[1]);
  const hint=text=>{
    if(text==='100vw')return W;
    const m=/^max\(100vw, (\d+)vh\)$/.exec(text);
    assert(m,'Unexpected sizes '+text);
    return max(W,mul((m[1].length>2?m[1].slice(0,-2):'0')+'.'+m[1].slice(-2).padStart(2,'0'),H));
  };
  const fits=(list,r)=>{const q=shown(list);return and(...list.map(([kind,,sizes])=>implies(q[kind],le(max(W,mul(R[kind](r),H)),hint(sizes)))));};
  t.prove('Every sizes hint is at least the width at which its cover-fitted picture is drawn on the screens where that crop shows, so the browser never takes a source narrower than the picture needs',
    and(fits(rows[0],'projects'),fits(rows[1],'projects'),...roomNames.filter(r=>r!=='projects').map(r=>fits(rows[2],r))));
  source.record('Exhibit close-up frames',frameNodes,undefined,'executed');
  source.record('Arrival crop rows',['views','scope','crane','tall'].map(k=>local(tree,k).parent.parent),undefined,'executed');
  source.record('Arrival lens conditions',[local(tm,'crane').initializer,local(tm,'focal').initializer.condition],undefined,'translated');
  const version=local(tree,'roomVersion').initializer,domain=[...new Set([...roomNames,...Object.values(api.exhibits),
    ...Object.values(shareApi(source).routes).map(r=>r[0]),'zenith','crane','','constructor','__proto__','toString'])];
  assert.equal(new Set(domain.map(api.roomVersion).filter(Boolean)).size,1);
  t.prove('Exactly the eleven arrival picture names carry the picture revision; card-only and approach scenes, unknown names and prototype keys carry none',
    and(...domain.map(name=>eq(bool(api.roomVersion(name)!==''),bool(names.includes(name))))));
  source.account(t,version,'roomVersion','finite',{notes:'Executes the real function on the six rooms, the five exhibit models, every share scene, the approach scenes portal and zenith, unknown names and prototype keys; all versioned names share one revision.'+
    ' The approach pictures (portal, zenith, sight) therefore load without a revision.'});
  t.facts={names,domain:domain.length};
  return t;
}

export function pictureSources(source){
  const tree=source.tree(picturesFile),m=fn(tree,'pictures');
  const t=new Theory('arrival-sources','Arrival picture sources: shipped files, width descriptors, data saver and revision for every request','QF_LIA');
  const {rows:all_,calls,names,fallbacks,extras}=pictureCases(source,roomNames);
  const unique=new Map();
  for(const r of all_){
    const key=[r.name,r.saver,r.crop,r.ext,r.width].join('/');
    if(unique.has(key))assert.deepEqual(unique.get(key),r);else unique.set(key,r);
  }
  const rows=[...unique.values()],R=rows.length;
  t.prove('Every crop of every arrival picture ships all three widths in AVIF and WebP, AVIF listed first, with the crop media and sizes, and every listed URL names its width and carries the revision',
    and(...rows.map(x=>and(bool(x.shipped&&x.typed),or(not(bool(x.listed)),bool(x.descriptor&&x.versioned))))));
  t.prove('Data saver lists only the smallest width, otherwise all three widths are listed smallest first, and no source lists anything else',
    and(...rows.map(x=>and(eq(bool(x.listed),or(not(bool(x.saver)),eq(int(x.width),'0'))),or(not(bool(x.listed)),eq(int(x.position),x.saver?'0':int(x.width))))),
      ...extras.map(n=>eq(int(n),'0'))));
  t.prove('Every picture falls back to the shipped 960 px WebP of its picture name, with the revision',
    and(...fallbacks.map(x=>bool(x.exact&&x.shipped))));
  const arrows=all(m,ts.isArrowFunction);
  assert.deepEqual(arrows.map(a=>a.parent.expression.getText().replace(/^\(saver \?.*\)\.map$/,'srcset').replace(/^\['[a-z]+', '[a-z]+'\]\.map$/,'formats')),
    ['crops.flatMap','formats','srcset']);
  for(const a of arrows)source.account(t,a,'callback at '+(a.getSourceFile().getLineAndCharacterOfPosition(a.getStart()).line+1),'finite',
    {notes:'Executes pictures on all six rooms with no slug, every exhibit slug, a non-exhibit project, an unknown slug and prototype keys, with and without data saver: '+calls+' calls and '+R+' distinct crop, format, width and saver rows checked against the shipped public/arrival files.'});
  t.facts={calls,rows:R,names};
  return t;
}

export function shareCards(source){
  const tree=source.tree(shareFile),m=fn(tree,'share');
  const t=new Theory('arrival-share','Link preview cards: one shipped card per page, scenes, labels and the station header','QF_LIA');
  const {api,rows,cards,profile}=sharePages(source);
  const P=rows.length,C=cards.length,i=t.int('page'),j=t.int('otherPage');
  t.assume(between(i,0,P-1),between(j,0,P-1));
  const card=k=>table(k,rows.map(x=>int(x.card)));
  t.prove('Every page with a link preview finds its own shipped card, no two pages share one and every shipped card is used',
    and(between(card(i),0,C-1),implies(ne(i,j),ne(card(i),card(j))),eq(String(P),String(C))));
  t.prove('Each card shows its route scene, its exhibit model or configured room, or the Fabrication Bay, with a shipped picture and the matching labels',
    table(i,rows.map(x=>bool(x.scene&&x.picture&&x.labelled))));
  t.prove('Only the home page card carries the station header',eq(table(i,rows.map(x=>bool(x.root))),eq(i,rows.findIndex(x=>x.path==='/'))));
  const thrown=['constructor','__proto__','toString'].filter(p=>{try{api.share(p,profile.name);return false;}catch{return true;}});
  source.account(t,m,'share','finite',{notes:'Executes the real function for the '+P+' pages that call pageHead: the seven route pages and every project page with its front-matter title. Paths always start with a slash; the prototype keys '+thrown.join(', ')+' would throw because sections is a plain object.'});
  t.facts={pages:rows.map(x=>x.path),cards:C,prototypeThrows:thrown};
  return t;
}

export function pictureClaims(source){
  return [pictureCrops(source),pictureSources(source),shareCards(source)];
}

export async function arrival(source){
  const targets=targetClaims(source);
  targets[0].facts=targetsReplay(source);
  const clock=clockClaims(source),measurement=await clockMeasurement(source);
  clock[0].facts={...clockReplay(source),measurement};
  measuredTable(clock[0],measurement);
  const flights=flybyClaims(source);
  flights[1].facts=flybyReplay(source);
  return [...targets,...clock,...flights,...pictureClaims(source)];
}
