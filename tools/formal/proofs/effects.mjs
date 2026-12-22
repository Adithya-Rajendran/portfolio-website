// Reader openings (the project tile assembly and the received reading flow) and the temporal antialiasing filter.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fn, local, one, all, fragment, parse } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, ite, implies, between } from '../lib/logic.mjs';
import { real, flag, num, lower } from '../lib/translate.mjs';
import { z, u, add, sub, mul, div, le, lt, min, max, abs, formula } from '../lib/scalars.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { expression, effectValue } from '../lib/control.mjs';
import { Glsl, statement, constant, symbol, vector, truth } from '../lib/fx-glsl.mjs';

const assemblyFile='src/engine/opening/assembly.ts',receiveFile='src/engine/opening/receive.ts',temporalFile='src/engine/temporal.ts';
const readerFile='src/engine/reader3d.ts',kitFile='src/engine/kit/index.ts',canvasFile='src/engine/kit/canvas.ts',motionFile='src/engine/kit/motion.ts';
const programsFile='src/engine/programs.ts',roomFile='src/engine/room/index.ts',contentFile='public/content.json';

const DIGITS=30;
const exact=n=>{
  assert(Number.isFinite(n),'Expected a finite number');
  if(n<0)return op('-',exact(-n));
  const s=String(n);
  if(/^\d+(?:\.\d+)?$/.test(s))return s.includes('.')?s:s+'.0';
  return n.toFixed(DIGITS).replace(/0+$/,'').replace(/\.$/,'.0');
};
const observed=(t,x,name)=>Number.isFinite(x)?exact(x):t.real(name);
const stmt=(tree,name)=>local(tree,name).parent.parent;
const methodOf=(scope,name)=>one(scope,n=>ts.isMethodDeclaration(n)&&n.name.getText()===name,'method '+name);
const classOf=(tree,name)=>one(tree,n=>ts.isClassDeclaration(n)&&n.name?.text===name,'class '+name);
const round=x=>Number(x.toFixed(6));
const attempt=(f,fallback)=>{try{return f();}catch{return fallback;}};
function seeded(seed){
  let a=seed>>>0;
  return ()=>{
    a=a+0x6D2B79F5>>>0;
    let x=Math.imul(a^a>>>15,1|a);
    x=x+Math.imul(x^x>>>7,61|x)^x;
    return ((x^x>>>14)>>>0)/4294967296;
  };
}

const contract=(s,c)=>[between(s,z,u),implies(eq(c,z),eq(s,z)),implies(eq(c,u),eq(s,u)),le(s,mul('1.5',c)),le(sub(u,s),mul('1.5',sub(u,c))),
  implies(lt(z,c),lt(z,s)),implies(lt(c,u),lt(s,u))];

function rampParts(source){
  const reader=source.tree(readerFile),motion=source.tree(motionFile);
  assert.equal(local(reader,'ramp').initializer.getText(),'(t: number, [a, b]: Span): number => smoothstep(a, b, t)');
  const step=local(motion,'smoothstep').initializer;
  assert.equal(step.body.getText(),'smooth01(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1))');
  const smooth=local(motion,'smooth01').initializer;
  assert.equal(smooth.parameters.map(p=>p.name.getText()).join(),'x');
  return {ratio:step.body.arguments[0],smooth01:smooth.body};
}
function spanOf(node,spans){
  if(ts.isArrayLiteralExpression(node))return node.elements;
  assert(ts.isIdentifier(node)&&spans[node.text],'Unknown span '+node.getText());
  return spans[node.text].elements;
}
function ramped(t,source,call,env,name,spans={}){
  assert(ts.isCallExpression(call)&&call.expression.getText()==='ramp'&&call.arguments.length===2,'Expected a ramp call '+call.getText());
  const {ratio}=rampParts(source),[a,b]=spanOf(call.arguments[1],spans).map(k=>formula(k,{}));
  const time=formula(call.arguments[0],env);
  const c=t.real(name+'Ratio',formula(ratio,{t:real(time),a:real(a),b:real(b)}));
  const s=t.real(name);
  t.assume(...contract(s,c));
  return {s,c,a,b};
}
function exactRamp(t,source,time,[a,b],name){
  const {ratio,smooth01}=rampParts(source);
  const c=t.real(name+'Ratio',formula(ratio,{t:real(time),a:real(a),b:real(b)}));
  return t.real(name,formula(smooth01,{x:real(c)}));
}
function holdTime(t,source,act,name){
  const reader=source.tree(readerFile),hold=local(reader,'hold');
  assert.equal(hold.parent.getText(),'const w = way, hold = w.ACT[0] + 0.72 * (w.ACT[1] - w.ACT[0])');
  const wait=one(reader,n=>ts.isIfStatement(n)&&n.thenStatement.getText()==='t0 = t - hold / rate;','clock hold');
  assert.equal(wait.expression.getText(),"state === 'scanning' && w.waits && !ready && !immediate && (t - t0) * rate > hold");
  assert(all(reader,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='T').some(d=>d.initializer.getText()==='(t - t0) * rate'));
  const [a0,a1]=[0,1].map(i=>observed(t,act?.[i],name+'Act'+i));
  return t.real(name,formula(hold.initializer,{'w.ACT[0]':real(a0),'w.ACT[1]':real(a1)}));
}

function assign(f,expr,pc,env){
  assert(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.EqualsToken,'Expected an assignment '+expr.getText());
  const key=expr.left.getText(),old=f.vars[key];
  assert(old,'No symbolic value for '+key);
  const value=old.sort==='Int'?lower(expr.right,env).code:formula(expr.right,env,old.sort);
  f.set(key,{sort:old.sort,code:value},pc);
  return value;
}
function released(call,ids){
  if(ts.isCallExpression(call)){
    const callee=call.expression;
    if(ts.isIdentifier(callee)&&callee.text==='retire'&&call.arguments.length===1)return {verb:'retire',target:ids[call.arguments[0].getText()]??0};
    if(ts.isPropertyAccessExpression(callee)&&call.arguments.length===0){
      const verb={dispose:'dispose',removeFromParent:'detach'}[callee.name.text];
      if(verb)return {verb,target:ids[callee.expression.getText()]??0};
    }
  }
  return {verb:'other',target:0};
}
const tally=(f,effects,verb,target)=>{
  const terms=effects.filter(e=>e.verb===verb&&e.target===target).map(e=>ite(f.did(e.key),'1','0'));
  return terms.length===0?'0':terms.length===1?terms[0]:op('+',...terms);
};

function kitConstants(source){
  const kit=source.tree(kitFile);
  return fragment(['ADD','GLOW','VERT_UV','VERT_CLIP','CY'].map(k=>stmt(kit,k)),['GLOW','VERT_UV','VERT_CLIP','CY','GOLD'],{THREE});
}
function readerParts(source){
  const reader=source.tree(readerFile),motion=source.tree(motionFile),{GLOW,VERT_UV}=kitConstants(source);
  const {smoothstep}=fragment(['smooth01','smoothstep'].map(k=>stmt(motion,k)),['smoothstep'],{THREE});
  const {light,ramp}=fragment(['light','ramp'].map(k=>stmt(reader,k)),['light','ramp'],{THREE,GLOW,VERT_UV,smoothstep});
  const {ease,setClock}=fragment([fn(reader,'ease')],['ease','setClock'],{},'let dt = 1 / 60, still = false;\nfunction setClock(step, reduced) { dt = step; still = reduced; }');
  return {light,ramp,ease,setClock};
}
function panelOrder(source){
  const order=one(source.tree(readerFile),n=>ts.isBinaryExpression(n)&&n.left.getText()==='panel.renderOrder','panel render order').right;
  assert(ts.isNumericLiteral(order));
  return Number(order.text);
}
const advance=text=>text.length?13*text.length+5:0;
function canvasHost(){
  const log=[];
  const document={createElement(tag){
    const canvas={tag,width:300,height:150,getContext(kind){
      if(kind!=='2d')return null;
      const c={canvas,fillStyle:'#000000',font:'10px sans-serif',letterSpacing:'0px',textBaseline:'alphabetic',
        fillRect(...a){log.push({op:'rect',style:c.fillStyle,args:a});},
        fillText(text,x,y){log.push({op:'text',style:c.fillStyle,text,x,y,font:c.font,spacing:c.letterSpacing,baseline:c.textBaseline});},
        measureText(text){return {width:advance(String(text))};}};
      return c;
    }};
    return canvas;
  }};
  return {document,log};
}
function canvasParts(source,document){
  const tree=source.tree(canvasFile);
  return fragment([stmt(tree,'SANS'),fn(tree,'canvas2d'),fn(tree,'canvasTexture'),fn(tree,'spacing')],['SANS','canvas2d','canvasTexture','spacing'],{THREE,document});
}
function recordingPanel(){
  const touched=new Set(),added=[];
  const host=new Proxy({},{get(_,key){touched.add(String(key));return key==='add'?(...xs)=>{added.push(...xs);}:undefined;}});
  return {host,touched,added};
}
function lightRecorder(light){
  const calls=[];
  return {calls,light:(f,uniforms,extra)=>{const m=light(f,uniforms,extra);calls.push({f,uniforms,extra,m});return m;}};
}
function kitUniforms(phone=0){
  return {uSize:{value:new THREE.Vector2(800,500)},uPhone:{value:phone},uOpen:{value:0},uFrom:{value:0},uReveal:{value:0},uHead:{value:52},uVeil:{value:1}};
}
function assemblyBuild(source,panel){
  const {CY,GOLD}=kitConstants(source),reader=readerParts(source);
  const {createAssembly}=fragment([fn(source.tree(assemblyFile),'createAssembly')],['createAssembly'],{THREE,CY,GOLD});
  const rec=lightRecorder(reader.light),kit={panel,...kitUniforms(),light:rec.light,ramp:reader.ramp};
  return {kit,opening:attempt(()=>createAssembly(kit),null),lights:rec.calls,reader};
}
function receiveParts(source,document){
  const tree=source.tree(receiveFile),{CY,GOLD}=kitConstants(source),canvas=canvasParts(source,document);
  return fragment([stmt(tree,'ACT'),fn(tree,'labelTex'),fn(tree,'createReceive')],['createReceive','labelTex'],{THREE,CY,GOLD,...canvas});
}
function receiveBuild(source,panel,text={receiving:'RECEIVING',mark:'LOBBY'}){
  const host=canvasHost(),reader=readerParts(source),{createReceive}=receiveParts(source,host.document);
  const rec=lightRecorder(reader.light),kit={panel,...kitUniforms(),light:rec.light,ramp:reader.ramp,ease:reader.ease,text};
  return {kit,opening:attempt(()=>createReceive(kit),null),lights:rec.calls,log:host.log,reader};
}

