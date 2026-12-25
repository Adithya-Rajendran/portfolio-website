// Published facts and links: text helpers, dates, the project listing, home page selection, JSON files, heading ids, images and the link policy.
import { createHash } from 'node:crypto';
import { ts, fn, one, all, local, method } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, implies, ite, op, between } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { guarded } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { outcome } from '../lib/control.mjs';
import { documents, elements, attr, tag, textContent } from '../lib/page-schema.mjs';
import { shipped } from '../lib/arrival-replay.mjs';
import fixture from '../lib/page-inputs.json' with {type:'json'};
import { PY, DATA, MARKDOWN, IDS, PATHS, LOCATIONS, EXPERIMENTS, MEMORY, DIRECTORY, ORIGIN, UNITS, char, say, same, attempt, every, moduleOf, arrows, textModule, dataModule,
  readerModule, percent, bounded, countedList, codePoints, canonical, digest8, strings, low, halved } from '../lib/pub-load.mjs';

const D={
  order:'a5e11b522cc3256817cab8bc867903133b212ae5e4e6f699a0564296955807c2',left:'d41d5934fe863a349ff56ff0daf4a764008f94f2fb8fad66a67c6e39153cdb8f',right:'52a9c22ba3e01b9263b699015d20f0675501e05f411066f1fa35fa1aa4475be7',walk:'d9a4354f763a7522994d934f945b3fe2815455ecd15e718e4f088f7e71a31386',rank:'747d230a3e7132c824f6d078a9a90ed5885e6a7fe6d71cf6006889ad5cdfa1a9',select:'c432ae2eec9fcf7164c65979e4aed5878740768d02f559dd2eb26e3eb504d155',policy:'b0e69c80e33e4b00fe98e6046ca101c21dbbcbbe4df5331075e3d478fcd41c2f',ids:'892ffab02b5e650087ac9169f0fa25c19c6ef41771eeb9a46e5340ab505e831d',image:'b974e54d5b6a662635c7914cf4da490600d97b2548567c173037efecdc2830de',
};
const RUN='Executed from the pinned source text in a VM. The JavaScript engine is assumed to follow ECMAScript. ';
const PER_CHARACTER='The helper has no counter and looks at single characters, so its result on a longer string follows from the executed characters and short strings. ';
const SPACES=[9,10,11,12,13,28,29,30,31,32,133,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288];
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const PYTHON_QUOTE='49d9f390964c19f607ef39694970f177f6afb799238758f0d365259475215597';
const PYTHON_SAMPLE={b:[1,'x"\\\n',null,true,{},[]],a:{'\u{1F600}':1.5,'\uffff':'\u00e9</b>',z:[[]]},B:-3};
const PYTHON_PLAIN='{"b": [1, "x\\"\\\\\\n", null, true, {}, []], "a": {"\u{1F600}": 1.5, "\uffff": "\u00e9</b>", "z": [[]]}, "B": -3}';
const PYTHON_SORTED='{"B": -3, "a": {"z": [[]], "\uffff": "\u00e9</b>", "\u{1F600}": 1.5}, "b": [1, "x\\"\\\\\\n", null, true, {}, []]}';

function credit(t,source,nodes,scope,notes){
  for(const [node,name] of nodes)if(node)source.account(t,node,name,scope,{notes});
}
const {posts:POSTS,projects:PROJECTS,profile:PROFILE}=fixture.payload;

export function publishedText(source){
  const t=new Theory('pub-text','White space, words and capital letters match the earlier Python generator');
  const tree=source.tree(PY),py=textModule(source),space=new Set(SPACES);
  const isBlank=c=>space.has(c.charCodeAt(0));
  const samples=strings([' ','\n','a','.'],6);
  const trimLeft=s=>{let i=0;while(i<s.length&&isBlank(s[i]))i++;return s.slice(i);};
  const trimRight=s=>{let i=s.length;while(i>0&&isBlank(s[i-1]))i--;return s.slice(0,i);};
  const split=s=>{
    const out=[];
    let word='';
    for(const c of s)if(!isBlank(c))word+=c;else if(word){out.push(word);word='';}
    return word?[...out,word]:out;
  };
  t.prove('A character counts as white space exactly when Python counts it, for all 65536 code units',say(()=>every(UNITS,c=>py.isSpace(char(c))===space.has(c))));
  t.prove('A missing character, an empty string and two spaces are not white space',say(()=>[undefined,'','  ','\u3000\u3000'].every(s=>py.isSpace(s)===false)));
  t.prove('The patterns that trim and split match exactly the white space of isSpace, for all 65536 code units',
    say(()=>every(UNITS,c=>{
      const s=char(c),blank=space.has(c);
      return py.strip(s)===(blank?'':s)&&py.lstrip(s)===(blank?'':s)&&same(Array.from(py.words('a'+s+'b')),blank?['a','b']:['a'+s+'b']);
    })));
  t.prove('The three patterns match runs of any length, at the start, at the end and anywhere',say(()=>[['LEFT','^','+'],['RIGHT','','+$'],['RUNS','','+']].every(([k,a,z])=>
    py[k].source===new RegExp(a+'['+py.WS+']'+z).source&&py[k].flags==='')));
  t.prove('White space of up to 40 characters is removed at the ends and splits words',say(()=>every(UNITS.slice(1,41),n=>[' ','\n','\u3000'].every(c=>{
    const run=c.repeat(n);
    return py.strip(run+'a'+run+'b'+run)==='a'+run+'b'&&py.lstrip(run+'a'+run)==='a'+run&&same(Array.from(py.words(run+'a'+run+'b'+run)),['a','b']);
  }))));
  t.prove('strip removes the leading and trailing white space and nothing else, for every text of up to six of four characters',say(()=>every(samples,s=>py.strip(s)===trimRight(trimLeft(s)))));
  t.prove('lstrip removes the leading white space and nothing else, for the same texts',say(()=>every(samples,s=>py.lstrip(s)===trimLeft(s))));
  t.prove('words gives the words in order, without empty words, for the same texts',say(()=>every(samples,s=>same(Array.from(py.words(s)),split(s)))));
  t.prove('oneLine joins the words with one space each, for the same texts and for a number and null',
    say(()=>every(samples,s=>py.oneLine(s)===split(s).join(' '))&&py.oneLine(12)==='12'&&py.oneLine(null)==='null'));
  const ascii=UNITS.slice(0,128).map(c=>char(c)),upper=c=>c>='a'&&c<='z'?char(c.charCodeAt(0)-32):c,lowered=c=>c>='A'&&c<='Z'?char(c.charCodeAt(0)+32):c;
  t.prove('capitalize makes the first ASCII letter a capital and the other ASCII letters small',
    say(()=>py.capitalize('')===''&&every(ascii,a=>py.capitalize(a)===upper(a)&&every(ascii,b=>py.capitalize(a+b+b)===upper(a)+lowered(b)+lowered(b)))));
  const kinds=[...new Set([...POSTS.flatMap(p=>p.changelog.map(c=>c.kind)),PROFILE.availability.status])];
  t.prove('The words that the pages capitalize are small ASCII words',say(()=>kinds.length>0&&kinds.every(k=>/^[a-z]+$/.test(k)&&py.capitalize(k)===upper(k[0])+k.slice(1))));
  const heads=[[],[''],['a'],['ab','b'],['.','a.'],['aaaaaaa']];
  t.prove('startsWith is true exactly when one of the prefixes stands at the given place, by default the start, for every text of up to four of three characters',
    say(()=>every(strings(['a','b','.'],4),s=>heads.every(list=>py.startsWith(s,list)===list.some(p=>s.slice(0,p.length)===p)&&
      [0,1,2].every(at=>at>s.length||py.startsWith(s,list,at)===list.some(p=>s.slice(at,at+p.length)===p))))));
  const [escaped,written]=arrows(tree,5),[word]=arrows(tree,23),[prefix]=arrows(tree,35);
  credit(t,source,[[escaped,'WS code escape'],[written,'WS character']],'finite',
    RUN+'The callbacks run on the 29 codes of WS_CODES. The three patterns built from the result were tested on every code unit. The reference list is str.isspace of Python 3.12.16 over all code points, none of which lies above U+3000.');
  credit(t,source,[[fn(tree,'isSpace'),'isSpace']],'finite',RUN+'Domain: every string of one code unit, undefined, the empty string and one string of two spaces; the length test excludes every longer string.');
  credit(t,source,[[fn(tree,'strip'),'strip'],[fn(tree,'lstrip'),'lstrip'],[fn(tree,'words'),'words'],[word,'nonempty word'],[fn(tree,'oneLine'),'oneLine']],'body',
    RUN+'Every code unit was classified, and the text of the three patterns shows runs without a limit or a flag. The shape was compared with a loop on all 5461 strings of up to six characters from two white space and two other characters, and with runs of up to 40. '+
    'The general case rests on the meaning of + , ^ and $ in ECMAScript patterns without flags.');
  credit(t,source,[[fn(tree,'capitalize'),'capitalize']],'body',
    RUN+PER_CHARACTER+'Domain of the claim: ASCII text. The callers pass the kind of a changelog entry and the availability status, which tools/content.py limits to words of small letters. Python differs on some other letters.');
  credit(t,source,[[fn(tree,'startsWith'),'startsWith'],[prefix,'prefix test']],'body',RUN+'The function is a disjunction of String.prototype.startsWith over the prefixes; the replays cover empty lists, empty prefixes and places inside the string.');
  t.facts={whiteSpace:SPACES.length,capitalized:kinds.sort()};
  return t;
}

export function publishedOrder(source){
  const t=new Theory('pub-order','The order of file names and JSON keys is a total order by code point');
  const m=fn(source.tree(PY),'codePointCompare');
  const loop=one(m,ts.isForStatement,'comparison loop'),d=local(m,'d'),returns=all(m,ts.isReturnStatement),[first,rest]=returns.map(r=>r.expression);
  const la=t.int('left_length'),lb=t.int('right_length'),i=t.int('position'),xi=t.int('left_code'),yi=t.int('right_code');
  t.assume(op('<=',0,la),op('<=',0,lb),op('<=',0,i),between(xi,0,1114111),between(yi,0,1114111));
  const envOf=(a,b,k,x,y)=>({'x.length':num(a),'y.length':num(b),i:num(k),'x[i]!.codePointAt(0)!':num(x),'y[i]!.codePointAt(0)!':num(y)});
  const env=envOf(la,lb,i,xi,yi);
  let atFirst,atRest;
  const f=guarded(t,source,m,'codePointCompare',{...env,d:num(0)},'split scan difference first rest',D.order,
    'Array.from gives the code points of a string, and codePointAt their numbers from 0 to 1114111. One symbolic pass at an arbitrary position stands for the loop; the positions before it hold equal characters, because a difference returns at once. '+
    'The order claims take three arbitrary strings, of which the first differing places matter only.',
    {holes:[loop.condition,d.initializer,first,rest],step(key,g,n,pc){
      if(key==='scan')return iteration(g,n,pc,g.test(loop.condition),'common position');
      if(key==='difference')g.vars.d=g.read(d.initializer);
      if(key==='first')atFirst=low(first,g.env()).code;
      if(key==='rest')atRest=low(rest,g.env()).code;
    }});
  const inside=and(op('<',i,la),op('<',i,lb));
  t.prove('The comparison visits a position exactly while both strings have a character there',eq(f.did('difference'),inside));
  t.prove('The first position with different characters decides, and only that',eq(f.did('first'),and(inside,ne(xi,yi))));
  t.prove('At a difference the string with the smaller code point comes first',implies(f.did('first'),and(ne(atFirst,0),eq(op('<',atFirst,0),op('<',xi,yi)))));
  t.prove('Without a difference the shorter string comes first, and only strings of one length are equal',and(eq(op('<',atRest,0),op('<',la,lb)),eq(eq(atRest,0),eq(la,lb))));
  const of=(s,v)=>t.int(s+'_'+v),S=Object.fromEntries(['a','b','c'].map(s=>[s,{n:of(s,'length'),p:of(s,'at_p'),q:of(s,'at_q')}]));
  const p=t.int('p'),q=t.int('q'),{a,b,c}=S;
  for(const s of [a,b,c])t.assume(op('<=',0,s.n),between(s.p,0,1114111),between(s.q,0,1114111),implies(eq(p,q),eq(s.p,s.q)));
  const both=(x,y,k)=>and(op('<',k,x.n),op('<',k,y.n));
  const stop=(x,y,k,at)=>and(op('<=',0,k),op('<=',k,x.n),op('<=',k,y.n),implies(both(x,y,k),ne(x[at],y[at])));
  t.assume(stop(a,b,p,'p'),stop(b,c,q,'q'),implies(op('<',q,p),eq(a.q,b.q)),implies(op('<',p,q),eq(b.p,c.p)));
  const result=(x,y,k,at)=>{
    const e=envOf(x.n,y.n,k,x[at],y[at]);
    e.d=low(d.initializer,e);
    return ite(predicate(loop.condition,e),low(first,e).code,low(rest,e).code);
  };
  const ab=result(a,b,p,'p'),bc=result(b,c,q,'q'),ac=ite(op('<=',p,q),result(a,c,p,'p'),result(a,c,q,'q')),ba=result(b,a,p,'p');
  t.prove('Swapping the strings turns the order around',and(eq(op('<',ab,0),op('<',0,ba)),eq(eq(ab,0),eq(ba,0))));
  t.prove('The order is transitive for any three strings',implies(and(op('<',ab,0),op('<',bc,0)),op('<',ac,0)));
  t.prove('Two strings are equal in the order only when no character and no length differs',implies(eq(ab,0),and(eq(p,a.n),eq(p,b.n))));
  return t;
}

