// Inspection arm (src/engine/room/inspection.ts), survey head (src/engine/room/survey.ts) and asset bench (src/pages/asset.js).
import assert from 'node:assert/strict';
import { ts, fn, local, one, all, call, hash } from '../lib/source.mjs';
import { Theory, and, or, not, eq, op, ite, implies, between } from '../lib/logic.mjs';
import { real, flag, num, lower, predicate } from '../lib/translate.mjs';
import { z, u, add, sub, mul, div, le, lt, neg, abs, formula } from '../lib/scalars.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { expression, effectValue } from '../lib/control.mjs';
import { iteration } from '../lib/iteration.mjs';
import { exact, round, armFile, surveyFile, benchFile, kitFile, motionFile, unitsFile, armApi, readingsReplay, armMountReplay, armCycleReplay,
  armTestReplay, closeTo, surveyMountReplay, surveyCycleReplay, bearingReplay, switchReplay, panelReplay, loopReplay } from '../lib/rig-replay.mjs';

const bool=x=>x?'true':'false';
const calls=(node,name)=>all(node,n=>ts.isCallExpression(n)&&n.expression.getText()===name);
const PI=exact(Math.PI),HALF=exact(Math.PI/2);
const AXIS='11',ARM='12',LENS='13',SUBJECT='21',OTHER='22',RIM='23',TARGET='24',SCENE='31',CAMERA='32',STUDIO='33',HOLO='41',FOCUS0='42',LOBBY='43',BAY='44';

const known={wrist:1,shoulder:2,angle:3,elevation:4};
const textCode=s=>Object.hasOwn(known,s)?known[s]:1000+parseInt(hash(s).slice(0,6),16);
function strings(node,env={}){
  const texts=[...new Set(all(node,ts.isStringLiteral).map(s=>s.text))];
  assert.equal(new Set(texts.map(textCode)).size,texts.length,'Colliding string codes');
  return {...env,...Object.fromEntries(all(node,ts.isStringLiteral).map(s=>[s.getText(),num(textCode(s.text))]))};
}

function assign(f,expr,pc,env){
  assert(ts.isBinaryExpression(expr),'Expected an assignment '+expr.getText());
  const key=expr.left.getText(),old=f.vars[key],K=ts.SyntaxKind,kind=expr.operatorToken.kind;
  assert(old,'No symbolic value for '+key);
  const value=formula(expr.right,env,old.sort);
  if(kind!==K.EqualsToken)assert.equal(old.sort,'Real');
  const next=kind===K.EqualsToken?value:kind===K.MinusEqualsToken?sub(old.code,value):kind===K.PlusEqualsToken?add(old.code,value):
    assert.fail('Unsupported assignment '+expr.getText());
  f.set(key,{sort:old.sort,code:next},pc);
  return value;
}

const contract=(s,c,strict)=>[between(s,z,u),implies(eq(c,z),eq(s,z)),implies(eq(c,u),eq(s,u)),le(s,mul('1.5',c)),le(sub(u,s),mul('1.5',sub(u,c))),
  ...(strict?[implies(lt(z,c),lt(z,s)),implies(lt(c,u),lt(s,u))]:[])];
function eased(t,source,node,env,name,strict=false){
  assert(ts.isCallExpression(node)&&node.expression.getText()==='smoothstep'&&node.arguments.length===3,'Expected a smoothstep call '+node.getText());
  const step=local(source.tree(motionFile),'smoothstep').initializer;
  assert.equal(step.body.getText(),'smooth01(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1))');
  const [a,b,k]=node.arguments;
  const c=t.real(name+'Ratio',formula(step.body.arguments[0],{t:real(formula(k,env)),a:real(formula(a,{})),b:real(formula(b,{}))}));
  const s=t.real(name);
  t.assume(...contract(s,c,strict));
  return s;
}
function easings(t,source,scope,env,name,strict=false){
  const out={};
  calls(scope,'smoothstep').forEach((c,i)=>{if(!Object.hasOwn(out,c.getText()))out[c.getText()]=real(eased(t,source,c,env,name+i,strict));});
  return out;
}
const easeNote='Each smoothstep call is the clamp of kit/motion.ts with the knots read from the call; smooth01 of the clamped ratio is replaced by the contract proved in courier-ease '+
  '(range [0, 1], 0 and 1 at the ends, slope at most 1.5 at both ends, positive for a positive ratio and below one for a ratio below one), so a weight is zero or one exactly where its clamped ratios are.';

function remainder(t,node,env,name){
  assert(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PercentToken,'Expected a remainder '+node.getText());
  const x=t.real(name+'Dividend',formula(node.left,env));
  let d=node.right;
  while(ts.isParenthesizedExpression(d))d=d.expression;
  const part=(divisor,suffix)=>{
    assert(ts.isNumericLiteral(divisor)&&Number(divisor.text)>0,'Expected a positive constant divisor');
    const m=formula(divisor,{}),n=op('to_real',t.int(name+'Whole'+suffix));
    t.assume(implies(le(z,x),and(le(mul(m,n),x),lt(x,mul(m,add(n,u))))),implies(lt(x,z),and(lt(mul(m,sub(n,u)),x),le(x,mul(m,n)))));
    return sub(x,mul(m,n));
  };
  return t.real(name,ts.isConditionalExpression(d)?ite(predicate(d.condition,env),part(d.whenTrue,'A'),part(d.whenFalse,'B')):part(d,''));
}

function rounded(t,node,env,name){
  const kind=node.expression.getText(),q=t.real(name+'Quotient',formula(node.arguments[0],env)),N=op('to_real',t.int(name));
  const rules={'Math.round':[le(N,add(q,'0.5')),lt(add(q,'0.5'),add(N,u))],'Math.floor':[le(N,q),lt(q,add(N,u))],'Math.ceil':[lt(sub(N,u),q),le(q,N)],
    'Math.trunc':[implies(le(z,q),and(le(N,q),lt(q,add(N,u)))),implies(lt(q,z),and(lt(sub(N,u),q),le(q,N)))]};
  assert(rules[kind],'Unexpected rounding '+kind);
  t.assume(...rules[kind]);
  return N;
}

function rising(t,node,env,name){
  assert(ts.isCallExpression(node)&&node.expression.getText()==='Math.atan2'&&node.arguments.length===2,'Expected Math.atan2');
  const y=t.real(name+'Rise',formula(node.arguments[0],env)),x=t.real(name+'Run',formula(node.arguments[1],env)),a=t.real(name);
  t.assume(implies(le(z,x),and(between(a,neg(HALF),HALF),eq(lt(z,y),lt(z,a)),eq(lt(y,z),lt(a,z)))));
  return a;
}

function exponentials(t,node,env,name,reciprocal=false){
  const out={};
  calls(node,'Math.exp').forEach((c,i)=>{
    const x=formula(c.arguments[0],env),e=t.real(name+i);
    t.assume(lt(z,e),le(add(u,x),e),implies(le(x,z),le(e,u)),implies(lt(x,z),lt(e,u)));
    if(reciprocal)t.assume(implies(le(x,z),le(mul(e,sub(u,x)),u)));
    out[c.getText()]=real(e);
  });
  return out;
}
const expNote='Math.exp(x) is positive, at least 1 + x, at most 1 for x <= 0 and below 1 for x < 0 (the bounds of proofs/couriers.mjs).';

const isFocus=n=>ts.isPropertyAccessExpression(n)&&!!n.questionDotToken&&n.name.text==='c'&&ts.isElementAccessExpression(n.expression)&&
  !!n.expression.questionDotToken&&n.expression.expression.getText()==='info.focus'&&ts.isNumericLiteral(n.expression.argumentExpression);
function focusModel(t){
  const listed=t.bool('focusListed'),count=t.int('focusCount'),memo=new Map();
  t.assume(le(0,count));
  const centre=k=>{if(!memo.has(k))memo.set(k,t.bool('focusCentre'+k));return memo.get(k);};
  return {present:k=>and(listed,lt(String(k),count),centre(k)),read:n=>{assert(isFocus(n),'Expected a focus centre '+n.getText());return Number(n.expression.argumentExpression.text);}};
}

