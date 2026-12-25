// Production Governor executions compared with independently instrumented branch traces.
import assert from 'node:assert/strict';
import { ts, one, all, local, fn, fragment, parse } from './source.mjs';
import { governorFile } from '../proofs/modeStorage.mjs';

export function governorReplay(source){
  const tree=source.tree(governorFile),cls=one(tree,ts.isClassDeclaration,'Governor');
  const guards=all(cls,n=>ts.isIfStatement(n)||ts.isWhileStatement(n));
  const data=guards.map(n=>({line:tree.getLineAndCharacterOfPosition(n.getStart()).line+1,yes:0,no:0}));
  const compiler=(node,globals)=>fragment([local(tree,'clamp').parent.parent,fn(tree,'median'),node],['Governor'],globals).Governor;
  const base=compiler(cls,{}),traces=[];
  let text=cls.getText();
  for(const [i,statement] of [...guards.entries()].reverse()){
    const test=statement.expression,a=test.getStart()-cls.getStart(),b=test.end-cls.getStart();
    text=text.slice(0,a)+'__tested('+i+',('+test.getText()+'))'+text.slice(b);
  }
  const marked=compiler(one(parse('governor.ts',text),ts.isClassDeclaration,'marked governor'),{
    __tested(i,x){data[i][x?'yes':'no']++;return x;},
  });
  let decisions=0,changes=0,streams=0,probes=0;
  const snapshot=c=>JSON.stringify(c,(_,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v);
  function pair(settings,reset,fields={}){
    const a=new base(settings),b=new marked(settings);
    for(const g of [a,b]){g.reset(reset);Object.assign(g,fields);}
    assert.equal(snapshot(a),snapshot(b));
    function act(key,args){
      const {tier,scale,fx}=a;
      const result=a[key](...args),other=b[key](...args);
      if(key==='savedMode'){
        assert.equal(snapshot(result),snapshot(other));assert.equal(snapshot(a),snapshot(b));
        decisions++;return;
      }
      assert.equal(result,other);
      assert.equal(typeof result,'boolean');
      const delta=tier!==a.tier||scale!==a.scale||fx!==a.fx;
      if(a.tierPinned)assert.equal(tier,a.tier);
      if(a.scalePinned)assert.equal(scale,a.scale);
      if(a.fxPinned)assert.equal(fx,a.fx);
      if(!result)assert(!delta,'Silent quality transition');
      if(key==='_gpuUpgrade'){
        assert(Number(tier!==a.tier)+Number(scale!==a.scale)+Number(fx!==a.fx)<=1);
        if(a.fxHeld)assert.equal(a.fx,fx);
        if(a.tierHeld)assert.equal(a.tier,tier);
      }
      if(result)changes++;
      decisions++;
      assert(a.tier===0||a.tier===1);
      assert(Number.isFinite(a.scale));
      assert.equal(snapshot(a),snapshot(b),'The trace changed controller behavior');
      return result;
    }
    return {a,act};
  }
  const modes=[
    [1000/60,null,false],[75,null,false],[10,[3,3],false],[18,[60,50],false],[9,2,true],[245,[1,2],false],
    [300,null,false],[32,[null,'',NaN,0,2000,-2,5],false],[11,2500,false],[19,0,false],[65,[9,9],true],
    [1010,4,false],[0,0,true],[-1,null,false],[Infinity,null,false],
  ];
  for(let bits=0;bits<64;bits++){
    const options={pinned:bits&1?.72:null,tierPinned:!!(bits&2),fxPinned:!!(bits&4),hasGpuTimer:!!(bits&8),
      min:.4393,max:bits&16?1.4:1,tier:bits&32?1:0,target:bits&32?45:60};
    const {a,act}=pair(options,{warm:250,tier:options.tier},{temporalFloor:bits&16?.65:null});
    streams++;
    for(let i=0;i<400;i++){
      const which=i<100?1:i<200?2:i<250?3:i<300?6:(i+bits)%modes.length;
      act('update',modes[which]);
    }
    act('savedMode',[10000]);probes++;
    traces.push({bits,scale:a.scale,tier:a.tier,fx:a.fx});
  }
  for(let bits=0;bits<1024;bits++){
    const cfg={hasGpuTimer:true,min:.45,max:1,tier:1,tierPinned:!!(bits&1),pinned:bits&2?.78:null,fxPinned:!!(bits&4)};
    const reset={tier:1,fx:!!(bits&8),scale:bits&16?.64:1,held:!!(bits&32),fxHeld:!!(bits&64)};
    const initial={upgradeCool:0,_sinceCap:1e9,_goodMs:60000,capScale:bits&128?.86:null,_tier0Gpu:bits&256?8:null};
    const {a,act}=pair(cfg,reset,initial);
    for(let i=0;i<4;i++){
      act('_gpuUpgrade',[a.fitMs,bits&512?1:9,false]);probes++;
    }
  }
  for(const dt of [0,20,75,151,350,1000,2000])for(const gpu of [null,2,[1,2],[40,41]])for(const upload of [true,false]){
    const {act}=pair({tier:1,min:.4,max:1.1},{tier:1,warm:0},{_goodMs:60000,_sinceUpgrade:0,settledMs:5000});
    for(let i=0;i<12;i++){act('update',[dt,gpu,upload]);probes++;}
  }
  for(let bits=0;bits<32;bits++){
    const tier=bits&1,fx=!!(bits&2),pinned=bits&4?.74:null;
    const {act}=pair({tier,pinned},{tier,fx,warm:0,held:true},{_tierByDt:!!(bits&8),_fxTried:!!(bits&16),stalledFrames:2});
    act('stalled',[300,null]);act('savedMode',[12345]);probes+=2;
  }
  for(const scale of [.7,.94,.99999,1])for(const capMs of [0,30])for(const wait of [0,70]){
    const {act}=pair({min:.4,max:1},{scale,warm:0},{_goodMs:59500,capMs,capScale:.45,
      _sinceCap:20,downgradeCool:wait,upgradeCool:0});
    for(let i=0;i<90;i++){act('update',[10,null,false]);probes++;}
  }
  for(const samples of [[45,46],null]){
    const {act}=pair({hasGpuTimer:true,tier:0},{warm:0,fx:false},{_gpuSeen:true,_recentGpu:1,_sinceGpu:0,
      _slowGpuStreak:1,settledMs:6000,_dtWins:[[3000,60]]});
    for(let i=0;i<20;i++){act('update',[75,samples,false]);probes++;}
  }
  const capped=pair({hasGpuTimer:true},{scale:.7,warm:0},{capScale:.5,upgradeCool:0});
  capped.act('_gpuUpgrade',[capped.a.fitMs,2,false]);probes++;
  const sides=data.reduce((n,r)=>n+Number(!!r.yes)+Number(!!r.no),0);
  return {streams,decisions,changes,probes,sides,possible:2*guards.length,guards:data,states:traces};
}
