// Executed replays for the inspection arm, the survey head and the asset bench: shipped rooms, the blender rig and the bench page.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fn, local, call, all, fragment, parse } from './source.mjs';
import { roomNames } from '../proofs/routes.mjs';

export const armFile='src/engine/room/inspection.ts',surveyFile='src/engine/room/survey.ts',benchFile='src/pages/asset.js';
export const kitFile='src/engine/kit/index.ts',motionFile='src/engine/kit/motion.ts',devFile='src/engine/dev.js',graphFile='src/engine/room/graph.ts';
export const calFile='blender/inspection.json',unitsFile='src/engine/room/machines.json',testFile='src/engine/room/orrery.test.ts';
export const sceneFile=room=>'assets-src/'+room+'/scene.json';
export { roomNames };
const code=tree=>tree.statements.filter(n=>!ts.isImportDeclaration(n));
export const round=(x,k=1e12)=>Number.isFinite(x)?Math.round(x*k)/k:String(x);
export const ceil=(x,k=1e12)=>Number.isFinite(x)?Math.ceil(x*k)/k:String(x);

export function kitApi(source){
  const tree=source.tree(kitFile),motion=source.tree(motionFile);
  assert.equal(local(tree,'V').initializer.getText(),'(x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)');
  assert.equal(local(tree,'B').initializer.getText(),'(v: ArrayLike<number>) => V(v[0], v[2], -v[1])');
  const {V,B}=fragment(['V','B'].map(k=>local(tree,k).parent.parent),['V','B'],{THREE});
  const {smoothstep}=fragment(['smooth01','smoothstep'].map(k=>local(motion,k).parent.parent),['smoothstep'],{THREE});
  return {V,B,smoothstep};
}

export function armApi(source){
  const cal=JSON.parse(source.read(calFile)),{V,B,smoothstep}=kitApi(source);
  const api=fragment(code(source.tree(armFile)),['reading','first','second','mountArm','bearing','reach','height','pivot'],{THREE,cal,B,V,smoothstep});
  return {cal,V,B,smoothstep,...api};
}
export function surveyApi(source){
  const units=JSON.parse(source.read(unitsFile)),{V,B,smoothstep}=kitApi(source);
  const api=fragment(code(source.tree(surveyFile)),['bearing','mountSensor','turn'],{THREE,B,V,smoothstep,units});
  return {units,V,B,smoothstep,...api};
}

export function exact(x){
  assert(Number.isFinite(x));
  if(x===0)return '0.0';
  if(x<0)return '(- '+exact(-x)+')';
  const view=new DataView(new ArrayBuffer(8));view.setFloat64(0,x);
  const bits=view.getBigUint64(0),e=Number((bits>>52n)&0x7ffn),f=bits&((1n<<52n)-1n);
  const m=e?f|(1n<<52n):f,p=(e?e:1)-1075;
  if(p>=0)return (m<<BigInt(p)).toString()+'.0';
  const q=-p,digits=(m*5n**BigInt(q)).toString().padStart(q+1,'0');
  const text=digits.slice(0,-q)+'.'+digits.slice(-q).replace(/0+$/,'');
  return text.endsWith('.')?text+'0':text;
}

const parsedModels=new WeakMap();
export function glbJson(bytes){
  if(parsedModels.has(bytes))return parsedModels.get(bytes);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  const size=bytes.readUInt32LE(12);
  assert.equal(bytes.toString('ascii',16,20),'JSON');
  const gltf=JSON.parse(bytes.toString('utf8',20,20+size));
  parsedModels.set(bytes,gltf);
  return gltf;
}

export function glbVertices(bytes,mesh,primitive){
  const gltf=glbJson(bytes),size=bytes.readUInt32LE(12),bin=20+size+8;
  assert.equal(bytes.toString('ascii',20+size+4,bin),'BIN\0');
  assert(!(gltf.extensionsUsed??[]).some(e=>/meshopt|draco|quantization/i.test(e)),'Compressed room geometry');
  const p=gltf.meshes[mesh].primitives[primitive];
  const view=i=>{
    const a=gltf.accessors[i],v=gltf.bufferViews[a.bufferView];
    assert(!a.sparse&&(v.buffer??0)===0);
    return {a,v,at:bin+(v.byteOffset??0)+(a.byteOffset??0)};
  };
  const P=view(p.attributes.POSITION);
  assert(P.a.componentType===5126&&P.a.type==='VEC3'&&!P.a.normalized);
  const stride=P.v.byteStride??12,read=k=>[0,4,8].map(o=>bytes.readFloatLE(P.at+k*stride+o));
  if(p.indices===undefined)return Array.from({length:P.a.count},(_,k)=>read(k));
  const I=view(p.indices),width={5121:1,5123:2,5125:4}[I.a.componentType];
  assert(width&&I.a.type==='SCALAR');
  const index=j=>width===1?bytes.readUInt8(I.at+j):width===2?bytes.readUInt16LE(I.at+2*j):bytes.readUInt32LE(I.at+4*j);
  return [...new Set(Array.from({length:I.a.count},(_,j)=>index(j)))].map(read);
}

