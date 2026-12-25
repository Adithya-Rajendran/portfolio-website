// First load proofs: the published data requests, the plain page controls, reading places and the reader port.
import assert from 'node:assert/strict';
import { ts, fn, local, method, one, all, parse, fragment } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, ite, implies, op, between } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { formula } from '../lib/scalars.mjs';
import { guarded } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { documents, elements, attr, has } from '../lib/page-schema.mjs';
import { domView, treesOf, allNodes } from '../lib/prt-dom.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { page, promises, realm, Store, flagged, attempt, same, cases } from '../lib/fst-page.mjs';

const LOAD='src/content/load.js',READER='src/content/reader.js',PLACE='src/content/reading-place.ts',PORT='src/app/reader/port.ts';
const MAIN='src/main.js',BOOT='src/app/shell/boot.ts',FRAME='src/app/reader/Reader.tsx',SITE='src/content/site.js',ARTICLE='src/app/components/article/Article.tsx';
const SHEET='src/styles/page.css',TRANSIT='src/flight/transit.ts',EARLY='src/flight/reading.ts';
const IMAGES='src/content/images.ts',KEYS='src/content/navigation.ts',TOOLS='src/content/portfolio.ts';
const D={
  get:'60643d8b2529c026e73e484a005f332ec8bca612a0c7fdd55c9b124ffbd2d802',rooms:'df6e9754643db910a1a1b4966ef4c6f16287d85b08c3afbe927fc7d2b1b9c643',site:'8d2df072168099c96cb734145376ad4f6544d418baa7759d89ee6f887ed72bef',index:'71a5b5f074e0a2dcd8ab589388a6bb76a6d273b89ffdbf020321b9d6c3a15b61',data:'26f86cd16f6188b94c5755fdcff9ae7bd9ae7a4ca12fd65aa1878a871b8dc220',needs:'35f902c596e8408083e81c8411bd05ac72218e1f620f307e4285b08b34ea9c6b',choose:'70c6309116a4f56a779a07814b5e24a4bb8cc23bc28c9e67c736b6e593b368b8',
  navigation:'9bb29075bff40c4172186755e4901b11e55f7f98bddf0f2424aabaa9f2b4373e',focusout:'c591a92a02ad7632899243833eb5610f53706decb61d596497efd773cd89a62f',outside:'c591a92a02ad7632899243833eb5610f53706decb61d596497efd773cd89a62f',keys:
        '4ce9f0bc000888cf4c2dbb6a87bb17a9820ab0786a4b1ae4888bce630bf1e32f',tools:'df5b4ff61df9b1971f3825156186249244bb2c9dc42df3420e5e58d2f5ae0779',hide:'a2219dfe6468f0969e42ced9eb758b107ebfffbba5588d1ec4fa9ebbae76f7f7',forward:'e64b0208ebe75e774573aa4e8f0c120515c217b43cd635f2a08055c9021a9f4b',failed:'ff9d3c44c48fa0303df7b9e1788f9c4babc85a61966748725e2649f3173ccf32',
  photographs:'3ce6304e520c7cb5d8f9f98c263cb3afc616ea63a22a7495f15e41613cc4c34c',seen:'00b3d4b29048019bd0905f4abc921431261cc838eded5439c9ad12511f82cc35',print:'a8c05005bbb39c579658ec0d293789de05fce98182367baecea66577f695c0a9',views:'0450bb798ef3b3f93cbe23300d621127dc587432c26ec4a2da765dd907bd8f8e',line:'2e1ad760b45378286303cef27bbf6f7d3a5c7bbba5209f27ef7d16f34e4b0965',links:'685ebfa228d8a2eb71ae717b726c34bca65068681a9f78a05af70c249a500c7a',address:'ed412c1db2f6a9a47ec328fe65d4b99fa6d7fadc8a0a4585b460fae2d790b9a6',input:'e980750796efb427eddd44d090beeda6072f062138aa749b64075a5408ed9f4a',keepLink:'172ad615312650269ea847060d4caf3277f2524faced97c0faf2a732e8a76bba',
  resumeLink:'54e61522bb87f0087130f3c88d91ed6243f84a956f914d81671738be2b386ee4',linkFrame:'48a0945ed5c0d3454840775725b99ecce8975bcf9fbea46477f642a8a0eddcf0',keep:'62651ebafd90502478f34692ea624115c0594b05f31473b607cd51143917751e',resume:'8ea7476a5bfe6d6651a255923aa0726da4cb39381f06886386ab6fe363236989',move:'5468e2f54b213d8fe94cb3a8eca3d75f4a9e33bbc50d5596030f3e025639f1d3',port:'d3b94bf7f9b89c2e92227208eb3cc707871786c358209f25a82b7f792709fb76',readerImports:'09ce09b1b74af70c0e57532a523ff5fce1665484b11ebb9345a1842360d42927',placeImports:'88f7303c33df4165b525edb30d7a9e92440fcae0e0fe3dbf874046cd3bc78587',
};
const HOST='The browser follows its standards for events, promises, storage, addresses and layout. ';
const QUEUE='The replays run the compiled source with the promise queue of lib/fst-page.mjs, which follows the ECMAScript rules for reactions, thenables, Promise.all and unhandled rejections, so a replay is synchronous. ';
const imports=(source,path)=>source.tree(path).statements.filter(ts.isImportDeclaration);
const arrows=n=>all(n,ts.isArrowFunction);
const tests=(...nodes)=>nodes.flatMap(n=>all(n,ts.isIfStatement).map(x=>x.expression));
const did=(f,k)=>f.calls(k).length?f.did(k):'false';
const every=(f,keys,value)=>and(...keys.split(' ').map(k=>eq(did(f,k),value)));
const booleans=(t,names)=>Object.fromEntries(names.split(' ').map(n=>[n,t.bool(n)]));
const table=(rows,at,other)=>rows.reduceRight((rest,value,i)=>ite(eq(at,String(i)),value,rest),other);

const ADDRESS='https://station.test/data.json',NOTHING={none:true},ERROR=new Error('refused');
const BODIES=[{posts:[1]},[],null,undefined,false,0,'',' Text '];
function network(answers,queue){
  const asked=[],waiting=[];
  const answer=kind=>{
    const body=typeof kind==='object'&&kind!==null&&'body' in kind?kind.body:undefined,ok=kind!=='refused'&&!kind?.refused;
    return {ok,status:ok?200:404,json:()=>{
      asked.push(['body']);
      if(kind==='throws')throw ERROR;
      return kind==='unreadable'?queue.Later.reject(ERROR):queue.Later.resolve(body);
    }};
  };
  const send=(...args)=>{
    const d=queue.deferred();
    asked.push(args);
    waiting.push({args,go:()=>{const kind=answers(args[0],waiting.filter(w=>w.args[0]===args[0]&&w.sent).length);waiting.find(w=>w.d===d).sent=true;if(kind==='offline')d.fail(ERROR);else d.done(answer(kind));},d});
    return d.promise;
  };
  return {asked,send,waiting,requests:()=>asked.filter(a=>a[0]!=='body'),answer:()=>{for(let i=0;i<waiting.length;i++)if(!waiting[i].begun){waiting[i].begun=true;waiting[i].go();queue.run();}}};
}
function loader(source,answers){
  const queue=promises(),net=network(answers,queue),globals={fetch:net.send,Promise:queue.Later};
  const site=realm(source,globals);
  return {queue,net,site,load:site.load(LOAD),finish(){queue.run();net.answer();queue.run();}};
}
const FAILURES=['offline','refused','unreadable','throws'];

export function requestClaims(source){
  const t=new Theory('fst-get','One request for published data that never fails'),tree=source.tree(LOAD),get=local(tree,'get').initializer;
  const [answer,fallback]=arrows(get).slice(1),none=get.parameters[1].name.getText();
  const {offline,ok,unreadable}=booleans(t,'offline ok unreadable'),value=t.int('parsedValue'),nothing=t.int('fallbackValue');
  t.assume(op('>=',value,'0'),op('>=',nothing,'0'));
  const param=answer.parameters[0].name.getText();
  const first=t.int('firstStep',lower(answer.body,{[param+'.ok']:flag(ok),[param+'.json()']:num(ite(unreadable,'(- 1)',value)),[none]:num(nothing),null:num('(- 2)')}).code);
  const last=t.int('settledValue',ite(or(offline,eq(first,'(- 1)')),lower(fallback.body,{[none]:num(nothing),null:num('(- 2)')}).code,first));
  t.prove('A request gives the parsed body exactly for a good answer that can be read, and the given fallback after a lost request, a refused one or an unreadable body',
    eq(last,ite(and(not(offline),ok,not(unreadable)),value,nothing)));
  const runs=[],bad=[...FAILURES,...BODIES.map(body=>({body})),...BODIES.map(body=>({body,refused:true}))];
  for(const kind of bad){
    const w=loader(source,()=>kind),out=attempt(()=>w.load.own.get(ADDRESS,NOTHING));
    const before=same(w.net.asked,[[ADDRESS,{cache:'no-cache'}]])&&w.net.asked[0]?.length===2;
    attempt(()=>w.finish());
    const good=typeof kind==='object'&&!kind.refused,{state,value}=out?.peek?.()??{};
    runs.push({kind,right:state==='fulfilled'&&value===(good?kind.body:NOTHING),before,quiet:w.queue.unhandled.length===0,read:w.net.asked.length-1===(typeof kind==='object'?+good:+(kind==='unreadable'||kind==='throws'))});
  }
  t.prove('The executed request settles with the value itself or with the fallback itself for every kind of answer, also when the body is null, false, zero or empty, and leaves no unhandled rejection',
    and(flagged(t,'settles',runs.every(r=>r.right)),flagged(t,'quiet',runs.every(r=>r.quiet))));
  t.prove('A request asks once for the address that it was given and tells the browser to check its stored copy with the server',flagged(t,'asksOnce',runs.every(r=>r.before)));
  t.prove('The body of an answer that is not ok is never read',flagged(t,'bodyUnread',runs.every(r=>r.read)));
  const rooms=[...FAILURES,{body:NOTHING},{body:NOTHING,refused:true}].map(kind=>{
    const w=loader(source,()=>kind),out=attempt(()=>w.load.loadRooms()),asked=same(w.net.asked,[['/content.json']]);
    out?.catch?.(()=>{});attempt(()=>w.finish());
    return {kind,asked,...out?.peek?.()};
  });
  const of=kind=>rooms.find(r=>r.kind===kind);
  t.prove('The words of the rooms are asked for at the root of the site, and a lost request or an unreadable body rejects, so the caller can ask again',
    and(flagged(t,'roomsAsked',rooms.every(r=>r.asked)),flagged(t,'roomsReject',['offline','unreadable','throws','refused'].every(k=>of(k).state===(k==='refused'?'fulfilled':'rejected')&&(k==='refused'||of(k).value===ERROR)))));
  t.prove('The parsed words of the rooms are passed on as they are',flagged(t,'roomsPassed',rooms.at(-2).state==='fulfilled'&&rooms.at(-2).value===NOTHING));
  const status=t.int('answerStatus'),accepted=t.bool('acceptedWords',ite(ge(status,'400'),String(rooms.at(-1).value===NOTHING),'true'));
  t.assume(between(status,'200','599'));
  t.goal('An error answer whose body is JSON is taken for the words of the rooms',and(eq(status,'503'),accepted),'sat','boundary');
  t.facts={outcomes:runs.length,rooms:rooms.map(r=>[typeof r.kind==='object'?'body':r.kind,r.state])};
  return t;
}
const ge=(a,b)=>op('>=',a,b),gt=(a,b)=>op('>',a,b),le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b);

