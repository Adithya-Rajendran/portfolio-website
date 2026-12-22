// Cross-check source ranges with the independent receiver inventory and rederive integer safety.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { validRule, boundTheory } from './index-model.mjs';
import { inhabited } from './inhabited.mjs';

const hash=data=>createHash('sha256').update(data).digest('hex');
const accepted='bfeb745b54d51eac8cab15be6ab9d740b94e4b9c7fdcd76c191a584d88a69116';
const canvas={moveTo:2,lineTo:2,rect:4,arc:5,quadraticCurveTo:4,bezierCurveTo:6,setLineDash:1,
  fillRect:4,clearRect:4,strokeRect:4,fillText:3,strokeText:3};
const labels=['guard','loop','capture','split','allocation','block','tuple','canvas','vector','minimum','dynamic','record','unknown'];
export const indexData=e=>JSON.stringify(e)+'\n';
export const indexClass=r=>['record','unknown','minimum','dynamic'].includes(r.basis)?r.basis:
  r.typedIndex||['tuple','canvas','vector'].includes(r.basis)?'contract':'derived';
export function indexSummary(evidence){
  const out={};
  for(const g of evidence.groups)for(const r of g.sites){
    const count=out[r.owner]??={sites:0,derived:0,contract:0,minimum:0,dynamic:0,record:0,unknown:0};
    count.sites++;count[indexClass(r)]++;
  }
  return out;
}

function lengthTest(raw,base){
  const parse=x=>lengthTest(x.trim(),base);
  for(const op of ['||','&&']){
    if(raw.includes(op))return raw.split(op).map(parse).reduce((a,b)=>[op,a,b]);
  }
  if(raw.startsWith('!'))return ['!',parse(raw.slice(1))];
  const needle=base+'.length';
  if(raw===needle)return ['distinct',0];
  if(raw.startsWith(needle)){
    const [,op,n]=raw.slice(needle.length).match(/^ (===|!==|>|<|<=|>=) (\d+)$/);
    return [op==='==='?'=':op==='!=='?'distinct':op,Number(n)];
  }
  return '?';
}

function allocationSize(text){
  if(text==="m[1].split(',')")return 1;
  if(text==='new Uint8Array(4)')return 4;
  assert(text.startsWith('[')&&text.endsWith(']'));
  assert(!text.includes('...'));
  const flat=text.slice(1,-1).replace(/'[^'\n]*'/g,'s').replace(/\{[^{}]*\}/g,'obj');
  assert.match(flat,/^[\s\w.,*]+$/);
  return flat.trim().replace(/,$/,'').split(',').length;
}

function verifyStep(row,rule,slice,base,key,guard){
  const [mode,start,stride,offset,delta,group]=rule;
  assert.equal(mode,row.basis);
  const init=slice(row.head.slice(0,2)),step=slice(row.head.slice(2));
  const [,i,k]=init.match(/^let (\w+) = (\d+)$/);
  assert.equal(Number(k),start);assert.equal(offset,1);
  assert.equal(guard,i+' < '+base+'.length');
  assert.equal(key,i+(delta?' + '+delta:''));
  if(stride===1)assert([i+'++','++'+i].includes(step));
  else assert.equal(step,i+' += '+stride);
  if(mode==='loop')return;
  assert.equal(group,row.group);
  const producer=slice(row.producer);
  if(group===4){
    assert.equal(producer,base==='bytes'?'new Uint8Array(count * 4)':'g.createImageData(128, 128)');
    return;
  }
  assert.equal(group,2);assert.equal(producer,'this.pts');assert.equal(base,'p');
  assert.equal(row.edits.length,8);
  for(const [size,a,b] of row.edits){
    const code=slice([a,b]);assert.equal(size%group,0);
    if(size===0)assert(['[]','this.pts = []'].includes(code));
    else{
      const [,args]=code.match(/^this\.pts\.push\(([^()]+)\)$/);
      assert.equal(args.split(',').length,size);
    }
  }
}

