// Execute the room header reader over the six GLBs, malformed responses and native Three.js skeletons.
import assert from 'node:assert/strict';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fragment, hash } from './source.mjs';
import { roomNames } from '../proofs/routes.mjs';

const array=bytes=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length);
const plain=value=>JSON.parse(JSON.stringify(value));
function reply(status,body=Buffer.alloc(0),start=0){
  return {status,ok:status>=200&&status<300,headers:{get(key){
    assert.equal(key,'content-range');
    return start===null?null:'bytes '+start+'-'+(start+body.length-1)+'/*';
  }},arrayBuffer:async()=>array(body)};
}
async function parse(bytes,cut){
  const gltf=await new GLTFLoader().parseAsync(bytes,'');
  const nodes=[],draws=[];
  gltf.scene.traverse(o=>{
    nodes.push([o.name,o.type,o.children.length,o.position.toArray(),o.quaternion.toArray(),o.scale.toArray()]);
    if(!o.isMesh)return;
    const g=o.geometry;
    const attributes=Object.entries(g.attributes).map(([name,a])=>{
      if(cut)assert.equal(a.count,3);
      return [name,a.itemSize,a.array.constructor.name,a.normalized];
    });
    if(cut){assert.equal(g.index.count,3);assert(g.index.array.every(x=>x===0));}
    draws.push([o.name,o.material.name,o.material.type,attributes,g.index.array.constructor.name]);
  });
  return {nodes,draws};
}
function checkOutput(output,source){
  const view=Buffer.from(output);
  const u32=n=>view.readUInt32LE(n);
  const end=20+u32(12),payload=end+8;
  assert.equal(u32(0),0x46546c67);assert.equal(u32(4),2);assert.equal(u32(8),view.length);
  assert.equal(u32(16),0x4e4f534a);assert.equal(u32(end+4),0x004e4942);
  assert.equal(end%4,0);assert.equal(u32(end),view.length-payload);
  const json=JSON.parse(view.toString('utf8',20,end));
  for(const key of ['meshes','materials','nodes','scenes','asset'])assert.deepEqual(json[key],source[key]);
  assert.equal(json.accessors.length,source.accessors.length);
  assert.equal(json.bufferViews.length,json.accessors.length);
  let at=0;
  for(const [i,a] of json.accessors.entries()){
    const before=source.accessors[i];
    assert.deepEqual(a,{...before,count:3,bufferView:i,byteOffset:0});
    const dim={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],width=a.componentType===5123?2:4;
    const length=4*Math.ceil(3*dim*width/4);
    assert.deepEqual(json.bufferViews[i],{buffer:0,byteOffset:at,byteLength:length});
    at+=length;
  }
  assert.equal(at,u32(end));assert.deepEqual(json.buffers,[{byteLength:at}]);
  assert(view.subarray(payload).every(x=>x===0));
  return {bytes:view.length,sha256:hash(view),binary:at};
}
export async function skeletonReplay(source,file){
  let request;
  const api=fragment(source.tree(file).statements,['flat','pad4','jsonLength','readHead','skeleton'],
    {TextEncoder,TextDecoder,DataView,ArrayBuffer,Uint8Array,fetch:(url,args)=>request(url,args)});
  const eight=Uint8Array.from({length:8},(_,i)=>i+1);
  let copies=0;
  for(let mask=0;mask<128;mask++){
    const list=[];
    let from=0;
    for(let i=0;i<8;i++)if(i===7||(mask>>i)&1){list.push(eight.subarray(from,i+1));from=i+1;}
    for(let n=0;n<=8;n++){
      assert.deepEqual(api.flat(list,n),eight.slice(0,n));copies++;
    }
  }
  const rooms=[];
  for(const id of roomNames){
    const path='assets-src/'+id+'/room.glb',bytes=source.model(path);
    const size=bytes.readUInt32LE(12);
    const json=JSON.parse(bytes.toString('utf8',20,20+size));
    assert.equal(api.jsonLength(bytes),size);
    const before=hash(JSON.stringify(json));
    const output=api.skeleton(json);
    assert.equal(hash(JSON.stringify(json)),before);
    const meta=checkOutput(output,json),original=await parse(array(bytes),false),copy=await parse(output,true);
    assert.deepEqual(copy,original);
    const trials=[];
    for(const method of ['range','full','tiny prefix','restart']){
      let fetched=0,pauses=0,offset=0,reads=0;
      request=(url,{headers})=>{
        assert.equal(url,path);
        const need=offset<20?32768:20+size;
        assert.equal(headers.Range,'bytes='+offset+'-'+(need-1));
        reads++;
        const full=method==='full'||(method==='restart'&&reads===2);
        const pos=full?0:offset;
        const next=full?bytes.length:method==='tiny prefix'?Math.min(need,pos+(reads<=20?1:1023)):
          method==='restart'&&reads===1?24:need;
        const body=bytes.subarray(pos,next);
        fetched+=body.length;offset=pos+body.length;
        return reply(full?200:206,body,pos);
      };
      const got=await api.readHead(path,{between:async()=>{pauses++;}});
      assert.deepEqual(plain(got.json),json);
      assert.equal(got.bytes,fetched);
      assert.equal(pauses,reads-1);
      if(method==='range')assert.equal(fetched,Math.max(32768,20+size));
      if(method==='restart')assert.equal(fetched,bytes.length+24);
      if(method==='tiny prefix')assert.equal(fetched,20+size);
      trials.push({method,reads,fetched});
    }
    rooms.push({id,...meta,draws:original.draws.length,nodes:original.nodes.length,trials});
  }
  const bytes=source.model('assets-src/lobby/room.glb'),head=bytes.subarray(0,20);
  const damaged=(at,n)=>{
    const b=Buffer.from(head);b.writeUInt32LE(n,at);return b;
  };
  const cases=[
    [()=>reply(404),/HTTP 404/],[()=>reply(416),/ends before/],[()=>reply(206,head,1),/range starts/],
    [()=>reply(206,head,null),/range starts/],[()=>reply(200,damaged(0,0)),/not a binary/],
    [()=>reply(206,damaged(16,0)),/not a binary/],[()=>reply(206,damaged(12,4194305)),/more than/],
    [()=>reply(206),/ends before/],[()=>reply(200,head.subarray(0,19)),/ends before/],
    [()=>reply(200,Buffer.concat([damaged(12,4),Buffer.from('null')])),/not an object/],
    [()=>reply(200,Buffer.concat([damaged(12,1),Buffer.from('{')])),SyntaxError],
    [()=>{throw Error('network refused');},/network refused/],
    [()=>({...reply(200),arrayBuffer:async()=>{throw Error('no body');}}),/no body/],
  ];
  for(const [get,check] of cases){
    request=get;
    await assert.rejects(api.readHead('case'),check===SyntaxError?{name:'SyntaxError'}:check);
  }
  const signal={aborted:false,reason:Error('abort')};
  let calls=0;
  request=()=>{calls++;return reply(206,head);};
  await assert.rejects(api.readHead('cancel',{signal,between:async()=>{signal.aborted=true;}}),/abort/);
  await assert.rejects(api.readHead('cancel',{signal}),/abort/);
  assert.equal(calls,1);
  await assert.rejects(api.readHead('wait',{between:async()=>{throw Error('stopped');}}),/stopped/);
  assert.equal(calls,2);
  return {rooms,copies,rejections:cases.length+3};
}
