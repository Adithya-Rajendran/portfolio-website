// Room-facing fields of the content inputs and the site's actual page and room adapters.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fn, local, fragment, hash } from './source.mjs';

export const siteFile='src/content/site.js',pageFile='src/pages/site/data.ts';
function headers(source,folder){
  const root='data/'+folder+'/';
  const files=(source.ref?source.git('ls-tree','-r','--name-only',source.ref,'--',root).trim().split('\n').map(p=>p.slice(root.length)):
    readdirSync(join(source.root,root))).filter(p=>p.endsWith('.md')).sort();
  return files.map(file=>{
    assert.match(file,/^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/);
    const text=source.read(root+file);
    assert(text.startsWith('---\n'));
    const end=text.indexOf('\n---\n',4);assert(end>4);
    const fields={slug:file.slice(0,-3)};
    for(const line of text.slice(4,end).split('\n')){
      const match=/^(name|order|featured|quiet|status|published): (.*)$/.exec(line);
      if(!match)continue;
      const [,key,record]=match;
      assert(!Object.hasOwn(fields,key));
      fields[key]=key==='published'||key==='status'?record:JSON.parse(record);
    }
    return fields;
  });
}
export function projectInputs(source){
  const posts=headers(source,'posts').sort((a,b)=>a.published===b.published?(a.slug<b.slug?1:-1):a.published<b.published?1:-1);
  const projects=headers(source,'projects').sort((a,b)=>a.order-b.order);
  assert(posts.every(p=>/^\d{4}-\d{2}-\d{2}$/.test(p.published)));
  assert(projects.every(p=>typeof p.name==='string'&&Number.isSafeInteger(p.order)&&['active','completed'].includes(p.status)));
  assert.equal(projects.length,new Set(projects.map(p=>p.order)).size);
  const profile=JSON.parse(source.read('data/profile.json'));
  return {projects,posts,profile};
}

export function adapters(source){
  const pages=source.tree(pageFile),tree=source.tree(siteFile);
  const keys=['MONTHS','SHORT_MONTHS','STATUS'],methods=['monthYear','period','projectPeriod','entryPeriod','contactLinks','portfolioJson','profileJson'];
  const page=fragment([...keys.map(k=>local(pages,k).parent.parent),...methods.map(k=>fn(pages,k))],methods);
  const furnisher=fragment([...['up','role','fill'].map(k=>local(tree,k).parent.parent),fn(tree,'profileLines'),fn(tree,'furnish')],
    ['up','role','fill','profileLines','furnish']);
  return {...page,...furnisher};
}

export function projectRooms(api,input,resume=null){
  const {projects,posts,profile}=input;
  const site={
    posts:posts.map(({slug})=>({slug,url:'/blog/'+slug+'/'})),
    projects:Array.from(api.portfolioJson(projects),p=>({slug:p.slug,name:p.name,url:p.url,featured:p.featured??null,quiet:p.quiet})),
    profile:api.profileJson(profile,resume),
  };
  const p=site.profile;
  const projection={projects:site.projects,posts:site.posts,profile:{
    name:p.name,headline:p.headline,tagline:p.tagline,location:p.location,
    timeline:Array.from(p.timeline,e=>({id:e.id,title:e.title,organization:e.organization,org_short:e.org_short,
      current:e.current,year:e.year,period:e.period,kind:e.kind,location:e.location??null,url:e.url})),
    status:p.availability.status,seeking:p.availability.seeking??[],links:p.contact.links,intro:p.contact.intro,invitation:p.contact.invitation??'',
  }};
  return {site,digest:hash(JSON.stringify(projection))};
}

export function furnishedRooms(source){
  if(source.furnished)return source.furnished;
  const template=source.read('public/content.json');
  const api=adapters(source),input=projectInputs(source);
  const {site,digest}=projectRooms(api,input);
  const content=JSON.parse(template);
  api.furnish(content,site);
  const rooms=content.rooms;
  source.furnished={rooms,api,input,site,template,digest};
  return source.furnished;
}