const drawn=new WeakMap();
export const primitiveOf=mesh=>drawn.get(mesh);
export function roomModel(source,room){
  const gltf=glbJson(source.model('assets-src/'+room+'/room.glb'));
  const build=i=>{
    const n=gltf.nodes[i],count=n.mesh===undefined?0:gltf.meshes[n.mesh].primitives.length;
    const o=count===1?new THREE.Mesh():count>1?new THREE.Group():new THREE.Object3D();
    if(count===1)drawn.set(o,{room,mesh:n.mesh,primitive:0});
    for(let p=0;count>1&&p<count;p++){const m=new THREE.Mesh();drawn.set(m,{room,mesh:n.mesh,primitive:p});o.add(m);}
    o.name=n.name??'';
    if(n.extras&&typeof n.extras==='object')o.userData={...n.extras};
    if(n.matrix)new THREE.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale);
    else{
      if(n.translation)o.position.fromArray(n.translation);
      if(n.rotation)o.quaternion.fromArray(n.rotation);
      if(n.scale)o.scale.fromArray(n.scale);
    }
    for(const c of n.children??[])o.add(build(c));
    return o;
  };
  const model=new THREE.Group();
  for(const i of gltf.scenes[gltf.scene??0].nodes)model.add(build(i));
  modelRoom.set(model,room);
  return model;
}
const modelRoom=new WeakMap();

const dressLines=['scene.add(model);','model.updateMatrixWorld(true);','const u = o.userData = { ...o.parent?.userData, ...o.userData };',
  'if (u.survey) optics.push(o);','if (u.arm) parts.push(o);','o.matrixAutoUpdate = false; o.updateMatrix();',
  'return { screenMeshes, pivots, liveCam, arm: mountArm(scene, info, parts), survey: mountSensor(scene, info, optics) };'];
export function dress(source,model,scene){
  const lines=new Set(source.read(graphFile).split('\n').map(l=>l.trim()));
  for(const l of dressLines)assert(lines.has(l),'Unexpected room graph: '+l);
  const room=modelRoom.get(model);
  assert(room!==undefined,'Expected a shipped room model');
  assert(JSON.parse(source.read(sceneFile(room))).chand===undefined,'A chandelier pivot would reparent meshes in '+room);
  scene.add(model);model.updateMatrixWorld(true);
  const optics=[],parts=[];
  model.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    const u=o.userData={...o.parent?.userData,...o.userData};
    if(u.survey)optics.push(o);
    if(u.arm)parts.push(o);
    o.matrixAutoUpdate=false;o.updateMatrix();
  });
  assert(![...optics,...parts].some(o=>o.userData.fx==='screen'),'A rig part or optic of '+room+' is a screen mesh');
  return {optics,parts};
}
const drift=(list,before)=>list.length?Math.max(...list.map((p,i)=>Math.max(...p.matrixWorld.elements.map((e,j)=>Math.abs(e-before[i].elements[j]))))):0;
const place=o=>new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

export function testLookups(source){
  const tree=parse(testFile,source.read(testFile)),out={};
  for(const d of all(tree,n=>ts.isVariableDeclaration(n)&&!!n.initializer&&ts.isNonNullExpression(n.initializer)&&
    ts.isCallExpression(n.initializer.expression)&&n.initializer.expression.expression.getText()==='scene.getObjectByName')){
    const [name]=d.initializer.expression.arguments;
    assert(ts.isStringLiteral(name));
    out[d.name.getText()]=name.text;
  }
  assert.deepEqual(Object.keys(out).sort(),['eye','head','rig'],'Unexpected room test lookups');
  return out;
}

