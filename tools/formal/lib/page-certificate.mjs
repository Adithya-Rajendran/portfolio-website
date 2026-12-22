// Cross-check every generated page and link against its content, route, indexes and document IDs.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { inhabited } from './inhabited.mjs';
import { home,top,hop,edges,orderedRoutes,pageGraph } from './page-model.mjs';
import fixture from './page-inputs.json' with {type:'json'};

const hash=data=>createHash('sha256').update(data).digest('hex');
const sameSet=(a,b)=>assert.deepEqual([...a].sort(),[...b].sort());
const distinct=xs=>assert.equal(new Set(xs).size,xs.length);
const schema=['WebSite','CreativeWork','ProfilePage','WebPage','ContactPage','Blog','CollectionPage'];
const kinds=['home','page','page','page','page','blog','portfolio'];
function checkInputs(record,source,read){
  for(const [key,digest] of Object.entries(fixture.files))assert.equal(hash(source[key]),digest,key);
  const {posts,projects}=fixture.payload;
  const routes=orderedRoutes({posts,projects});
  assert.deepEqual(record.routes,routes);
  assert.equal(record.posts.length,posts.length);assert.equal(record.projects.length,projects.length);
  for(const [list,items,prefix] of [[record.posts,posts,'/blog/'],[record.projects,projects,'/portfolio/']]){
    for(const [i,item] of items.entries()){
      const row=list[i];
      assert.equal(row.title,item.title);
      assert.equal(row.slug,item.slug);assert.equal(row.url,prefix+item.slug+'/');
      assert.equal(row.title,record.html[row.url].h1);
    }
  }
  const zipped='public/station/arcadia.glb.gz',original=zipped.slice(0,-3);
  assert(record.assets[zipped]&&record.assets[original]);
  assert(gunzipSync(read(zipped),{maxOutputLength:4<<20}).equals(read(original)));
  for(const [key,digest] of Object.entries(record.assets)){
    assert.match(key,/^(?:data\/assets\/(?:images|files)|public\/(?:arrival(?:\/cards)?|station))\/[a-z0-9-]+\.[a-z]+(?:\.gz)?$/);
    const bytes=read(key);
    assert(bytes.length>0);
    assert.equal(hash(bytes),digest,key);
  }
  for(const [path,width,height] of record.images){
    assert(Object.hasOwn(record.assets,path));
    assert(Number.isSafeInteger(width)&&width>=1&&width<=1600&&Number.isSafeInteger(height)&&height>=1&&height<=1600);
  }
  let encoded=0;
  for(const [path,out] of Object.entries(record.entries)){
    if(out.bytes>0)continue;
    assert.match(path,/^(?:blog\/)?media\/[a-f0-9]{40}-\d+x\d+(?:\.\d+w)?\.[a-f0-9]{8}\.webp$/);
    assert.equal(out.sha256,hash(''));
    encoded++;
  }
  assert.equal(encoded,record.images.length);
  sameSet(Object.keys(record.html),routes);sameSet(record.docs.map(d=>d.path),routes);
  sameSet(Object.keys(record.references),routes.slice(2));
  sameSet(record.locations,routes.map(path=>home+path));
  assert.deepEqual(record.rss,[home+'/blog/',...posts.map(p=>home+'/blog/'+p.slug+'/')]);
  const sheets=JSON.parse(source['public/station/drawings.json']).concat(JSON.parse(source['public/station/habitat.json']).drawings);
  assert.deepEqual(record.sheets,sheets.map(item=>item.code));distinct(record.sheets);
}

function resolveLink(a,page,record,source,counts){
  const u=new URL(a.href,new URL(page.base,page.canonical));
  assert(a.href&&a.text,'Unnamed or empty link in '+page.canonical);
  counts.links++;assert.equal(u.protocol,'https:');
  if(u.origin!==home){counts.external++;return;}
  const path=u.pathname;
  if(record.routes.includes(path)){
    counts.internal++;
    const p=record.html[path];
    if(u.search){
      counts.modeLinks++;
      assert(top.includes(path)&&path!=='/station/');
      const view=u.searchParams.get('view'),model=u.searchParams.get('model');
      assert(['3d','orbit','read'].includes(view));
      if(model){
        assert.equal(path,'/portfolio/');assert.equal(view,'3d');
        assert(record.projects.some(x=>x.slug===model));
      }
    }
    if(u.hash){
      counts.fragments++;
      const id=decodeURIComponent(u.hash.slice(1));
      assert(p.secondIds.includes(id),'Missing fallback anchor '+u.href);
      if(!p.ids.includes(id)){
        assert.equal(path,'/station/');
        assert(/^ar-\d{3}$/.test(id)&&record.sheets.includes(id.slice(3)),'No matching drawing for '+u.href);
        counts.drawingLinks++;
      }
    }
  }else{
    const key=decodeURIComponent(path.slice(1));
    assert(!u.search);
    if(u.hash)assert(path==='/station/arcadia-a.pdf'&&u.hash==='#page=2');
    assert(Object.hasOwn(record.entries,key)||Object.hasOwn(record.assets,'public/'+key)||
      Object.hasOwn(source,'public/'+key),'No generated file or checked public asset for '+path);
    counts.files++;
    if(record.entries[key]?.bytes===0)counts.requestOnly++;
  }
}