const glowBlend=m=>!!m&&m.transparent===true&&m.blending===THREE.CustomBlending&&m.blendEquation===THREE.AddEquation&&
  m.blendSrc===THREE.SrcAlphaFactor&&m.blendDst===THREE.OneFactor;
const white=()=>vector(...[0,1,2].map(()=>constant({n:1n,d:1n})));
function addedLight(g,shader,scope){
  const {operator,node}=statement(shader,'gl_FragColor');
  const v=operator==='='?g.value(node,scope):null;
  return v?.kind==='vec'&&v.items.length===4?v.items.slice(0,3).map(c=>op('*',c.code,v.items[3].code)):null;
}
const blendNote='The light a fragment adds to the frame follows the GLOW blending of the reader light, checked on the executed material: gl_FragColor.rgb times gl_FragColor.a. The colour assembled by the untranslated shader lines enters the gl_FragColor line linearly and is bound to white there, so the translated line gives the gain applied to that colour.';
const glslNote='The claimed shader lines are translated from the executed shader strings by lib/fx-glsl.mjs with exact constants: GLSL built-ins follow their GLSL ES 3.00 definitions, floor and fract use integer witnesses, smoothstep follows the courier-ease contract, and pow(x, y) for a constant y >= 1 on [0, 1] is replaced by the real power facts 0 <= pow <= x, pow(0) = 0, pow(1) = 1, pow > 0 for x > 0 and, for y > 1, pow < x inside (0, 1). Lines no claim uses are not translated, and float32 precision is outside the model.';
const threeNote='Three.js 0.181 runs in Node without a WebGL context: construction, scene-graph edits, attribute sharing and dispose events are the real library code; nothing is drawn.';
const rampNote='ramp(t, [a, b]) is the reader3d.ts arrow smoothstep(a, b, t) of kit/motion.ts, both pinned by their text. The clamp is translated with the knots read from the call, and smooth01 of the clamped ratio is replaced by its contract (range [0, 1], fixed ends, slope at most 1.5 at both ends, strictly inside for a ratio strictly inside), proved for every input in courier-ease. Exact real arithmetic; floating point is outside the model.';
const easeNote='ease(u, to, k) is the reader3d.ts function, pinned by its text: u.value = still || |to - u.value| < 1e-3 ? to : u.value + (to - u.value) (1 - (1 - k)^(60 dt)), where the reader update clamps dt to [0, 0.1] and the flow passes k = 0.25. For k in (0, 1) and dt >= 0 the factor lies in [0, 1), so the eased value lies between the old value and the target, and it equals the target under reduced motion or within 0.001 of it. That contract is assumed here and the executed function is replayed on a grid of values. The level starts at 0 and only moves toward a target of 0 or 1, so it stays in [0, 1].';

export function effectsAssembly(source){
  const t=new Theory('fx-assembly','Project tile opening: construction, progress, visibility, veil, clock hold and release','QF_NIRA');
  const tree=source.tree(assemblyFile),root=fn(tree,'createAssembly');
  const [lay,update,shape,dispose]=['lay','update','shape','dispose'].map(k=>methodOf(root,k));
  const retire=dispose.parameters[0].initializer;
  const rec=recordingPanel(),run=assemblyBuild(source,rec.host),o=run.opening,[call]=run.lights,mesh=rec.added[0];
  const plane=new THREE.PlaneGeometry(),g=mesh?.geometry;
  const sameValues=(x,y)=>!!x&&!!y&&x.count===y.count&&x.itemSize===y.itemSize&&[...x.array].every((v,i)=>v===y.array[i]);
  const shaders=!!call&&typeof call.f==='string'&&typeof call.extra?.vertexShader==='string';
  const built={
    added:rec.added.length===1&&mesh instanceof THREE.Mesh&&[...rec.touched].every(k=>k==='add'),
    hidden:mesh?.visible===false&&mesh?.frustumCulled===false,
    geometry:g instanceof THREE.InstancedBufferGeometry&&sameValues(g.attributes.position,plane.attributes.position)&&
      sameValues(g.attributes.uv,plane.attributes.uv)&&sameValues(g.index,plane.index)&&Object.keys(g.attributes).join()==='position,uv',
    light:run.lights.length===1&&mesh?.material===call?.m&&shaders&&Object.keys(call.uniforms).join()==='progress,uPhone,uSize'&&
      call.uniforms.uPhone===run.kit.uPhone&&call.uniforms.uSize===run.kit.uSize&&call.uniforms.progress?.value===0&&
      Object.keys(call.extra).join()==='vertexShader,depthTest'&&call.extra.depthTest===false&&
      call.m.vertexShader===call.extra.vertexShader&&call.m.fragmentShader===call.f&&call.m.depthTest===false,
    returned:!!o&&o.asks===false&&o.waits===true&&o.word===null&&o.from===0&&['lay','update','shape','dispose'].every(k=>typeof o[k]==='function'),
  };
  t.prove('Construction adds one hidden and never culled mesh of instanced plane tiles to the panel and touches nothing else on it',
    String(built.added&&built.hidden&&built.geometry));
  const order=observed(t,mesh?.renderOrder,'tileOrder');
  t.prove('The tile material is one light call with both tile shaders, the shared phone and size uniforms, its own progress uniform and no depth test, drawn after the panel',
    and(String(built.light),lt(exact(panelOrder(source)),order)));
  t.prove('The opening needs no prompt and no word, waits for content and unfolds the panel upward from its lower edge',String(built.returned));
  source.account(t,root,'createAssembly','body',{notes:'Parametricity: createAssembly never branches. It reads panel, uSize, uVeil, uPhone, light and ramp from the kit and only stores or passes them on: panel.add receives the new mesh, light receives the shaders and the uniform objects, and the returned closures capture the rest. One execution with real Three.js, the real reader3d light and a recording panel therefore characterizes every call. The geometry, uniforms, material and the prompt, wait, word and unfold-origin fields are checked on the executed objects. The ACT span feeds the clock hold claim, REVEAL the veil claim, and UNFOLD, the instance count and the executed shader strings feed fx-tiles. '+glslNote+' '+blendNote+' '+threeNote});
  const [progressStmt,visibleStmt]=update.body.statements.map(expression);
  const on=t.bool('on'),T=t.real('clock');
  let R;
  const up=guarded(t,source,update,'createAssembly.update',{on:flag(on),T:real(T),'progress.value':real(t.real('progressBefore')),'parts.visible':flag(t.bool('tilesWereShown'))},
    'progress visible','480df86d94433e7cf3d2fe71d214ac76ad1ba9937ee11da0cb1249a8b8fcc219',rampNote+' reader3d calls update on every opening each frame with on true only for the current one, and passes the same clock T to shape.',{
      holes:[progressStmt.right,visibleStmt.right],
      step(k,f,n,pc){
        const env=f.env();
        if(k==='progress'){
          const ramp=one(progressStmt.right,x=>ts.isCallExpression(x)&&x.expression.getText()==='ramp','tile ramp');
          R=ramped(t,source,ramp,env,'tileRamp');env[ramp.getText()]=real(R.s);
        }
        assign(f,expression(n),pc,env);
      }});
  const P=up.get('progress.value'),shown=up.get('parts.visible');
  t.prove('Update holds the tile progress at zero when off and drives it through the ramp over [0, 1.56] when on',
    and(implies(not(on),eq(P,z)),implies(and(on,le(T,z)),eq(P,z)),implies(and(on,lt(z,T),lt(T,'1.56')),and(lt(z,P),lt(P,u))),implies(and(on,le('1.56',T)),eq(P,u))));
  t.prove('The tiles are shown exactly while the opening is on and its clock is strictly inside (0, 1.56)',eq(shown,and(on,lt(z,T),lt(T,'1.56'))));
  const veilStmt=expression(shape.body.statements[0]);
  const sh=guarded(t,source,shape,'createAssembly.shape',{T:real(T),'uVeil.value':real(t.real('veilBefore'))},'veil','be0fd78c5054885c1450f438a64f989c1010332a8c1b035477281973c9e6ff4b',
    rampNote+' reader3d sets uVeil to 1 (or to a closing pose value) each frame before it calls shape(T), and only while the panel is visible.',{
      holes:[veilStmt.right],
      step(k,f,n,pc){const env=f.env(),V=ramped(t,source,veilStmt.right,env,'veilRamp');env[veilStmt.right.getText()]=real(V.s);assign(f,expression(n),pc,env);}});
  const veil=sh.get('uVeil.value');
  t.prove('The veil is clear up to T = 0.89, rises strictly in between and is opaque from T = 1.36',
    and(implies(le(T,'0.89'),eq(veil,z)),implies(and(lt('0.89',T),lt(T,'1.36')),and(lt(z,veil),lt(veil,u))),implies(le('1.36',T),eq(veil,u))));
  const [reveal0,reveal1]=[0,1].map(i=>observed(t,o?.REVEAL?.[i],'reveal'+i));
  t.prove('The veil is opaque by the time the reveal starts and the tiles are gone before it ends',
    and(implies(le(reveal0,T),eq(veil,u)),implies(and(on,le(reveal1,T)),not(shown))));
  const hold=holdTime(t,source,o?.ACT,'tileHold');
  const held=exactRamp(t,source,hold,[R.a,R.b],'tileHoldProgress');
  const heldShown=t.bool('tileHoldShown',formula(visibleStmt.right,{'progress.value':real(held)},'Bool'));
  t.prove('While the reader holds the clock for content the tiles are shown and none has begun to fade',
    and(heldShown,lt(held,observed(t,fadeKnot(call?.f??''),'fadeStart'))));
  const ids={geometry:1,tile:2,material:3,parts:4,panel:5};
  const releases=dispose.body.statements.map(expression),effects=[];
  const d=guarded(t,source,dispose,'createAssembly.dispose',{},'geometry retire remove','b8640d663cb6f6e609c47ef03634fbfa9204a51ad74906696b965691ed549bcf',
    'Each statement is translated to its verb (dispose, retire or detach) and the identity of the object it acts on: the instanced geometry, the PlaneGeometry template, the material, the mesh or the panel. The default retire argument is accounted separately. Disposing the instanced geometry frees the buffers of the attributes it shares with the template, which is never rendered itself.',{
      holes:releases,step(k,f,n){effects.push({key:k,...released(expression(n),ids)});}});
  t.prove('Disposing the tiles releases the instanced geometry, hands the material to the retire callback and detaches the mesh, once each and nothing else',
    and(eq(tally(d,effects,'dispose',1),'1'),eq(tally(d,effects,'retire',3),'1'),eq(tally(d,effects,'detach',4),'1'),String(effects.every(e=>e.verb!=='other'&&e.target!==0))));
  assert.equal(retire.getText(),'(m) => m.dispose()');
  assert.equal(lay.getText(),'lay() {}');
  const defaults=attempt(()=>{
    const panel=new THREE.Object3D(),second=assemblyBuild(source,panel),tiles=panel.children[0],progress=second.lights[0].uniforms.progress;
    let events=0;tiles.material.addEventListener('dispose',()=>{events++;});
    const state=()=>[tiles.visible,progress.value,second.kit.uVeil.value,panel.children.length].join();
    const before=state();
    second.opening.lay({sheet:null});
    const inert=state()===before;
    second.opening.dispose();
    return inert&&events===1&&tiles.parent===null;
  },false);
  t.prove('Without a retire callback disposing the tiles disposes their material once, and laying the opening changes nothing',String(defaults));
  source.account(t,retire,'createAssembly.dispose default retire','shape',{notes:'Shape: (m) => m.dispose() disposes the material passed to it. The replay disposes the tiles without a callback and counts exactly one material dispose event.'});
  source.account(t,lay,'createAssembly.lay','shape',{notes:'Shape: an empty method; the assembly lays nothing on the sheet. The replay calls it and checks that the visibility, the progress, the veil and the panel children are unchanged.'});
  return t;
}
function fadeKnot(shader){
  return attempt(()=>{
    const fades=all(statement(shader,'a').node,n=>ts.isCallExpression(n)&&n.expression.getText()==='smoothstep'&&n.arguments[2]?.getText()==='progress');
    return fades.length===1?Number(fades[0].arguments[0].text):NaN;
  },NaN);
}
function ratOf(x){
  assert(Number.isFinite(x)&&Number.isInteger(x*2),'Expected a half-integer corner');
  return {n:BigInt(x*2),d:2n};
}

