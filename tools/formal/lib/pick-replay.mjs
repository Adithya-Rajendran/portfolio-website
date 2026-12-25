// Concrete room hit, screen-bound and tour replays against controlled geometry.
import assert from 'node:assert/strict';
import { fn, local, fragment, parse } from './source.mjs';
import { pickingFile } from '../proofs/picking.mjs';
import { stationFile } from '../proofs/handoff.mjs';

const bits=[false,true];
export function pickReplay(source){
  const tree=source.tree(pickingFile);
  const methods=['pickHit','outline','rectOf','toRect','tourOrder'];
  const originals=methods.map(name=>fn(tree,name));
  let live,called;
  class Vector3{
    copy(p){Object.assign(this,p);return this;}
    applyMatrix4(m){assert(m==='inverse'||m==='projection');return this;}
  }
  class Box3{
    setFromObject(m){this.point=m;return this;}
    getCenter(v){v.copy(this.point);}
  }
  const ray={intersectObject(obj,recurse){
    assert(recurse&&obj.visible);called.push('target');return obj.hit?[{object:obj}]:[];
  },intersectObjects(items,recurse){
    assert(!recurse);called.push('scene');live=Array.from(items);
    return live.filter(m=>m.hit).map(m=>({object:m}));
  }};
  const globals={THREE:{Vector3,Box3},_v:new Vector3(),ray,aimRay(r){assert.equal(r,ray);called.push('aim');}};
  const api=fragment([local(tree,'PAD').parent.parent,...originals],methods,globals);
  let rays=0,tours=0,rectangles=0;
  for(const mode of ['none','hidden','empty','missing','hit'])for(const list of bits)for(let mask=0;mask<512;mask++){
    let visits=0;
    const picks=Array.from({length:3},(_,i)=>({mesh:{id:i,hit:!!(mask&(1<<i))},reads:!!(mask&(8<<i)),live:()=>!!(mask&(64<<i))}));
    const focus=picks[0],target={visible:mode!=='hidden',hit:mode==='hit'},enterPick={reads:true};
    focus.list=list;focus.enterTarget=()=>mode==='none'?null:target;
    focus.enter=()=>{visits++;return mode==='missing'?null:enterPick;};
    called=[];live=null;
    const result=api.pickHit(picks,{},10,10,320,240,focus);
    assert.equal(visits,Number(!['none','hidden'].includes(mode)));
    if(mode==='hit'){
      assert.equal(result.pick,enterPick);assert.equal(result.hit.object,target);assert.equal(live,null);
    }else{
      const allowed=picks.filter(p=>p.live()&&(!list||p===focus||p.reads));
      assert.deepEqual(live,allowed.map(p=>p.mesh));
      const visible=allowed.filter(p=>p.mesh.hit);
      const chosen=visible.find(p=>p.reads)??visible[0];
      assert.equal(result?.pick,chosen);assert.equal(result?.hit.object,chosen?.mesh);
    }
    assert.deepEqual(called,['aim',...(['hit','empty'].includes(mode)?['target']:[]),...(mode==='hit'?[]:['scene'])]);
    rays++;
  }
  const cam={matrixWorldInverse:'inverse',projectionMatrix:'projection',near:1};
  for(const w of [17,18,20,320,1440])for(const h of [17,18,240,780]){
    for(const z of [-2,-1,-0.999])for(const x of [-1.2,-1,0,1,1.2])for(const y of [-1,0,1])for(const span of [0,0.01,0.5,2]){
      const outline=[{x,y,z:-2},{x:x+span,y:y+span,z}];
      const result=api.rectOf({bounds:()=>outline},cam,w,h);
      const left=Math.max(8,(x+1)/2*w-6),right=Math.min(w-8,(x+span+1)/2*w+6);
      const top=Math.max(8,(1-(y+span))/2*h-6),bottom=Math.min(h-8,(1-y)/2*h+6);
      const width=right-left,height=bottom-top;
      const good=z<=-1&&width>=2&&height>=2&&width*height<=0.6*w*h;
      assert.equal(result!==null,good);
      if(good)assert.deepEqual({...result},{x:left,y:top,left,top,width,height,right:left+width,bottom:top+height});
      rectangles++;
    }
  }
  assert.equal(api.rectOf({bounds:()=>[]},cam,100,100),null);
  for(const projects of bits)for(let mask=0;mask<4096;mask++){
    const xs=Array.from({length:3},(_,i)=>({inspection:!!(mask&(1<<i)),aside:!!(mask&(8<<i)),door:!!(mask&(64<<i)),
      station:(mask&(512<<i))?2-i:undefined,mesh:{x:1-i,z:-2}}));
    const live=xs.filter(p=>!projects||!p.door),front=live.filter(p=>p.inspection&&!p.aside);
    const expected=front.length?[...front,...live.filter(p=>!p.aside&&!p.inspection)]:[
      ...live.filter(p=>p.station!==undefined).reverse(),...live.filter(p=>p.station===undefined&&!p.aside).reverse()];
    const actual=Array.from(api.tourOrder(xs,{x:0,z:0},projects?'projects':'lobby'));
    assert.equal(actual.length,expected.length);
    for(let i=0;i<expected.length;i++)assert.equal(actual[i],expected[i]);
    tours++;
  }
  const step=fn(fn(source.tree(stationFile),'createStation'),'step');
  const wrapper=parse('step.ts','function move(busy, tour, pick, d){ const result=[], focus={pick}, tourOrder=()=>tour, setFocus=value=>result.push(value);'+step.getText()+' step(d); return result; }');
  const {move}=fragment([fn(wrapper,'move')],['move']);
  let steps=0;
  for(const size of [0,1,2,3,4,6,31,100]){
    const xs=Array.from({length:size},(_,i)=>({i}));
    for(const d of [-1,1])for(let index=-1;index<size;index++)for(const busy of bits){
      const result=move(busy,xs,xs[index]??null,d);
      assert.equal(result.length,busy?0:1);
      const expected=index<0?(d===1?0:size-1):(index+d+size)%size;
      if(!busy)assert.equal(result[0],xs[expected]);
      steps++;
    }
  }
  return {rays,tours,rectangles,steps,emptyOutline:true};
}