const NAMES=['blog/index.json','portfolio/index.json','profile.json'];
export function siteClaims(source){
  const t=new Theory('fst-site','The published site index and the data of the station'),errors=[];
  const world=answers=>loader(source,answers);
  const run=(answers,start=w=>w.load.loadSite())=>{
    const w=world(answers),out=attempt(()=>start(w));
    attempt(()=>w.queue.run());
    const early=w.net.requests().map(a=>a[0]);
    const problem=attempt(()=>w.finish());
    if(problem?.error)errors.push(problem.error);
    return {w,out,early,...out?.peek?.()};
  };
  const lists=[[1,2],[]],P={timeline:[],contact:{}},site=(blog,work,profile)=>url=>({body:[blog,work,profile][NAMES.indexOf(url)]});
  const normal=run(site({posts:lists[0]},{projects:lists[1]},P));
  t.prove('loadSite asks for the posts, the projects and the profile at the same time, by addresses relative to the page, each once and checked with the server',
    and(flagged(t,'threeRequests',same(normal.early,NAMES)),flagged(t,'sameRequest',normal.w.net.requests().every(a=>same(a.slice(1),[{cache:'no-cache'}])))));
  t.prove('The published lists and the profile are passed on as they are',flagged(t,'passedOn',normal.state==='fulfilled'&&normal.value?.posts===lists[0]&&normal.value?.projects===lists[1]&&normal.value?.profile===P&&same(Object.keys(normal.value),['posts','projects','profile'])));
  const missing=[null,undefined,{},{posts:null,projects:null},{posts:undefined},[],0,false,''];
  const gaps=cases(missing,missing).map(([a,b])=>run(site(a,b,P)));
  t.prove('An index without its list, also one that is null or not an object, gives an empty list',flagged(t,'emptyLists',gaps.every(r=>r.state==='fulfilled'&&same([r.value.posts,r.value.projects],[[],[]]))));
  const parts=[undefined,null,0,'',false,{},[],'text'];
  const profiles=cases(parts,parts).map(([timeline,contact])=>({timeline,contact}));
  t.prove('The profile is kept exactly when it has both a timeline and a contact, and is null otherwise',flagged(t,'wholeProfile',[...profiles,null,undefined,{},5].every(p=>{
    const r=run(site({},{},p));
    return r.state==='fulfilled'&&r.value.profile===(p?.timeline&&p.contact?p:null);
  })));
  const mixed=cases([...FAILURES,'good'],[...FAILURES,'good'],[...FAILURES,'good']).map(kinds=>{
    const good=[{posts:lists[0]},{projects:lists[0]},P],r=run(url=>{const i=NAMES.indexOf(url);return kinds[i]==='good'?{body:good[i]}:kinds[i];});
    return r.state==='fulfilled'&&r.value.posts.length===(kinds[0]==='good'?2:0)&&r.value.projects.length===(kinds[1]==='good'?2:0)&&r.value.profile===(kinds[2]==='good'?P:null)&&r.w.queue.unhandled.length===0;
  });
  t.prove('loadSite never fails: whichever of its requests fail, the others keep their content and each failed one gives an empty list or no profile',flagged(t,'neverFails',mixed.every(Boolean)&&errors.length===0));
  const odd={posts:'abc'},strange=run(site(odd,{projects:[]},P));
  const kind=t.int('typeOfPosts');t.assume(between(kind,'0','2'));
  t.goal('An index that is valid JSON with posts that are no list passes through unchecked',and(eq(kind,'2'),flagged(t,'textPassed',strange.value?.posts==='abc')),'sat','boundary');
  const shared=['together','later','failed'].map(when=>{
    const w=world(when==='failed'?()=>'offline':site({posts:lists[0]},{projects:lists[1]},P)),a=attempt(()=>w.load.siteIndex());
    if(when!=='together')w.finish();
    const b=attempt(()=>w.load.siteIndex());w.finish();
    return {when,one:a===b&&typeof a?.then==='function',asked:w.net.requests().length,posts:a?.peek?.().value?.posts?.length};
  });
  t.prove('All callers of siteIndex share one promise and one set of requests, together or one after the other',flagged(t,'sharedIndex',shared.every(s=>s.one&&s.asked===3)));
  t.prove('After a failed first load every later caller of the same visit gets the same empty index without a new request',flagged(t,'rememberedFailure',shared[2].posts===0&&shared[2].asked===3));
  const good=site({posts:lists[0]},{projects:lists[0]},P),brief=world((url,n)=>url===NAMES[0]&&n===0?'offline':good(url)),firstIndex=attempt(()=>brief.load.siteIndex());brief.finish();
  const laterIndex=attempt(()=>brief.load.siteIndex());brief.finish();
  const kept=laterIndex?.peek?.().value,asked=brief.net.requests().length,fresh=attempt(()=>brief.load.loadSite());brief.finish();
  const room=JSON.parse(source.read('public/content.json'));attempt(()=>realm(source,{}).load(SITE).furnish(room,{...kept,projects:[],profile:null}));
  const failing=t.int('requestThatFails');t.assume(between(failing,'0','3'));
  t.goal('After one failed request for the posts the Library of the station has no book for the rest of the visit, although the next request would succeed',
    and(eq(failing,'1'),flagged(t,'libraryStaysEmpty',laterIndex===firstIndex&&kept?.posts?.length===0&&kept.projects.length===2&&asked===3&&fresh?.peek?.().value.posts.length===2&&room.rooms.writing.volumes?.length===0)),'sat','boundary');
  const words={rooms:{}},given=(first,second=first)=>{
    const w=world(url=>url==='/content.json'?first:({body:url==='profile.json'?P:{posts:lists[0],projects:lists[0]}})),rooms=second===null?undefined:w.queue.deferred();
    const out=attempt(()=>rooms?w.load.loadData(rooms.promise):w.load.loadData());out?.catch?.(()=>{});w.finish();
    const waited=out?.peek?.().state==='pending';
    if(second==='fail')rooms.fail(ERROR);else rooms?.done(words);
    w.finish();
    return {waited,index:w.load.siteIndex().peek().value,asked:w.net.requests().map(a=>a[0]),...out?.peek?.()};
  };
  const pair=given({body:words}),failed=given({body:words},'fail'),own=given({body:words},null),lost=given('offline',null);
  t.prove('loadData gives one promise for the words of the rooms and the shared site index, in this order, and waits for both',
    flagged(t,'onePromise',pair.waited&&pair.state==='fulfilled'&&pair.value.length===2&&pair.value[0]===words&&pair.value[1]===pair.index));
  t.prove('loadData uses the promise that it is given and asks for the words of the rooms itself, once, only when it gets none',
    flagged(t,'givenPromise',!pair.asked.includes('/content.json')&&own.asked.filter(a=>a==='/content.json').length===1&&own.state==='fulfilled'&&own.value[0]===words));
  t.prove('loadData fails exactly when the words of the rooms fail, with their error',flagged(t,'failsWithRooms',failed.state==='rejected'&&failed.value===ERROR&&lost.state==='rejected'&&lost.value===ERROR&&pair.state===own.state));
  const start=attempt(()=>local(fn(source.tree(MAIN),'start'),'data').initializer.getText())??'';
  const line=attempt(()=>fragment(parse('line.ts','const line=(loadData,loadRooms,rooms)=>('+start+');').statements,['line']).line);
  const boots=cases([...FAILURES.filter(k=>k!=='refused'),{body:words}],[...FAILURES.filter(k=>k!=='refused'),{body:words}],['asked','unasked']).map(([a,b,early])=>{
    const w=world((url,n)=>url!=='/content.json'?{body:{}}:n===0?a:b),rooms=early==='asked'?w.load.loadRooms():undefined;
    const out=attempt(()=>line(w.load.loadData,w.load.loadRooms,rooms));out?.catch?.(()=>{});w.finish();w.finish();
    const first=typeof a==='object',second=typeof b==='object',tries=early==='asked'?2:1,asked=w.net.requests().filter(x=>x[0]==='/content.json').length;
    return {tries,right:out?.peek?.().state===(first||(second&&tries===2)?'fulfilled':'rejected')&&asked===(first||tries===1?1:2)&&w.queue.unhandled.length===0};
  });
  t.prove('The start of the station asks for the words of the rooms once, and once more only after the request of the plain page has failed',flagged(t,'oneRetry',boots.every(r=>r.right)));
  const body=fn(source.tree(BOOT),'boot').body.statements.map(s=>s.getText()),at=text=>body.findIndex(s=>s.includes(text));
  const furnish=attempt(()=>realm(source,{}).load(SITE).furnish),refused=[{},{error:'no'},[],null].map(x=>attempt(()=>furnish(x,{posts:[],projects:[],profile:null}))?.error);
  t.prove('An answer without rooms stops the start of the station before the station is made',
    and(flagged(t,'furnishRefuses',refused.every(Boolean)),flagged(t,'beforeStation',at('await data')>=0&&at('await data')<at('furnish(content, site);')&&at('furnish(content, site);')<at('createStation('))));
  t.facts={profiles:profiles.length+4,failures:mixed.length,starts:boots.length,shared:shared.map(s=>[s.when,s.asked]),errors};
  return t;
}
function loadModel(source){
  const requests=requestClaims(source),site=siteClaims(source),tree=source.tree(LOAD);
  const [get,rooms,index,data]=['get','loadRooms','siteIndex','loadData'].map(n=>local(tree,n).initializer),[,ok,none]=arrows(get);
  source.review('A request with a fallback',[get],D.get,[ok.body,none.body]);
  source.review('The words of the rooms',[rooms],D.rooms);
  source.review('The three site files',[fn(tree,'loadSite')],D.site);
  source.review('The shared site index',[index,local(tree,'catalogue')],D.index);
  source.review('The data of the station',[data],D.data);
  const note=HOST+'fetch returns a promise for these fixed addresses and never throws. '+QUEUE;
  source.account(requests,get,'get','body',{notes:note+'The two callbacks are translated. The address, the fallback and the body are used as opaque values, so the executed kinds of answers stand for all of them.'});
  source.account(requests,ok,'get.answer','body',{notes:'The choice between the body and the fallback is translated for every answer.'});
  source.account(requests,none,'get.fallback','body',{notes:'Returns the fallback of the request for every error.'});
  source.account(requests,rooms,'loadRooms','body',{notes:note+'It has no input. Its result is the parsed body, whatever the status is.'});
  source.account(requests,arrows(rooms)[1],'loadRooms.answer','body',{notes:'Reads the body of every answer. The status is not tested; the boundary goal states it.'});
  source.account(site,fn(tree,'loadSite'),'loadSite','body',{notes:note+'The function reads only posts, projects, timeline and contact of the three answers and tests them for null and undefined or for truth. The executed values hold each such class, and other values are passed on by identity.'});
  source.account(site,index,'siteIndex','body',{notes:note+'It has no input and one stored promise. The result of a failed request is stored like any other until the page is loaded again; the boundary goal states what the Library then has.'});
  source.account(site,data,'loadData','body',{notes:note+'The given promise is opaque.'});
  return [requests,site];
}

const STORE_FAULTS=[[],['open'],['get'],['set'],['remove'],['set','remove'],['get','set','remove']],VALUES=[null,'read','orbit',' read'];
const stores=()=>cases(VALUES,STORE_FAULTS).map(([value,faults])=>()=>new Store(value===null?{}:{'arcadia:view':value},faults));
const says=s=>!s.faults.has('open')&&!s.faults.has('get')&&s.values['arcadia:view']==='read';
const KEEP={keepPageLink:null,resumePageLink:null};
function plainPage(source,w,stubs={}){
  const log=w.log,own={[IMAGES]:{prepareImages:(...a)=>log.push(['prepareImages',...a])},[KEYS]:{navigateItems:(...a)=>log.push(['navigateItems',...a])},
    [LOAD]:{loadRooms:()=>{throw new Error('Not in this replay');}},
    [PLACE]:{...KEEP,keepPageLink:(...a)=>log.push(['keepPageLink',...a,a[1]?.attrs?.href]),resumePageLink:(...a)=>log.push(['resumePageLink',...a])},...stubs};
  for(const k of Object.keys(own))if(own[k]===null)delete own[k];
  return realm(source,w.globals,own).load(READER);
}

export function choiceClaims(source){
  const t=new Theory('fst-choice','The choice of a view by a click'),tree=source.tree(READER),node=fn(tree,'chooseView');
  const b=booleans(t,'handled onElement control anchor exitClass leaveButton pathEnds needsQuery hasQuery saveFails clearFails anyStore');
  const button=t.int('button'),origin=t.int('linkOrigin'),view=t.int('linkView'),addressView=t.int('addressView');
  t.assume(ge(button,'0'),between(origin,'0','1'),between(view,'0','4'),between(addressView,'0','4'));
  const env={'event.defaultPrevented':flag(b.handled),'event.button':num(button),'event.target instanceof Element':flag(b.onElement),control:flag(b.control),
    'control instanceof HTMLAnchorElement':flag(b.anchor),'control.origin':num(origin),'location.origin':num(0),view:num(view),"'read'":num(1),"'3d'":num(2),"'orbit'":num(3),
    "control.matches('.orbit-exit')":flag(b.exitClass),"control.id === 'leave'":flag(b.leaveButton),'control.search':flag(b.hasQuery),"control.pathname.endsWith('/')":flag(b.pathEnds),
    "new URLSearchParams(location.search).get('view')":num(addressView),'needsReadingQuery()':flag(b.needsQuery),read:flag('false'),entering:flag('false')};
  const first=local(node,'read').initializer,entering=local(node,'entering').initializer;
  const exit=one(node,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&n.left.getText()==='read','choice of the exit link').right;
  const f=guarded(t,source,node,'chooseView',env,'find leave view exit entering keep rewrite stores save clear',D.choose,HOST+
    'closest finds the nearest of the leave control, an enter control and a link. A storage may throw when it is opened or used. keepPageLink, needsReadingQuery and the parser of queries are external here; fst-click runs them or records them. The loop is one generic store; fst-click runs both stores.',{
    holes:[first,entering,exit],step(key,g,n,pc){
      if(key==='leave')g.set('read',flag(g.test(first)),pc);
      if(key==='exit')g.set('read',flag(g.test(exit)),pc);
      if(key==='entering')g.set('entering',flag(g.test(entering)),pc);
      if(key==='stores')return iteration(g,n,pc,b.anyStore,'store');
      if(key==='save')return g.mayThrow(n,pc,b.saveFails,'refused save');
      if(key==='clear')return g.mayThrow(n,pc,b.clearFails,'refused removal');
    }});
  const live=and(not(b.handled),le(button,'1'),b.onElement,b.control),link=and(live,b.anchor,eq(origin,'0')),enters=or(eq(view,'2'),eq(view,'3')),leavesBy=and(eq(view,'1'),b.exitClass);
  const press=and(live,not(b.anchor),eq(button,'0'));
  t.prove('A click that was handled, that uses a button beyond the middle one or that meets no control does nothing',implies(not(live),every(f,'leave keep rewrite stores save clear','false')));
  t.prove('A link to another site changes nothing',implies(and(b.anchor,ne(origin,'0')),every(f,'keep rewrite stores save clear','false')));
  t.prove('Every link of the site is reported to keepPageLink, and nothing else is',eq(did(f,'keep'),link));
  t.prove('An ordinary link gets the reading view in its address exactly when it has no query, its path ends in a slash, the visitor reads by address and no store says so',
    eq(did(f,'rewrite'),and(link,not(enters),not(leavesBy),not(b.hasQuery),b.pathEnds,eq(addressView,'1'),b.needsQuery)));
  t.prove('The stores are used exactly for an exit link, for an entering link and for the primary button on a control that is no link',eq(did(f,'stores'),or(and(link,or(enters,leavesBy)),press)));
  const saves=or(and(link,leavesBy,not(enters)),and(press,b.leaveButton)),clears=or(and(link,enters),and(press,not(b.leaveButton)));
  t.prove('Leaving saves the reading view and entering clears it, never both',and(eq(did(f,'save'),and(saves,b.anyStore)),eq(did(f,'clear'),and(clears,b.anyStore)),not(and(did(f,'save'),did(f,'clear')))));
  t.prove('No click makes the handler fail',and(not(f.result.fail),eq(f.result.done,'true')));
  return t;
}

const VIEW_LINKS=['/portfolio/a/','/portfolio/a/#part','/files/x.pdf','/portfolio/a/?view=read','/?view=orbit','/portfolio/?view=3d&model=a','/about/?view=','/about/?tab=1','/a/?view=READ','https://evil.test/a/','https://evil.test/?view=3d','about:blank'];
export function clickClaims(source){
  const t=new Theory('fst-click','The view choice for every kind of click, control and storage'),w=page({address:'https://station.test/x/'});
  const P=attempt(()=>plainPage(source,w)),{own}=P??{},all=stores(),R={ignored:true,kept:true,links:true,saved:true,cleared:true,untouched:true,needs:true,quiet:true};
  const count={clicks:0};
  const hit=(key,ok)=>{if(!ok)R[key]=false;};
  const clicks=[{},{defaultPrevented:true},{button:1},{button:2},{button:3}];
  const shapes=[...VIEW_LINKS.flatMap(href=>[['link',href,''],['link',href,'orbit-exit']]),['leave'],['enter'],['none'],['text']];
  const pairs=[];
  for(const [i,a] of all.entries())for(const [j,b] of all.entries())if(i%3===0||j%3===0||i===j)pairs.push([a,b]);
  const run=(shape,address,click,local,session)=>{
    w.url.href=address;w.localStorage=local;w.sessionStorage=session;
    const before=needs();
    local.log=[];session.log=[];w.log.length=0;
    const [kind,href,extra]=shape,{el}=w,inner=el('span');
    const control=kind==='link'?el('a',{href,class:'go '+extra},inner):kind==='leave'?el('button',{id:'leave'},inner):kind==='enter'?el('button',{'data-enter':''},inner):el('div',{},inner);
    w.set(control);
    const event={defaultPrevented:false,button:0,target:kind==='text'?{}:inner,...click};
    const failure=attempt(()=>{own.chooseView(event);return null;});
    count.clicks++;
    return {before,event,control,kind,href,exit:extra==='orbit-exit',failure,log:[...w.log],local,session};
  };
  const needs=()=>attempt(()=>own.needsReadingQuery());
  const ops=(s,read,done)=>{
    if(s.faults.has('open')||done)return {log:[],done};
    if(!read)return {log:[['remove','arcadia:view']],done:false};
    return {log:[['set','arcadia:view','read']],done:!s.faults.has('set')};
  };
  const check=(shape,address,click,make)=>{
    const local=make[0](),session=make[1](),wants=!says(local)&&!says(session),r=run(shape,address,click,local,session);
    hit('needs',r.before===wants);
    hit('quiet',r.failure===null);
    const link=r.kind==='link'&&new URL(r.href,'https://station.test/').origin==='https://station.test',live=!r.event.defaultPrevented&&r.event.button<=1&&r.kind!=='none'&&r.kind!=='text'&&(r.kind!=='link'||link);
    const view=r.kind==='link'?new URL(r.href,'https://station.test/').searchParams.get('view'):null,enter=view==='3d'||view==='orbit',leave=view==='read'&&r.exit;
    const kept=r.log.filter(x=>x[0]==='keepPageLink'),acts=live&&(link?enter||leave:r.event.button===0),read=link?leave:r.kind==='leave';
    if(!live)hit('ignored',r.log.length===0&&local.log.length===0&&session.log.length===0&&(r.kind!=='link'||r.control.attrs.href===r.href));
    hit('kept',kept.length===+(live&&link)&&kept.every(k=>k.length===5&&k[1]===r.event&&k[2]===r.control&&k[3]===enter&&k[4]===r.href));
    const extend=live&&link&&!enter&&!leave&&!new URL(r.href,address).search&&new URL(r.href,address).pathname.endsWith('/')&&new URL(address).searchParams.get('view')==='read'&&wants;
    if(link){
      const now=new URL(r.control.attrs.href,'https://station.test/'),was=new URL(r.href,'https://station.test/');
      hit('links',now.search===(extend?'?view=read':was.search)&&now.pathname===was.pathname&&now.hash===was.hash&&(extend||r.control.attrs.href===r.href));
    }
    const writes=s=>s.log.filter(x=>x[0]!=='get'),a=ops(local,read,false),b=ops(session,read,a.done);
    if(acts)hit(read?'saved':'cleared',same(writes(local),a.log)&&same(writes(session),b.log));
    else hit('untouched',writes(local).length+writes(session).length===0);
  };
  const plain=[all[0],all[0]];
  if(own){
    for(const shape of shapes)for(const click of clicks)for(const address of ['https://station.test/x/','https://station.test/x/?view=read','https://station.test/x/?view=orbit'])check(shape,address,click,plain);
    for(const pair of pairs)for(const shape of [['link','/portfolio/a/',''],['link','/?view=read','orbit-exit'],['link','/?view=orbit',''],['leave'],['enter']])check(shape,'https://station.test/x/?view=read',{},pair);
  }else for(const k of Object.keys(R))R[k]=false;
  t.prove('needsReadingQuery holds exactly when no store can be read that says the word read',flagged(t,'needs',R.needs));
  t.prove('A click that is handled, late in the button order, foreign or beside every control changes no store and no link and is reported to nobody',flagged(t,'ignored',R.ignored));
  t.prove('keepPageLink gets the event, the link and whether it enters the station while the link still has its own address',flagged(t,'kept',R.kept));
  t.prove('A click changes the address of a link of the site only by the reading view, and exactly under the stated conditions',flagged(t,'links',R.links));
  t.prove('Leaving writes the choice once, into the first store that accepts it, and tries the second store only after the first refuses',flagged(t,'saved',R.saved));
  t.prove('Entering removes the choice from every store that opens, also when the first removal fails',flagged(t,'cleared',R.cleared));
  t.prove('An ordinary link writes to no store',flagged(t,'untouched',R.untouched));
  t.prove('No click and no refused storage makes the handler throw',flagged(t,'quiet',R.quiet));
  t.facts={clicks:count.clicks,links:VIEW_LINKS.length,storages:pairs.length};
  return t;
}

