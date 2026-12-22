// Raw GLB inventory, exhaustive index and float checks, per-primitive byte bounds and sight-line certificates.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { endianness } from 'node:os';
import { lineCertificate } from './sightlines.mjs';
import { Theory, and, or, op, eq, ite, between } from './logic.mjs';

const digest=data=>createHash('sha256').update(data).digest('hex');
const widths={5123:2,5125:4,5126:4},components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const names=['lobby','projects','writing','about','experience','comms'];
const positive=x=>assert(Number.isSafeInteger(x)&&x>0);
const whole=x=>assert(Number.isSafeInteger(x)&&x>=0);
const ordered=(array,count)=>assert.deepEqual(array.slice().sort((a,b)=>a-b),Array.from({length:count},(_,i)=>i));
export function inspectMesh(id,bytes,doors,certificate){
  assert(names.includes(id)&&Buffer.isBuffer(bytes));
  assert.equal(endianness(),'LE','The GLB reader needs little-endian typed arrays');
  const u32=i=>bytes.readUInt32LE(i);
  assert.equal(u32(0),0x46546c67);assert.equal(u32(4),2);assert.equal(u32(8),bytes.length);assert.equal(u32(16),0x4e4f534a);
  const header=u32(12),base=28+header;
  assert(header>0&&header<=4194304&&header%4===0);
  const payload=u32(header+20);
  assert.equal(u32(header+24),0x004e4942);assert.equal(base+payload,bytes.length);
  const j=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,header+20)));
  assert.equal(j.asset.version,'2.0');assert.deepEqual(j.buffers,[{byteLength:payload}]);
  assert(!j.animations&&!j.skins&&!j.extensionsRequired&&!j.images&&!j.textures);
  assert.equal(j.scenes.length,1);assert.equal(j.scene,0);
  ordered(j.scenes[0].nodes,j.nodes.length);
  ordered(j.nodes.filter(n=>n.mesh!==undefined).map(n=>n.mesh),j.meshes.length);
  for(const n of j.nodes){
    assert(!n.children);
    if(n.mesh!==undefined)assert(Object.keys(n).every(key=>['name','extras','mesh'].includes(key)),'Unexpected transform on a mesh node');
  }
  let end=0;
  for(const view of j.bufferViews){
    assert.equal(view.buffer,0);whole(view.byteOffset);positive(view.byteLength);
    assert.equal(view.byteOffset%4,0);assert(view.byteOffset>=end);
    assert(!view.byteStride&&!view.extensions);
    end=view.byteOffset+view.byteLength;assert(end<=payload);
  }
  assert.equal(end,payload);
  ordered(j.accessors.map(a=>a.bufferView),j.bufferViews.length);
  let uniqueIndices=0,uniquePositions=0,floatValues=0,shortest=Infinity,longest=0;
  const arrays=[],accessors=j.accessors.map((a,i)=>{
    const view=j.bufferViews[a.bufferView];
    const size=widths[a.componentType],dim=components[a.type];
    positive(size);positive(dim);positive(a.count);
    assert(!a.sparse&&!a.byteOffset&&!a.extensions);
    assert.equal(view.byteLength,a.count*size*dim,'Accessor and buffer view have different lengths');
    const Type=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
    const data=new Type(bytes.buffer,bytes.byteOffset+base+view.byteOffset,a.count*dim);
    arrays.push(data);
    const row={i,view:a.bufferView,start:view.byteOffset,bytes:view.byteLength,count:a.count,size,dim,component:a.componentType};
    if(dim===1){
      assert([5123,5125].includes(a.componentType)&&view.target===34963&&!a.normalized);
      assert.equal(a.count%3,0);
      let lo=Infinity,hi=-Infinity;
      for(let k=0;k<data.length;k++){lo=Math.min(lo,data[k]);hi=Math.max(hi,data[k]);}
      if(a.min||a.max){assert.deepEqual(a.min,[lo]);assert.deepEqual(a.max,[hi]);}
      row.min=lo;row.max=hi;uniqueIndices+=a.count;
    }else{
      assert.equal(view.target,34962);
      if(dim===4){assert(a.normalized);assert.equal(a.componentType,5123);}
      else{
        assert(!a.normalized);assert.equal(a.componentType,5126);
        floatValues+=data.length;
        const lower=Array(dim).fill(Infinity),upper=Array(dim).fill(-Infinity);
        for(let k=0;k<data.length;k+=dim){
          for(let c=0;c<dim;c++){
            const x=data[k+c];
            assert(Number.isFinite(x),'Nonfinite glTF attribute');
            lower[c]=Math.min(lower[c],x);upper[c]=Math.max(upper[c],x);
          }
          if(dim===3&&!a.min){
            const squared=data[k]**2+data[k+1]**2+data[k+2]**2;
            shortest=Math.min(shortest,squared);longest=Math.max(longest,squared);
          }
        }
        if(a.min||a.max){
          assert.equal(dim,3);assert.deepEqual(a.min,lower);assert.deepEqual(a.max,upper);
          uniquePositions+=a.count;row.min=lower;row.max=upper;
        }
      }
    }
    return row;
  });
  assert(shortest>.999999&&longest<1.000001);
  const draws=[],used=new Set(),primitives=[];
  let vertices=0,references=0;
  for(const [m,mesh] of j.meshes.entries())for(const p of mesh.primitives){
    assert.equal(p.mode??4,4);assert(!p.targets&&!p.extensions);
    whole(p.material);assert(p.material<j.materials.length);
    const attributes=p.attributes,i=p.indices;
    const ix=accessors[i],pos=accessors[attributes.POSITION],norm=accessors[attributes.NORMAL];
    assert(ix.dim===1&&pos.dim===3&&Array.isArray(pos.min)&&norm.dim===3&&!norm.min);
    used.add(i);
    for(const [key,a] of Object.entries(attributes)){
      assert.equal(accessors[a].dim,({POSITION:3,NORMAL:3,TEXCOORD_0:2,TEXCOORD_1:2,COLOR_0:4})[key]);
      assert.equal(accessors[a].count,pos.count,'Mismatched primitive lengths');used.add(a);
    }
    assert(ix.min>=0&&ix.max<pos.count,'A raw mesh index is outside its vertex attributes');
    vertices+=pos.count;references+=ix.count;
    primitives.push({mesh:m,name:mesh.name,attributes,indices:i,material:p.material,gap:pos.count-ix.max});
    draws.push({indices:arrays[i],position:arrays[attributes.POSITION]});
  }
  assert.equal(used.size,accessors.length);
  const lines=doors.filter(d=>d.id===id).map((d,i)=>({label:d.label,...lineCertificate(d.segment,draws,certificate?.lines[i]?.codes)}));
  assert.equal(lines.length,id==='lobby'?2:1);
  return {id,path:'assets-src/'+id+'/room.glb',sha256:digest(bytes),bytes:bytes.length,header,payload,
    meshes:j.meshes.length,uniqueIndices,uniquePositions,floatValues,shortest,longest,vertices,references,triangles:references/3,
    accessors,primitives,lines};
}