export function publishedSort(source){
  const t=new Theory('pub-sort','Files and JSON keys are sorted as Python sorts them');
  const {codePointCompare}=moduleOf(source,PY,{Array:{from:s=>countedList(Array.from(s)),isArray:Array.isArray}}),list=strings(['a','B','\uffff','\u{1F600}'],2);
  t.prove('The comparison gives the order of the UTF-8 bytes, for all pairs of texts of up to two of four characters, one outside the basic plane',
    say(()=>every(list,x=>every(list,y=>Math.sign(codePointCompare(x,y))===codePoints(x,y)))));
  t.prove('A sort of six names with the comparison gives the order that Python gives',
    say(()=>same(['\u{1F600}','\uffff','a','ab','','B'].sort(codePointCompare),['','B','a','ab','\uffff','\u{1F600}'])));
  t.facts={strings:list.length};
  return t;
}

export function publishedBisect(source){
  const t=new Theory('pub-bisect','The two searches find the first and the last insertion place in a sorted list');
  const tree=source.tree(PY),notes='The list is sorted and has fewer than 2^30 entries, so lo + hi stays below 2^31 and >> 1 halves it, rounded down. '+
    'One symbolic pass at an arbitrary range that satisfies the invariant stands for the loop, and one arbitrary position for all entries. The callers pass positions in one text, which JavaScript finds in rising order.';
  for(const [name,right] of [['bisectLeft',false],['bisectRight',true]]){
    const m=fn(tree,name),v=x=>t.int(name+'_'+x),n=v('length'),lo=v('lo'),hi=v('hi'),x=v('value'),j=v('position'),at=v('entry'),middle=v('middle_entry');
    const loop=one(m,ts.isWhileStatement,'search loop'),init=['lo','hi'].map(k=>local(m,k).initializer),mid=local(m,'mid').initializer;
    const writes=all(m,e=>ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken),answer=one(m,ts.isReturnStatement,'answer').expression;
    const before=y=>op(right?'<=':'<',y,x);
    const invariant=(l,h)=>and(op('<=',0,l),op('<=',l,h),op('<=',h,n),implies(op('<',j,l),before(at)),implies(op('<=',h,j),not(before(at))));
    t.assume(between(n,0,2**30-1),op('<=',0,j),op('<',j,n),invariant(lo,hi));
    const f=guarded(t,source,m,name,{lo:num(lo),hi:num(hi),x:num(x),'a.length':num(n),'a[mid]!':num(middle)},
      'start loop middle '+(right?'lower raise':'raise lower')+' answer',right?D.right:D.left,notes,
      {holes:[...init,loop.expression,mid,...writes.map(w=>w.right),answer],step(key,g,node,pc){
        if(key==='loop')return iteration(g,node,pc,g.test(loop.expression),'open range');
        if(key==='middle'){
          g.vars.mid=halved(t,mid,g.env(),name+'_mid');
          const k=g.vars.mid.code;
          t.assume(implies(op('<',j,k),op('<=',at,middle)),implies(op('<',k,j),op('<=',middle,at)),implies(eq(j,k),eq(at,middle)));
        }
        if(key==='lower'||key==='raise'){
          const w=node.expression;
          g.set(w.left.getText(),g.read(w.right),pc);
        }
      }});
    const go=f.did('middle'),end=['lo','hi'].map(k=>f.get(k)),k=f.vars.mid.code;
    const [l0,h0]=init.map(e=>lower(e,{'a.length':num(n)}).code);
    t.prove(name+' starts with the whole list',and(eq(l0,0),eq(h0,n)));
    t.prove(name+' looks only at entries of the list',implies(go,and(op('<=',0,k),op('<',k,n))));
    t.prove(name+' keeps every earlier entry on the left and every later entry on the right',implies(go,invariant(...end)));
    t.prove(name+' ends, because every pass makes the range smaller',implies(go,op('<',op('-',end[1],end[0]),op('-',hi,lo))));
    t.prove(name+(right?' returns the place after all entries that are not larger than the value':' returns the place before all entries that are not smaller than the value'),
      implies(not(go),eq(op('<',j,lower(answer,{lo:num(lo),hi:num(hi)}).code),before(at))));
  }
  const py=textModule(source),lists=strings(['0','1','2','4'],5).map(s=>[...s].map(Number)).filter(a=>a.every((y,i)=>!i||a[i-1]<=y));
  t.prove('Both searches agree with a count of the entries on every short sorted list',
    say(()=>every(lists,a=>[-1,0,1,2,3,4,5].every(y=>py.bisectLeft(countedList(a),y)===a.filter(e=>e<y).length&&py.bisectRight(countedList(a),y)===a.filter(e=>e<=y).length))));
  t.facts={lists:lists.length};
  return t;
}

export function publishedEscape(source){
  const t=new Theory('pub-escape','File addresses and HTML text are escaped completely');
  const tree=source.tree(PY),py=textModule(source);
  const scalars=[];
  for(let c=0;c<0x110000;c++)if(c<0xd800||c>0xdfff)scalars.push(String.fromCodePoint(c));
  const short=strings(['%','2','F','/','~','(','\u00e9','\u{1F600}'],3);
  t.prove('A file name of one character gets the address that Python gives it, for every Unicode character',
    say(()=>{
      const h=createHash('sha256');
      for(const c of scalars)h.update(py.quote(c)+'\n');
      return h.digest('hex')===PYTHON_QUOTE;
    }));
  t.prove('Escaping works character by character and can be undone, for every text of up to three of eight characters',say(()=>every(short,s=>py.quote(s)===percent(s)&&decodeURIComponent(py.quote(s))===s)));
  t.prove('An escaped character holds only letters, digits, dots, dashes, underscores, tildes, slashes and percent signs, for every Unicode character',
    say(()=>every(scalars,c=>/^[A-Za-z0-9_.~/%-]+$/.test(py.quote(c)))));
  t.prove('A broken surrogate stops the build instead of giving a wrong address',say(()=>['\ud800','a\udfff','\udc00\ud800'].every(s=>attempt(()=>py.quote(s)).error?.type==='URIError')));
  const want=c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#x27;'})[c]??c;
  t.prove('HTML text escapes the five special characters and changes no other, for all 65536 code units',say(()=>every(UNITS,c=>py.htmlEscape(char(c))===want(char(c)))));
  const texts=strings(['&','<','>','"',"'",'a','#',';'],4);
  t.prove('HTML text is escaped once, character by character, for every text of up to four of eight signs',say(()=>every(texts,s=>py.htmlEscape(s)===[...s].map(want).join(''))));
  t.prove('A value that is not a string is escaped as its text',say(()=>py.htmlEscape(12)==='12'&&py.htmlEscape({toString:()=>'<b>'})==='&lt;b&gt;'));
  credit(t,source,[[fn(tree,'quote'),'quote'],[arrows(tree,68)[0],'percent escape']],'body',
    RUN+PER_CHARACTER+'encodeURIComponent works by code point, so the 1112064 Unicode scalar values cover every well-formed string. The pinned digest is that of urllib.parse.quote with safe="/" in Python 3.12.16. '+
    'A name with a lone surrogate throws URIError, so nothing is written. The names come from data/assets/files.json and from file names on the disk.');
  credit(t,source,[[fn(tree,'htmlEscape'),'htmlEscape']],'body',RUN+PER_CHARACTER+'Only & and ; occur in the replacements besides letters, digits and #, and & is replaced first. The generator no longer calls it; the site tests do.');
  t.facts={scalars:scalars.length};
  return t;
}

export function publishedWalk(source){
  const t=new Theory('pub-walk','Every kind of value gets one JSON form');
  const m=local(source.tree(PY),'walk').initializer,kinds=['null','undefined','string','boolean','number','array','object'],kind=t.int('kind');
  const is=k=>eq(kind,kinds.indexOf(k)),size=t.int('size'),sorted=t.bool('sort_keys');
  t.assume(between(kind,0,kinds.length-1),op('<=',0,size));
  const f=guarded(t,source,m,'walk',{'v === null':flag(is('null')),'v === undefined':flag(is('undefined')),"typeof v === 'string'":flag(is('string')),
    "typeof v === 'boolean'":flag(is('boolean')),"typeof v === 'number'":flag(is('number')),'Array.isArray(v)':flag(is('array')),'v.length':num(size),'keys.length':num(size),sortKeys:flag(sorted)},
  'nothing text truth number padding ending separator noItems items keys noFields order fields',D.walk,
  'The values are JSON values or undefined: functions, symbols and big integers do not occur, because the values come from JSON.parse and from literals of the generator. The recursion ends because the values are finite trees. The replays of pub-json check the text of each form.');
  const table=is('object'),list=is('array'),none=eq(size,0);
  t.prove('A missing value becomes null',eq(f.did('nothing'),or(is('null'),is('undefined'))));
  t.prove('A string, a truth value and a number each get their own form',and(eq(f.did('text'),is('string')),eq(f.did('truth'),is('boolean')),eq(f.did('number'),is('number'))));
  t.prove('A list gets brackets, with a short form only when it is empty',and(eq(f.did('noItems'),and(list,none)),eq(f.did('items'),and(list,not(none)))));
  t.prove('An object gets braces, with a short form only when it is empty',and(eq(f.did('noFields'),and(table,none)),eq(f.did('fields'),and(table,not(none)))));
  t.prove('The keys are sorted exactly when the caller asks for it and there are keys',eq(f.did('order'),and(table,not(none),sorted)));
  t.prove('No value fails',not(f.result.fail));
  return t;
}

const LEAVES=[null,true,false,0,-3,1.5,1e21,'','a"\\\n</script>\u2028\u00e9\u{1F600}'];
function values(){
  const wide=xs=>[[],{},...xs.map(x=>[x]),...xs.map(x=>({k:x})),...xs.flatMap(x=>[[x,1],{b:x,a:2},{'\u{1F600}':x,'\uffff':3,'':4}])];
  const shallow=wide(LEAVES);
  return [...LEAVES,...shallow,...wide(shallow)];
}

