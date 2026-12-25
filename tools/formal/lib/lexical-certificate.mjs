// Standalone validation of lexical reference offsets, slot distances and callback dependencies.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const digest=data=>createHash('sha256').update(data).digest('hex');
const schema='id parent ref decl label rule init use type write immutable line bindingLine via'.split(' ');
const zero=()=>({direct:0,closure:0,deferred:0,open:0,writes:0});
function integer(text){
  const value=Number(text);assert(Number.isSafeInteger(value)&&String(value)===text);return value;
}
function flag(text){
  assert(text==='true'||text==='false');return text==='true';
}
function compress(numbers){
  const ranges=[];
  for(const v of [...numbers].sort((a,b)=>a-b)){
    const prior=ranges.at(-1);
    if(prior&&prior[1]===v-1)prior[1]=v;
    else ranges.push([v,v]);
  }
  return ranges;
}
function readRows(text){
  assert(text.endsWith('\n'));
  const lines=text.slice(0,-1).split('\n');
  assert.equal(lines.shift(),schema.join('\t'));
  return lines.map(line=>{
    const fields=line.split('\t');assert.equal(fields.length,schema.length);
    return Object.fromEntries(schema.map((key,i)=>[key,['label','rule','type'].includes(key)?fields[i]:
      ['write','immutable'].includes(key)?flag(fields[i]):integer(fields[i])]));
  });
}

export function checkLexical(tsv,expected,catalog,inputs,compareSummary=true){
  assert.equal(digest(tsv),expected.sha256,'Lexical certificate digest mismatch');
  const owners=new Map(),data=new Map(),checks=new Map();
  for(const g of catalog){
    const source=inputs[g.path];
    assert.equal(typeof source,'string');
    const lineStart=[0];
    for(let i=0;i<source.length;i++)if(source[i]==='\n')lineStart.push(i+1);
    lineStart.push(source.length+1);
    data.set(g.path,{lineStart,source});
    const register=(id,record)=>{
      assert(!owners.has(id));owners.set(id,{path:g.path,record,counts:zero()});
    };
    register(g.moduleIndex,g);
    for(const c of g.functions)register(c.owner,c);
  }
  assert.equal(owners.size,expected.files+expected.bodies);
  const rows=readRows(tsv);
  const kinds=new Set(),locations=new Set(),active=new Set(),graph=new Map(),needed=new Set();
  let direct=0,closure=0,deferred=0,writes=0,edges=0,barriers=0;
  const key=(row,id)=>row.parent+'@'+row.decl+'@'+id;
  for(const r of rows){
    const owner=owners.get(r.id),origin=owners.get(r.parent);
    assert(owner&&origin&&owner.path===origin.path,'Unknown lexical frame');
    const {lineStart,source}=data.get(owner.path);
    assert(r.label.length&&source.startsWith(r.label,r.ref),'Unknown reference in '+owner.path+' at '+r.ref);
    assert(lineStart[r.line-1]<=r.ref&&r.ref<lineStart[r.line]);
    assert(lineStart[r.bindingLine-1]<=r.decl&&r.decl<lineStart[r.bindingLine]);
    const proofEdge=r.type==='exposure';
    const barrier=r.type==='station-barrier';
    if(proofEdge){
      edges++;
      const id=key(r,r.id);
      if(!graph.has(id))graph.set(id,new Set());
      if(r.via)graph.get(id).add(key(r,r.via));
      else active.add(id);
    }else if(barrier){
      assert(r.via>0&&r.label==='host'&&source.startsWith('station',r.decl)&&owner.path==='src/engine/station.ts');
      barriers++;
    }else{
      assert(['direct','deferred','closure'].includes(r.type),'Missing initialization evidence for '+r.label);
      assert(source.startsWith(r.label,r.decl),'Wrong lexical binding for '+r.label);
      const id=owner.path+'@'+r.ref;
      assert(!locations.has(id),'Duplicate lexical reference');locations.add(id);
      assert(!r.immutable||!r.write,'A const was reassigned');
      kinds.add(2*Number(r.immutable)+Number(r.write));
      if(compareSummary){
        const span=owner.record;
        if(span.owner)assert(span.start<=r.ref&&r.ref<span.stop,'Incorrect containing function');
      }
      if(r.type==='direct'){direct++;assert.equal(r.id,r.parent);assert(r.ref>r.decl);}
      if(r.type==='closure')closure++;
      if(r.type==='deferred')deferred++;
      owner.counts[r.type]++;owner.counts.writes+=Number(r.write);writes+=Number(r.write);
      assert.equal(r.type==='deferred',r.via!==0);
    }
    if(r.via){
      assert(owners.has(r.via)&&owners.get(r.via).path===owner.path);
      needed.add(key(r,r.via));
    }else{
      assert(r.use>r.init&&r.init>=0,'Invalid initialization order for '+r.label);
      if(!checks.has(r.rule))checks.set(r.rule,{uses:0,values:new Set()});
      const c=checks.get(r.rule);
      c.uses++;c.values.add(r.use-r.init);
    }
  }
  assert.equal(barriers,5);
  for(const id of needed)assert(graph.has(id),'Missing callback dependencies for '+id);
  for(;;){
    let n=active.size;
    for(const [id,parents] of graph)if([...parents].some(k=>active.has(k)))active.add(id);
    if(active.size===n)break;
  }
  assert.equal(active.size,graph.size,'A callback component has no first exposure');
  assert.equal(needed.size,graph.size,'Unreferenced exposure component');
  const rules=Object.fromEntries([...checks].map(([name,s])=>[name,{uses:s.uses,distances:compress(s.values)}]));
  assert.deepEqual(rules,expected.rules);assert.deepEqual([...kinds].sort(),expected.kinds);
  let withEvidence=0;
  for(const {counts,record} of owners.values()){
    if(compareSummary)assert.deepEqual(counts,record.lexical,'Frame-level lexical totals differ');
    if(record.owner&&counts.direct+counts.closure+counts.deferred>0)withEvidence++;
  }
  const summary={direct,closure,deferred,open:0,writes,references:locations.size,exposures:edges,withEvidence,closed:withEvidence};
  for(const [name,count] of Object.entries(summary))assert.equal(count,expected[name],'Wrong '+name+' count');
  return {...summary,barriers,dependencies:graph.size};
}