function verifySource(row,rule,source){
  const {start,base:stop,end,basis}=row;
  const slice=([a,b])=>{
    assert(Number.isInteger(a)&&Number.isInteger(b)&&0<=a&&a<b&&b<=source.length);
    return source.slice(a,b);
  };
  const key=slice(row.key),base=slice([start,stop]);
  assert(stop<=row.key[0]&&row.key[1]<end);
  assert.match(source.slice(stop,row.key[0]),/^\s*(\?\.)?\[\s*$/);
  assert.match(source.slice(row.key[1],end),/^\s*\]$/);
  const origin=row.origin&&slice(row.origin);
  if(basis==='minimum'){
    const [mode,k]=rule;
    assert(['probe','suffix'].includes(mode));
    assert.equal(key,mode==='probe'?String(k):base+'.length - '+k);
    return;
  }
  if(!rule)return;
  if(basis==='block'||basis==='loop')return verifyStep(row,rule,slice,base,key,origin);
  let [mode,n,lo,hi]=rule;
  if(basis==='guard'){
    assert.equal(mode,'guard');assert.equal(row.positive,rule[1]);
    assert.deepEqual(lengthTest(origin,base),rule[2]);
    [mode,lo,hi]=rule.slice(3);
  }else{
    if(basis==='tuple'){
      assert(row.lengths.every(x=>Number.isSafeInteger(x)&&x>0));
      assert.equal(n,Math.min(...row.lengths));
    }else if(basis==='vector'){
      assert.equal(n,3);assert.equal(origin,base+': V');
    }else if(basis==='canvas'){
      assert.equal(origin,"'"+row.methods.at(-1)[0]+"'");
      for(const [method,min] of row.methods)assert.equal(canvas[method],min);
      assert.equal(n,Math.min(...row.methods.map(([,m])=>m)));
    }else if(basis==='capture'){
      const stop=origin.lastIndexOf('/');
      assert(origin.startsWith('/')&&stop>0);
      const re=new RegExp('(?:)|(?:'+origin.slice(1,stop)+')',origin.slice(stop+1));
      assert.equal(re.exec('').length,n,'Capture count differs from the runtime');
      if(row.assignment){
        const [,symbol]=slice(row.assignment).match(/^m = (HEADING|ITEM)\.exec\(line\)$/);
        assert(source.slice(0,row.origin[0]).endsWith('const '+symbol+' = '));
      }
    }else if(basis==='split'){
      assert.match(origin,/\.split\('[^']+'(?:, 1)?\)$/);assert.equal(n,1);
    }else{
      assert.equal(basis,'allocation');assert.equal(n,allocationSize(origin));
    }
  }
  if(mode==='tail'){
    assert.equal(key,base+'.length - '+lo);
    return;
  }
  assert.equal(mode,'fixed');
  if(row.typedIndex||basis==='vector'&&key==='i'){
    assert.equal(key,row.typedIndex?'this.target':'i');
    assert.deepEqual([lo,hi],[0,2]);
  }else {assert.equal(lo,hi);assert.equal(key,String(lo));}
}

export function validateIndices(evidence,catalog,inputs,receivers,formula,comparison=false){
  const stats={sha256:hash(indexData(evidence)),sites:0,owners:0,checkedOwners:0,covered:0,derived:0,contract:0,
    minimum:0,dynamic:0,record:0,unknown:0,patterns:evidence.rules.length,
    labels:Object.fromEntries(labels.map(k=>[k,0]))};
  const {groups,rules}=evidence,by=indexSummary(evidence);
  const keys=rules.map(r=>JSON.stringify(r)),seen=new Set();
  assert.deepEqual([...new Set(keys)].sort(),keys);
  assert(rules.every(validRule),'An index contract can be violated or has no valid case');
  const t=boundTheory(rules);inhabited([t],[]);
  assert.equal(hash(t.script()),formula,'Index obligations differ from the SMT ledger');
  assert.deepEqual(groups.map(g=>g.path),catalog.map(g=>g.path));
  const tag=r=>[r.owner,r.start,r.base,r.end,r.line];
  for(const [i,g] of groups.entries()){
    const {path,sites}=g,source=inputs[path],file=catalog[i],bases=receivers.groups[i];
    assert.equal(bases.path,path);
    assert.deepEqual(sites.map(tag),bases.sites.filter(r=>r.kind==='index').map(tag),'Missing indexed receiver at '+path);
    if(!comparison)assert.deepEqual(by[file.moduleIndex],file.indices);
    for(const f of file.functions){
      const count=by[f.owner];
      if(!comparison)assert.deepEqual(count,f.indices);
      if(!count)continue;
      stats.owners++;
      if(count.derived+count.contract>0)stats.checkedOwners++;
      if(count.derived+count.contract===count.sites)stats.covered++;
    }
    for(const row of sites){
      const {basis,rule}=row;
      assert(labels.includes(basis));
      stats.sites++;stats[indexClass(row)]++;stats.labels[basis]++;
      const expected=!['record','unknown','dynamic'].includes(basis);
      assert.equal(rule!==undefined,expected);
      if(expected){
        assert(Number.isInteger(rule)&&rule>=0&&rule<rules.length);
        seen.add(rule);
      }
      try{verifySource(row,rules[rule],source);}catch(e){
        e.message=path+' L'+row.line+' · '+basis+' · '+source.slice(row.start,row.end)+' · '+e.message;throw e;
      }
    }
  }
  assert.equal(seen.size,rules.length);
  const policy=hash(JSON.stringify(groups.map(g=>[g.path,g.sites.map(({owner,start,end,basis,rule,family,write})=>
    [owner,family,basis,rule,write,inputs[g.path].slice(start,end)])])));
  assert.equal(policy,accepted,'Review changed bracket accesses and assumptions before updating the policy');
  return {...stats,policy};
}