function presence(expr,env){
  const text=expr.getText(),K=ts.SyntaxKind;
  if(Object.hasOwn(env,text)){assert.equal(env[text].sort,'Bool');return env[text].code;}
  if(ts.isParenthesizedExpression(expr))return presence(expr.expression,env);
  if(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===K.QuestionQuestionToken)return or(presence(expr.left,env),presence(expr.right,env));
  if(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===K.AmpersandAmpersandToken)return and(presence(expr.left,env),presence(expr.right,env));
  if(ts.isConditionalExpression(expr))return ite(predicate(expr.condition,env),presence(expr.whenTrue,env),presence(expr.whenFalse,env));
  return predicate(expr,env);
}

function optionals(node,env){
  const out={...env};
  const visit=n=>{
    ts.forEachChild(n,visit);
    const text=n.getText();
    if(Object.hasOwn(out,text))return;
    if(ts.isPropertyAccessExpression(n)&&n.questionDotToken){
      const base=out[n.expression.getText()],plain=out[n.expression.getText()+'.'+n.name.text];
      assert(base&&base.sort==='Bool'&&plain,'Unmodelled optional read '+text);
      out[text]={...plain,present:base.code};
    }else if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.QuestionQuestionToken){
      const a=out[n.left.getText()]??lower(n.left,out),b=out[n.right.getText()]??lower(n.right,out);
      assert.equal(a.sort,b.sort,'Mixed nullish default '+text);
      out[text]={sort:a.sort,code:ite(a.present??'true',a.code,b.code),present:or(a.present??'true',b.present??'true')};
    }
  };
  visit(node);
  return out;
}

function unitsEntries(t,node,units){
  const out={},listed={};
  for(const n of all(node,x=>ts.isElementAccessExpression(x)&&ts.isPropertyAccessExpression(x.expression)&&x.expression.expression.getText()==='units'&&
    ts.isNumericLiteral(x.argumentExpression))){
    const list=units[n.expression.name.text],k=Number(n.argumentExpression.text);
    out[n.getText()]??=flag(t.bool(n.expression.name.text+'Entry'+k));
    listed[n.getText()]=Array.isArray(list)&&k<list.length;
  }
  return {env:out,flag:text=>{assert(Object.hasOwn(out,text),'Expected '+text+' in the source');return out[text].code;},listed:text=>listed[text]===true};
}

function kitB(source){
  const kit=source.tree(kitFile),B=local(kit,'B').initializer;
  assert.equal(B.getText(),'(v: ArrayLike<number>) => V(v[0], v[2], -v[1])');
  assert.equal(local(kit,'V').initializer.getText(),'(x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)');
  source.record('Blender to three.js coordinates',[B],undefined,'translated');
  return p=>B.body.arguments.map(a=>formula(a,{'v[0]':real(p[0]),'v[1]':real(p[1]),'v[2]':real(p[2])}));
}

const cycleOf=(E,M,period)=>and(le(0,M),le(mul(period,op('to_real',M)),E),lt(E,mul(period,add(op('to_real',M),u))));
const sinceCycle=(E,M,period)=>sub(E,mul(period,op('to_real',M)));

const blenderNote='The clock stops are computed independently from the Blender scripts: T(loc, rot) of build_scene.py is a translation after a mathutils XYZ Euler rotation (Rz Ry Rx); room_projects.py stands a_reacquire on its plinth at its exhibit position; a_plinth raises it by the pedestal; a_reacquire turns the rig by the heading after the offset, places the chess clock at T(clock, (pi/2, 0, pi)) and ends each clock_stop rod at (x, y + stroke * sign, z) of its hub T((dial * sign, 0, bezel)); the imager head hangs on the vertical below the wrist joint with its optic turned half a turn about x, so it looks along the -y axis of the lens group. B maps Blender (x, y, z) to three.js (x, z, -y). The stop heights are the 1.042 and 1.062 that src/engine/room/orrery.test.ts expects its imager ray to hit.';
const dressNote='dressModel in graph.ts is replicated with its statement text pinned: the room model joins the scene, every mesh merges its parent userData into its own, arm meshes become parts and survey meshes optics, and every mesh stops updating its matrix after one updateMatrix. Its other steps (materials, child depth copies, room visibility and the chandelier pivots) are left out: no shipped arm part or optic is a screen mesh, which returns before that matrix step, and no shipped scene has a chandelier, whose pivots alone reparent meshes, so none of them moves or reparents the arm parts or the optics. The room model is the node tree of the shipped room.glb (names, extras and transforms; a node with one primitive is a Mesh); blender/survey.py is what tags the arm parts wrist or shoulder and the survey optics.';

export function rigArmReadings(source){
  const t=new Theory('rig-arm-readings','Inspection arm readings: the imager sights the clock stop on each side of the chess clock','QF_LIA');
  const tree=source.tree(armFile),reading=fn(tree,'reading');
  assert(!(ts.getCombinedModifierFlags(reading)&ts.ModifierFlags.Export),'reading is module-private');
  const r=readingsReplay(source);
  t.prove('Each reading aims the imager straight at the clock stop on its side of the chess clock, from above',and(...r.readings.map(x=>bool(x.error<1e-9&&x.ahead&&x.above))));
  t.prove('The two readings sight opposite sides of the clock',bool(r.readings.map(x=>x.side).sort((a,b)=>a-b).join()==='-1,1'));
  const T=armTestReplay(source);
  const expected=(s,k)=>{const h=T.spec.heights[k];return h.sample===undefined?closeTo(s.height,h.height,h.digits):h.sample<k&&closeTo(s.height,T.stops[h.sample].height,h.digits);};
  t.prove('At each sample frame of the room test the imager aims at a clock stop at the height that the test expects there',
    bool(!T.failed&&T.stops.length>0&&T.stops.length===T.spec.samples.length&&T.stops.every((s,k)=>s.side!==null&&expected(s,k))));
  source.record('Inspection readings',[reading,local(tree,'first').parent.parent],undefined,'executed');
  source.account(t,reading,'reading','finite',{notes:'Finite: reading is module-private and runs only at module load, for its two calls '+r.args.map(a=>'reading('+a.join(', ')+')').join(' and ')+', which are read from the source. '+
    'The whole module is executed with Three.js, the kit V, B and smoothstep and the shipped blender/inspection.json. Each result is applied to the groups of the real mountArm in the Fabrication Bay as the updater applies a held reading '+
    '(axis yaw bearing + yaw, shoulder z rotation lift, imager z rotation tilt). The imager axis must pass within 1e-9 (sine of the angle) of the clock stop on the side of the call, with the stop ahead of and below the imager. '+
    'The order of the readings is checked against src/engine/room/orrery.test.ts: the real updater runs at the frame rate and sample frames read from that test, and at each sample the imager axis must pass within 1e-9 of exactly one clock stop, '+
    'whose height must meet the toBeCloseTo expectation of that sample (a stop height, or the height of an earlier sample, with the digits of the call). The test raycasts its packed public model from the imager; the replay uses the Blender stop positions instead. '+
    'The elevations of the two calls are design values: reading aims at its stop for any elevation (the first claim checks it does so from above), and rig-arm-cycle checks the step and clearance bounds of the room test. '+
    blenderNote+' Three.js matrix arithmetic runs in floating point.'});
  t.facts={calls:r.args,readings:r.readings.map(({side,elevation,yaw,lift,tilt,distance,plungerHeight})=>({side,elevation,yaw,lift,tilt,distance,plungerHeight})),
    imagerHead:r.head,clockExhibit:r.exhibit,testSamples:(T.stops??[]).map(s=>({frame:s.frame,side:s.side,height:round(s.height,1e9)}))};
  return t;
}

