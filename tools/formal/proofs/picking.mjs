// Source-based hit prioritization and tour membership, including nested array callbacks.
import assert from 'node:assert/strict';
import { fn, ts, all, local } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, op, implies, not, between, ite } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { recordedFlow } from '../lib/events.mjs';

export const pickingFile='src/engine/picking.ts';
const less=(a,b)=>op('<',a,b),add=(a,b)=>op('+',a,b);
function hit(source,tree){
  const t=new Theory('pick-hit','Eligibility, object identity and reader priority on a ray');
  const root=fn(tree,'pickHit'),[keep,owner,same,mesh,reads]=all(root,ts.isArrowFunction);
  assert.equal(all(root,ts.isArrowFunction).length,5);
  const list=t.bool('listFocus'),focus=t.bool('isFocus'),reader=t.bool('reader'),guard=t.bool('hasLiveCallback'),live=t.bool('live');
  const admitted=predicate(keep.body,{'focus?.list':flag(list),'p === focus':flag(focus),'p.reads':flag(reader),
    'p.live':flag(guard),'p.live()':flag(live)});
  const visible=t.bool('visibleTarget'),enter=t.bool('enterPick'),intersection=t.bool('targetIntersection');
  const hitCount=t.int('hitCount'),index=t.int('processed'),selected=t.int('firstReader'),nextReads=t.bool('nextReads');
  t.assume(between(hitCount,0,4294967295),between(index,0,hitCount),between(selected,0,index));
  const ownerId=t.int('meshId'),objectId=t.int('objectId');
  const match=predicate(same.body,{'p.mesh':num(ownerId),'h.object':num(objectId)});
  assert.equal(owner.body.getText(),'live.find((p) => p.mesh === h.object)!');
  assert.equal(mesh.body.getText(),'p.mesh');assert.equal(reads.body.getText(),'of(h).reads');
  const prior=ne(selected,0),first=ite(prior,selected,ite(nextReads,add(index,1),0));
  const ownerBefore=t.int('previousOwner'),candidate=t.int('candidatePick');
  t.assume(op('>=',ownerBefore,0),op('>',candidate,0));
  const chosen=ite(ne(ownerBefore,0),ownerBefore,ite(match,candidate,0));
  t.prove('List mode admits only the focus and readable picks. A present live callback always has veto power',
    eq(admitted,and(or(not(list),focus,reader),or(not(guard),live))));
  t.prove('The object search keeps its first matching owner and introduces a new owner only for identical meshes',
    and(eq(eq(chosen,0),and(eq(ownerBefore,0),ne(ownerId,objectId))),implies(ne(ownerBefore,0),eq(chosen,ownerBefore)),
      implies(and(eq(ownerBefore,0),eq(ownerId,objectId)),eq(chosen,candidate))));
  t.prove('The empty prefix has no preferred reader. The next hit keeps the first reader index or selects the first new one',
    and(implies(eq(index,0),eq(selected,0)),implies(less(index,hitCount),and(between(first,0,add(index,1)),
      eq(eq(first,0),and(eq(selected,0),not(nextReads))),implies(prior,eq(first,selected)),
      implies(and(not(prior),nextReads),eq(first,add(index,1)))))));
  const hitDecl=local(root.body.statements[2],'hit');
  assert.equal(hitDecl.initializer.getText(),'pick && ray.intersectObject(target, true)[0]');
  const result=root.body.statements.at(-1).expression;
  assert.equal(result.whenTrue.getText(),'{ pick: of(hit), hit }');assert.equal(result.whenFalse.getText(),'null');
  const hits=root.body.statements.at(-2),selection=hits.declarationList.declarations[1].initializer;
  assert.equal(selection.left.getText(),'hits.find((h) => of(h).reads)');assert.equal(selection.operatorToken.getText(),'??');
  assert.equal(selection.right.getText(),'hits[0]');
  const full=t.int('readerInFullList');t.assume(between(full,0,hitCount),implies(eq(index,hitCount),eq(full,selected)));
  const choice=ite(ne(full,0),full,ite(less(0,hitCount),1,0));
  const env={'target?.visible':flag(visible),pick:flag(enter),hit:flag(and(enter,intersection))};
  const f=recordedFlow(t,source,root,'pickHit',env,[
    ['aim','aimRay(ray, camera, x, y, W, H)'],['target','const target = focus?.enterTarget?.();'],
    ['enter','const pick = focus?.enter?.();'],['directProbe','const hit = pick && ray.intersectObject(target, true)[0];',
      (flow,n,pc)=>flow.emit('targetRay',and(pc,flow.test(hitDecl.initializer.left)))],
    ['direct','{ pick, hit }'],['filter',keep.parent.parent.parent.parent],['owner',owner.parent.parent.parent],
    ['ray','const hits = ray.intersectObjects(live.map((p) => p.mesh), false), hit = hits.find((h) => of(h).reads) ?? hits[0];',
      (flow,n,pc)=>flow.set('hit',flag(ne(choice,0)),pc)],
    ['finish',result,(flow,n,pc)=>flow.emit('found',and(pc,flow.test(n.condition)))],
  ],'Ray casting returns a dense array of hits on the supplied meshes, each with a matching live owner. A filtered pick can have the same mesh as another pick. Search uses the first match. All ray and pick callbacks complete normally.');
  assert.equal(keep.parent.parent.name.getText(),'live');
  assert.equal(keep.parent.expression.getText(),'picks.filter');
  assert.deepEqual([...keep.parent.arguments],[keep]);assert.equal(keep.parameters[0].getText(),'p');
  for(const n of [keep,owner]){
    assert.equal(n.parent.parent.parent.parent.declarationList?.declarations.length??n.parent.parent.parent.declarationList?.declarations.length,1);
  }
  assert.equal(owner.parent.getText(),'of = (h: THREE.Intersection) => live.find((p) => p.mesh === h.object)!');
  const direct=and(visible,enter,intersection),fallback=not(direct);
  t.prove('A visible enter target preempts all ordinary hits only on a successful pick and intersection',
    and(eq(f.did('enter'),visible),eq(f.did('targetRay'),and(visible,enter)),eq(f.did('direct'),direct),
      eq(f.did('filter'),fallback),eq(f.did('ray'),fallback)));
  t.prove('Fallback returns a hit exactly for a nonempty list. It uses the first reader in preference to the front hit',
    and(f.result.ret,eq(f.did('found'),and(fallback,less(0,hitCount))),implies(f.did('found'),between(choice,1,hitCount)),
      implies(and(fallback,ne(full,0)),eq(choice,full)),implies(and(fallback,eq(full,0),less(0,hitCount)),eq(choice,1))));
  t.prove('No pick can be returned by both the direct and fallback paths',not(and(f.did('direct'),f.did('found'))));
  t.cover('A reader behind the nearest surface can win',and(f.did('found'),less(1,choice)));
  for(const [node,name,scope] of [[keep,'livePick','body'],[owner,'ownerOfHit','control'],[same,'sameMesh','body'],
    [mesh,'meshOfPick','shape'],[reads,'readsHit','shape']]){
    source.account(t,node,name,scope,{notes:'Order-preserving filter, map and first-match search over dense arrays. Object identity uses equality of tokens.'});
  }
  return t;
}