export function menuClaims(source){
  const t=new Theory('fst-menu','The listeners of the site menu'),tree=source.tree(READER),node=fn(tree,'navigation');
  const b=booleans(t,'menu open related relatedInside target targetInside escape'),note=HOST+'The event types and the capture option are pinned, and fst-menu-run checks them. navigateItems is proved in the theory keyboard. ';
  const f=guarded(t,source,node,'navigation',{menu:flag(b.menu)},'resume click auxclick nav find focusout outside keys',D.navigation,note+'The page has at most one site menu. ',{holes:tests(...arrows(node))});
  t.prove('The saved link is resumed first, and both kinds of click are always observed',and(every(f,'resume click auxclick','true'),flagged(t,'resumeFirst',f.effects.findIndex(e=>e.name==='resume')===0)));
  t.prove('The three listeners of the menu are added exactly when the page has the menu',every(f,'focusout outside keys',b.menu));
  const [out,away,keys]=arrows(node);
  const env={'event.relatedTarget instanceof Node':flag(b.related),'menu.contains(event.relatedTarget)':flag(b.relatedInside),'event.target instanceof Node':flag(b.target),'menu.contains(event.target)':flag(b.targetInside),
    'menu.open':flag(b.open),'event.key':num(ite(b.escape,'1','0')),"'Escape'":num(1)};
  const left=guarded(t,source,out,'navigation.focusout',env,'closeFocus',D.focusout,note),other=guarded(t,source,away,'navigation.outside',env,'closeClick',D.outside,note),key=guarded(t,source,keys,'navigation.keys',env,'closeKey summary items',D.keys,note);
  t.prove('The menu closes exactly when the focus goes to another element outside it, and stays open when the window loses the focus',eq(did(left,'closeFocus'),and(b.related,not(b.relatedInside))));
  t.prove('A click closes the menu exactly when it is open and the click is outside',eq(did(other,'closeClick'),and(b.open,b.target,not(b.targetInside))));
  t.prove('Escape on the open menu closes it and moves to its summary, and every other key goes to the menu navigation',
    and(every(key,'closeKey summary',and(b.escape,b.open)),eq(did(key,'items'),not(and(b.escape,b.open)))));
  return t;
}
export function menuRun(source){
  const t=new Theory('fst-menu-run','The site menu on a page'),R={};
  const build=(shape={})=>{
    const w=page(),{el}=w,summary=el('summary',{},'Menu'),item=el('a',{href:'/about/'}),menu=el('details',shape.open?{open:''}:{},...(shape.bare?[item]:[summary,item])),outside=el('main',{},el('p',{}));
    w.set(...(shape.nav===false?[]:[el('nav',{id:'pagenav'},...(shape.menu===false?[item]:[menu]))]),el('details',{open:''},el('summary')),outside);
    const errors=[],r=attempt(()=>plainPage(source,w).navigation());
    if(r?.error)errors.push(r.error);
    return {w,menu,summary,item,outside,errors};
  };
  const listen=w=>w.log.filter(x=>x[0]==='listen').map(x=>[x[1],x[2],x[3].capture,x[3].once,x[3].signal]);
  const base=[['document','click',true,false,false],['document','auxclick',true,false,false]],extra=[['details','focusout',false,false,false],['document','click',false,false,false],['details','keydown',false,false,false]];
  const full=build(),bare=[build({nav:false}),build({menu:false})];
  R.order=same(full.w.log[0],['resumePageLink'])&&full.w.of('resumePageLink').length===1&&bare.every(b=>same(b.w.log[0],['resumePageLink']));
  R.listeners=same(listen(full.w),[...base,...extra])&&full.w.log.length===6;
  R.none=[full,...bare].every(b=>b.errors.length===0)&&bare.every(b=>same(listen(b.w),base)&&b.w.log.length===3);
  const press=(shape,type,at,data)=>{
    const p=build(shape);p.w.log.length=0;
    const event=attempt(()=>p.w.fire(type,at(p),typeof data==='function'?data(p):data));
    return {...p,event,log:p.w.log.filter(x=>x[0]!=='keepPageLink'),open:p.menu.hasAttribute('open')};
  };
  const closed=r=>same(r.log,[['open','details',false]])&&!r.open,kept=(r,open)=>r.log.length===0&&r.open===open;
  R.focus=[false,true].every(open=>{
    const go=related=>press({open},'focusout',p=>p.item,p=>({relatedTarget:related(p)}));
    return (r=>r.log.length===1&&!r.open)(go(p=>p.outside))&&[p=>p.summary,p=>p.menu,()=>null,p=>p.w.window.constructor===Object?null:({})].every(x=>kept(go(x),open));
  });
  R.outside=closed(press({open:true},'click',p=>p.outside,{}))&&kept(press({open:false},'click',p=>p.outside,{}),false)&&['item','summary','menu'].every(k=>kept(press({open:true},'click',p=>p[k],{}),true));
  const key=(open,name,shape={})=>press({open,...shape},'keydown',p=>p.item,{key:name}),escape=key(true,'Escape');
  R.escape=escape.log.length===2&&same(escape.log[0],['open','details',false])&&escape.log[1][0]==='focus'&&escape.log[1][1]===escape.summary&&escape.log[1].length===2&&escape.w.active===escape.summary;
  R.noSummary=(r=>closed(r)&&!r.event?.error)(key(true,'Escape',{bare:true}));
  R.keys=[[false,'Escape'],...cases([false,true],['Esc','ArrowDown','ArrowUp','Home','Tab','a'])].every(([open,name])=>{const r=key(open,name);return r.log.length===1&&r.log[0][0]==='navigateItems'&&r.log[0].length===2&&r.log[0][1]===r.event&&r.open===open;});
  t.prove('The saved link is resumed once before any listener is added, with or without the menu',flagged(t,'resumed',R.order));
  t.prove('Clicks of the primary and of the other buttons reach the view choice before any other listener of the page can stop them',flagged(t,'captures',R.listeners));
  t.prove('Without the site menu only the two click listeners exist',flagged(t,'withoutMenu',R.none));
  t.prove('Focus on an element outside closes the menu, and focus inside it, on nothing or outside the document does not',flagged(t,'focusOutside',R.focus));
  t.prove('A click outside closes an open menu once, and no click inside it does',flagged(t,'clickOutside',R.outside));
  t.prove('Escape closes the open menu first and then puts the focus on its summary, and a menu without a summary only closes',and(flagged(t,'escapeKey',R.escape),flagged(t,'withoutSummary',R.noSummary)));
  t.prove('Every other key and Escape on a closed menu go to the menu navigation with the event alone and leave the menu as it is',flagged(t,'otherKeys',R.keys));
  return t;
}

export function toolClaims(source){
  const t=new Theory('fst-tools','Reading tools for an agent of the visitor'),tree=source.tree(READER),node=fn(tree,'readingTools'),b=booleans(t,'registry persisted');
  const [hide,forward,failed]=[one(node,n=>ts.isArrowFunction(n)&&n.parameters[0]?.name.getText()==='event','page exit'),one(node,n=>ts.isArrowFunction(n)&&n.parameters.length===1&&ts.isArrayBindingPattern(n.parameters[0].name),'registration'),
    one(node,n=>ts.isArrowFunction(n)&&n.parameters[0]?.name.getText()==='error','failure')],note=HOST+'fst-tools-run runs this code. ';
  const f=guarded(t,source,node,'readingTools',{'typeof context?.registerTool':num(ite(b.registry,'1','0')),"'function'":num(1)},'context controller hide rooms register result',D.tools,note+'The registry is a browser feature that most browsers lack. ',{holes:tests(hide)});
  t.prove('The words of the rooms are asked for and the tools are registered exactly when the browser offers a registry',every(f,'controller hide rooms register result',b.registry));
  const h=guarded(t,source,hide,'readingTools.hide',{'event.persisted':flag(b.persisted)},'withdraw',D.hide,note);
  t.prove('The tools are withdrawn exactly when the page is really left, not when the browser keeps it for Back',eq(did(h,'withdraw'),not(b.persisted)));
  const g=guarded(t,source,failed,'readingTools.failed',{},'stop warn',D.failed,note+'console.warn returns.');
  t.prove('A failure withdraws the tools and only warns',and(every(g,'stop warn','true'),not(g.result.fail)));
  source.review('Registration of the reading tools',[forward],D.forward);
  source.account(t,forward,'readingTools.register','shape',{notes:'Calls registerPortfolio with the registry, the words and the signal and returns its promise. fst-tools-run executes it with a stand-in for registerPortfolio, which has no claims of its own.'});
  return t;
}
export function toolRun(source){
  const t=new Theory('fst-tools-run','The reading tools with every answer of the browser'),words={rooms:{}},R={};
  const run=({context,content='good',module='good',register='good',leave=[]})=>{
    const w=page({modelContext:context}),aborts=[],calls=[],controllers=[];
    const net=network(()=>content==='good'?{body:words}:content,w.queue);
    w.globals.fetch=net.send;
    w.globals.AbortController=class{constructor(){const c=new AbortController();controllers.push(c);this.signal=c.signal;}abort(...a){aborts.push(a);controllers.at(-1).abort();}};
    const stubs={[LOAD]:null,[TOOLS]:()=>{
      if(module!=='good')throw ERROR;
      return {registerPortfolio:(...a)=>{calls.push({args:a,aborted:a[2]?.aborted});if(register==='throws')throw ERROR;return register==='rejects'?w.queue.Later.reject(ERROR):w.queue.Later.resolve();}};
    }};
    const out=attempt(()=>plainPage(source,w,stubs).readingTools()),early=w.queue.unhandled.length;
    for(const persisted of leave)w.fire('pagehide',w.window,{persisted});
    const sent=net.requests().map(a=>a),cut=aborts.length;
    attempt(()=>w.queue.run());attempt(()=>net.answer());attempt(()=>w.queue.run());
    return {w,out,calls,aborts,cut,sent,early,controllers,net,state:out?.peek?.()};
  };
  const registry={registerTool(){}},absent=[undefined,null,{},{registerTool:'yes'},0,''].map(context=>run({context}));
  R.absent=absent.every(r=>r.out===undefined&&r.sent.length===0&&r.w.log.length===0&&r.controllers.length===0&&r.calls.length===0&&r.w.warnings.length===0);
  const all=cases(['good','offline','unreadable','throws'],['good','missing'],['good','throws','rejects']).map(([content,module,register])=>({content,module,register,...run({context:registry,content,module,register})}));
  R.once=all.every(r=>same(r.sent,[['/content.json']])&&same(r.w.log,[['listen','window','pagehide',{capture:false,once:false,passive:false,signal:false}]]));
  R.register=all.every(r=>{const ready=r.content==='good'&&r.module==='good';
    return r.calls.length===+ready&&r.calls.every(c=>c.args.length===3&&c.args[0]===registry&&c.args[1]===words&&c.args[2]===r.controllers[0].signal&&c.aborted===false);});
  R.failure=all.every(r=>{const bad=r.content!=='good'||r.module!=='good'||r.register!=='good';
    return r.controllers[0]?.signal.aborted===bad&&same(r.w.warnings.map(x=>x[0]),bad?['Portfolio reading tools are unavailable.']:[])&&r.w.warnings.every(x=>x.length===2&&x[1]===ERROR);});
  R.promise=all.every(r=>r.state?.state===(r.content==='good'?'fulfilled':'rejected')&&(r.content==='good'?r.state.value===words:r.state.value===ERROR));
  R.quiet=all.every(r=>r.w.queue.unhandled.length===0);
  const left=[[],[true],[false],[true,false],[true,true]].map(leave=>({leave,...run({context:registry,leave})}));
  R.leave=left.every(r=>{const gone=r.leave.includes(false);return (r.cut>0)===gone&&r.controllers[0].signal.aborted===gone&&r.calls.length===1&&r.calls[0].aborted===gone;});
  t.prove('Without a registry of the browser nothing is asked for, nothing is observed and no promise is given',flagged(t,'absent',R.absent));
  t.prove('With a registry the words of the rooms are asked for once, and the end of the page is observed',flagged(t,'askedOnce',R.once));
  t.prove('The tools are registered once, with the registry, the words and the signal of this page, exactly when both the words and the module arrive',flagged(t,'registered',R.register));
  t.prove('A failed request, module or registration withdraws the tools and gives one warning with its error, and success gives none',flagged(t,'failed',R.failure));
  t.prove('The result is the promise of the words of the rooms, also when it fails, so the station can use it again',flagged(t,'result',R.promise));
  t.prove('No failure becomes an unhandled rejection when nobody uses the result',flagged(t,'unhandled',R.quiet));
  t.prove('Leaving the page for good withdraws the tools, before or after they are registered, and a page kept for Back keeps them',flagged(t,'left',R.leave));
  t.facts={runs:all.length,left:left.length};
  return t;
}

