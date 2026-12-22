// Finite route matrices and symbolic choice of at most one intermediate page.
import assert from 'node:assert/strict';
import { Theory, and, or, implies, not, between, eq, ite } from './logic.mjs';

export const top=['/','/station/','/about/','/experience/','/contact/','/blog/','/portfolio/'];
export const home='https://adithya-rajendran.com';
export function orderedRoutes(data){
  const items=(list,root)=>list.map(p=>{assert.match(p.slug,/^[a-z0-9-]+$/);return root+p.slug+'/';});
  const result=top.concat(items(data.posts,'/blog/'),items(data.projects,'/portfolio/'));
  assert.equal(new Set(result).size,result.length);
  return result;
}
export const hop=route=>route.startsWith('/blog/')?5:route.startsWith('/portfolio/')?6:0;

export function edges({routes,html}){
  return routes.map(route=>{
    const {base,anchors}=html[route];
    const result=new Set();
    for(const {href,excluded} of anchors){
      const address=new URL(href,new URL(base,home+route));
      if(address.origin!==home||address.search||address.hash||excluded)continue;
      const index=routes.indexOf(address.pathname);
      if(index>=0)result.add(index);
    }
    return Array.from(result).sort((a,b)=>a-b);
  });
}

const member=(v,set)=>or(...set.map(n=>eq(v,n)));
export function pageGraph(record){
  const t=new Theory('page-graph','Every pair of generated pages has a link path with at most one intermediate page');
  const rows=edges(record),n=rows.length;
  assert.equal(n,22);assert.deepEqual(record.routes.slice(0,top.length),top);
  const start=t.int('start'),end=t.int('target');
  t.assume(between(start,0,n-1),between(end,0,n-1));
  const groups=new Map();
  rows.forEach((row,i)=>{
    const pattern=row.join(',');
    if(!groups.has(pattern))groups.set(pattern,{sources:[],row});
    groups.get(pattern).sources.push(i);
  });
  const linked=(a,b)=>or(...Array.from(groups.values(),g=>and(member(a,g.sources),member(b,g.row))));
  const direct=t.bool('direct',linked(start,end));
  const primary=between(end,0,top.length-1);
  const postList=record.routes.flatMap((r,i)=>i>=7&&hop(r)===5?[i]:[]);
  const projectList=record.routes.flatMap((r,i)=>i>=7&&hop(r)===6?[i]:[]);
  const post=t.bool('post',member(end,postList)),project=t.bool('project',member(end,projectList));
  const intermediate=t.int('via',ite(post,5,ite(project,6,0)));
  const access=t.bool('access',linked(start,intermediate)),reach=t.bool('reach',linked(intermediate,end));
  t.prove('The seven main pages, blog posts and projects form a partition of the destinations',
    and(or(primary,post,project),not(or(and(primary,post),and(primary,project),and(post,project)))));
  t.prove('Each generated document has an ordinary link to every main section',implies(primary,direct));
  t.prove('Every post is reachable directly from the writing index',implies(post,and(eq(intermediate,5),reach)));
  t.prove('Every project is reachable directly from the portfolio index',implies(project,and(eq(intermediate,6),reach)));
  t.prove('Each page links to the intermediate section selected for the target',access);
  t.prove('A visitor can stay, follow one direct link or follow two links via the relevant index',
    or(eq(start,end),direct,and(access,reach)));
  t.cover('There are distinct pages which require the second link',and(not(eq(start,end)),not(direct)));
  return t;
}