function tour(source,tree){
  const t=new Theory('tour-order','Tour filters, exhibit precedence and station ordering','QF_LIRA');
  const root=fn(tree,'tourOrder'),[nonDoor,exhibit,other,angle,station,stationCmp,ordinary,pair,angleCmp,pick]=all(root,ts.isArrowFunction);
  assert.equal(all(root,ts.isArrowFunction).length,10);
  const project=t.bool('projects'),has=t.bool('hasExhibits'),door=t.bool('door'),inspection=t.bool('inspection');
  const aside=t.bool('aside'),number=t.bool('numbered');
  const env={"room === 'projects'":flag(project),'exhibits.length':flag(has),'p.door':flag(door),'p.inspection':flag(inspection),
    'p.aside':flag(aside),'p.station != null':flag(number),'p.station == null':flag(not(number))};
  const f=recordedFlow(t,source,root,'tourOrder',env,[
    ['exclude','picks = picks.filter((p) => !p.door)'],['exhibits','const exhibits = picks.filter((p) => p.inspection && !p.aside);'],
    ['first','[...exhibits, ...picks.filter((p) => !p.inspection && !p.aside)]'],
    ['azimuth',angle.parent.parent.parent],
    ['fallback','[...picks.filter((p) => p.station != null).sort((a, b) => a.station! - b.station!),\n    ...picks.filter((p) => !p.aside && p.station == null).map((p): [number, Pick] => [azimuth(p), p]).sort((a, b) => a[0] - b[0]).map((a) => a[1])]'],
  ],'The existence of any retained exhibit is summarized for the whole array. Each property classifies one arbitrary input position. Mesh centers, camera angles and station numbers are finite. Standard filter, sort and map semantics are assumed.');
  assert.equal(angle.parent.parent.parent.getText(),'const box = new THREE.Box3(), c = new THREE.Vector3(), azimuth = (p: Pick) => { box.setFromObject(p.mesh).getCenter(c); return Math.atan2(c.x - cam.x, cam.z - c.z); };');
  const allowed=or(not(f.did('exclude')),predicate(nonDoor.body,env));
  const visible=and(allowed,predicate(exhibit.body,env));
  t.assume(implies(visible,has));
  const x=and(visible,f.did('first')),y=and(allowed,f.did('first'),predicate(other.body,env));
  const a=and(allowed,f.did('fallback'),predicate(station.body,env)),b=and(allowed,f.did('fallback'),predicate(ordinary.body,env));
  t.prove('Projects always omits doors. Other rooms retain them for the usual tour filters',eq(allowed,not(and(project,door))));
  t.prove('When exhibits exist all retained non-asides occur in exactly one group with inspections first',
    and(eq(x,and(allowed,has,inspection,not(aside))),eq(y,and(allowed,has,not(inspection),not(aside))),not(and(x,y))));
  t.prove('Without exhibits numbered stations lead, including numbered asides. Other asides are excluded',
    and(eq(a,and(allowed,not(has),number)),eq(b,and(allowed,not(has),not(number),not(aside))),not(and(a,b))));
  t.prove('Each original position contributes at most once and only to the chosen ordering branch',
    and(f.result.ret,not(and(or(x,y),or(a,b))),eq(or(x,y,a,b),and(allowed,or(not(aside),and(not(has),number))))));
  t.cover('A numbered aside can survive the fallback tour',and(aside,a));
  const left=t.real('left'),right=t.real('right');
  for(const [cmp,sourceLeft,sourceRight,title] of [[stationCmp,'a.station!','b.station!','Station'],[angleCmp,'a[0]','b[0]','Angle']]){
    const delta=lower(cmp.body,{[sourceLeft]:real(left),[sourceRight]:real(right)}).code;
    t.prove(title+' comparison respects ties and both strict orders',
      and(eq(less(delta,'0.0'),less(left,right)),eq(eq(delta,'0.0'),eq(left,right)),eq(less('0.0',delta),less(right,left))));
  }
  assert.equal(pair.body.getText(),'[azimuth(p), p]');assert.equal(pick.body.getText(),'a[1]');
  for(const [node,name] of [[nonDoor,'notDoor'],[exhibit,'exhibitPick'],[other,'otherPick'],[angle,'azimuth'],[station,'hasStation'],
    [stationCmp,'compareStation'],[ordinary,'nonStation'],[pair,'pairAngle'],[angleCmp,'compareAngle'],[pick,'unpackPick']]){
    source.account(t,node,name,[angle,pair,pick].includes(node)?'shape':'body',{notes:'Compares finite numeric sort keys or classifies one array element. The center, atan2 and mapping calls are checked for shape only.'});
  }
  return t;
}

export function pickingClaims(source){
  const tree=source.tree(pickingFile);
  return [hit(source,tree),tour(source,tree)];
}