export function previewClaims(source){
  const t=new Theory('fst-previews','Embedded previews of the pictures','QF_LIRA'),tree=source.tree(READER),node=fn(tree,'photographs'),b=booleans(t,'page unsupported source parent entry visible');
  const [seen]=arrows(node).filter(n=>n.parameters[0]?.name.getText()==='entries'),print=one(node,n=>ts.isArrowFunction(n)&&!n.parameters.length,'print callback'),note=HOST+'IntersectionObserver reports an element when it comes within the root margin of the screen. fst-previews-run runs this code. ';
  const f=guarded(t,source,node,'photographs',{page:flag(b.page),"typeof IntersectionObserver === 'undefined'":flag(b.unsupported),'source.parentElement':flag(b.parent)},'root prepare sources dropAll observer each observe print',D.photographs,
    note+'prepareImages is proved in proofs/hostLogic.mjs. The loop is one generic preview.',{holes:tests(seen),step(key,g,n,pc){if(key==='each')return iteration(g,n,pc,b.source,'preview');}});
  t.prove('The images are prepared exactly when the page has its content',eq(did(f,'prepare'),b.page));
  t.prove('Without the observer all previews go at once and nothing waits, and with it every preview with a parent is watched and printing is observed',
    and(eq(did(f,'dropAll'),b.unsupported),every(f,'observer each print',not(b.unsupported)),eq(did(f,'observe'),and(not(b.unsupported),b.source,b.parent))));
  const g=guarded(t,source,seen,'photographs.seen',{'entry.isIntersecting':flag(b.visible)},'entries unobserve drop',D.seen,note+'The loop is one generic entry.',{step(key,h,n,pc){if(key==='entries')return iteration(h,n,pc,b.entry,'entry');}});
  t.prove('A preview goes and is no longer watched exactly when its picture comes near the screen',every(g,'unobserve drop',and(b.entry,b.visible)));
  const p=guarded(t,source,print,'photographs.print',{},'stop drop2',D.print,note);
  t.prove('Printing stops the observer and drops all previews',every(p,'stop drop2','true'));
  const [drop,last]=arrows(node).filter(n=>n.parameters[0]?.name.getText()==='source');
  for(const [n,name] of [[drop,'photographs.drop'],[last,'photographs.dropForPrint']]){
    assert.equal(n.body.getText(),'source.remove()');
    source.account(t,n,name,'shape',{notes:'Removes the preview that it is given. fst-previews-run executes it.'});
  }
  const margin=one(source.tree(MAIN),n=>ts.isCallExpression(n)&&n.expression.getText()==='photographs','margin of the plain page').arguments[0],round=margin.whenFalse.arguments[0];
  const height=t.real('windowHeight'),saver=t.bool('dataSaver'),chosen=t.int('roundedMargin'),raw=t.real('rawMargin',formula(round,{innerHeight:real(height)}));
  t.assume(op('>',height,'0.0'),le(op('to_real',chosen),op('+',raw,'(/ 1.0 2.0)')),lt(op('+',raw,'(/ 1.0 2.0)'),op('+',op('to_real',chosen),'1.0')));
  const used=t.int('usedMargin',predicateChoice(margin,{dataSaver:flag(saver)},num(0),num(chosen)));
  t.prove('The entry page loads pictures at most 480 pixels ahead, never a negative distance, and not ahead at all with data saving',and(between(used,'0','480'),implies(saver,eq(used,'0')),implies(and(not(saver),ge(height,'2.0')),gt(used,'0'))));
  return t;
}
const predicateChoice=(n,env,yes,no)=>{
  assert(ts.isConditionalExpression(n));
  return ite(predicate(n.condition,env),n.whenTrue.getText()==='0'?yes.code:'(- 1)',no.code);
};
export function previewRun(source){
  const t=new Theory('fst-previews-run','The previews on a page'),R={};
  const build=({margin,observer=true,content=true}={})=>{
    const w=page({observer}),{el}=w,picture=(id,previews)=>el('picture',{id},...Array.from({length:previews},(_,i)=>el('source',{id:id+'-'+i,'data-preview':''})),el('source',{id:id+'-avif'}),el('img',{}));
    const pictures=[picture('a',1),picture('b',1),picture('c',2),picture('d',0)];
    const main=el('main',content?{id:'page'}:{},...pictures);w.set(main);
    const r=attempt(()=>{const m=plainPage(source,w);return margin===undefined?m.photographs():m.photographs(margin);});
    const left=()=>w.document.querySelectorAll('source[data-preview]').map(n=>n.id),every=()=>w.document.querySelectorAll('source').map(n=>n.id);
    return {w,main,pictures,left,every,failure:r?.error??null,observer:w.observers[0]};
  };
  const start=build(),wide=build({margin:0}),far=build({margin:480}),none=build({observer:false}),empty=build({content:false});
  const id=x=>x[1]?.id,show=(p,list)=>attempt(()=>p.observer.run(list.map(([i,on])=>({target:p.pictures[i],isIntersecting:on}))));
  R.prepared=[start,none].every(p=>p.w.of('prepareImages').length===1&&p.w.of('prepareImages')[0][1]===p.main&&p.w.of('prepareImages')[0].length===2)&&empty.w.of('prepareImages').length===0&&!empty.failure;
  R.watched=same(start.w.of('observe').map(id),['a','b','c','c'])&&start.w.of('observe').every(x=>x.length===2)&&start.w.observers.length===1&&start.left().length===4;
  R.margins=same([start,wide,far].map(p=>p.observer?.options),[{rootMargin:'390px 0px'},{rootMargin:'0px 0px'},{rootMargin:'480px 0px'}]);
  const steps=[];
  show(start,[[0,false],[1,false]]);steps.push(start.left().join(' '));
  show(start,[[0,false],[1,true],[3,true]]);steps.push(start.left().join(' '));
  show(start,[[2,true]]);steps.push(start.left().join(' '));
  R.near=same(steps,['a-0 b-0 c-0 c-1','a-0 c-0 c-1','a-0 c-1'])&&same(start.w.of('unobserve').map(id),['b','d','c'])&&same(start.every(),['a-0','a-avif','b-avif','c-1','c-avif','d-avif']);
  start.w.fire('beforeprint',start.w.window);
  R.print=start.left().length===0&&!start.observer.live&&start.w.of('disconnect').length===1&&start.every().length===4;
  start.w.fire('beforeprint',start.w.window);
  R.once=start.w.of('disconnect').length===1&&same(start.w.of('listen').map(x=>[x[1],x[2],x[3].once]),[['window','beforeprint',true]]);
  R.without=none.left().length===0&&none.every().length===4&&none.w.of('listen').length===0&&none.w.observers.length===0&&!none.failure;
  t.prove('The images of the page content are prepared once, and a page without content is left alone',flagged(t,'prepared',R.prepared));
  t.prove('Every element with a preview is watched, and all previews stay until their picture comes near',flagged(t,'watched',R.watched));
  t.prove('The given distance is used above and below the screen and never beside it, and 390 pixels without one',flagged(t,'margins',R.margins));
  t.prove('A picture near the screen loses its first preview and nothing else, and others keep theirs',flagged(t,'near',R.near));
  t.prove('Before printing every preview goes, once, and the observer stops',and(flagged(t,'printed',R.print),flagged(t,'printedOnce',R.once)));
  t.prove('A browser without the observer shows the real pictures at once',flagged(t,'without',R.without));
  const previews=t.int('previewsOfOnePicture');t.assume(between(previews,'0','2'));
  t.goal('A second preview in the same picture stays after the picture is near',and(eq(previews,'2'),flagged(t,'secondStays',steps.at(-1)?.includes('c-1'))),'sat','boundary');
  return t;
}

export function inputClaims(source){
  const t=new Theory('fst-input','Waiting that ends at the first input');
  const make=()=>{const w=page(),c=attempt(()=>realm(source,w.globals).load(PLACE).own.untilInput());return {w,c};},first=make(),types=['pointerdown','wheel','keydown','touchstart'];
  t.prove('A pointer press, a wheel turn, a key and a touch are observed, each once, without delaying the page and under one signal',
    flagged(t,'fourTypes',same(first.w.log,types.map(type=>['listen','window',type,{capture:false,once:true,passive:true,signal:true}]))&&first.w.window.listeners.every(l=>l.o.signal===first.c.signal)));
  t.prove('Any one of these inputs ends the waiting for all, and nothing else does',flagged(t,'anyInput',types.every(type=>{const p=make(),before=p.c.signal?.aborted;p.w.fire('scroll',p.w.window);p.w.fire('click',p.w.body);const still=p.c.signal?.aborted;p.w.fire(type,p.w.body);return before===false&&still===false&&p.c.signal.aborted;})));
  return t;
}

const PLAIN_PAGE='html.browse:not([data-exterior])';
export function linkKeepClaims(source){
  const t=new Theory('fst-link-keep','The link that a visitor follows by keyboard'),tree=source.tree(PLACE),node=fn(tree,'keepPageLink');
  const b=booleans(t,'ctrlKey metaKey altKey shiftKey download browsing entering ring earlier'),button=t.int('button'),target=t.int('linkTarget'),addressView=t.int('addressView'),active=t.int('activeElement'),detail=t.int('clickDetail'),place=t.int('placeInList');
  t.assume(ge(button,'0'),between(target,'0','2'),between(addressView,'0','2'),between(active,'0','2'),ge(detail,'0'),ge(place,'(- 1)'));
  const keyboard=local(node,'keyboard').initializer,index=local(node,'index').initializer;
  const env={'event.button':num(button),...Object.fromEntries(['ctrlKey','metaKey','altKey','shiftKey'].map(k=>['event.'+k,flag(b[k])])),'link.target':num(target),"'_self'":num(1),"link.hasAttribute('download')":flag(b.download),
    [`document.documentElement.matches('${PLAIN_PAGE}')`]:flag(b.browsing),entering:flag(b.entering),"page.searchParams.get('view')":num(addressView),"'read'":num(1),link:num(1),'document.activeElement':num(active),'event.detail':num(detail),
    "link.matches(':focus-visible')":flag(b.ring),'links().indexOf(link)':num(place),'-1':num('(- 1)'),'savedReading(location.href)':flag(b.earlier),keyboard:flag('false'),index:num('0')};
  const f=guarded(t,source,node,'keepPageLink',env,'page setView replace keyboard index save forget',D.keepLink,HOST+'savedReading, saveReading and replaceLocation are proved in proofs/history.mjs. fst-link-run runs them with this function.',{holes:[keyboard,index],step(key,g,_,pc){
    if(key==='keyboard')g.set('keyboard',flag(g.test(keyboard)),pc);
    if(key==='index')g.set('index',g.read(index),pc);
  }});
  const plain=and(eq(button,'0'),not(or(b.ctrlKey,b.metaKey,b.altKey,b.shiftKey)),le(target,'1'),not(b.download),b.browsing),keys=and(eq(active,'1'),or(eq(detail,'0'),b.ring));
  const input=fn(tree,'untilInput'),another=t.bool('anotherType'),g=guarded(t,source,input,'untilInput',{},'controller stop types listen out',D.input,HOST+'The loop is one generic input type. fst-input runs all of them.',{step(key,h,n,pc){if(key==='types')return iteration(h,n,pc,another,'input type');}});
  t.prove('Every input type is observed before the controller is returned',and(eq(did(g,'listen'),another),eq(did(g,'out'),'true')));
  source.account(t,local(input,'stop').initializer,'untilInput.stop','shape',{notes:'Aborts the controller of its own call. fst-input executes it.'});
  t.prove('The handler acts exactly for a plain primary click that opens in the same tab, on a standard page that is not the exterior view',eq(did(f,'keyboard'),plain));
  t.prove('The address gets the reading view exactly when the visitor enters the station from another address',every(f,'setView replace',and(plain,b.entering,ne(addressView,'1'))));
  t.prove('The place of the link is saved exactly when the keyboard follows a listed link of the page',eq(did(f,'save'),and(plain,keys,ge(place,'0'))));
  t.prove('Every other plain click forgets an older saved link of this address, and nothing is written when there is none',eq(did(f,'forget'),and(plain,not(and(keys,ge(place,'0'))),b.earlier)));
  return t;
}
export function linkResumeClaims(source){
  const t=new Theory('fst-link-resume','Back to the link that the visitor followed','QF_LIRA'),tree=source.tree(PLACE),node=fn(tree,'resumePageLink'),resume=local(node,'resume').initializer,frame=one(resume.body,ts.isArrowFunction,'frame of the saved link');
  const b=booleans(t,'saved back complete touched sameAddress found sameSource nothingFocused'),boxes=t.int('boxes'),[top,height,screen]=['savedTop','linkHeight','windowHeight'].map(n=>t.real(n));
  t.assume(ge(boxes,'0'),ge(height,'0.0'),gt(screen,'0.0'));
  const truth=x=>num(ite(x,'1','0'));
  const f=guarded(t,source,node,'resumePageLink',{place:flag(b.saved),"(performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type":truth(b.back),"'back_forward'":num(1),'document.readyState':truth(b.complete),"'complete'":num(1)},
    'place controller resume now later',D.resumeLink,HOST+'savedReading is proved in proofs/history.mjs. ',{holes:tests(frame)});
  t.prove('The page waits for its link exactly after Back or Forward to an entry with a saved link',every(f,'controller resume',and(b.saved,b.back)));
  t.prove('The link is resumed at once on a complete page and at the show event otherwise, never both',and(eq(did(f,'now'),and(b.saved,b.back,b.complete)),eq(did(f,'later'),and(b.saved,b.back,not(b.complete)))));
  source.account(t,resume,'resumePageLink.resume','body',{notes:'Asks for one animation frame for its callback in every case and returns its number, which nobody uses. fst-link-run executes it.'});
  const g=guarded(t,source,frame,'resumePageLink.frame',{'controller.signal.aborted':flag(b.touched),'location.href':truth(b.sameAddress),'place.url':num(1),link:flag(b.found),'address(link)':truth(b.sameSource),'place.source':num(1),
    'document.activeElement':truth(b.nothingFocused),'document.body':num(1),'link.getClientRects().length':num(boxes),'place.top':real(top),'rect.height':real(height),innerHeight:real(screen)},'once find box scroll focus',D.linkFrame,HOST+'Heights are exact numbers. An element with a box is visible to the focus. ');
  const valid=and(not(b.touched),b.sameAddress,b.found,b.sameSource,b.nothingFocused,gt(boxes,'0'));
  t.prove('The focus moves exactly when no input came, nothing has the focus, and the visible link at the saved place of the saved address still has its address',eq(did(g,'focus'),valid));
  t.prove('The page scrolls exactly when that link also fits on the screen at its old height',eq(did(g,'scroll'),and(valid,ge(top,'0.0'),le(op('+',top,height),screen))));
  t.prove('The waiting ends in the first frame without an input',eq(did(g,'once'),not(b.touched)));
  source.account(t,local(tree,'links').initializer,'links','body',{notes:HOST+'It has no input. The list is the links of the page content and of the story entry in document order; fst-link-run runs it on a page with both and with other links.'});
  source.review('The links of the page',[local(tree,'links')],D.links);
  source.account(t,local(tree,'address').initializer,'address','body',{notes:HOST+'href is the full address of the link. The first question mark before the hash starts the query. A link without a query of its own, and without this text in its hash, gets back the address that it had before src/content/reader.js added the query. A link that is written with ?view=read is saved like the same link without it. fst-link-run and fst-back run it.'});
  source.review('The address of a link without the added reading view',[local(tree,'address')],D.address);
  return t;
}

