// Independent finite interpretation of result rules and cross-checks against the exit, call and lexical ledgers.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { profiles,resultContracts } from './result-policy.mjs';
import { ANY,NIL,UNDEF,TRUTH,FALSEY,valid,modes,pattern } from './result-tags.mjs';
import { resultTheories } from './result-model.mjs';
import { immutableMap } from './receiver-certificate.mjs';
import { inhabited } from './inhabited.mjs';

const digest=data=>createHash('sha256').update(data).digest('hex');
export const resultData=record=>JSON.stringify(record)+'\n';
export const resultSummary=e=>({kind:e.kind,tags:e.tags,count:e.returns.length});

const reps=[undefined,null,false,true,0,1,'','a',0n,1n,Symbol(),{},()=>{}];
const has=(mask,i)=>Math.floor(mask/(2**i))%2===1;
const indices=Array.from(reps.keys());
const values=mask=>indices.filter(i=>has(valid(mask),i));
const truth=i=>!!reps[i];
const numeric=i=>[8,9,11,12].includes(i);
const string=i=>[6,7,11,12].includes(i);
function possible(term,x){
  if(term==='x'){assert(indices.includes(x));return [x];}
  if(typeof term==='number')return values(term);
  const [op,a,b,c]=term;
  const read=t=>possible(t,x);
  const args=read(a);
  const right=['if','&&','||','??','math','+'].includes(op)?read(b):null;
  const cases=args.flatMap(i=>{
    switch(op){
      case 'where':return b.every(([wanted,test])=>possible(test,i).some(j=>has(wanted,j)))?[i]:[];
      case 'has':return has(b,i)?[3]:[2];
      case 'not':return truth(i)?[2]:[3];
      case 'if':return truth(i)?right:read(c);
      case '??':return reps[i]===null||reps[i]===undefined?right:[i];
      case '&&':return truth(i)?right:[i];
      case '||':return truth(i)?[i]:right;
      case 'opt':return [0,i];
      case 'unary':return numeric(i)?[4,5,8,9]:[4,5];
      case 'math':case '+':return right.flatMap(j=>{
        const ids=[4,5];
        if(numeric(i)&&numeric(j))ids.push(8,9);
        if(op==='+'&&(string(i)||string(j)))ids.push(6,7);
        return ids;
      });
      default:throw Error('Invalid rule '+op);
    }
  });
  return [...new Set(cases)];
}
export const inferMask=expr=>possible(expr).reduce((sum,v)=>sum+2**v,0);

function returnSites(tree){
  if(tree.op==='value'||tree.op==='expression')return [tree];
  return (tree.parts??[]).flatMap(returnSites);
}

const stamp=['23fb9739d3739a709180c2e7324100ccb2d9e96f58b29798362196946a6aa71f'];
const leafKinds=['name','parameter','JSX','external call','property','element','await','this'];
const split=()=>({bounded:0,defined:0,nonNull:0,undefinedOnly:0,expressions:0,symbolic:0});

