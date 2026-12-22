// Furnished room content, project placement, station indexing and contact link allocation.
import assert from 'node:assert/strict';
import { ts, all, fn, fragment, call } from '../lib/source.mjs';
import { siteFile, pageFile, furnishedRooms } from '../lib/catalog.mjs';
import { Theory, and, or, not, eq, ite, op, between, implies } from '../lib/logic.mjs';
import { Flow, outcome, effectValue } from '../lib/control.mjs';
import { num, flag, lower, predicate } from '../lib/translate.mjs';
import { pickFile } from './sceneData.mjs';

const lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),minus=(a,b)=>op('-',a,b),add=(a,b)=>op('+',a,b);
const min=(a,b)=>ite(le(a,b),a,b),neg='(- 1)';
const select=(key,values)=>values.reduceRight((other,item,i)=>ite(eq(key,i),item,other),neg);
const integer=n=>Number.isSafeInteger(n)?n:assert.fail('Expected integer');
function unwrap(n){return ts.isParenthesizedExpression(n)?unwrap(n.expression):n;}

function dispatch(source,tree,callbacks){
  const t=new Theory('furnish','Room content, absent profiles and contact capacity');
  const root=fn(tree,'furnish'),guards=all(root,ts.isIfStatement).map(g=>g.expression);
  const links=effectValue(call(root,'Object.assign').arguments[1],'links');
  const slice=call(links,'contactLinks.slice'),tail=unwrap(links.elements[1].expression);
  source.review('Furnish statement order and assignments',[root],'3183523f7a5a704f2b442dc916a85321b1b8970e273e14b6d8ccf8151278eb9b',[...guards,slice.arguments[1],tail.condition]);
  const projects=t.int('projects'),has=t.bool('hasProfile'),timeline=t.int('timeline'),resume=t.bool('resume'),count=t.int('contactLinks');
  t.assume(...[projects,timeline,count].map(x=>between(x,0,4294967295)));
  const env={'projects.length':num(projects),profile:flag(has),'profile.timeline.length':num(timeline),'profile.resume':flag(resume)};
  const f=new Flow(t,source,root,'furnish',env);
  const actions=('rooms writing volumes index sort allocate exhibits fields fill removeCTA removeRead noTimeline clearSubs removeAbout removeAboutRead '+
    'reverse stations facts about subtitles fillProfile contact links publish').split(' ');
  let i=0;
  f.action=(n,pc,item)=>{
    const key=actions[i++];assert(key);
    item.effect=key;f.emit(key,pc);
    if(ts.isForOfStatement(n)){
      assert.equal(n.expression.getText(),key==='fields'?"['facts', 'cta']":'[A, R.lobby]');
      const body=f.walk(n.statement,pc);
      assert.equal(body.next,pc);
    }
    return outcome(pc);
  };
  f.run('control','Dense project and timeline arrays with stable unique project slugs. Each fixed two-element for-of loop checks the common body for an arbitrary member. Calls operate on mutable room records without throwing. The input template is fresh.');
  assert.equal(i,actions.length);
  const gates=(test,...keys)=>and(...keys.map(k=>eq(test,f.did(k))));
  t.prove('Posts and exhibits are populated before the optional profile is considered',
    and(...'rooms writing volumes index sort allocate exhibits fields fill'.split(' ').map(k=>f.did(k))));
  t.prove('An empty project list removes both project actions',gates(eq(projects,0),'removeCTA','removeRead'));
  t.prove('An absent profile clears both subtitles, removes About actions and stops before contact publication',
    and(gates(not(has),'noTimeline','clearSubs','removeAbout','removeAboutRead'),gates(has,'about','fillProfile','publish')));
  t.prove('The station list and its facts are rebuilt only from a nonempty profile timeline',
    gates(and(has,lt(0,timeline)),'reverse','stations','facts'));
  assert.equal(slice.arguments[0].getText(),'0');
  assert(ts.isConditionalExpression(tail)&&tail.whenTrue.elements.length===1&&tail.whenFalse.elements.length===0);
  const ceiling=lower(slice.arguments[1],env).code;
  const taken=min(count,ceiling),append=ite(predicate(tail.condition,env),1,0),total=add(taken,append);
  t.prove('Contact has at most six links. A résumé occupies the last slot without losing an earlier link below capacity',
    and(eq(ceiling,ite(resume,5,6)),eq(total,min(6,add(count,ite(resume,1,0)))),between(total,0,6),
      implies(resume,and(eq(append,1),le(taken,5))),implies(le(count,5),eq(taken,count))));
  const [up,role,fill,replace,nested,filter]=callbacks;
  const profile=fn(tree,'profileLines'),replacement=unwrap(replace.body);
  source.review('Room text formatting',[up,role,fill,profile],'21cc35f154b36fd72d16c00f9e761bbb8b01ad422905dbb3394aaa0549286e84',[replacement.condition,filter.body]);
  const available=t.bool('provided'),blank=t.bool('empty'),unfilled=t.bool('placeholder');
  const use=predicate(replacement.condition,{'from[k] != null':flag(available),"from[k] !== ''":flag(not(blank))});
  const [test]=all(filter.body,ts.isCallExpression);
  const keep=predicate(filter.body,{[test.getText()]:flag(unfilled)});
  assert.equal(test.getText(),'/\\{\\w+\\}/.test(line)');
  t.prove('Missing and empty values leave a placeholder. Profile lines still containing a placeholder are filtered out',
    and(eq(use,and(available,not(blank))),eq(keep,not(unfilled))));
  for(const [node,label,kind] of [[up,'uppercase','shape'],[role,'role length','shape'],[fill,'fill','shape'],[replace,'replacement condition','body'],
    [nested,'nested text','shape'],[profile,'profileLines','shape'],[filter,'unfilled profile lines','body'],[callbacks[13],'contact link','shape']])
    source.account(t,node,label,kind,{notes:'Checks formatting structure and missing-value decisions. Regex matching, Unicode casing and string conversion use the standard JS contracts.'});
  return t;
}

