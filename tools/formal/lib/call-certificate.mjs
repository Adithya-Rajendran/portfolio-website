// Reconstruct supplied and accepted argument counts, source ranges and SMT inputs from the call ledger.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Theory, and, or, op, eq } from './logic.mjs';
import { inhabited } from './inhabited.mjs';

const digest=s=>createHash('sha256').update(s).digest('hex');
export const callData=evidence=>JSON.stringify(evidence)+'\n';

function range(args,flags){
  assert.match(flags,/^[RDOV]*\*?$/);
  let known=0,unbounded=false;
  for(const arg of args){
    assert.match(arg,/^(?:1|\*|[DT]\d+)$/);
    if(arg==='*'){unbounded=true;continue;}
    known+=arg==='1'?1:Number(arg.slice(1));
  }
  assert(Number.isSafeInteger(known));
  return {need:flags.lastIndexOf('R')+1,capacity:flags.endsWith('*')?null:flags.length,
    least:known,most:unbounded?null:known};
}

export function classes(evidence){
  const groups=new Map();
  for(const g of evidence.groups)for(const row of g.sites)if(row.target!==undefined){
    const entry=range(row.args,evidence.declarations[row.target].flags);
    const key=entry.need+'-'+entry.capacity,prior=groups.get(key);
    if(!prior){groups.set(key,entry);continue;}
    prior.least=Math.min(prior.least,entry.least);
    prior.most=prior.most===null||entry.most===null?null:Math.max(prior.most,entry.most);
  }
  return [...groups.values()].sort((a,b)=>a.need-b.need||(a.capacity??-1)-(b.capacity??-1));
}

export function callTheory(evidence){
  const t=new Theory('calls','Call sites, positional arguments and required slots');
  const buckets=classes(evidence);
  const passed=t.int('supplied'),required=t.int('required'),cap=t.int('slots'),rest=t.bool('variadic');
  const i=t.int('group'),k=t.int('position');
  t.assume(or(...buckets.map(({need,capacity,least,most},index)=>and(eq(i,index),eq(required,need),eq(rest,capacity===null),
    eq(cap,capacity??0),op('<=',least,passed),most===null?'true':op('<=',passed,most)))));
  t.assume(op('>=',k,0));
  t.prove('Every required position gets an argument',or(op('>=',k,required),op('<',k,passed)));
  t.prove('Every supplied argument has a slot or enters a variadic tail',or(op('>=',k,passed),rest,op('<',k,cap)));
  for(const [index,b] of buckets.entries())t.cover('Call group '+index+' accepts '+b.need+' to '+(b.capacity??'any number of')+' arguments',eq(i,index));
  t.facts={buckets};
  return t;
}

export function callSummary(evidence){
  const by={};
  for(const g of evidence.groups)for(const site of g.sites){
    const c=by[site.owner]??={resolved:0,open:0,imports:0};
    if(site.target!==undefined)c.resolved++;
    else if(site.kind==='import')c.imports++;
    else {c.open++;(c.lines??=[]).push(site.line);}
  }
  return by;
}

export function validateCalls(evidence,catalog,inputs,formula,comparison=false){
  const {groups,declarations,libraries}=evidence,by=callSummary(evidence);
  assert.deepEqual(groups.map(g=>g.path),catalog.map(g=>g.path));
  const stats={sha256:digest(callData(evidence)),sites:0,resolved:0,imports:0,open:0,body:0,signature:0,dependency:0,
    cross:0,withSpreads:0,typedSpreads:0,tableSpreads:0,unboundedSpreads:0,constructors:0,owners:0,complete:0,
    signatures:declarations.length,libraries:Object.keys(libraries).length};
  const use=new Set(),pool=classes(evidence);
  const theory=callTheory(evidence);
  inhabited([theory],[]);
  assert.equal(digest(theory.script()),formula,'Call ledger and solver input disagree');
  for(const decl of declarations){
    assert(Number.isSafeInteger(decl.start)&&decl.start>=0&&Number.isSafeInteger(decl.end)&&decl.end>decl.start);
    assert.match(decl.sha256,/^[a-f0-9]{64}$/);
    if(decl.kind==='dependency'){
      assert(Object.hasOwn(libraries,decl.path));
      assert.match(libraries[decl.path],/^[a-f0-9]{64}$/);
    }else{
      assert(['body','signature'].includes(decl.kind));
      assert.equal(digest(inputs[decl.path].slice(decl.start,decl.end)),decl.sha256,'Wrong target declaration at '+decl.path);
    }
  }
  for(const [index,{path,sites}] of groups.entries()){
    const file=catalog[index],text=inputs[path],owners=new Map(file.functions.map(f=>[f.owner,f]));
    const starts=[0];
    for(let j=0;j<text.length;j++)if(text[j]==='\n')starts.push(j+1);
    starts.push(text.length+1);
    if(!comparison)assert.deepEqual(file.calls,by[file.moduleIndex]);
    for(const fn of file.functions){
      const row=by[fn.owner];
      if(!comparison)assert.deepEqual(fn.calls,row);
      if(row?.resolved){stats.owners++;if(!row.open)stats.complete++;}
    }
    const used=new Set();
    let last=-1;
    for(const site of sites){
      const {start,end,line,at,kind,owner,target,args}=site;
      stats.sites++;
      assert(['call','new','import'].includes(kind));
      assert(start>=last&&start<at&&at<=end&&end<=text.length,'Invalid call expression range in '+path);
      last=start;
      assert(starts[line-1]<=start&&start<starts[line]);
      const id=start+'-'+end;
      assert(!used.has(id));used.add(id);
      const fn=owners.get(owner);
      if(owner!==file.moduleIndex){
        assert(fn);
        if(!comparison)assert(start>=fn.start&&end<=fn.stop);
      }
      if(kind==='import'){
        assert.equal(text.slice(start,at),'import');
        assert.equal(target,undefined);stats.imports++;continue;
      }
      if(target===undefined){stats.open++;continue;}
      if(kind==='new')stats.constructors++;
      stats.resolved++;
      assert(Number.isSafeInteger(target)&&target>=0&&target<declarations.length);
      use.add(target);
      const decl=declarations[target];stats[decl.kind]++;
      if(decl.kind!=='dependency'&&decl.path!==path)stats.cross++;
      if(args.some(a=>a!=='1'))stats.withSpreads++;
      for(const a of args){
        if(a==='*')stats.unboundedSpreads++;
        if(a.startsWith('T'))stats.typedSpreads++;
        if(a.startsWith('D'))stats.tableSpreads++;
      }
      const {need,capacity,least,most}=range(args,decl.flags);
      const bucket=pool.find(x=>x.need===need&&x.capacity===capacity);
      assert(bucket&&least>=bucket.least&&(bucket.most===null||most!==null&&most<=bucket.most));
      assert(least>=need&&(capacity===null||most!==null&&most<=capacity),'Argument gap at '+path+':'+line);
    }
  }
  assert.equal(use.size,declarations.length);
  assert.equal(stats.resolved+stats.open+stats.imports,stats.sites);
  stats.buckets=pool.length;
  return stats;
}
