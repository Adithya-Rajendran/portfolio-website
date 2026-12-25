// Actual door geometry, camera projections and book-slot eligibility for the six scene manifests.
import * as THREE from 'three';
import { doorReplay } from '../lib/door-replay.mjs';
import assert from 'node:assert/strict';
import { ts, fn, local, all, fragment, call, one, method } from '../lib/source.mjs';
import { Theory, and, or, op, eq, not, ite, implies, between } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { roomNames } from './routes.mjs';
import { recordedFlow } from '../lib/events.mjs';

export const pickFile='src/engine/room/picks.ts';
const kitFile='src/engine/kit/index.ts';
const lt=(a,b)=>op('<',a,b),sub=(a,b)=>op('-',a,b),negative='(- 1)';
const lookup=(index,values)=>values.reduceRight((r,v,i)=>ite(eq(index,i),v,r),values[0]);
export function shelfClaims(source){
  const t=new Theory('book-slots','Reading choices and the finite drone shelf');
  const node=fn(source.tree(pickFile),'roomVolumes');
  const [contains,find,catalogue]=all(node,ts.isArrowFunction);
  assert.equal(all(node,ts.isArrowFunction).length,3);
  const books=t.int('volumes'),slots=t.int('slots'),drone=t.bool('drone'),wanted=t.bool('requested'),which=t.int('firstMatch');
  const card=t.bool('catalogue'),id=t.int('slug'),slug=t.int('wantedSlug');
  t.assume(between(books,0,4294967295),between(slots,0,4294967295),between(which,negative,sub(books,1)));
  const exists=op('>=',which,0),prefix=ite(lt(books,slots),books,slots);
  const sourceList=local(node,'volumes').initializer;
  assert.equal(sourceList.whenFalse.getText(),'[]');assert.equal(sourceList.whenTrue.getText(),'(text.volumes || []).slice(0, info.drone.slots.length)');
  const env={'info.drone':flag(drone)};
  const length=t.int('visible',ite(predicate(sourceList.condition,env),prefix,0));
  const inPage=and(exists,lt(which,length));
  const asked=local(node,'asked');
  const test=predicate(asked.initializer,{...env,want:flag(wanted),
    [contains.parent.getText()]:flag(inPage),[find.parent.getText()]:flag(exists)});
  const update=node.body.statements[1].statements[1].thenStatement;
  const index=lower(update.expression.left.argumentExpression,{'volumes.length':num(length)}).code;
  const shelf=local(node,'shelf').initializer;
  const f=recordedFlow(t,source,node,'roomVolumes',{asked:flag(test)},[
    ['slice','const volumes = info.drone ? (text.volumes || []).slice(0, info.drone.slots.length) : [];'],
    ['request','const asked = info.drone && want && !volumes.some((v) => v.slug === want) && text.volumes?.find((v) => v.slug === want);'],
    ['replace',update],
    ['catalogue',"const found = text.screens.list.find((x) => x.layout === 'catalogue'), shelf: Shelf | undefined = found ? Object.assign(found, { volumes, selected: -1, rev: 0 }) : undefined;"],
    ['out','{ volumes, shelf }'],
  ],'The index represents the first match in a dense list, or −1. A missing volume list has length zero. A nonempty requested slug is a lookup key. The shelf is a mutable catalogue object if present.');
  assert.equal(update.expression.left.expression.getText(),'volumes');assert.equal(update.expression.right.getText(),'asked');
  assert.equal(update.expression.operatorToken.getText(),'=');
  t.prove('Both searches use the same exact slug equality',
    and(...[contains,find].map(n=>eq(predicate(n.body,{'v.slug':num(id),want:num(slug)}),eq(id,slug)))));
  const selected=and(drone,wanted,exists),replace=f.did('replace');
  t.prove('The visible list is a copied prefix bounded by both available books and drone capacity',
    and(eq(length,ite(drone,ite(lt(slots,books),slots,books),0)),between(length,0,slots),between(length,0,books)));
  t.prove('Only a requested book outside the initial prefix can replace the last slot',
    and(eq(replace,and(selected,not(inPage))),implies(replace,eq(index,sub(length,1)))));
  t.prove('Every valid requested book with a positive shelf capacity ends up at a valid visible index',
    implies(and(selected,lt(0,slots)),between(ite(replace,index,which),0,sub(length,1))));
  t.prove('A replacement could target a non-index property only with zero available slots',
    implies(and(replace,lt(index,0)),and(eq(slots,0),eq(index,negative))));
  t.goal('A synthetic zero-slot drone stores its requested volume under the property −1',
    and(eq(books,1),eq(which,0),eq(slots,0),replace,eq(index,negative)),'sat','boundary');
  const catalogueMatch=predicate(catalogue.body,{"x.layout === 'catalogue'":flag(card)});
  t.prove('Catalogue lookup and result construction run on every path with the catalogue branch gated by a match',
    and(f.did('catalogue'),f.did('out'),f.result.ret,eq(predicate(shelf.condition,{found:flag(catalogueMatch)}),card)));
  const configs=roomNames.map(name=>JSON.parse(source.read('assets-src/'+name+'/scene.json')));
  const k=t.int('room');t.assume(between(k,0,configs.length-1));
  const cap=lookup(k,configs.map(c=>c.drone?.slots.length??0));
  t.prove('Every supplied room with a book drone has positive capacity. The Writing room has five slots',
    and(implies(lookup(k,configs.map(c=>String(!!c.drone))),lt(0,cap)),eq(cap,ite(eq(k,roomNames.indexOf('writing')),5,0))));
  for(const [n,name] of [[contains,'bookAlreadyVisible'],[find,'findRequestedBook'],[catalogue,'findCatalogue']])
    source.account(t,n,name,n===catalogue?'shape':'body',{notes:'First matching book or screen in stable source order.'});
  return t;
}
function shelfReplay(source){
  const root=fn(source.tree(pickFile),'roomVolumes');
  const {roomVolumes}=fragment([root],['roomVolumes']);let executions=0;
  for(let count=0;count<=10;count++)for(const slots of [null,0,1,2,5,8])for(let k=-2;k<=count;k++)for(const has of [false,true]){
    const volumes=Array.from({length:count},(_,i)=>({slug:'b'+i})),copy=volumes.slice();
    const card={layout:'catalogue'},texts={volumes,screens:{list:has?[{layout:'other'},card]:[]}};
    const info=slots===null?{}:{drone:{slots:Array(slots)}};
    const result=roomVolumes(info,texts,k===-2?undefined:'b'+k);
    const expected=copy.slice(0,slots??0);
    if(k>=expected.length&&k<count&&expected.length)expected[expected.length-1]=copy[k];
    assert.deepEqual(Array.from(result.volumes),expected);assert.deepEqual(volumes,copy);
    assert.equal(Object.hasOwn(result.volumes,'-1'),slots===0&&k>=0&&k<count);
    if(has)assert.deepEqual([result.shelf===card,card.selected,card.rev,card.volumes===result.volumes],[true,-1,0,true]);
    else assert.equal(result.shelf,undefined);
    executions++;
  }
  const first={slug:'test'},output=roomVolumes({drone:{slots:[]}},{volumes:[first],screens:{list:[]}},first.slug);
  assert.equal(output.volumes[-1],first);assert.equal(output.volumes.length,0);
  return {executions,zeroSlot:{property:'-1',stored:output.volumes[-1].slug,length:output.volumes.length}};
}
function doors(source){
  const t=new Theory('door-poses','Door hit volumes and camera placement across the six rooms','QF_LIRA');
  const root=fn(source.tree(pickFile),'doorPick'),kit=source.tree(kitFile);
  const v=local(kit,'V'),b=local(kit,'B');
  assert.equal(v.initializer.getText(),'(x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)');
  assert.equal(b.initializer.getText(),'(v: ArrayLike<number>) => V(v[0], v[2], -v[1])');
  const [outline,pose]=all(root,ts.isArrowFunction);
  assert.equal(all(root,ts.isArrowFunction).length,2);
  const building=call(root,'rp.picks.push');
  assert.equal(root.body.statements.length,8);
  assert.equal(building.parent,root.body.statements.at(-1));
  const cls=one(source.tree(pickFile),ts.isClassDeclaration,'RoomPicks');
  const {doorPick,B,RoomPicks}=fragment([v.parent.parent,b.parent.parent,cls,root],['doorPick','B','RoomPicks'],{THREE});
  const DATA=[],replay=doorReplay(source);
  for(const id of roomNames){
    const config=JSON.parse(source.read('assets-src/'+id+'/scene.json'));
    assert.equal(config.room,id);
    const valid=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
    assert(valid(config.cam)&&valid(config.tgt)&&Number.isFinite(config.fov));
    const projected=B(config.tgt).sub(B(config.cam));
    const scene=new THREE.Scene();
    const rp=new RoomPicks({scene,display:{stops:'stops {n}',enter:'enter',sealed:'sealed'}});
    for(const door of config.doors){
      assert(valid(door.c)&&valid(door.n));const center=B(door.c),normal=B(door.n).normalize();
      const before=rp.picks.length;
      doorPick(rp,id,door);
      assert.equal(rp.picks.length,before+1);
      const pick=rp.picks.at(-1);
      assert(pick.mesh.parent===scene&&pick.mesh.position.equals(center));
      assert.equal(pick.mesh.material.visible,false);
      const dim=pick.mesh.geometry.parameters;assert.equal(pick.door,door);assert.equal(pick.name,door.label.toUpperCase());
      assert.equal(pick.verb,door.stops?'stops '+door.stops.length:door.to?'enter':'sealed');
      const corners=pick.bounds(),{pos,tgt}=pick.pose();assert.equal(corners.length,4);
      const offset=pos.clone().sub(tgt);
      const points=Array.from(corners,c=>c.clone().sub(center));
      const side=p=>-normal.z*p.x+normal.x*p.z;
      const forward=p=>p.x*normal.x+p.z*normal.z;
      const micros=x=>{const out=Math.round(x*1e6);assert(Number.isSafeInteger(out));return out;};
      DATA.push({id,label:door.label,segment:[pos.toArray(),tgt.toArray()],width:micros(dim.width),height:micros(dim.height),depth:micros(dim.depth),
        eye:pos.clone().sub(center).toArray().map(micros),aim:tgt.clone().sub(center).toArray().map(micros),
        fov:micros(config.fov),view:micros(Math.hypot(projected.x,projected.z)),normal:micros(Math.hypot(normal.x,normal.z)),
        toward:micros(forward(offset)),shift:micros(side(offset)),lift:micros(offset.y),
        target:micros(Math.hypot(tgt.x-center.x,tgt.z-center.z,tgt.y-center.y-0.25)),
        high:micros(Math.max(...points.map(p=>p.y))),low:micros(Math.min(...corners.map(p=>p.y))),
        sides:points.map(p=>micros(side(p))),planar:points.map(p=>micros(forward(p)))});
    }
    replay.check(config,rp,B);
  }
  assert.equal(DATA.length,7);
  const index=t.int('doorIndex');t.assume(between(index,0,DATA.length-1));
  const literal=x=>x<0?'(- '+(-x)+')':x;
  const get=f=>lookup(index,DATA.map(d=>literal(f(d))));
  const column=k=>get(d=>d[k]),writing=get(d=>Number(d.id==='writing'));
  t.prove('Every room starts with a nondegenerate horizontal viewing direction and an interior field of view',
    and(lt(0,column('view')),between(column('fov'),1,179999999)));
  t.prove('All seven source door picks use the same positive mesh dimensions and a horizontal unit normal',
    and(eq(column('width'),2400000),eq(column('height'),3400000),eq(column('depth'),2400000),eq(column('normal'),1000000)));
  t.prove('Every door view faces its target from 4.2 units away along the normal. Only Writing offsets the camera sideways',
    and(eq(column('toward'),4200000),eq(column('shift'),ite(eq(writing,1),2600000,0)),eq(column('lift'),250000),eq(column('target'),0)));
  t.prove('Door corners lie on the door plane, span both sides and never extend below the floor',
    and(eq(column('high'),1700000),op('>=',column('low'),0),
      ...[0,1,2,3].flatMap(k=>[eq(get(d=>d.planar[k]),0),eq(get(d=>d.sides[k]),literal(k%2?-1200000:1200000))])));
  const along=t.real('fraction');
  t.assume(between(along,'0.9','1.0'));
  const realValue=x=>x<0?'(- '+(-x)+'.0)':x+'.0';
  const segment=axis=>lookup(index,DATA.map(d=>op('+',realValue(d.eye[axis]),op('*',along,realValue(d.aim[axis]-d.eye[axis])))));
  const extent=['width','height','depth'];
  t.prove('Every focused camera starts outside its box. The last tenth of the straight line to its target stays strictly inside',
    and(or(...extent.map((key,k)=>or(lt(column(key),op('*',2,get(d=>d.eye[k]))),lt(op('*',2,get(d=>d.eye[k])),op('-',column(key)))))),
      ...extent.map((key,k)=>and(lt(op('*','2.0',segment(k)),op('to_real',column(key))),lt(op('-',op('to_real',column(key))),op('*','2.0',segment(k)))))));
  for(const [node,name] of [[method(cls,'say'),'RoomPicks.say'],[method(cls,'pickMesh'),'RoomPicks.pickMesh'],[root,'doorPick'],[v.initializer,'V'],[b.initializer,'B'],[outline,'doorBounds'],[pose,'doorPose']]){
    source.account(t,node,name,'finite',{notes:'All seven door records. Replays actual methods with native Three.js meshes, cameras and ray casting at nine viewport sizes. Comparisons round to the nearest millionth of a world unit or degree. Does not establish occlusion or physical traversability.'});
  }
  t.facts={doors:DATA,geometry:replay.stats};
  return t;
}
export function sceneData(source){
  const shelf=shelfClaims(source);
  shelf.facts=shelfReplay(source);
  return [shelf,doors(source)];
}