function allocation(source,callbacks){
  const t=new Theory('allocation','Priority order and nonduplicating exhibit allocation');
  const [, , , , , ,index,rank,named,rest,shown,exhibit,station]=callbacks;
  const compare=unwrap(rank.body);
  assert.equal(compare.operatorToken.getText(),'||');assert.equal(compare.left.operatorToken.getText(),'||');
  const a=t.int('priorityA'),b=t.int('priorityB'),q=t.int('quietA'),r=t.int('quietB'),i=t.int('indexA'),j=t.int('indexB');
  t.assume(between(a,0,9999),between(b,0,9999),between(q,0,1),between(r,0,1),between(i,0,4294967294),between(j,0,4294967294));
  const env={'a.featured ?? 99':num(a),'b.featured ?? 99':num(b),'a.quiet':num(q),'b.quiet':num(r),
    'projects.indexOf(a)':num(i),'projects.indexOf(b)':num(j)};
  const [priority,quiet,sourceOrder]=[compare.left.left,compare.left.right,compare.right].map(n=>lower(n,env).code);
  const compareValue=ite(eq(priority,0),ite(eq(quiet,0),sourceOrder,quiet),priority);
  t.prove('Project ranking prefers lower featured numbers, then non-quiet entries, then later input positions',
    eq(lt(compareValue,0),or(lt(a,b),and(eq(a,b),or(lt(q,r),and(eq(q,r),lt(j,i)))))));
  t.prove('A tie requires equal priority, quiet status and input position',eq(eq(compareValue,0),and(eq(a,b),eq(q,r),eq(i,j))));
  const n=t.int('totalProjects'),slots=t.int('slots'),matched=t.int('namedProjects'),prior=t.int('priorEmptySlots');
  t.assume(between(n,0,4294967295),between(slots,1,4294967295),between(matched,0,min(n,slots)),between(prior,0,minus(slots,matched)));
  const reserved=t.bool('alreadyNamed');
  const accepts=predicate(rest.body,{'named.includes(p)':flag(reserved)});
  assert.equal(shown.body.getText(),'p ?? rest.shift() ?? null');
  assert.equal(named.body.getText(),'by.get(slug) ?? null');
  assert.equal(index.body.getText(),'[p.slug, p]');
  const count=minus(n,matched),holes=minus(slots,matched);
  const consumed=min(prior,count),next=add(consumed,ite(lt(consumed,count),1,0));
  t.prove('Fallback candidates exclude every named project and the initial queue has nonnegative length',
    and(eq(accepts,not(reserved)),between(count,0,n),eq(min(0,count),0)));
  t.prove('Processing a missing slot consumes exactly the next unused fallback if one exists',
    implies(lt(prior,holes),and(eq(next,min(add(prior,1),count)),between(next,consumed,count),
      implies(lt(consumed,count),lt(consumed,next)))));
  t.prove('The final number displayed is the smaller of catalogue size and room capacity',
    eq(add(matched,min(count,holes)),min(slots,n)));
  const record=unwrap(station.body),field=effectValue(record,'model');
  const length=t.int('timelineLength'),at=t.int('stationIndex');
  const models=JSON.parse(source.read('public/content.json')).rooms.experience.models;
  assert(models.length>=2&&new Set(models).size===models.length);
  t.assume(between(length,1,4294967295),between(at,0,minus(length,1)));
  const last=predicate(field.condition,{i:num(at),'line.length':num(length)});
  assert.equal(field.whenTrue.getText(),'X.models.at(-1)');
  assert.equal(field.whenFalse.getText(),'X.models[i % (X.models.length - 1)]');
  const result=ite(last,models.length-1,op('mod',at,models.length-1)),priorIndex=minus(minus(length,1),at);
  t.prove('Reversing the timeline is an in-range involution and the final stop alone uses the last model',
    and(between(priorIndex,0,minus(length,1)),eq(minus(minus(length,1),priorIndex),at),
      between(result,0,models.length-1),eq(eq(result,models.length-1),eq(priorIndex,0))));
  for(const [node,name,scope] of [[index,'index by slug','shape'],[rank,'rank projects','body'],[named,'named exhibits','shape'],
    [rest,'unassigned project','body'],[shown,'fill vacancies','control'],[exhibit,'exhibit card','shape'],[station,'timeline station','control']])
    source.account(t,node,name,scope,{notes:'The source map, filter, stable sort and shift use ordinary dense arrays with distinct objects and unique slugs. Named slots are unique. A missing featured rank is 99. The six configured models are kept in source order.'});
  return t;
}