function pyBlock(source,path,head){
  const lines=source.read(path).split('\n'),start=lines.findIndex(l=>l.startsWith(head));
  assert(start>=0,'Missing '+head+' in '+path);
  let end=start+1;
  while(end<lines.length&&!/^\S/.test(lines[end]))end++;
  return lines.slice(start,end).map(l=>l.trim());
}
const expectLines=(lines,list,where)=>{for(const l of list)assert(lines.includes(l),'Unexpected '+where+': '+l);};
export function blenderRig(source,cal){
  expectLines(pyBlock(source,'blender/build_scene.py','def T(loc'),['def T(loc, rot=(0, 0, 0)):',"return Matrix.Translation(loc) @ Euler(rot, 'XYZ').to_matrix().to_4x4()"],'T');
  expectLines(pyBlock(source,'blender/assets_exhibits.py','def a_plinth('),["return M @ Vector((0, 0, INSPECTION['pedestal']))"],'a_plinth');
  expectLines(pyBlock(source,'blender/station_kit.py','def optic('),['def optic(name, position, rotation, radius, depth, material, group, count=16):',
    'lathe(name, [(0, 0), (radius, 0), (radius, depth * .88), (radius * .88, depth), (0, depth)],',
    'material, group, segs=count, closed=False, M=position @ T((0, 0, 0), rotation))'],'optic');
  expectLines(pyBlock(source,'blender/room_projects.py','for i, (c, build) in enumerate(EXHIBITS):'),['top = a_plinth(T(c), i)','build(Matrix.Translation(top), i)'],'exhibit loop');
  const reacquire=pyBlock(source,'blender/assets_experiments.py','def a_reacquire(');
  expectLines(reacquire,["rig = M @ T(INSPECTION['offset'], (0, 0, math.radians(INSPECTION['heading'])))",
    "scale = rig @ T(INSPECTION['clock'], (pi / 2, 0, pi))",'for sign in (-1, 1):',"hub = scale @ T((INSPECTION['dial'] * sign, 0, INSPECTION['bezel']))",
    "x, y, z = INSPECTION['button']","y += INSPECTION['stroke'] * sign","rod('clock_stop', (x, y - .01, z), (x, y, z), .041,",
    "optic('imager', head @ T((0, 0, -.026)), (pi, 0, 0), .045, .079, 'graphite', 'props', 16)"],'a_reacquire');
  const headLine=reacquire.map(l=>/^head = rig @ T\(\(([-\d.]+), ([-\d.]+), ([-\d.]+)\)\)$/.exec(l)).filter(Boolean);
  assert.equal(headLine.length,1);
  const head=headLine[0].slice(1).map(Number);
  const block=/^EXHIBITS = \[([\s\S]*?)\]$/m.exec(source.read('blender/room_projects.py'));
  assert(block,'Missing the exhibit list');
  const exhibits=[...block[1].matchAll(/\(Vector\(\(([-\d.]+), ([-\d.]+), ([-\d.]+)\)\), (a_\w+)\)/g)].map(m=>({at:m.slice(1,4).map(Number),build:m[4]}));
  const clockIndex=exhibits.findIndex(e=>e.build==='a_reacquire');
  assert(clockIndex>=0,'Missing the a_reacquire exhibit');
  const exhibit=exhibits[clockIndex].at;
  assert(head[0]===cal.joints[3][0]&&head[1]===cal.joints[3][1]&&head[2]<cal.joints[3][2]);
  const euler=([x,y,z])=>new THREE.Matrix4().makeRotationZ(z).multiply(new THREE.Matrix4().makeRotationY(y)).multiply(new THREE.Matrix4().makeRotationX(x));
  const T=(loc,rot=[0,0,0])=>new THREE.Matrix4().makeTranslation(loc[0],loc[1],loc[2]).multiply(euler(rot));
  const at=(m,p)=>new THREE.Vector3(p[0],p[1],p[2]).applyMatrix4(m);
  const top=at(T(exhibit),[0,0,cal.pedestal]);
  const rig=new THREE.Matrix4().makeTranslation(top.x,top.y,top.z).multiply(T(cal.offset,[0,0,cal.heading*Math.PI/180]));
  const scale=rig.clone().multiply(T(cal.clock,[Math.PI/2,0,Math.PI]));
  const three=v=>new THREE.Vector3(v.x,v.z,-v.y);
  const tip=sign=>{
    const hub=scale.clone().multiply(T([cal.dial*sign,0,cal.bezel])),[x,y,z]=cal.button;
    return three(at(hub,[x,y+cal.stroke*sign,z]));
  };
  return {exhibit,exhibits,clockIndex,head,tip,joint:k=>three(at(rig,cal.joints[k]))};
}

export function daisRail(source){
  const lines=source.read('blender/atrium.py').split('\n').map(l=>l.trim());
  expectLines(lines,['MD = T(DAIS)','for i in range(16):','a = i * pi / 8',"mount = MD @ Matrix.Rotation(a + pi/16, 4, 'Z')",'if i%2 == 0:'],'dais rails');
  const grab=lines.map(l=>/^rod\('grab', \(([\d.]+), -([\d.]+), ([\d.]+)\), \(([\d.]+), ([\d.]+), ([\d.]+)\), [\d.]+, 'signal', 'center', M=mount, n=10\)$/.exec(l)).filter(Boolean);
  assert.equal(grab.length,1,'Expected one dais grab rail');
  const [r1,w1,h1,r2,w2,h2]=grab[0].slice(1).map(Number);
  assert(r1===r2&&w1===w2&&h1===h2,'Expected a grab rail centred on its radius');
  return {radius:r1,height:h1,angle:Math.PI/16};
}