const reading=(source,w)=>{const r=realm(source,w.globals);return {place:r.load(PLACE),history:r.load('src/app/routes/history.ts')};};
const HERE='https://station.test/portfolio/?view=read',full=href=>new URL(href,HERE).href;
function linkPage(options={}){
  const w=page({address:HERE,html:{class:'browse'},...options}),{el}=w;
  const links=['/portfolio/a/','/portfolio/b/','/portfolio/c/?view=3d'].map((href,i)=>el('a',{href,id:'l'+i,...options.links?.[i]})),nav=el('a',{href:'/about/',id:'n'}),story=el('a',{href:'/',id:'s'}),bare=el('a',{id:'x'});
  w.set(el('nav',{id:'pagenav'},nav),el('div',{class:'story-entry'},story),el('main',{id:'page'},bare,...links));
  const at=new Map([[story,{top:40,height:20}],[links[0],{top:300,height:24}],[links[1],{top:1500,height:24}],[links[2],{top:2000,height:900}],[nav,{top:0,height:20}]]);
  w.at=n=>at.get(n)??{top:0,height:0};
  return {w,links,nav,story};
}
export function linkRun(source){
  const t=new Theory('fst-link-run','Saved links with the history of the browser'),R={kept:true,forgot:true,entered:true,ignored:true,quiet:true},runs=[];
  const note=(k,ok)=>{if(!ok)R[k]=false;};
  const click=(change,{pick=1,active='same',detail=0,ring=false,entering=false,address=HERE,html={class:'browse'},old=null,attrs={}}={})=>{
    const p=linkPage({address,html,state:{own:1,...(old&&{arcadiaReader:old})},links:{[pick]:attrs}}),{w}=p,link=pick==='nav'?p.nav:pick==='story'?p.story:p.links[pick];
    w.active=active==='same'?link:active==='other'?p.links[0]:w.body;w.ring=ring;w.scroll=1200;
    const m=attempt(()=>reading(source,w)),r=attempt(()=>m.place.keepPageLink({button:0,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,detail,...change},link,entering));
    note('quiet',!r?.error&&!m?.error);runs.push(1);
    return {w,link,state:w.history.state,writes:w.of('replaceState')};
  };
  const older={url:HERE,link:0,top:5,source:'/old/'},order=['s','l0','l1','l2'];
  for(const [pick,detail,ring,old] of cases(['story',0,1,2],[0,1],[false,true],[null,older])){
    const r=click({},{pick,detail,ring,old}),keys=detail===0||ring;
    if(keys)note('kept',r.writes.length===1&&same(r.state,{own:1,arcadiaReader:{url:HERE,link:order.indexOf(r.link.id),top:r.w.at(r.link).top-1200,source:full(r.link.attrs.href)}})&&r.writes[0].length===4&&r.writes[0][2]===''&&r.writes[0][3]===undefined);
    else note('forgot',r.writes.length===+!!old&&same(r.state,{own:1}));
  }
  for(const [pick,active,old] of [['nav','same',older],['nav','same',null],[1,'other',older],[1,'none',older],[1,'other',{...older,url:'https://station.test/other/'}]]){
    const r=click({},{pick,active,old}),mine=old?.url===HERE;
    note('forgot',r.writes.length===+mine&&same(r.state,mine||!old?{own:1}:{own:1,arcadiaReader:old}));
  }
  for(const [change,extra] of [[{button:1},{}],[{ctrlKey:true},{}],[{metaKey:true},{}],[{altKey:true},{}],[{shiftKey:true},{}],[{},{attrs:{target:'_blank'}}],[{},{attrs:{download:''}}],[{},{html:{class:'station'}}],[{},{html:{}}],[{},{html:{class:'browse','data-exterior':''}}]])for(const entering of [false,true]){
    const r=click(change,{...extra,entering,old:older,address:'https://station.test/portfolio/'});
    note('ignored',r.w.log.length===0&&r.w.url.href==='https://station.test/portfolio/');
  }
  note('kept',click({},{attrs:{target:'_self'}}).writes.length===1);
  for(const [address,want] of [['https://station.test/portfolio/',HERE],[HERE,HERE],['https://station.test/portfolio/?view=orbit&a=1#x','https://station.test/portfolio/?view=read&a=1#x']]){
    const r=click({},{pick:2,entering:true,address}),moved=address!==want;
    note('entered',r.w.url.href===want&&r.writes.length===1+moved&&(!moved||(r.writes[0][3]===want&&same(r.writes[0][1],{own:1})))&&r.state.arcadiaReader?.url===want);
    const mouse=click({},{pick:2,entering:true,address,active:'none',detail:1});
    note('entered',mouse.w.url.href===want&&mouse.writes.length===+moved&&click({},{pick:1,address,active:'none',detail:1}).w.url.href===address);
  }
  t.prove('A link that the keyboard follows is saved with the address of the page, its place among the links of the content, its height on the screen and its full address without the reading view, beside the other state of the entry',flagged(t,'kept',R.kept));
  t.prove('A pointer, a link outside the content and a link without the focus save nothing and forget an older link of this address only',flagged(t,'forgot',R.forgot));
  t.prove('Before the visitor enters the station the address of the page says read, with its other parts kept, and the saved link has this new address',flagged(t,'entered',R.entered));
  t.prove('A click for another tab or window, a download and any other view of the site change nothing',flagged(t,'ignored',R.ignored));
  const forms=['/portfolio/b/','/portfolio/b/#part','/portfolio/c/','/portfolio/?view=3d&model=b','/portfolio/?view=3d&model=c','/','https://other.test/portfolio/b/'],{w:site}=linkPage(),address=attempt(()=>reading(source,site).place.own.address);
  const told=forms.map(href=>{const a=site.el('a',{href}),first=attempt(()=>address(a));if(!a.search)a.search='?view=read';return [full(href),first,attempt(()=>address(a))];});
  const written=['/portfolio/b/?view=read','/portfolio/b/?view=read#part'].map(href=>attempt(()=>address(site.el('a',{href}))));
  t.prove('A link that is not written with the reading view is saved with its full address, the same before and after a click adds the reading view, and different links of this kind keep different addresses. One that is written with it is saved like the same link without it',
    flagged(t,'sameAddress',told.every(([want,first,later])=>first===want&&later===want)&&new Set(told.map(x=>x[1])).size===forms.length&&same(written,[full('/portfolio/b/'),full('/portfolio/b/#part')])));
  const saved={url:HERE,link:2,top:300,source:'https://station.test/portfolio/b/'};
  const resume=({place=saved,navigation='back_forward',ready='complete',before=()=>{},between=()=>{},focus='none',address=HERE,links={},gone=false,height=800}={})=>{
    const p=linkPage({address,state:place?{arcadiaReader:place}:null,navigation,ready,links,height}),{w}=p;
    if(focus!=='none')w.active=p.links[0];
    w.hidden=()=>gone;w.scroll=100;
    const r=attempt(()=>reading(source,w).place.resumePageLink());
    const early=[w.frames.length,w.of('focus','scrollBy').length,w.of('listen').length];
    before(w);
    if(ready!=='complete'){w.ready='complete';w.fire('pageshow',w.window,{persisted:false});w.fire('pageshow',w.window,{persisted:false});}
    const frames=w.frames.length;
    between(w);w.frame();w.frame();
    note('quiet',!r?.error);
    return {...p,early,frames,moves:w.of('focus','scrollBy').map(x=>x[0]==='focus'?['focus',x[1].id,x.length]:x),scroll:w.scroll};
  };
  const done=r=>same(r.moves,[['scrollBy',{top:1100,behavior:'instant'}],['focus','l1',2]])&&r.scroll===1200&&r.frames===1,idle=r=>r.moves.length===0;
  t.prove('Back puts the focus on the saved link at its old height, once, in the first frame after the page is complete, and not before',flagged(t,'resumed',['complete','interactive','loading'].every(ready=>{const r=resume({ready});return done(r)&&r.early[1]===0&&r.early[0]===+(ready==='complete');})));
  t.prove('Nothing waits or moves on a new visit, a reload or an entry without a valid saved link',flagged(t,'otherVisits',[{navigation:'navigate'},{navigation:'reload'},{navigation:null},{place:null},{place:{...saved,url:'https://station.test/portfolio/'}},{place:{...saved,link:1.5}},{place:{...saved,top:null}}].every(x=>{const r=resume(x);return idle(r)&&r.early[0]===0&&r.early[2]===0&&r.frames===0;})));
  const inputs=['pointerdown','wheel','keydown','touchstart'];
  t.prove('Any input before that frame stops it for good, before or after the page is complete',flagged(t,'inputStops',inputs.every(type=>['complete','loading'].every(ready=>idle(resume({ready,before:w=>w.fire(type,w.body)}))&&idle(resume({ready,between:w=>w.fire(type,w.body)}))))));
  t.prove('The page stays as it is when something has the focus, the address changed, the link is hidden, missing or another one',flagged(t,'otherPage',[{focus:'other'},{between:w=>{w.url.href='https://station.test/about/';}},{gone:true},{place:{...saved,link:9}},{place:{...saved,link:-1}},{links:{1:{href:'/portfolio/new/'}}},{links:{1:{href:'/portfolio/b/?view=3d'}}},{place:{...saved,link:1}}].every(x=>idle(resume(x)))));
  const focused=r=>same(r.moves,[['focus','l1',2]]);
  t.prove('A link that does not fit at its old height gets the focus without this scroll, and one that just fits is scrolled',
    flagged(t,'fits',focused(resume({place:{...saved,top:-1}}))&&focused(resume({place:{...saved,top:777}}))&&[0,776].every(top=>resume({place:{...saved,top}}).scroll===1500-top)));
  t.prove('No saved link and no history makes this code throw',flagged(t,'quiet',R.quiet));
  t.facts={clicks:runs.length};
  return t;
}

function follower(source,make){
  const visit=(state,navigation)=>{
    const p=make({state,navigation}),{w}=p,site=attempt(()=>realm(source,w.globals,{[IMAGES]:{},[TOOLS]:{}}).load(READER));
    w.scroll=1200;
    return {...p,start:attempt(()=>site.navigation())};
  };
  const press=(p,link,data={})=>{p.w.active=link;return attempt(()=>p.w.fire(data.button===1?'auxclick':'click',link,data));};
  const back=(p,at)=>{const q=visit(p.w.history.state,'back_forward');q.w.scroll=0;q.w.frame();return {focus:q.w.active===q.links[at],top:q.w.place(q.links[at]).top};};
  const run=(first,at)=>{
    const p=visit(null,'navigate'),link=p.links[at];
    if(first==='middle')press(p,link,{button:1});
    else if(first==='mouse then page cache')press(p,link,{detail:1});
    else if(first!=='none')press(p,link,{[first]:true});
    const height=p.w.place(link).top,before=link.attrs.href;
    press(p,link);
    return {first,before,after:link.attrs.href,saved:p.w.history.state?.arcadiaReader,height,...back(p,at)};
  };
  return {visit,press,run};
}
export function backRun(source){
  const t=new Theory('fst-back','Back after a click that changed the address of the link'),FIRST=['none','ctrlKey','shiftKey','metaKey','altKey','middle','mouse then page cache'];
  const {visit,press,run}=follower(source,linkPage),rows=FIRST.map(first=>run(first,1)),[clean]=rows,LINK=full('/portfolio/b/');
  t.prove('A click saves the address of the link without the reading view, which the click then adds to the link',flagged(t,'originalSaved',rows.every(r=>r.saved?.source===LINK&&r.after===LINK+'?view=read')));
  t.prove('When Back loads the page again, the focus returns to the link that the keyboard followed, at its old height',flagged(t,'found',clean.focus&&clean.top===clean.height));
  const cached=visit(null,'navigate');press(cached,cached.links[1]);cached.w.log.length=0;const frames=cached.w.frames.length;
  cached.w.fire('pagehide',cached.w.window,{persisted:true});cached.w.fire('pageshow',cached.w.window,{persisted:true});cached.w.frame();
  t.prove('When the browser shows its stored copy of the page, this code moves neither the focus nor the page, so both stay where the visitor left them',flagged(t,'pageCache',frames===0&&cached.w.log.length===0&&cached.w.active===cached.links[1]&&cached.w.scroll===1200));
  const which=t.int('earlierClick');t.assume(between(which,'0',String(FIRST.length-1)));
  const found=t.bool('linkFoundAfterBack',table(rows.map(r=>String(!!r.focus&&r.top===r.height)),which,'false'));
  t.prove('Back finds the link at its old height also after an earlier click opened it in another tab or window and changed its address',
    and(found,flagged(t,'changedBefore',clean.before==='/portfolio/b/'&&rows.slice(1).every(r=>r.before===LINK+'?view=read'))));
  const calm=[{local:()=>new Store({'arcadia:view':'read'})},{session:()=>new Store({'arcadia:view':'read'})},{address:'https://station.test/portfolio/'}].map(({local,session,...more})=>
    follower(source,o=>linkPage({...o,...more,...(local&&{local:local()}),...(session&&{session:session()})}))),query=follower(source,o=>linkPage({...o,links:{1:{href:'/portfolio/?view=3d&model=b'}}}));
  t.prove('With a stored choice, and on an address without the reading view, no click changes the address of a link and Back finds it after every kind of earlier click',
    flagged(t,'calm',calm.every(f=>FIRST.every(first=>{const r=f.run(first,1);return r.after==='/portfolio/b/'&&r.focus&&r.top===r.height;}))));
  t.prove('Back finds a link with a query of its own after every kind of earlier click',flagged(t,'ownQuery',FIRST.every(first=>{const r=query.run(first,1);return r.saved?.source===full('/portfolio/?view=3d&model=b')&&r.focus;})));
  t.facts={rows:rows.map(({first,before,saved,focus})=>[first,before,saved?.source??null,!!focus])};
  return t;
}

export function passageKeepClaims(source){
  const t=new Theory('fst-passage-keep','Keeping the passage at the reading line','QF_LIRA'),tree=source.tree(PLACE),node=fn(tree,'keepPassage');
  const b=booleans(t,'pane article refused'),count=t.int('photoCount'),open=t.int('openPhoto'),scroll=t.real('paneScroll'),index=t.int('blockAtLine');
  t.assume(ge(count,'0'),between(open,'(- 1)',op('-',count,'1')),ge(scroll,'0.0'),ge(index,'(- 1)'));
  const photo=local(node,'photo').initializer,start=local(node,'start').initializer,finder=photo.whenTrue;
  const env={pane:flag(b.pane),article:flag(b.article),'photos.length':num(count),[finder.getText()]:num(open),undefined:num('(- 2)'),'pane.scrollTop':real(scroll),index:num(index),photo:num('(- 2)'),start:flag('false')};
  const f=guarded(t,source,node,'keepPassage',env,'pane article photos photo start blocks line index box offset save',D.keep,HOST+'The callbacks and the offset are proved in fst-passage. fst-passage-run runs the function. The function does not compare the shown article with the address; fst-passage-use states who calls it, and the boundary goal of fst-passage-run states the case where they differ. ',{holes:[photo,start,arrows(node).at(-1),local(node,'offset').initializer],step(key,g,n,pc){
    if(key==='photo')g.set('photo',g.read(photo),pc);
    if(key==='start')g.set('start',flag(g.test(start)),pc);
    if(key==='save')return g.mayThrow(n,pc,b.refused,'refused storage');
  }});
  const shown=and(b.pane,b.article),top=lt(scroll,'36.0');
  t.prove('A passage is saved exactly when an open reader shows an article with a block at or below the line and is not just at its start without a photo switch',eq(did(f,'save'),and(shown,not(and(top,eq(count,'0'))),ge(index,'0'))));
  t.prove('A storage that refuses the passage does not disturb the caller',and(not(f.result.fail),eq(f.result.done,'true')));
  source.account(t,arrows(photo)[0],'keepPassage.openPhoto','body',{notes:'Gives the open state of one photo unchanged. fst-passage-run executes it.'});
  assert.equal(arrows(photo)[0].body.getText(),'node.open');
  source.account(t,local(tree,'views').initializer,'views','body',{notes:HOST+'The list is the photo views of the shelf switch of the article in document order. The element is opaque. fst-passage-run runs it.'});
  source.review('The photo views of an article',[local(tree,'views')],D.views);
  return t;
}
export function passageResumeClaims(source){
  const t=new Theory('fst-passage-resume','Using a saved passage once'),tree=source.tree(PLACE),node=fn(tree,'resumePassage');
  const b=booleans(t,'broken refused saved samePath timed wholeIndex finiteIndex finiteOffset article wholePhoto start item stopped station'),now=t.int('now'),at=t.int('savedAt'),photo=t.int('savedPhoto'),count=t.int('photoCount'),move=t.int('distance');
  t.assume(ge(count,'0'),implies(b.wholeIndex,b.finiteIndex));
  const clock=one(node,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.GreaterThanToken&&n.getText().includes('saved.at'),'age of the passage'),old=predicate(clock,{'Date.now()':num(now),'saved.at':num(at)});
  const resume=local(node,'resume').initializer,[mark]=arrows(node).filter(n=>n.parameters.length===2);
  const env={saved:flag(b.saved),'saved.path':num(ite(b.samePath,'1','0')),'location.pathname':num(1),[clock.getText()]:flag(and(b.timed,old)),'Number.isInteger(saved.index)':flag(b.wholeIndex),'Number.isFinite(saved.index)':flag(b.finiteIndex),'Number.isFinite(saved.offset)':flag(b.finiteOffset),
    article:flag(b.article),'Number.isInteger(saved.photo)':flag(b.wholePhoto),'saved.photo':num(photo),'-1':num('(- 1)'),'photos.length':num(count),'saved.start':flag(b.start),item:flag(b.item)};
  const f=guarded(t,source,node,'resumePassage',env,'declare parse remove article photos photo item controller signal resume now frame show fonts limit',D.resume,HOST+'A saved time that is no number compares as not too old. fst-passage-run runs the function. ',{holes:[...tests(resume),local(resume,'move').initializer],step(key,g,n,pc){
    if(key==='parse')return g.mayThrow(n,pc,b.broken,'broken text');
    if(key==='remove')return g.mayThrow(n,pc,b.refused,'refused removal');
  }});
  const read=and(not(b.broken),not(b.refused)),fresh=or(not(b.timed),le(op('-',now,at),'60000')),valid=and(read,b.saved,b.samePath,fresh,b.wholeIndex,b.finiteOffset,b.article);
  t.prove('A passage that can be read is removed before it is used',eq(did(f,'remove'),not(b.broken)));
  t.prove('A passage is used only for the same path, at most 60 seconds after it was saved, with a whole index and a finite offset',eq(did(f,'photos'),valid));
  t.prove('The photo of the switch is restored exactly for a whole number that names a photo or none',eq(did(f,'photo'),and(valid,b.wholePhoto,between(photo,'(- 1)',op('-',count,'1')))));
  t.prove('The page moves now, in the next frame, when it is shown and when its fonts are ready, all or none, and only for a block of the article below its start',every(f,'controller now frame show fonts limit',and(valid,not(b.start),b.item)));
  t.prove('A broken text, a refused storage or an old passage makes nothing fail',and(not(f.result.fail),eq(f.result.done,'true')));
  const g=guarded(t,source,resume,'resumePassage.resume',{'signal.aborted':flag(b.stopped),"document.documentElement.classList.contains('station')":flag(b.station),'Math.abs(move)':num(ite(lt(move,'0'),op('-',move),move))},'box move scroll',D.move,HOST+'The distance is proved in fst-passage for real numbers. ',{holes:[local(resume,'move').initializer]});
  t.prove('A stopped passage and the station view move nothing',implies(or(b.stopped,b.station),not(did(g,'scroll'))));
  assert(mark);
  const nodeIndex=t.int('photoPlace'),opened=t.bool('photoOpens',predicate(mark.body.statements[0].expression.right,{index:num(nodeIndex),'saved.photo':num(photo)}));
  t.prove('Restoring opens exactly the saved photo and closes the others',eq(opened,eq(nodeIndex,photo)));
  source.account(t,mark,'resumePassage.photo','body',{notes:'The assigned state is translated for every photo and every saved number.'});
  const later=arrows(node).filter(n=>n!==resume&&n!==mark);
  const names=['resumePassage.show','resumePassage.limit'];
  assert.deepEqual(later.map(n=>n.body.getText()),['requestAnimationFrame(resume)','controller.abort()']);
  later.forEach((n,i)=>source.account(t,n,names[i],'shape',{notes:'One call with a fixed argument. fst-passage-run executes it.'}));
  return t;
}

