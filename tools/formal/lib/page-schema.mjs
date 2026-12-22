// Extract document facts from the generated HTML in each of the two noscript parsing modes.
import assert from 'node:assert/strict';
import { hash } from './source.mjs';
import { orderedRoutes } from './page-model.mjs';
import { buildPages } from './static-render.mjs';

export const elements=(n,pred=()=>true)=>{
  const found=[];
  function walk(node){
    if(node.tagName&&pred(node))found.push(node);
    for(const child of node.childNodes??[])walk(child);
  }
  walk(n);
  return found;
};
export const attr=(node,key)=>node.attrs?.find(a=>a.name===key)?.value;
export const has=(node,key)=>attr(node,key)!==undefined;
export const classes=(node,name)=>attr(node,'class')?.split(/\s+/).includes(name);
export const textContent=n=>n.tagName==='noscript'?'':n.nodeName==='#text'?n.value:(n.childNodes??[]).map(textContent).join('');
export function unique(nodes,label){
  assert.equal(nodes.length,1,'Expected one '+label);
  return nodes[0];
}
export const at=(element,id)=>unique(elements(element,e=>attr(e,'id')===id),id);
export const tag=(element,name)=>elements(element,e=>e.tagName===name);
const filtered=e=>!!e&&(has(e,'hidden')||attr(e,'aria-hidden')==='true'||filtered(e.parentNode));
const refs=['aria-labelledby','aria-describedby','aria-controls','for','list','headers'];
const reading=doc=>{
  const ids=[],addresses=[],anchors=[];
  for(const e of elements(doc)){
    if(has(e,'id'))ids.push(attr(e,'id'));
    for(const a of refs)if(has(e,a))addresses.push(...attr(e,a).split(/\s+/).filter(Boolean));
    if(e.tagName==='a'&&has(e,'href')){
      anchors.push({href:attr(e,'href'),excluded:has(e,'download')||filtered(e),current:attr(e,'aria-current')??null,
        text:(attr(e,'aria-label')||textContent(e)).replace(/\s+/g,' ').trim().slice(0,140)});
    }
  }
  return {ids,addresses,anchors};
};
export function documents(source){
  if(source.renderedPages)return source.renderedPages;
  const build=buildPages(source);
  const routes=orderedRoutes(build);
  const html={};
  for(const {document:doc,route,noScript,html:markup,md,errors,digest} of build.pages.values()){
    assert.deepEqual(errors,[],route+' must parse in both HTML modes');
    const first=reading(doc),second=reading(noScript);
    const base=tag(doc,'base').map(n=>attr(n,'href'));
    assert(base.length<=1);assert.deepEqual(base,tag(noScript,'base').map(n=>attr(n,'href')));
    assert.deepEqual(first.anchors,second.anchors);
    const links=tag(doc,'link');
    const alternate=(rel,type)=>unique(links.filter(n=>attr(n,'rel')===rel&&(!type||attr(n,'type')===type)),rel);
    const scripts=tag(doc,'script');
    const ld=JSON.parse(textContent(unique(scripts.filter(n=>attr(n,'type')==='application/ld+json'),'page metadata')));
    const nav=at(doc,'pagenav');
    const menu=tag(nav,'a').map(n=>({href:attr(n,'href'),current:attr(n,'aria-current')??null}));
    const nodes=elements(doc);
    assert(!markup.includes('<!--site:'));
    html[route]={...first,secondIds:second.ids,secondAddresses:second.addresses,base:base[0]??route,menu,
      digest,mdDigest:hash(md),title:textContent(unique(tag(doc,'title'),'title')),canonical:attr(alternate('canonical'),'href'),
      h1:textContent(unique(tag(doc,'h1'),'h1')).replace(/\s+/g,' ').trim(),
      metadata:{type:ld['@type'],url:ld.url},markdown:attr(alternate('alternate','text/markdown'),'href'),
      json:attr(alternate('describedby','application/json'),'href'),rss:attr(alternate('alternate','application/rss+xml'),'href'),
      script:attr(unique(scripts.filter(n=>attr(n,'type')==='module'),'client entry'),'src'),
      headings:nodes.filter(n=>/^h[1-6]$/.test(n.tagName)).map(n=>[n.tagName,attr(n,'id')??null,textContent(n).trim()])};
  }
  const sheets=tag(at(build.pages.get('/station/').document,'drawings'),'a').filter(n=>has(n,'data-code')).map(n=>attr(n,'data-code'));
  const entries=Object.fromEntries(Array.from(build.outputs,([name,data])=>[name,{bytes:data.length,sha256:hash(data)}]));
  const unpack=key=>JSON.parse(build.outputs.get(key));
  const locations=Array.from(build.outputs.get('sitemap.xml').toString().matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
  const rss=Array.from(build.outputs.get('feed.xml').toString().matchAll(/<link>([^<]+)<\/link>/g),m=>m[1]);
  const docs=unpack('pages.json').map(({path,url,kind,title,markdown})=>({path,url,kind,title,digest:hash(markdown)}));
  const references={};
  for(const key of routes.slice(2)){
    const {kind,slug,title}=unpack(key.slice(1)+'article.json');
    references[key]={kind,slug:slug??null,title:title??null};
  }
  const images=build.requests,assets=build.assets;
  const record={routes,html,locations,rss,docs,references,sheets,entries,assets,images,
    posts:unpack('blog/index.json').posts,projects:unpack('portfolio/index.json').projects};
  assert.equal(build.outputs.get('llms-full.txt').toString(),docs.map(d=>build.pages.get(d.path).md).join('\n---\n\n'));
  assert.equal(build.warnings.length,0);
  source.renderedPages={build,record};
  return source.renderedPages;
}