function supplied(source){
  const t=new Theory('room-catalogue','All project subsets, supplied books and the Experience timeline');
  const {api,site,template,digest,rooms}=furnishedRooms(source);
  const writing=JSON.parse(source.read('assets-src/writing/scene.json')),projects=JSON.parse(source.read('assets-src/projects/scene.json'));
  const {roomVolumes}=fragment([fn(source.tree(pickFile),'roomVolumes')],['roomVolumes']);
  const names=JSON.parse(template).rooms.projects.exhibits;
  assert.equal(new Set(names).size,names.length);
  assert.equal(names.length,projects.focus.length);
  const volumes=site.posts,stops=site.profile.timeline;
  assert.equal(new Set(volumes.map(v=>v.slug)).size,volumes.length);
  assert.equal(new Set(stops.map(s=>s.url)).size,stops.length);
  assert(site.projects.length<=16,'Review the catalogue powerset before enlarging the domain');
  const grid=[];let profiles=0;
  for(let mask=0;mask<2**site.projects.length;mask++){
    const entries=site.projects.filter((p,i)=>mask&(1<<i));
    const input=JSON.parse(template);
    api.furnish(input,{projects:entries,posts:volumes,profile:mask%2?site.profile:null});
    const actual=Array.from(input.rooms.projects.exhibits,p=>p?.url??null);
    assert.equal(actual.length,names.length);
    const used=actual.filter(Boolean);
    const ordered=entries.slice().sort((a,b)=>((a.featured??99)-(b.featured??99))||Number(a.quiet)-Number(b.quiet)||entries.indexOf(b)-entries.indexOf(a));
    const rest=ordered.filter(p=>!names.includes(p.slug));
    const expected=names.map(k=>entries.find(p=>p.slug===k)?.url??rest.shift()?.url??null);
    assert.deepEqual(actual,expected);
    assert.equal(used.length,new Set(used).size);
    assert.equal(used.length,Math.min(names.length,entries.length));
    assert.equal(input.rooms.writing.volumes,volumes);
    if(!entries.length)assert(!Object.hasOwn(input.rooms.projects,'cta'));
    if(mask%2===0)assert(!Object.hasOwn(input.rooms.about,'cta'));
    grid.push([entries.length,used.length,new Set(used).size]);
  }
  for(const count of [0,1,2,5,6,7,9])for(const resume of [null,'/cv/'])for(const open of [false,true]){
    const profile=structuredClone(site.profile);
    const links=Array.from({length:count},(_,i)=>({label:'L'+i,url:'/test/'+i}));
    profile.contact.links=links;profile.resume=resume;
    profile.availability={status:open?'open':'closed',seeking:['role']};
    const input=JSON.parse(template);
    api.furnish(input,{...site,profile});
    const box=input.rooms.comms.comms;
    assert.equal(box.links.length,Math.min(6,count+Number(!!resume)));
    if(resume)assert.equal(box.links.at(-1)[1],resume);
    assert.equal(box.seeking.length,Number(open));
    profiles++;
  }
  const patterns=[...new Map(grid.map(row=>[row.join('/'),row])).values()];
  const sel=t.int('subsetCounts');t.assume(between(sel,0,patterns.length-1));
  const at=j=>select(sel,patterns.map(p=>integer(p[j])));
  t.prove('Every observed subset count fills all possible slots without repeating a project',
    and(eq(at(1),at(2)),eq(at(1),min(names.length,at(0)))));
  const bookIndex=t.int('bookIndex'),stopIndex=t.int('stopIndex');
  t.assume(between(bookIndex,0,volumes.length-1),between(stopIndex,0,stops.length-1));
  const slots=volumes.map(v=>{
    const copy=structuredClone(rooms.writing);
    const selected=roomVolumes(writing,copy,v.slug);
    return selected.volumes.findIndex(p=>p.url===v.url);
  });
  t.prove('Each supplied post remains at its own visible index on the Writing shelf',
    and(eq(select(bookIndex,slots),bookIndex),lt(bookIndex,writing.drone.slots.length)));
  const order=Array.from(rooms.experience.stations,s=>stops.findIndex(e=>e.url===s.url));
  t.prove('Every supplied Experience station links to its corresponding entry in reverse input order',
    eq(select(stopIndex,order),minus(stops.length-1,stopIndex)));
  const enabled=names.map(slug=>site.projects.some(p=>p.slug===slug));
  const designated=Array.from(rooms.projects.exhibits,e=>names.findIndex(slug=>e?.url==='/portfolio/'+slug+'/'));
  const slot=t.int('exhibit');t.assume(between(slot,0,names.length-1));
  t.prove('Each configured exhibit exists and occupies its own physical focus slot',
    and(eq(select(slot,enabled.map(Number)),1),eq(select(slot,designated),slot)));
  const page=source.tree(pageFile);
  for(const name of ['portfolioJson','profileJson','contactLinks','period','projectPeriod','entryPeriod','monthYear']){
    source.account(t,fn(page,name),name,'finite',{notes:'Executed on the room-facing fields of this snapshot. The evidence compares the rendered slugs, indexes and addresses. Other page data is outside this guarantee.'});
  }
  t.facts={projection:digest,projects:site.projects.length,exhibits:names.length,subsets:grid.length,distinctCounts:patterns.length,
    posts:slots.length,capacity:writing.drone.slots.length,stops:order.length,profiles,order};
  return t;
}

export function furnishClaims(source){
  const tree=source.tree(siteFile),callbacks=all(tree,ts.isArrowFunction);
  assert.equal(callbacks.length,14);
  return [dispatch(source,tree,callbacks),allocation(source,callbacks)];
}
export function furnish(source){
  return [...furnishClaims(source),supplied(source)];
}