export function validatePages(record,source,read,proof){
  checkInputs(record,source,read);
  if(proof){
    const graph=pageGraph(record);inhabited([graph],[]);
    assert.equal(hash(graph.script()),proof,'The graph proof is for other links');
  }
  const {routes,html,entries,docs,references}=record;
  const counts={pages:routes.length,ids:0,noScriptIds:0,labels:0,links:0,external:0,internal:0,modeLinks:0,files:0,requestOnly:0,
    fragments:0,drawingLinks:0,direct:0,twoSteps:0,articleData:0,renderRequests:record.images.length};
  for(const [i,path] of routes.entries()){
    const p=html[path],src=docs.find(d=>d.path===path);
    const item=hop(path)===5;
    assert.equal(p.canonical,home+path);assert.equal(p.metadata.url,p.canonical);
    assert.equal(p.metadata.type,schema[i]??(item?'BlogPosting':'CreativeWork'));
    assert.equal(src.kind,kinds[i]??(item?'post':'project'));
    assert.equal(src.url,p.canonical);assert.equal(src.title,p.h1);
    assert.equal(src.digest,p.mdDigest);
    assert(p.h1&&p.title&&!p.title.includes('undefined'));
    assert.equal(p.base,i===1?'/station/':'/');
    assert.equal(p.script,i===1?'/src/station/main.ts':'/src/main.js');
    assert(source[p.script.slice(1)]);
    assert.equal(p.markdown,path+'index.md');assert.equal(p.rss,'/feed.xml');
    assert.equal(entries[p.markdown.slice(1)].sha256,p.mdDigest);
    assert.equal(entries[path.slice(1)+'index.html'].sha256,p.digest);
    if(i>=2){
      const ref=references[path];assert.equal(ref.kind,src.kind);
      if(ref.slug){
        assert.equal(path.split('/').at(-2),ref.slug);
        assert.equal(ref.title,p.h1);
      }else assert(['blog','portfolio'].includes(ref.kind));
      assert.equal(p.json,path+'article.json');
      assert(entries[p.json.slice(1)].bytes>0);counts.articleData++;
    }else assert.equal(p.json,i?'/station/model.json':'/profile.json');
    distinct(p.ids);distinct(p.secondIds);
    sameSet(p.secondIds,path==='/station/'?p.ids.concat(record.sheets.map(code=>'ar-'+code)):p.ids);
    for(const id of p.addresses)assert(p.ids.includes(id));
    for(const id of p.secondAddresses)assert(p.secondIds.includes(id));
    counts.ids+=p.ids.length;counts.noScriptIds+=p.secondIds.length;counts.labels+=p.addresses.length;
    sameSet(p.menu.map(x=>x.href),top);
    for(const a of p.menu){
      const current=a.href===path?'page':i>=top.length&&a.href===top[hop(path)]?'location':null;
      assert.equal(a.current,current,path+' menu item '+a.href);
      assert(p.anchors.some(x=>x.href===a.href&&x.current===current&&!x.excluded));
    }
    for(const a of p.anchors)resolveLink(a,p,record,source,counts);
  }
  const rows=edges(record);
  for(let i=0;i<routes.length;i++){
    const queue=[i],distance=new Map([[i,0]]);
    for(const a of queue)for(const next of rows[a]){
      if(!distance.has(next)){queue.push(next);distance.set(next,distance.get(a)+1);}
    }
    assert.equal(distance.size,routes.length);
    for(const [j,d] of distance){
      if(i===j)continue;
      if(d===1)counts.direct++;
      else{assert.equal(d,2);counts.twoSteps++;}
    }
  }
  assert.equal(counts.direct+counts.twoSteps,routes.length*(routes.length-1));
  return {...counts,sha256:hash(pageData(record))};
}

export const pageData=record=>JSON.stringify(record)+'\n';