export function effectsTiles(source){
  const t=new Theory('fx-tiles','Project tile layouts, start times, settling and fade','QF_NIRA');
  const rec=recordingPanel(),run=assemblyBuild(source,rec.host),[call]=run.lights;
  const vertex=call?.extra?.vertexShader??'',frag=call?.f??'',count=rec.added[0]?.geometry?.instanceCount;
  const corners=rec.added[0]?.geometry?.attributes?.position;
  const xs=corners?[...corners.array].filter((_,i)=>i%3===0):[],ys=corners?[...corners.array].filter((_,i)=>i%3===1):[];
  const reader=source.tree(readerFile);
  const phoneWrites=all(reader,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&n.left.getText()==='uPhone.value');
  assert(phoneWrites.length>0&&phoneWrites.every(n=>n.right.getText()==='+phone'));
  assert.equal(local(reader,'phone').initializer.getText(),'W <= 720');
  assert.equal(local(reader,'uPhone').initializer.getText(),'{ value: 0 }');
  const progress=t.real('progress');
  t.assume(between(progress,z,u));
  const N=observed(t,count,'instances');
  const alphaLine=statement(frag,'a').node;
  const fadeCall=one(alphaLine,n=>ts.isCallExpression(n)&&n.expression.getText()==='smoothstep'&&n.arguments[2]?.getText()==='progress','fade');
  const fade=new Glsl(t,'fade',contract).value(fadeCall,{progress:symbol(progress)});
  const bind=(v,name)=>v.kind==='vec'?vector(...v.items.map((x,i)=>bind(x,name+'XYZW'[i]))):v.kind==='float'&&v.k===undefined?symbol(t.real(name,v.code)):v;
  const layouts=[0,1].map(p=>{
    const name=p?'phone':'desk',g=new Glsl(t,name,contract);
    const id=t.int(name+'Instance');
    t.assume(op('<=','0',id),op('<',op('to_real',id),N));
    const env={uPhone:constant({n:BigInt(p),d:1n}),'float(gl_InstanceID)':symbol(op('to_real',id)),progress:symbol(progress)};
    for(const key of ['id','grid','tile','identity','start','phase','settle','fall','size']){
      const {operator,node}=statement(vertex,key);
      assert.equal(operator,'=');
      env[key]=bind(g.value(node,env),name+key[0].toUpperCase()+key.slice(1));
    }
    const out={id,grid:env.grid,tile:env.tile,start:env.start.code,phase:env.phase.code,settle:env.settle.code,size:env.size.items.map(v=>v.code)};
    const lift=statement(vertex,'target.y');
    const apply={'+=':add,'-=':sub,'*=':mul,'=':(_,b)=>b}[lift.operator];
    const place=([x,y],at)=>{
      const scope={...at,'position.xy':vector(constant(ratOf(x)),constant(ratOf(y)))};
      const target=g.value(statement(vertex,'target').node,scope);
      return {x:target.items[0].code,y:apply(target.items[1].code,g.value(lift.node,{...scope,target}).code)};
    };
    const low=[Math.min(...xs),Math.min(...ys)],high=[Math.max(...xs),Math.max(...ys)];
    out.corner=[low,high].map(c=>place(c,env));
    const unstarted={...env,settle:constant({n:0n,d:1n})};
    for(const key of ['fall','size'])unstarted[key]=g.value(statement(vertex,key).node,unstarted);
    out.waiting=place(low,unstarted).y;
    const alpha=g.value(alphaLine,{settle:symbol(out.settle),progress:symbol(progress),[fadeCall.getText()]:fade});
    out.alpha=t.real(name+'Alpha',alpha.code);
    out.light=addedLight(g,frag,{rgb:white(),a:symbol(out.alpha),settle:symbol(out.settle),progress:symbol(progress)})??['1.0','1.0','1.0'];
    return out;
  });
  const cell=statement(frag,'cell').node;
  assert(ts.isBinaryExpression(cell)&&cell.operatorToken.kind===ts.SyntaxKind.SlashToken&&cell.left.getText()==='uSize');
  const weight=t.real('phoneWeight');
  t.assume(between(weight,z,u));
  const gridAt=node=>new Glsl(t,'grid',contract).value(node,{uPhone:symbol(weight)});
  const [cellGrid,vertexGrid]=[cell.right,statement(vertex,'grid').node].map(gridAt);
  t.prove('Both grid layouts hold exactly the 48 instanced tiles and the fragment cell grid is the vertex grid',
    and(eq(N,'48.0'),...layouts.map(l=>eq(op('*',l.grid.items[0].code,l.grid.items[1].code),N)),...[0,1].map(i=>eq(cellGrid.items[i].code,vertexGrid.items[i].code))));
  t.prove('Every tile lands in its own cell of the grid',and(...layouts.map(l=>{
    const [tx,ty]=l.tile.items.map(v=>v.code),[w,h]=l.grid.items.map(v=>v.code);
    return and(between(tx,z,sub(w,u)),between(ty,z,sub(h,u)),eq(op('to_real',l.id),add(mul(ty,w),tx)));
  })));
  t.prove('Every tile starts after progress 0 and by progress 0.3903',and(...layouts.map(l=>and(lt(z,l.start),le(l.start,'0.3903')))));
  t.prove('Each tile rests until progress reaches its start, settles strictly within the next 0.43 of progress and is settled from then on',
    and(...layouts.map(l=>and(implies(le(progress,l.start),eq(l.settle,z)),implies(and(lt(l.start,progress),lt(progress,add(l.start,'0.43'))),and(lt(z,l.settle),lt(l.settle,u))),
      implies(le(add(l.start,'0.43'),progress),eq(l.settle,u))))));
  t.prove('Every tile is settled from progress 0.8203, while the fade that starts at 0.76 has taken at most 38 percent and completes at 1',
    and(...layouts.map(l=>implies(le('0.8203',progress),eq(l.settle,u))),implies(le(progress,'0.76'),eq(fade.code,z)),implies(le(progress,'0.8203'),le(fade.code,'0.38')),implies(eq(progress,u),eq(fade.code,u))));
  t.prove('Each tile decelerates into place: its settling never lags behind its phase and runs strictly ahead of it in between',
    and(...layouts.map(l=>and(le(l.phase,l.settle),implies(and(lt(z,l.phase),lt(l.phase,u)),lt(l.phase,l.settle))))));
  t.prove('A tile that has not started hangs wholly above the top edge of the panel',and(...layouts.map(l=>lt('0.5',l.waiting))));
  t.prove('Every tile keeps a positive size no larger than its cell while it falls',and(...layouts.flatMap(l=>l.size.map(s=>and(lt(z,s),le(s,u))))));
  assert(all(reader,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='open').some(d=>!!d.initializer?.getText().startsWith('on ? ramp(T, w.UNFOLD) : ')));
  const updateNode=methodOf(fn(source.tree(assemblyFile),'createAssembly'),'update');
  const tileRamp=one(expression(updateNode.body.statements[0]).right,x=>ts.isCallExpression(x)&&x.expression.getText()==='ramp','tile ramp');
  const unfolded=exactRamp(t,source,observed(t,run.opening?.UNFOLD?.[1],'unfoldEnd'),spanOf(tileRamp.arguments[1],{}).map(k=>formula(k,{})),'unfoldProgress');
  t.prove('When the panel has finished unfolding no tile has started to fall',and(...layouts.map(l=>lt(unfolded,l.start))));
  const visibleLine=expression(updateNode.body.statements[1]).right;
  const shown=t.bool('tilesShown',formula(visibleLine,{'progress.value':real(progress)},'Bool'));
  t.prove('Whenever update hides the tiles every tile is transparent and adds no light to the frame',
    and(String(glowBlend(call?.m)),implies(not(shown),and(...layouts.flatMap(l=>[eq(l.alpha,z),...l.light.map(x=>eq(x,z))])))));
  t.cover('A tile is visible while the tiles are shown',and(shown,lt(z,layouts[0].alpha)));
  t.prove('Settled tiles cover their own cells, which tile the unit panel exactly',and(String(xs.length===4&&Math.min(...xs)===-0.5&&Math.max(...xs)===0.5&&Math.min(...ys)===-0.5&&Math.max(...ys)===0.5),
    ...layouts.map(l=>{
      const [tx,ty]=l.tile.items.map(v=>v.code),[w,h]=l.grid.items.map(v=>v.code),[lo,hi]=l.corner;
      return implies(eq(l.settle,u),and(eq(lo.x,sub(div(tx,w),'0.5')),eq(hi.x,sub(div(add(tx,u),w),'0.5')),eq(lo.y,sub(div(ty,h),'0.5')),eq(hi.y,sub(div(add(ty,u),h),'0.5'))));
    })));
  source.record('Project tile vertex and fragment shader lines',[fn(source.tree(assemblyFile),'createAssembly')],undefined,'executed');
  return t;
}

const colourOf=node=>{
  if(!node||!ts.isStringLiteral(node))return null;
  const m=/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(node.text);
  return m?m.slice(1).map(h=>parseInt(h+h,16)).join():null;
};