export function passageGeometry(source){
  const t=new Theory('fst-passage','The same point of the text at the reading line, in exact numbers','QF_NRA'),tree=source.tree(PLACE),keep=fn(tree,'keepPassage'),resume=local(fn(tree,'resumePassage'),'resume').initializer;
  const [top,height,line,top2,height2,line2]=['keptTop','keptHeight','keptLine','newTop','newHeight','newLine'].map(n=>t.real(n));
  t.assume(ge(height,'0.0'),ge(height2,'0.0'));
  const pick=arrows(keep).at(-1),chosen=t.bool('chosenBlock',predicate(pick.body,{'item.getBoundingClientRect().bottom':real(op('+',top,height)),y:real(line)}));
  const shape=local(keep,'offset').initializer,ratio=one(shape,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.SlashToken,'share of the block'),divisor=t.real('divisor'),quotient=t.real('quotient'),boxes={y:real(line),top:real(top),height:real(height)};
  t.assume(eq(divisor,formula(ratio.right,boxes)),eq(op('*',quotient,divisor),formula(ratio.left,boxes)));
  const offset=t.real('offset',formula(shape,{...boxes,[ratio.getText()]:real(quotient)}));
  const moveOf=at=>formula(local(resume,'move').initializer,{top:real(at),height:real(height2),'saved.offset':real(offset),'line()':real(line2)});
  const inside=and(chosen,ge(line,top)),above=lt(line,top),share=op('*',offset,height2);
  t.prove('The chosen block ends at or below the line',eq(chosen,ge(op('+',top,height),line)));
  t.prove('The height that divides is at least one pixel, so the offset is always a number',ge(divisor,'1.0'));
  t.prove('A line inside the block gives an offset that is not negative and whose part of the divisor is at most the whole',implies(inside,and(ge(offset,'0.0'),le(op('*',offset,divisor),divisor))));
  t.prove('A line above the block gives its distance in pixels as a negative offset, and only then the offset is negative',and(implies(above,eq(offset,op('-',line,top))),implies(chosen,eq(lt(offset,'0.0'),above))));
  t.prove('The offset inside a block of at least one pixel is the share of its height above the line',implies(and(inside,ge(height,'1.0')),eq(op('*',offset,height),op('-',line,top))));
  const move=t.real('move',moveOf(top2)),after=t.real('topAfterScroll',op('-',top2,move));
  t.prove('The scroll puts the point with the same share of the new height on the new line',implies(inside,eq(op('+',after,share),line2)));
  t.prove('The scroll puts a block that was below the line at the same distance below the new line',implies(above,eq(op('-',after,line2),op('-',top,line))));
  t.prove('A second look after the scroll finds nothing to move',eq(moveOf(after),'0.0'));
  const guard=resume.body.statements.at(-1).expression,far=m=>formula(guard,{'Math.abs(move)':real(ite(lt(m,'0.0'),op('-',m),m))},'Bool');
  t.prove('The page scrolls exactly when it is more than one pixel away',eq(far(move),or(gt(move,'1.0'),lt(move,'(- 1.0)'))));
  t.cover('A block can have another height in the other view',and(inside,gt(height,'100.0'),gt(height2,op('*','2.0',height)),gt(offset,'0.0')));
  source.account(t,pick,'keepPassage.atLine','body',{notes:'The test of one block is translated for all boxes and lines. The quotient of the offset is the number whose product with the divisor is the dividend. Browser numbers are floating point; fst-passage-doubles runs the code with them. The first block that passes is the first in document order that ends at or below the line.'});
  return t;
}
export function edgeGeometry(source){
  const t=new Theory('fst-passage-edges','The passage at the ends of the page','QF_LRA'),resume=local(fn(source.tree(PLACE),'resumePassage'),'resume').initializer;
  const [scroll,limit,top,share,line,distance]=['scroll','scrollLimit','blockTop','shareInPixels','line','negativeOffset'].map(n=>t.real(n)),below=t.bool('belowTheLine');
  t.assume(between(scroll,'0.0',limit),lt(distance,'0.0'));
  const moveOf=(at,offset)=>op('-',op('+',at,offset),line),part=ite(below,distance,share),clamp=x=>ite(lt(x,'0.0'),'0.0',ite(gt(x,limit),limit,x));
  const read=formula(local(resume,'move').initializer,{top:real(top),'saved.offset':real(ite(below,distance,'0.0')),'saved.offset * height':real(share),'line()':real(line)});
  const move=t.real('move',read),stop=t.real('scrollAfter',clamp(op('+',scroll,move))),next=t.real('nextMove',moveOf(op('-',top,op('-',stop,scroll)),part));
  t.prove('The distance is the place of the point minus the line',eq(move,moveOf(top,part)));
  t.prove('At an end of the page the text stops as near as the page allows, and asking again moves nothing',eq(clamp(op('+',stop,next)),stop));
  t.prove('Away from the ends the point is on the line',implies(and(gt(stop,'0.0'),lt(stop,limit)),eq(next,'0.0')));
  return t;
}
export function lineClaims(source){
  const t=new Theory('fst-line','The reading line','QF_LIRA'),tree=source.tree(PLACE),node=local(tree,'line').initializer,resume=local(fn(tree,'resumePassage'),'resume').initializer;
  const inner=node.body.arguments[0],heights=['keptWindow','newWindow'].map(n=>t.real(n)),lines=['keptLine','newLine'].map(n=>t.int(n)),raw=heights.map(h=>formula(inner,{innerHeight:real(h)}));
  heights.forEach((h,i)=>{const r=op('to_real',lines[i]),up=op('+',raw[i],'(/ 1.0 2.0)');t.assume(gt(h,'0.0'),le(r,up),lt(up,op('+',r,'1.0')));});
  const ideal=h=>op('*','(/ 36.0 100.0)',h),off=i=>op('-',op('to_real',lines[i]),ideal(heights[i]));
  t.prove('The line is at 36 percent of the window, to the nearest pixel',and(...[0,1].map(i=>between(off(i),'(- (/ 1.0 2.0))','(/ 1.0 2.0)'))));
  const drift=t.real('rounding',op('-',off(1),off(0)));
  t.prove('Between two windows of any height the rounding moves the text by less than one pixel, so rounding alone never makes the page scroll',
    and(between(drift,'(- 1.0)','1.0'),ne(drift,'1.0'),ne(drift,'(- 1.0)'),not(predicate(resume.body.statements.at(-1).expression,{'Math.abs(move)':real(ite(lt(drift,'0.0'),op('-',drift),drift))}))));
  t.prove('One window has one line, so a page that did not change has the same line in both functions',implies(eq(heights[0],heights[1]),eq(lines[0],lines[1])));
  t.cover('The rounding can move the text by more than nine tenths of a pixel',gt(drift,'(/ 9.0 10.0)'));
  source.review('Rounding of the reading line',[node],D.line,[inner]);
  source.account(t,node,'line','body',{notes:'Math.round gives the nearest whole number and rounds a half up. The product is exact here; in floating point it differs by less than a millionth of a pixel. A zoomed browser gives fractional boxes but the same whole line in both functions.'});
  const w=page(),own=attempt(()=>reading(source,w).place.own),tall=Array.from({length:10000},(_,i)=>i+1);
  t.prove('The executed line is the nearest whole pixel to 36 percent for every whole window height up to 10000 pixels',flagged(t,'executed',tall.every(height=>{w.globals.innerHeight=height;return attempt(()=>own.line())===Math.floor((36*height+50)/100);})));
  return t;
}

const TEXT=['h1','p','h3','h2','li','p','pre','figure','table','tr','dt','dd','blockquote','h4','h5','span','ul'];
const COUNTED=new Set(['h1','p','h2','li','pre','figure','tr','dt','dd','blockquote','h4','h3']);
const passages=source=>({where='reader',heights,scroll=0,state={},address='https://station.test/blog/a/',session=new Store(),photos=null,height=800,ready='complete',now=1000,kind='article',gap=10,article=true,limit=Infinity}={})=>{
  const w=page({address,session,height,ready,now,html:{class:where==='page'?'browse':'station'}}),{el}=w,nodes=TEXT.map((tag,i)=>el(tag,{id:'b'+i}));
  const views=photos===null?[]:Array.from({length:3},(_,i)=>el('details',i===photos?{open:''}:{}));
  const root=el(kind==='list'?'section':'article',{class:kind==='list'?'post-list':'post'},...nodes,...(photos===null?[]:[el('div',{class:'shelf-switch'},...views),el('details',{open:''})]));
  const pane=el('div',{class:'reader-scroll'},...(article?[root]:[])),spare=el('p',{});
  if(where==='page')w.set(el('main',{id:'page'},spare,...(article?[root]:[])));
  else if(where==='first')w.set(el('section',{class:'first-article'},pane));
  else w.set(el('div',{id:'reader',class:where==='closed'?'':'open',...(where==='hidden'?{hidden:''}:{})},pane));
  pane.scrollTop=scroll;
  if(where==='page'){w.scroll=scroll;w.limit=limit;}
  const tops=[];nodes.reduce((y,_,i)=>{tops[i]=y;return y+heights[i]+gap;},where==='page'?120:60);
  w.at=n=>{const i=nodes.indexOf(n);return i<0?{top:0,height:0}:{top:tops[i]-(where==='page'?0:scroll),height:heights[i]};};
  w.hidden=()=>false;
  Object.assign(w,state);
  return {w,nodes,views,root,pane,session,run:name=>attempt(()=>reading(source,w).place[name]())};
};
const HEIGHTS=[[80,60,25,40,30,200,300,240,400,24,20,40,90,30,30,12,5],[44.5,130.25,45,40,64.75,420,310.5,150,380,31,20,85,200,30,30,12,5],[640,60,25,40,30,200,300,240,400,24,20,40,90,30,30,12,5]];
export function passageRun(source){
  const passagePage=passages(source),t=new Theory('fst-passage-run','Saved passages on a page'),R={},KEY='arcadia:passage',expected=TEXT.map((tag,i)=>COUNTED.has(tag)?i:-1).filter(i=>i>=0);
  const stored=s=>attempt(()=>JSON.parse(s.values[KEY]))??null;
  const keep=o=>{const p=passagePage({heights:HEIGHTS[0],...o}),r=p.run('keepPassage');return {...p,failure:r?.error??null,saved:s(p.session)};},s=x=>KEY in x.values?stored(x):null;
  let trips=0,edges=0,exact=true,ranges=true,listed=true;
  for(const [from,to] of [[0,1],[1,0],[0,0],[2,0],[0,2]])for(let scroll=40;scroll<1440;scroll+=36.75){
    const a=keep({heights:HEIGHTS[from],scroll}),v=a.saved;
    if(!v){exact=false;continue;}
    const picked=a.nodes[expected[v.index]],box=picked&&a.w.place(picked);
    listed&&=!!box&&box.top+box.height>=288&&expected.slice(0,v.index).every(i=>{const q=a.w.place(a.nodes[i]);return q.top+q.height<288;});
    ranges&&=v.offset<0?box.top>288&&Math.abs(v.offset-(288-box.top))<1e-9:v.offset<=1;
    const b=passagePage({where:'page',heights:HEIGHTS[to],session:new Store({[KEY]:JSON.stringify(v)}),scroll:7}),r=b.run('resumePassage');
    const q=b.w.place(b.nodes[expected[v.index]]),miss=v.offset<0?q.top+v.offset-288:q.top+v.offset*q.height-288;
    const top=b.w.scroll===0&&miss<0,place=b.w.scroll,moved=()=>b.w.of('scrollBy').length;
    edges+=+top;exact&&=!r?.error&&(top||Math.abs(miss)<1e-6)&&moved()===1&&b.w.of('scrollBy')[0][1].behavior==='instant';
    b.w.frame();b.w.queue.run();b.w.fire('pageshow',b.w.window);b.w.frame();
    exact&&=b.w.scroll===place&&(top||moved()===1);
    trips++;
  }
  t.prove('A passage of the reader comes back to the reading line of the page for blocks of the same and of other heights, or as near to it as the top of the page allows, and the later looks move nothing',flagged(t,'roundTrip',exact&&edges>0&&edges<trips/10));
  t.prove('The kept block is the first one that ends at or below the line, counted among headings, paragraphs, items, code, quotations, figures, terms and table rows, as the page counts them',flagged(t,'firstBlock',listed));
  t.prove('An offset is a share of the block or a distance above it, never anything else',flagged(t,'ranges',ranges));
  const one=keep({scroll:300,now:5000});
  t.prove('The saved record names the path, the time, the block, the offset and the start, once, under the key that the page reads',
    flagged(t,'record',same(Object.keys(one.saved??{}).sort(),['at','index','offset','path','start'])&&one.saved.path==='/blog/a/'&&one.saved.at===5000&&one.saved.start===false&&one.session.log.length===1));
  const nothing=[{where:'closed',scroll:300},{where:'hidden',scroll:300},{where:'page',scroll:300},{article:false,scroll:300},{scroll:0},{scroll:35.9},{scroll:9000}].map(o=>keep(o));
  t.prove('Nothing is kept without an open reader, without an article, at the start of a text or below its last block',flagged(t,'nothingKept',nothing.every(p=>p.session.log.length===0&&!p.failure)));
  t.prove('The first article of the station and a list of articles are kept like the reader, from 36 pixels on',flagged(t,'otherPanes',[{where:'first',scroll:300},{kind:'list',scroll:300},{scroll:36}].every(o=>keep(o).saved?.start===false)));
  const views=[-1,0,1,2].map(photos=>[keep({photos,scroll:300}).saved,keep({photos,scroll:0}).saved]);
  t.prove('The open photo of the switch is kept also at the start of the text, and the start is marked',flagged(t,'photoKept',views.every(([a,b],i)=>a?.photo===i-1&&a.start===false&&b?.photo===i-1&&b.start===true)&&!('photo' in (one.saved??{}))));
  R.refused=[['set'],['open']].every(f=>{const p=keep({scroll:300,session:new Store({},f)});return !p.failure;});
  t.prove('A full or closed storage loses the passage without an error',flagged(t,'refused',R.refused));
  const good={path:'/blog/a/',at:1000,index:4,offset:.5,start:false};
  const use=(value,o={},text)=>{const session=new Store(value===undefined?{}:{[KEY]:text??JSON.stringify(value)},o.faults??[]),p=passagePage({where:'page',heights:HEIGHTS[0],...o,session});
    const r=p.run('resumePassage');return {...p,failure:r?.error??null,moves:p.w.of('scrollBy').length,left:KEY in session.values};};
  const idle=p=>!p.failure&&p.moves===0&&p.w.frames.length===0&&p.w.timers.length===0&&p.w.of('listen').length===0;
  const again=p=>{const q=passagePage({where:'page',heights:HEIGHTS[0],session:p.session}),r=q.run('resumePassage');return {...q,failure:r?.error??null,moves:q.w.of('scrollBy').length};};
  const before=use(good,{now:61000}),late=use(good,{now:61001});
  t.prove('A passage moves the page up to 60 seconds after it was saved and not later, and is used once',flagged(t,'sixtySeconds',before.moves===1&&!before.left&&idle(late)&&!late.left&&idle(again(before))));
  t.prove('A passage of another path, without a whole index or without a finite offset moves nothing and is removed',flagged(t,'invalid',[{...good,path:'/blog/b/'},{...good,index:1.5},{...good,index:'4'},{...good,offset:null},{...good,offset:'1'},{path:good.path,at:1000},5,'x',null].every(v=>{const p=use(v);return idle(p)&&!p.left;})&&idle(use(undefined))));
  t.prove('A block or an article that the page does not have moves nothing',flagged(t,'missing',[use({...good,index:99}),use({...good,index:-1}),use(good,{article:false})].every(idle)));
  t.prove('A storage that cannot be opened, read or cleaned moves nothing and makes no error',flagged(t,'closedStore',[['open'],['get'],['remove']].every(faults=>idle(use(good,{faults})))));
  const shot=(photo,o={})=>{const p=use({...good,photo,start:true,...o},{photos:0});return [p.views.map(v=>v.hasAttribute('open')).join(' '),p.moves,p.failure];},first='true false false';
  t.prove('A valid number opens that photo or none and closes the others, also at the start of the text, and any other value leaves the switch alone',
    flagged(t,'photoRestored',same([-1,0,1,2].map(n=>shot(n)[0]),['false false false',first,'false true false','false false true'])&&[3,-2,1.5,'1',null,undefined].every(n=>shot(n)[0]===first)&&[0,1].every(n=>shot(n)[1]===0)));
  t.prove('A list of articles on its page is found like an article',flagged(t,'listPage',use(good,{kind:'list'}).moves===1));
  const later=(setup,o={})=>{const p=use(good,o);p.w.scroll+=50;p.w.log.length=0;setup(p);p.w.frame();p.w.queue.run();p.w.fire('pageshow',p.w.window);p.w.frame();return p.w.of('scrollBy').length;};
  t.prove('Later looks correct the page while it settles, and any input, 2500 milliseconds or the station view end them for good',
    flagged(t,'later',later(()=>{})>0&&['pointerdown','wheel','keydown','touchstart'].every(type=>later(p=>p.w.fire(type,p.w.body))===0)&&later(p=>p.w.pass(2500))===0&&later(p=>p.w.pass(2499))>0&&later(p=>{p.w.root.attrs.class='station';})===0));
  const waits=['frame','show','fonts'].map(k=>{const p=use(good);p.w.scroll+=50;p.w.log.length=0;if(k==='frame')p.w.frame();else if(k==='fonts')p.w.queue.run();else{p.w.frames.length=0;p.w.fire('pageshow',p.w.window);p.w.frame();}return p.w.of('scrollBy').length;});
  const shows=use(good).w.of('listen').filter(x=>x[2]==='pageshow');
  t.prove('The next frame, the show event and the loaded fonts each look again, and the show event only until an input or the time limit',flagged(t,'threeLooks',waits.every(n=>n===1)&&same(shows,[['listen','window','pageshow',{capture:false,once:true,passive:false,signal:true}]])));
  const near=[.9,1,1.1,-1,-1.1].map(d=>{const p=use({...good,offset:0,index:4});p.w.scroll+=d;p.w.log.length=0;p.w.frame();return p.w.of('scrollBy').length;});
  t.prove('A page within one pixel of the passage stays still',flagged(t,'onePixel',same(near,[0,0,1,0,1])));
  const broken=use(good,{},'{broken'),second=again(broken),replaced=keep({scroll:300,session:broken.session});
  const text=t.int('storedText');t.assume(between(text,'0','2'));
  t.prove('A stored text that is no JSON does nothing on any later visit, and the next kept passage replaces it',flagged(t,'brokenHarmless',idle(broken)&&idle(second)&&replaced.saved?.index>=0));
  t.goal('A stored text that is no JSON stays in the storage of the tab',and(eq(text,'1'),flagged(t,'brokenStays',broken.left)),'sat','boundary');
  const future=use({...good,at:900000}),timeless=use({path:good.path,index:4,offset:.5,start:false}),saved=t.int('savedAt'),clock=t.int('clockNow');
  t.assume(ge(saved,'0'),ge(clock,'0'));
  t.prove('A passage with a later time or without one moves the page to its block once and is removed like any other',flagged(t,'futureOnce',[future,timeless].every(p=>p.moves===1&&!p.left&&!p.failure)));
  t.goal('After the clock is set back, a passage older than 60 seconds still counts as new',and(eq(saved,'900000'),eq(clock,'1000'),flagged(t,'futureUsed',future.moves===1)),'sat','boundary');
  const mixed=keep({scroll:300,address:'https://station.test/blog/b/'}),shown=t.int('shownArticle'),named=t.int('namedArticle');
  t.goal('A reader that still shows one article under the address of the next saves the passage of the first for the next',and(eq(shown,'1'),eq(named,'2'),flagged(t,'wrongPath',mixed.saved?.path==='/blog/b/')),'sat','boundary');
  t.facts={trips,edges,blocks:expected.length,saved:one.saved};
  return t;
}