function sum(list,key){return list.reduce((n,x)=>n+x[key],0);}
export function meshEvidence(read,doors,prior){
  const rooms=names.map((id,i)=>inspectMesh(id,read('assets-src/'+id+'/room.glb'),doors,prior?.rooms[i]));
  const totals=Object.fromEntries(['bytes','meshes','uniqueIndices','uniquePositions','floatValues','vertices','references','triangles'].map(k=>[k,sum(rooms,k)]));
  const lines=rooms.flatMap(r=>r.lines);
  return {rooms,...totals,primitives:rooms.flatMap(r=>r.primitives).length,accessors:rooms.flatMap(r=>r.accessors).length,
    tests:sum(lines,'triangles'),oblique:sum(lines,'oblique')};
}

function classRows(data){
  const rows=new Map();
  for(const model of data.rooms)for(const row of model.accessors){
    const key=row.component+'-'+row.dim;
    const {dim,size,count,start,bytes}=row,tail=model.payload-start-bytes;
    assert.equal(bytes,count*dim*size);whole(tail);
    const range=rows.get(key)??{key,dim,size,min:count,max:count,minTail:tail};
    range.min=Math.min(count,range.min);range.max=Math.max(count,range.max);range.minTail=Math.min(tail,range.minTail);
    rows.set(key,range);
  }
  return [...rows.values()];
}

export function byteTheory(data){
  const t=new Theory('mesh-buffers','Every room, vertex, index and attribute byte interval');
  const rows=classRows(data);
  const count=t.int('count'),k=t.int('attribute'),offset=t.int('offsetWords'),tail=t.int('tail');
  const bytes=t.int('componentWidth'),dim=t.int('components'),stride=t.int('stride'),record=t.int('element'),part=t.int('component');
  const header=t.int('binaryStart'),size=t.int('fileBytes'),base=t.int('start',op('+',header,op('*',4,offset)));
  const le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b),add=(...n)=>op('+',...n);
  const product=(f,n)=>rows.reduceRight((r,row,i)=>ite(eq(k,i),op('*',f(row),n),r),0);
  const span=n=>product(x=>x.dim*x.size,n);
  const start=t.int('elementStart',add(base,span(record))),component=t.int('componentStart',add(start,product(x=>x.size,part)));
  const range=or(...rows.map(({dim:d,size:b,min,max,minTail},i)=>and(eq(k,i),eq(bytes,b),eq(dim,d),eq(stride,b*d),between(count,min,max),le(minTail,tail))));
  t.assume(range,le(0,offset),between(record,0,op('-',count,1)),between(part,0,op('-',dim,1)),
    or(...data.rooms.map(m=>and(eq(header,m.header+28),eq(size,m.bytes)))),eq(size,add(base,span(count),tail)));
  t.prove('Every component begins within its element and ends no later than the element boundary',
    and(le(start,component),le(add(component,bytes),add(start,stride))));
  t.prove('Every element lies entirely inside its declared view and file, past the two chunk headers',
    and(le(header,base),le(base,start),le(add(start,stride),add(base,span(count))),le(add(base,span(count)),size),lt(size,4294967296)));
  t.prove('A whole element has a positive stride and advancing to a later element cannot overlap the previous one',
    and(lt(0,stride),eq(add(start,stride),add(base,span(add(record,1))))));
  for(const [i,row] of rows.entries())t.cover('A real element shape is represented for '+row.key,eq(k,i));
  t.facts={rows};
  return t;
}