export function effectsLabel(source){
  const t=new Theory('fx-label','Reading label canvas and where the flow shader samples it','QF_LRA');
  const tree=source.tree(receiveFile),root=fn(tree,'labelTex'),body=root.body.statements;
  const canvasCall=local(root,'c').initializer,skipInit=local(root,'skip').initializer;
  const returned=body.at(-1).expression,skipField=effectValue(returned,'skip');
  const width=t.real('markWidth'),markGiven=t.bool('markGiven'),wordWidth=t.real('wordWidth');
  t.assume(le(z,width),implies(not(markGiven),eq(width,z)),le(z,wordWidth));
  const env={'c.measureText(b).width':real(width),'c.measureText(a).width':real(wordWidth),b:flag(markGiven)};
  const holes=[...canvasCall.arguments,expression(body[1]).right,...expression(body[2]).arguments,skipInit,expression(body[7]).right,
    ...expression(body[8]).arguments,expression(body[9]).right,...expression(body[10]).arguments,skipField];
  const state={style:null,rects:[],texts:[]};
  let W,H,skip,result;
  guarded(t,source,root,'labelTex',env,'canvas black clear font spacing baseline skip green mark red label result','09c5266b725c3309c5cde563e50a8f121e1196ae1e2bfe1bf048e84b9e202fd6',
    'The canvas is the kit/canvas.ts canvas2d context of the given size (proved in cnv-context). fillStyle strings are translated to their CSS colour channels and the fillRect and fillText arguments are translated. The measured width of b is a nonnegative advance that is zero for the empty string, the measured width of a is another nonnegative advance, and b is truthy exactly when it is not empty. The font, letter spacing and baseline statements are pinned. canvasTexture returns a THREE.CanvasTexture of the canvas with anisotropy 4 (proved in cnv-texture and executed below).',{
      holes,
      step(k,f,n){
        const e=ts.isExpressionStatement(n)?n.expression:null;
        if(k==='canvas')[W,H]=canvasCall.arguments.map(a=>formula(a,{}));
        if(k==='black'||k==='green'||k==='red')state.style=colourOf(e.right);
        if(k==='clear')state.rects.push({style:state.style,args:e.arguments.map(a=>formula(a,{}))});
        if(k==='skip')skip=t.real('canvasSkip',formula(skipInit,env));
        if(k==='mark'||k==='label')state.texts.push({style:state.style,text:e.arguments[0].getText(),x:formula(e.arguments[1],{skip:real(skip)}),y:formula(e.arguments[2],{})});
        if(k==='result')result=t.real('labelSkip',formula(skipField,{skip:real(skip)}));
      }});
  const [rect]=state.rects,[mark,label]=state.texts;
  t.prove('The label canvas of 1024 by 64 pixels is cleared to opaque black over its whole area before any text is drawn',
    and(String(rect?.style==='0,0,0'),eq(W,'1024.0'),eq(H,'64.0'),eq(rect.args[0],z),eq(rect.args[1],z),eq(rect.args[2],W),eq(rect.args[3],H)));
  t.prove('The mark is drawn first in pure green from the left edge and the reading label after it in pure red from the skip, on one baseline',
    and(String(mark?.text==='b'&&mark.style==='0,255,0'&&label?.text==='a'&&label.style==='255,0,0'),eq(mark.x,z),eq(label.x,skip),eq(mark.y,label.y)));
  t.prove('The skip is the mark width plus a 30 pixel gap, or zero without a mark, and labelTex returns half of it',
    and(eq(skip,ite(markGiven,add(width,'30.0'),z)),eq(result,div(skip,'2.0'))));
  const run=receiveBuild(source,recordingPanel().host),shader=run.lights[0]?.f??'';
  const px=t.real('panelX'),py=t.real('panelY'),head=t.real('headHeight');
  const sample=p=>{
    const name=p?'phone':'desk',g=new Glsl(t,name,contract);
    const scope={p:vector(symbol(px),symbol(py)),uHead:symbol(head),uSkip:symbol(result),uPhone:constant({n:BigInt(p),d:1n})};
    scope.q=g.value(statement(shader,'q').node,scope);
    scope.l=g.value(statement(shader,'l').node,scope);
    const ink=statement(shader,'ink').node;
    assert(ts.isConditionalExpression(ink)&&ts.isPropertyAccessExpression(ink.whenTrue));
    const gate=t.bool(name+'Inside',g.test(ink.condition,scope));
    const fetch=ink.whenTrue.expression;
    assert(ts.isCallExpression(fetch)&&fetch.expression.getText()==='texture2D'&&fetch.arguments[0].getText()==='tLabel');
    const column=t.real(name+'Column',mul(g.value(fetch.arguments[1],scope).items[0].code,W));
    const green=statement(shader,'ink.g');
    assert.equal(green.operator,'*=');
    return {gate,column,qx:scope.q.items[0].code,green:g.value(green.node,scope).code};
  };
  const [desk,phone]=[0,1].map(sample);
  t.prove('On phones the flow samples the label canvas from the label start at the left text margin and drops the mark channel',
    and(eq(phone.column,add(skip,mul('2.0',phone.qx))),implies(phone.gate,lt(skip,phone.column)),eq(phone.green,z)));
  t.prove('On desktops the flow samples the label canvas from its left edge at two canvas pixels per panel pixel and keeps the mark channel',
    and(eq(desk.column,mul('2.0',desk.qx)),implies(desk.gate,lt(z,desk.column)),eq(desk.green,u)));
  const room=source.tree(roomFile);
  assert(all(room,n=>ts.isCallExpression(n)&&n.expression.getText()==='createReader').some(c=>c.arguments[0].getText().includes('text: { ...words, mark: text.nav }')));
  const content=JSON.parse(source.read(contentFile));
  const rooms=Object.values(content.rooms).map(r=>({receiving:content.reader.receiving,mark:r.nav}));
  const cases=[...rooms,{receiving:'Receiving',mark:'Lobby'},{},{receiving:content.reader.receiving},{mark:rooms[0]?.mark}].map(text=>attempt(()=>{
    const r=receiveBuild(source,recordingPanel().host,text);
    const texts=r.log.filter(x=>x.op==='text'),rects=r.log.filter(x=>x.op==='rect');
    const b=(text.mark??'').toUpperCase(),a=text.receiving??'',expected=advance(b)+(b?30:0),uniforms=r.lights[0]?.uniforms;
    return rects.length===1&&rects[0].style==='#000'&&rects[0].args.join()==='0,0,1024,64'&&texts.length===2&&
      texts[0].text===b&&texts[0].style==='#0f0'&&texts[0].x===0&&texts[1].text===a&&texts[1].style==='#f00'&&texts[1].x===expected&&
      texts.every(x=>x.y===33&&x.baseline==='middle'&&x.spacing==='7px'&&x.font.startsWith('500 22px '))&&
      uniforms?.uSkip?.value===expected/2&&uniforms?.tLabel?.value instanceof THREE.CanvasTexture&&uniforms.tLabel.value.anisotropy===4&&
      uniforms.tLabel.value.image?.width===1024&&uniforms.tLabel.value.image?.height===64;
  },false));
  t.prove('Executed for every shipped room, for mixed-case texts and for absent texts, the label draws the room name in upper case and then the reading word as given at the measured skip',
    String(rooms.length>0&&cases.every(Boolean)));
  return t;
}

function easeReplay(source){
  return attempt(()=>{
    const {ease,setClock}=readerParts(source);
    let ok=true,cases=0;
    for(const still of [false,true])for(const dt of [0,1/120,1/60,.1])for(const start of [0,.0005,.2,.5,.9995,1])for(const to of [0,1]){
      setClock(dt,still);
      const v={value:start},out=ease(v,to,.25);
      ok&&=out===v.value&&Math.min(start,to)<=out&&out<=Math.max(start,to);
      if(still||Math.abs(to-start)<1e-3)ok&&=out===to;
      cases++;
    }
    const panel=new THREE.Object3D(),run=receiveBuild(source,panel),flow=panel.children[0],uniforms=run.lights[0].uniforms;
    setClock(1/60,false);
    let frames=0,shownFrom=null,shownTo=null,peak=0;
    for(let i=0;i<=300;i++){
      const T=i/60*1.2,on=i<=200;
      run.opening.update({on,T,t:i/60,dt:1/60});
      ok&&=flow.visible===uniforms.uK.value>0.01&&uniforms.uK.value>=0&&uniforms.uK.value<=1;
      if(flow.visible){shownFrom??=round(T);shownTo=round(T);}
      peak=Math.max(peak,uniforms.uK.value);frames++;
    }
    return {ok,facts:{easeCases:cases,frames,shownFrom,shownTo,peakLevel:round(peak)}};
  },{ok:false,facts:null});
}