export function publishedJson(source){
  const t=new Theory('pub-json','The JSON writer gives text that every JSON reader reads back');
  const tree=source.tree(PY),{dumps}=textModule(source),list=values();
  const settings=[{},{indent:1},{indent:2},{sortKeys:true},{indent:1,sortKeys:true}];
  t.prove('Reading the text gives the same value back, for every sample value and setting',
    say(()=>every(list,v=>settings.every(o=>canonical(JSON.parse(dumps(v,o)))===canonical(v)))));
  t.prove('The indented text is the text of JSON.stringify with that indent, for every sample value',say(()=>every(list,v=>[1,2,4].every(indent=>dumps(v,{indent})===JSON.stringify(v,null,indent)))));
  t.prove('The text for the version has its keys in the order of their code points, a comma and a space between fields and a colon and a space after a key, for every sample value',
    say(()=>every(list,v=>dumps(v,{sortKeys:true})===canonical(v))));
  t.prove('Without settings the keys keep their order, for every sample value',say(()=>every(list,v=>same(JSON.parse(dumps(v)),v)&&dumps(v)===dumps(v,{}))));
  const deep=Array.from({length:40}).reduce((v,_,i)=>i%2?[v,i]:{b:v,a:i},'end');
  t.prove('A value inside 40 lists and objects is indented and read back like any other',say(()=>[1,2].every(indent=>dumps(deep,{indent})===JSON.stringify(deep,null,indent))&&
    settings.every(o=>canonical(JSON.parse(dumps(deep,o)))===canonical(deep))&&dumps(deep,{sortKeys:true})===canonical(deep)));
  t.prove('A sample has exactly the text that Python writes',say(()=>dumps(PYTHON_SAMPLE)===PYTHON_PLAIN&&dumps(PYTHON_SAMPLE,{sortKeys:true})===PYTHON_SORTED));
  t.prove('A field without a value is written as null, so a reader finds every field',
    say(()=>dumps({a:undefined,b:[undefined]},{indent:1})==='{\n "a": null,\n "b": [\n  null\n ]\n}'&&dumps(undefined)==='null'));
  t.prove('Every string of one code unit is read back, also a broken surrogate',say(()=>every(UNITS,c=>JSON.parse(dumps(char(c)))===char(c)&&JSON.parse(dumps({[char(c)]:c}))[char(c)]===c)));
  const given=v=>v===null||['string','boolean'].includes(typeof v)||(typeof v==='number'?Number.isFinite(v):Object.values(v).every(given));
  t.prove('The shipped posts, projects and profile hold only JSON values with finite numbers, and are read back',
    say(()=>given(fixture.payload)&&canonical(JSON.parse(dumps(fixture.payload,{indent:1})))===canonical(fixture.payload)));
  const notes=RUN+'The writer treats every member of a container alike and recurs on it, so the result for other values follows by induction over the depth, an argument that is not machine-checked. The replays hold containers of up to two entries and two levels, and one value of 40 levels. Domain: JSON values and undefined. '+
    'A number that is not finite would give text that is not JSON; tools/content.py refuses such numbers. -0 becomes 0.';
  credit(t,source,[[fn(tree,'dumps'),'dumps'],[arrows(tree,87)[0],'list item'],[arrows(tree,92)[0],'object field']],'body',notes);
  t.facts={values:list.length};
  return t;
}

export function publishedDates(source){
  const t=new Theory('pub-dates','Every date is written with its own day, month and year');
  const tree=source.tree(DATA),{humanDate,SHORT_MONTHS}=dataModule(source);
  const two=n=>String(n).padStart(2,'0'),iso=(y,m,d)=>String(y).padStart(4,'0')+'-'+two(m)+'-'+two(d);
  const years=Array.from({length:9999},(_,i)=>i+1),months=MONTHS.map((_,i)=>i+1),days=Array.from({length:31},(_,i)=>i+1);
  const calendar=[];
  for(const at=new Date(Date.UTC(1900,0,1));at.getUTCFullYear()<2101;at.setUTCDate(at.getUTCDate()+1))calendar.push([at.getUTCFullYear(),at.getUTCMonth()+1,at.getUTCDate()]);
  t.prove('Every day from 1900 to 2100 is written as day, month name and year',say(()=>every(calendar,([y,m,d])=>humanDate(iso(y,m,d))===d+' '+MONTHS[m-1]+' '+y)));
  t.prove('Every month and day number gives its own name and number',say(()=>months.every(m=>days.every(d=>humanDate(iso(2026,m,d))===d+' '+MONTHS[m-1]+' 2026'))));
  t.prove('Every year of four digits gives its own number',say(()=>every(years,y=>humanDate(iso(y,12,9))==='9 December '+y)));
  t.prove('The three dates of the site test read as the test expects',say(()=>same(['2026-03-30','2026-02-01','2025-12-09'].map(humanDate),['30 March 2026','1 February 2026','9 December 2025'])));
  t.prove('The short month names are the first three letters of the months',say(()=>same(Array.from(SHORT_MONTHS),['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'])));
  credit(t,source,[[fn(tree,'humanDate'),'humanDate']],'finite',
    RUN+'The day, the month and the year are read from separate parts of the text, so all years with one day, and all months and days with one year, cover every date from 0001-01-01 to 9999-12-31. '+
    'tools/content.py checks the shape and the calendar of every date before the generator sees it. A year below 1000 loses its leading zeros.');
  credit(t,source,[[arrows(tree,10)[0],'short month']],'finite',RUN+'The callback runs on the twelve month names.');
  t.facts={calendar:calendar.length};
  return t;
}

export function publishedRank(source){
  const t=new Theory('pub-rank','The project order puts featured projects first and is a total order');
  const tree=source.tree(DATA),m=fn(tree,'listing'),key=local(m,'key').initializer,[compare]=arrows(tree,44),none=t.int('no_feature');
  const [featured,order]=key.body.elements??[],result=all(compare,ts.isReturnStatement)[0].expression;
  const P=Object.fromEntries(['a','b','c'].map(k=>[k,{feature:t.int(k+'_featured'),order:t.int(k+'_order')}]));
  for(const p of Object.values(P))t.assume(op('<=',0,p.feature),op('<',p.feature,none),op('<=',1,p.order));
  const field=(e,p)=>{
    if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.BarBarToken){
      const left=field(e.left,p);
      return ite(ne(left,0),left,field(e.right,p));
    }
    return lower(e,{'p.featured':num(p.feature),'p.order':num(p.order),Infinity:num(none)}).code;
  };
  source.review('Project rank and comparison',[key,compare],D.rank,[featured,order,result]);
  const cmp=(x,y)=>lower(result,{'x[0]':num(field(featured,x)),'x[1]':num(field(order,x)),'y[0]':num(field(featured,y)),'y[1]':num(field(order,y)),'-1':num('(- 1)')}).code;
  const {a,b,c}=P,has=p=>ne(p.feature,0);
  const ahead=(x,y)=>or(and(has(x),not(has(y))),and(has(x),has(y),op('<',x.feature,y.feature)),and(eq(x.feature,y.feature),op('<',x.order,y.order)));
  t.prove('A project comes before another exactly when it is featured and the other is not, has the smaller featured number, or has the same one and the smaller order',eq(op('<',cmp(a,b),0),ahead(a,b)));
  t.prove('Swapping two projects turns their order around',and(eq(op('<',cmp(a,b),0),op('<',0,cmp(b,a))),eq(eq(cmp(a,b),0),eq(cmp(b,a),0))));
  t.prove('The order of three projects is consistent',implies(and(op('<',cmp(a,b),0),op('<',cmp(b,c),0)),op('<',cmp(a,c),0)));
  t.prove('Two projects with different order numbers never tie',implies(ne(a.order,b.order),ne(cmp(a,b),0)));
  const ranks=PROJECTS.map(p=>p.order),features=PROJECTS.map(p=>p.featured).filter(x=>x!==null);
  t.prove('The shipped projects have different order numbers and different featured numbers, all from one',
    say(()=>[ranks,features].every(l=>new Set(l).size===l.length&&l.every(n=>Number.isInteger(n)&&n>=1))));
  credit(t,source,[[key,'listing rank'],[compare,'listing comparison']],'body',
    'featured is missing, null or a whole number from one, and order a whole number from one, as tools/content.py requires; a missing featured is the number 0 here, and Infinity a number above every featured one. Array.prototype.sort is assumed to sort by a consistent comparison and to keep ties in place.');
  return t;
}

export function publishedSelect(source){
  const t=new Theory('pub-select','The first three candidates are selected from a project list of any length');
  const tree=source.tree(DATA),m=fn(tree,'listing'),[loudTest,headTest,otherTest,restTest]=[48,50,51,52].map(l=>arrows(tree,l)[0].body);
  const some=local(m,'loud').initializer.condition,any=local(m,'first').initializer.condition,cut=one(m,n=>ts.isCallExpression(n)&&n.expression.getText().endsWith('.slice'),'cut of the candidates').arguments[1];
  const key=local(m,'key').initializer,compare=arrows(tree,44)[0],start=one(local(m,'first').initializer,ts.isElementAccessExpression,'first candidate').argumentExpression;
  source.review('Selection steps after the sort',[m],D.select,[key,compare,loudTest,some,any,headTest,start,otherTest,cut,restTest]);
  const n=t.int('projects'),loud=t.int('not_quiet'),r=t.int('rank'),b=t.int('not_quiet_before'),quiet=t.bool('is_quiet'),feature=t.int('featured'),head=t.int('featured_of_first'),limit=local(tree,'SELECTED').initializer;
  t.assume(op('<=',0,r),op('<',r,n),op('<=',0,b),op('<=',b,r),op('<=',b,loud),op('<=',op('+',b,ite(quiet,0,1)),loud),op('<=',op('-',loud,b,ite(quiet,0,1)),op('-',n,r,1)));
  t.assume(op('<=',0,feature),op('<=',0,head),implies(eq(feature,1),eq(r,0)));
  const keep=predicate(loudTest,{'p.quiet':flag(quiet)}),useLoud=predicate(some,{'quietless.length':num(loud)});
  const member=or(not(useLoud),keep),place=ite(useLoud,b,r),size=ite(useLoud,loud,n),filled=predicate(any,{'loud.length':num(size)});
  t.assume(implies(and(member,eq(place,0)),eq(head,feature)));
  const first=ite(predicate(headTest,{'p.featured':num(head)}),0,lower(start,{}).code);
  const other=predicate(otherTest,{p:num(place),first:num(first)}),room=lower(cut,{SELECTED:lower(limit,{})}).code;
  const chosen=and(filled,member,or(eq(place,first),and(other,op('<',ite(op('<',first,place),op('-',place,1),place),room))));
  const at=ite(eq(place,first),0,op('+',1,ite(op('<',first,place),op('-',place,1),place))),count=ite(filled,op('+',1,ite(op('<=',op('-',size,1),room),op('-',size,1),room)),0);
  const listed=predicate(restTest,{'selected.includes(p)':flag(chosen)});
  t.prove('A project is a candidate exactly when it is not quiet or all projects are quiet',eq(member,or(not(quiet),eq(loud,0))));
  t.prove('A candidate is selected exactly when fewer than three candidates rank before it',eq(chosen,and(member,op('<',place,3))));
  t.prove('The selected projects stand in the order of their rank',implies(chosen,eq(at,place)));
  t.prove('Three projects are selected, or all candidates when there are fewer',eq(count,ite(op('<',size,3),size,3)));
  t.prove('A project is in the second list exactly when it is not selected',eq(listed,not(chosen)));
  t.prove('The project with featured number one comes first unless it is quiet and another is not',implies(eq(feature,1),or(and(chosen,eq(at,0)),and(quiet,op('<',0,loud)))));
  t.cover('A project outside the first three is selected when quiet ones rank before it',and(chosen,op('<',5,r)));
  t.facts={selected:Number(limit.getText())};
  return t;
}

function* lists(){
  const flags=[null,1,2,3];
  for(let n=0;n<=5;n++)for(let k=0;k<8**n;k++){
    const list=[];
    let rest=k;
    for(let i=0;i<n;i++,rest=Math.floor(rest/8))list.push({slug:'p'+i,order:i+1,featured:flags[rest%4],quiet:rest%8>3?true:null});
    const used=list.map(p=>p.featured).filter(Boolean);
    if(new Set(used).size===used.length)yield list;
  }
}
function expected(projects){
  const first=(pool,test=()=>true)=>pool.filter(test).reduce((x,y)=>{
    if(!x)return y;
    const [i,j]=[x,y].map(p=>p.featured?p.featured:1000+p.order);
    return i<j?x:y;
  },null);
  const ranked=[];
  while(ranked.length<projects.length)ranked.push(first(projects.filter(p=>!ranked.includes(p))));
  const loud=ranked.filter(p=>!p.quiet),pool=loud.length?loud:ranked,selected=pool.slice(0,3);
  return [selected,ranked.filter(p=>!selected.includes(p))];
}

