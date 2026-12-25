// Developer hosts, address switches, live readings, image loading marks, page contexts, reader frame placement and cached articles.
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ts, fn, all, one, local, call, fragment } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { expression, outcome, union } from '../lib/control.mjs';
import { formula, z, u, add, sub, mul, lt, le } from '../lib/scalars.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { furnishedRooms } from '../lib/catalog.mjs';

export const hostFiles={dev:'src/engine/dev.js',live:'src/content/live.js',images:'src/content/images.ts',content:'src/app/state/content.ts',
  page:'src/app/state/page.ts',place:'src/app/reader/place.ts',article:'src/app/reader/article.ts'};
const int=n=>n<0?'(- '+(-n)+')':String(n);
const select=(key,values)=>values.slice(0,-1).reduceRight((rest,v,i)=>ite(eq(key,i),int(v),rest),int(values.at(-1)));
const unwrap=n=>ts.isParenthesizedExpression(n)?unwrap(n.expression):n;
const exitValue=(exits,fallback)=>exits.reduceRight((rest,[pc,v])=>ite(pc,v,rest),fallback);

function strings(t,prefix){
  const codes=new Map(),tests=new Map();
  return {codes,tests,
    code(value){if(!codes.has(value))codes.set(value,codes.size);return codes.get(value);},
    test(method,value){
      const key=method+'\u0000'+value;
      if(!tests.has(key))tests.set(key,{method,value,name:t.bool(prefix+method[0].toUpperCase()+method.slice(1)+tests.size)});
      return tests.get(key).name;
    }};
}
const holds=(x,s)=>x.method==='endsWith'?s.endsWith(x.value):s.includes(x.value);

const quad='^(\\d{1,3})\\.(\\d{1,3})\\.\\d{1,3}\\.\\d{1,3}$';
const reserved=[['127.0.0.0',8],['10.0.0.0',8],['192.168.0.0',16],['172.16.0.0',12],['169.254.0.0',16],['100.64.0.0',10]];
function block([net,bits]){
  const [n1,n2,n3,n4]=net.split('.').map(Number),span=2**(16-bits);
  assert(bits>=8&&bits<=16&&n3===0&&n4===0&&n2%Math.min(span,256)===0);
  return {test:(a,b)=>bits===8?eq(a,n1):and(eq(a,n1),between(b,n2,n2+span-1)),holds:(a,b)=>a===n1&&(bits===8||(b>=n2&&b<n2+span))};
}
const classifierNote='The host name is the browser location.hostname: a string the URL parser already lower-cased, with IPv4 hosts in canonical dotted decimal and IPv6 hosts in brackets. '+
  'Each endsWith or includes test on the normalized name is a Boolean. Equality with a source literal fixes every test, the dotted-quad match and the octets to their values on that literal. '+
  'The only other string facts are containment and suffix order between the tested literals, and that a dotted-quad match has only digits and dots, contains a dot, ends with a digit and has octets from 0 to 999, as the pinned pattern states. '+
  'String(hostname ?? \'\'), lower-casing and dropping one trailing dot are checked by the replay of the real function, which also checks each test on concrete names.';

function classifierModel(source){
  const tree=source.tree(hostFiles.dev),m=fn(tree,'isDevHost');
  const t=new Theory('host-classifier','Development host names and private IPv4 blocks');
  const H=t.int('hostName'),M=t.bool('dottedQuad'),A=t.int('firstOctet'),B=t.int('secondOctet');
  const reg=strings(t,'host');
  reg.code('');
  const env={h:num(H),m:flag(M),a:num(A),b:num(B)};
  for(const n of all(m,ts.isStringLiteral))env[n.getText()]=num(reg.code(n.text));
  const probes=all(m,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.expression.getText()==='h'&&
    ['endsWith','includes'].includes(n.expression.name.text));
  for(const n of probes){
    assert(n.arguments.length===1&&ts.isStringLiteral(n.arguments[0]),'Unexpected string test '+n.getText());
    env[n.getText()]=flag(reg.test(n.expression.name.text,n.arguments[0].text));
  }
  assert.equal(local(m,'m').initializer.getText(),'h.match(/'+quad+'/)');
  assert.deepEqual([local(m,'a').initializer.getText(),local(m,'b').initializer.getText()],['+m[1]','+m[2]']);
  const named=or(eq(H,reg.code('localhost')),reg.test('endsWith','.localhost'),eq(H,reg.code('[::1]')),reg.test('endsWith','.local'),reg.test('endsWith','.ts.net'));
  const bare=and(not(reg.test('includes','.')),not(reg.test('includes',':'))),filled=ne(H,reg.code(''));
  const tests=[...reg.tests.values()],re=new RegExp(quad);
  for(const [value,c] of reg.codes){
    const hit=re.exec(value);
    t.assume(implies(eq(H,c),and(...tests.map(x=>holds(x,value)?x.name:not(x.name)),hit?and(M,eq(A,+hit[1]),eq(B,+hit[2])):not(M))));
  }
  for(const [i,x] of tests.entries())for(const [j,y] of tests.entries()){
    if(i===j)continue;
    if(holds(y,x.value)&&!(x.method==='includes'&&y.method==='endsWith'))t.assume(implies(x.name,y.name));
    if(i<j&&x.method==='endsWith'&&y.method==='endsWith'&&!holds(x,y.value)&&!holds(y,x.value))t.assume(not(and(x.name,y.name)));
  }
  for(const x of tests){
    if(x.value==='')t.assume(x.name);
    else if(!/^[0-9.]+$/.test(x.value))t.assume(implies(M,not(x.name)));
    else if(x.method==='endsWith'&&!/[0-9]$/.test(x.value))t.assume(implies(M,not(x.name)));
    else if(x.method==='includes'&&x.value==='.')t.assume(implies(M,x.name));
  }
  t.assume(implies(M,and(between(A,0,999),between(B,0,999))));
  const exits=[];
  const f=guarded(t,source,m,'isDevHost',env,'normalize loopback suffix bare match unmatched octets private','60404bc4695ef7477a1a9226ae5954c7768d0ddb33e39560da50d0aebf5d68c1',classifierNote,{
    holes:all(m,ts.isReturnStatement).map(r=>r.expression),
    step(key,f,n,pc){if(['loopback','suffix','bare','unmatched','private'].includes(key))exits.push(and(pc,f.test(n)));},
  });
  const R=t.bool('developmentHost',or(...exits));
  const blocks=reserved.map(block);
  t.prove('Loopback names, local network names and Tailscale names are development hosts',implies(named,R));
  t.prove('A single-label name is a development host exactly when it is not empty',implies(bare,eq(R,filled)));
  t.prove('A dotted quad is a development host exactly inside 127/8, 10/8, 192.168/16, 172.16/12, 169.254/16 or 100.64/10',
    implies(M,eq(R,or(...blocks.map(b=>b.test(A,B))))));
  t.prove('Every other name with a dot or a colon is not a development host',implies(and(not(named),not(bare),not(M)),not(R)));
  return {t,f,reg,H,M,A,B,R,m,blocks};
}
export const hostClassifier=source=>classifierModel(source).t;

const hostRows=[null,undefined,'','localhost','LOCALHOST','localhost.','Localhost..','app.localhost','a.b.localhost','notlocalhost','localhost.com',
  '[::1]','[::2]','[fe80::1]','fe80::1','printer.local','MyBox.Local.','local','tailnet.ts.net','box.tail1234.ts.net','ts.net','devbox','x','.','a.',
  'example.com','www.example.com','xn--bcher-kva.example','host:8080','127.0.0.1','127.255.255.255','127.0.0.1.','10.0.0.1','10.255.1.1','11.0.0.1',
  '126.0.0.1','128.0.0.1','192.168.1.1','192.167.0.1','192.169.1.1','172.15.0.1','172.16.0.1','172.31.255.255','172.32.0.1','169.254.1.1',
  '169.253.1.1','169.255.0.1','100.63.0.1','100.64.0.1','100.127.0.1','100.128.0.1','8.8.8.8','0.0.0.0','255.255.255.255','010.0.0.1',
  '127.1','1.2.3','1.2.3.4.5','1234.0.0.1','1.2.3.a'];
