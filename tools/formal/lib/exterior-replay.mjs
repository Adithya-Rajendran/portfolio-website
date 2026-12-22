// Replay of the exterior shadow controller and shader materials on Three.js objects with a recorded renderer.
import assert from 'node:assert/strict';
import { DepthTexture, Matrix4, MeshDepthMaterial, NearestFilter, OrthographicCamera, ShaderMaterial, Vector3, WebGLRenderTarget, Scene } from 'three';
import { fn, local, fragment } from './source.mjs';

export const surfaceFile='src/station/surface.ts';

export function exteriorApi(source){
  const file=source.tree(surfaceFile);
  return fragment([local(file,'sun').parent.parent,fn(file,'shadow'),fn(file,'surface')],['shadow','surface'],
    {DepthTexture,Matrix4,MeshDepthMaterial,NearestFilter,OrthographicCamera,ShaderMaterial,Vector3,WebGLRenderTarget});
}

export function exteriorReplay(source){
  const {shadow,surface}=exteriorApi(source);
  const scene=new Scene(),calls=[];
  let failure=null;
  const renderer={
    setRenderTarget(target){calls.push({kind:'target',target});},
    render(s,camera){
      assert.equal(s,scene);
      calls.push({kind:'render',override:s.overrideMaterial,camera,bounds:[camera.left,camera.right,camera.bottom,camera.top]});
      if(failure){const e=failure;failure=null;throw e;}
    },
  };
  const sizes={};
  for(const size of [1024,2048]){
    const light=shadow(renderer,scene,size);
    const {depthField,sunMatrix,solar,pixel}=light.uniforms;
    assert(depthField.value instanceof DepthTexture);
    assert.deepEqual([depthField.value.image.width,depthField.value.image.height],[size,size]);
    assert.equal(depthField.value.minFilter,NearestFilter);assert.equal(depthField.value.magFilter,NearestFilter);
    assert.equal(pixel.value,1/size);
    assert(sunMatrix.value instanceof Matrix4&&solar.value instanceof Vector3);
    assert(Math.abs(solar.value.length()-1)<1e-15);
    sizes[size]=calls.length;
  }
  assert.deepEqual(Object.values(sizes),[0,0]);
  const light=shadow(renderer,scene,1024);
  const pass=(angle,spread)=>{
    const before=calls.length;
    light.cast(angle,spread);
    return calls.slice(before);
  };
  const first=pass(0,0);
  assert.deepEqual(first.map(c=>c.kind),['target','render','target']);
  const [bind,draw,unbind]=first,target=bind.target,material=draw.override,camera=draw.camera;
  assert(target instanceof WebGLRenderTarget&&target.depthTexture===light.uniforms.depthField.value);
  assert.deepEqual([target.width,target.height],[1024,1024]);
  assert(material instanceof MeshDepthMaterial&&material.colorWrite===false);
  assert.equal(unbind.target,null);assert.equal(scene.overrideMaterial,null);
  assert.deepEqual(draw.bounds,[-258,258,-258,258]);
  assert(camera instanceof OrthographicCamera&&camera.near===50&&camera.far===1150);
  assert(Math.abs(camera.position.length()-600)<1e-9);
  assert(camera.position.clone().normalize().distanceTo(light.uniforms.solar.value)<1e-12);
  const product=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  assert(product.equals(light.uniforms.sunMatrix.value));
  const sameDepth=new Vector3(0,0,0).applyMatrix4(camera.matrixWorldInverse).z;
  assert(Math.abs(sameDepth+600)<1e-9);
  const cached=[pass(0,0),pass(-0,0),pass(0,-0)].map(c=>c.length);
  assert.deepEqual(cached,[0,0,0]);
  const turned=pass(.25,0),opened=pass(.25,1);
  assert.equal(turned.length,3);assert.deepEqual(opened[1].bounds,[-438,438,-438,438]);
  assert.equal(pass(.25,1).length,0);
  const repeatedNaN=[pass(NaN,1).length,pass(NaN,1).length];
  assert.deepEqual(repeatedNaN,[3,3]);
  failure=new Error('injected depth draw failure');
  assert.throws(()=>light.cast(.5,1),/injected depth draw failure/);
  const stuck={override:scene.overrideMaterial===material,target:calls.at(-1).kind==='render'&&calls.at(-2).target===target};
  assert(stuck.override&&stuck.target);
  const retry=pass(.5,1).length;
  assert.equal(retry,0);assert.equal(scene.overrideMaterial,material);
  const recovered=pass(.75,1);
  assert.deepEqual(recovered.map(c=>c.kind),['target','render','target']);assert.equal(scene.overrideMaterial,null);
  const released=[];
  for(const [name,item] of [['material',material],['target',target],['depth',light.uniforms.depthField.value]]){
    const original=item.dispose.bind(item);
    item.dispose=()=>{released.push(name);original();};
  }
  light.dispose();
  assert.deepEqual(released,['material','target','depth']);
  const normal=surface(light),focus=surface(light,1);
  assert(normal instanceof ShaderMaterial&&focus instanceof ShaderMaterial);
  assert(normal.vertexColors&&focus.vertexColors);
  assert.deepEqual([normal.uniforms.selected.value,focus.uniforms.selected.value],[0,1]);
  const shared=['depthField','sunMatrix','solar','pixel'];
  for(const key of shared)assert(normal.uniforms[key]===light.uniforms[key]&&focus.uniforms[key]===light.uniforms[key]);
  assert.notEqual(normal.uniforms.selected,focus.uniforms.selected);
  const kinds=Object.fromEntries(Object.entries(normal.uniforms).map(([k,u])=>[k,u.value instanceof DepthTexture?'sampler2D':
    u.value instanceof Matrix4?'mat4':u.value instanceof Vector3?'vec3':typeof u.value==='number'?'float':'other']));
  return {sizes:[1024,2048],cachedRepeats:cached.length,boundsAtRest:258,boundsSeparated:438,nanRepeats:repeatedNaN,
    failure:{overrideLeft:stuck.override,targetLeft:stuck.target,retrySkipped:retry===0,recoveredOnNewPose:true},
    released,shared,uniformTypes:kinds};
}