export function publishedListing(source){
  const t=new Theory('pub-listing','The project list shows every project once, with at most three selected ones first');
  const tree=source.tree(DATA),{listing,ordered}=dataModule(source),cases=[...lists()],slugs=l=>Array.from(l,p=>p.slug);
  const turns=l=>[l,[...l].reverse(),[...l.slice(2),...l.slice(0,2)]];
  const run=test=>every(cases,list=>turns(list).every(given=>{const [selected,rest]=listing(given);return test(Array.from(selected),Array.from(rest),given,list);}));
  t.prove('The selected projects and the others are the ones that the rank and the quiet mark give, in that order, for every list of up to five projects',
    say(()=>run((s,r,given,list)=>{const [x,y]=expected(list);return same(slugs(s),slugs(x))&&same(slugs(r),slugs(y));})));
  t.prove('Every project is listed exactly once, for the same lists',say(()=>run((s,r,given)=>s.length+r.length===given.length&&new Set([...s,...r]).size===given.length&&given.every(p=>s.includes(p)||r.includes(p)))));
  t.prove('A quiet project is selected only when all projects are quiet, for the same lists',say(()=>run((s,r,given)=>given.every(p=>p.quiet)||s.every(p=>!p.quiet))));
  t.prove('Three projects are selected when three can be, and never more, for the same lists',say(()=>run((s,r,given)=>{
    const loud=given.filter(p=>!p.quiet).length;
    return s.length===Math.min(3,loud||given.length);
  })));
  t.prove('The project with featured number one comes first unless it is quiet and another is not, for the same lists',say(()=>run((s,r,given)=>{
    const one=given.find(p=>p.featured===1);
    return !one||one.quiet&&!given.every(p=>p.quiet)||s[0]===one;
  })));
  t.prove('The caller keeps its list as it was, and any iterable works, for every list of three projects',say(()=>every(cases.filter(l=>l.length===3),l=>{
    const given=[...l].reverse(),copy=[...given],lazy=new Map(given.map(p=>[p.slug,p]));
    const got=listing(given);
    return given.every((p,i)=>p===copy[i])&&same(got.map(slugs),listing(lazy.values()).map(slugs));
  })));
  t.prove('The sitemap order is the selected projects followed by the others, for every list of up to five projects',say(()=>every(cases,l=>same(slugs(ordered(l)),listing(l).flatMap(slugs)))));
  t.prove('The home page selects the detector study, the robot pilot and the agent benchmark, in that order',
    say(()=>same(slugs(listing(PROJECTS)[0]),['driving-detection-evaluation','robot-scene-memory','local-coding-agent-benchmarks'])));
  const long=Array.from({length:40},(_,k)=>Array.from({length:12},(_,i)=>({slug:'r'+i,order:i+1,featured:k%4===i?1:null,quiet:k<12?i!==k:(i*7+k)%5<2})));
  t.prove('In forty lists of twelve projects the selected ones and the others are again those of the rank and the quiet mark',say(()=>every(long,l=>{
    const [x,y]=expected(l),[s,r]=listing([...l].reverse());
    return same(slugs(s),slugs(x))&&same(slugs(r),slugs(y));
  })));
  const six=Array.from({length:6},(_,i)=>({slug:'q'+i,order:i+1,featured:null,quiet:i===1}));
  t.prove('With six projects the fourth and later ones stay in the second list',say(()=>same(listing(six).map(slugs),[['q0','q2','q3'],['q1','q4','q5']])));
  const at=[48,50,51,52].map(l=>arrows(tree,l)[0]);
  credit(t,source,[[fn(tree,'listing'),'listing'],[at[0],'not quiet'],[at[1],'featured number one'],[at[2],'not the first one'],[at[3],'not selected'],[fn(tree,'ordered'),'ordered']],'body',
    RUN+'pub-rank proves the comparison for all numbers, and pub-select the steps after the sort for a list of any length, where filter, find and slice are read as their positions in the ranked list. It uses that at most one project has featured number one and that this project ranks first: tools/content.py refuses a repeated number, and pub-rank proves the rest. '+
    'Domain of the replays: every list of up to five projects with different featured numbers up to three, in three input orders, a list of six and forty lists of twelve. The reference picks the best remaining project again and again.');
  t.facts={lists:cases.length,selected:slugs(listing(PROJECTS)[0]),others:slugs(listing(PROJECTS)[1])};
  return t;
}

export function publishedHome(source){
  const t=new Theory('pub-home','The home page cards state the measured facts and lead to their projects');
  const tree=source.tree(DATA),{homeSelection}=dataModule(source),{exhibits,modelPath,study}=moduleOf(source,LOCATIONS,{URLSearchParams});
  const E=moduleOf(source,EXPERIMENTS,{bootFailure:''}),{shelfResults}=moduleOf(source,MEMORY);
  const home=homeSelection(PROJECTS,POSTS),card=slug=>Array.from(home.featured).find(c=>c.url==='/portfolio/'+slug+'/')??{};
  const odd=[{slug:'other',title:' A <b> title ',summary:' A & "summary" ',order:1,featured:null},{slug:'homelab',title:'Lab',summary:'',order:2,featured:null},
    {slug:'robot-scene-memory',title:'R',summary:'unused',order:3,featured:null},{slug:'driving-detection-evaluation',title:'D',summary:'unused',order:4,featured:null}];
  const mixed=homeSelection(odd,[]);
  t.prove('Each card has a title, a description of its picture, a result, a picture, an address and a model address or null, and nothing else',
    say(()=>[home,mixed].every(h=>h.featured.length===3&&h.featured.every(c=>same(Object.keys(c),['title','alt','result','image','url','inspect'])&&
      ['title','alt','image','url'].every(k=>typeof c[k]==='string'&&c[k]!=='')&&typeof c.result==='string'&&(c.inspect===null||typeof c.inspect==='string')))));
  t.prove('Each card shows the title of its own project and leads to the page of that project',
    say(()=>home.featured.every(c=>PROJECTS.some(p=>p.title===c.title&&c.url==='/portfolio/'+p.slug+'/'))&&mixed.featured.every((c,i)=>c.title===odd[i].title&&c.url==='/portfolio/'+odd[i].slug+'/')));
  t.prove('A project without a story shows its own summary and the fabrication bay',
    say(()=>same(mixed.featured[0],{title:' A <b> title ',alt:'The fabrication bay.',result:' A & "summary" ',image:'projects',url:'/portfolio/other/',inspect:null})&&mixed.featured[1].result===''));
  t.prove('The picture and the model of a card are those of the exhibit of its project',
    say(()=>[...home.featured,...mixed.featured].every(c=>{const slug=c.url.split('/')[2];return c.image===(exhibits[slug]??'projects')&&c.inspect===(exhibits[slug]?'/portfolio/?view=3d&model='+slug:null)&&c.inspect===modelPath(slug);})));
  const posts=Array.from({length:6},(_,i)=>({slug:'n'+i}));
  t.prove('The home page shows the first four posts of the given list in their order',
    say(()=>[0,1,4,5,6].every(n=>{const got=homeSelection(PROJECTS,posts.slice(0,n)).recent;return got.length===Math.min(4,n)&&got.every((p,i)=>p===posts[i]);})));
  t.prove('The shipped posts come with the newest first',say(()=>POSTS.length>4&&POSTS.every((p,i)=>!i||POSTS[i-1].published>=p.published)&&home.recent[0].slug===POSTS[0].slug));
  const robot=odd[2],alone=homeSelection([robot],[]).pilot,far=homeSelection([...odd.slice(0,2),{...odd[3],order:3},{slug:'z',title:'',summary:'',order:4},robot].map((p,i)=>({...p,order:i+1})),[]);
  t.prove('The pilot has the page, the model address and the action of the robot project, also when that project is not selected',
    say(()=>[home.pilot,alone,far.pilot].every(p=>same(p,{...study('robot-scene-memory'),path:'/portfolio/robot-scene-memory/'})&&[p.path,p.url,p.action].every(x=>typeof x==='string'&&x!==''))&&
      far.featured.every(c=>c.url!=='/portfolio/robot-scene-memory/')));
  t.prove('Without the robot project the pilot is null',say(()=>homeSelection(odd.filter(p=>p!==robot),[]).pilot===null&&homeSelection([],[]).pilot===null));
  const words=['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten'],article=slug=>PROJECTS.find(p=>p.slug===slug);
  t.prove('The detector card gives the measured frames and scores',say(()=>{
    const {result}=card('driving-detection-evaluation'),d=E.detector,frames=String(d.protocol.frames).replace(/(\d)(\d{3})$/,'$1,$2');
    return d.multi>d.reference&&d.reference>d.single&&result==='On '+frames+' KITTI frames, multi-label NMS lifted YOLO26m from '+d.single.toFixed(1)+' to '+d.multi.toFixed(1)+' AP, ahead of the NMS-free head at '+d.reference.toFixed(1)+'.';
  }));
  t.prove('The robot card gives the measured photos, and the detector missed every view that the verifier found',say(()=>{
    const {result}=card('robot-scene-memory'),p=shelfResults.pilot;
    return p.visibleClockDetections===0&&p.visibleClockVerifications===p.visibleClockPhotos&&
      result==='Given the same '+p.testPhotos+' images, my verifier found all '+words[p.visibleClockPhotos].toLowerCase()+' views of the clock the detector missed. What about a hidden object?';
  }));
  t.prove('The benchmark card gives the measured number of setups, bugs and fixes',say(()=>{
    const {result}=card('local-coding-agent-benchmarks'),runs=Array.from(E.configurations),fixes=runs.map(c=>c.fixes);
    return result===words[runs.length]+' setups fixed '+Math.min(...fixes)+' to '+Math.max(...fixes)+' of the same '+E.benchmarkTasks+' bugs on my ASUS GX10. I measured time and GPU energy for each run.'&&runs.every(c=>c.minutes>0&&c.energy>0);
  }));
  t.prove('The numbers and names of the cards stand in the shipped articles too',say(()=>{
    const [d,r,c]=['driving-detection-evaluation','robot-scene-memory','local-coding-agent-benchmarks'].map(article),fact=(p,part)=>JSON.stringify(p).includes(part),e=E.detector,lead=(e.multi-e.reference).toFixed(2);
    const fixes=Array.from(E.configurations,x=>x.fixes),n=shelfResults.pilot;
    return d.summary.includes('YOLO26m')&&d.summary.includes('KITTI')&&d.summary.includes(e.single.toFixed(2)+' to '+e.multi.toFixed(2))&&d.outcome.includes('3,769 KITTI frames')&&e.protocol.frames===3769&&d.outcome.includes('Multi-label NMS led it by '+lead+' AP')&&
      r.body.includes('one reference photo and '+n.testPhotos+' test photos')&&r.summary.includes('missed the clock in all '+words[n.visibleClockPhotos].toLowerCase()+' images where it was visible')&&r.body.includes('recognized the clock in all '+words[n.visibleClockPhotos].toLowerCase())&&
      c.summary.includes(words[fixes.length].toLowerCase()+' local coding setups the same '+E.benchmarkTasks+' tasks')&&fact(c,Math.min(...fixes)+'\u2013'+Math.max(...fixes)+' / '+E.benchmarkTasks)&&fact(c,'ASUS GX10 \u00b7 GB10')&&c.approach.includes('elapsed time, GPU energy');
  }));
  t.prove('The description of a picture names the exhibit whose model the card opens',say(()=>Array.from(home.featured).every(c=>c.alt.includes(exhibits[c.url.split('/')[2]]))&&card('local-coding-agent-benchmarks').alt.includes('GB10')));
  t.prove('Every story belongs to a shipped project, and the cards use all three',say(()=>{
    const stories=Array.from(home.featured).filter(c=>c.alt!=='The fabrication bay.'),own=Array.from(home.featured,c=>c.result);
    return stories.length===3&&new Set(own).size===3&&PROJECTS.every(p=>!own.includes(p.summary));
  }));
  credit(t,source,[[fn(tree,'homeSelection'),'homeSelection'],[arrows(tree,70)[0],'home card'],[arrows(tree,76)[0],'robot project']],'body',
    RUN+'The titles, summaries and slugs pass through unchanged, as opaque strings with spaces and markup show. exhibit, modelPath and study are the real functions of locations.ts. The three stories are compared word for word, with their numbers taken from src/content/experiments.ts and src/content/scene-memory.ts and found again in the project articles. The card says bugs where the benchmark article says tasks. Whether the records match the experiments, and whether a description matches its picture beyond the named exhibit, is outside the model.');
  t.facts={cards:home.featured.length,recent:Array.from(home.recent,p=>p.slug)};
  return t;
}