function hostSpec(host,blocks){
  let h=String(host??'').toLowerCase();
  if(h.endsWith('.'))h=h.slice(0,-1);
  if(h==='localhost'||h==='[::1]'||h.endsWith('.localhost'))return ['loopback',true];
  if(h.endsWith('.local')||h.endsWith('.ts.net'))return ['suffix',true];
  if(!h.includes('.')&&!h.includes(':'))return ['bare',h!==''];
  const parts=h.split('.');
  if(parts.length!==4||parts.some(p=>!/^[0-9]{1,3}$/.test(p)))return ['unmatched',false];
  const [a,b]=parts.map(Number);
  return ['private',blocks.some(x=>x.holds(a,b))];
}
function classifierReplay(source,model){
  const {t,f,reg,H,M,A,B,R,m,blocks}=model;
  const {isDevHost}=fragment([m],['isDevHost']);
  const {normalize}=fragment([local(m,'h').initializer],['normalize'],{},'const normalize = hostname =>');
  const {matcher}=fragment([local(m,'m').initializer],['matcher'],{},'const matcher = h =>');
  const tests=[...reg.tests.values()],codes=[...reg.codes.values()],paths={};
  const rows=hostRows.map(host=>{
    const result=isDevHost(host),[path,expected]=hostSpec(host,blocks);
    assert.equal(result,expected,'isDevHost('+JSON.stringify(host)+')');
    const h=normalize(host),hit=matcher(h);
    const name=reg.codes.has(h)?eq(H,reg.codes.get(h)):and(...codes.map(c=>ne(H,c)));
    const premise=and(name,...tests.map(x=>holds(x,h)?x.name:not(x.name)),hit?and(M,eq(A,+hit[1]),eq(B,+hit[2])):not(M));
    paths[path]=(paths[path]??0)+1;
    return {host:host===undefined?'undefined':host,result,path,claim:implies(premise,and(f.did(path),result?R:not(R)))};
  });
  assert.deepEqual(Object.keys(paths).sort(),['bare','loopback','private','suffix','unmatched']);
  t.prove('Every replayed host name takes the modeled return statement and gets the modeled result',and(...rows.map(r=>r.claim)));
  t.facts={hosts:rows.map(r=>[r.host,r.result]),paths,development:rows.filter(r=>r.result).length};
}

const switchNote='URLSearchParams parses the query string, and new returns a distinct object that only set changes. has, get and set follow the URL Standard. '+
  'The loop is checked for one arbitrary member of PUBLIC_KEYS, whose length is translated from its reviewed declaration.';
function switchModel(source){
  const tree=source.tree(hostFiles.dev),m=fn(tree,'paramsFor');
  const t=new Theory('host-switches','Address switches on development and public hosts');
  const keys=local(tree,'PUBLIC_KEYS');
  assert(ts.isArrayLiteralExpression(keys.initializer));
  source.review('Public address switch names',[keys.parent.parent],'12b05ae13d19a46c6dd15064b4a3dec66e513c99f55dfed49c3e9b2a5eee852e',[keys.initializer]);
  const shipped=keys.initializer.elements.length;
  const dev=t.bool('devArgument'),has=t.bool('listedPresent'),parsed=t.int('parsedList'),fresh=t.int('freshList');
  const index=t.int('publicIndex'),count=t.int('publicCount'),name=t.int('listedName'),value=t.int('listedValue');
  t.assume(ne(parsed,fresh),le(0,index),le(0,count));
  const loop=one(m,ts.isForOfStatement,'public switch loop');
  assert.deepEqual([loop.initializer.getText(),loop.expression.getText()],['const k','PUBLIC_KEYS']);
  const put=call(m,'out.set');
  const exits=[];let copied;
  const f=guarded(t,source,m,'paramsFor',{dev:flag(dev),'all.has(k)':flag(has),all:num(parsed),out:num(fresh),k:num(name),'all.get(k)':num(value)},
    'parse keep fresh scan copy strip','5180a64790d6ed33fc6250dfa91b1dc0b903f59491211dba147997f299632d83',switchNote,{
    holes:[...all(m,ts.isReturnStatement).map(r=>r.expression),...put.arguments],
    step(key,f,n,pc){
      if(key==='scan')return iteration(f,n,pc,op('<',index,count),'public switch');
      if(key==='keep'||key==='strip')exits.push([pc,f.read(n).code]);
      if(key==='copy'){assert.equal(expression(n),put);copied=put.arguments.map(a=>f.read(a).code);}
    },
  });
  const R=t.int('returnedList',exitValue(exits,int(-1)));
  const devDecl=local(tree,'DEV');
  source.review('Development flag',[devDecl.parent.parent],'18f5776c25ea162c1c6f15992821740ae89ea0c8483a75b8ec2a864e122914fa',[devDecl.initializer]);
  const loc=t.bool('hasLocation'),accepted=t.bool('hostAccepted'),build=t.bool('developmentBuild');
  const DEV=t.bool('developmentFlag',predicate(devDecl.initializer,{"typeof location !== 'undefined'":flag(loc),'isDevHost(location.hostname)':flag(accepted),'import.meta.env?.DEV':flag(build)}));
  const params=local(tree,'params').initializer;
  assert(ts.isArrowFunction(params)&&params.parameters.length===0);
  assert.equal(params.body.getText(),'paramsFor(location.search, DEV)');
  source.account(t,params,'params','shape',{notes:'Delegates to paramsFor with the query string of the current location and the module development flag. '+
    'The replay runs the real params with both flag values and compares it with paramsFor.'});
  const nothing=and(eq(R,fresh),not(f.did('copy')));
  t.prove('Without a browser location the development flag is off',implies(not(loc),not(DEV)));
  t.prove('On a development host every parsed address switch is returned unchanged',
    implies(dev,and(f.did('parse'),eq(R,parsed),not(f.did('fresh')),not(f.did('copy')))));
  t.prove('Outside development hosts the shipped public list keeps no address switch',implies(and(not(dev),eq(count,shipped)),nothing));
  t.prove('A switch is copied only for a listed name present in the address outside development hosts, under that name with its address value',
    and(eq(f.did('copy'),and(not(dev),op('<',index,count),has)),eq(copied[0],name),eq(copied[1],value)));
  t.prove('A production build on a host the classifier rejects ignores every address switch',
    implies(and(eq(dev,DEV),not(build),not(accepted),eq(count,shipped)),nothing));
  t.prove('A development host or a development build in a browser keeps every address switch',implies(and(eq(dev,DEV),loc,or(accepted,build)),eq(R,parsed)));
  return {t,tree};
}
export const hostSwitches=source=>switchModel(source).t;