export function readingsReplay(source){
  const api=armApi(source),rig=blenderRig(source,api.cal),tree=source.tree(armFile);
  const calls=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='reading');
  assert.deepEqual(calls.map(c=>ts.isVariableDeclaration(c.parent)?c.parent.name.getText():''),['first','second']);
  const args=calls.map(c=>c.arguments.map(a=>Number(a.getText())));
  const scene=new THREE.Scene(),part=new THREE.Mesh();
  part.userData.arm='shoulder';scene.add(part);scene.updateMatrixWorld(true);
  try{api.mountArm(scene,JSON.parse(source.read(sceneFile('projects'))),[part]);}catch{}
  const [axis,arm,lens]=['Clock inspection','Shoulder','Imager'].map(n=>scene.getObjectByName(n));
  const readings=[api.first,api.second].map((r,i)=>{
    const [side,elevation]=args[i];
    try{
      axis.rotation.y=api.bearing+r.yaw;arm.rotation.z=r.lift;lens.rotation.z=r.tilt;scene.updateMatrixWorld(true);
      const origin=place(lens),look=new THREE.Vector3(0,-1,0).transformDirection(lens.matrixWorld),goal=rig.tip(side),to=goal.clone().sub(origin);
      return {side,elevation,yaw:round(r.yaw),lift:round(r.lift),tilt:round(r.tilt),error:look.clone().cross(to).length()/to.length(),
        ahead:look.dot(to)>0,above:origin.y>goal.y,distance:round(to.length(),1e6),plungerHeight:round(goal.y,1e9)};
    }catch{return {side,elevation,error:Infinity,ahead:false,above:false};}
  });
  return {args,readings,head:rig.head,exhibit:rig.exhibit};
}

export function armMountReplay(source){
  const api=armApi(source),rig=blenderRig(source,api.cal),look=testLookups(source),rooms=[];
  const mount=(room,info,scene,parts)=>{
    const world=parts.map(p=>p.matrixWorld.clone()),before=scene.children.length;
    let update,error=null;
    try{update=api.mountArm(scene,info,parts);}catch(e){error=String(e?.message??e);}
    const row={room,parts:parts.length,wrists:parts.filter(p=>p.userData.arm==='wrist').length,expected:parts.length>0&&!!info.focus?.[rig.clockIndex]?.c,
      mounted:typeof update==='function',untouched:update===null&&scene.children.length===before,error};
    if(!row.mounted)return row;
    try{
      const axis=scene.children[before],arm=axis?.children[0],lens=arm?.children.find(c=>c.isGroup&&c!==axis);
      scene.updateMatrixWorld(true);
      row.names=[axis,arm,lens].map(o=>o?.name??null);
      row.linked=!!lens&&axis.parent===scene&&arm.parent===axis&&lens.parent===arm&&axis.children.length===1;
      row.found=!!lens&&scene.getObjectByName(look.rig)===arm&&scene.getObjectByName(look.eye)===lens;
      row.held=!!lens&&parts.every(p=>p.parent===(p.userData.arm==='wrist'?lens:arm))&&parts.every(p=>!p.matrixAutoUpdate);
      row.joints=lens?ceil(Math.max(place(axis).distanceTo(rig.joint(0)),place(lens).distanceTo(rig.joint(3)))):Infinity;
      row.drift=ceil(drift(parts,world));
      update(0);scene.updateMatrixWorld(true);row.rest=ceil(drift(parts,world));
    }catch(e){row.linked=false;row.error=String(e?.message??e);}
    return row;
  };
  for(const room of roomNames){
    const info=JSON.parse(source.read(sceneFile(room))),scene=new THREE.Scene(),{parts}=dress(source,roomModel(source,room),scene);
    rooms.push(mount(room,info,scene,parts));
  }
  const info=JSON.parse(source.read(sceneFile('projects')));
  const bare=(label,change,keep)=>{
    const scene=new THREE.Scene(),{parts}=dress(source,roomModel(source,'projects'),scene);
    return {...mount(label,change(info),scene,keep?parts:[]),room:label};
  };
  const variants=[bare('projects without parts',x=>x,false),bare('projects without the clock exhibit centre',x=>({...x,focus:x.focus.slice(0,rig.clockIndex)}),true)];
  const plinths=rig.exhibits.every((e,i)=>info.focus?.[i]?.c?.[0]===e.at[0]&&info.focus?.[i]?.c?.[1]===e.at[1]);
  return {rooms,variants,plinths,clockIndex:rig.clockIndex,lookups:look};
}