export function publishedEmployment(source){
  const t=new Theory('pub-employment','The kind of employment is shown unless the job title already says it');
  const tree=source.tree(DATA),{employment,escapeRegExp}=dataModule(source);
  t.prove('An escaped character matches itself and no other of a sample, for all 65536 code units',say(()=>every(UNITS,c=>{
    const s=char(c),r=new RegExp('^'+escapeRegExp(s)+'$','u');
    return r.test(s)&&!r.test('')&&!r.test(s+s)&&!r.test(s==='#'?'%':'#');
  })));
  t.prove('An escaped text matches exactly itself, for every text of up to three of seven signs',say(()=>{
    const list=strings(['.','*','(','[','\\','a','/'],3);
    return every(list,s=>{const r=new RegExp('^'+escapeRegExp(s)+'$','iu');return r.test(s)&&every(list.slice(0,57),o=>r.test(o)===(o===s));});
  }));
  const part=c=>c!==undefined&&/[\p{L}\p{N}_]/u.test(c);
  const holds=(title,word)=>{
    const text=title.toLowerCase(),find=word.toLowerCase();
    for(let i=0;i<=text.length;i++)if(text.startsWith(find,i)&&!part(text[i-1])&&!part(text[i+find.length]))return true;
    return false;
  };
  const titles=strings(['Intern','intern','ship','-',' ','1','_','\u00e9'],4),kinds=[['internship','Internship','Intern'],['intern','Intern','Intern'],['c++ (part-time)','C++ (part-time)','C++ (part-time)'],['INTERNSHIP','INTERNSHIP','INTERN'],['ship-intern','Ship-intern','Ship-intern']];
  t.prove('The kind is hidden exactly when the title has it as a whole word, in any case and without its ending ship, for five kinds and every title of up to four of eight pieces',
    say(()=>kinds.every(([kind,label,word])=>every(titles,title=>employment({employment:kind,title})===(holds(title,word)?null:label)))));
  t.prove('A kind with signs is compared as plain text',say(()=>{
    const e={employment:'c++ (part-time)'};
    return employment({...e,title:'Developer, C++ (Part-Time)'})===null&&employment({...e,title:'Developer, C part-time'})==='C++ (part-time)';
  }));
  t.prove('An entry without a kind shows none',say(()=>[null,undefined,''].every(k=>employment({employment:k,title:'Intern'})===null)));
  const shown=PROFILE.timeline.map(e=>[e.id,employment(e)]);
  t.prove('The shipped timeline shows Full-time for the job and hides the internship that its title names',
    say(()=>same(shown,[['sjsu-2026',null],['canonical-2024','Full-time'],['tcr-2023',null],['ucsc-2019',null]])));
  credit(t,source,[[fn(tree,'escapeRegExp'),'escapeRegExp']],'body',RUN+PER_CHARACTER+'The patterns were compiled with the u flag, as employment does, which refuses every unknown escape.');
  credit(t,source,[[fn(tree,'employment'),'employment']],'body',
    RUN+'The kind is one line of free text. The reference searches the word at every place of the title without a regular expression. Domain of the replays: five kinds with all 4681 titles of up to four pieces, and the shipped timeline. For a few letters outside these pieces the case folding of a pattern differs from small letters.');
  t.facts={titles:titles.length,shown};
  return t;
}

export function publishedRecords(source){
  const t=new Theory('pub-records','The metadata and the JSON files carry each fact from its own field');
  const tree=source.tree(DATA),data=dataModule(source),{person,credentialLd,linkAddress,jsonLdText,sha8,versioned,portfolioJson,profileJson,contactLinks}=data;
  const profile={name:' N <1> '},more={description:'d',url:'https://evil.test/',sameAs:['s']};
  t.prove('A person has the name of the profile, the address of the site and one fixed identity',
    say(()=>same(person(profile),{'@type':'Person','@id':ORIGIN+'/#person',name:' N <1> ',url:ORIGIN+'/'})));
  t.prove('Further facts about a person are added after the fixed ones and win over them',
    say(()=>same(person(profile,more),{'@type':'Person','@id':ORIGIN+'/#person',name:' N <1> ',url:'https://evil.test/',description:'d',sameAs:['s']})));
  const wanted=c=>({'@type':'EducationalOccupationalCredential',name:c.title,credentialCategory:'certification',recognizedBy:{'@type':'Organization',name:c.issuer},validFrom:c.issued_on,
    ...(c.expires_on&&c.lifetime!==true?{validUntil:c.expires_on}:{}),...(c.verification_url?{url:c.verification_url}:{})});
  const credentials=[null,undefined,'2030-01-02'].flatMap(expires_on=>[true,false,null].flatMap(lifetime=>[null,'','https://station.test/v'].map(verification_url=>
    ({title:' T ',issuer:' I ',issued_on:'2020-01-02',expires_on,lifetime,verification_url}))));
  t.prove('A credential has its title, issuer and first day, an end only when it has one and is not for life, and an address only when it has one',
    say(()=>[...credentials,...PROFILE.credentials].every(c=>same(credentialLd(c),wanted(c)))));
  const links=['https://station.test/u',null].flatMap(url=>['post-a',null].flatMap(post=>['project-b',null].map(project=>({url,post,project,file:'f c.pdf'}))));
  t.prove('A link leads to its web address, else to its post, else to its project, else to its file',
    say(()=>links.every(l=>linkAddress(l)===(l.url!==null?l.url:l.post!==null?'/blog/post-a/':l.project!==null?'/portfolio/project-b/':'../assets/files/f c.pdf'))));
  const given=[...PROJECTS.flatMap(p=>p.links),...PROFILE.talks_and_papers.flatMap(p=>p.links)];
  t.prove('Every shipped link names exactly one target',say(()=>given.length>0&&given.every(l=>['url','post','project','file'].filter(k=>l[k]).length===1)));
  const texts=[...UNITS.map(char),'</script><!-- <b> & "q" \'s\'','<!--<script>','\\u003c'],keyed=Object.fromEntries(texts.map((s,i)=>[s+i,s]));
  t.prove('The page metadata holds no opening bracket of a tag and reads back as the same facts, for every code unit',
    say(()=>[{texts},keyed].every(facts=>{const out=jsonLdText(facts);return !out.includes('<')&&same(JSON.parse(out),facts);})));
  t.prove('The page metadata is indented JSON apart from that bracket',say(()=>jsonLdText({a:['<',{b:1}]})==='{\n "a": [\n  "\\u003c",\n  {\n   "b": 1\n  }\n ]\n}'));
  const list=values();
  t.prove('The version of a value is the start of the SHA-256 digest of its sorted text, for every sample value',say(()=>every(list,v=>sha8(v)===digest8(v))&&sha8(PYTHON_SAMPLE)==='c7d90904'));
  t.prove('The order of the keys does not change the version',say(()=>sha8({a:1,b:{c:2,d:3}})===sha8({b:{d:3,c:2},a:1})));
  const read=b=>[b.toString('utf8'),JSON.parse(b.toString('utf8'))];
  t.prove('A versioned file is indented JSON with the version first, then the value under its key or its own fields, and a last line break',say(()=>{
    const value={b:' <1> ',a:['\u00e9']},[text,doc]=read(versioned('projects',[value])),[plain,own]=read(versioned(null,value));
    return same(doc,{v:digest8([value]),projects:[value]})&&text===JSON.stringify(doc,null,1)+'\n'&&same(own,{v:digest8(value),b:' <1> ',a:['\u00e9']})&&plain===JSON.stringify(own,null,1)+'\n';
  }));
  const project={slug:'s-1',name:' n ',title:' t ',summary:' u ',status:'active',started:'2024-03-05',ended:null,date_precision:'month',dates_approximate:null,types:['x'],role:' r ',technologies:['y'],featured:2,quiet:true};
  t.prove('The project file gives each fact of a project under its own name',say(()=>{
    const [a,b]=portfolioJson([project,{...project,slug:'s-2',status:'completed',started:null,featured:null,quiet:null,role:null}]);
    return same(a,{slug:'s-1',url:'/portfolio/s-1/',name:' n ',title:' t ',summary:' u ',status:'active',status_label:'Active',period:'Mar 2024 \u2013 now',year:'2024',types:['x'],role:' r ',technologies:['y'],featured:2,quiet:true})&&
      same(b,{slug:'s-2',url:'/portfolio/s-2/',name:' n ',title:' t ',summary:' u ',status:'completed',status_label:'Complete',period:null,year:null,types:['x'],role:null,technologies:['y'],featured:null,quiet:false});
  }));
  const entry={id:'e-1',kind:'work',title:' j ',organization:' o ',org_short:' os ',start_date:'2024-05-01',end_date:null,start_precision:'month',end_precision:null,is_current:true,location:' l ',employment:'full-time',summary:' y '};
  const site={name:'1',headline:'2',tagline:'3',location:'4',introduction:'5',focus_areas:['6'],availability:{status:'7',cta:'8',seeking:['9'],updated_at:'x'},
    current_curiosities:[{title:'Why?',note:'10',project:'p-1'},{title:'So.',note:null,project:null},{title:'What? So.',note:'17',project:null}],timeline:[entry,{...entry,id:'e-2',is_current:null,end_date:'2025-07-01',end_precision:'year'}],
    social_links:[{label:'A',url:'https://station.test/a',icon:1},{label:'B',url:'https://station.test/b'},{label:'C',url:'https://station.test/c'}],contact_links:['C','A'],
    contact_intro:'11',contact_invitation:'12',contact_routes:{k1:{title:'13',prompt:'14',x:0},k2:{title:'15',prompt:'16'}}};
  const facts={name:'1',headline:'2',tagline:'3',location:'4',introduction:'5',focus:['6'],availability:{status:'7',label:'8',seeking:['9']},
    curiosities:[{kind:'question',title:'Why?',note:'10',url:'/portfolio/p-1/'},{kind:null,title:'So.',note:null,url:null},{kind:null,title:'What? So.',note:'17',url:null}],
    timeline:[{id:'e-1',url:'/experience/#e-1',kind:'work',title:' j ',organization:' o ',org_short:' os ',period:'May 2024 \u2013 now',year:'2024',current:true,location:' l ',employment:'full-time',summary:' y '},
      {id:'e-2',url:'/experience/#e-2',kind:'work',title:' j ',organization:' o ',org_short:' os ',period:'May 2024 \u2013 2025',year:'2024',current:false,location:' l ',employment:'full-time',summary:' y '}],
    links:[{label:'A',url:'https://station.test/a'},{label:'B',url:'https://station.test/b'},{label:'C',url:'https://station.test/c'}],
    contact:{intro:'11',invitation:'12',links:[{label:'C',url:'https://station.test/c'},{label:'A',url:'https://station.test/a'}],routes:[{id:'k1',title:'13',prompt:'14'},{id:'k2',title:'15',prompt:'16'}]},resume:'/resume/r.pdf'};
  t.prove('The profile file gives each fact of the profile under its own name and keeps every order',say(()=>same(profileJson(site,'/resume/r.pdf'),facts)&&profileJson(site,null).resume===null));
  t.prove('The profile has no field v, so the version of its file is the computed one',say(()=>!('v' in profileJson(PROFILE,null))&&!('v' in profileJson(site,null))));
  t.prove('The contact links are the named ones in the named order, or all of them when none is named',
    say(()=>same(Array.from(contactLinks(site),l=>l.label),['C','A'])&&[[],null,undefined].every(names=>contactLinks({...site,contact_links:names})===site.social_links)));
  t.prove('Every shipped contact link exists',say(()=>PROFILE.contact_links.length>0&&PROFILE.contact_links.every(k=>PROFILE.social_links.filter(l=>l.label===k).length===1)));
  const passed=RUN+'The fields pass through unchanged, as opaque strings with spaces and markup show, and each field has its own value, so a mixed-up field fails. ';
  credit(t,source,['person','linkAddress'].map(k=>[fn(tree,k),k]),'body',passed+'SITE is a test address here. tools/content.py requires exactly one target in each link.');
  credit(t,source,[[fn(tree,'credentialLd'),'credentialLd']],'body',passed+'All combinations of a missing, empty or given end, life and address were executed.');
  credit(t,source,['jsonLdText','sha8','versioned'].map(k=>[fn(tree,k),k]),'body',
    RUN+'pub-json proves the text of dumps. In JSON text < occurs only inside strings, where \\u003c means the same character. node:crypto gives the digest. A value with a field v of its own would replace the version; the only value without a key is the profile, which has none.');
  const at=[[84,'link by label'],[85,'named link'],[133,'project facts'],[147,'curiosity facts'],[151,'timeline facts'],[157,'link facts'],[160,'contact link facts'],[161,'contact route facts']];
  credit(t,source,at.map(([line,name])=>[arrows(tree,line)[0],name]),'body',passed+'portfolioJson, profileJson, contactLinks and the period functions are accounted in proofs/furnish.mjs.');
  t.facts={values:list.length,links:given.length};
  return t;
}

