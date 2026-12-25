// Cross-check the station render and presentation traces without a GPU.
import assert from 'node:assert/strict';
import { fn, fragment, local } from './source.mjs';
import { stationFile } from '../proofs/handoff.mjs';

export function renderReplay(source){
  const tree=source.tree(stationFile);
  const camera={},mirror={},keepArea=new Float32Array(8),SKIP=new Set(),log=[];
  const record=name=>()=>{log.push(name);};
  const renderer={info:{reset:record('reset')},setRenderTarget:target=>{assert.equal(target,post.scene);log.push('target');},
    render:(object,view)=>{assert.equal(view,camera);log.push(object===room.scene?'scene':object===room.eyepiece.mesh?'lens':'wrong');}};
  const post={scene:{},setKeep:area=>log.push(area===keepArea?'retain':'clear'),
    renderOffscreen:(time,bloom)=>{assert.equal(bloom,SKIP.has('bloom'));assert.equal(time,32);log.push('offscreen');},
    render:(time,bloom,view)=>{assert.equal(bloom,SKIP.has('bloom'));assert.equal(time,32);assert.equal(view,camera);log.push('onscreen');}};
  const lighting={mirror:fn=>{log.push('lit');fn();},prepass:record('prepass')};
  const room={scene:{updateMatrixWorld:record('world')}};
  const create=(software,lit)=>fragment(['basePass','reflectionPass','mainPass','draw'].map(k=>fn(tree,k)),['draw'],
    {room,camera,renderer,SKIP,lighting:lit?lighting:null,post,software,mirror,keepArea,renderMirror:record('mirror')});
  let draws=0,presentations=0;
  for(const software of [false,true])for(const lit of [false,true]){
    const {draw}=create(software,lit);
    for(const iris of [null,0,.99999,1])for(let bits=0;bits<128;bits++){
      const skipSun=!!(bits&1),skipMirror=!!(bits&2),keep=!!(bits&4),prepass=!!(bits&8),capture=!!(bits&16),chart=!!(bits&32);
      log.length=0;SKIP.clear();if(skipSun)SKIP.add('sunlight');if(skipMirror)SKIP.add('mirror');if(bits&64)SKIP.add('bloom');
      Object.assign(room,{eyepiece:iris===null?null:{iris:{value:iris},mesh:{}},prepass:prepass?record('sun'):null,
        capture:capture?record('capture'):null,chart:chart?{draw:record('chart')}:null,comms:{area:()=>keep}});
      draw(32);
      const expected=['reset'];
      if(iris!==1){
        expected.push('world');
        if(prepass&&!skipSun)expected.push('sun');
        if(capture)expected.push('capture');
        if(chart)expected.push('chart');
        if(!skipMirror){if(lit)expected.push('lit');expected.push('mirror');}
      }
      if(lit)expected.push('prepass');
      expected.push(keep?'retain':'clear','target',iris===1?'lens':'scene',software?'offscreen':'onscreen');
      assert.deepEqual(log,expected);draws++;
    }
  }
  const frames=new Set();
  const notify=name=>t=>{assert.equal(t,55);log.push(name);};
  const second=notify('second'),late=notify('late');
  frames.add(t=>{notify('first')(t);frames.delete(second);frames.add(late);});frames.add(second);
  const {callFrames}=fragment([local(tree,'callFrames').parent.parent],['callFrames'],{frames});
  log.length=0;callFrames(55);callFrames(55);
  assert.deepEqual(log,['first','second','first','late']);
  const canvas={},observer={read:record('clock')},displayed={copy:record('camera')};
  post.present=record('present');
  let current;
  renderer.getPixelRatio=()=>current;renderer.setDrawingBufferSize=record('size');
  for(let state=0;state<16;state++){
    const busy=!!(state&1),active=!!(state&2),live=!!(state&4),timed=!!(state&8);
    const {run}=fragment([fn(tree,'sizeOutput'),fn(tree,'present')],
      ['run:()=>{renderStart=stamp;present();return [renderTime,renderStart,crop]}'],{performance:{now:()=>2200},stamp:timed?1000:0,
        busy,active,room:live?room:null,renderTime:0,camera,displayed,post,observer,canvas,renderer,W:720,H:480,outputRatio:1.5,
        uTime:{value:55},callFrames:notify('subscriber')},'let renderStart,presentedAt,crop,displayedClock;');
    for(let mask=0;mask<8;mask++){
      log.length=0;
      canvas.width=mask&1?720:1080;canvas.height=mask&2?480:720;current=mask&4?1:1.5;
      const values=run();
      assert.deepEqual(Array.from(values),[timed?1.2:0,0,null]);
      assert.deepEqual(log,[...(mask?['size']:[]),'present','camera','clock',...(!busy&&active&&live?['subscriber']:[])]);
      presentations++;
    }
  }
  return {draws,presentations};
}
