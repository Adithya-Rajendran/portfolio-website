// Symbolic continuations for all function exits, exhaustive switch arms and finally preservation.
import assert from 'node:assert/strict';
import { allowed, contract } from './return-policy.mjs';
import { Theory, and, or, eq, ite, implies, between } from './logic.mjs';

const codes={n:0,v:1,b:2,r:3,k:4,c:5,d:6};
const simple=n=>n.op==='evaluate'||n.op==='pass'||n.op==='block'&&n.parts.every(simple);
function compress(n){
  const parts=(n.parts??[]).map(compress);
  if(n.op==='if'&&parts.every(simple))return {op:'evaluate',parts:[]};
  if(['block','case','default'].includes(n.op)){
    const flat=parts.flatMap(p=>p.op==='block'?p.parts:[p]).filter(p=>p.op!=='pass');
    return {...n,parts:flat.filter((p,i)=>p.op!=='evaluate'||flat[i-1]?.op!=='evaluate')};
  }
  return {...n,parts};
}

function symbolic(t,entry){
  let index=0;
  const functionId='f'+entry.owner;
  const fresh=role=>functionId+'_'+role+(++index);
  const choose=(a,b)=>ite(t.bool(fresh('choice')),a,b);
  const assign=(role,v)=>t.int(fresh(role),v);
  const mayFail=(success,fail)=>choose(success,fail);
  const cleanups=[],closed=[];
  function sequence(parts,post){
    return parts.reduceRight((next,n)=>run(n,{...post,n:next}),post.n);
  }
  function run(n,post){
    const {op,parts}=n;
    if(op==='pass')return post.n;
    if(op==='throw'||op==='never')return post.r;
    if(op==='bare')return post.b;
    if(op==='break')return post.k;
    if(op==='continue')return post.c;
    if(op==='block'||op==='case'||op==='default')return sequence(parts,post);
    if(op==='value'||op==='expression')return assign('return',mayFail(post.v,post.r));
    if(op==='evaluate')return assign('effect',mayFail(post.n,post.r));
    if(op==='if'){
      const then=run(parts[0],post),otherwise=parts[1]?run(parts[1],post):post.n;
      return assign('branch',mayFail(choose(then,otherwise),post.r));
    }
    if(['for','for-of','while','do','forever'].includes(op)){
      const again=op==='forever'?post.d:post.n;
      const finalIteration=run(parts[0],{...post,n:again,c:again,k:post.n});
      const result=op==='do'||op==='forever'?finalIteration:choose(finalIteration,post.n);
      return assign('loop',mayFail(result,post.r));
    }
    if(['catch','finally','catch-finally'].includes(op)){
      let inner=post;
      if(op!=='catch'){
        const after=assign('finally',run(parts.at(-1),codes));
        cleanups.push(or(...['n','r','d'].map(k=>eq(after,codes[k]))));
        const finish=next=>ite(eq(after,codes.n),next,
          ite(eq(after,codes.b),post.b,ite(eq(after,codes.v),post.v,ite(eq(after,codes.k),post.k,
            ite(eq(after,codes.c),post.c,ite(eq(after,codes.r),post.r,post.d))))));
        inner=Object.fromEntries(Object.keys(post).map(k=>[k,k==='d'?post.d:assign('restore',finish(post[k]))]));
      }
      if(op!=='finally'){
        const handler=run(parts[1],inner);
        inner={...inner,r:assign('catch',mayFail(handler,inner.r))};
      }
      return run(parts[0],inner);
    }
    if(op==='switch'){
      const all=parts.map(p=>p.tag);
      const handles=parts.some(p=>p.op==='default')||!!n.declared?.values.every(k=>all.includes(k));
      if(n.declared){
        const {values,type}=n.declared;
        const index=t.int(fresh('tag'));
        const found=values.map((tag,i)=>all.includes(tag)?eq(index,i):'false');
        closed.push({type,ok:implies(between(index,0,values.length-1),or(...found))});
      }
      const exits=[];
      let next=post.n;
      for(const arm of [...parts].reverse()){
        next=assign('arm',run(arm,{...post,n:next,k:post.n}));
        exits.push(next);
      }
      if(!handles)exits.push(post.n);
      return assign('switch',mayFail(exits.reduce(choose),post.r));
    }
    assert.fail('No symbolic exit rule for '+op);
  }
  const root=t.int(functionId,run(compress(entry.tree),codes));
  const pool=allowed[entry.policy];
  assert.equal(typeof pool,'string');
  const exits=or(...[...pool+'rd'].map(k=>eq(root,codes[k])));
  const witnesses=[...(pool||'r')].map(k=>eq(root,codes[k]));
  return {root,ok:and(exits,...cleanups),witnesses,closed};
}

export function moduleClaims(g){
  const t=new Theory('exits-'+g.index,'Function exits · '+g.path);
  const policy=contract[g.path];
  assert.equal(g.entries.length,policy?.length,'Review the exit policy for '+g.path);
  const groups=[];
  for(let start=0;start<g.entries.length;start+=20){
    const chunk=g.entries.slice(start,start+20),low=chunk[0].owner,high=chunk.at(-1).owner;
    const title='Exit contract for '+g.path+' · '+low+(high===low?'':'–'+high);
    const checks=chunk.map((entry,i)=>{
      Object.assign(entry,{policy:policy[start+i],id:t.id,goal:title});
      return symbolic(t,entry);
    });
    const closed=checks.flatMap(item=>item.closed);
    if(closed.length)t.prove('All declared switch alternatives are handled in '+g.path+' · '+low,and(...closed.map(x=>x.ok)));
    const paths=Math.max(...checks.map(c=>c.witnesses.length));
    t.prove(title,and(...checks.map(x=>x.ok)));
    const witnesses=[];
    for(let i=0;i<paths;i++){
      const name='Abstract exit witness '+(i+1)+' for '+low+'–'+high;
      t.cover(name,and(...checks.map(x=>x.witnesses[i]).filter(Boolean)));
      witnesses.push(name);
    }
    groups.push({low,high,title,witnesses});
  }
  t.facts={file:g.path,groups};
  return t;
}