export function publishedDocument(source){
  const t=new Theory('pub-document','A document keeps its own state, and its parts share it');
  const tree=source.tree(MARKDOWN),reads=[],r=readerModule(source,{reads}),{Doc,isFile,fileNames,ContentError}=r;
  const doc=one(tree,n=>ts.isClassDeclaration(n)&&n.name.text==='Doc','class Doc'),plain=new Doc();
  t.prove('A new document has a name, starts at line one and has no ids, links, files or warnings',say(()=>plain.name==='post'&&plain.firstLine===1&&plain.ids.size===0&&plain.slugs===null&&
    plain.mediaUrl==='/blog/media'&&plain.projects===null&&plain.sections.length===0&&plain.media.size===0&&plain.files.size===0&&plain.warnings.length===0));
  const slugs=new Set(['s']),projects=new Set(['p']),taken=['a','b'],full=new Doc(' n ',null,taken,slugs,'/media',projects);
  t.prove('A document takes each given setting and copies the ids that are taken',say(()=>full.name===' n '&&full.firstLine===null&&full.slugs===slugs&&full.mediaUrl==='/media'&&full.projects===projects&&
    same([...full.ids],['a','b'])&&(full.uniqueId('c'),taken.length===2)));
  t.prove('Two documents share nothing',say(()=>{const [x,y]=[new Doc(),new Doc()];x.uniqueId('a');x.warnings.push('w');x.files.set('f','g');x.media.set('m',1);x.sections.push(1);
    return y.ids.size+y.warnings.length+y.files.size+y.media.size+y.sections.length===0;}));
  t.prove('A part names its place, has no line numbers and writes its ids, files, pictures and warnings into the document',say(()=>{
    const whole=new Doc('w.md',7,[],slugs,'/media',projects),piece=whole.part('`links`');
    return piece instanceof Doc&&piece.name==='w.md, `links`'&&piece.firstLine===null&&whole.name==='w.md'&&whole.firstLine===7&&
      ['ids','slugs','mediaUrl','projects','sections','media','files','warnings'].every(k=>piece[k]===whole[k]);
  }));
  t.prove('A message names the line when there is one',say(()=>full.where(12)===' n , line 12'&&[null,undefined,0].every(l=>full.where(l)===' n ')));
  t.prove('A content error names the document, the line and the reason',say(()=>{
    const [x,y]=[12,null].map(l=>{try{full.error(l,'why');}catch(e){return e;}});
    return x instanceof ContentError&&x.message===' n , line 12: why'&&y instanceof ContentError&&y.message===' n : why';
  }));
  t.prove('Only an existing file is a file, and a missing path or a folder is none',say(()=>isFile('/data/assets/files/aa.pdf')===true&&isFile('/data/folder')===false&&isFile('/data/none')===false));
  t.prove('The original names are those of files.json, each under its stored name',
    say(()=>{const got=fileNames();return got.size===8&&got.get('bb.yaml')==='plain.yaml'&&got.get('aa.pdf')==="Report (final) #1 'é'.pdf"&&same(reads.at(-1),['/data/assets/files.json','utf8']);}));
  t.prove('The shipped files have different stored names and different original names, none empty',say(()=>{
    const list=JSON.parse(source.read('data/assets/files.json'));
    return list.length>0&&['assetId','originalFilename'].every(k=>new Set(list.map(f=>f[k])).size===list.length)&&list.every(f=>/^[A-Za-z0-9-]+\.[a-z]+$/.test(f.originalFilename));
  }));
  credit(t,source,[[fn(tree,'isFile'),'isFile']],'finite',RUN+'Domain: the three outcomes of statSync, a file, something else and an exception, on a stand-in for node:fs.');
  credit(t,source,[[fn(tree,'fileNames'),'fileNames'],[arrows(tree,23)[0],'file name pair']],'body',RUN+'node:fs is a stand-in with eight records, among them names that the link policy refuses. When a stored name occurs twice, Map keeps the last record.');
  const made=one(doc,ts.isConstructorDeclaration,'constructor');
  credit(t,source,[[made,'Doc constructor'],[method(doc,'part'),'Doc part'],[method(doc,'where'),'Doc where'],[method(doc,'error'),'Doc error']],'body',
    RUN+'The settings pass through unchanged. Line numbers start at one, so a line 0 does not occur; null means that the text has no lines of its own.');
  return t;
}

export function publishedPolicy(source){
  const t=new Theory('pub-policy','The link policy lets an address through only as one of four known kinds');
  const tree=source.tree(MARKDOWN),m=method(tree,'link'),b=name=>t.bool(name);
  const web=b('web_address'),mail=b('mail_address'),slash=b('starts_with_slash'),slashes=b('starts_with_two_slashes'),back=b('has_backslash'),asset=b('asset_address');
  const project=b('project_form'),post=b('post_form'),slug=b('names_a_project'),given=b('has_project_list'),listed=b('project_listed'),onDisk=b('project_on_disk');
  const slugs=b('has_post_list'),known=b('post_listed'),media=b('is_media'),files=b('is_files'),cached=b('names_cached'),named=b('file_listed'),exists=b('file_on_disk');
  const inner=b('name_has_slash'),reverse=b('name_has_backslash'),dot=b('name_starts_with_dot'),check=b('check_only');
  t.assume(implies(slashes,slash),implies(web,and(not(mail),not(slash),not(asset))),implies(mail,and(not(slash),not(asset))),implies(asset,not(slash)),implies(or(project,post),slash),
    not(and(project,post)),not(and(media,files)));
  const f=guarded(t,source,m,'link',{"startsWith(low, ['http://', 'https://'])":flag(web),"low.startsWith('mailto:')":flag(mail),"url.startsWith('/')":flag(slash),"url.startsWith('//')":flag(slashes),
    "url.includes('\\\\')":flag(back),"url.startsWith('../assets/files/')":flag(asset),m:flag(project),slug:flag(slug),'this.projects !== null':flag(given),'this.projects.has(slug)':flag(listed),
    "isFile(join(DATA, 'projects', slug + '.md'))":flag(onDisk),'this.slugs !== null':flag(slugs),'this.slugs.has(m[1]!)':flag(known),"m[1] !== 'media'":flag(not(media)),"m[1] !== 'files'":flag(not(files)),
    'this.names === null':flag(not(cached)),'this.names.has(file)':flag(named),"isFile(join(DATA, 'assets', 'files', file))":flag(exists),"name.includes('/')":flag(inner),"name.includes('\\\\')":flag(reverse),
    "name.startsWith('.')":flag(dot),checkOnly:flag(check)},
  'warner lowered web mail projectForm slug noProject project postForm noPost own file names unlisted original unusable keep document refused text',D.policy,
  'The string tests are opaque truths; pub-links executes each of them. The assumed exclusions follow from the first characters: an address starts with http, mailto, a slash or two dots, and no address has both the project and the post form. '+
  'The parser passes an address without white space, first with checkOnly and then without, and anchor() of pages.tsx passes addresses from the checked data.',
  {step(key,g,n,pc){
    if(key==='postForm')g.vars.m=flag(post);
    if(key==='unlisted'||key==='unusable')return outcome('false','false',pc);
  }});
  const did=k=>f.did(k),own=and(slash,not(slashes),not(back)),usable=not(or(inner,reverse,dot)),found=and(named,exists),refused=not(or(web,mail,own,asset));
  t.prove('Only an address that starts with http or https becomes a link to another site',eq(did('web'),web));
  t.prove('Only an address that starts with mailto becomes a mail link',eq(did('mail'),mail));
  t.prove('An address of this site has one slash first and no backslash',eq(or(did('project'),did('own')),own));
  t.prove('A file link needs a listed file on the disk with a usable name',eq(did('document'),and(asset,found,usable)));
  t.prove('A file link without such a file stops the build',eq(f.result.fail,and(asset,not(and(found,usable)))));
  t.prove('Every other address becomes plain text with a warning',and(eq(did('text'),refused),eq(did('refused'),refused)));
  t.prove('A project address warns exactly when the project is unknown, by the list when there is one and else by the disk',
    eq(did('noProject'),and(own,project,slug,not(ite(given,listed,onDisk)))));
  t.prove('A post address warns exactly when there is a list of posts without that post, and the name is not media or files',
    eq(did('noPost'),and(own,post,slugs,not(known),not(media),not(files))));
  t.prove('A linked file is published exactly when the link is kept and not only checked',eq(did('keep'),and(did('document'),not(check))));
  t.prove('The names of the files are read at most once',eq(did('names'),and(asset,not(cached))));
  return t;
}

