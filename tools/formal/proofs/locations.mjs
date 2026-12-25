// Complete membership classes for destination lists, exhibit keys and project links.
import assert from 'node:assert/strict';
import { fn, local, fragment, call, ts } from '../lib/source.mjs';
import { Theory, and, not, eq, ne, ite, between, implies } from '../lib/logic.mjs';
import { num, predicate, flag } from '../lib/translate.mjs';
import { roomNames, locationFile } from './routes.mjs';
import { transitFile } from './ownership.mjs';

export function locations(source) {
  const tree=source.tree(locationFile), decls=['roomCodes','lobbyDoors','doorLabel','roomLink','exhibits','studyLabels'];
  const funcs=['doorRoutes','doorDestination','projectLink','modelPath','linkedModel','study','exhibit'];
  const f=Object.fromEntries(funcs.map(name=>[name,fn(tree,name)]));
  const nodes=[...decls.map(key=>local(tree,key).parent.parent),...Object.values(f)];
  const api=fragment(nodes,[...decls,...funcs],{URLSearchParams});
  const chooser=local(f.doorRoutes,'routes').initializer;
  assert.equal(f.doorRoutes.body.statements[0].getText(),'if (!stops) return [];');
  assert.equal(f.doorRoutes.body.statements.length,3);
  assert.equal(f.doorRoutes.body.statements[2].getText(),'return routes.filter((room) => stops.includes(room));');
  assert.equal(f.doorDestination.body.getText(),'{\n  return doorRoutes(stops)[0];\n}');
  const t=new Theory('locations','Door menus and all project-link eligibility classes');
  const present=roomNames.map(x=>t.bool('includes_'+x)), supplied=t.bool('hasStops');
  const table=Object.fromEntries(Object.entries(api.lobbyDoors).map(([key,v])=>["lobbyDoors['"+key+"']",Array.from(v)]));
  const hub=predicate(chooser.condition,{"stops.includes('about')":flag(present[3])});
  const yes=table[chooser.whenTrue.getText()], no=table[chooser.whenFalse.getText()];
  const offered=roomNames.map((id,i)=>t.bool('offer_'+id,and(supplied,present[i],ite(hub,yes.includes(id),no.includes(id)))));
  t.prove('No menu offers a non-stop or the lobby itself',
    and(not(offered[0]),...offered.slice(1).map((v,i)=>implies(v,and(supplied,present[i+1])))));
  t.prove('The hub and laboratory menus filter the exact advertised group',
    and(...offered.slice(1).map((v,k)=>eq(v,and(supplied,present[k+1],k<2?not(present[3]):present[3])))));
  for(let mask=0;mask<64;mask++){
    const names=roomNames.filter((_,i)=>(mask & (1<<i))!==0);
    const expected=(names.includes('about')?roomNames.slice(3):roomNames.slice(1,3)).filter(id=>names.includes(id));
    for(const input of [names,[...names].reverse().concat(names,'unused')]) {
      assert.deepEqual(Array.from(api.doorRoutes(input)),expected);
      assert.equal(api.doorDestination(input),expected[0]);
    }
  }
  assert.deepEqual(Array.from(api.doorRoutes()),[]);
  assert.equal(api.doorDestination(),undefined);
  const tags=['Lobby','Projects','Writing','About','Experience','Contact'];
  const cabin=fn(source.tree(transitFile),'cabin');
  const transit=fragment([cabin],['cabin'],{rooms:api.roomCodes});
  for(const [i,name] of roomNames.entries()){
    assert.equal(api.doorLabel(name),tags[i]);
    const link=api.roomLink(name);
    assert.equal(transit.cabin(link.split('?')[0]),name);
    assert.equal(transit.cabin(link.split('?')[0]+'detail/'),name);
  }
  const names=Object.keys(api.exhibits);
  const count=names.length;
  const token=t.int('slug'), path=t.int('pathClass'), view=t.int('view');
  t.assume(between(token,0,count+1),between(path,0,3),between(view,0,2));
  const valid=between(token,1,count);
  const exhibit=predicate(f.exhibit.body.statements[0].expression,{slug:num(token),'Object.hasOwn(exhibits, slug)':flag(valid)});
  assert.equal(f.exhibit.body.statements[0].thenStatement.getText(),'return exhibits[slug as keyof typeof exhibits];');
  const [guard,params,allow]=f.linkedModel.body.statements;
  assert.equal(guard.expression.getText(),'!/^\\/portfolio(?:\\/index\\.html|\\/)?$/.test(path)');
  assert.equal(params.getText(),"const query = new URLSearchParams(search), slug = query.get('model');");
  assert.equal(allow.thenStatement.getText(),'return slug;');
  const allowed=and(ne(path,0),predicate(allow.expression,{
    "query.get('view')":num(view),"'3d'":num(1),slug:num(token),'exhibit(slug)':flag(exhibit),
  }));
  const canStudy=predicate(f.study.body.statements[1].expression,{model:flag(exhibit),slug:num(token)});
  const ok=predicate(f.modelPath.body.statements[0].expression.condition,{'exhibit(slug)':flag(exhibit)});
  t.prove('An exhibit must be an own entry of the static model registry',eq(exhibit,valid));
  t.prove('Model links require the portfolio route, station view and a recognized model key',
    eq(allowed,and(ne(path,0),eq(view,1),valid)));
  t.prove('Study and model URLs are available for exactly the registered keys',and(eq(ok,valid),eq(canStudy,valid)));
  const sw=f.projectLink.body.statements[0];
  assert(ts.isSwitchStatement(sw)&&sw.expression.getText()==='slug'&&f.projectLink.body.statements.length===1);
  const cases=sw.caseBlock.clauses.map(c=>{assert(ts.isCaseClause(c)&&ts.isStringLiteral(c.expression));return c.expression.text;});
  const expected={ 'robot-scene-memory':'/blog/hidden-or-gone/', 'local-coding-agent-benchmarks':'/blog/dgx-spark-unified-memory-oom-hardening/',
    'gb10-memory-guard':'/blog/dgx-spark-unified-memory-oom-hardening/',homelab:'/blog/my-homelab/','personal-website':'/station/' };
  assert.deepEqual(cases.sort(),Object.keys(expected).sort());
  const slugs=new Set([...names,...cases,'','unregistered','constructor','__proto__',undefined]);
  for (const slug of slugs) {
    const link=api.projectLink(slug);
    assert.equal(link?.url,Object.hasOwn(expected,slug)?expected[slug]:undefined);
    if(link) assert(link.label&&link.short);
    const known=Object.hasOwn(api.exhibits,slug);
    assert.equal(api.exhibit(slug),known?api.exhibits[slug]:undefined);
    assert.equal(api.modelPath(slug),known?'/portfolio/?view=3d&model='+slug:null);
    const study=api.study(slug);
    assert.equal(study?.url,known?api.modelPath(slug)+'&try=1':undefined);
    if(known)assert(study.action&&study.model===api.exhibits[slug]);
    for(const pathname of ['/portfolio','/portfolio/','/portfolio/index.html','/portfolio/detail/','/other/'])
      for(const view of ['3d','read','']) assert.equal(api.linkedModel(pathname,'?view='+view+'&model='+slug),
        known&&view==='3d'&&['/portfolio','/portfolio/','/portfolio/index.html'].includes(pathname)?slug:undefined);
  }
  t.cover('A valid exhibit can enter the 3D view',allowed);
  t.cover('A link may carry an unknown key',and(eq(token,count+1),not(allowed)));
  const scope='Finite room and exhibit registries, all subsets of recognized stops, model key membership and pathname classes. Browser URLSearchParams supplies the first value. Project switch labels are enumerated from source.';
  for(const [name,n] of Object.entries(f))source.account(t,n,name,'finite',{notes:scope});
  for(const name of ['doorLabel','roomLink'])source.account(t,local(tree,name).initializer,name,'finite',{notes:'Complete six-room domain.'});
  source.account(t,call(f.doorRoutes,'routes.filter').arguments[0],'filterStops','finite',{notes:'Membership in the original stop list for each recognized room.'});
  source.account(t,cabin,'cabin','finite',{notes:'For the six public room paths. Other paths are outside this finite claim.'});
  t.facts={subsets:64,models:count,projectCases:cases.length};
  return t;
}