function switchNames(source){
  const found=new Set();
  for(const [,text] of programFiles(source))
    for(const x of text.matchAll(/\b[Qq]\.(?:get|has)\('([A-Za-z0-9_-]+)'\)|\bnum\('([A-Za-z0-9_-]+)'|\bparams\(\)\.get\('([A-Za-z0-9_-]+)'\)/g))found.add(x[1]??x[2]??x[3]);
  return [...found].sort();
}
function switchReplay(source,{t,tree}){
  const nodes=[local(tree,'PUBLIC_KEYS').parent.parent,fn(tree,'paramsFor'),local(tree,'params').parent.parent];
  const location={search:''};
  const modes=[false,true].map(DEV=>({DEV,api:fragment(nodes,['PUBLIC_KEYS','paramsFor','params'],{URLSearchParams,location,DEV})}));
  const names=switchNames(source);
  assert(names.length>=20&&names.includes('tier')&&names.includes('ui'));
  const searches=['','?','?tier=1','?tier=1&msaa=0&scale=0.5','?fx=bloom,haze&debug','?ui=demo&ui=plain','?a=%20b&c=d+e&=x',
    '?'+names.map((k,i)=>k+'='+i).join('&')];
  let kept=0,published=0;
  for(const {DEV,api} of modes){
    assert.equal(api.PUBLIC_KEYS.length,0);
    for(const search of searches){
      const entries=[...new URLSearchParams(search)];
      const out=api.paramsFor(search,DEV);
      location.search=search;
      const viaParams=api.params();
      assert.deepEqual([...viaParams],[...out]);
      if(DEV){assert.deepEqual([...out],entries);kept+=entries.length;}
      else{assert.equal(out.toString(),'');published+=[...out].length;}
    }
  }
  t.facts={publicKeys:0,switchNames:names,searches:searches.length,keptOnDevelopmentHosts:kept,keptElsewhere:published};
}

const kinds=['undefined','null','number','string','boolean','bigint','symbol','object','function'];
const typeName=['undefined','object','number','string','boolean','bigint','symbol','object','function'];
const clockNote='The ISO string of a time value has the ECMAScript layout YYYY-MM-DDTHH:mm:ss.sssZ for years 0 to 9999 and the expanded layout with a sign and six year digits otherwise. '+
  'The replay checks the layout on sample instants and the clock text for every second of one day.';
const displayNote='Values are classified by their JavaScript type. A missing own key reads the prototype chain of the values object. '+
  'The values object is a plain object, as live() makes it, so an inherited member is an Object.prototype function or object. Number.prototype.toLocaleString returns a string. '+
  'String.prototype.replace converts the callback result to a string, which throws for a symbol. Regex matching and digit grouping are checked by the replay.';
function clockModel(source){
  const tree=source.tree(hostFiles.live);
  const t=new Theory('host-clock','Station clock text and display value substitution');
  const live=local(tree,'live').initializer;
  const cut=one(live,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==='slice','clock slice');
  assert.equal(cut.expression.expression.getText(),'new Date(Date.now()).toISOString()');
  assert.equal(live.body.getText().replace(cut.getText(),'#'),'({ utc: # })');
  source.review('Station clock reading',[live],'4e2773af0731c27cad8d25faf714779b92e7f6158d40e6ee34286a3f40e92622',[...cut.arguments]);
  const [from,to]=cut.arguments.map(a=>lower(a,{}).code);
  const year=t.int('clockYear');
  t.assume(between(year,int(-271821),275760));
  const width=t.int('yearWidth',ite(between(year,0,9999),4,7));
  const field=and(eq(from,op('+',width,7)),eq(to,op('+',width,15)));
  t.prove('Within years 0 to 9999 the clock shows exactly the hours, minutes and seconds of the UTC time',implies(between(year,0,9999),field));
  t.goal('A clock after year 9999 shows part of the expanded date instead of the time',and(op('<',9999,year),not(field)),'sat','boundary');
  source.account(t,live,'live','body',{notes:clockNote+' The slice bounds are translated. The clock reads Date.now once.'});
  const fill=local(tree,'fill').initializer,rep=fill.body;
  assert(ts.isCallExpression(rep)&&rep.expression.getText()==='str.replace'&&rep.arguments.length===2);
  const cb=rep.arguments[1];
  assert(ts.isArrowFunction(cb));
  assert.equal(fill.body.getText().replace(cb.body.getText(),'#'),'str.replace(/\\{(\\w+)\\}/g, (_, k) => #)');
  source.review('Display value substitution',[fill],'bc9570216756fa1dc6b39b58224e40a14aeb3b35192ffe85c5ee0d9b2ae0b5bf',[cb.body]);
  const kind=t.int('valueKind'),val=t.int('valueCode'),own=t.bool('ownKey'),inherited=t.bool('prototypeKey');
  const reg=strings(t,'display');
  reg.code('');
  const K=name=>kinds.indexOf(name);
  t.assume(between(kind,0,kinds.length-1),eq(eq(kind,K('undefined')),eq(val,int(-1))),eq(eq(kind,K('null')),eq(val,int(-2))),eq(eq(kind,K('string')),le(0,val)),
    implies(and(ne(kind,K('undefined')),ne(kind,K('null')),ne(kind,K('string'))),le(val,int(-3))),
    implies(and(not(own),not(inherited)),eq(kind,K('undefined'))),implies(and(not(own),inherited),or(eq(kind,K('object')),eq(kind,K('function')))));
  const typeOf=select(kind,typeName.map(x=>reg.code(x)));
  const calls=new Map();
  const opaque=text=>{
    if(!calls.has(text)){const c=t.int('callResult'+calls.size);t.assume(le(0,c));calls.set(text,c);}
    return {sort:'Int',code:calls.get(text),kind:String(K('string'))};
  };
  const value=(expr,env)=>{
    const text=expr.getText(),go=e=>value(e,env);
    if(Object.hasOwn(env,text))return env[text];
    if(ts.isParenthesizedExpression(expr))return go(expr.expression);
    if(ts.isStringLiteral(expr))return {sort:'Int',code:String(reg.code(expr.text)),kind:String(K('string'))};
    if(ts.isTypeOfExpression(expr)){const v=go(expr.expression);assert(v.kind===kind);return {sort:'Int',code:typeOf,kind:String(K('string'))};}
    if(ts.isConditionalExpression(expr)){
      const c=go(expr.condition),a=go(expr.whenTrue),b=go(expr.whenFalse);
      assert.equal(c.sort,'Bool');
      return {sort:'Int',code:ite(c.code,a.code,b.code),kind:ite(c.code,a.kind,b.kind)};
    }
    if(ts.isBinaryExpression(expr)){
      const o=expr.operatorToken.getText();
      if(o==='==='||o==='!=='){const a=go(expr.left),b=go(expr.right);return {sort:'Bool',code:(o==='==='?eq:ne)(a.code,b.code)};}
      if(o==='??'){
        const a=go(expr.left),b=go(expr.right),gone=or(eq(a.kind,K('undefined')),eq(a.kind,K('null')));
        return {sort:'Int',code:ite(gone,b.code,a.code),kind:ite(gone,b.kind,a.kind)};
      }
    }
    if(ts.isCallExpression(expr))return opaque(text);
    throw new Error('Unmodelled display expression '+text);
  };
  const res=t.int('replacement',value(cb.body,{'v[k]':{sort:'Int',code:val,kind}}).code);
  const grouped=opaque("v[k].toLocaleString('en-US')").code,empty=String(reg.code(''));
  t.prove('Numbers are shown with US English digit grouping',implies(eq(kind,K('number')),eq(res,grouped)));
  t.prove('Strings and other present values are passed to the replacement unchanged',implies(le(K('string'),kind),eq(res,val)));
  t.prove('A missing or null value leaves the placeholder empty',implies(le(kind,K('null')),eq(res,empty)));
  t.goal('A placeholder named after an Object prototype member shows that member instead of an empty value',and(not(own),inherited,ne(res,empty)),'sat','boundary');
  source.account(t,cb,'fill replacement','body',{notes:displayNote});
  source.account(t,fill,'fill','shape',{notes:'Replaces every {word} placeholder through the replacement callback. '+
    'The body text is asserted with the callback body as the translated hole. The replay runs the real fill on a table and on the shipped room subtitles.'});
  return {t,tree};
}
export const hostClock=source=>clockModel(source).t;

function clockReplay(source,{t,tree}){
  let now=0;
  class Clock extends Date{static now(){return now;}}
  const {live,fill}=fragment([local(tree,'live').parent.parent,local(tree,'fill').parent.parent],['live','fill'],{Date:Clock});
  const two=n=>String(n).padStart(2,'0');
  const day=Date.UTC(2026,11,18);
  for(let s=0;s<86400;s++){
    now=day+s*1000+(s*37)%1000;
    assert.equal(live().utc,two(Math.floor(s/3600))+':'+two(Math.floor(s/60)%60)+':'+two(s%60));
  }
  const instants=[-8.64e15,-62167219200001,-62167219200000,-1,0,1e12,day+45296789,253402300799999,253402300800000,8.64e15];
  const layout=instants.map(x=>{
    now=x;
    const iso=new Date(x).toISOString(),year=new Date(x).getUTCFullYear(),w=year>=0&&year<=9999?4:7;
    assert.equal(iso[w+6],'T');assert.equal(iso[w+15],'.');assert.equal(iso.length,w+20);
    const utc=live().utc;
    assert.equal(utc===iso.slice(w+7,w+15),w===4);
    return [x,utc];
  });
  const table=[
    ['{a}',{a:1234},'1,234'],['{a} and {b}',{a:1234567.891,b:'x'},'1,234,567.891 and x'],['{missing}',{},''],['{n}',{n:null},''],['{n}',{n:undefined},''],
    ['{n}',{n:0},'0'],['{n}',{n:-1500},'-1,500'],['{n}',{n:NaN},'NaN'],['{n}',{n:Infinity},'∞'],['{s}',{s:''},''],['{s}',{s:'{t}',t:'no'},'{t}'],
    ['{b}',{b:true},'true'],['{n}',{n:5n},'5'],['{o}',{o:{toString:()=>'obj'}},'obj'],['{a}{a}',{a:'x'},'xx'],['{ a }',{a:1},'{ a }'],['{}',{},'{}'],
    ['{a-b}',{'a-b':1},'{a-b}'],['{a_1}',{a_1:2},'2'],['{{a}}',{a:'x'},'{x}'],['EARTH TIME {utc}',{utc:'12:34:56'},'EARTH TIME 12:34:56'],
  ];
  for(const [text,values,expected] of table)assert.equal(fill(text,values),expected,text);
  assert.throws(()=>fill('{s}',{s:Symbol('s')}),e=>e.name==='TypeError');
  now=day+45296789;
  const reading=live();
  assert.equal(fill('{utc}',reading),'12:34:56');
  const inherited=fill('{constructor}',reading);
  assert.equal(inherited,'function Object() { [native code] }');
  const {rooms}=furnishedRooms(source);
  const lines=Object.values(rooms).flatMap(r=>r.sub??[]);
  const placeholders=lines.flatMap(line=>line.split(/\{(\w+)\}/).filter((_,j)=>j%2));
  for(const piece of placeholders)fill('{'+piece+'}',reading);
  t.facts={secondsReplayed:86400,layout,boundaryReading:layout.find(([x])=>x===253402300800000)[1],fillCases:table.length+1,
    inheritedPlaceholder:inherited,shippedSubtitleLines:lines.length,shippedLivePlaceholders:placeholders.length};
}

const imageNote='Ordinary DOM semantics: querySelectorAll returns the matching images, attribute and listener calls return normally, '+
  'and a listener registered with the same type and function is removed by removeEventListener. The settle handler receives the image it was registered on as currentTarget. '+
  'The loop is checked for one arbitrary selected image. The statement that skips an image is translated, and no pass breaks, returns or throws, '+
  'so every selected image gets its own pass.';
function imagesModel(source){
  const tree=source.tree(hostFiles.images),settle=fn(tree,'settled'),prep=fn(tree,'prepareImages');
  const t=new Theory('host-images','Loading marks and settle listeners on article images');
  const reg=strings(t,'image');
  const visit=t.bool('imageVisited'),complete=t.bool('imageComplete');
  const env={'image.complete':flag(complete)};
  for(const n of all(tree,ts.isStringLiteral))env[n.getText()]=num(reg.code(n.text));
  all(tree,ts.isFunctionDeclaration).forEach((d,i)=>{env[d.name.text]=num(1000+i);});
  const marks=new Map(),hadAttribute=c=>{if(!marks.has(c))marks.set(c,t.bool('hadAttribute'+marks.size));return marks.get(c);};
  for(const n of all(prep,n=>ts.isCallExpression(n)&&n.expression.getText()==='image.hasAttribute'))env[n.getText()]=flag(hadAttribute(lower(n.arguments[0],env).code));
  const args=node=>all(node,n=>ts.isCallExpression(n)&&/^image\.(?:set|remove)Attribute$|^image\.(?:add|remove)EventListener$/.test(n.expression.getText())).flatMap(n=>[...n.arguments]);
  assert.equal(one(prep,ts.isForOfStatement,'image loop').expression.getText(),"root.querySelectorAll<HTMLImageElement>('img[width][height]')");
  assert.equal(local(settle,'image').initializer.getText(),'event.currentTarget as HTMLImageElement');
  const skip=one(prep,ts.isIfStatement,'image skip test');
  const added={},removed={};let pass;
  const p=guarded(t,source,prep,'prepareImages',env,'scan mark onLoad onError','1552e1d6863e4f90c212d48d90508fddbe1f36e63a7c6e18825d74b791ae8809',imageNote,{holes:[...args(prep),skip.thenStatement],step(key,f,n,pc){
    if(key==='scan'){
      const [go]=f.condition(pc,visit,n,'image');
      pass=f.walk(n.statement,go);
      const leaves=union(pass.ret,pass.fail);
      return outcome(leaves==='false'?pc:and(pc,not(leaves)),pass.ret,pass.fail);
    }
    added[key]=expression(n).arguments.map(a=>f.read(a).code);
  }});
  const s=guarded(t,source,settle,'settled',env,'image remove offLoad offError','9ebace603d2785661529afedf5fa9d9a138b6d9f5ce74045c473f1a4c9c3a0e4',imageNote,{holes:args(settle),step(key,f,n){
    if(key!=='image')removed[key]=expression(n).arguments.map(a=>f.read(a).code);
  }});
  const handler=env.settled.code,mark=added.mark[0];
  const match=(x,ys)=>or(...ys.map(y=>and(eq(x[0],y[0]),eq(x[1],y[1]))));
  const adds=[added.onLoad,added.onError],rems=[removed.offLoad,removed.offError];
  t.prove('Exactly the unfinished images without the loading mark get the mark and both settle listeners',
    occurred(p,'mark onLoad onError',and(visit,not(complete),not(hadAttribute(mark)))));
  t.prove('Skipping a finished or marked image goes on to the next image instead of leaving the loop',
    and(eq(pass.skip,and(visit,or(complete,hadAttribute(mark)))),eq(pass.next,and(visit,not(complete),not(hadAttribute(mark)))),
      not(pass.stop),not(pass.ret),not(pass.fail)));
  t.prove('Settling removes the loading mark and exactly the two listeners that preparation adds',
    and(occurred(s,'image remove offLoad offError'),eq(removed.remove[0],mark),...adds.map(a=>match(a,rems)),...rems.map(r=>match(r,adds))));
  t.prove('Preparation settles on both the load and the error outcome of an image',
    and(match([reg.code('load'),handler],adds),match([reg.code('error'),handler],adds)));
  return {t,tree};
}
export const hostImages=source=>imagesModel(source).t;

function imageReplay(source,{t,tree}){
  const {prepareImages,settled}=fragment([fn(tree,'settled'),fn(tree,'prepareImages')],['prepareImages','settled']);
  const log=[];
  class Image extends EventTarget{
    constructor(name,attrs,complete){super();this.name=name;this.attrs=new Map(Object.entries(attrs));this.complete=complete;}
    hasAttribute(k){return this.attrs.has(k);}
    setAttribute(k,v){this.attrs.set(k,String(v));}
    removeAttribute(k){this.attrs.delete(k);}
    addEventListener(type,f){log.push([this.name,'add',type,f===settled]);super.addEventListener(type,f);}
    removeEventListener(type,f){log.push([this.name,'remove',type,f===settled]);super.removeEventListener(type,f);}
  }
  const root=images=>({querySelectorAll(selector){
    assert.equal(selector,'img[width][height]');
    return images.filter(i=>i.hasAttribute('width')&&i.hasAttribute('height'));
  }});
  const size={width:'4',height:'3'};
  const loading=new Image('loading',size,false),done=new Image('done',size,true),loose=new Image('unsized',{},false);
  const marked=new Image('marked',{...size,'data-loading':''},false),broken=new Image('broken',size,false);
  prepareImages(root([loading,done,loose,marked,broken]));
  prepareImages(root([loading,done,loose,marked,broken]));
  assert.deepEqual(log,[['loading','add','load',true],['loading','add','error',true],['broken','add','load',true],['broken','add','error',true]]);
  assert.deepEqual([loading,done,loose,marked,broken].map(i=>i.hasAttribute('data-loading')),[true,false,false,true,true]);
  loading.dispatchEvent(new Event('load'));
  broken.dispatchEvent(new Event('error'));
  assert(!loading.hasAttribute('data-loading')&&!broken.hasAttribute('data-loading'));
  assert.deepEqual(log.slice(4).map(r=>r.join(' ')),['loading remove load true','loading remove error true','broken remove load true','broken remove error true']);
  loading.setAttribute('data-loading','');
  loading.dispatchEvent(new Event('error'));
  assert(loading.hasAttribute('data-loading'),'A settled image keeps no listener');
  t.facts={images:5,prepared:2,skipped:['complete','unsized','already marked'],listenerCalls:log.length};
}

function solidBrowser(){
  const solidFile=realpathSync(fileURLToPath(new URL('../node_modules/solid-js/dist/solid.js',import.meta.url)));
  const load=createRequire(solidFile),signalsFile=load.resolve('@solidjs/signals');
  const version=file=>JSON.parse(readFileSync(file,'utf8')).version;
  return {solid:load(solidFile),signals:load(signalsFile),
    versions:[version(join(dirname(solidFile),'..','package.json')),version(join(dirname(signalsFile),'..','..','package.json'))]};
}
const scenarios=['outside any owner','in a root without a provider','inside its provider','inside a nested provider of the same context',
  'inside a provider of the other context only','inside its provider around the other context','inside its provider given undefined'];
const contextExpected=[0,0,1,2,0,1,0];
function contextOutcomes(solid,signals,own,other){
  const outer=Object.freeze({provided:'outer'}),inner=Object.freeze({provided:'inner'});
  const read=()=>{
    try{const v=own.hook();return v===outer?1:v===inner?2:3;}
    catch(e){return e instanceof signals.ContextNotFoundError?0:4;}
  };
  const provide=(ctx,value,child)=>ctx({value,get children(){return child();}});
  const root=build=>solid.createRoot(dispose=>{
    let seen=5;
    const out=build(()=>{seen=read();return null;});
    if(typeof out==='function')out();
    dispose();
    return seen;
  });
  return [read(),root(leaf=>leaf()),root(leaf=>provide(own.context,outer,leaf)),root(leaf=>provide(own.context,outer,()=>provide(own.context,inner,leaf))),
    root(leaf=>provide(other.context,outer,leaf)),root(leaf=>provide(own.context,outer,()=>provide(other.context,inner,leaf))),root(leaf=>provide(own.context,undefined,leaf))];
}
export function hostContext(source){
  const t=new Theory('host-context','Content and page context hooks under the Solid browser build');
  const {solid,signals,versions}=solidBrowser();
  const hooks=[[hostFiles.content,'ContentContext','useContent','e796f5bcc11ed3630a32b70dfab806d452a6d5d8a292a7e5076db3ff78df5fcf'],[hostFiles.page,'PageContext','usePage','6776d52db24f57a42547f50817b7d66e7d8d5ecea28c712ab4db7cd7803a7f41']].map(([path,name,hookName,digest])=>{
    const tree=source.tree(path),decl=local(tree,name).parent.parent,hookDecl=local(tree,hookName),hook=hookDecl.initializer;
    assert(ts.isArrowFunction(hook)&&hook.parameters.length===0&&!ts.isBlock(hook.body));
    source.review('Context hook '+hookName,[decl,hook],digest,[hook.body]);
    const api=fragment([decl,hookDecl.parent.parent],[name,hookName],{createContext:solid.createContext,useContext:solid.useContext});
    return {hookName,node:hook,context:api[name],hook:api[hookName]};
  });
  const scenario=t.int('scenario');
  t.assume(between(scenario,0,scenarios.length-1));
  const outcomes={};
  for(const [i,h] of hooks.entries()){
    const seen=contextOutcomes(solid,signals,h,hooks[1-i]);
    outcomes[h.hookName]=seen;
    const got=t.int(h.hookName+'Outcome',select(scenario,seen));
    t.prove(h.hookName+' returns the value of its nearest own provider and fails without one',eq(got,select(scenario,contextExpected)));
    source.account(t,h.node,h.hookName,'body',{notes:'Executed with the kit solid-js '+versions[0]+' browser production build and @solidjs/signals '+versions[1]+
      ' (the site lock pins signals 2.0.4) in every listed owner configuration. The hook never inspects the provided value, so by parametricity the frozen sentinel objects stand for any provided object. '+
      'Outcome codes: 0 ContextNotFoundError, 1 the outer value, 2 the inner value. Solid context lookup beyond these configurations is assumed to follow the same nearest-provider rule.'});
  }
  t.facts={scenarios,expected:contextExpected,outcomes,solid:versions[0],signals:versions[1]};
  return t;
}

const projectionNote='In host-projection the matrix entries and frame sizes are finite reals. '+
  'Each projected coordinate is the real whose product with a positive depth is the translated numerator, so no division appears. '+
  'Parsing the transform string into numbers, NaN entries and binary64 rounding are checked by the replay only.';
const placeNote='The four-corner loop is unrolled with the reviewed corner list. Each corner has an arbitrary real depth and arbitrary real projected coordinates; '+
  'host-projection proves how the reviewed depth and coordinate initializers follow the CSS matrix3d entries, so the decision holds for every matrix. '+
  'Math.min and Math.max start from the infinite bounds of the reviewed declaration. Window sizes are finite reals. '+
  'Parsing the transform string, NaN entries and binary64 rounding are checked by the replay, which runs the real function against an independent projection.';
function placeParts(source){
  const tree=source.tree(hostFiles.place),m=fn(tree,'offScreen');
  assert.equal(m.body.statements.length,6);
  const [parse,flat,entries,start,loop,last]=m.body.statements;
  assert(ts.isIfStatement(flat)&&!flat.elseStatement&&ts.isForOfStatement(loop)&&ts.isReturnStatement(last));
  assert.equal(parse.getText(),'const m = /^matrix3d\\((.*)\\)$/.exec(frame.transform);');
  assert.equal(entries.getText(),"const e = m[1].split(',').map(Number);");
  assert.equal(start.getText(),'let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;');
  assert.equal(loop.initializer.getText(),'const [x, y]');
  const corners=loop.expression,steps=loop.statement.statements;
  assert(ts.isArrayLiteralExpression(corners)&&steps.length===7);
  const [depthStmt,behind,ratioStmt]=steps,updates=steps.slice(3).map(s=>expression(s));
  assert(ts.isVariableStatement(depthStmt)&&ts.isIfStatement(behind)&&!behind.elseStatement&&ts.isVariableStatement(ratioStmt));
  const [depth]=depthStmt.declarationList.declarations,[px,py]=ratioStmt.declarationList.declarations;
  assert.deepEqual([depthStmt.declarationList.declarations.length,depth.name.getText(),ratioStmt.declarationList.declarations.length,px.name.getText(),py.name.getText()],[1,'q',2,'sx','sy']);
  for(const d of [px,py])assert(ts.isBinaryExpression(d.initializer)&&d.initializer.operatorToken.getText()==='/'&&d.initializer.right.getText()==='q');
  for(const c of corners.elements)assert(ts.isArrayLiteralExpression(c)&&c.elements.length===2);
  return {tree,m,flat,corners,depth,behind,px,py,updates,last};
}
function projectionModel(source){
  const p=placeParts(source);
  const t=new Theory('host-projection','CSS matrix3d projection of the reader frame corners','QF_NRA');
  source.review('Reader frame corner projection',[p.m],'5a34e7c2d92ec2e44f60db9f24b635a1701d1c39d5e207080dad3714bdaac4c0',[p.corners,p.depth.initializer,p.px.initializer,p.py.initializer]);
  const E=Array.from({length:16},(_,i)=>t.real('entry'+i)),fw=t.real('frameWidth'),fh=t.real('frameHeight');
  const env={'frame.width':real(fw),'frame.height':real(fh),...Object.fromEntries(E.map((x,i)=>['e['+i+']',real(x)]))};
  const rows=p.corners.elements.map((c,i)=>{
    const [cx,cy]=c.elements.map(x=>formula(x,env)),cenv={...env,x:real(cx),y:real(cy)};
    const q=t.real('depth'+i,formula(p.depth.initializer,cenv));
    const [sx,sy]=[[p.px,'screenX'],[p.py,'screenY']].map(([d,name])=>{
      const n=t.real(name+'Numerator'+i,formula(d.initializer.left,cenv)),s=t.real(name+i);
      t.assume(implies(lt(z,q),eq(mul(s,q),n)));
      return s;
    });
    return {cx,cy,q,sx,sy};
  });
  const css=(row,cx,cy)=>add(add(mul(E[row],cx),mul(E[4+row],cy)),E[12+row]);
  const frameCorners=[[z,z],[fw,z],[z,fh],[fw,fh]];
  const same=(r,[a,b])=>and(eq(r.cx,a),eq(r.cy,b));
  t.prove('Each corner depth and projected coordinate follows the CSS matrix3d column order over the four frame corners',
    and(...frameCorners.map(c=>or(...rows.map(r=>same(r,c)))),...rows.map(r=>or(...frameCorners.map(c=>same(r,c)))),
      ...rows.map(r=>and(eq(r.q,css(3,r.cx,r.cy)),implies(lt(z,r.q),and(eq(mul(r.sx,r.q),css(0,r.cx,r.cy)),eq(mul(r.sy,r.q),css(1,r.cx,r.cy))))))));
  return {t};
}
export const hostProjection=source=>projectionModel(source).t;
function extreme(expr,env){
  const text=expr.getText();
  if(Object.hasOwn(env,text))return env[text];
  if(ts.isParenthesizedExpression(expr))return extreme(expr.expression,env);
  if(ts.isCallExpression(expr)&&['Math.min','Math.max'].includes(expr.expression.getText())){
    assert.equal(expr.arguments.length,2);
    const low=expr.expression.getText()==='Math.min',[a,b]=expr.arguments.map(x=>extreme(x,env));
    for(const [p,q] of [[a,b],[b,a]])if(p.inf!==undefined)return p.inf===(low?1:-1)?q:p;
    return real(low?ite(le(a.code,b.code),a.code,b.code):ite(le(b.code,a.code),a.code,b.code));
  }
  return real(formula(expr,Object.fromEntries(Object.entries(env).filter(([,v])=>v.inf===undefined))));
}
function placeModel(source){
  const p=placeParts(source);
  const t=new Theory('host-place','Reader frame visibility from corner depths and projected bounds','QF_NRA');
  source.review('Reader frame visibility',[p.m],'ddaa4583401193325e69b2ae271eb640f452c4801a5c279bbb6550d35b54ede8',[p.flat.expression,p.flat.thenStatement.expression,p.behind.expression,p.behind.thenStatement.expression,
    ...p.updates.map(a=>a.right),p.last.expression]);
  const W=t.real('windowWidth'),H=t.real('windowHeight'),matrix=t.bool('matrixTransform');
  const env={m:flag(matrix),width:real(W),height:real(H)};
  let box={x0:{inf:1},y0:{inf:1},x1:{inf:-1},y1:{inf:-1}};
  const rows=p.corners.elements.map((c,i)=>{
    const q=t.real('depth'+i),sx=t.real('screenX'+i),sy=t.real('screenY'+i),cenv={q:real(q),sx:real(sx),sy:real(sy)};
    const back=t.bool('behind'+i,formula(p.behind.expression,cenv,'Bool'));
    for(const a of p.updates){
      const key=a.left.getText();
      assert(Object.hasOwn(box,key)&&a.operatorToken.getText()==='=');
      box={...box,[key]:extreme(a.right,{...cenv,...box})};
    }
    return {q,back,sx,sy};
  });
  for(const k of Object.keys(box))assert(box[k].inf===undefined,'Unbounded '+k);
  const lowX=t.real('lowX',box.x0.code),highX=t.real('highX',box.x1.code),lowY=t.real('lowY',box.y0.code),highY=t.real('highY',box.y1.code);
  const wide=formula(p.last.expression,{...env,x0:real(lowX),x1:real(highX),y0:real(lowY),y1:real(highY)},'Bool');
  const hidden=t.bool('hidden',ite(formula(p.flat.expression,env,'Bool'),formula(p.flat.thenStatement.expression,env,'Bool'),
    rows.reduceRight((rest,r)=>ite(r.back,formula(p.behind.thenStatement.expression,env,'Bool'),rest),wide)));
  const extremes=(lo,hi,pick)=>and(...rows.map(r=>and(le(lo,pick(r)),le(pick(r),hi))),or(...rows.map(r=>eq(lo,pick(r)))),or(...rows.map(r=>eq(hi,pick(r)))));
  t.prove('The bounds are the smallest and largest projected corner coordinates',and(extremes(lowX,highX,r=>r.sx),extremes(lowY,highY,r=>r.sy)));
  t.prove('A transform other than matrix3d never hides the frame',implies(not(matrix),not(hidden)));
  t.prove('A matrix transform with a corner on or behind the eye plane hides the frame',implies(and(matrix,or(...rows.map(r=>le(r.q,z)))),hidden));
  t.prove('With every corner in front of the eye the frame is hidden exactly when its projected bounds cover more than four windows',
    implies(and(matrix,...rows.map(r=>lt(z,r.q))),eq(hidden,op('>',mul(sub(highX,lowX),sub(highY,lowY)),mul(mul('4.0',W),H)))));
  source.account(t,p.m,'offScreen','body',{notes:placeNote+' '+projectionNote});
  return {t,m:p.m};
}
export const hostPlace=source=>placeModel(source).t;

function hiddenSpec(frame,width,height){
  const found=/^matrix3d\((.*)\)$/.exec(frame.transform);
  if(!found)return false;
  const v=found[1].split(',').map(Number);
  const image=[[0,0],[frame.width,0],[0,frame.height],[frame.width,frame.height]].map(([x,y])=>[0,1,2,3].map(r=>v[r]*x+v[4+r]*y+v[12+r]));
  if(image.some(p=>!(p[3]>0)))return true;
  const xs=image.map(p=>p[0]/p[3]),ys=image.map(p=>p[1]/p[3]);
  return (Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys))>4*width*height;
}
function placeReplay(source,{t,m}){
  const {offScreen}=fragment([m],['offScreen']);
  const frame=transform=>({width:800,height:500,transform,reveal:1});
  const shipped=[['translate(10px, 20px)',false],['matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)',false],['matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,-1)',true],
    ['matrix3d(1,0,0,-0.01,0,1,0,0,0,0,1,0,0,0,0,1)',true],['matrix3d(20,0,0,0,0,20,0,0,0,0,1,0,0,0,0,1)',true]];
  for(const [transform,expected] of shipped)assert.equal(offScreen(frame(transform),1920,1080),expected,transform);
  const odd=['','none','matrix(1,0,0,1,0,0)','matrix3d(1,0,0,0)','matrix3d(a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p)','matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,NaN)',
    'matrix3d(NaN,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)','matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,0)'];
  let seed=20261218;
  const random=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  const span=(lo,hi)=>lo+(hi-lo)*random();
  const generated=[];
  for(let i=0;i<400;i++){
    const e=Array.from({length:16},(_,k)=>k===3||k===7?span(-0.002,0.002):k===15?span(-0.5,2):span(-3,3));
    generated.push('matrix3d('+e.map(x=>+x.toFixed(6)).join(',')+')');
  }
  let hidden=0,cases=0;
  for(const transform of [...shipped.map(s=>s[0]),...odd,...generated])for(const [w,h] of [[800,500],[1200,300],[0,0]])for(const [W,H] of [[1920,1080],[390,844]]){
    const f={width:w,height:h,transform,reveal:1},got=offScreen(f,W,H);
    assert.equal(got,hiddenSpec(f,W,H),transform);
    hidden+=got;cases++;
  }
  t.facts={shippedCases:shipped.length,cases,hidden,generatedMatrices:generated.length};
}

