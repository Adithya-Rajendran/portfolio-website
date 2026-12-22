// Experience stop coordinates, actual turn controller and finite trajectory cross-checks.
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { ts, fn, fragment, local, all, one } from './source.mjs';
import { furnishedRooms } from './catalog.mjs';

const path='src/engine/routemap.ts',file='src/engine/turn.js';
const tau=Math.PI*2;
const error=(a,b)=>Math.abs((a-b)-tau*Math.round((a-b)/tau));

export function turnReplay(source,t){
  const tree=source.tree(file),root=fn(tree,'createTurn');
  const kit=source.tree('src/engine/kit/index.ts'),view=source.tree('src/engine/kit/view.ts');
  const {V,B,tanHalf}=fragment([local(kit,'V').parent.parent,local(kit,'B').parent.parent,local(view,'tanHalf').parent.parent],['V','B','tanHalf'],{THREE});
  const {TURN,createTurn}=fragment([local(tree,'TURN').parent.parent,local(tree,'ROUND').parent.parent,root],['TURN','createTurn'],
    {THREE,tanHalf});
  const map=fn(source.tree(path),'createRouteMap');
  const {rooms}=furnishedRooms(source);
  const stops=rooms.experience.stations;
  const info=JSON.parse(source.read('assets-src/experience/scene.json')),center=B(info.map.c),camera=B(info.cam);
  const {P}=fragment(['N','P'].map(key=>local(map,key).parent.parent),['P'],{stops,V,radius:info.map.r});
  const align=fn(map,'face'),update=fn(map,'update');
  assert.equal(local(update,'dt').initializer.getText(),'last === null ? 0 : Math.min(.18, Math.max(0, t - last))');
  const first=P.length;
  assert(first>0&&first===stops.length);
  function newTurn(still){
    const state=createTurn({points:P,center,still});
    const {face}=fragment([align],['face'],{center,UP:V(0,1,0),align:state.face,viewer:null});
    face(camera);
    return state;
  }
  const ordinary=newTurn(false);
  const homes=P.map((_,i)=>ordinary.homeAngle(i));
  let smallest=Infinity;
  for(let i=0;i<first;i++)for(let j=i+1;j<first;j++)smallest=Math.min(smallest,error(homes[i],homes[j]));
  assert(smallest>1e-6);
  let changes=0,steps=0,flings=0,frames=0,grips=0,longest=0;
  const check=(state,index)=>{
    const {turn}=state;
    assert(turn.settled());assert.equal(turn.moving(),false);assert.equal(turn.front(),index);
    assert.equal(turn.heading(),index);assert(error(turn.angle(),homes[index])<1e-9);
  };
  function advance(state,dt){
    for(let i=0;i<Math.ceil(20/dt);i++){
      if(state.turn.settled())return i;
      state.advance(dt);frames++;assert(Number.isFinite(state.turn.angle()));
    }
    assert.fail('A tested turn did not settle in twenty simulated seconds');
  }
  for(const still of [false,true])for(const dt of [1/120,1/60,1/30,.18]){
    const state=newTurn(still),{turn}=state;
    for(let i=0;i<first;i++){
      for(let j=0;j<first;j++)for(const now of [false,true]){
        turn.to(i,true);check(state,i);turn.to(j,now);assert.equal(turn.byHand(),false);
        const ticks=advance(state,dt);
        if(still||now||i===j)assert.equal(ticks,0);
        else assert(Math.abs(ticks*dt-TURN.GLIDE)<=dt+1e-12);
        check(state,j);changes++;
      }
      for(const d of [-1,1]){
        turn.to(i,true);turn.step(d);check(state,(i+d+first)%first);assert(turn.byHand());steps++;
      }
      for(const angle of [-tau,-.37,0,.42,tau])for(const speed of [-15,-9,-.6,0,.6,9,15])for(const lean of [-.2,0,.2]){
        turn.to(i,true);const prior=turn.angle();
        assert.equal(turn.grab(),prior);turn.drag(prior+angle);turn.release(speed,lean);
        assert.equal(turn.moving(),!still);
        const ticks=advance(state,dt);
        longest=Math.max(longest,ticks*dt);
        check(state,turn.front());assert(turn.byHand());flings++;
      }
      turn.nudge(.17);advance(state,dt);check(state,turn.front());
      const value=turn.angle();turn.to(-1,true);turn.to(first,true);assert.equal(turn.angle(),value);
      for(const height of [1,360,1080,2160]){
        const distance=turn.grip({position:camera,fov:info.fov},height);
        assert(Number.isFinite(distance)&&distance>0);grips++;
      }
    }
  }
  const invalid=newTurn(false);
  invalid.turn.to(1.5,true);
  assert.equal(Number.isNaN(invalid.turn.angle()),true);
  const child=(n,kind)=>one(n,ts.isArrowFunction,kind);
  const surface=local(root,'turn').initializer;
  const grip=surface.properties.find(p=>p.name.getText()==='grip');
  const [mid]=all(local(root,'midY'),ts.isArrowFunction);
  const face=fn(root,'face'),coordinates=local(map,'P').initializer;
  for(const [node,name] of [[root,'createTurn'],[mid,'mean height reduction'],[face,'face'],
    [child(face,'home angle'),'home angles'],[grip,'grip'],[child(root.body.statements.at(-1),'home access'),'homeAngle'],
    [align,'alignRouteMap'],[child(coordinates,'route coordinates'),'stopPosition']]){
    source.account(t,node,name,'finite',{notes:'Uses all four Experience timeline positions and the checked camera and center, with the site’s Three.js vector operations. Exercises immediate and animated changes, input directions, speeds, lean, height and update intervals. Settlement results are confined to the sampled trajectories.'});
  }
  return {stops:first,minimumSeparation:smallest,changes,steps,flings,frames,grips,longest,invalid:{index:1.5,angle:'NaN'}};
}
