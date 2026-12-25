// Check the generated Float32 attributes, winding, adjacent rectangles and sampled directions.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fragment } from './source.mjs';

export function cubeReplay(source,path){
  const nodes=source.tree(path).statements.filter(x=>!ts.isImportDeclaration(x));
  const {cubeLayout}=fragment(nodes,['cubeLayout'],{THREE});
  const cases=new Set();
  for(let pow=6;pow<=15;pow++)for(const delta of [-1,0,1]){
    const width=2**pow+delta;if(width>=64)cases.add(width);
  }
  let tiles=0,pairs=0,vertices=0,triangles=0,panorama;
  for(const input of cases){
    const {width,height,geometry:g}=cubeLayout(input);
    const n=Math.floor(Math.log2(input)),levels=n+1;
    const pos=g.getAttribute('position'),dir=g.getAttribute('direction'),indexes=g.index;
    assert.equal(height,2**n);assert.equal(width,3*Math.max(112,height/4));
    assert.equal(pos.count,levels*6*4);assert.equal(dir.count,pos.count);assert.equal(indexes.count,levels*36);
    if(input===512)panorama={width,height,levels,tiles:levels*6};
    const boxes=[];
    for(let i=0;i<pos.count;i+=4){
      const face=i/4%6,axis=face%3,sign=face>=3?-1:1;
      const left=pos.getX(i),bottom=pos.getY(i),right=pos.getX(i+3),top=pos.getY(i+3);
      assert(-1<=left&&left<right&&right<=1&&-1<=bottom&&bottom<top&&top<=1);
      for(const [x0,y0,x1,y1] of boxes){
        assert(x1<=left||right<=x0||y1<=bottom||top<=y0);
        pairs++;
      }
      boxes.push([left,bottom,right,top]);tiles++;
      for(let j=0;j<4;j++){
        const at=i+j;
        assert.equal(pos.getX(at),j<2?left:right);assert.equal(pos.getY(at),j%2?top:bottom);assert.equal(pos.getZ(at),0);
        const ray=[dir.getX(at),dir.getY(at),dir.getZ(at)];
        assert.equal(ray[axis],sign);assert(ray.every(c=>Math.abs(c)>=1&&Math.abs(c)<=8/7+1e-6));
        assert(dir.getW(at)>=0&&dir.getW(at)<=4);vertices++;
      }
      const vertex=k=>new THREE.Vector3().fromBufferAttribute(pos,k);
      for(const shift of [0,3]){
        const offsets=Array.from(indexes.array.slice(i/4*6+shift,i/4*6+shift+3));
        assert(offsets.every(k=>k>=i&&k<i+4));
        const [a,b,c]=offsets.map(vertex);
        assert(b.sub(a).cross(c.sub(a)).z>0);triangles++;
      }
    }
    g.dispose();
  }
  return {cases:cases.size,tiles,pairs,vertices,triangles,panorama};
}