export function armCycleReplay(source){
  const api=armApi(source),rig=blenderRig(source,api.cal),scene=new THREE.Scene();
  const sides=readingsReplay(source).args.map(a=>a[0]);
  const holds=[[2.12,3.1,0],[10.43,11.38,0],[4.19,9.18,1]],rests=[[0,0.82],[13.32,14]];
  try{
    const {parts}=dress(source,roomModel(source,'projects'),scene),world=parts.map(p=>p.matrixWorld.clone());
    const update=api.mountArm(scene,JSON.parse(source.read(sceneFile('projects'))),parts);
    const lens=scene.getObjectByName('Imager');
    if(typeof update!=='function'||!lens)return {failed:'no updater'};
    let frames=0,held=0,rested=0,error=0,restDrift=0,step=0,move=0,previous,last;
    for(let n=0;n<=2*14*60;n++){
      const elapsed=n/60,phase=elapsed%14;
      update(elapsed);scene.updateMatrixWorld(true);frames++;
      const look=new THREE.Vector3(0,-1,0).transformDirection(lens.matrixWorld),at=place(lens);
      if(previous){step=Math.max(step,previous.angleTo(look));move=Math.max(move,last.distanceTo(at));}
      previous=look;last=at;
      const hold=holds.find(([a,b])=>phase>a+1e-9&&phase<b-1e-9);
      if(hold){
        const to=rig.tip(sides[hold[2]]).sub(at);
        error=Math.max(error,look.clone().cross(to).length()/to.length());held++;
      }
      if(rests.some(([a,b])=>phase>=a&&phase<b)){restDrift=Math.max(restDrift,drift(parts,world));rested++;}
    }
    return {frames,held,rested,error:ceil(error),restDrift:ceil(restDrift),maxTurnPerFrame:round(step,1e6),maxMovePerFrame:round(move,1e6)};
  }catch(e){return {failed:String(e?.message??e)};}
}

export function armTestSpec(source){
  const tree=parse(testFile,source.read(testFile)),K=ts.SyntaxKind;
  const steps=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='arm!');
  assert.equal(steps.length,1,'Expected one arm update in the room test');
  const [arg]=steps[0].arguments;
  assert(ts.isBinaryExpression(arg)&&arg.left.getText()==='i'&&arg.operatorToken.kind===K.SlashToken&&ts.isNumericLiteral(arg.right));
  const loop=ts.findAncestor(steps[0],ts.isForStatement);
  assert(loop&&loop.initializer.getText()==='let i = 0'&&ts.isBinaryExpression(loop.condition)&&loop.condition.left.getText()==='i'&&
    loop.condition.operatorToken.kind===K.LessThanEqualsToken&&ts.isNumericLiteral(loop.condition.right)&&loop.incrementor.getText()==='i++');
  const body=ts.findAncestor(loop,ts.isArrowFunction);
  const expectation=(subject,matcher)=>{
    const found=all(body,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text===matcher&&
      ts.isCallExpression(n.expression.expression)&&n.expression.expression.expression.getText()==='expect'&&n.expression.expression.arguments[0]?.getText()===subject);
    assert.equal(found.length,1,'Expected one '+matcher+' of '+subject+' in the room test');
    return found[0].arguments.map(a=>a.getText());
  };
  const number=text=>{const v=Number(text);assert(Number.isFinite(v),'Expected a number in the room test: '+text);return v;};
  const sampling=all(loop.statement,n=>ts.isIfStatement(n)&&/^i===\d+(?: \|\| i===\d+)*$/.test(n.expression.getText()));
  assert.equal(sampling.length,1,'Expected one sampling test in the room test');
  const samples=[...sampling[0].expression.getText().matchAll(/i===(\d+)/g)].map(m=>Number(m[1]));
  const heights=samples.map((_,k)=>{
    const [value,digits]=expectation('hits['+k+']','toBeCloseTo'),earlier=/^hits\[(\d+)\]$/.exec(value);
    return earlier?{sample:Number(earlier[1]),digits:number(digits)}:{height:number(value),digits:number(digits)};
  });
  const [look,lookDigits]=expectation('down().y','toBeCloseTo').map(number);
  return {rate:number(arg.right.text),frames:number(loop.condition.right.text),bound:number(expectation('pos.distanceTo(prev)','toBeLessThan')[0]),
    clearance:number(expectation('minimum','toBeGreaterThan')[0]),samples,heights,look,lookDigits};
}
export const closeTo=(received,expected,digits)=>Number.isFinite(received)&&Math.abs(received-expected)<10**-digits/2;

export function armTestReplay(source){
  const spec=armTestSpec(source),api=armApi(source),rig=blenderRig(source,api.cal),scene=new THREE.Scene();
  try{
    const bytes=source.model('assets-src/projects/room.glb'),{parts}=dress(source,roomModel(source,'projects'),scene);
    const update=api.mountArm(scene,JSON.parse(source.read(sceneFile('projects'))),parts);
    const lens=scene.getObjectByName('Imager');
    if(typeof update!=='function'||!lens)return {spec,failed:'no updater'};
    const carried=[],vertices=[];
    lens.traverse(o=>{const at=o.isMesh?primitiveOf(o):undefined;if(at){carried.push(o);vertices.push(glbVertices(bytes,at.mesh,at.primitive));}});
    const down=()=>new THREE.Vector3(0,-1,0).transformDirection(lens.matrixWorld),v=new THREE.Vector3();
    let step=0,lowest=Infinity,previous;
    const stops=[];
    for(let i=0;i<=spec.frames;i++){
      update(i/spec.rate);scene.updateMatrixWorld(true);
      const at=place(lens);
      if(previous)step=Math.max(step,at.distanceTo(previous));
      previous=at;
      carried.forEach((o,k)=>{for(const p of vertices[k])lowest=Math.min(lowest,v.set(p[0],p[1],p[2]).applyMatrix4(o.matrixWorld).y);});
      if(spec.samples.includes(i)){
        const look=down(),aimed=[-1,1].filter(side=>{const to=rig.tip(side).sub(at);return look.dot(to)>0&&look.clone().cross(to).length()/to.length()<1e-9;});
        stops.push({frame:i,side:aimed.length===1?aimed[0]:null,height:aimed.length===1?rig.tip(aimed[0]).y:NaN});
      }
    }
    return {spec,carried:carried.length,vertices:vertices.reduce((n,x)=>n+x.length,0),step,lowest,stops,finalLook:down().y};
  }catch(e){return {spec,failed:String(e?.message??e)};}
}

