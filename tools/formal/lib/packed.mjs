// Project all six room and probe manifests onto the reviewed packing plan.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const packFile='tools/pack.py';
const spans=[
  ['BUNDLE_SIZE =','def run(','6541006a14170aece4ea9e639c95fe6ad9e4fd814dac01dfffec6a2a55765326'],
  ['def pack(room):','def texture_codec(','052f54e4605b2ed67d363dbd4f34c3e062bd5d846e39b4f0cc7f122c93685855'],
  ['def encode(room,','    cache = None','77aed13cb1d48ec79dad7951887aa56368ce7a64b481f36b0236dd6551ee1b6c'],
  ["    info.pop('tex_split'","    models(room, src, dst, info)",'7bdb3ab3943153bfa0d0ba8dbb3bc01c5d65015c175396fc2b6e45b468ffaddd']
];
export function checkPackSource(text){
  for(const [from,to,expected] of spans){
    const i=text.indexOf(from),j=text.indexOf(to,i+1);
    assert(i>=0&&j>i&&i===text.lastIndexOf(from));
    assert.equal(createHash('sha256').update(text.slice(i,j)).digest('hex'),expected,'Review packer segment '+from);
  }
}

export function roomPlan(source,name){
  checkPackSource(source.read(packFile));
  const read=key=>JSON.parse(source.read('assets-src/'+name+'/'+key+'.json'));
  const data=read('scene'),probe=read('probe');
  assert.equal(data.room,name);assert(data.finish);assert(!data.chand);
  assert.equal(probe.alpha,'interior');assert.equal(probe.encoding,'sqrt');assert(probe.probes.length);
  assert.deepEqual(probe.roughness,[0,.25,.5,.75,1]);
  const materials=data.groups.filter(k=>!k.startsWith('floor')).sort();
  assert.deepEqual([...data.finish.groups].sort(),materials);
  const layers={},names=[...data.groups,'probe_c'];
  if(data.portal)names.push('backdrop');
  for(const g of data.finish.groups)names.push(g+'_f');
  for(const g of data.spin?.layered??[]){
    assert(data.groups.includes(g));
    names.push(g+'_a');
    layers[g+'_s']=data.spin.phases;
    for(let k=0;k<data.spin.phases;k++)names.push(g+'_s'+k);
  }
  assert.equal(new Set(names).size,names.length);
  assert(names.every(n=>/^[A-Za-z0-9_]+$/.test(n)));
  const info={...data,probe:{...probe,groups:materials,layout:'mips'},tex_layers:layers};
  assert(!info.tex_split&&!info.tex_mobile&&!info.tex_stream);
  return {info,plan:{name,jobs:names.sort(),layers,probeSlices:probe.probes.length*probe.roughness.length}};
}

export function textureFixture(id,levels=13) {
  const buf=new Uint8Array(400+levels*16);
  const view=new DataView(buf.buffer);
  buf.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
  for(const [offset,value] of [[20,4096],[24,4096],[36,1],[40,levels]])view.setUint32(offset,value,true);
  for(let i=0;i<levels;i++){
    const at=400+(levels-1-i)*16;
    for(const [j,v] of [at,16,16].entries())view.setBigUint64(80+24*i+8*j,BigInt(v),true);
    buf.set([id,i],at);
  }
  return buf;
}

function limits(name,room){
  const phase=name.match(/_([cs][0-9]+)$/);
  if(phase)return [4,3,phase[1]];
  if(name==='backdrop')return [2,1,'sky'];
  if(name.endsWith('_f'))return [4,3,'materials'];
  if(name.endsWith('_a'))return [room==='about'&&name==='folio_a'?3:4,2,'materials'];
  return [3,2,'light'];
}

export function packFixture(plan){
  const {name:room,jobs}=plan;
  const streams=[],ids=new Map(),index={};
  function store(family,key,data,drop){
    let number=ids.get(family);
    if(number===undefined||streams[number].length+data.length>768*1024){
      number=streams.length;ids.set(family,number);
      streams.push([]);
    }
    const file=streams[number];
    index[key]=[number,file.length,data.length,drop];
    file.push(...data);
  }
  const cut=drop=>400+(13-drop)*16;
  let probe;
  for(const [i,name] of jobs.entries()){
    const bytes=textureFixture(i+1);
    if(name==='probe_c'){probe=bytes;continue;}
    const [low,high,family]=limits(name,room);
    const early=(room!=='experience'&&['archL','archR','archC','back','foliage','backdrop','floorN','floorF'].includes(name))||
      (['lobby','writing','projects'].includes(room)&&name==='props')||name.endsWith('_f');
    if(early)store('light:0',name+'.start',bytes.slice(0,cut(low+1)),low+1);
    store(family+(early?':rest':':0'),name,bytes.slice(early?cut(low+1):0,cut(low)),low);
    store(family+':1',name+'.mid',bytes.slice(cut(low),cut(high)),high);
    store(family+':2',name+'.tail',bytes.slice(cut(high)),0);
  }
  const files=streams.map(a=>new Uint8Array(a));
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
  const indexDigest=sha(JSON.stringify([Object.entries(index).sort(([a],[b])=>a<b?-1:a>b?1:0),files.map(sha)]));
  return {files,index,probe,indexDigest};
}