function insetSides(tpl){
  assert(ts.isTemplateExpression(tpl)&&tpl.templateSpans.length===1);
  const span=tpl.templateSpans[0],text=tpl.head.text+'\u0000'+span.literal.text;
  const call=/^inset\((.*)\)$/.exec(text);
  assert(call,'Unmodelled clip '+text);
  const v=call[1].trim().split(/\s+/);
  assert(v.length>=1&&v.length<=4);
  const sides=[v[0],v[1]??v[0],v[2]??v[0],v[3]??v[1]??v[0]];
  return {span,sides:sides.map(s=>s==='0'?0:s==='\u0000%'?1:s.startsWith('\u0000')?2:3)};
}
function clipModel(source){
  const tree=source.tree(hostFiles.place),arrow=local(tree,'clipOf').initializer;
  const t=new Theory('host-clip','Reveal clipping of the reader frame','QF_LIRA');
  const body=unwrap(arrow.body);
  assert(ts.isArrowFunction(arrow)&&ts.isConditionalExpression(body));
  source.review('Reader frame reveal clip',[arrow],'26087f444751892f5f28a5be726a79a35bfc6d07bf0581a02f703f5121175613',[body.condition,body.whenTrue,body.whenFalse]);
  const reveal=t.real('reveal'),hundredths=t.int('roundedPercent');
  const {span,sides}=insetSides(body.whenTrue);
  const fixed=span.expression;
  assert(ts.isCallExpression(fixed)&&ts.isPropertyAccessExpression(fixed.expression)&&fixed.expression.name.text==='toFixed'&&fixed.arguments.length===1);
  const digits=Number(lower(fixed.arguments[0],{}).code),scale=(10**digits).toFixed(1);
  const percent=t.real('clipPercent',formula(fixed.expression.expression,{reveal:real(reveal)}));
  t.assume(implies(le(z,percent),and(lt(sub(mul(scale,percent),'0.5'),op('to_real',hundredths)),le(op('to_real',hundredths),add(mul(scale,percent),'0.5')))));
  const reg=strings(t,'clip');
  reg.code('');
  const env={reveal:real(reveal),[body.whenTrue.getText()]:num(1000)};
  for(const n of all(body,ts.isStringLiteral))env[n.getText()]=num(reg.code(n.text));
  const text=t.int('clipText',lower(body,env).code);
  const inset=op('/',op('to_real',hundredths),scale),share=mul('100.0',sub(u,reveal));
  t.prove('A partial reveal clips only the bottom edge by the hidden share of the frame to a hundredth of a percent',
    implies(and(le(z,reveal),lt(reveal,u)),and(eq(text,1000),...sides.map((k,i)=>eq(k,i===2?1:0)),le(sub(inset,share),'0.005'),le(sub(share,inset),'0.005'))));
  t.prove('A complete reveal removes the clip',implies(le(u,reveal),eq(text,reg.code(''))));
  source.account(t,arrow,'clipOf','body',{notes:'The template is translated as the CSS inset() shorthand: one to four values for top, right, bottom and left. '+
    'Number.prototype.toFixed picks the integer nearest to the scaled value, the larger one on a tie, for nonnegative values below 1e21. Exact real arithmetic stands for binary64; the replay checks binary64 on a grid.'});
  return {t,tree,arrow};
}
export const hostClip=source=>clipModel(source).t;