export function rigArmMount(source){
  const t=new Theory('rig-arm-mount','Inspection arm mounting: the rig groups on the clock exhibit and the split of the parts','QF_LIRA');
  const m=fn(source.tree(armFile),'mountArm'),toThree=kitB(source);
  assert.equal(m.parameters.map(p=>p.name.getText()).join(),'scene,info,parts');
  const centreInit=local(m,'center').initializer,placing=call(m,'axis.position.copy').arguments[0];
  assert(ts.isCallExpression(placing)&&placing.expression.getText()==='B'&&placing.arguments.length===1&&ts.isArrayLiteralExpression(placing.arguments[0]));
  const spot=placing.arguments[0];
  const loop=one(m,ts.isForOfStatement,'part loop');
  assert.deepEqual([loop.initializer.getText(),loop.expression.getText()],['const part','parts']);
  assert(ts.isBlock(loop.statement)&&loop.statement.statements.length===2);
  const attaching=expression(loop.statement.statements[0]);
  assert(ts.isCallExpression(attaching)&&ts.isPropertyAccessExpression(attaching.expression)&&ts.isParenthesizedExpression(attaching.expression.expression));
  const receiver=attaching.expression.expression,updater=m.body.statements.at(-1);
  assert(ts.isReturnStatement(updater)&&ts.isArrowFunction(updater.expression));
  const R=armMountReplay(source),clockIndex=R.clockIndex;
  const partCount=t.int('partCount'),I=t.int('partIndex'),tag=t.int('partTag');
  t.assume(le(0,partCount),le(0,I));
  const focus=focusModel(t);
  const [cx,cy,ox,oy,ped,piv]=['centreX','centreY','offsetX','offsetY','pedestal','pivot'].map(k=>t.real(k));
  const env=strings(m,{'parts.length':num(partCount),'part.userData.arm':num(tag),axis:num(AXIS),arm:num(ARM),lens:num(LENS)});
  let target,position;
  const g=guarded(t,source,m,'mountArm',env,'centre none groups nameAxis nameArm nameLens place heading offset mount shoulder wrist refresh parts attach settle updater','0badba9d6df06084517b96b44d3f57ca8ba762ee226ca9da13ffd45cf2cdefe7',
    'parts.length is a nonnegative count and the loop is checked for one arbitrary part index. info.focus?.[1]?.c is present when the scene lists focus entries, the index is below their count and that entry has a centre (arrays are truthy). '+
    'The attach receiver is translated with the three groups and the string literals coded as distinct integers. The base position is translated from the array literal and the kit B. '+
    'Three.js Group construction, names, position copy, rotation, add, attach (which keeps the world pose of the part), updateMatrix and updateMatrixWorld are effects whose results the replay checks: mountArm executed with Three.js in the six shipped rooms with the parts of each room.glb, and in the Fabrication Bay without parts and without the clock exhibit centre. '+
    dressNote+' The clock exhibit is the a_reacquire entry of the Blender exhibit list, whose positions are the Fabrication Bay focus centres in order. The rig joints come from the Blender scripts as in rig-arm-readings. '+
    'The groups must be the objects that src/engine/room/orrery.test.ts finds by name (its rig and eye lookups). The returned updater is reviewed and accounted in rig-arm-cycle, so it is a hole here.',{
      holes:[centreInit,spot,receiver,updater.expression],
      step(k,f,n,pc){
        if(k==='centre')f.vars.center=flag(t.bool('clockCentre',focus.present(focus.read(centreInit))));
        if(k==='place'){
          const scope={'center[0]':real(cx),'center[1]':real(cy),'cal.offset[0]':real(ox),'cal.offset[1]':real(oy),'cal.pedestal':real(ped),pivot:real(piv)};
          position=toThree(spot.elements.map((e,i)=>t.real('base'+i,formula(e,scope))));
        }
        if(k==='parts')return iteration(f,n,pc,lt(I,partCount),'part');
        if(k==='attach')target=t.int('attachTarget',lower(receiver,f.env()).code);
      }});
  const mounted=and(lt(0,partCount),focus.present(clockIndex));
  t.prove('The arm mounts exactly when there are parts and the clock exhibit has a focus centre',and(eq(g.did('updater'),mounted),eq(g.did('none'),not(mounted))));
  t.prove('Every mounting step runs exactly when the arm mounts',occurred(g,'groups nameAxis nameArm nameLens place heading offset mount shoulder wrist refresh parts',mounted));
  t.prove('Each part is attached to the imager when it is tagged wrist and to the shoulder otherwise, and its matrix is refreshed',
    and(eq(g.did('attach'),and(mounted,lt(I,partCount))),eq(g.did('settle'),g.did('attach')),eq(target,ite(eq(tag,String(known.wrist)),LENS,ARM))));
  t.prove('The rig base stands on the clock exhibit centre shifted by the calibration offset, at the pedestal height plus the base joint height',
    and(eq(position[0],add(cx,ox)),eq(position[1],add(ped,piv)),eq(position[2],neg(add(cy,oy)))));
  const fine=r=>!r.error&&r.mounted===r.expected&&(r.mounted?r.linked&&r.found&&r.held&&r.joints<1e-9&&r.drift<1e-9&&r.rest<1e-9:r.untouched);
  t.prove('In every shipped room the arm mounts exactly where there are parts and the clock exhibit centre, with its base and imager on the Blender rig joints, the groups the room test looks up and every part kept in place, also after a first update at rest',
    and(bool(R.plinths),...R.rooms.map(r=>bool(fine(r)))));
  t.prove('Without parts or without the clock exhibit centre the arm is not mounted and the scene is unchanged',and(...R.variants.map(r=>bool(!r.error&&!r.mounted&&r.untouched))));
  t.facts={clockIndex,lookups:R.lookups,rooms:R.rooms.map(r=>({room:r.room,parts:r.parts,wrists:r.wrists,mounted:r.mounted,...(r.names?{groups:r.names}:{})})),variants:R.variants.map(r=>r.room)};
  return t;
}

export function rigArmCycle(source){
  const t=new Theory('rig-arm-cycle','Inspection arm cycle: rest, the two readings and the weights between them','QF_NIRA');
  const m=fn(source.tree(armFile),'mountArm'),ret=m.body.statements.at(-1);
  assert(ts.isReturnStatement(ret)&&ts.isArrowFunction(ret.expression)&&ts.isBlock(ret.expression.body));
  const cb=ret.expression;
  assert.equal(cb.parameters.map(p=>p.name.getText()).join(),'elapsed');
  const inits=['t','ready','check','start'].map(k=>local(cb,k).initializer);
  const sets=cb.body.statements.slice(4).map(expression);
  assert.deepEqual(sets.map(s=>s.left.getText()),['axis.rotation.y','arm.rotation.z','lens.rotation.z']);
  const api=armApi(source),value=x=>real(exact(x)),E=t.real('elapsed');
  const env={elapsed:real(E),bearing:value(api.bearing),'axis.rotation.y':real(t.real('yawBefore')),'arm.rotation.z':real(t.real('liftBefore')),'lens.rotation.z':real(t.real('tiltBefore'))};
  for(const [name,r] of [['first',api.first],['second',api.second]])for(const k of ['yaw','lift','tilt'])env[name+'.'+k]=value(r[k]);
  let eases={};
  const g=guarded(t,source,cb,'mountArm.update',env,'phase ready check start yaw lift tilt','160fca75a74e9939032b2473ed9e6e1fab6edc2f9b6d9cdb7cbf84bfd61dcf2b',
    'elapsed is a real; room/index.ts passes its room clock, still ? 0 : Math.max(0, t - started). JS % by 14 is x - 14 trunc(x / 14) with an integer witness. '+easeNote+' '+
    'bearing and the two readings are the executed module constants (doubles as exact decimals); rig-arm-readings checks where the readings point. The rotation writes store their values. '+
    'The pose claims are equivalences in the phase: the two readings are linearly independent in yaw and lift, so a pose fixes the start and check weights. '+
    'They hold for every elapsed, and the period claim shows that elapsed in [14 m, 14 m + 14) for a whole m >= 0 has phase elapsed - 14 m. Exact real arithmetic; floating-point rounding is outside the model. '+
    'The replay executes the real updater with Three.js over two cycles at 60 frames per second in the Fabrication Bay and compares the imager axis with the Blender clock stops on the holds and the parts with their modelled pose at rest. '+
    'A second replay runs it as src/engine/room/orrery.test.ts does, at the frame rate and for the frames read from that test: the largest step of the imager origin between frames, the lowest vertex of the parts the imager carries '+
    '(the test takes precise bounds, so every vertex; the replay reads the vertices that each primitive\'s indices select from the binary chunk of the shipped assets-src room.glb, whose primitives share vertex buffers) '+
    'and the final downward look are compared with the bound, clearance and look that the test expects. The test loads the packed public model, whose vertices may be quantized; the replay uses the source model.',{
      holes:[...inits,...sets.map(s=>s.right)],
      step(k,f,n,pc){
        if(k==='phase'){f.vars.t=real(remainder(t,inits[0],f.env(),'armPhase'));eases=easings(t,source,cb,f.env(),'armEase',true);}
        const i=['ready','check','start'].indexOf(k);
        if(i>=0)f.vars[k]=real(t.real('arm'+k[0].toUpperCase()+k.slice(1),formula(inits[i+1],{...f.env(),...eases})));
        if(['yaw','lift','tilt'].includes(k))assign(f,expression(n),pc,f.env());
      }});
  const [phase,ready,check,start]=['t','ready','check','start'].map(k=>g.get(k));
  const [yaw,lift,tilt]=['axis.rotation.y','arm.rotation.z','lens.rotation.z'].map(k=>g.get(k));
  const M=t.int('cycles');
  const B0=env.bearing.code,pose=r=>and(eq(yaw,add(B0,env[r+'.yaw'].code)),eq(lift,env[r+'.lift'].code),eq(tilt,env[r+'.tilt'].code));
  t.prove('The phase is the time since the start of the current 14 s cycle',implies(cycleOf(E,M,'14.0'),eq(phase,sinceCycle(E,M,'14.0'))));
  t.prove('The start and check weights are never negative and add up to the ready weight, which stays within the unit interval',
    and(le(z,start),le(z,check),eq(add(start,check),ready),between(ready,z,u)));
  t.prove('In the first 0.82 s and the last 0.68 s of each cycle the arm rests in its mounting pose, and at no other time',
    eq(and(eq(yaw,B0),eq(lift,z),eq(tilt,z)),or(le(phase,'0.82'),le('13.32',phase))));
  t.prove('From 2.12 s to 3.1 s and from 10.43 s to 11.38 s of each cycle the arm holds the first reading, and at no other time',
    eq(pose('first'),or(between(phase,'2.12','3.1'),between(phase,'10.43','11.38'))));
  t.prove('From 4.19 s to 9.18 s of each cycle the arm holds the second reading, and at no other time',eq(pose('second'),between(phase,'4.19','9.18')));
  const C=armCycleReplay(source);
  t.prove('Executed over two cycles at 60 frames per second, the imager aims at the clock stop of each held reading and every part returns to its modelled pose at rest',
    bool(!C.failed&&C.held>0&&C.rested>0&&C.error<1e-9&&C.restDrift<1e-9));
  const T=armTestReplay(source);
  t.prove('Run at the frame rate and for the frames of the room test, the imager steps less than the test bound between frames, the parts it carries stay above the test clearance and it ends looking straight down',
    bool(!T.failed&&T.carried>0&&T.step<T.spec.bound&&T.lowest>T.spec.clearance&&closeTo(T.finalLook,T.spec.look,T.spec.lookDigits)));
  t.facts={frames:C.frames,heldFrames:C.held,restFrames:C.rested,maxTurnPerFrame:C.maxTurnPerFrame,maxMovePerFrame:C.maxMovePerFrame,
    testRun:{rate:T.spec.rate,frames:T.spec.frames,bound:T.spec.bound,clearance:T.spec.clearance,carried:T.carried??0,vertices:T.vertices??0,maxStep:round(T.step,1e9),lowest:round(T.lowest,1e9)}};
  return t;
}