export function effectsReceive(source){
  const t=new Theory('fx-receive','Received reading flow: construction, received fraction, flow level, clock hold and release','QF_NIRA');
  const tree=source.tree(receiveFile),root=fn(tree,'createReceive'),act=local(tree,'ACT').initializer;
  const [lay,update,dispose]=['lay','update','dispose'].map(k=>methodOf(root,k));
  const retire=dispose.parameters[0].initializer;
  const rec=recordingPanel(),run=receiveBuild(source,rec.host),o=run.opening,[call]=run.lights,mesh=rec.added[0];
  const kitKeys=['uSize','uPhone','uOpen','uFrom','uReveal','uHead'];
  const built={
    added:rec.added.length===1&&mesh instanceof THREE.Mesh&&[...rec.touched].every(k=>k==='add')&&mesh.visible===false&&
      mesh.geometry instanceof THREE.PlaneGeometry&&mesh.geometry.parameters.width===1&&mesh.geometry.parameters.height===1&&
      mesh.position.x===0&&mesh.position.y===0&&mesh.position.z>0&&mesh.position.z<0.01,
    light:run.lights.length===1&&mesh?.material===call?.m&&typeof call?.f==='string'&&
      Object.keys(call.uniforms).join()==='tLabel,uSize,uPhone,uSkip,uGot,uK,uOpen,uFrom,uReveal,uHead'&&kitKeys.every(k=>call.uniforms[k]===run.kit[k])&&
      call.uniforms.tLabel.value instanceof THREE.CanvasTexture&&call.uniforms.uGot.value===0&&call.uniforms.uK.value===0&&
      Object.keys(call.extra).join()==='depthTest'&&call.extra.depthTest===false&&call.m.depthTest===false,
    returned:!!o&&o.asks===false&&o.waits===true&&o.word===null&&o.from===0.5&&Array.isArray(o.UNFOLD)&&o.UNFOLD.join()==='0,0.45'&&
      ['lay','update','dispose'].every(k=>typeof o[k]==='function'),
  };
  const order=observed(t,mesh?.renderOrder,'flowOrder');
  t.prove('Construction adds one hidden unit plane just in front of the panel, drawn after it, and touches nothing else on the panel',
    and(String(built.added),lt(exact(panelOrder(source)),order)));
  t.prove('The flow material is one light call with the label texture, the kit uniforms passed through and its own received, level and skip uniforms, without depth test',
    String(built.light));
  t.prove('The opening needs no prompt and no word, waits for content and unfolds the panel from its middle within the first 0.45 of its clock',String(built.returned));
  source.account(t,root,'createReceive','body',{notes:'Parametricity: createReceive branches only through the ?? defaults of text.receiving and text.mark, and the two strings reach nothing but labelTex (the mark upper-cased), which fx-label proves for every mark and executes for every shipped room, for mixed-case texts and for absent texts. Every other kit value is stored, passed to light unchanged or captured by the returned closures. Executed with real Three.js, the real reader3d light, the kit/canvas.ts helpers (proved in cnv-context, cnv-texture and cnv-spacing) over a recording canvas and a recording panel. The prompt, wait, word and unfold fields are pinned by their executed values; the UNFOLD span has no relation to the flow that a claim could check. ACT and REVEAL feed the update claims. '+glslNote+' '+blendNote+' '+threeNote});
  const [gotStmt,easeStmt,visibleStmt]=update.body.statements.map(expression);
  assert(ts.isCallExpression(easeStmt)&&easeStmt.expression.getText()==='ease'&&easeStmt.arguments[0].getText()==='uK'&&easeStmt.arguments[2].getText()==='0.25');
  const reader=source.tree(readerFile),easeFn=fn(reader,'ease');
  assert.equal(easeFn.body.statements.map(s=>s.getText()).join('\n'),'u.value = still || Math.abs(to - u.value) < 1e-3 ? to : u.value + (to - u.value) * (1 - (1 - k) ** (dt * 60));\nreturn u.value;');
  const steps=all(reader,n=>ts.isBinaryExpression(n)&&n.left.getText()==='dt'&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken);
  assert(steps.length>0&&steps.every(n=>n.right.getText()==='clamp(t - last, 0, 0.1)'));
  assert.equal(local(reader,'clamp').initializer.getText(),'THREE.MathUtils.clamp');
  const on=t.bool('on'),T=t.real('clock'),still=t.bool('reducedMotion'),level=t.real('levelBefore');
  t.assume(between(level,z,u));
  let target,eased;
  const up=guarded(t,source,update,'createReceive.update',{on:flag(on),T:real(T),'uGot.value':real(t.real('gotBefore')),'uK.value':real(level),'flow.visible':flag(t.bool('flowWasShown'))},
    'got ease visible','b654a619472ce8b2871ef059b52af78bbfbe4aa1b188592a438a6ef4b27dc95a',rampNote+' '+easeNote,{
      holes:[gotStmt.right,easeStmt.arguments[1],visibleStmt.right],
      step(k,f,n,pc){
        const env=f.env();
        if(k==='got'){
          const ramp=one(gotStmt.right,x=>ts.isCallExpression(x)&&x.expression.getText()==='ramp','got ramp');
          env[ramp.getText()]=real(ramped(t,source,ramp,env,'gotRamp',{ACT:act}).s);
          assign(f,expression(n),pc,env);
        }
        if(k==='ease'){
          target=t.real('levelTarget',formula(easeStmt.arguments[1],env));
          eased=t.real('level');
          t.assume(le(min(level,target),eased),le(eased,max(level,target)),implies(or(still,lt(abs(sub(target,level)),'0.001')),eq(eased,target)));
          f.set('uK.value',real(eased),pc);
        }
        if(k==='visible')assign(f,expression(n),pc,env);
      }});
  const got=up.get('uGot.value'),visible=up.get('flow.visible');
  t.prove('The received fraction is zero when off and follows the act ramp over [0.3, 1.5] when on',
    and(implies(not(on),eq(got,z)),implies(and(on,le(T,'0.3')),eq(got,z)),implies(and(on,lt('0.3',T),lt(T,'1.5')),and(lt(z,got),lt(got,u))),implies(and(on,le('1.5',T)),eq(got,u))));
  t.prove('The flow level aims at one exactly while the opening is on before T = 2.3 and at zero otherwise',eq(target,ite(and(on,lt(T,'2.3')),u,z)));
  t.prove('The flow is shown exactly when its eased level exceeds 0.01, and once off a level of at most 0.01 keeps it hidden',
    and(eq(visible,lt('0.01',eased)),implies(and(not(on),le(level,'0.01')),not(visible))));
  const [reveal0,reveal1]=[0,1].map(i=>observed(t,o?.REVEAL?.[i],'reveal'+i));
  t.prove('The reading completes exactly when the reveal starts and the flow fades from the moment the reveal completes',
    and(implies(on,eq(eq(got,u),le(reveal0,T))),eq(target,ite(and(on,lt(T,reveal1)),u,z))));
  const flowLight=addedLight(new Glsl(t,'flowLight',contract),call?.f??'',{c:white(),uK:symbol(eased),uGot:symbol(got)})??['1.0','1.0','1.0'];
  const gains=flowLight.map((x,i)=>t.real('flowGain'+'RGB'[i],x));
  t.prove('The flow adds its colour scaled by its eased level, so update hides it only once it gives at most 0.01 of that colour',
    and(String(glowBlend(call?.m)),...gains.map(x=>and(le(z,x),implies(not(visible),le(x,'0.01')),implies(eq(eased,u),eq(x,u))))));
  const hold=holdTime(t,source,o?.ACT,'flowHold');
  const heldGot=ramped(t,source,gotStmt.right.whenTrue,{T:real(hold)},'flowHoldGot',{ACT:act}).s;
  const heldTarget=t.real('flowHoldTarget',formula(easeStmt.arguments[1],{on:flag('true'),T:real(hold)}));
  t.prove('While the reader holds the clock for content the received fraction stays strictly between zero and one and the flow aims at full level',
    and(lt(z,heldGot),lt(heldGot,u),eq(heldTarget,u)));
  const ids={tex:1,'flow.geometry':2,'flow.material':3,flow:4,panel:5};
  const releases=dispose.body.statements.map(expression),effects=[];
  const d=guarded(t,source,dispose,'createReceive.dispose',{},'texture geometry retire','a9e0b940fd1c731a09b2520f765930313ce0c953429bbd08df8e986f52067264',
    'Each statement is translated to its verb (dispose, retire or detach) and the identity of the object it acts on: the label texture, the plane geometry, the material, the mesh or the panel. The default retire argument is accounted separately. Nothing detaches the mesh; fx-release follows it through the room release.',{
      holes:releases,step(k,f,n){effects.push({key:k,...released(expression(n),ids)});}});
  t.prove('Disposing the flow releases the label texture and the plane geometry and hands the material to the retire callback, once each and nothing else',
    and(eq(tally(d,effects,'dispose',1),'1'),eq(tally(d,effects,'dispose',2),'1'),eq(tally(d,effects,'retire',3),'1'),String(effects.every(e=>e.verb!=='other'&&e.target!==0))));
  assert.equal(retire.getText(),'(material) => material.dispose()');
  assert.equal(lay.getText(),'lay() {}');
  const defaults=attempt(()=>{
    const panel=new THREE.Object3D(),second=receiveBuild(source,panel),flow=panel.children[0],u0=second.lights[0].uniforms;
    let events=0;flow.material.addEventListener('dispose',()=>{events++;});
    const state=()=>[flow.visible,u0.uGot.value,u0.uK.value,panel.children.length].join();
    const before=state();
    second.opening.lay({sheet:null});
    const inert=state()===before;
    second.opening.dispose();
    return inert&&events===1;
  },false);
  t.prove('Without a retire callback disposing the flow disposes its material once, and laying the opening changes nothing',String(defaults));
  const replay=easeReplay(source);
  t.prove('The executed reader ease stays between its value and its target and lands on it under reduced motion or within 0.001, and over an opening the flow is shown exactly while its level exceeds 0.01',
    String(replay.ok));
  t.facts=replay.facts;
  source.account(t,retire,'createReceive.dispose default retire','shape',{notes:'Shape: (material) => material.dispose() disposes the material passed to it. The replay disposes the flow without a callback and counts exactly one material dispose event.'});
  source.account(t,lay,'createReceive.lay','shape',{notes:'Shape: an empty method; the receive opening lays nothing on the sheet. The replay calls it and checks that the visibility, the received fraction, the level and the panel children are unchanged.'});
  return t;
}

function releaseReplay(source,compiled){
  return attempt(()=>{
    const scene=new THREE.Scene(),root=new THREE.Group();
    scene.add(root);
    const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({uniforms:{}}));
    panel.renderOrder=panelOrder(source);root.add(panel);
    const receive=receiveBuild(source,panel).opening,assembly=assemblyBuild(source,panel).opening;
    const flow=panel.children.find(c=>c.material?.uniforms?.tLabel),tiles=panel.children.find(c=>c.geometry instanceof THREE.InstancedBufferGeometry);
    const events=new Map(),watch=x=>{events.set(x,0);x.addEventListener('dispose',()=>events.set(x,events.get(x)+1));};
    const label=flow.material.uniforms.tLabel.value;
    for(const x of [flow.geometry,flow.material,label,tiles.geometry,tiles.material])watch(x);
    const tree=source.tree(programsFile),kit=source.tree(kitFile);
    const {ProgramLibrary,programsFor}=fragment([...['PROGRAM_CAP','stateOf','HOOKS','STATE','PMREM','keysOf'].map(k=>stmt(tree,k)),fn(tree,'strip'),classOf(tree,'ProgramLibrary')],
      ['ProgramLibrary','programsFor'],{THREE},'function programsFor(key: string) { return new Map([[key, {}]]); }');
    const {dispose}=fragment([...['isObject','isTexture','canDispose','field'].map(k=>stmt(kit,k)),fn(kit,'close'),fn(kit,'dispose')],['dispose'],{THREE});
    const state=new WeakMap(),owner={properties:{get:m=>{if(!state.has(m))state.set(m,compiled?{programs:programsFor('program '+m.uuid)}:{});return state.get(m);}}};
    const library=new ProgramLibrary(owner),retired=new Map(),retire=m=>{retired.set(m,(retired.get(m)??0)+1);library.retire(m);};
    receive.dispose(retire);assembly.dispose(retire);
    const after={flowOnPanel:flow.parent===panel,tilesDetached:tiles.parent===null};
    dispose(scene,retire);
    const n=x=>events.get(x),r=x=>retired.get(x)??0;
    return {...after,flowGeometry:n(flow.geometry),flowRetired:r(flow.material),flowMaterial:n(flow.material),label:n(label),
      tilesGeometry:n(tiles.geometry),tilesRetired:r(tiles.material),tilesMaterial:n(tiles.material),
      flowHeld:library.holds(flow.material),flowUniforms:Object.keys(flow.material.uniforms).length,tilesHeld:library.holds(tiles.material)};
  },null);
}