const TALL=[[1000000+1/3,.2,0,25.7,1/64,200.1,300,240,99999.9,24,20,40,90,30,30,12,5],[765432.1,60.6,0,1,17/64,420,310.5,150,380,31,20,85,200,30,30,12,5]];
const ZOOMS=[.25,1/3,.5,2/3,.8,1,1.25,1.5,3,5];
export function passageDoubles(source){
  const build=passages(source),t=new Theory('fst-passage-doubles','The passage in the numbers of a browser'),KEY='arcadia:passage',expected=TEXT.map((tag,i)=>COUNTED.has(tag)?i:-1).filter(i=>i>=0);
  const starts=[[40,1/3+100,12345.6,500000.7,765000.3,999700.1,1000200.2,1000700.9,1000999.4,1100400.6],[40,1/3+100,12345.6,500000.7,765000.3,765700.9,766000.4,766400.2,766600.6,766800.1]],windows=[[800,800],[320,2160],[1311,719],[607,1080]];
  let trips=0,near=true,still=true,share=true,screens=0;const worst={exact:0,whole:0};
  const back=(value,heights,height,snap)=>{
    const p=build({where:'page',heights,height,session:new Store({[KEY]:value}),scroll:7}),at=p.w.at;
    p.w.at=n=>{const box=at(n);return {top:box.top+3000,height:box.height};};
    if(snap)p.w.snap=snap;
    p.run('resumePassage');
    const first=p.w.scroll,moves=p.w.of('scrollBy').length;
    p.w.frame();p.w.queue.run();p.w.fire('pageshow',p.w.window);p.w.frame();
    return {p,first,moves};
  };
  for(const [from,to] of [[0,0],[0,1],[1,0]])for(const [before,after] of windows)for(const scroll of starts[from]){
    const a=build({heights:TALL[from],height:before,scroll});a.run('keepPassage');
    const text=a.session.values[KEY];
    if(!text){near=false;continue;}
    const v=JSON.parse(text),miss=p=>{const q=p.w.place(p.nodes[expected[v.index]]);return Math.abs((v.offset<0?q.top+v.offset:q.top+v.offset*q.height)-Math.floor((36*after+50)/100));};
    const {p,first,moves}=back(text,TALL[to],after);
    share&&=v.offset<=1+1e-9;
    worst.exact=Math.max(worst.exact,miss(p));near&&=moves===1&&miss(p)<.001&&p.w.of('scrollBy').length===1&&p.w.scroll===first;trips++;
    for(const zoom of ZOOMS)for(const whole of [Math.round,x=>Math.floor(x+1e-6)]){
      const step=1/zoom,z=back(text,TALL[to],after,y=>whole(y/step)*step);
      worst.whole=Math.max(worst.whole,miss(z.p)/step);still&&=miss(z.p)<=step+.001&&z.p.w.scroll===z.first;screens++;
    }
  }
  t.prove('With the numbers of a browser the point comes back to within a thousandth of a pixel, also in blocks of a million pixels, beside blocks without height, at fractional places and in windows of other heights, and later looks move nothing',
    and(flagged(t,'near',near&&trips===120),flagged(t,'share',share)));
  t.prove('When the browser puts the page on whole device pixels, at a zoom from 25 to 500 percent, the point is at most one device pixel from the line and the later looks leave the page where it is',flagged(t,'still',still&&screens===120*2*ZOOMS.length));
  t.facts={trips,screens,exact:worst.exact<.001,device:Number(worst.whole.toFixed(2))};
  return t;
}
export function passageUse(source){
  const t=new Theory('fst-passage-use','Who keeps a passage'),calls=name=>programFiles(source).filter(([,text])=>text.includes(name)).flatMap(([path,,file])=>all(file,n=>ts.isCallExpression(n)&&n.expression.getText()===name).map(n=>({path,n})));
  const owner=n=>{for(let p=n.parent;p;p=p.parent)if(ts.isFunctionLike(p))return p.name?.getText()??'';return '';},where=list=>list.map(({path,n})=>path+' '+owner(n)).sort();
  const keeps=calls('keepPassage'),after=keeps.every(({n})=>{const list=n.parent.parent.statements??[],at=list.indexOf(n.parent);return list[at-1]?.getText()==='readerPort.finishJump();';});
  t.prove('A passage is kept only when the page itself changes to the reading view and when the station fails, both right after the reader has finished its jump',
    and(flagged(t,'twoCallers',same(where(keeps),[BOOT+' fail',MAIN+' readHere'])),flagged(t,'jumpFirst',after)));
  const main=source.tree(MAIN),uses=all(main,n=>ts.isIdentifier(n)&&n.text==='readHere'&&!ts.isFunctionDeclaration(n.parent)),outer=n=>{for(let p=n.parent;p;p=p.parent)if(ts.isCallExpression(p)&&p.expression.getText().endsWith('addEventListener'))return p.expression.getText()+' '+p.arguments[0].text;return 'start '+(attempt(()=>n.parent.parent.parent.expression.getText())??'');};
  t.prove('The page itself changes to the reading view after a click on the 2D view control, after a lost graphics context and, before any reader exists, for the address of a model',
    flagged(t,'changes',same(uses.map(outer).sort(),['canvas.addEventListener webglcontextlost','leave.addEventListener click','leave.addEventListener click','start linkedModel(entry.pathname, entry.search)'])));
  const rule=/^(body:has\([^{}]*\)) \{\s*--view-slot: 0px;\s*& (#leave:not\(\[hidden\]\)) \{ display: none; \}\s*\}/m.exec(source.read(SHEET)),shown=(reader,deck)=>{
    const w=page(),{el}=w,leave=el('button',{id:'leave'});
    w.set(leave,el('div',{id:'transit',...(deck&&{'data-reading':''})}),el('div',{id:'reader',class:'open',...(!reader&&{hidden:''})}));
    return !(attempt(()=>w.body.matches(rule[1])===true)===true&&leave.matches(rule[2]));
  };
  t.prove('The 2D view control is not shown while the reader is shown or the arrival picture carries an article, so nobody can press it then',
    flagged(t,'controlHidden',same(cases([false,true],[false,true]).map(([reader,deck])=>shown(reader,deck)),[true,false,false,false])));
  const note=fn(source.tree(TRANSIT),'openingNote').body.statements.map(s=>s.getText()),mark=note.indexOf("deck.toggleAttribute('data-reading', article);"),stop=note.findIndex(s=>s.startsWith('if (!article) {')&&s.includes('return;')),start=note.findIndex(s=>s.includes('startArticle(status, path,'));
  const makers=programFiles(source).filter(([,text])=>/'first-article'/.test(text)).map(([path])=>path),starts=calls('startArticle').map(c=>c.path);
  t.prove('The first article is made only for a deck that carries an article',flagged(t,'firstArticle',mark>=0&&mark<stop&&stop<start&&same(makers,[EARLY])&&same(starts,[TRANSIT])));
  t.facts={keeps:where(keeps),changes:uses.length};
  return t;
}

export function portClaims(source){
  const t=new Theory('fst-port','The port between the page and the reader'),tree=source.tree(PORT);
  const open=(globals={})=>attempt(()=>{const g=realm(source,globals).load(PORT);return {FIRST_PATH:g.FIRST_PATH,readerPort:g.readerPort};});
  const attach=method(tree,'attach'),[off]=all(attach,ts.isIfStatement),current=t.int('currentView'),mine=t.int('attachedView');
  t.assume(ge(current,'0'),gt(mine,'0'));
  const after=t.int('viewAfterDetach',off?ite(predicate(off.expression,{view:num(current),next:num(mine)}),off.thenStatement.getText()==='view = null;'?'0':'(- 1)',current):'0');
  t.prove('A view that detaches leaves a newer view in place, and its own detaching leaves none, for every order of views',eq(after,ite(eq(current,mine),'0',current)));
  const {readerPort:fresh}=open(),R={};
  R.defaults=fresh?.follow('/a/',{})===false&&fresh.follow(null)===false&&fresh.titled('/a/','A')===undefined&&fresh.place()===null&&fresh.place({})===null&&fresh.jump('x')===undefined&&fresh.finishJump()===undefined&&fresh.takeFirst()===null;
  t.prove('Before anything is set, a link is refused, a title is dropped, there is no place, and jumps do nothing',flagged(t,'defaults',R.defaults));
  const answers=[true,false,undefined,{}],link={},href={},seen=[],port=open().readerPort;
  R.follow=attempt(()=>{
    port.setFollow(()=>{throw ERROR;});
    return answers.every(a=>{port.setFollow((...x)=>{seen.push(x);return a;});return port.follow(href,link)===a&&port.follow(null)===a;})&&
      seen.every((x,i)=>x.length===2&&(i%2?x[0]===null&&x[1]===undefined:x[0]===href&&x[1]===link))&&seen.length===8;
  });
  t.prove('A link goes to the function that was set last, with the same address and link, and its answer comes back unchanged',flagged(t,'follow',R.follow===true));
  const titles=[],path={},title={};
  R.titled=attempt(()=>{port.setTitled(()=>{throw ERROR;});port.setTitled((...x)=>{titles.push(x);return 5;});port.titled(path,title);return titles.length===1&&titles[0].length===2&&titles[0][0]===path&&titles[0][1]===title;});
  t.prove('A title goes to the function that was set last, with the same path and title',flagged(t,'titled',R.titled===true));
  const spot={},view=(name,log,place=()=>spot)=>({jump:(...a)=>log.push([name,'jump',...a]),finishJump:(...a)=>log.push([name,'finish',...a]),place:(...a)=>{log.push([name,'place',...a]);return place();}});
  let orders=0,right=true;
  const walk=(steps)=>{
    const p=open().readerPort,log=[],offs=[],stack=[];let now=null;
    for(const s of steps){if(s<3){offs[s]=p.attach(view(s,log));now=s;}else{const k=s-3;if(offs[k]){offs[k]();if(now===k)now=null;}}stack.push(now);
      log.length=0;const anchor={},got=p.place(link);p.jump(anchor);p.finishJump();
      right&&=now===null?log.length===0&&got===null:got===spot&&log.length===3&&log.every(x=>x[0]===now)&&log[0].length===3&&log[0][2]===link&&log[1][1]==='jump'&&log[1].length===3&&log[1][2]===anchor&&log[2][1]==='finish'&&log[2].length===2;}
    orders++;
  };
  const steps=[0,1,2,3,4,5];
  attempt(()=>{for(let n=1;n<=4;n++)for(const s of cases(...Array.from({length:n},()=>steps)))if(new Set(s.filter(x=>x<3)).size===s.filter(x=>x<3).length)walk(s);});
  t.prove('Places and jumps go to the view that attached last, with their arguments unchanged, in every order of attaching and detaching three views',flagged(t,'views',right&&orders>0));
  R.empty=attempt(()=>[null,undefined].every(v=>{const p=open().readerPort;p.attach(view(0,[],()=>v));return p.place()===null;}));
  t.prove('A view without a place gives null',flagged(t,'noPlace',R.empty===true));
  R.first=attempt(()=>['part','',' Part '].every(a=>{const p=open().readerPort;p.scrollTo('older');p.scrollTo(a);return p.takeFirst()===a&&p.takeFirst()===null;}));
  t.prove('The heading for the first article is kept until it is taken, only the latest one, and it is given exactly once',flagged(t,'firstHeading',R.first===true));
  const location={pathname:'/blog/a/'},started=open({location});location.pathname='/about/';
  t.prove('The first path is the path at the start of the page and stays so, and the root without an address',flagged(t,'firstPath',started.FIRST_PATH==='/blog/a/'&&open().FIRST_PATH==='/'&&open({location:{}}).FIRST_PATH==='/'));
  t.facts={orders,answers:answers.length};
  return t;
}
export function portUse(source){
  const t=new Theory('fst-port-use','Closing the reader through the port'),frame=source.tree(FRAME),boot=fn(source.tree(BOOT),'boot'),port=attempt(()=>realm(source,{}).load(PORT).readerPort);
  const close=all(frame,n=>ts.isArrowFunction(n)&&n.body.getText().startsWith('readerPort.follow(')&&!n.parameters.length),log=[];
  const {onLink}=fragment([fn(boot,'onLink')],['onLink'],{back:(...a)=>{log.push(['back',...a]);},URL});
  const pressed=close.map(n=>fragment(parse('close.ts','const close='+n.getText()+';').statements,['close'],{readerPort:port}).close);
  const before=attempt(()=>pressed.map(f=>f()));
  const calls=[];
  attempt(()=>port.setFollow((...a)=>{calls.push(a);return onLink(...a);}));
  const after=attempt(()=>pressed.map(f=>f()));
  t.prove('The close control of the reader reaches the link handler of the station with null, which goes back once',flagged(t,'closed',close.length===1&&same(after,[undefined])&&calls.length===1&&calls[0][0]===null&&same(log,[['back']])));
  t.prove('Before the station listens, the close control does nothing',flagged(t,'early',same(before,[false])));
  const boots=boot.body.statements.map(s=>s.getText());
  t.prove('The start of the station gives its link handler to the port once, before the page layer is mounted',flagged(t,'handler',boots.filter(s=>s==='readerPort.setFollow(onLink);').length===1&&boots.indexOf('readerPort.setFollow(onLink);')<boots.findIndex(s=>s.includes('page.mount('))));
  return t;
}
function portModel(source){
  const t=portClaims(source),tree=source.tree(PORT);
  source.review('The reader port',tree.statements.filter(n=>!ts.isImportDeclaration(n)),D.port,[one(method(tree,'attach'),ts.isIfStatement,'detaching').expression]);
  const note='The functions, views, addresses and anchors are opaque values, so the executed calls stand for all of them. ';
  const follow=local(tree,'follow').initializer,titled=local(tree,'titled').initializer,object=local(tree,'readerPort').initializer;
  source.account(t,follow,'follow','body',{notes:'Refuses every link until the station sets its handler.'});
  source.account(t,titled,'titled','body',{notes:'Drops every title until the station sets its handler.'});
  for(const p of object.properties){
    const f=ts.isMethodDeclaration(p)?p:p.initializer,name='readerPort.'+p.name.getText();
    source.account(t,f,name,'body',{notes:note+'The state is one handler, one view and one anchor of the module.'});
  }
  const detach=one(method(tree,'attach'),ts.isArrowFunction,'detaching function');
  source.account(t,detach,'readerPort.detach','body',{notes:note+'The test is translated for all pairs of views.'});
  return [t,portUse(source)];
}

const TAGS=/^[a-z][a-z0-9]*$/;
const blockList=(n,tags,out=[])=>{if(typeof n!=='string'){if(tags.includes(n.tag))out.push([n.tag,JSON.stringify(n.kids)]);n.kids.forEach(k=>blockList(k,tags,out));}return out;};
const unlike=(a,b)=>{let n=0;for(let i=0;i<Math.max(a.length,b.length);i++)if(!same(a[i],b[i]))n++;return n;};
const ownPreview=e=>e.tagName==='source'&&e.parentNode.tagName==='picture'&&elements(e.parentNode,x=>has(x,'data-preview')).length===1;
const publishedRight=(lists,profile)=>lists.every(l=>Array.isArray(l)&&l.length>0)&&Array.isArray(profile.timeline)&&!!profile.contact;
function pageOf(route,doc){
  const nodes=treesOf(elements(doc,e=>e.tagName==='body')[0].childNodes);
  return options=>{
    const w=page({address:'https://station.test'+route+'?view=read',html:{class:'browse'},...options}),make=n=>typeof n==='string'?n:w.el(n.tag,n.attrs,...n.kids.map(make));
    w.set(...nodes.filter(n=>typeof n!=='string').map(make));
    const inside=n=>{for(let p=n.parent;p;p=p.parent)if(p.attrs.id==='page'||p.classes.includes('story-entry'))return true;return false;};
    return {w,links:w.root.all().filter(n=>n.tag==='a'&&n.attrs.href!==undefined&&inside(n))};
  };
}
const wantedBy=(source,origin)=>{
  const w=loader(source,()=>'offline');attempt(()=>w.load.loadSite());
  const asked=w.net.requests().map(a=>a[0]);
  return (at,base)=>asked.map(p=>new URL(p,new URL(base,origin+at)).pathname);
};
export function addressClaims(source){
  const t=new Theory('fst-addresses','The addresses of the published data'),R={},wanted=wantedBy(source,'https://station.test'),root=NAMES.map(n=>'/'+n);
  const bases=[...source.read('index.html').matchAll(/<base href="([^"]*)">/g)].map(m=>m[1]);
  t.prove('The base address of the site template sends the three requests to the root of the site from a page at any depth',
    flagged(t,'template',bases.length===1&&['/','/blog/','/blog/a/','/a/b/c/','/index.html'].every(at=>same(wanted(at,bases[0]),root))));
  const review=source.read('vite.config.ts'),bench=source.read('src/pages/asset.html'),blueprint=source.read('src/pages/blueprint.html');
  const top=/root: resolve\(ROOT, 'src\/pages'\)/.test(review)&&/asset: resolve\(ROOT, 'src\/pages\/asset\.html'\)/.test(review);
  R.bench=top&&![bench,blueprint].some(x=>/<base\b/.test(x))&&same(wanted('/asset.html','/asset.html'),NAMES.map(n=>'/'+n))&&!/load\.js/.test(source.read('src/pages/blueprint.js'));
  t.prove('The asset bench is built at the top level, where its relative addresses are the same files, and the blueprint asks for none',flagged(t,'bench',R.bench));
  const place=t.int('benchFolder');t.assume(between(place,'0','2'));
  t.goal('The asset bench at its source address asks for files that do not exist and shows its books empty',and(eq(place,'2'),flagged(t,'benchLost',wanted('/src/pages/asset.html','/src/pages/asset.html').every(p=>!NAMES.includes(p.slice(1))))),'sat','boundary');
  return t;
}
export function pageClaims(source){
  const t=new Theory('fst-pages','The generated pages that this code runs on'),{build,record}=documents(source),R={};
  for(const key of Object.keys(build.assets).filter(k=>k.endsWith('.yaml')).sort())source.read(key);
  const routes=[...build.pages.keys()],baseOf=(doc,at)=>elements(doc,e=>e.tagName==='base').map(e=>attr(e,'href'))[0]??at,origin='https://station.test';
  const wanted=wantedBy(source,origin);
  const entry=routes.filter(r=>record.html[r].script==='/src/main.js');
  const atRoot=(r,base)=>same(wanted(r,base),NAMES.map(n=>'/'+n));
  R.addresses=entry.length>0&&entry.every(r=>atRoot(r,baseOf(build.pages.get(r).document,r)))&&NAMES.every(n=>build.outputs.has(n));
  t.prove('On every page that starts the station, the three files are asked for at the root of the site, where the generator writes them',flagged(t,'addresses',R.addresses));
  const others=routes.filter(r=>!entry.includes(r)),station=source.tree('src/station/main.ts');
  R.others=others.every(r=>record.html[r].script==='/src/station/main.ts')&&same(all(station,ts.isImportDeclaration).filter(n=>n.moduleSpecifier.text.endsWith('/content/load.js')).length,0)&&!all(source.tree(READER),n=>ts.isIdentifier(n)&&['loadSite','siteIndex','loadData'].includes(n.text)).length;
  t.prove('The station page, which has no base address, asks for none of them, and its reading tools use a root address',flagged(t,'stationPage',R.others));
  const published=n=>JSON.parse(build.outputs.get(n)),lists=[published(NAMES[0]).posts,published(NAMES[1]).projects],profile=published(NAMES[2]);
  t.prove('The published files have a list of posts, a list of projects and a profile with a timeline and a contact',flagged(t,'published',publishedRight(lists,profile)));
  const previews=routes.map(r=>elements(build.pages.get(r).document,e=>has(e,'data-preview'))),flat=previews.flat();
  t.prove('Every preview of every page is a source of its own picture, no picture has two, and it is removed when that picture is near',
    flagged(t,'previews',flat.length>0&&flat.every(ownPreview)&&new Set(flat.map(e=>e.parentNode)).size===flat.length));
  const text=local(source.tree(PLACE),'blocks').initializer.text,tags=text.split(', '),browser=domView(source),draw=attempt(()=>browser.load(ARTICLE).article);
  const articles=routes.filter(r=>build.outputs.has(r.slice(1)+'article.json')).map(r=>{
    const doc=build.pages.get(r).document,own=elements(elements(doc,e=>attr(e,'id')==='page')[0],e=>e.tagName==='article'&&/\bpost\b/.test(attr(e,'class')??'')||e.tagName==='section'&&/\bpost-list\b/.test(attr(e,'class')??''));
    const view=JSON.parse(build.outputs.get(r.slice(1)+'article.json')),reader=attempt(()=>browser.draw(()=>draw(view)));
    const count=nodes=>allNodes(nodes).filter(n=>tags.includes(n.localName??n.tagName)).length,drawnTree=Array.isArray(reader)?reader:[];
    const pageTree=treesOf(own),a=pageTree.flatMap(n=>blockList(n,tags)),b=drawnTree.flatMap(n=>blockList(n,tags)),differs=unlike(a,b);
    return {r,list:a,one:own.length===1,blocks:a.length,differs,equal:same(pageTree,drawnTree),count:count(own)};
  });
  t.prove('The reader draws every article with exactly the blocks of its page, in the same order and with the same text, so a kept block has the same number in both',
    and(flagged(t,'tags',tags.length>0&&tags.every(x=>TAGS.test(x))),flagged(t,'blocks',articles.length>0&&articles.every(a=>a.one&&a.blocks>0&&a.differs===0&&a.count===a.blocks))));
  t.prove('Every article, list and profile page has this data for the reader, and the whole drawing is equal',flagged(t,'whole',same(articles.map(a=>a.r).sort(),routes.filter(r=>!['/','/station/'].includes(r)).sort())&&articles.every(a=>a.equal)));
  const wrong=articles.map(({list})=>{
    const at=list.findIndex((x,i)=>i>0&&!same(x,list[i-1])),swap=[...list],[tag,text]=list[at]??[];
    if(at>0)[swap[at-1],swap[at]]=[swap[at],swap[at-1]];
    return [list.slice(1),list.slice(0,-1),[...list,list[0]],swap,list.with(at,[tag==='p'?'li':'p',text]),list.with(at,[tag,text+' '])];
  }),picture=n=>{const p={tagName:'picture',childNodes:[]};p.childNodes=Array.from({length:n},()=>({tagName:'source',attrs:[{name:'data-preview',value:''}],parentNode:p,childNodes:[]}));return p.childNodes[0];};
  t.prove('These comparisons notice a block that is missing, added, moved, renamed or changed, a picture with two previews, a page without the base address, and a published file without its list, its timeline or its contact',
    and(flagged(t,'wrongBlocks',wrong.length>0&&wrong.every((rows,i)=>rows.every(x=>unlike(articles[i].list,x)>0))),flagged(t,'wrongPreview',ownPreview(picture(1))&&!ownPreview(picture(2))),
      flagged(t,'wrongBase',!atRoot('/blog/a/','/blog/a/')&&!atRoot('/blog/','/blog/')),
      flagged(t,'wrongFiles',![[[lists[0],undefined],profile],[[[],lists[1]],profile],[lists,{...profile,timeline:undefined}],[lists,{...profile,contact:undefined}]].some(x=>publishedRight(...x)))));
  const followed=entry.map(r=>{
    const f=follower(source,pageOf(r,build.pages.get(r).document)),{links}=f.visit(null,'navigate'),plain=links.map((n,i)=>[n.attrs.href,i]).filter(([href])=>/^\/[^?#]*\/$/.test(href)).map(([,i])=>i),picks=[...new Set([plain[0],plain.at(-1)])].filter(i=>i!==undefined);
    return {r,links:plain.length,found:picks.every(i=>{const x=f.run('none',i);return x.focus&&x.after.endsWith('/?view=read');}),later:picks.filter(i=>f.run('ctrlKey',i).focus).length,picks:picks.length};
  });
  t.prove('On every generated page with links to other pages Back puts the focus on the first and on the last of them after the keyboard followed it from a reading address',flagged(t,'followed',followed.filter(f=>f.picks).length>=20&&followed.every(f=>f.found)));
  t.facts={followed:followed.map(f=>[f.r,f.links,f.picks,f.later]),pages:routes.length,entry:entry.length,previews:previews.map((p,i)=>[routes[i],p.length]).filter(([,n])=>n),articles:articles.map(a=>[a.r,a.blocks,a.differs])};
  return t;
}

function readerModel(source){
  const tree=source.tree(READER),click=clickClaims(source),needs=fn(tree,'needsReadingQuery');
  source.review('Imports of the plain page',imports(source,READER),D.readerImports);
  source.review('Imports of the reading places',imports(source,PLACE),D.placeImports);
  source.review('Both stores and the reading choice',[local(tree,'stores'),needs],D.needs);
  const note=HOST+'Both stores are executed with every combination of a stored value and a refusal at opening and reading. A stored text is only compared with the word read. ';
  source.account(click,needs,'needsReadingQuery','body',{notes:note});
  source.account(click,one(needs,ts.isArrowFunction,'test of a store'),'needsReadingQuery.store','body',{notes:note});
  return [choiceClaims(source),click,menuClaims(source),menuRun(source),toolClaims(source),toolRun(source),previewClaims(source),previewRun(source)];
}
export function firstLoad(source){
  return [...loadModel(source),...readerModel(source),inputClaims(source),linkKeepClaims(source),linkResumeClaims(source),linkRun(source),backRun(source),
    passageKeepClaims(source),passageResumeClaims(source),passageGeometry(source),edgeGeometry(source),lineClaims(source),passageRun(source),passageDoubles(source),passageUse(source),...portModel(source),addressClaims(source),pageClaims(source)];
}