const updateOf=source=>fn(fn(source.tree(surveyFile),'mountSensor'),'update');

export function rigSurveyBearing(source){
  const t=new Theory('rig-survey-bearing','Survey bearing: heading within half a turn of the azimuth and the elevation sign','QF_LIRA');
  const tree=source.tree(surveyFile),b=fn(tree,'bearing'),turnDecl=local(tree,'turn');
  assert.equal(b.parameters.map(p=>p.name.getText()).join(),'info,point');
  const wrap=expression(b.body.statements[3]),ret=b.body.statements[4];
  assert(ts.isBinaryExpression(wrap)&&wrap.operatorToken.kind===ts.SyntaxKind.PlusEqualsToken&&wrap.left.getText()==='angle');
  assert(ts.isReturnStatement(ret)&&ts.isObjectLiteralExpression(ret.expression));
  const elevation=effectValue(ret.expression,'elevation'),inits=['u','v','angle'].map(k=>local(b,k).initializer);
  assert(ts.isCallExpression(inits[2])&&inits[2].expression.getText()==='Math.atan2');
  source.review('Survey bearing',[b],'880c25f4bf9cf8b06fa0f10d3f2543ae79893d23816395c6ec14ed84f6ce1035',[...inits,wrap.right,elevation]);
  source.record('Survey turn',[turnDecl.parent.parent],undefined,'translated');
  const [cx,cy,cz,px,py,pz,az]=['centreX','centreY','centreZ','pointX','pointY','pointZ','azimuth'].map(k=>t.real(k));
  const TURN=t.real('turn',formula(turnDecl.initializer,{'Math.PI':real(PI)}));
  const env={x:real(cx),y:real(cy),z:real(cz),'point[0]':real(px),'point[1]':real(py),'point[2]':real(pz),'info.azimuth':real(az),turn:real(TURN)};
  env.u=real(t.real('east',formula(inits[0],env)));
  env.v=real(t.real('north',formula(inits[1],env)));
  const plain=t.real('plainAngle');
  env.angle=real(plain);
  const turns=one(wrap.right,n=>ts.isCallExpression(n)&&/^Math\.(round|floor|ceil|trunc)$/.test(n.expression.getText()),'whole-turn rounding');
  const whole=rounded(t,turns,env,'turns');
  env[turns.getText()]=real(whole);
  const angle=t.real('angle',add(plain,formula(wrap.right,env)));
  const hypot=one(elevation,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.hypot','horizontal distance');
  const [hu,hv]=hypot.arguments.map(a=>formula(a,env)),H=t.real('flat');
  t.assume(le(abs(hu),H),le(abs(hv),H),le(H,add(abs(hu),abs(hv))));
  env[hypot.getText()]=real(H);
  const E=rising(t,elevation,env,'elevation');
  const inside=and(le(neg(PI),sub(az,plain)),lt(sub(az,plain),PI));
  t.prove('The angle differs from the plain atan2 angle by a whole number of turns and lies within half a turn of the azimuth',
    and(eq(angle,add(plain,mul(exact(2*Math.PI),whole))),le(abs(sub(angle,az)),PI)));
  t.prove('The angle keeps the plain atan2 angle exactly when that angle lies above the azimuth minus half a turn and at most half a turn above it',
    eq(eq(angle,plain),inside));
  t.prove('The elevation is within a quarter turn and has the sign of the height of the point above the centre',
    and(between(E,neg(HALF),HALF),eq(lt(z,E),lt(cz,pz)),eq(lt(E,z),lt(pz,cz))));
  const R=bearingReplay(source);
  t.prove('Executed on the shipped survey sights and on a grid of azimuths, bearing returns the plain angle plus whole turns within half a turn of the azimuth and an elevation with the sign of the height difference',
    bool(R.turnError<1e-9&&R.withinHalfTurn&&R.wrongSign===0));
  source.account(t,b,'bearing','body',{notes:'Body: u, v, the whole-turn correction and the elevation are translated from the source in exact reals; the destructuring of info.center and the returned object are pinned by the review. '+
    'Math.PI is the double 3.141592653589793 as an exact decimal and turn = 2 * Math.PI is translated from its declaration. The plain angle Math.atan2(v, u) is left an arbitrary real, so the angle claims hold for every value it can take. '+
    'Math.round(q) is the integer n with n <= q + 1/2 < n + 1. Math.hypot(u, v) is at least |u| and |v| and at most |u| + |v|. For the elevation, Math.atan2(y, x) with x >= 0 is within [-PI/2, PI/2] for the double PI/2 and has the sign of y; Math.hypot never returns -0. '+
    'Exact real arithmetic: floating-point rounding, including underflow of extreme ratios in atan2, is outside the model. '+
    'The replay executes bearing on a grid of azimuths from -20 to 20 rad around points on and near the axes, and on every shipped sight of both survey rooms (hologram, focus centres and machine datums).'});
  t.facts={calls:R.calls,shipped:R.shipped,maxDistanceFromAzimuth:R.maxDistanceFromAzimuth};
  return t;
}

export function rigSurveyMount(source){
  const t=new Theory('rig-survey-mount','Survey head mounting: the gimbal, its references, the lamp and the first update','QF_LIRA');
  const m=fn(source.tree(surveyFile),'mountSensor'),update=fn(m,'update'),units=JSON.parse(source.read(unitsFile));
  assert.equal(m.parameters.map(p=>p.name.getText()).join(),'scene,info,optics');
  const [atriumInit,subjectInit,rackInit,siteInit,otherInit,lastInit]=['atrium','subject','rack','site','other','last'].map(k=>local(m,k).initializer);
  const hasSurvey=t.bool('surveyListed'),hasHolo=t.bool('hologramListed'),opticCount=t.int('opticCount'),J=t.int('opticIndex');
  t.assume(le(0,opticCount),le(0,J));
  const focus=focusModel(t),machines=unitsEntries(t,m,units);
  const env={'info.survey':flag(hasSurvey),'info.holo':flag(hasHolo),'optics.length':num(opticCount),'bearing(sensor, rack)':flag('true'),...machines.env};
  for(const n of all(m,isFocus))env[n.getText()]=flag(focus.present(focus.read(n)));
  const values={'info.holo':{sort:'Int',code:HOLO,present:hasHolo},'info.focus?.[0]?.c':{sort:'Int',code:FOCUS0,present:focus.present(0)},
    'units.lobby[0]':num(LOBBY),'units.projects[0]':num(BAY)};
  let start,other,subjectSight,siteEntry;
  const g=guarded(t,source,m,'mountSensor',env,'none sensor gimbal name place order heading mount refresh optics attach settle subject rack site parked instrument sightSubject sightRim sightRack lamp lampTurn lampPlace lampMount clock update first result','81ebf102df59b8b38eedbb43f77831d22158a41397e0d933ab4e8d645c0fedbe',
    'info.survey and info.holo are present or absent (objects and arrays are truthy). optics.length is a nonnegative count and the loop is checked for one arbitrary optic index. '+
    'info.focus?.[k]?.c is present when the scene lists focus entries, k is below their count and entry k has a centre. units.lobby[0] and units.projects[0] are present or absent, so the guard is checked for a machine file with or without them; '+
    'the parked-site claim checks that the shipped machines.json lists both, so no shipped room reaches the missing-site case. '+
    'a ?? b is present when either is and takes a when a is present, and rack && bearing(sensor, rack) is present exactly when rack is, because bearing returns an object. The hologram, the first focus centre and the two machine entries are also coded as distinct integers to check which one is chosen. '+
    'Three.js Group, Mesh, CircleGeometry and MeshBasicMaterial construction, the name, position, rotation order and angle writes, add, attach (which keeps the world pose), updateMatrix and updateMatrixWorld are effects whose results the replay checks. '+
    'The update function is reviewed and accounted in rig-survey-update, so it is a hole here; the initial clock value is translated. '+
    'The replay executes mountSensor with Three.js in the six shipped rooms with the optics of each room.glb, and in the Fabrication Bay without its rack; the head must be the object that src/engine/room/orrery.test.ts finds by name. '+dressNote,{
      holes:[atriumInit,subjectInit,rackInit,siteInit,otherInit,lastInit,update],
      configure(f){f.thrown=(x,pc)=>{assert.equal(x.getText(),"new Error('Missing survey reference')");f.emit('throw',pc);};},
      step(k,f,n,pc){
        if(k==='sensor')f.vars.atrium=flag(t.bool('atrium',predicate(atriumInit,f.env())));
        if(k==='optics')return iteration(f,n,pc,lt(J,opticCount),'optic');
        if(k==='subject'||k==='rack'||k==='site')f.vars[k]=flag(t.bool(k+'Present',presence({subject:subjectInit,rack:rackInit,site:siteInit}[k],f.env())));
        if(k==='subject')subjectSight=t.int('subjectEntry',lower(subjectInit,optionals(subjectInit,values)).code);
        if(k==='site')siteEntry=t.int('siteEntry',lower(siteInit,{...values,atrium:f.vars.atrium}).code);
        if(k==='sightRack')other=t.bool('otherPresent',presence(otherInit,f.env()));
        if(k==='clock')start=t.real('clockStart',formula(lastInit,{}));
      }});
  const surveyed=and(hasSurvey,lt(0,opticCount)),subject=or(hasHolo,focus.present(0)),rack=focus.present(2);
  const site=ite(hasHolo,machines.flag('units.lobby[0]'),machines.flag('units.projects[0]'));
  const missing=or(not(subject),not(site),and(not(hasHolo),not(rack)));
  t.prove('The head is built and joins the scene exactly in a survey room with optics',
    and(eq(g.did('none'),not(surveyed)),occurred(g,'sensor gimbal name place order heading mount refresh optics subject rack site',surveyed)));
  t.prove('Each optic is attached to the head and its matrix is refreshed',and(eq(g.did('attach'),and(surveyed,lt(J,opticCount))),eq(g.did('settle'),g.did('attach'))));
  t.prove('The subject is the hologram when the scene has one and the first focus centre otherwise, and the rack is the third focus centre',
    and(eq(subjectSight,ite(hasHolo,HOLO,FOCUS0)),eq(g.get('subject'),subject),eq(g.get('rack'),rack)));
  t.prove('The atrium is the room with a hologram, and its parked site is the first lobby machine while elsewhere it is the first Fabrication Bay machine, both listed in the shipped machine file',
    and(eq(g.get('atrium'),hasHolo),eq(siteEntry,ite(hasHolo,LOBBY,BAY)),eq(g.get('site'),site),bool(machines.listed('units.lobby[0]')&&machines.listed('units.projects[0]'))));
  t.prove('A survey room without its subject, its machine site or, outside the atrium, its rack throws Missing survey reference',eq(g.did('throw'),and(surveyed,missing)));
  t.prove('A complete survey room sights its references, puts the lamp on the head, starts the clock below zero, runs the first update and returns the update',
    and(occurred(g,'parked instrument sightSubject sightRim sightRack lamp lampTurn lampPlace lampMount clock update first result',and(surveyed,not(missing))),lt(start,z),eq(other,rack)));
  const W=surveyMountReplay(source);
  t.goal('A survey room without its references throws after the head has joined the scene and taken the optics',
    and(g.did('throw'),g.did('mount'),g.did('attach'),bool(W.witness.error==='Missing survey reference'&&W.witness.headInScene&&W.witness.opticsMoved)),'sat','boundary');
  const good=r=>!r.error&&r.mounted===r.expected&&(r.mounted?r.found&&r.placed&&r.held&&r.drift<1e-9&&r.lamp&&r.facing&&r.subjectError<1e-9:r.untouched);
  t.prove('In every shipped room the head mounts exactly where the scene has a survey and the model has optics, as the object the room test looks up, at the survey centre in YXZ order with the optics where the room model has them and the lamp on its forward face, and the first update aims it at the subject',
    and(...W.rooms.map(r=>bool(good(r)))));
  t.facts={rooms:W.rooms.map(r=>({room:r.room,optics:r.optics,mounted:r.mounted,...(r.name?{name:r.name}:{})})),withoutRack:W.witness};
  return t;
}

export function rigSurveyUpdate(source){
  const t=new Theory('rig-survey-update','Survey update: snapping gain, clock, sight choice, blend keys and lamp colour','QF_LIRA');
  const up=updateOf(source),st=up.body.statements;
  assert.equal(up.parameters.map(p=>p.name.getText()).join(),'elapsed,marker');
  const gainInit=local(up,'gain').initializer,stamp=expression(st[1]),moves=st.slice(2,5).map(s=>expression(s).right);
  assert.equal(stamp.left.getText(),'last');
  const bInit=local(up,'b').initializer,cInit=local(up,'c').initializer;
  const schedule=['t','confirm','align'].map(k=>local(up,k).initializer),blend=local(up,'blend').initializer;
  const keys=st.slice(-3,-1).map(s=>{const c=expression(s).right;assert(ts.isCallExpression(c)&&c.expression.getText()==='blend'&&c.arguments.length===1);return c.arguments[0];});
  const paint=expression(st.at(-1));
  assert(ts.isCallExpression(paint)&&paint.expression.getText()==='lamp.material.color.setRGB'&&paint.arguments.length===3);
  const E=t.real('elapsed'),L=t.real('lastBefore'),marker=t.bool('markerPassed'),atrium=t.bool('atrium'),rack=t.bool('rackSighted');
  const env=strings(up,{elapsed:real(E),last:real(L),marker:flag(marker),atrium:flag(atrium),a:num(SUBJECT),rim:num(RIM),other:{sort:'Int',code:OTHER,present:rack}});
  let gain,picked,colour;
  const chosen=[];
  const g=guarded(t,source,up,'mountSensor.update',env,'gain stamp east north up sight pick phase confirm align blend yaw pitch lamp','566e162d73fd60435a879f55da26e4f339d0148db272a3782637b38a3f84737b',
    'elapsed and the closure clock last are reals; marker is present or absent (room/index.ts passes the target that the machines update returns, the position of a machine datum or undefined). '+expNote+' '+
    'other is present exactly when the rack was sighted (rig-survey-mount); the sights a, other, rim and target are coded as distinct integers, and a ?? b takes a when it is present. String literals are coded as distinct integers. '+
    'The instrument steps are translated in rig-survey-follow and rig-survey-gain, the phase in rig-survey-phase, the confirm and align weights in rig-survey-schedule and the blend in rig-survey-blend, so they are holes here and the lamp claim holds for any weights. '+
    'rig-survey-schedule takes the phase as an arbitrary real and works in exact real arithmetic: in doubles a weight a few ulps from a knot can round to 0 or 1, which is outside the model. '+easeNote+' '+
    'bearing, the rotation writes and setRGB are effects; setRGB stores its three channels in the working colour space. '+
    'The replay executes the real mountSensor and update with Three.js over two cycles at 60 frames per second in both survey rooms, with no marker and with a marker 0.5 m from the parked datum (given in three.js coordinates as B of the point), and checks the forward axis of the head against the held sight and the lamp colour. '+
    'The expected sights come from the data, not from the source: the parked datum is the first machines.json entry for the room id (the machine that machines.ts places there), and in the atrium the align sight is the centre of the first grab rail of the dais in blender/atrium.py, placed on the dais of the lobby scene.',{
      holes:[gainInit,stamp.right,...moves,bInit,cInit,...schedule,blend,...keys,...paint.arguments],
      step(k,f,n,pc){
        if(k==='gain')f.vars.gain=real(gain=t.real('gain',formula(gainInit,{...f.env(),...exponentials(t,gainInit,f.env(),'decay')})));
        if(k==='stamp')assign(f,stamp,pc,f.env());
        if(k==='sight')f.vars.target=num(TARGET);
        if(k==='pick')picked=[t.int('secondSight',lower(bInit,optionals(bInit,f.env())).code),t.int('thirdSight',lower(cInit,f.env()).code)];
        if(k==='confirm'||k==='align')f.vars[k]=real(t.real(k+'Weight'));
        if(k==='yaw'||k==='pitch')chosen.push(lower(keys[chosen.length],f.env()).code);
        if(k==='lamp')colour=paint.arguments.map((a,i)=>t.real('lamp'+['Red','Green','Blue'][i],formula(a,f.env())));
      }});
  const lit=or(lt('0.98',g.get('confirm')),lt('0.98',g.get('align')));
  t.prove('The gain is one exactly on the first call and when the clock does not advance',eq(eq(gain,u),or(le(E,L),lt(L,z))));
  t.prove('Each call records its time as the last time',eq(g.get('last'),E));
  t.prove('The second sight is the rack when it was sighted and the instrument otherwise, and the third is the rim in the atrium and the instrument elsewhere',
    and(eq(picked[0],ite(rack,OTHER,TARGET)),eq(picked[1],ite(atrium,RIM,TARGET))));
  t.prove('The yaw follows the angle blend and the pitch the elevation blend',and(eq(chosen[0],String(known.angle)),eq(chosen[1],String(known.elevation))));
  t.prove('The lamp is cyan (0.15, 1.65, 1.62) exactly while the confirm or align weight is above 0.98 and amber (2.4, 1.65, 0.23) otherwise',
    and(eq(colour[0],ite(lit,'0.15','2.4')),eq(colour[1],'1.65'),eq(colour[2],ite(lit,'1.62','0.23'))));
  const runs=surveyCycleReplay(source);
  const fine=r=>!r.error&&r.checked>0&&r.miss<1e-9&&r.wrongLamp===0&&r.cyan>0&&r.amber>0&&(r.room==='lobby'?r.railGap!==null&&r.railGap<1e-9:true);
  t.prove('Executed over two cycles at 60 frames per second in both survey rooms, with and without a marker, the head aims at the subject at rest and at the held sight on every hold, with the lamp amber at rest and cyan on the holds',
    and(bool(runs.length===4),...runs.map(r=>bool(fine(r)))));
  t.facts={runs:runs.map(({room,withMarker,period,frames,checked,cyan,amber,railGap,maxTurnPerFrame})=>({room,withMarker,period,frames,checked,cyan,amber,railGap,maxTurnPerFrame}))};
  return t;
}

export function rigSurveyGain(source){
  const t=new Theory('rig-survey-gain','Survey instrument gain between frames','QF_NIRA');
  const gainInit=local(updateOf(source),'gain').initializer;
  source.record('Survey instrument gain',[gainInit],undefined,'symbolic');
  const E=t.real('elapsed'),L=t.real('lastBefore'),env={elapsed:real(E),last:real(L)};
  const gain=t.real('gain',formula(gainInit,{...env,...exponentials(t,gainInit,env,'decay',true)}));
  const rate=mul('15.0',sub(E,L));
  t.prove('Between frames the instrument closes a fraction between 15 dt / (1 + 15 dt) and 15 dt of its distance for the time step dt',
    implies(and(le(z,L),lt(L,E)),and(lt(z,gain),lt(gain,u),le(gain,rate),le(rate,mul(gain,add(u,rate))))));
  return t;
}

export function rigSurveyFollow(source){
  const t=new Theory('rig-survey-follow','Survey instrument: each update moves the gain fraction of the way to the marker or the parked datum','QF_NRA');
  const steps=updateOf(source).body.statements.slice(2,5).map(expression),toThree=kitB(source);
  assert.deepEqual(steps.map(s=>s.left.getText()),['instrument[0]','instrument[1]','instrument[2]']);
  source.record('Survey instrument steps',steps,undefined,'symbolic');
  const gain=t.real('gain'),mk=['X','Y','Z'].map(k=>t.real('marker'+k));
  const parked=[0,1,2].map(i=>t.real('parked'+i)),old=[0,1,2].map(i=>t.real('instrument'+i));
  const base={'marker.x':real(mk[0]),'marker.y':real(mk[1]),'marker.z':real(mk[2])};
  [0,1,2].forEach(i=>{base['parked['+i+']']=real(parked[i]);base['instrument['+i+']']=real(old[i]);});
  const after=(i,present,g)=>{
    const e=steps[i],env={...base,marker:flag(present),gain:real(g)},v=formula(e.right,optionals(e.right,env)),K=ts.SyntaxKind,kind=e.operatorToken.kind;
    return kind===K.PlusEqualsToken?add(old[i],v):kind===K.MinusEqualsToken?sub(old[i],v):kind===K.EqualsToken?v:assert.fail('Unexpected instrument step');
  };
  const landed=[0,1,2].map(i=>t.real('landed'+i,after(i,'true','1.0')));
  t.prove('With gain one the instrument lands on the parked datum without a marker and on the point that B maps onto the marker with one',
    and(...[0,1,2].map(i=>eq(after(i,'false','1.0'),parked[i])),...toThree(landed).map((p,i)=>eq(p,mk[i]))));
  const goals={true:[mk[0],neg(mk[2]),mk[1]],false:parked};
  t.prove('Each update keeps the fraction one minus the gain of the remaining distance to the goal',
    and(...['true','false'].flatMap(p=>[0,1,2].map(i=>eq(sub(after(i,p,gain),goals[p][i]),mul(sub(u,gain),sub(old[i],goals[p][i])))))));
  return t;
}

export function rigSurveyPhase(source){
  const t=new Theory('rig-survey-phase','Survey cycle phase in the atrium and the Fabrication Bay','QF_LIRA');
  const phaseInit=local(updateOf(source),'t').initializer;
  source.record('Survey cycle phase',[phaseInit],undefined,'symbolic');
  const E=t.real('elapsed'),atrium=t.bool('atrium');
  const phase=remainder(t,phaseInit,{elapsed:real(E),atrium:flag(atrium)},'surveyPhase'),M=t.int('cycles');
  t.prove('In the atrium the phase is the time since the start of the current 20 s cycle',implies(and(atrium,cycleOf(E,M,'20.0')),eq(phase,sinceCycle(E,M,'20.0'))));
  t.prove('In the Fabrication Bay the phase is the time since the start of the current 17 s cycle',implies(and(not(atrium),cycleOf(E,M,'17.0')),eq(phase,sinceCycle(E,M,'17.0'))));
  return t;
}

export function rigSurveySchedule(source){
  const t=new Theory('rig-survey-schedule','Survey sighting schedule: confirm and align weights in the atrium and the Fabrication Bay','QF_NRA');
  const up=updateOf(source),[confirmInit,alignInit]=['confirm','align'].map(k=>local(up,k).initializer);
  source.record('Survey sighting schedule',[confirmInit,alignInit],undefined,'symbolic');
  const phase=t.real('phase'),atrium=t.bool('atrium'),env={t:real(phase),atrium:flag(atrium)};
  const weights={...env,...easings(t,source,confirmInit,env,'confirmEase',true),...easings(t,source,alignInit,env,'alignEase',true)};
  const CF=t.real('confirm',formula(confirmInit,weights)),AL=t.real('align',formula(alignInit,weights));
  const at=(lo,hi,open=false)=>and(le(lo,phase),(open?lt:le)(phase,hi));
  const both=(c,a)=>and(eq(CF,c),eq(AL,a));
  const exactly=(W,rise,fall,full,drop)=>and(eq(eq(W,z),or(le(phase,rise),le(fall,phase))),eq(eq(W,u),at(full,drop)));
  t.prove('In the atrium the confirm weight is zero exactly up to 1 s and from 7.85 s of each cycle and one exactly from 2.2 s to 6 s',
    implies(atrium,exactly(CF,'1.0','7.85','2.2','6.0')));
  t.prove('In the atrium the align weight is zero exactly up to 10 s and from 18.7 s of each cycle and one exactly from 11.9 s to 16.25 s',
    implies(atrium,exactly(AL,'10.0','18.7','11.9','16.25')));
  t.prove('In the Fabrication Bay the confirm weight is zero exactly up to 1.08 s and from 10 s of each cycle and one exactly from 3.04 s to 8 s',
    implies(not(atrium),exactly(CF,'1.08','10.0','3.04','8.0')));
  t.prove('In the Fabrication Bay the align weight is zero exactly up to 3 s and from 7.53 s of each cycle and one exactly from 4 s to 6.25 s',
    implies(not(atrium),exactly(AL,'3.0','7.53','4.0','6.25')));
  t.prove('Both weights stay within the unit interval',and(between(CF,z,u),between(AL,z,u)));
  t.prove('In the atrium the confirm and align weights never overlap',implies(atrium,or(eq(CF,z),eq(AL,z))));
  t.prove('In the Fabrication Bay the align weight never exceeds the confirm weight',implies(not(atrium),le(AL,CF)));
  t.prove('Both weights are zero in the first second and the last 1.3 s of each 20 s atrium cycle, and in the first 1.08 s and the last 7 s of each 17 s Fabrication Bay cycle',
    and(implies(and(atrium,or(at(z,u),at('18.7','20.0',true))),both(z,z)),implies(and(not(atrium),or(at(z,'1.08'),at('10.0','17.0',true))),both(z,z))));
  t.prove('The atrium holds the confirm sight from 2.2 s to 6 s and the align sight from 11.9 s to 16.25 s of each cycle',
    and(implies(and(atrium,at('2.2','6.0')),both(u,z)),implies(and(atrium,at('11.9','16.25')),both(z,u))));
  t.prove('The Fabrication Bay holds both weights at one from 4 s to 6.25 s and the confirm weight alone from 7.53 s to 8 s of each cycle',
    and(implies(and(not(atrium),at('4.0','6.25')),both(u,u)),implies(and(not(atrium),at('7.53','8.0')),both(u,z))));
  return t;
}

export function rigSurveyBlend(source){
  const t=new Theory('rig-survey-blend','Survey blend: the gimbal angles as weighted sums of the three sights','QF_NRA');
  const blend=local(updateOf(source),'blend').initializer;
  assert(ts.isArrowFunction(blend)&&blend.parameters.length===1&&blend.parameters[0].name.getText()==='k');
  source.review('Survey blend',[blend],'965d21c0fdcd6e158a21f96942697aa5efda8e1f4d432c05aee2d56d5d7c84e3',[blend.body]);
  const [A,B,C,cf,al]=['subjectSight','secondSight','thirdSight','confirm','align'].map(k=>t.real(k)),atrium=t.bool('atrium');
  const value=(room,c,a)=>formula(blend.body,{'a[k]':real(A),'b[k]':real(B),'c[k]':real(C),confirm:real(c),align:real(a),atrium:flag(room)});
  t.prove('With both weights zero the blend is the subject sight',eq(value(atrium,z,z),A));
  t.prove('With the confirm weight one and the align weight zero the blend is the second sight',eq(value(atrium,u,z),B));
  t.prove('In the atrium with the align weight one and the confirm weight zero the blend is the third sight',eq(value('true',z,u),C));
  t.prove('In the Fabrication Bay with both weights one the blend is the third sight',eq(value('false',u,u),C));
  t.prove('The blend weighs the sights by 1 - confirm - align, confirm and align in the atrium and by 1 - confirm, confirm - align and align in the Fabrication Bay',
    and(eq(value('true',cf,al),add(mul(sub(sub(u,cf),al),A),add(mul(cf,B),mul(al,C)))),eq(value('false',cf,al),add(mul(sub(u,cf),A),add(mul(sub(cf,al),B),mul(al,C))))));
  source.account(t,blend,'mountSensor.update.blend','body',{notes:'Body: the arrow body is translated in exact reals with a[k], b[k] and c[k] arbitrary reals for either key, confirm and align arbitrary reals and atrium a Boolean. '+
    'rig-survey-schedule proves that both weights lie in [0, 1], never overlap in the atrium and keep align at most confirm in the Fabrication Bay, so the three weights of the last claim are nonnegative and sum to one: each gimbal angle is a convex combination of the angles of the sights. '+
    'bearing returns every angle within half a turn of the same azimuth (rig-survey-bearing), so the angles are blended on the side of the head that faces its azimuth. The replay of rig-survey-update executes the blend on every frame of two cycles in both survey rooms.'});
  return t;
}

export function rigBenchSwitch(source){
  const t=new Theory('rig-bench-switch','Asset bench address switches: parsed values, defaults and the NaN boundary','QF_LRA');
  const reader=local(source.tree(benchFile),'num').initializer;
  assert(ts.isArrowFunction(reader)&&reader.parameters.map(p=>p.name.getText()).join()==='k,d');
  source.review('Asset bench switch reader',[reader],'b8f58114eb939d095b06d19271002f74df7b6faf7ddb38c05e26c7910378ec7f',[reader.body]);
  const present=t.bool('switchPresent'),parsed=t.real('parsedValue'),parsedNaN=t.bool('parsedNaN'),dflt=t.real('defaultValue'),dev=t.bool('developmentFlag');
  t.assume(implies(present,dev));
  const value=t.real('switchValue',formula(reader.body,{'Q.has(k)':flag(present),'parseFloat(Q.get(k))':real(parsed),d:real(dflt)}));
  const nan=t.bool('switchNaN',lower(reader.body,{'Q.has(k)':flag(present),'parseFloat(Q.get(k))':flag(parsedNaN),d:flag('false')}).code);
  t.prove('A switch present in the address gives its parsed value and an absent one the default',eq(value,ite(present,parsed,dflt)));
  t.prove('Without the development flag every bench switch takes its default and is never NaN',implies(not(dev),and(eq(value,dflt),not(nan))));
  t.goal('A present switch that does not parse as a number gives NaN instead of the default',and(present,parsedNaN,nan),'sat','boundary');
  const R=switchReplay(source);
  t.prove('Executed with the real params of dev.js for every switch the page reads, a set development flag gives parseFloat of the address value and an unset one the page default',
    and(...R.results.map(r=>bool(r.same&&(r.DEV||r.defaults)))));
  source.account(t,reader,'num','body',{notes:'Body: the arrow body is translated with Q.has(k) a Boolean, parseFloat(Q.get(k)) an arbitrary real and the default d a real; a second translation of the same conditional tracks NaN, which parseFloat returns for text that does not start with a number. '+
    'Every call passes a numeric literal default, so d is never NaN. Q = params() of dev.js: host-switches proves that with the development flag off (no development host and no development build) the shipped public list keeps no address switch, assumed here as present => development flag. '+
    'The replay executes the real line 8 declaration with the real PUBLIC_KEYS, paramsFor and params of dev.js, with the flag set and unset, for every num call of the page (its keys and literal defaults) and several address strings, including non-numeric values. '+
    'The kit num of kit/index.ts falls back to the default for such values; this reader does not. The page is built only by the review build of vite.config.ts and no shipped page links to it.'});
  t.facts={switches:R.keys,defaults:R.defaults,nanWithFlag:R.results.filter(r=>r.nan).map(r=>r.search),kitNumOnText:R.kitNumOnText};
  return t;
}

export function rigBenchPanel(source){
  const t=new Theory('rig-bench-panel','Asset bench studio panels','QF_LIA');
  const tree=source.tree(benchFile),panel=local(tree,'panel').initializer;
  assert(ts.isArrowFunction(panel)&&panel.parameters.map(p=>p.name.getText()).join()==='w,h,col,pos');
  const R=panelReplay(source);
  t.prove("Each studio panel is one double-sided plane of its call's width and height, added to the studio in call order",
    bool(!R.failed&&R.count===R.specs.length&&R.rows.every(r=>r.shape)));
  t.prove("Each panel has its call's colour and position and its plane faces the origin",bool(!R.failed&&R.rows.length>0&&R.rows.every(r=>r.looks)));
  source.record('Asset bench studio',[local(tree,'panel').parent.parent,...calls(tree,'panel').map(c=>c.parent)],undefined,'executed');
  source.account(t,panel,'panel','finite',{notes:'Finite: panel is a module-local arrow that only the three calls on the next line of the page call. The replay executes the real declaration and that line with Three.js and the kit V, and compares each new mesh with the literal arguments of its call: '+
    'a PlaneGeometry of that width and height, a double-sided MeshBasicMaterial of that colour, that position, and the plane normal (+z after Object3D.lookAt) pointing at the origin within 1e-12. The studio only feeds PMREMGenerator.fromScene, which is not executed.'});
  t.facts={panels:R.specs};
  return t;
}

export function rigBenchLoop(source){
  const t=new Theory('rig-bench-loop','Asset bench frame loop, readiness and mode','QF_LIRA');
  const tree=source.tree(benchFile),cb=call(tree,'renderer.setAnimationLoop').arguments[0];
  assert(ts.isArrowFunction(cb)&&cb.parameters.length===0&&ts.isBlock(cb.body)&&cb.body.statements.length===4);
  const [advance,publish,fly,draw]=cb.body.statements.map(expression);
  assert(ts.isCallExpression(fly)&&fly.expression.getText()==='drone.update'&&ts.isCallExpression(draw)&&draw.expression.getText()==='renderer.render'&&draw.arguments.length===2);
  const probe=tree.statements.find(s=>ts.isExpressionStatement(s)&&ts.isBinaryExpression(s.expression)&&s.expression.left.getText()==='window.__lobby');
  assert(probe&&ts.isObjectLiteralExpression(probe.expression.right));
  const ready=effectValue(probe.expression.right,'ready'),mode=effectValue(probe.expression.right,'mode');
  assert(ts.isArrowFunction(ready)&&ts.isArrowFunction(mode)&&ready.parameters.length===0&&mode.parameters.length===0);
  const clock=local(tree,'t');
  assert(clock.parent.flags&ts.NodeFlags.Let);
  const T=t.real('benchClock');
  const env={t:real(T),'uTime.value':real(t.real('timeBefore')),scene:num(SCENE),camera:num(CAMERA),studio:num(STUDIO)};
  let flown,drawn;
  const g=guarded(t,source,cb,'asset frame loop',env,'advance publish fly draw','3f0ffa7c2d5f0b745370be76923b5bc054c6edddeab29ab9bbe5fc22b6b0a9d4',
    'Control: the callback that renderer.setAnimationLoop calls once per display frame. t and uTime.value are reals; the step 1 / 60 is translated. drone.update and renderer.render are effects whose arguments are translated; scene, camera and studio are coded as distinct integers. '+
    'The drone of src/engine/drone.ts is not proved: its update(t) is assumed to pose the drone for the clock t and nothing more. '+
    'The replay executes the real let t = 0 statement, the setAnimationLoop statement and the window.__lobby statement with the kit uTime and a recording renderer and drone for 300 frames.',{
      holes:[advance.right,publish.right,...fly.arguments,...draw.arguments],
      step(k,f,n,pc){
        if(k==='advance'||k==='publish')assign(f,expression(n),pc,f.env());
        if(k==='fly')flown=t.real('droneClock',formula(fly.arguments[0],f.env()));
        if(k==='draw')drawn=draw.arguments.map((a,i)=>t.int('drawn'+i,lower(a,f.env()).code));
      }});
  const next=g.get('t');
  t.prove('Each frame advances the bench clock by 1/60 s and publishes the new clock to the shared time uniform',and(eq(next,add(T,div(u,'60.0'))),eq(g.get('uTime.value'),next)));
  t.prove('Each frame flies the drone at the new clock and then draws the bench scene through the bench camera',
    and(occurred(g,'advance publish fly draw'),eq(flown,next),eq(drawn[0],SCENE),eq(drawn[1],CAMERA)));
  source.review('Asset bench readiness',[ready],'db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',[ready.body]);
  const readiness=t.real('readiness',formula(ready.body,{t:real(T)}));
  t.prove('The bench reports ready (1) once its clock has passed 4 s and half ready (0.5) before',eq(readiness,ite(lt('4.0',T),u,'0.5')));
  source.record('Asset bench clock start and step',[clock.parent.parent,advance],undefined,'translated');
  const frames=t.int('frames'),start=t.real('clockStart',formula(clock.initializer,{}));
  const later=t.real('clockAfterFrames',add(start,mul(op('to_real',frames),formula(advance.right,{}))));
  const readyLater=t.real('readinessAfterFrames',formula(ready.body,{t:real(later)}));
  t.prove('Counting frames from the starting clock, the bench turns ready exactly from frame 241',implies(le(0,frames),eq(eq(readyLater,u),lt(240,frames))));
  const L=loopReplay(source);
  t.prove('The bench mode is a fresh record naming the drone, the asset that the bench builds with createDrone',
    bool(!L.failed&&L.fresh&&Object.keys(L.mode).join()==='asset'&&L.mode.asset===L.asset));
  t.prove('Executed for 300 frames, the clock reaches the time uniform and the drone on every frame, every frame draws the bench scene, and the bench is half ready until frame 240 and ready from frame 241',
    bool(!L.failed&&L.before===0.5&&L.first===241&&L.published&&L.flown&&L.drawn));
  source.record('Asset bench loop and probe',[clock.parent.parent,call(tree,'renderer.setAnimationLoop').parent,probe],undefined,'executed');
  source.account(t,ready,'ready','body',{notes:'Body: the arrow body is translated with the bench clock t as a real. The clock starts at the translated initializer of let t = 0 and grows by the translated step 1 / 60 per frame, so after n frames it is n/60 in exact reals. '+
    'The replay confirms frame 241 in floating point: t is 3.9999999999999907 after 240 frames.'});
  source.account(t,mode,'mode','finite',{notes:'Finite: mode takes no arguments, so its one input is executed. The replay calls it twice and compares the results with each other and with the module of the createDrone import, the asset the bench builds.'});
  t.facts={readyFrame:L.first,clockAt240:L.clockAt240,clockAt241:L.clockAt241,mode:L.mode};
  return t;
}

export function rigs(source){
  return [rigArmReadings(source),rigArmMount(source),rigArmCycle(source),rigSurveyBearing(source),rigSurveyMount(source),rigSurveyUpdate(source),
    rigSurveyGain(source),rigSurveyFollow(source),rigSurveyPhase(source),rigSurveySchedule(source),rigSurveyBlend(source),rigBenchSwitch(source),rigBenchPanel(source),rigBenchLoop(source)];
}