const BASE='https://station.test/page/';
const away=(address,base=BASE)=>{
  const {value,error}=attempt(()=>new URL(address,base));
  return !error&&value.origin!==new URL(base).origin;
};
export function publishedLinks(source){
  const t=new Theory('pub-links','No link leaves the site unless its address says so');
  const tree=source.tree(MARKDOWN),{Doc,parseInline}=readerModule(source);
  const fresh=(set={})=>new Doc('t.md',1,[],set.slugs??null,'/blog/media',set.projects??new Set(['homelab']));
  const ask=(address,set)=>{const d=fresh(set),{value,error}=attempt(()=>d.link(address,3,set?.check));return {to:value&&Array.from(value),raw:value,error,warnings:Array.from(d.warnings),files:[...d.files]};};
  const refused=x=>x.raw===null&&x.error===null&&x.warnings.length===1;
  const alphabet=['/','\\',':','.','#','h','?'],short=strings(alphabet,5);
  const own=s=>s[0]==='/'&&s[1]!=='/'&&!s.includes('\\');
  t.prove('A short address without a scheme is a link of this site exactly when it has one slash first and no backslash',
    say(()=>every(short,s=>{const x=ask(s);return own(s)?same(x.to,[s,false])&&!x.warnings.length:refused(x);})));
  t.prove('No accepted short address leads to another site in a browser',say(()=>every(short,s=>ask(s).raw===null||!away(s))));
  const blanks=[9,10,13],leaving=UNITS.filter(c=>away('/'+char(c)+'/evil.test/'));
  t.prove('After the first slash only a slash, a backslash, a tab and a line break can lead to another site, and link refuses the first two',
    say(()=>same(leaving,[...blanks,47,92])&&every(UNITS,c=>refused(ask('/'+char(c)+'/evil.test/'))===[47,92].includes(c))));
  const flat=nodes=>Array.from(nodes).flatMap(n=>n[0]==='link'?[n]:Array.isArray(n[1])?flat(n[1]):[]);
  t.prove('The Markdown parser ends an address at white space, so no tab or line break gets into one',
    say(()=>SPACES.every(c=>flat(parseInline('[x](/'+char(c)+'/evil.test/)')).length===0)&&same(flat(parseInline('[x](/about/)')),[['link',['/about/',false],[['text','x']]]])));
  t.goal('link alone accepts a tab after the first slash, which a browser drops',say(()=>same(ask('/\t/evil.test/').to,['/\t/evil.test/',false])&&away('/\t/evil.test/')),'sat','boundary');
  const schemes=['http://','https://'],keep=' tail <&> "q" /../ ?a=1#b',cases=s=>[...s].reduce((list,c)=>list.flatMap(x=>c.toUpperCase()===c?[x+c]:[x+c,x+c.toUpperCase()]),['']);
  t.prove('A web address opens in a new tab and is passed on unchanged, in every mix of small and capital letters',
    say(()=>schemes.every(s=>cases(s).every(x=>{const y=ask(x+keep);return same(y.to,[x+keep,true])&&!y.warnings.length;}))));
  t.prove('A mail address is passed on unchanged and opens in the same tab',say(()=>cases('mailto:').every(x=>same(ask(x+keep).to,[x+keep,false]))));
  t.prove('Changing one character of a scheme gives a web address only with a letter of the other case',
    say(()=>{const d=fresh();return ['https://','http://'].every(s=>[...s].every((c,i)=>every(UNITS,u=>{
      const x=s.slice(0,i)+char(u)+s.slice(i+1)+'station.test/',web=[c,c.toUpperCase()].includes(char(u))||schemes.some(p=>x.startsWith(p));
      return (d.link(x,null,true)?.[1]===true)===web;
    })));}));
  const inside=['/%09/evil.test','/%5C/evil.test','/./','/../','/..//evil.test/','/.//evil.test/','/@evil.test','/:80','/about/?u=//evil.test'],outside=['HTTPS://EVIL.test/','https://good.test@evil.test/','https:///evil.test','http://evil.test:80/'];
  t.prove('Escapes, dots, an at sign and a port after the first slash stay on this site, in the policy and in a browser',say(()=>inside.every(s=>same(ask(s).to,[s,false])&&!ask(s).warnings.length&&!away(s))));
  t.prove('A web address in capitals, with a user name, a port or a third slash is marked as a link to another site, where a browser goes',say(()=>outside.every(s=>same(ask(s).to,[s,true])&&away(s))));
  t.goal('A web address without a host passes, although a browser cannot open it',say(()=>same(ask('https://').to,['https://',true])&&attempt(()=>new URL('https://',BASE)).error!==null),'sat','boundary');
  t.prove('A script, data, file, relative or anchor address becomes text with one warning',
    say(()=>['javascript:alert(1)','JaVaScRiPt:alert(1)','data:text/html,x','vbscript:x','//evil.test','/\\evil.test','relative/path','#frag','ftp://x',' https://station.test/','','file:///x','blob:x','http:/x','https:x','http','https','mailto','mailtoday',
      'https:evil.test','http:/evil.test','http:\\\\evil.test','/a/\\evil.test','?query',' javascript:alert(1)','java\tscript:alert(1)','\u0001https://evil.test/','\u0001//evil.test/','\u200b//evil.test/','\ufeff/about/'].every(s=>refused(ask(s)))));
  t.prove('The warning names the document, the line and the address',say(()=>same(ask('#f').warnings,['t.md, line 3: link to #f is not allowed; written as its text'])));
  t.prove('A project address gets its one usual form',say(()=>['/portfolio','/portfolio/'].every(s=>same(ask(s).to,['/portfolio/',false])&&!ask(s).warnings.length)&&
    ['/portfolio/homelab','/portfolio/homelab/'].every(s=>same(ask(s).to,['/portfolio/homelab/',false])&&!ask(s).warnings.length)));
  t.prove('An unknown project gets a warning with its name',say(()=>same(ask('/portfolio/nope/').warnings,['t.md, line 3: no project nope in data/projects/'])&&
    (d=>same(d.link('/portfolio/homelab/',null),['/portfolio/homelab/',false])&&d.warnings.length===0)(new Doc('t',null))&&(d=>(d.link('/portfolio/nope',null),d.warnings.length===1))(new Doc('t',null))));
  const posts=new Set(['here']);
  t.prove('An unknown post gets a warning with its name, and pictures and files of posts do not',
    say(()=>same(ask('/blog/gone/#a',{slugs:posts}).warnings,['t.md, line 3: no post gone for the link /blog/gone/#a'])&&
      ['/blog/here/','/blog/media/x.webp','/blog/files/x.pdf','/blog/'].every(s=>same(ask(s,{slugs:posts}).to,[s,false])&&!ask(s,{slugs:posts}).warnings.length)&&!ask('/blog/gone/').warnings.length));
  const slugged=c=>/^[a-z0-9-]$/.test(char(c));
  t.prove('A project or post name holds small letters, digits and dashes, and an address with any other character in that place is no name, for all 65536 code units',say(()=>every(UNITS,c=>{
    if(c===92)return true;
    const name='x'+char(c)+'y',a='/portfolio/'+name,b='/blog/'+name+'/',x=ask(a,{projects:new Set([name])}),y=ask(b,{slugs:posts});
    return same(x.to,[a+(slugged(c)?'/':''),false])&&!x.warnings.length&&same(y.to,[b,false])&&y.warnings.length===(slugged(c)||c===47?1:0);
  })));
  const file='../assets/files/';
  t.prove('A file link leads to the published name and publishes that file',
    say(()=>{const x=ask(file+'aa.pdf');return same(x.to,['/blog/files/'+percent("Report (final) #1 'é'.pdf"),false])&&same(x.files,[["Report (final) #1 'é'.pdf",'/data/assets/files/aa.pdf']])&&!x.warnings.length;}));
  t.prove('A file that is not listed, not on the disk or has an unusable name stops the build with its name',
    say(()=>['zz.pdf','cc.pdf','dd.pdf','ee.pdf','ff.pdf','','../../profile.json'].every(n=>{const {error}=ask(file+n);return error?.type==='ContentError'&&error.message.startsWith('t.md, line 3: file '+n+' ');})));
  t.prove('A check alone gives the same answer without a warning or a file',say(()=>['https://station.test/','/about/','/portfolio/nope/','#f',file+'aa.pdf'].every(s=>{
    const x=ask(s,{check:true});
    return same(x.raw,ask(s).raw)&&!x.warnings.length&&!x.files.length;
  })));
  t.goal('Two different files with one original name in one document share an address, and only the last is published',say(()=>{
    const d=fresh(),[x,y]=['bb.yaml','gg.pdf'].map(n=>d.link(file+n,1)[0]);
    return x===y&&d.files.size===1&&d.files.get('plain.yaml')==='/data/assets/files/gg.pdf'&&!d.warnings.length;
  }),'sat','boundary');
  t.goal('A file with an empty original name gets the address of the folder',say(()=>same(ask(file+'hh.pdf').to,['/blog/files/',false])),'sat','boundary');
  t.goal('An address of this site without a page passes without a warning',say(()=>['/nothing/','/blog/here','/about/#nothing'].every(s=>same(ask(s,{slugs:posts}).to,[s,false])&&!ask(s,{slugs:posts}).warnings.length)),'sat','boundary');
  const [silent,warned]=arrows(tree,105);
  credit(t,source,[[silent,'silent warning'],[warned,'recorded warning']],'body',
    RUN+'node:fs is a stand-in with a few listed files. The browser is assumed to follow the URL standard as the URL class of Node does: it drops tabs and line breaks and reads a backslash as a slash. '+
    'The first two characters after the slash decide the host, and the policy looks at the whole address only for a backslash, so the short addresses and the 65536 second characters cover every longer one; this last step is an argument, not a machine-checked claim. '+
    'A mail address keeps its headers. Only an author can write one: tools/content.py lets http and https addresses alone into the data files.');
  t.facts={addresses:short.length,leaving};
  return t;
}

export function publishedIds(source){
  const t=new Theory('pub-ids','A heading id is new in its document, and the search for it ends');
  const tree=source.tree(MARKDOWN),m=method(tree,'uniqueId'),n=t.int('number'),used=t.int('used_ids'),taken=t.bool('taken');
  const loop=one(m,ts.isWhileStatement,'id search'),step=one(loop,e=>ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.PlusEqualsToken,'next number');
  t.assume(op('<=',1,n),op('<=',0,used),implies(taken,op('<=',n,used)));
  const f=guarded(t,source,m,'uniqueId',{'this.ids.has(id)':flag(taken),n:num(n)},'plain base start loop count next add answer',D.ids,
    'One symbolic pass stands for the search. The candidates base, base-2, base-3 and so on differ, so when the candidate with number n is taken, at least n of the ids are used; this gives the bound. The replays of pub-headings check the text of the candidates.',
    {holes:[loop.expression,step.right],step(key,g,node,pc){
      if(key==='loop')return iteration(g,node,pc,g.test(loop.expression),'taken id');
      if(key==='count')g.set('n',num(op('+',n,g.read(step.right).code)),pc);
    }});
  t.prove('The search goes on exactly while the id is taken',eq(f.did('count'),taken));
  t.prove('Every pass tries the next number',implies(f.did('count'),eq(f.get('n'),op('+',n,1))));
  t.prove('The search ends after at most one pass for each used id',implies(f.did('count'),and(op('<=',0,op('-',used,n)),op('<',op('-',used,f.get('n')),op('-',used,n)))));
  t.prove('Every answer is recorded as used',and(eq(f.did('add'),f.did('answer')),eq(f.did('count'),f.did('next'))));
  return t;
}

