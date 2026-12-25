// Concrete binary64 and Float32 projection checks separate from the exact-real proof.
import assert from 'node:assert/strict';
import { ts,fragment } from './source.mjs';
import { flightFile,frameInputs,flightNames } from './flight-shapes.mjs';

export function flightReplay(source){
  const tree=source.tree(flightFile),frames=frameInputs(source);
  const code=tree.statements.filter(n=>!ts.isImportDeclaration(n));
  const {camera,hatch,turn,shadow,orbitLimits}=fragment(code,['camera','hatch','turn','shadow','orbitLimits'],{frames});
  const apply=(m,p)=>Array.from({length:4},(_,i)=>m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+m[i+12]);
  let projections=0,cameras=0,maxError=0,minDepth=Infinity,maxDepthError=0,turns=0,solar=0;
  const check=(view,p,atRest=false)=>{
    const {x,y,depth}=view.project(p);
    const [a,b,c,w]=apply(view.projection,p);
    assert(depth>0&&w>0);
    if(atRest)assert(depth>=839);
    assert(Math.abs(c-1.0005*w+1.500375)<.00025);
    maxError=Math.max(maxError,Math.abs((.5+.5*a/w)-x),Math.abs((.5-.5*b/w)-y));
    maxDepthError=Math.max(maxDepthError,Math.abs(w-depth));
    minDepth=Math.min(minDepth,depth);
    projections++;
  };
  const motions=[0,.001,.125,.25,.5,.75,.875,.999,1];
  const widths=[1,349,350,384,385,424,425,439,440,639,640,1920];
  for(const key of flightNames){
    const frame=frames[key],mat=shadow(frame.sun);
    for(const [name,pin] of Object.entries(frames.modules)){
      const expected=pin.slice();expected[0]+=frames.hatch;
      assert.deepEqual([...hatch(name)],expected);
      check(camera(frame),pin,true);cameras++;
      for(let i=0;i<32;i++){
        const p=turn(pin,2*i*Math.PI/32);
        assert(Math.abs(Math.hypot(...p)-Math.hypot(...pin))<1e-10);
        const [x,y,z,w]=apply(mat,p);
        assert.equal(w,1);
        assert(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<1);
        turns++;solar++;
      }
    }
    for(const width of widths){
      const {left,pitch}=orbitLimits(width);
      for(const dx of [-.7,left-.046,0,.64+.046])for(const dy of [-pitch-.032,0,pitch+.032]){
        const view=camera(frame,dx,dy);cameras++;
        for(const [name,pin] of Object.entries(frames.modules)){
          check(view,pin,true);
          const target=hatch(name);
          for(const p of motions){
            const course=camera(frame,dx,dy,p,target);
            cameras++;check(course,target,p===0);
            if(p===0)assert.deepEqual(course.projection,view.projection);
            if(p===1){
              const {x,y}=course.project(target);
              assert(Math.abs(x-.5)<1e-12&&Math.abs(y-.5)<1e-12);
            }
          }
        }
      }
    }
  }
  assert(maxError<2e-6&&maxDepthError<.0002);
  source.record('Native flight projections and Float32 column multiplication',code);
  return {cameras,projections,turns,solar,widths:widths.length,motions:motions.length,
    minDepth:Math.floor(minDepth*1e6)/1e6,maxDepthError:Math.ceil(maxDepthError*1e10)/1e10,maxError:Math.ceil(maxError*1e12)/1e12};
}