export function surveyMountReplay(source){
  const api=surveyApi(source),look=testLookups(source),rooms=[];
  const mount=(room,info)=>{
    const scene=new THREE.Scene(),{optics}=dress(source,roomModel(source,room),scene);
    const world=optics.map(p=>p.matrixWorld.clone()),before=scene.children.length;
    let update,error=null;
    try{update=api.mountSensor(scene,info,optics);}catch(e){error=String(e?.message??e);}
    const gimbal=scene.children[before]??null;
    return {scene,optics,world,update,error,gimbal,before};
  };
  for(const room of roomNames){
    const info=JSON.parse(source.read(sceneFile(room))),{scene,optics,world,update,error,gimbal,before}=mount(room,info);
    const row={room,optics:optics.length,expected:!!info.survey&&optics.length>0,mounted:typeof update==='function',
      untouched:update===null&&scene.children.length===before,error};
    if(row.mounted)try{
      scene.updateMatrixWorld(true);
      const lamp=gimbal.children.find(c=>c.geometry?.type==='CircleGeometry');
      const centre=new THREE.Vector3(info.survey.center[0],info.survey.center[2],-info.survey.center[1]);
      const subject=info.holo??info.focus?.[0]?.c;
      const toSubject=new THREE.Vector3(subject[0],subject[2],-subject[1]).sub(gimbal.position);
      const forward=new THREE.Vector3(1,0,0).applyQuaternion(gimbal.quaternion);
      row.name=gimbal.name;
      row.found=scene.getObjectByName(look.head)===gimbal;
      row.placed=gimbal.parent===scene&&gimbal.position.equals(centre)&&gimbal.rotation.order==='YXZ';
      row.held=optics.every(p=>p.parent===gimbal&&!p.matrixAutoUpdate);
      row.lamp=!!lamp&&lamp.parent===gimbal&&lamp.position.x>0&&new THREE.Vector3(0,0,1).applyEuler(lamp.rotation).distanceTo(new THREE.Vector3(1,0,0))<1e-12;
      row.subjectError=ceil(forward.clone().cross(toSubject).length()/toSubject.length());
      row.facing=forward.dot(toSubject)>0;
      gimbal.rotation.set(0,info.survey.azimuth,0);scene.updateMatrixWorld(true);
      row.drift=ceil(drift(optics,world));
    }catch(e){row.placed=false;row.error=String(e?.message??e);}
    rooms.push(row);
  }
  const info=JSON.parse(source.read(sceneFile('projects')));
  const broken=mount('projects',{...info,focus:info.focus.slice(0,2)});
  const witness={error:broken.error,headInScene:!!broken.gimbal&&broken.gimbal.parent===broken.scene,
    opticsMoved:broken.optics.length>0&&broken.optics.every(p=>p.parent===broken.gimbal)};
  return {rooms,witness,lookups:look};
}