export function validateResults(evidence,catalog,inputs,exits,calls,tsv,hashes){
  const {groups,rules}=evidence;
  const {rows,writes}=immutableMap(tsv,catalog);
  const stats={functions:0,explicit:0,expressions:0,patterns:rules.length,
    local:split(),linked:split(),conditional:split(),leaves:Object.fromEntries(leafKinds.map(k=>[k,0]))};
  const callee=new Map(),by=new Map(),links=new Set(),refs=new Set(),gates=new Set(),used=new Set();
  const known=modes.map(()=>new Map());
  const paths=exits.map(g=>g.path);
  assert.deepEqual(paths,groups.map(g=>g.path));
  assert.deepEqual(paths,Object.keys(resultContracts));
  const tree=new Map();
  for(const [i,g] of groups.entries()){
    const group=exits[i];
    assert.equal(g.index,group.index);assert.equal(g.entries.length,group.entries.length);
    const file=catalog.find(c=>c.path===g.path);
    for(const [j,e] of g.entries.entries()){
      const x=group.entries[j],id=e.owner;
      assert.equal(id,x.owner);assert(!by.has(id));by.set(id,e);
      assert.equal(e.empty,/[nb]/.test(x.labels));
      assert.equal(e.kind==='generator',x.generator);
      assert(['ordinary','async','generator','constructor'].includes(e.kind));
      const fn=file.functions[j];
      assert.deepEqual(fn.result,resultSummary(e),'Result profile mismatch for '+g.path+' '+id);
      callee.set(g.path+'@'+x.start,id);tree.set(id,x);
      const ids=resultContracts[g.path][j];
      assert.deepEqual(e.returns.map(r=>r.profile),ids);
      assert.equal(e.tags.length,modes.length);
      for(const [k,mask] of e.tags.entries()){
        const bound=ids.reduce((n,p)=>n|valid(profiles[p][k]),e.empty?UNDEF:0);
        assert.equal(mask,bound,'Wrong aggregate return bound');
        known[k].set(id,mask);
        if(e.returns.length){
          const f=stats[modes[k]];
          if(mask!==ANY)f.bounded++;
          if(!(mask&UNDEF))f.defined++;
          if(!(mask&NIL))f.nonNull++;
          if(mask===UNDEF)f.undefinedOnly++;
        }
      }
      stats.functions++;
      if(e.returns.length)stats.explicit++;
    }
  }
  const keys=rules.map(r=>JSON.stringify(r));
  assert.deepEqual(keys,[...new Set(keys)].sort(),'Result rules duplicated or out of order');
  const generated=resultTheories(rules);
  inhabited(generated,[]);
  for(const t of generated)assert.equal(hashes.get(t.id),digest(t.script()),'Result formula differs from ledger');
  for(const g of groups){
    const path=g.path,text=inputs[path];
    const sites=calls.groups.find(h=>h.path===path).sites;
    const declared=new Map(sites.map(r=>[r.start+'@'+r.end,calls.declarations[r.target]]));
    const local=(binding,ref)=>{
      assert.equal(rows.get(path+'@'+ref),binding,'Different stable reference in '+path+' at '+ref);
      assert(!writes.has(path+'@'+binding),'Use of mutable binding in result at '+path);
      refs.add(path+'@'+ref);
    };
    const lines=[0];
    for(let n=0;n<text.length;n++)if(text[n]==='\n')lines.push(n+1);
    lines.push(text.length+1);
    function check(term,lo,hi){
      const span=(a,b)=>assert(Number.isInteger(a)&&Number.isInteger(b)&&lo<=a&&a<b&&b<=hi,'Invalid subexpression in '+path);
      if(typeof term==='number'){valid(term);return;}
      assert(Array.isArray(term));
      const [op,a,b,p,q,begin,end]=term;
      if(op==='call'){
        span(p,q);const decl=declared.get(p+'@'+q);
        assert.equal(decl?.kind,'body');assert.equal(callee.get(decl.path+'@'+decl.start),a);
        assert.equal(b,['async','generator'].includes(by.get(a).kind));
        links.add(path+'@'+p+'@'+q);return;
      }
      if(op==='read'){
        span(p,q);valid(a);
        assert(leafKinds.includes(b));assert.equal(typeof begin,'string');
        if(b==='JSX')assert.equal(a,ANY);
        if(b==='external call')assert(declared.has(p+'@'+q));
        stats.leaves[b]++;return;
      }
      if(op==='binding'){
        span(q,q+1);
        if(b==='initializer'){
          assert(0<=begin&&begin<end&&end<=text.length);
          local(p,q);check(a,begin,end);
        }else{
          assert.equal(b,'function');assert.equal(a,4096);
          const name=text.slice(p).match(/^[\w$]+/)[0];
          assert(text.startsWith(name,q));
        }
        return;
      }
      if(op==='where'){
        span(q,q+1);local(p,q);assert(b.length>0);
        for(const [expect,test,start,stop,uses] of b){
          assert([TRUTH,FALSEY,ANY^NIL,NIL].includes(expect));
          assert(0<=start&&start<stop&&stop<=text.length&&uses.length);
          assert(JSON.stringify(test).includes('"x"'));
          for(const ref of uses){assert(start<=ref&&ref<stop);local(p,ref);}
          gates.add(path+'@'+q+'@'+start);
        }
        check(a,lo,hi);return;
      }
      const arity={not:1,opt:1,unary:1,if:3,'??':2,'||':2,'&&':2,'+':2,math:2};
      assert.equal(term.length,arity[op]+1);
      for(const sub of term.slice(1))check(sub,lo,hi);
    }
    for(const entry of g.entries){
      const all=returnSites(tree.get(entry.owner).tree);
      assert.equal(entry.returns.length,all.length,'Missing return expression in '+path);
      for(const [j,r] of entry.returns.entries()){
        const node=all[j];
        assert.equal(r.site,node.start);
        assert(node.start<=r.start&&r.start<r.end&&r.end<=node.end);
        if(node.op==='expression')assert(r.start===node.start&&r.end===node.end);
        else assert(text.startsWith('return',node.start)&&r.start>=node.start+6);
        assert(lines[r.line-1]<=r.start&&r.start<lines[r.line]);
        stats.expressions++;
        check(r.value,r.start,r.end);
        assert.equal(r.rules.length,modes.length);
        for(const [k,id] of r.rules.entries()){
          const expr=pattern(r.value,k,known[k]),bound=profiles[r.profile][k];
          assert.equal(inferMask(expr),bound,'Changed result bound at '+path+' L'+r.line);
          if(bound===ANY){assert.equal(id,null);continue;}
          const f=stats[modes[k]];
          f.expressions++;
          if(typeof expr==='number'){assert.equal(id,-1);continue;}
          assert(Number.isInteger(id)&&id>=0&&id<rules.length);
          assert.deepEqual(rules[id],[expr,bound]);used.add(id);f.symbolic++;
        }
      }
    }
  }
  assert.equal(used.size,rules.length);
  const policy=digest(resultData(evidence));
  assert(stamp.includes(policy),'Review result source bindings '+policy);
  return {...stats,callSites:links.size,lexical:refs.size,conditions:gates.size,sha256:policy};
}
