// Native smallKTX2 runs with per-level payload tags, Basis descriptors and absent metadata.
import assert from 'node:assert/strict';
import { fragment } from './source.mjs';

const padded=(v,a)=>v+(a-v%a)%a;
const fixture=(n,scheme,form,shuffled)=>{
  const w=2**(n-1)+1,h=form===0?0:form===3?w:w-2;
  const layers=form<2?0:form===2?5:2,faces=form===3?6:1;
  const per=20*Math.max(layers,1)*faces;
  const dfd=Buffer.from([9,8,7,6,5,4,3,2]);
  const kvd=Buffer.alloc(form%2?12:0,27);
  const sgd=Buffer.alloc(scheme===1?20+n*per+11:form===2?7:0,37);
  if(scheme===1){
    sgd.fill(13,0,20);
    for(let i=0;i<n;i++)sgd.fill(60+i,20+i*per,20+(i+1)*per);
  }
  let end=80+24*n;
  const format=end;end+=dfd.length;
  const key=kvd.length?end:0;end+=kvd.length;
  const global=sgd.length?padded(end,8):0;if(sgd.length)end=global+sgd.length;
  const levels=Array.from({length:n},(_,i)=>({data:Buffer.alloc(2+(7*i+form)%29,i+1),at:0,raw:3000+i}));
  const order=Array.from({length:n},(_,i)=>n-1-i);
  if(shuffled)order.push(order.shift());
  for(const i of order){end=padded(end,scheme?1:16);levels[i].at=end;end+=levels[i].data.length;}
  const buf=Buffer.alloc(end);
  buf.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
  for(const [i,value] of [0,1,w,h,0,layers,faces,n,scheme,format,dfd.length,key,kvd.length].entries())buf.writeUInt32LE(value,12+4*i);
  buf.writeBigUInt64LE(BigInt(global),64);buf.writeBigUInt64LE(BigInt(sgd.length),72);
  buf.set(dfd,format);buf.set(kvd,key);buf.set(sgd,global);
  for(const [i,l] of levels.entries()){
    const at=80+24*i;
    buf.writeBigUInt64LE(BigInt(l.at),at);buf.writeBigUInt64LE(BigInt(l.data.length),at+8);buf.writeBigUInt64LE(BigInt(l.raw),at+16);buf.set(l.data,l.at);
  }
  return {buf,levels,w,h,sgd,dfd,kvd,per};
};

export function mipReplay(source,path){
  const {smallKTX2}=fragment(source.tree(path).statements,['smallKTX2']);
  let valid=0,payloads=0,groups=0,empty=0,rejected=0;
  const bytes=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
  for(const scheme of [0,1,2,3])for(const form of [0,1,2,3])for(let n=2;n<=13;n++)for(const shuffled of [true,false]){
    const {buf,levels,w,h,sgd,dfd,kvd,per}=fixture(n,scheme,form,shuffled);
    for(const drop of [-1,0,n,n+1]){
      assert.throws(()=>smallKTX2(bytes(buf),drop),/cannot drop/);
      rejected++;
    }
    for(let drop=1;drop<n;drop++){
      const kept=levels.slice(drop);
      const size=Math.max(...kept.map(x=>x.at+x.data.length));
      const prefix=bytes(buf.subarray(0,size));
      assert.throws(()=>smallKTX2(prefix.slice(0,-1),drop),/kept level is past/);rejected++;
      const out=Buffer.from(smallKTX2(prefix,drop));
      assert.deepEqual(Buffer.from(prefix),buf.subarray(0,size));
      assert.deepEqual(out.subarray(0,20),buf.subarray(0,20));
      assert.deepEqual(out.subarray(28,40),buf.subarray(28,40));
      const u64=at=>Number(out.readBigUInt64LE(at));
      assert.equal(out.readUInt32LE(20),Math.max(1,Math.floor(w/2**drop)));
      assert.equal(out.readUInt32LE(24),h?Math.max(1,Math.floor(h/2**drop)):0);
      assert.equal(out.readUInt32LE(40),n-drop);assert.equal(out.readUInt32LE(44),scheme);
      const global=scheme===1?Buffer.concat([sgd.subarray(0,20),sgd.subarray(20+per*drop)]):sgd;
      if(scheme===1)groups+=kept.length;
      let end=80+24*kept.length;
      for(const [field,payload] of [[48,dfd],[56,kvd],[64,global]]){
        const at=field===64?u64(field):out.readUInt32LE(field);
        const total=field===64?u64(field+8):out.readUInt32LE(field+4);
        assert.equal(total,payload.length);
        if(!payload.length){assert.equal(at,0);empty++;continue;}
        if(field===64)end=padded(end,8);
        assert.equal(at,end);assert.deepEqual(out.subarray(at,at+total),payload);end+=total;
      }
      for(const [i,l] of [...kept.entries()].sort((a,b)=>a[1].at-b[1].at)){
        const pos=80+24*i,base=u64(pos),count=u64(pos+8),raw=u64(pos+16);
        assert.equal(base,padded(end,scheme?1:16));assert.equal(count,l.data.length);assert.equal(raw,l.raw);
        assert.deepEqual(out.subarray(base,base+count),l.data);end=base+count;payloads++;
      }
      assert.equal(out.length,end);valid++;
    }
  }
  return {valid,payloads,groups,empty,rejected};
}