function clipReplay(source,{t,arrow}){
  const {clipOf}=fragment([arrow.parent.parent.parent],['clipOf']);
  assert.equal(clipOf(0.25),'inset(0 0 75.00% 0)');
  assert.equal(clipOf(1),'');
  let worst=0,samples=0;
  for(let i=0;i<=9973;i++){
    const r=i/9973,text=clipOf(r);samples++;
    if(r>=1){assert.equal(text,'');continue;}
    const found=/^inset\(0 0 (\d+\.\d{2})% 0\)$/.exec(text);
    assert(found,text);
    worst=Math.max(worst,Math.abs(Number(found[1])-(1-r)*100));
  }
  assert(worst>0.004&&worst<=0.005+1e-9);
  for(const r of [1.5,Infinity])assert.equal(clipOf(r),'');
  t.facts={samples,largestRoundingError:Number(worst.toFixed(6))};
}

const articleNote='An async function turns a throw or a rejection into the rejection of its promise. The dynamic import of the views and the view data may reject, and draw may throw. '+
  'prepareImages and Map operations return normally. document.adoptNode returns its argument. The page article query returns an element or null. Promise identities are integers, zero for none.';
function articleModel(source){
  const tree=source.tree(hostFiles.article),rd=fn(tree,'render'),af=fn(tree,'articleFor');
  const t=new Theory('host-article','Adopted, drawn and cached reader articles');
  const path=t.int('path'),first=t.int('firstPath'),page=t.int('pageArticle'),drawn=t.int('drawnArticle');
  t.assume(ne(drawn,0));
  const ownInit=local(rd,'own').initializer,[adoptRet,articleRet]=all(rd,ts.isReturnStatement).map(r=>r.expression);
  const viewCall=call(rd,'viewFor'),prepCall=call(rd,'prepareImages');
  const env={path:num(path),FIRST:num(first),null:num(0),own:num(0),article:num(drawn),
    "document.querySelector('#page article.post, #page section.post-list')":num(page)};
  const stop=faults(t,'load draw','articleFailure');
  const exits=[];let requested,prepared;
  const r=guarded(t,source,rd,'render',env,'own adopt load draw prepare fresh','12e749d07be8a347f9c15df3e0c06c7608fc283dff44eec58876577df49f23b1',articleNote,{
    holes:[ownInit,adoptRet,articleRet,...viewCall.arguments,...prepCall.arguments],
    step(key,f,n,pc){
      if(key==='own')f.set('own',f.read(ownInit),pc);
      if(key==='adopt'){
        assert(ts.isCallExpression(n)&&n.expression.getText()==='document.adoptNode'&&n.arguments.length===1);
        exits.push([pc,f.read(n.arguments[0]).code]);
      }
      if(key==='fresh')exits.push([pc,f.read(n).code]);
      if(key==='draw')requested=f.read(viewCall.arguments[0]).code;
      if(key==='prepare')prepared=f.read(prepCall.arguments[0]).code;
      return stop.step(key,f,n,pc);
    }});
  const result=t.int('renderResult',exitValue(exits,'0'));
  const ownPath=and(eq(path,first),ne(page,0));
  t.prove('The first path adopts the page article without loading the article views',
    and(eq(r.did('adopt'),ownPath),eq(r.did('load'),not(ownPath)),implies(ownPath,eq(result,page))));
  t.prove('Every other article is drawn from the view data of its path and prepared before it resolves',
    and(eq(r.did('draw'),and(not(ownPath),not(stop.failed.load))),eq(r.did('prepare'),and(not(ownPath),stop.clear)),eq(r.did('fresh'),r.did('prepare')),
      eq(requested,path),eq(prepared,drawn),implies(r.did('fresh'),eq(result,drawn))));
  t.prove('Rendering rejects exactly when loading the views, loading the view data or drawing fails',eq(r.result.fail,and(not(ownPath),not(stop.clear))));
  const cached=t.int('cachedPromise'),started=t.int('startedPromise');
  t.assume(ne(started,0),ne(started,cached));
  const [decl,gate,give]=af.body.statements;
  assert(ts.isVariableStatement(decl)&&ts.isIfStatement(gate)&&ts.isReturnStatement(give)&&ts.isBlock(gate.thenStatement));
  const [startStmt,storeStmt,evictStmt]=gate.thenStatement.statements;
  const lookup=local(af,'found').initializer,startRhs=expression(startStmt).right,store=expression(storeStmt),evict=expression(evictStmt);
  assert.equal(expression(startStmt).left.getText(),'found');
  assert(ts.isPropertyAccessExpression(evict.expression)&&evict.arguments.length===1&&ts.isArrowFunction(evict.arguments[0]));
  const cb=evict.arguments[0],methods=['catch','then','finally'];
  let stored,catchOn,catchMethod;const given=[],renders=[];
  const promise=(f,x,pc)=>{
    const calls=all(x,n=>ts.isCallExpression(n)&&n.expression.getText()==='render');
    assert(calls.length<=1,'Two renders in one expression '+x.getText());
    if(!calls.length)return f.read(x);
    assert.equal(calls[0].arguments.length,1);
    const id=renders.length?t.int('laterPromise'+renders.length):started;
    if(renders.length)t.assume(ne(id,0),ne(id,cached),...renders.map(r=>ne(id,r.id)));
    renders.push({id,pc,path:f.read(calls[0].arguments[0]).code});
    return lower(x,{...f.env(),[calls[0].getText()]:num(id)});
  };
  const a=guarded(t,source,af,'articleFor',{path:num(path),FIRST:num(first),found:num(0),'known.get(path)':num(cached)},
    'lookup start remember evict give','971588b456f2b8128e99bdce6e6384e991f8448c8ff5a014bf2de4d0cb3b62e9',articleNote+' Every evaluation of render creates a new promise.',{
      holes:[lookup,startRhs,...store.arguments,evict.expression,cb,give.expression],
      step(key,f,n,pc){
        if(key==='lookup')f.set('found',promise(f,lookup,pc),pc);
        if(key==='start')f.set('found',promise(f,startRhs,pc),pc);
        if(key==='remember'){assert.equal(store.expression.getText(),'known.set');stored=store.arguments.map(x=>promise(f,x,pc).code);}
        if(key==='evict'){catchOn=promise(f,evict.expression.expression,pc).code;catchMethod=methods.indexOf(evict.expression.name.text);}
        if(key==='give')given.push(promise(f,n,pc).code);
      }});
  assert.equal(given.length,1);
  const returned=t.int('articlePromise',given[0]);
  const rendersMade=renders.length?op('+','0',...renders.map(r=>ite(r.pc,1,0))):'0';
  t.prove('A cached article promise is returned as is without rendering again',
    implies(ne(cached,0),and(eq(returned,cached),eq(rendersMade,0),not(a.did('start')),not(a.did('remember')),not(a.did('evict')))));
  t.prove('A missing path renders once, caches the promise under its path and evicts it on rejection before returning it',
    implies(eq(cached,0),and(eq(rendersMade,1),...renders.map(r=>implies(r.pc,eq(r.path,path))),occurred(a,'start remember evict'),
      eq(stored[0],path),eq(stored[1],started),eq(catchOn,started),eq(int(catchMethod),0),eq(returned,started))));
  const del=call(cb,'known.delete');
  let forgot;
  const c=guarded(t,source,cb,'articleFor.evict',{path:num(path),FIRST:num(first)},'forget','5dfc36037bffd278d381549b3253275e7765f5683b739ba41c78b8aa9400c4b7',articleNote+' The callback runs only after the cached render rejects.',{
    holes:[...del.arguments],step(key,f,n){forgot=f.read(expression(n).arguments[0]).code;}});
  t.prove('A rejected render forgets exactly the path its promise was cached under',and(c.did('forget'),eq(forgot,stored[0])));
  return {t,tree};
}
export const hostArticle=source=>articleModel(source).t;

