// Replay of each certified access pattern, with a comparison of local binding stability and the independent lexical ledger.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { receiverTheory, safeRule } from './receiver-model.mjs';
import { inhabited } from './inhabited.mjs';

const hash=data=>createHash('sha256').update(data).digest('hex');
const classified=['branch','expression','initializer','definition','imported','namespace','optional'];
const other=['typed','this','asserted','suffix','unknown','nullable'];
const accepted=[
  '21483a85e954b3682b57393ee889adfb358627cdd9f9adfe5fce70a75b1f06d5',
  'b36e03f37e4b4d06ecf09b1fb09e7f8c1cd21dc1501c3a355beee164dc38eab1',
];
export const receiverData=e=>JSON.stringify(e)+'\n';

export function receiverSummary(evidence){
  const out={};
  for(const group of evidence.groups)for(const r of group.sites){
    const row=out[r.owner]??={sites:0,checked:0,typed:0,other:0};
    row.sites++;
    if(r.rule!==undefined)row.checked++;
    else if(r.basis==='typed')row.typed++;
    else row.other++;
  }
  return out;
}

export function immutableMap(tsv,inventory){
  const files=new Map(inventory.flatMap(g=>[g.moduleIndex,...g.functions.map(f=>f.owner)].map(n=>[n,g.path])));
  const rows=new Map(),writes=new Set();
  for(const line of tsv.trimEnd().split('\n').slice(1)){
    const [id,,ref,decl,,,,,kind,write]=line.split('\t');
    if(kind==='exposure')continue;
    const path=files.get(Number(id));assert(path);
    if(write==='true')writes.add(path+'@'+decl);
    rows.set(path+'@'+ref,Number(decl));
  }
  return {rows,writes};
}

export function validateReceivers(evidence,catalog,inputs,tsv,formula,comparison=false){
  const {groups,rules}=evidence,by=receiverSummary(evidence);
  const {rows,writes}=immutableMap(tsv,catalog);
  assert.deepEqual(groups.map(g=>g.path),catalog.map(g=>g.path));
  const labels=Object.fromEntries([...classified,...other].map(k=>[k,0]));
  const stats={sha256:hash(receiverData(evidence)),sites:0,checked:0,owners:0,complete:0,withSites:0,
    patterns:rules.length,labels,localLinks:0};
  const keys=rules.map(rule=>JSON.stringify(rule));
  assert.deepEqual([...new Set(keys)].sort(),keys,'Unordered or duplicated proof patterns');
  assert(rules.every(safeRule),'An access pattern can execute on null or undefined or has no executing path');
  const t=receiverTheory(rules);inhabited([t],[]);
  assert.equal(hash(t.script()),formula,'Receiver formula differs from ledger');
  const used=new Set();
  for(const [i,g] of groups.entries()){
    const {path,sites}=g,body=inputs[path],file=catalog[i];
    const owners=new Map(file.functions.map(c=>[c.owner,c]));
    const lineStarts=[0];
    for(let j=0;j<body.length;j++)if(body[j]==='\n')lineStarts.push(j+1);
    lineStarts.push(body.length+1);
    const seen=new Set();
    for(const f of file.functions){
      const s=by[f.owner];
      if(!comparison)assert.deepEqual(s,f.receivers);
      if(s)stats.withSites++;
      if(s?.checked)stats.owners++;
      if(s&&s.sites===s.checked)stats.complete++;
    }
    if(!comparison)assert.deepEqual(by[file.moduleIndex],file.receivers);
    for(const row of sites){
      const {owner,start,base,end,line,basis,kind,rule,binding,name,ref,guards,origin}=row;
      assert(Object.hasOwn(labels,basis));
      assert(['invoke','field','index','construct'].includes(kind));
      assert(0<=start&&start<base&&base<=end&&end<=body.length);
      assert(lineStarts[line-1]<=start&&start<lineStarts[line]);
      const id=start+'@'+end;assert(!seen.has(id));seen.add(id);
      if(owner!==file.moduleIndex){
        const fn=owners.get(owner);assert(fn);
        if(!comparison)assert(fn.start<=start&&end<=fn.stop);
      }
      stats.sites++;labels[basis]++;
      assert.equal(classified.includes(basis),rule!==undefined);
      if(rule===undefined)continue;
      stats.checked++;
      assert(Number.isInteger(rule)&&rule>=0&&rule<rules.length);
      used.add(rule);
      const [mode,expr,conditions]=rules[rule];
      if(basis==='optional'){
        assert.equal(mode,1);assert.equal(expr,'x');
        assert(body.slice(base,end).trimStart().startsWith('?.'),'Absent optional token at '+path+' L'+line);
      }else assert.notEqual(mode,1);
      if(['definition','branch','initializer','namespace','imported'].includes(basis)){
        assert.equal(typeof name,'string');assert(name.length>0);
        assert(start<=ref&&ref+name.length<=base);
        for(const p of [ref,binding])assert.equal(body.slice(p,p+name.length),name);
        assert(!writes.has(path+'@'+binding),'Mutable binding used for a guard');
      }
      const local=p=>{
        assert.equal(rows.get(path+'@'+p),binding,'Different lexical binding in '+path+' L'+line);
        stats.localLinks++;
      };
      if(['initializer','branch'].includes(basis))local(ref);
      if(basis==='imported'){
        assert(typeof inputs[row.target]==='string'&&row.target!==path);
        assert(row.exported>=0&&row.exported<inputs[row.target].length);
        assert(!writes.has(row.target+'@'+row.exported));
      }
      if(origin){
        const [start,end]=origin,source=inputs[row.target??path];
        assert(start>=0&&end>start&&end<=source.length);
      }else assert(!['initializer','expression'].includes(basis));
      if(basis==='branch'){
        assert.equal(expr,'x');assert(conditions.length>0&&guards.length===conditions.length);
        for(const [start,end,refs] of guards){
          assert(0<=start&&start<end&&end<=body.length&&refs.length>0);
          for(const p of refs){assert(start<=p&&p+name.length<=end);local(p);}
        }
      }else assert.equal(conditions.length,0);
    }
  }
  assert.equal(used.size,rules.length);
  const policy=hash(JSON.stringify(groups.map(g=>[g.path,g.sites.map(s=>[s.owner,s.kind,s.basis,s.rule])])));
  assert(accepted.includes(policy),'Review changed receiver obligations or classifications before accepting them');
  assert.equal(stats.sites,stats.checked+other.reduce((n,k)=>n+labels[k],0));
  return {...stats,policy};
}
