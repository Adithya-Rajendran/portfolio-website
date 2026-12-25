// Execute the original phase class and its query settings, with controllable time and motion.
import assert from 'node:assert/strict';
import { ts,fragment } from './source.mjs';

const close=(a,b)=>assert(Math.abs(a-b)<1e-12,[a,b].join(' vs '));
export function phaseReplay(source,path,configurations){
  const nodes=source.tree(path).statements.filter(x=>!ts.isImportDeclaration(x));
  const build=(q,still=false,time={value:0})=>fragment(nodes,['Phases','CH_SPEED','CH_FIXED'],{
    Q:new Set(Object.keys(q)),num:(key,otherwise)=>q[key]??otherwise,reducedMotion:()=>still,uTime:time
  });
  const frames=[-360.25,-120,-60,-30,-1,-1e-12,0,1e-12,1,30,45,60,90,119.99,120,120.1,360];
  const checks=[{},{roll:0},{roll:31},{roll:-14},{rollat:-60},{rollat:0},{rollat:359.99},{rollat:720}];
  let reads=0,sourceLists=0;
  for(const still of [true,false])for(const q of checks){
    const {Phases}=build(q,still);
    for(const {name,raw,period} of configurations){
      const manifest=JSON.parse(source.read('assets-src/'+name+'/scene.json'));
      const p=new Phases(manifest);
      const stable=raw===6&&!Object.keys(q).length;
      assert.equal(p.stabilized,stable);
      assert.equal(p.period,q.roll??period);
      assert.deepEqual([...p.skySources],stable?(still?[0]:[0,1,5]):Array.from({length:raw},(_,i)=>i));
      sourceLists++;
      for(const t of frames){
        const angle=p.rollAt(t);
        if(q.rollat!=null)close(angle,q.rollat*Math.PI/180);
        else if(still||!p.period)assert.equal(angle,0);
        else if(stable)close(angle,Math.sin(t*Math.PI/60)*Math.PI/60);
        else close(angle,t/p.period*2*Math.PI);
        const [a,b,w]=p.skyAt(t);
        if(p.skySources.length<2)assert.deepEqual([a,b,w],[0,0,0]);
        else{
          for(const k of [a,b])assert(Number.isInteger(k)&&k>=0&&k<p.skySources.length);
          assert(w>=0&&w<1);
          if(stable){assert.equal(a,0);assert.equal(b,angle<0?2:1);assert(w<=.05+1e-15);}
          else assert.equal(b,(a+1)%raw);
          const position=((1-w)*p.skySources[a]+w*p.skySources[b])/raw-angle/(2*Math.PI);
          const seam=p.skySources[a]===raw-1&&b===0?w:stable&&b===2?-w:0;
          close(position+seam,Math.round(position+seam));
        }
        reads++;
      }
    }
  }
  const data={chand:{phases:[0,120,240],layered:['arch']},tex_layers:{arch_c:3}};
  const clock={value:10},api=build({},false,clock);
  let settlements=0,release=0;
  for(let state=0;state<3**6;state++){
    clock.value=10;
    const p=new api.Phases(data);
    assert.equal(p.CH0,1);
    const held=p.chHold;
    close(held,2*Math.PI/3);
    clock.value=17;
    let k=state;
    const live=Array.from({length:2},()=>{
      const e={have:new Set(),failed:new Set(),n:3};
      for(let i=0;i<3;i++,k=Math.floor(k/3)){
        if(k%3===1)e.have.add(i);
        if(k%3===2)e.failed.add(i);
      }
      return e;
    });
    const done=live.every(e=>e.have.size+e.failed.size===3);
    p.settle(live);
    assert.deepEqual([...p.chIn],[0,1,2].map(i=>live.every(e=>e.have.has(i))));
    assert.equal(p.chHold===null,done);
    close(p.phi(17),held);
    close(p.phi(21),held+(done?4*api.CH_SPEED:0));
    if(done)release++;
    clock.value=21;
    p.settle([]);
    close(p.phi(22),held+(done?5:1)*api.CH_SPEED);
    settlements++;
  }
  for(const [still,q,goal] of [[true,{},0],[false,{chand:0},0],[true,{chand:90},Math.PI/2]]){
    const {Phases}=build(q,still);
    const p=new Phases(data);
    close(p.phi(12),goal);
    p.settle([]);close(p.phi(42),goal);
  }
  assert.equal(release,64);
  return {sourceLists,reads,twoLayerFixture:{settlements,release}};
}