export function surveyCycleReplay(source){
  const api=surveyApi(source),mount=fn(source.tree(surveyFile),'mountSensor'),rail=daisRail(source);
  const rimCall=local(mount,'rim').initializer;
  assert(ts.isCallExpression(rimCall)&&rimCall.expression.getText()==='bearing'&&rimCall.arguments.length===2);
  const rimCode=parse('rim.ts','const rimPoint = '+rimCall.arguments[1].getText()+';');
  const runs=[];
  for(const room of roomNames){
    const info=JSON.parse(source.read(sceneFile(room)));
    if(!info.survey)continue;
    const atrium=!!info.holo,subject=info.holo??info.focus?.[0]?.c,rack=info.focus?.[2]?.c;
    const datum=api.units[room]?.[0]?.datum,period=atrium?20:17;
    const {rimPoint}=fragment(rimCode.statements,['rimPoint'],{subject});
    const grab=atrium&&info.dais?[info.dais[0]+rail.radius*Math.cos(rail.angle),info.dais[1]+rail.radius*Math.sin(rail.angle),info.dais[2]+rail.height]:null;
    const railGap=grab?ceil(Math.max(...grab.map((g,i)=>Math.abs(g-rimPoint[i])))):null;
    for(const withMarker of [false,true]){
      const scene=new THREE.Scene(),{optics}=dress(source,roomModel(source,room),scene);
      let update;
      try{update=api.mountSensor(scene,info,optics);}catch(e){runs.push({room,withMarker,error:String(e?.message??e)});continue;}
      const gimbal=scene.getObjectByName('Inspection camera'),lamp=gimbal?.children.find(c=>c.geometry?.type==='CircleGeometry');
      if(typeof update!=='function'||!gimbal||!lamp||!datum){runs.push({room,withMarker,error:'no head'});continue;}
      const goal=withMarker?[datum[0]+0.3,datum[1]-0.4,datum[2]]:datum;
      const marker=withMarker?api.B(goal):undefined;
      const sights=atrium?[[0,1,subject],[2.2,6,goal],[11.9,16.25,grab??rimPoint],[18.7,20,subject]]:
        [[0,1.08,subject],[4,6.25,goal],[7.53,8,rack],[10,17,subject]];
      let frames=0,checked=0,miss=0,cyan=0,amber=0,wrongLamp=0,step=0,previous;
      try{
        for(let n=0;n<=2*period*60;n++){
          const elapsed=n/60,phase=elapsed%period;
          update(elapsed,marker);frames++;
          const forward=new THREE.Vector3(1,0,0).applyQuaternion(gimbal.quaternion);
          if(previous)step=Math.max(step,previous.angleTo(forward));
          previous=forward;
          const sight=sights.find(([a,b])=>phase>a+1e-9&&phase<b-1e-9);
          if(!sight||!sight[2])continue;
          const p=sight[2],to=new THREE.Vector3(p[0],p[2],-p[1]).sub(gimbal.position);
          miss=Math.max(miss,forward.dot(to)>0?forward.clone().cross(to).length()/to.length():Infinity);checked++;
          const c=lamp.material.color,rest=sight[2]===subject;
          if(rest&&c.r===2.4&&c.g===1.65&&c.b===0.23)amber++;
          else if(!rest&&c.r===0.15&&c.g===1.65&&c.b===1.62)cyan++;
          else wrongLamp++;
        }
      }catch(e){runs.push({room,withMarker,error:String(e?.message??e)});continue;}
      runs.push({room,withMarker,period,frames,checked,miss:ceil(miss),cyan,amber,wrongLamp,railGap,maxTurnPerFrame:round(step,1e6),error:null});
    }
  }
  return runs;
}

export function bearingReplay(source){
  const api=surveyApi(source);
  let calls=0,turnError=0,spread=0,wrongSign=0;
  const check=(sensor,point)=>{
    const {angle,elevation}=api.bearing(sensor,point),plain=Math.atan2(point[1]-sensor.center[1],point[0]-sensor.center[0]);
    const k=(angle-plain)/(2*Math.PI);
    turnError=Math.max(turnError,Math.abs(k-Math.round(k)));
    spread=Math.max(spread,Math.abs(angle-sensor.azimuth));
    const dz=point[2]-sensor.center[2];
    if(Math.sign(elevation)!==Math.sign(dz)||Math.abs(elevation)>Math.PI/2)wrongSign++;
    calls++;
  };
  for(let a=-40;a<=40;a++)for(const point of [[1,0,0],[0,1,1],[-1,0,-1],[0,-1,2],[-1,-1e-9,0],[-1,1e-9,0],[3,4,-5],[-2,0.5,0.25]])
    check({center:[0,0,0],azimuth:a*0.5},point);
  const shipped=[];
  for(const room of roomNames){
    const info=JSON.parse(source.read(sceneFile(room)));
    if(!info.survey)continue;
    const points=[info.holo,...(info.focus??[]).map(f=>f.c),...api.units.lobby.concat(api.units.projects).map(u=>u.datum)].filter(Boolean);
    for(const p of points)check(info.survey,p);
    shipped.push({room,points:points.length});
  }
  return {calls,shipped,turnError:ceil(turnError),withinHalfTurn:spread<=Math.PI*(1+1e-15),maxDistanceFromAzimuth:round(spread,1e9),wrongSign};
}