export function publishedHeadings(source){
  const t=new Theory('pub-headings','Heading ids are valid, different and apart from the ids of the interface');
  const tree=source.tree(MARKDOWN),{Doc:Plain,RESERVED_PREFIXES}=readerModule(source),{RUNTIME_IDS}=moduleOf(source,IDS);
  class Doc extends Plain{
    uniqueId(text){
      const {ids}=this;
      ids.has=bounded(x=>Set.prototype.has.call(ids,x),200);
      try{
        return super.uniqueId(text);
      }finally{
        delete ids.has;
      }
    }
  }
  const plainId=s=>[...s.toLowerCase()].map(c=>c===' '?'-':/[a-z0-9-]/.test(c)?c:'').join('')||'section',alphabet=['A','b',' ','-','7','!','\u00e9'];
  const words=['A','a!','A 2','A 2 2','Next','','Room tab 1','UI SDK x'],taken=['next','page','section'],runs=[];
  const grow=list=>{runs.push(list);if(list.length<4)for(const w of words)grow([...list,w]);};
  grow([]);
  const idsOf=(list,own=taken)=>{const d=new Doc('t',1,own);return [list.map(w=>d.uniqueId(w)),d];};
  t.prove('An id is the text in small letters with dashes for spaces and without other signs, for every text of up to four of seven characters',say(()=>every(strings(alphabet,4),s=>new Doc().uniqueId(s)===plainId(s))));
  t.prove('A long heading and a heading in another script get a full id of the same form',say(()=>[('Word 7! '.repeat(400)),'x'.repeat(5000),'\u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440','\u4f60\u597d a','a'.repeat(80)+' end'].every(s=>{
    const d=new Doc(),[x,y]=[d.uniqueId(s),d.uniqueId(s)];
    return x===plainId(s)&&y===x+'-2';
  })));
  t.prove('A document and its parts never give one id twice, in every sequence of up to four of eight headings',say(()=>every(runs,l=>{
    const d=new Doc('t',1,taken),first=d.part('one'),second=first.part('two'),turn=[d,first,d,second],ids=l.map((w,i)=>Doc.prototype.uniqueId.call(turn[i],w));
    return new Set([...ids,...taken]).size===ids.length+taken.length&&first.ids===d.ids&&second.ids===d.ids;
  })));
  t.prove('All ids of a document differ from each other and from the taken ones, in the same sequences',say(()=>every(runs,l=>{const [ids]=idsOf(l);return new Set([...ids,...taken]).size===ids.length+taken.length;})));
  t.prove('Every id is recorded, so later headings avoid it, in the same sequences',say(()=>every(runs,l=>{const [ids,d]=idsOf(l);return d.ids.size===ids.length+taken.length&&ids.every(i=>d.ids.has(i));})));
  t.prove('An id holds only small letters, digits and dashes and is never empty, for a heading of one code unit and with it between two letters',
    say(()=>every(UNITS,c=>/^[a-z0-9-]+$/.test(new Doc().uniqueId(char(c)))&&/^x[a-z0-9-]*y$/.test(new Doc().uniqueId('X'+char(c)+'y')))));
  t.prove('The ids of the site test come out as the test expects',
    say(()=>same(idsOf(['Next','Lists 2','Lists','Lists','Lists 2',"It's a B: C!"],['next','page'])[0],['next-2','lists-2','lists','lists-3','lists-2-2','its-a-b-c'])));
  t.prove('A heading without letters or digits gets the id section',say(()=>['','\u00e9!','\u65e5'].every(s=>new Doc().uniqueId(s)==='section')));
  t.prove('A heading that starts like an id of the interface gets the prefix h',
    say(()=>RESERVED_PREFIXES.length===3&&['UI SDK popover reset','Room tab 0','Room panel 2'].every(s=>new Doc().uniqueId(s)==='h-'+s.toLowerCase().replaceAll(' ','-'))&&new Doc().uniqueId('Room tab')==='room-tab'));
  t.prove('A repeated heading of that kind keeps the prefix, and a heading that only contains such a word gets none',
    say(()=>same(idsOf(['Room tab 1','Room tab 1','My UI SDK note'])[0],['h-room-tab-1','h-room-tab-1-2','my-ui-sdk-note'])));
  t.prove('A heading named like a fixed id of the interface gets a number, because those ids are taken',
    say(()=>RUNTIME_IDS.length>0&&RUNTIME_IDS.every(i=>new Doc('t',1,RUNTIME_IDS).uniqueId(i.replaceAll('-',' '))===i+'-2')));
  const directory=source.tree(DIRECTORY),tabs=all(directory,ts.isJsxAttribute).filter(a=>a.name.getText()==='id').map(a=>a.initializer.getText());
  source.record('Ids of the directory tabs and panels',[directory]);
  const rooms=["{'room-tab-' + i()}",'"room-panel-0"','"room-panel-1"','"room-panel-2"'];
  t.prove('The directory gives its tabs and panels ids with the reserved prefixes',say(()=>rooms.every(x=>tabs.includes(x))));
  t.goal('A second heading Room tab or Room panel gets an id of the directory',
    say(()=>rooms.every(x=>tabs.includes(x))&&same(idsOf(['Room tab','Room tab'],RUNTIME_IDS)[0],['room-tab','room-tab-2'])&&same(idsOf(['Room panel','Room panel'],RUNTIME_IDS)[0],['room-panel','room-panel-2'])),'sat','boundary');
  credit(t,source,[[arrows(tree,75)[0],'reserved prefix']],'body',
    RUN+'pub-ids proves for any text and any taken ids that the search ends with an id that is not used. Domain of the replays: every sequence of up to four of eight headings with three taken ids, every single code unit, and the ids of src/pages/site/ids.ts. build.ts adds RUNTIME_IDS and the ids of index.html to the taken ids of every published document.');
  t.facts={sequences:runs.length,runtimeIds:RUNTIME_IDS.length};
  return t;
}

export function publishedPicture(source){
  const t=new Theory('pub-picture','A picture stops the build when it is missing, and offers widths only with a hint');
  const tree=source.tree(MARKDOWN),m=method(tree,'image'),missing=t.bool('missing'),smaller=t.int('smaller_widths');
  t.assume(between(smaller,0,3));
  const f=guarded(t,source,m,'image',{src:flag(not(missing)),'smaller.length':num(smaller)},'path unlisted size names adder whole widths set hint answer',D.image,
    'imageFile, displaySize and mediaNames of images.ts are assumed to give the path of an existing picture or null, its shown width and height as whole numbers from 1 to 1600, and a different file name for each width. pyRound of images.ts is the real function.',
    {step(key,g,n,pc){if(key==='unlisted')return outcome('false','false',pc);}});
  t.prove('A picture that is not in the data stops the build',and(eq(f.result.fail,missing),eq(f.did('unlisted'),missing)));
  t.prove('A picture offers several widths and a size hint exactly when a smaller one is worth it',and(eq(f.did('set'),and(not(missing),op('<',0,smaller))),eq(f.did('set'),f.did('hint'))));
  return t;
}

export function publishedImage(source){
  const t=new Theory('pub-image','A picture names a published file for each width it offers'),tree=source.tree(MARKDOWN);
  const box=[1600,900],{Doc}=readerModule(source,{sizes:box}),widths=Array.from({length:1600},(_,i)=>i+1);
  const heights=w=>[...new Set([1,2,7,w,900,1600])];
  const name=w=>'p 1.png'+(w===undefined?'':'.'+w+'w')+' &.webp';
  function shot(w,h,icon,media='/media'){
    box[0]=w;box[1]=h;
    const d=new Doc('t',1,[],null,media);
    return {image:d.image('p 1.png',4,icon),files:[...d.media]};
  }
  const scan=test=>every(widths,w=>heights(w).every(h=>[undefined,52].every(icon=>test(shot(w,h,icon),w,h,icon))));
  const offered=(w,icon)=>(icon?[64,112,160]:[480,800,1120]).filter(x=>10*x<9*w);
  t.prove('The picture has its shown size and the address of its own published file, for every width and six heights',say(()=>scan(({image,files},w,h)=>
    image.width===w&&image.height===h&&image.src==='/media/'+percent(name())&&same(files[0],['media/'+name(),['/data/assets/images/p 1.png',[w,h]]]))));
  t.prove('The smaller widths are those of the list that stay below nine tenths of the picture, in rising order before the whole width',say(()=>scan(({image},w,h,icon)=>{
    const list=offered(w,icon);
    return list.length?image.srcset===[...list.map(x=>'/media/'+percent(name(x))+' '+x+'w'),'/media/'+percent(name())+' '+w+'w'].join(', '):!('srcset' in image)&&!('sizes' in image);
  })));
  t.prove('Each offered width is published once, in the shape of the picture to the nearest pixel and at least one pixel high, for every width and six heights',say(()=>scan(({files},w,h,icon)=>{
    const list=offered(w,icon);
    return files.length===list.length+1&&list.every((x,i)=>{
      const [path,[from,[fw,fh]]]=files[i+1];
      return path==='media/'+name(x)&&from==='/data/assets/images/p 1.png'&&fw===x&&Number.isInteger(fh)&&fh>=1&&(2*Math.abs(fh*w-x*h)<=w||fh===1&&2*x*h<=w);
    });
  })));
  const hint=w=>'(max-width: 545px) 89vw, (max-width: 760px) calc(100vw - 60px), '+Math.min(w,700)+'px';
  t.prove('An icon states its fixed size and a picture its share of the window',say(()=>scan(({image},w,h,icon)=>!offered(w,icon).length||image.sizes===(icon?'52px':hint(w)))));
  t.prove('The size hint fits the page, whose text is 760 pixels wide with its margins',say(()=>/html:not\(\.station\) #page \{[^}]*max-width: 760px;/.test(source.read('src/styles/page.css'))&&hint(1600).endsWith(' '+(760-60)+'px')&&shot(1600,900).image.sizes===hint(1600)));
  t.prove('A missing picture is named in the error with its line',say(()=>{const {error}=attempt(()=>new Doc('t',1).image('missing.png',4));return error?.type==='ContentError'&&error.message==='t, line 4: image missing.png is not in data/assets/images/';}));
  const inner=[[90,'publish a width'],[96,'smaller width'],[98,'width candidate']].map(([l,k])=>[arrows(tree,l)[0],k]);
  credit(t,source,inner,'body',RUN+'Domain: every width from 1 to 1600 with six heights, as picture and as icon. The address is quoted and the published path is not, so a server finds the file after it decodes the address. A different height changes only the rounded heights.');
  return t;
}

export function publishedPages(source){
  const t=new Theory('pub-pages','Every link of the shipped pages leads to a page, a file, an existing place or a web address');
  const {build,record}=documents(source),files=shipped(source,'public'),{RUNTIME_IDS,RESERVED_PREFIXES}=moduleOf(source,IDS),{listing}=dataModule(source);
  for(const path of Object.keys(build.assets))if(path.endsWith('.yaml'))source.read(path);
  const site=local(source.tree(PATHS),'SITE').initializer.text,links=[];
  for(const route of record.routes)for(const a of record.html[route].anchors){
    const {value}=attempt(()=>new URL(a.href,new URL(record.html[route].base,site+route)));
    links.push({route,href:a.href,url:value});
  }
  const own=links.filter(l=>l.url?.origin===site),path=l=>decodeURIComponent(l.url.pathname),page=l=>record.html[path(l)];
  const lost=own.filter(l=>!page(l)&&!build.outputs.has(path(l).slice(1))&&!files.has('public'+path(l)));
  t.prove('Every link of this site leads to a generated page or a shipped file',say(()=>own.length>100&&lost.length===0));
  const places=own.filter(l=>l.url.hash),dead=places.filter(l=>page(l)?!page(l).secondIds.includes(decodeURIComponent(l.url.hash.slice(1))):!path(l).endsWith('.pdf')||!/^#page=[1-9]\d*$/.test(l.url.hash));
  t.prove('Every link to a place on a page finds that id there, or a page number of a PDF file',say(()=>places.length>0&&dead.length===0));
  t.prove('Every other link is an https address',say(()=>links.length>own.length&&links.every(l=>l.url&&(l.url.origin===site||l.url.protocol==='https:'))));
  const inner=record.routes.map(r=>[r,elements(build.pages.get(r).document,e=>attr(e,'id')==='page').flatMap(e=>elements(e).map(n=>attr(n,'id')).filter(Boolean))]);
  t.prove('No id inside a shipped article is an id of the interface',say(()=>inner.some(([,ids])=>ids.length>10)&&
    inner.every(([,ids])=>ids.every(i=>!RUNTIME_IDS.includes(i)&&RESERVED_PREFIXES.length===3&&!RESERVED_PREFIXES.some(p=>i.startsWith(p)))&&new Set(ids).size===ids.length)));
  const pictures=record.routes.slice(7).flatMap(r=>tag(build.pages.get(r).document,'img')).flatMap(n=>[attr(n,'src'),...(attr(n,'srcset')??'').split(', ').filter(Boolean).map(s=>s.split(' ')[0])]).filter(s=>/^\/(?:blog\/)?media\//.test(s));
  t.prove('Every picture of a post or project page is a published file, in each width it offers',say(()=>pictures.length>10&&pictures.every(s=>build.outputs.has(decodeURIComponent(s).slice(1)))));
  const versions=['blog/index.json','portfolio/index.json','profile.json'].map(k=>JSON.parse(build.outputs.get(k).toString('utf8')));
  t.prove('The version in each JSON file is the digest of the facts in it',say(()=>versions.every((doc,i)=>{const {v,...facts}=doc;return v===digest8(i===0?facts.posts:i===1?facts.projects:facts);})));
  const times=record.routes.flatMap(r=>tag(build.pages.get(r).document,'time')).map(n=>[attr(n,'datetime'),textContent(n).trim()]).filter(([,s])=>/^\d+ [A-Z]/.test(s));
  t.prove('Every full date on a page is the date in its own markup',say(()=>times.length>5&&times.every(([iso,s])=>{const [y,mo,d]=iso.split('-').map(Number);return s===d+' '+MONTHS[mo-1]+' '+y;})));
  const shown=Array.from(record.html['/portfolio/'].anchors,a=>/^\/portfolio\/([a-z0-9-]+)\/$/.exec(a.href)?.[1]).filter(Boolean);
  t.prove('The project page links to every project in the order of the listing',say(()=>same([...new Set(shown)],listing(PROJECTS).flat().map(p=>p.slug))));
  t.facts={links:links.length,own:own.length,places:places.length,pictures:pictures.length,dates:times.length};
  return t;
}

const builders=[publishedText,publishedOrder,publishedSort,publishedBisect,publishedEscape,publishedWalk,publishedJson,publishedDates,publishedRank,publishedSelect,publishedListing,publishedHome,publishedEmployment,publishedRecords,
  publishedDocument,publishedPolicy,publishedLinks,publishedIds,publishedHeadings,publishedPicture,publishedImage,publishedPages];
export function publishedFacts(source){
  return builders.map(build=>build(source));
}