export function effectsRelease(source){
  const t=new Theory('fx-release','Opening meshes across the room release','QF_LIA');
  const release=local(source.tree(roomFile),'release').initializer.body.getText();
  const readerAt=release.indexOf('reader?.dispose((m) => programsOf(renderer).retire(m));'),sceneAt=release.indexOf('dispose(scene, (m) => programsOf(renderer).retire(m));');
  const readerDispose=all(source.tree(readerFile),n=>ts.isMethodDeclaration(n)&&n.name.getText()==='dispose'&&!!n.body?.getText().includes('Object.values(ways)'));
  const readerText=source.read(readerFile);
  const order=readerAt>=0&&sceneAt>readerAt&&readerDispose.length===1&&
    readerDispose[0].body.getText()==='{ for (const w of words.values()) w.dispose(); for (const w of Object.values(ways)) w.dispose(retire); anchor.removeFromParent(); }'&&
    !/\b(?:root|panel)\.removeFromParent\(|\.remove\((?:root|panel)\)/.test(readerText)&&/panel\.name = 'ReadFrame';[^\n]*root\.add\(panel\);/.test(readerText)&&
    /const root = new THREE\.Group\(\); root\.name = 'Reader'; scene\.add\(root\);/.test(readerText);
  t.prove('The room release disposes the reader openings with the program library retire and only then walks the scene, and the reader adds its root to the scene and never detaches it or its panel',String(order));
  const runs=[true,false].map(compiled=>releaseReplay(source,compiled));
  const [held,plain]=runs;
  const fact=(r,k)=>r?String(r[k]):'(- 1)';
  t.prove('Disposing the tiles detaches them, so the room release disposes their geometry and retires their material exactly once',
    and(...runs.map(r=>and(String(!!r?.tilesDetached),eq(fact(r,'tilesGeometry'),'1'),eq(fact(r,'tilesRetired'),'1')))));
  t.goal('The read flow stays on the panel after its opening is disposed, so the room release disposes its geometry and retires its material a second time',
    and(...runs.map(r=>and(String(!!r?.flowOnPanel),eq(fact(r,'flowGeometry'),'2'),eq(fact(r,'flowRetired'),'2')))),'sat','defect');
  t.prove('The second retirement of the flow material is inert when the program library holds it and repeats a plain disposal otherwise',
    and(String(!!held?.flowHeld),eq(fact(held,'flowMaterial'),'0'),eq(fact(held,'label'),'1'),eq(fact(held,'flowUniforms'),'0'),
      String(plain?.flowHeld===false),eq(fact(plain,'flowMaterial'),'2'),eq(fact(plain,'label'),'2')));
  t.facts={compiled:held,uncompiled:plain};
  source.record('Room release replay',[fn(source.tree(kitFile),'dispose'),classOf(source.tree(programsFile),'ProgramLibrary')],undefined,'executed');
  return t;
}

function temporalParts(source){
  const tree=source.tree(temporalFile),{VERT_CLIP}=kitConstants(source);
  return {VERT_CLIP,filter:local(tree,'FILTER').initializer.text,...fragment([stmt(tree,'FILTER'),classOf(tree,'Temporal')],['Temporal'],{THREE,VERT_CLIP})};
}
function resetValue(cls){
  const reset=methodOf(cls,'reset'),[s]=reset.body.statements;
  assert(reset.body.statements.length===1&&ts.isExpressionStatement(s));
  const e=s.expression;
  assert(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken&&e.left.getText()==='this.ready');
  return formula(e.right,{},'Bool');
}
function postStub(depth=true,msaa=4){
  const scene=new THREE.WebGLRenderTarget(4,4,{depthBuffer:true,...(depth?{depthTexture:new THREE.DepthTexture(4,4)}:{})});
  const passes=[];
  return {post:{scene,msaa,_pass(material,target){passes.push({material,target,inputs:['tNow','tDepth','tLast'].map(k=>material.uniforms[k].value),blend:material.uniforms.uBlend.value});}},passes};
}

function temporalReplay(source){
  return attempt(()=>{
    const {Temporal}=temporalParts(source);
    const format={type:THREE.HalfFloatType};
    const ops=['resolve','cut','reset','same','resize'],sizes=[[480,270,320,180],[250,140,240,135]];
    let ok=true,sequences=0,steps=0,passes=0,blended=0;
    const run=seq=>{
      const f=new Temporal(format),deep=postStub(true,4),flat=postStub(false,0),camera=new THREE.PerspectiveCamera();
      let ready=false,read=f.read,write=f.write,size=0;
      ok&&=read!==write;
      f.setSize(...sizes[size]);
      for(const op of seq){
        steps++;
        if(op==='resolve'){
          const before=deep.passes.length,out=f.resolve(deep.post,camera),p=deep.passes[before];
          ok&&=deep.passes.length===before+1&&p.target===write&&p.blend===(ready?1:0)&&p.inputs[2]===(ready?read.texture:deep.post.scene.texture)&&
            !p.inputs.includes(write.texture)&&out===write.texture;
          passes++;if(ready)blended++;
          ready=true;[read,write]=[write,read];
        }
        if(op==='cut'){ok&&=f.resolve(flat.post,camera)===flat.post.scene.texture&&flat.passes.length===0;ready=false;}
        if(op==='reset'){f.reset();ready=false;}
        if(op==='same')f.setSize(...sizes[size]);
        if(op==='resize'){size=1-size;f.setSize(...sizes[size]);ready=false;}
        ok&&=f.read===read&&f.write===write&&f.read!==f.write&&f.read.width===sizes[size][2]&&f.write.width===sizes[size][2];
      }
      const events=[0,0,0];
      [f.material,f.read,f.write].forEach((x,i)=>x.addEventListener('dispose',()=>events[i]++));
      f.dispose();
      const uniforms=f.material.uniforms;
      ok&&=events.join()==='1,1,1'&&uniforms.tNow.value===null&&uniforms.tDepth.value===null&&uniforms.tLast.value===null&&f.ready===false;
      sequences++;
    };
    const walk=(seq,n)=>{run(seq);if(n)for(const op of ops)walk([...seq,op],n-1);};
    walk([],5);
    const f=new Temporal(format),{post}=postStub(true,4),camera=new THREE.PerspectiveCamera(59,16/9,.3,3000);
    camera.position.set(1.2,5,4);camera.updateMatrixWorld();
    f.resolve(post,camera);
    const random=seeded(7);
    let error=0;
    for(let i=0;i<40;i++){
      const world=new THREE.Vector3(random()*8-4,random()*4,-4-random()*20),old=world.clone().project(camera);
      camera.position.x+=random()*.4-.2;camera.lookAt(random()-.5,1,-8);camera.updateMatrixWorld();
      f.resolve(post,camera);
      error=Math.max(error,world.clone().project(camera).applyMatrix4(f.material.uniforms.uPrevious.value).distanceTo(old));
    }
    const taps=[[480,270,320,180],[480,270,240,135],[250,140,240,135],[240,135,640,360]].map(([w,h,ow,oh])=>{
      f.setSize(w,h,ow,oh);
      const uniforms=f.material.uniforms;
      return [w,h,ow,oh,...uniforms.uPixel.value.toArray(),...uniforms.uTap.value.toArray()].map(round);
    });
    return {ok,reprojected:error<1e-9,facts:{sequences,steps,passes,blendedPasses:blended,reprojectedBelow:1e-9,taps}};
  },{ok:false,reprojected:false,facts:null});
}

export function temporalLife(source){
  const t=new Theory('fx-temporal-life','Temporal filter construction, history sequences and disposal','QF_LIA');
  const tree=source.tree(temporalFile),cls=classOf(tree,'Temporal');
  const ctor=one(cls,ts.isConstructorDeclaration,'constructor'),factory=local(ctor,'target').initializer,dispose=methodOf(cls,'dispose');
  const made=attempt(()=>{
    const {Temporal,VERT_CLIP,filter}=temporalParts(source);
    const format={type:THREE.HalfFloatType,format:THREE.RGBAFormat,depthBuffer:true,generateMipmaps:true,minFilter:THREE.NearestFilter};
    const f=new Temporal(format),{read,write}=f,m=f.material;
    const target=x=>x instanceof THREE.WebGLRenderTarget&&x.width===2&&x.height===2&&x.depthBuffer===false&&x.texture.generateMipmaps===false&&
      x.texture.type===THREE.HalfFloatType&&x.texture.format===THREE.RGBAFormat&&x.texture.minFilter===THREE.NearestFilter&&x.texture.name==='temporal';
    const shaped=target(read)&&target(write)&&read!==write&&read.texture!==write.texture&&m instanceof THREE.ShaderMaterial&&m.fragmentShader===filter&&
      m.vertexShader===VERT_CLIP&&m.uniforms===f.u&&m.depthTest===false&&m.depthWrite===false&&m.toneMapped===false&&f.ready===false;
    const {post,passes}=postStub(),out=f.resolve(post,new THREE.PerspectiveCamera());
    const first=passes.length===1&&passes[0].blend===0&&passes[0].inputs[2]===post.scene.texture&&passes[0].target===write&&out===write.texture;
    return {shaped,first};
  },{shaped:false,first:false});
  t.prove('A new filter has two distinct history targets of 2 by 2 texels in the given format without depth or mipmaps, both named temporal, and a depth-free filter material without tone mapping',String(made.shaped));
  t.prove('The first resolve of a new filter draws into its write target without history',String(made.first));
  source.account(t,ctor,'Temporal.constructor','body',{notes:'Parametricity: the constructor never branches and the format only reaches the spread in the target factory. Executed once with real Three.js and a sentinel format that asks for depth and mipmaps: two distinct 2 by 2 WebGLRenderTargets keep the sentinel type, format and filter, have no depth buffer or mipmaps and have textures named temporal. The class field initializers run in the same execution: the material uses the pinned FILTER text, VERT_CLIP and the shared uniform object, and the first resolve sees ready = false. '+threeNote});
  source.account(t,factory,'Temporal.constructor target','body',{notes:'Parametricity: () => new THREE.WebGLRenderTarget(2, 2, { ...format, depthBuffer: false, generateMipmaps: false }) has no parameters and no branches; the constructor execution calls it twice and checks each result, and the sentinel format shows that the two explicit options override the format.'});
  const [resetCall,...rest]=dispose.body.statements.map(expression),clear=rest.at(-1),calls=rest.slice(0,-1);
  const A=t.int('targetA'),B=t.int('targetB'),R=t.int('readTarget'),W=t.int('writeTarget'),M='3';
  t.assume(ne(A,B),op('<','10',A),op('<','10',B),or(and(eq(R,A),eq(W,B)),and(eq(R,B),eq(W,A))));
  const ids={'this.material':M,'this.read':R,'this.write':W},effects=[],cleared=[];
  const g=guarded(t,source,dispose,'Temporal.dispose',{'this.ready':flag(t.bool('readyBefore'))},'reset material read write clear','7aee7442c0bebe42f0986e8fb63b096705db0e674619e466b584ea37846d0fdd',
    'The read and write targets are the two distinct targets the constructor made, in either order after any number of swaps. Each release statement is translated to the object whose dispose it calls, and the chained null assignment to the uniform values it clears. reset() is translated from its body (reviewed in fx-temporal-resolve). WebGLRenderTarget.dispose and ShaderMaterial.dispose dispatch their dispose events, which the renderer uses to free GPU memory.',{
      holes:[...calls,clear],
      step(k,f,n,pc){
        const e=expression(n);
        if(k==='reset'){assert.equal(resetCall.getText(),'this.reset()');f.set('this.ready',flag(resetValue(cls)),pc);}
        if(k==='material'||k==='read'||k==='write'){
          const ok=ts.isCallExpression(e)&&ts.isPropertyAccessExpression(e.expression)&&e.expression.name.text==='dispose'&&e.arguments.length===0;
          effects.push({key:k,target:ok?ids[e.expression.expression.getText()]??'0':'0'});
        }
        if(k==='clear'){
          let x=e;
          while(ts.isBinaryExpression(x)&&x.operatorToken.kind===ts.SyntaxKind.EqualsToken){cleared.push(x.left.getText());x=x.right;}
          if(x.kind!==ts.SyntaxKind.NullKeyword)cleared.length=0;
        }
      }});
  const count=x=>op('+',...effects.map(e=>ite(and(g.did(e.key),eq(e.target,x)),'1','0')));
  t.prove('Dispose releases the material and both history targets exactly once each, whichever way they were swapped, and clears the history',
    and(eq(count(M),'1'),eq(count(A),'1'),eq(count(B),'1'),eq(String(effects.length),'3'),not(g.get('this.ready'))));
  t.prove('Dispose clears the scene colour, depth and history inputs of the filter',
    String(['this.u.tNow.value','this.u.tDepth.value','this.u.tLast.value'].every(k=>cleared.includes(k))&&cleared.length===3));
  const replay=temporalReplay(source);
  t.prove('Every sequence of up to five resolves with and without depth, resets and resizes keeps two distinct targets, draws only into the write target, blends exactly when a resolve with depth came after the last reset, and leaves dispose releasing each target once',
    String(replay.ok));
  t.prove('Over a moving camera the reprojection maps every point from its current projection back to its previous one',String(replay.reprojected));
  t.facts=replay.facts;
  return t;
}

export function temporalResolve(source){
  const t=new Theory('fx-temporal-resolve','Temporal filter history, pass inputs and reprojection order','QF_LIRA');
  const tree=source.tree(temporalFile),cls=classOf(tree,'Temporal');
  const reset=methodOf(cls,'reset'),resolve=methodOf(cls,'resolve');
  const resetStmt=expression(reset.body.statements[0]);
  let cleared;
  guarded(t,source,reset,'Temporal.reset',{'this.ready':flag(t.bool('readyBeforeReset'))},'clear','9893908a440f494c875dcf1f4d16802b6e6e43a2e0e41a630c143cf4e85e789d','Assignment of a translated Boolean to the private ready flag.',{
    holes:[resetStmt.right],step(k,f,n,pc){cleared=assign(f,expression(n),pc,f.env());}});
  t.prove('Reset clears the ready flag',not(cleared));
  const S=t.int('sceneTexture'),D=t.int('depthTexture'),R=t.int('readTarget'),W=t.int('writeTarget'),C=t.int('viewProjection'),P=t.int('storedViewProjection');
  const msaa=t.int('samples'),ready0=t.bool('readyBefore'),afterReset=t.bool('afterReset');
  t.assume(ne(S,'0'),ne(R,W),...[R,W].flatMap(x=>[op('<','0',x),ne(x,S),ne(x,D)]),ne(D,S),op('<=','0',msaa));
  const readyIn=t.bool('readyIn',ite(afterReset,cleared,ready0));
  const statements=resolve.body.statements;
  const guard=statements[1],[resetInside,passThrough]=guard.thenStatement.statements;
  const assignments=statements.filter(s=>ts.isExpressionStatement(s)&&ts.isBinaryExpression(s.expression)).map(s=>s.expression.right);
  const reproject=expression(statements[8]).expression.expression,pass=expression(statements[10]),remember=expression(statements[11]);
  const next=local(resolve,'next').initializer,result=statements.at(-1).expression;
  assert.equal(reproject.expression.getText(),'u.uPrevious.value.multiplyMatrices');
  assert.equal(expression(statements[7]).getText(),'this.current.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)');
  const returns=[];
  let passTarget,passMaterial;
  const env={'scene.texture':num(S),'scene.depthTexture':num(D),'post.msaa':num(msaa),'this.material':num('7'),
    'this.ready':flag(readyIn),'this.read':num(R),'this.write':num(W),'this.previous':num(P),'this.current':num(t.int('currentBefore')),
    'u.tNow.value':num(t.int('nowBefore')),'u.tDepth.value':num(t.int('depthBefore')),'u.tLast.value':num(t.int('lastBefore')),
    'u.uBlend.value':num(t.int('blendBefore')),'u.uMultisampled.value':flag(t.bool('multisampledBefore')),'u.uPrevious.value':num(t.int('reprojectionBefore')),
    'camera.matrixWorld':num(t.int('cameraWorld')),'camera.matrixWorldInverse':num(t.int('cameraView')),'camera.projectionMatrix':num(t.int('cameraProjection')),
    'camera.projectionMatrixInverse':num(t.int('cameraUnprojection'))};
  const g=guarded(t,source,resolve,'Temporal.resolve',env,'unpack reset passThrough alias now msaa depth last current previous blend pass remember ready next swapRead swapWrite result','bb16f9fc8b312794f1c88d4774831fc4b58a617ebdab353f6b10c7952d1406f1',
    'Textures, targets and matrices are integer identities, with 0 for a missing depth texture. The texture of each history target is identified with the target; the scene colour and depth textures belong to the Post scene target and differ from both history targets. reset() is translated above. multiplyMatrices(a, b) stores the product of its arguments: the current view projection is the camera identity C, the camera world, view, projection and inverse projection matrices are further unconstrained identities, and the reprojection records which stored view projection it starts from (post.test.ts checks the full matrix product numerically, and fx-temporal-life replays it). post._pass(material, target) draws the material into the target. The returned texture is the texture of the target in read after the swap. The FILTER shader is pinned by digest; only its tracked test, the history choice and the untracked amount cut are translated, together with the single-tap test in fx-temporal-taps. Not modeled: bounded(), the four-tap supersampling, the neighbourhood clamp, the edge-directed smoothing, the motion and reject weights, the history reconstruction from four texels, the reprojection arithmetic inside the shader and the final tone curve.',{
      holes:[...assignments,result,passThrough?.expression,next,reproject.arguments[0],...pass.arguments,...remember.arguments].filter(Boolean),
      configure(f){f.inputs=()=>({'this.read.texture':f.vars['this.read'],'this.write.texture':f.vars['this.write']});},
      step(k,f,n,pc){
        const env=f.env();
        if(k==='reset'){assert.equal(resetInside.getText(),'this.reset();');f.set('this.ready',flag(cleared),pc);}
        if(k==='passThrough'||k==='result')returns.push({pc,value:lower(n,env).code});
        if(['now','msaa','depth','last','blend','ready','swapRead','swapWrite'].includes(k))assign(f,expression(n),pc,env);
        if(k==='current')f.set('this.current',num(C),pc);
        if(k==='previous')f.set('u.uPrevious.value',lower(reproject.arguments[0],env),pc);
        if(k==='pass'){passMaterial=lower(pass.arguments[0],env).code;passTarget=lower(pass.arguments[1],env).code;}
        if(k==='remember')f.set('this.previous',lower(remember.arguments[0],env),pc);
        if(k==='next')f.vars.next=num(t.int('previousRead',lower(next,env).code));
      }});
  const depth=ne(D,'0'),value=returns.reduceRight((acc,r)=>acc===null?r.value:ite(r.pc,r.value,acc),null);
  const out=t.int('returnedTexture',value),get=k=>g.get(k);
  t.prove('Without a depth texture resolve resets the history and returns the scene texture without drawing',
    and(eq(g.did('reset'),not(depth)),eq(g.did('pass'),depth),implies(not(depth),and(eq(out,S),not(get('this.ready'))))));
  t.prove('With depth resolve binds the scene colour and depth, reads the history target only when ready and blends exactly when ready',
    implies(depth,and(eq(get('u.tNow.value'),S),eq(get('u.tDepth.value'),D),eq(get('u.tLast.value'),ite(readyIn,R,S)),eq(get('u.uBlend.value'),ite(readyIn,'1','0')),
      eq(get('u.uMultisampled.value'),op('>',msaa,'0')))));
  t.prove('The pass draws the filter into the write target, which is none of its input textures',
    implies(depth,and(eq(passTarget,W),eq(passMaterial,'7'),ne(passTarget,get('u.tNow.value')),ne(passTarget,get('u.tDepth.value')),ne(passTarget,get('u.tLast.value')))));
  t.prove('After drawing the history is ready, the targets swap and resolve returns the texture it just drew',
    implies(depth,and(get('this.ready'),eq(get('this.read'),W),eq(get('this.write'),R),eq(out,passTarget))));
  t.prove('The reprojection starts from the view projection stored by the preceding resolve and the call stores the current one for the next',
    implies(depth,and(eq(get('u.uPrevious.value'),P),eq(get('this.previous'),C))));
  t.prove('The first resolve after a reset draws without history',implies(and(afterReset,depth),and(eq(get('u.uBlend.value'),'0'),eq(get('u.tLast.value'),S))));
  const filterNode=local(tree,'FILTER');
  source.review('Temporal filter shader',[filterNode.parent.parent],'e82bb0d8bb748eafa05dcb8e6e0676c8b4c12aaac7559d5f8f20723eae8a16b9');
  const filter=filterNode.initializer.text,gl=new Glsl(t,'filter',contract);
  const priorAt=filter.indexOf('vec3 prior('),historyAt=filter.indexOf('vec3 history('),mainAt=filter.indexOf('void main()');
  const uses=(text,word)=>(text.match(new RegExp('\\b'+word+'\\b','g'))??[]).length;
  assert(priorAt>0&&historyAt>priorAt&&mainAt>historyAt&&uses(filter.slice(0,priorAt),'tLast')===1&&uses(filter.slice(mainAt),'tLast')===0&&
    uses(filter.slice(mainAt),'prior')===0&&uses(filter.slice(mainAt),'history')===1,'tLast is sampled only by prior and history, and main calls history once');
  const center=vector(...['R','G','B'].map(c=>symbol(t.real('center'+c))));
  const history=vector(...['R','G','B'].map(c=>symbol(t.real('history'+c))));
  const scope={uBlend:symbol(op('to_real',get('u.uBlend.value'))),'p.w':symbol(t.real('clipW')),'all(lessThanEqual(abs(uv - .5), vec2(.5)))':truth(t.bool('onScreen')),
    'history(uv, motion)':history,center};
  const tracked=t.bool('tracked',gl.test(statement(filter,'tracked').node,scope));
  const old=gl.value(statement(filter,'old').node,{...scope,tracked:truth(tracked)});
  const cut=/if \(!tracked\) amount = ([^;]+);/.exec(filter);
  assert(cut,'Expected the untracked amount cut');
  const amount=t.real('amountBefore'),cutValue=gl.value(parse('filter-cut.ts','const x = '+cut[1]+';').statements[0].declarationList.declarations[0].initializer,{}).code;
  const finalAmount=t.real('amount',ite(not(tracked),cutValue,amount));
  t.prove('The filter samples its history only when the resolve blends, and without history it keeps the current colour and blends none of the old one',
    implies(depth,and(implies(tracked,readyIn),implies(not(readyIn),and(not(tracked),...old.items.map((v,i)=>eq(v.code,center.items[i].code)),eq(finalAmount,z))))));
  return t;
}

export function temporalSize(source){
  const t=new Theory('fx-temporal-size','Temporal filter resolve size, resize and history reset','QF_LIRA');
  const cls=classOf(source.tree(temporalFile),'Temporal'),setSize=methodOf(cls,'setSize');
  const [sizes,guard,pixel,tap]=setSize.body.statements;
  const [resizeRead,resizeWrite,resetCall]=guard.thenStatement.statements.map(expression);
  const [w,h,ow,oh]=['renderWidth','renderHeight','outputWidth','outputHeight'].map(k=>t.real(k));
  t.assume(le(u,w),le(u,h));
  const rounded=(x,name)=>{const n=t.int(name),N=op('to_real',n);t.assume(le(N,add(x,'0.5')),lt(add(x,'0.5'),add(N,u)));return N;};
  const nW=rounded(ow,'roundedWidth'),nH=rounded(oh,'roundedHeight');
  const old=['readWidth','readHeight','writeWidth','writeHeight'].map(k=>t.real(k));
  const ready0=t.bool('readyBefore');
  const env={w:real(w),h:real(h),outputW:real(ow),outputH:real(oh),'Math.round(outputW)':real(nW),'Math.round(outputH)':real(nH),
    'this.read.width':real(old[0]),'this.read.height':real(old[1]),'this.write.width':real(old[2]),'this.write.height':real(old[3]),'this.ready':flag(ready0)};
  const integral={floor:(N,x)=>[le(N,x),lt(x,add(N,u))],ceil:(N,x)=>[lt(sub(N,u),x),le(x,N)],round:(N,x)=>[le(N,add(x,'0.5')),lt(add(x,'0.5'),add(N,u))],
    trunc:(N,x)=>[implies(le(z,x),and(le(N,x),lt(x,add(N,u)))),implies(lt(x,z),and(lt(sub(N,u),x),le(x,N)))]};
  let witnesses=0;
  for(const c of all(sizes,n=>ts.isCallExpression(n)&&/^Math\.(?:round|floor|ceil|trunc)$/.test(n.expression.getText())&&n.arguments.length===1)){
    if(Object.hasOwn(env,c.getText()))continue;
    const N=op('to_real',t.int('integralSize'+(++witnesses)));
    t.assume(...integral[c.expression.getText().slice(5)](N,formula(c.arguments[0],env)));
    env[c.getText()]=real(N);
  }
  const decl=sizes.declarationList.declarations;
  const size=(f,target,call,pc)=>{
    const ok=ts.isCallExpression(call)&&call.expression.getText()===target+'.setSize'&&call.arguments.length===2;
    const [a,b]=ok?call.arguments.map(x=>formula(x,f.env())):['(- 1.0)','(- 1.0)'];
    f.set(target+'.width',real(a),pc);f.set(target+'.height',real(b),pc);
  };
  let width,height;
  const g=guarded(t,source,setSize,'Temporal.setSize',env,'size resizeRead resizeWrite reset pixel tap','416b75efcd5cb3fedfb0c85cbe81ce0eaf71aaceadd0b0a282e63ecf6fd471e7',
    'Exact real arithmetic. Math.round(x) is floor(x + 0.5), an integer witness; any other Math rounding in the size lines would be translated by its own definition. WebGLRenderTarget.setSize(w, h) sets the target size to (w, h). reset() is translated from its body (reviewed in fx-temporal-resolve). The texel step and tap arguments are translated in fx-temporal-taps.',{
      holes:[...decl.map(d=>d.initializer),...resizeRead.arguments,...resizeWrite.arguments,...pixel.expression.arguments,...tap.expression.arguments],
      step(k,f,n,pc){
        if(k==='size'){
          for(const d of decl){const key=d.name.getText();f.vars[key]=real(t.real('resolve'+key[0].toUpperCase()+key.slice(1),formula(d.initializer,f.env())));}
          width=f.vars.width.code;height=f.vars.height.code;
        }
        if(k==='resizeRead')size(f,'this.read',expression(n),pc);
        if(k==='resizeWrite')size(f,'this.write',expression(n),pc);
        if(k==='reset'){assert.equal(resetCall.getText(),'this.reset()');f.set('this.ready',flag(resetValue(cls)),pc);}
      }});
  const changed=or(ne(old[0],width),ne(old[1],height));
  const clamped=(v,n,limit)=>and(between(v,u,limit),implies(and(le(u,n),le(n,limit)),eq(v,n)),implies(lt(limit,n),eq(v,limit)),implies(lt(n,u),eq(v,u)));
  t.prove('The resolve size is the output size rounded to whole texels and clamped between one texel and the render size',
    and(clamped(width,nW,w),clamped(height,nH,h)));
  t.prove('Both targets are resized to the new size and the history is reset exactly when the size changes',
    and(occurred(g,'resizeRead resizeWrite reset',changed),eq(g.get('this.ready'),and(ready0,not(changed)))));
  t.prove('Targets of equal size before the call both have exactly the resolve size after it',
    implies(and(eq(old[2],old[0]),eq(old[3],old[1])),and(eq(g.get('this.read.width'),width),eq(g.get('this.read.height'),height),eq(g.get('this.write.width'),width),eq(g.get('this.write.height'),height))));
  return t;
}

export function temporalTaps(source){
  const t=new Theory('fx-temporal-taps','Temporal filter texel step and tap offsets','QF_NRA');
  const tree=source.tree(temporalFile),setSize=methodOf(classOf(tree,'Temporal'),'setSize');
  const [sizes,,pixel,tap]=setSize.body.statements;
  const [w,h,ow,oh]=['renderWidth','renderHeight','outputWidth','outputHeight'].map(k=>t.real(k));
  const env={w:real(w),h:real(h),outputW:real(ow),outputH:real(oh),'Math.round(outputW)':real(t.real('roundedWidth')),'Math.round(outputH)':real(t.real('roundedHeight'))};
  let others=0;
  for(const c of all(sizes,n=>ts.isCallExpression(n)&&/^Math\.(?:round|floor|ceil|trunc)$/.test(n.expression.getText())))
    if(!Object.hasOwn(env,c.getText()))env[c.getText()]=real(t.real('roundedOther'+(++others)));
  for(const d of sizes.declarationList.declarations){const key=d.name.getText();env[key]=real(t.real('resolve'+key[0].toUpperCase()+key.slice(1),formula(d.initializer,env)));}
  const width=env.width.code,height=env.height.code;
  const quotient=n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.SlashToken;
  for(const n of all(tap,x=>ts.isBinaryExpression(x)&&x.operatorToken.kind===ts.SyntaxKind.MinusToken&&quotient(x.left)&&quotient(x.right))){
    const [a,b,c,d]=[n.left.left,n.left.right,n.right.left,n.right.right].map(x=>formula(x,env));
    env[n.getText()]=real(div(sub(mul(a,d),mul(c,b)),mul(b,d)));
  }
  const [stepX,stepY]=pixel.expression.arguments.map((a,i)=>t.real('texel'+'XY'[i],formula(a,env)));
  const [tapX,tapY]=tap.expression.arguments.map((a,i)=>t.real('tap'+'XY'[i],formula(a,env)));
  t.prove('The texel step is the reciprocal of the resolve size, positive and at most one, in both axes',
    and(eq(stepX,div(u,width)),lt(z,stepX),le(stepX,u),eq(stepY,div(u,height)),lt(z,stepY),le(stepY,u)));
  const atLeastOne=and(le(u,w),le(u,h));
  t.prove('For render sizes of at least one texel the tap offset is never negative and at most 0.28 resolve texels',
    implies(atLeastOne,and(le(z,tapX),le(tapX,div('0.28',width)),le(z,tapY),le(tapY,div('0.28',height)))));
  const filter=local(tree,'FILTER').initializer.text;
  const found=/if \((uTap\.x == 0\. && uTap\.y == 0\.)\) return bounded\(texture2D\(tNow, uv\)\.rgb\);/.exec(filter);
  assert(found,'Expected the single-tap test of sampleAt');
  const cond=parse('filter-single-tap.ts','const x = '+found[1]+';').statements[0].declarationList.declarations[0].initializer;
  const single=t.bool('singleTap',new Glsl(t,'tap',contract).test(cond,{uTap:vector(symbol(tapX),symbol(tapY))}));
  t.prove('The filter takes its single-tap path exactly when the resolve size equals the render size',
    implies(atLeastOne,eq(single,and(eq(width,w),eq(height,h)))));
  t.goal('A render size below one texel would give a negative tap offset',and(lt(z,w),lt(w,u),lt(tapX,z)),'sat','boundary');
  source.record('Temporal filter single-tap test',[local(tree,'FILTER')],undefined,'symbolic');
  return t;
}

export function effects(source){
  return [effectsAssembly(source),effectsTiles(source),effectsLabel(source),effectsReceive(source),effectsRelease(source),
    temporalLife(source),temporalResolve(source),temporalSize(source),temporalTaps(source)];
}