export function switchReplay(source){
  const dev=source.tree(devFile),tree=source.tree(benchFile);
  const nodes=[local(dev,'PUBLIC_KEYS').parent.parent,fn(dev,'paramsFor'),local(dev,'params').parent.parent];
  const declaration=local(tree,'num').parent.parent;
  const calls=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='num');
  const keys=calls.map(c=>c.arguments[0].text),defaults=calls.map(c=>Number(c.arguments[1].getText()));
  const location={search:''};
  const searches=['','?exp=2','?a=45&e=10&d=2&ty=0.5','?book=3&open=1','?exp=abc','?exp=','?exp=1.5e1x&a=-30'];
  const results=[];
  for(const DEV of [false,true]){
    const {params}=fragment(nodes,['params'],{URLSearchParams,location,DEV});
    for(const search of searches){
      location.search=search;
      const {num}=fragment([declaration],['num'],{params});
      const query=new URLSearchParams(search);
      const got=calls.map((c,i)=>num(keys[i],defaults[i]));
      const want=keys.map((k,i)=>DEV&&query.has(k)?parseFloat(query.get(k)):defaults[i]);
      results.push({DEV,search,same:got.every((g,i)=>Object.is(g,want[i])),defaults:got.every((g,i)=>Object.is(g,defaults[i])),nan:got.some(Number.isNaN)});
    }
  }
  const kit=source.tree(kitFile),kitNum=local(kit,'num').parent.parent;
  location.search='?exp=abc';
  const {params}=fragment(nodes,['params'],{URLSearchParams,location,DEV:true});
  const {num:kitWith}=fragment([kitNum],['num'],{Q:params()});
  return {keys,defaults,results,kitNumOnText:kitWith('exp',1.1)};
}

export function panelReplay(source){
  const tree=source.tree(benchFile),{V}=kitApi(source);
  const declaration=local(tree,'panel').parent.parent,index=tree.statements.indexOf(declaration);
  const line=n=>tree.getLineAndCharacterOfPosition(n.getStart()).line;
  const calls=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='panel');
  const following=tree.statements.slice(index+1).filter(n=>line(n)===line(calls[0]));
  assert(calls.every(c=>following.some(s=>s.pos<=c.pos&&c.end<=s.end)),'Every panel call is on the line after the declaration');
  const literal=n=>Number(n.getText());
  const specs=calls.map(c=>{
    const [w,h,col,pos]=c.arguments;
    assert(ts.isNewExpression(col)&&col.expression.getText()==='THREE.Color'&&ts.isCallExpression(pos)&&pos.expression.getText()==='V');
    return {w:literal(w),h:literal(h),colour:col.arguments.map(literal),position:pos.arguments.map(literal)};
  });
  try{
    const {studio}=fragment([declaration,...following],['studio','panel'],{THREE,V});
    const meshes=studio.children;
    const rows=specs.map((s,i)=>{
      const m=meshes[i];
      if(!(m instanceof THREE.Mesh))return {shape:false,looks:false};
      m.updateMatrixWorld(true);
      const normal=new THREE.Vector3(0,0,1).transformDirection(m.matrixWorld),toward=m.position.clone().negate().normalize();
      return {shape:m.geometry instanceof THREE.PlaneGeometry&&m.geometry.parameters.width===s.w&&m.geometry.parameters.height===s.h&&
          m.material instanceof THREE.MeshBasicMaterial&&m.material.side===THREE.DoubleSide,
        looks:!!m.material?.color?.equals(new THREE.Color(...s.colour))&&m.position.equals(new THREE.Vector3(...s.position))&&1-normal.dot(toward)<1e-12,
        facing:round(1-normal.dot(toward),1e15)};
    });
    return {specs,count:meshes.length,rows};
  }catch(e){return {specs,failed:String(e?.message??e),count:0,rows:[]};}
}

export function loopReplay(source){
  const tree=source.tree(benchFile),kit=source.tree(kitFile);
  const {uTime}=fragment([local(kit,'uTime').parent.parent],['uTime']);
  const clock=local(tree,'t').parent.parent,loop=call(tree,'renderer.setAnimationLoop').parent;
  const lobby=tree.statements.find(s=>ts.isExpressionStatement(s)&&ts.isBinaryExpression(s.expression)&&s.expression.left.getText()==='window.__lobby');
  assert(lobby&&ts.isExpressionStatement(loop));
  const flights=[],draws=[],scene={},camera={},window={};
  let frame;
  const renderer={setAnimationLoop(f){frame=f;},render(s,c){draws.push(s===scene&&c===camera);}};
  const drone={update(x){flights.push(x);}};
  const imported=tree.statements.find(s=>ts.isImportDeclaration(s)&&s.importClause?.getText().includes('createDrone'));
  const asset=imported?/\/([a-z]+)\.ts$/.exec(imported.moduleSpecifier.text)?.[1]??null:null;
  try{
    fragment([clock,loop,lobby],[],{renderer,uTime,drone,scene,camera,window});
    let first=null,published=true,flown=true;
    const before=window.__lobby.ready();
    for(let n=1;n<=300;n++){
      frame();
      if(uTime.value!==flights[n-1])published=false;
      if(flights[n-1]!==(n===1?1/60:flights[n-2]+1/60))flown=false;
      if(first===null&&window.__lobby.ready()===1)first=n;
    }
    const a=window.__lobby.mode(),b=window.__lobby.mode();
    return {before,first,published,flown,drawn:draws.length===300&&draws.every(Boolean),clockAt240:flights[239],clockAt241:flights[240],
      mode:JSON.parse(JSON.stringify(a)),fresh:a!==b&&JSON.stringify(a)===JSON.stringify(b),asset};
  }catch(e){return {failed:String(e?.message??e),asset};}
}