async function articleReplay(source,{t,tree}){
  const nodes=[local(tree,'known').parent.parent,fn(tree,'render'),fn(tree,'articleFor')];
  const settle=()=>new Promise(done=>setImmediate(done));
  const outcome=p=>p.then(v=>['resolved',v],e=>['rejected',e.message]);
  const world=(page=true)=>{
    const log=[],late=[],own={id:'page article'};
    const views={
      draw(view){log.push('draw '+view.path);return {id:'drawn '+view.path};},
      viewFor(path){
        log.push('view '+path);
        if(path.startsWith('/late/'))return new Promise((ok,no)=>late.push({ok:()=>ok({path}),no:()=>no(new Error('late'))}));
        return path.startsWith('/missing/')?Promise.reject(new Error('missing')):Promise.resolve({path});
      }};
    const env={offline:false};
    const globals={FIRST:'/first/',prepareImages:el=>log.push('prepare '+el.id),
      document:{querySelector(selector){log.push('query '+selector);return page?own:null;},adoptNode(n){log.push('adopt');return n;}},
      require(spec){log.push('import '+spec);if(env.offline)throw new Error('offline');return views;}};
    return {...fragment(nodes,['articleFor'],globals,'',ts.ModuleKind.CommonJS),log,late,own,env};
  };
  const runs={};
  {
    const w=world(true),p=w.articleFor('/first/');
    assert.equal(w.articleFor('/first/'),p);
    assert.deepEqual(await outcome(p),['resolved',w.own]);
    assert.deepEqual(w.log,['query #page article.post, #page section.post-list','adopt']);
    runs.adopted=w.log.length;
  }
  {
    const w=world(false),[state,value]=await outcome(w.articleFor('/first/'));
    assert.deepEqual([state,value.id],['resolved','drawn /first/']);
    assert.deepEqual(w.log,['query #page article.post, #page section.post-list','import ./views.ts','view /first/','draw /first/','prepare drawn /first/']);
    const p=w.articleFor('/a/');
    assert.equal(w.articleFor('/a/'),p);
    assert.equal((await outcome(p))[1].id,'drawn /a/');
    assert.equal(w.articleFor('/a/'),p);
    assert.deepEqual(w.log.slice(5),['import ./views.ts','view /a/','draw /a/','prepare drawn /a/']);
    runs.drawn=w.log.length;
  }
  {
    const w=world(),p=w.articleFor('/missing/x/');
    assert.equal(w.articleFor('/missing/x/'),p);
    assert.deepEqual(await outcome(p),['rejected','missing']);
    await settle();
    const again=w.articleFor('/missing/x/');
    assert.notEqual(again,p);
    await outcome(again);await settle();
    w.env.offline=true;
    const offline=w.articleFor('/b/');
    assert.deepEqual(await outcome(offline),['rejected','offline']);
    await settle();
    w.env.offline=false;
    const online=w.articleFor('/b/');
    assert.notEqual(online,offline);
    assert.equal((await outcome(online))[1].id,'drawn /b/');
    assert.equal(w.log.filter(x=>x==='view /missing/x/').length,2);
    runs.retried=w.log.length;
  }
  {
    const w=world(),p1=w.articleFor('/late/');
    await settle();
    w.late[0].no();
    assert.deepEqual(await outcome(p1),['rejected','late']);
    await settle();
    const p2=w.articleFor('/late/');
    assert.notEqual(p2,p1);
    await settle();
    w.late[1].ok();
    assert.equal((await outcome(p2))[1].id,'drawn /late/');
    await settle();
    assert.equal(w.articleFor('/late/'),p2);
    runs.raced=w.log.length;
  }
  t.facts={scenarios:4,logLengths:runs};
}

export async function hostLogic(source){
  const classifier=classifierModel(source);classifierReplay(source,classifier);
  const switches=switchModel(source);switchReplay(source,switches);
  const clock=clockModel(source);clockReplay(source,clock);
  const images=imagesModel(source);imageReplay(source,images);
  const context=hostContext(source);
  const projection=projectionModel(source);
  const place=placeModel(source);placeReplay(source,place);
  const clip=clipModel(source);clipReplay(source,clip);
  const article=articleModel(source);await articleReplay(source,article);
  return [classifier.t,switches.t,clock.t,images.t,context,projection.t,place.t,clip.t,article.t];
}
