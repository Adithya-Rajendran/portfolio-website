// Three.js target ownership, material reuse and real shader template text under synchronous calls.
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { ts, fragment } from './source.mjs';

export function sunlightReplay(source,path){
  const uMirror={value:0};
  const {windowShadowPass,windowShadow,receiveWindowSun}=fragment(source.tree(path).statements.filter(x=>!ts.isImportDeclaration(x)),
    ['windowShadowPass','windowShadow','receiveWindowSun'],{THREE,uMirror,DSCALE:.5});
  const pair=[{},{}];
  let calls=0,schedules=0,reused=0,retry=0;
  for(const fixed of [false,true])for(let mask=0;mask<4096;mask++){
    const direction=new THREE.Vector3(1,0,0);
    const rt=new THREE.WebGLRenderTarget(4,4);
    let count=0,fail=false,owner=-1,saved=-1;
    const draw=()=>{count++;if(fail)throw new Error('shadow');};
    const current=windowShadowPass(rt,direction,fixed,draw);
    assert.equal(current===draw,!fixed);
    for(let i=0;i<3;i++){
      const op=(mask>>(4*i))&15,index=op&1,dir=op&2;
      direction.set(1,dir,0);fail=!!(op&8);
      if(op&4){rt.dispose();owner=-1;}
      const use=fixed&&owner===index&&dir===saved;
      const prior=count;
      if(use){current(pair[index]);reused++;}
      else if(fail){assert.throws(()=>current(pair[index]),/shadow/);owner=-1;retry++;}
      else{current(pair[index]);owner=index;saved=dir;}
      assert.equal(count,prior+Number(!use));calls++;
    }
    schedules++;
  }
  let hooked=0;
  for(const size of [1,32,256,512,1024,2048,4096,8192]){
    const group=new THREE.Group(),visibility=windowShadow(8/size,size),uniforms={uSunVP:{value:new THREE.Matrix4()}};
    assert(visibility.includes('const int resolution='+size+';'));
    const shared=new THREE.MeshStandardMaterial(),glass=new THREE.MeshStandardMaterial({transparent:true});
    const array=new THREE.MeshStandardMaterial(),basic=new THREE.MeshBasicMaterial();
    const geometry=new THREE.BoxGeometry();
    for(const mat of [shared,glass,shared,basic,[array]])group.add(new THREE.Mesh(geometry,mat));
    const version=[shared,glass,basic,array].map(x=>x.version);
    receiveWindowSun(group,uniforms,visibility);
    assert.notEqual(shared.customProgramCacheKey(),glass.customProgramCacheKey());
    for(const [i,m] of [shared,glass,basic,array].entries())assert.equal(m.version,version[i]+Number(i<2));
    for(const m of [shared,glass]){
      const shader={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader};
      m.onBeforeCompile(shader,{});
      assert.equal(shader.uniforms.uMirror,uMirror);assert.equal(shader.uniforms.uSunVP,uniforms.uSunVP);
      const matches=str=>shader.fragmentShader.split(str).length-1;
      assert.equal(matches(visibility),1);assert.equal(matches('float open=windowVisibility('),1);
      assert.equal(matches('gl_FragColor.a=length(geometryPosition)'),Number(!m.transparent));
      assert.equal(m.blending===THREE.CustomBlending,m.transparent);
      assert(m.customProgramCacheKey().includes(visibility));hooked++;
    }

  }
  return {schedules,calls,reused,retry,hooked};
}
