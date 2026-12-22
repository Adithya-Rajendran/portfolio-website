// Canvas helpers in src/engine/kit: the 2D canvas and its texture, letter spacing, line breaks, shortened text and the recorder of changed areas.
import * as THREE from 'three';
import posix from 'node:path/posix';
import { Theory, and, or, not, implies, ite, eq, ne, op } from '../lib/logic.mjs';
import { ts, fn, local, one, all, fragment } from '../lib/source.mjs';
import { union, outcome } from '../lib/control.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { furnishedRooms } from '../lib/catalog.mjs';
import { Run, Words, Int, Real, Bool, Ext, Id, Word, Str, Rec, List, NONE, atom, bool, execute, evaluate, follow } from '../lib/cnv-eval.mjs';
import { canvasFile, dirtyFile, dirtyTest, documentDouble, Raster, recorder, recorderNode, contextApi, compare, repaint, drawings, siteTests } from '../lib/cnv-canvas.mjs';

const le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b),add=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b);
const literal=v=>v?.sort==='Str'&&v.parts.every(p=>typeof p==='string')?v.parts.join(''):undefined;
const shape=v=>v?.sort==='Str'?v.parts.map(p=>typeof p==='string'?JSON.stringify(p):p.atom).join(' '):'?';
const attempt=f=>{try{return {value:f()};}catch(e){return {error:String(e?.message??e)};}};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const none=Int(0),zero=Real('0.0');

export function cnvContext(source){
  const t=new Theory('cnv-context','A new canvas of the given size on every call');
  const tree=source.tree(canvasFile),m=fn(tree,'canvas2d');
  const earlier=t.int('elementsBefore'),later=t.int('elementsBeforeLaterCall'),available=t.bool('contextAvailable');
  const given=Object.fromEntries(['width','height'].map(k=>[k,[t.bool(k+'Given'),t.int(k+'Argument')]]));
  function page(before){
    const p={elements:[]};
    p.calls={
      'document.createElement':([tag],pc)=>{
        const size={width:Int(300),height:Int(150)},id=add(before,p.elements.length+1);
        p.elements.push({id,size,tag,pc});
        return Rec({width:{read:()=>size.width},height:{read:()=>size.height}},{code:id,size,write:(k,v,at)=>{size[k]=p.run.pick(at,v,size[k]??NONE);}});
      },
      'Object.assign':([target,values],pc)=>{for(const [k,v] of Object.entries(values?.fields??{}))target?.write?.(k,v,pc);return target;},
      '.getContext':([kind,...settings],pc,node,canvas)=>{
        const own=canvas?.code!==undefined&&literal(kind)==='2d'&&!settings.length;
        p.run.emit('context',pc,{canvas:canvas?.code??'0',own,size:{...canvas?.size}});
        return Id(own?ite(available,canvas.code,'0'):p.run.fresh('Int','other'));
      },
      'new Error':([message])=>Rec({message}),
    };
    p.start=run=>{p.run=run;for(const [i,k] of ['width','height'].entries())run.env[k]=run.param(m.parameters[i],given[k][0],Int(given[k][1]));};
    return p;
  }
  t.assume(le(0,earlier));
  const first=page(earlier);
  const run=execute(t,source,m,'canvas2d','bb841d2d196c4149012be3528d594da7c841b40a5f80f915fb1bd73f3f8c4b90',{calls:first.calls,start:first.start,
    notes:'Host contract: document.createElement returns an element that did not exist before, a canvas starts with 300 by 150 pixels, getContext("2d") returns the one 2D context of that canvas or null, and the width and height attributes keep whole numbers from 0 to 2147483647 as they are. '+
      'cnv-callers checks that every caller asks for a whole number of at least one pixel, for every finite scale and screen size. An argument is omitted or a number. The replay runs the real function on a document whose size attributes convert as WebIDL unsigned numbers. '+
      'proofs/effects.mjs uses this contract for its canvases ("the kit/canvas.ts canvas2d context of the given size").'});
  const [e]=first.elements,id=e?.id??'0',size=e?.size??{width:none,height:none},[asked]=run.events('context');
  t.prove('Every call makes exactly one element, a canvas that did not exist before',and(run.complete(),bool(first.elements.length===1&&literal(e?.tag)==='canvas'),e?.pc??'false',lt(earlier,id)));
  t.prove('The canvas has the given width and height, or 300 by 150 pixels without them',
    and(eq(run.int(size.width),ite(given.width[0],given.width[1],300)),eq(run.int(size.height),ite(given.height[0],given.height[1],150))));
  t.prove('The 2D context is asked for once, with the default settings, on that canvas and after its size is set',and(bool(run.events('context').length===1&&asked.own),asked?.pc??'false',eq(asked?.canvas??'0',id),
    eq(run.int(asked?.size.width??none),run.int(size.width)),eq(run.int(asked?.size.height??none),run.int(size.height))));
  t.prove('The call returns the context of its own canvas and stops with the error no 2D canvas exactly when there is none',
    and(eq(union(...run.returns.map(r=>r.pc)),available),eq(union(...run.throws.map(r=>r.pc)),not(available)),
      ...run.returns.map(r=>implies(r.pc,eq(r.value.code??'0',id))),bool(run.throws.length===1&&literal(run.throws[0].value.fields?.message)==='no 2D canvas')));
  t.assume(le(id,later));
  const next=page(later),again=new Run(t,{calls:next.calls});
  next.start(again);
  const second=again.value(local(m,'c').initializer);
  t.prove('A later call gives another canvas and another context',and(bool(next.elements.length===1),ne(id,next.elements[0]?.id??id),implies(available,ne(run.returns[0]?.value.code??'0',second.code??'0'))));

  const cases=[[],[512],[undefined,64],[512,128],[768,1064],[1,1],[1024,64],[864,2]];
  const doc=documentDouble(),bare=documentDouble({context:false});
  const {canvas2d}=fragment([m],['canvas2d'],{document:doc}),refused=fragment([m],['canvas2d'],{document:bare}).canvas2d;
  const made=cases.map(a=>attempt(()=>canvas2d(...a)));
  t.prove('The real function gives separate canvases with these sizes and their own contexts on a document',bool(made.every((r,i)=>{
    const [w=300,h=150]=cases[i],c=r.value;
    return c&&c.canvas===doc.made[i]&&same([c.canvas.width,c.canvas.height],[w,h])&&same(c.sizeAtFirstUse,[w,h])&&c.settings===undefined&&c.canvas.getContext('2d')===c;
  })&&doc.made.length===cases.length&&new Set(made.map(r=>r.value)).size===cases.length&&attempt(()=>refused(5,5)).error==='no 2D canvas'));
  t.facts={sizes:cases.length};
  return t;
}

export function cnvTexture(source){
  const t=new Theory('cnv-texture','A canvas texture with the given colour space and anisotropy','QF_LIRA');
  const tree=source.tree(canvasFile),m=fn(tree,'canvasTexture'),words=new Words();
  const options=t.bool('optionsGiven'),srgbGiven=t.bool('srgbGiven'),srgb=t.bool('srgbArgument'),sharpGiven=t.bool('anisotropyGiven'),sharp=t.real('anisotropyArgument');
  const canvas=t.int('canvasNumber'),plain=new THREE.CanvasTexture({}),written=['colorSpace','anisotropy'],made=[];
  let run;
  execute(t,source,m,'canvasTexture','1f068ece0e45767c42e41e1325504b2cfcbc4a8063f9564c561c7f29f23cbac1',{words,
    env:{canvas:Id(canvas),THREE:Rec(Object.fromEntries(['SRGBColorSpace','NoColorSpace','LinearSRGBColorSpace'].map(k=>[k,Str([THREE[k]])])))},
    calls:{'new THREE.CanvasTexture':([image],pc)=>{
      const state={colorSpace:Word(words.code(plain.colorSpace)),anisotropy:Real(plain.anisotropy+'.0')},writes=[];
      const texture=Rec(Object.fromEntries(written.map(k=>[k,{read:()=>state[k]}])),{write:(k,v,at)=>{writes.push(k);state[k]=run.pick(at,v,state[k]??NONE);}});
      made.push({image,pc,state,writes,texture});
      return texture;
    }},
    start:r=>{
      run=r;
      const pattern=m.parameters[1],whole=r.value(pattern.initializer);
      for(const b of pattern.name.elements){
        const key=(b.propertyName??b.name).getText(),[has,v]=key==='srgb'?[srgbGiven,Bool(srgb)]:[sharpGiven,Real(sharp)],spare=whole.fields?.[key];
        const chosen=r.pick(options,v,spare??v);
        r.env[b.name.getText()]=b.initializer?r.pick(ite(options,has,bool(spare)),chosen,r.value(b.initializer)):chosen;
      }
    },
    notes:'Three.js r'+THREE.REVISION+' is the host: new THREE.CanvasTexture(canvas) starts with no colour space and an anisotropy of 1, read here from the installed library, and marks itself for upload. The options object and each of its fields can be missing. '+
      'WebGL limits the anisotropy to what the device supports. The replay runs the real function with real Three.js textures and compares every other property with a plain CanvasTexture. This is the texture contract that proofs/effects.mjs uses, there with an anisotropy of 4.'});
  const [x]=made;
  t.prove('One canvas texture is made for the given canvas and returned',and(run.complete(),bool(made.length===1&&run.returns.length===1&&run.returns[0].value===x?.texture),x?.pc??'false',eq(x?.image?.code??'0',canvas)));
  t.prove('The texture is sRGB exactly when srgb is set, and otherwise it keeps the default colour space',
    eq(run.name(x?.state.colorSpace??Str(['?']))??'0',ite(and(options,srgbGiven,srgb),words.code(THREE.SRGBColorSpace),words.code(plain.colorSpace))));
  t.prove('The anisotropy is the given number, or 1 without one',eq(run.real(x?.state.anisotropy??zero),ite(and(options,sharpGiven),sharp,'1.0')));

  const {canvasTexture}=fragment([m],['canvasTexture'],{THREE});
  const cases=[[],[{}],[{srgb:false}],[{srgb:true}],[{anisotropy:4}],[{anisotropy:8}],[{srgb:true,anisotropy:8}],[{srgb:undefined,anisotropy:undefined}]];
  const others=v=>Object.keys(v).filter(k=>!['uuid','source',...written].includes(k)).map(k=>[k,typeof v[k]==='object'?JSON.stringify(v[k]):String(v[k])]);
  const results=cases.map(a=>{const image={width:4,height:2};return {r:attempt(()=>canvasTexture(image,...a)).value,image,o:a[0]??{}};});
  t.prove('Real Three.js textures get the canvas, these two settings and nothing else',bool(x?.writes.every(k=>written.includes(k))&&results.every(({r,image,o})=>r?.isCanvasTexture&&r.image===image&&r.version===plain.version&&
    r.colorSpace===(o.srgb?THREE.SRGBColorSpace:THREE.NoColorSpace)&&r.anisotropy===(o.anisotropy??1)&&same(others(r),others(plain)))&&new Set(results.map(r=>r.r)).size===cases.length));
  t.facts={options:cases.length,properties:others(plain).length};
  return t;
}

export function cnvSpacing(source){
  const t=new Theory('cnv-spacing','Letter spacing where the context supports it','QF_LIRA');
  const tree=source.tree(canvasFile),m=fn(tree,'spacing');
  const known=t.bool('letterSpacingSupported'),px=t.real('spacing');
  let run;
  execute(t,source,m,'spacing','be482f2270d8b453d87c869ae386a2d6a8bb67cd47afcc534d9f7d27af78a6be',{start:r=>{run=r;},
    env:{c:Rec({},{has:k=>k==='letterSpacing'?known:'false',write:(k,v,pc)=>run.emit('write',pc,{k,v})}),px:Real(px)},
    notes:'"letterSpacing" in c tells whether the browser has the property. In a browser that has it, it is an accessor of the context prototype, so the write reaches the context and adds no property. Canvas reads the text as a CSS length and ignores one that it cannot parse, such as that of a number that is not finite.'});
  const writes=run.events('write');
  t.prove('The letter spacing is written once exactly when the context has the property',and(run.complete(),bool(writes.length===1&&writes[0].k==='letterSpacing'),eq(run.when('write'),known)));
  t.prove('The written value is the number followed by px',writes.length?run.sameText(writes[0].v,Str([atom('number',{code:px}),'px'])):'false');

  const {spacing}=fragment([m],['spacing']);
  class Modern{#v='0px';get letterSpacing(){return this.#v;}set letterSpacing(v){this.#v=v;}}
  const values=[0,1,4,5,6,7,8,8.4,-2],modern=values.map(v=>{const c=new Modern();attempt(()=>spacing(c,v));return c;}),older=values.map(v=>{const c={font:'10px serif'};attempt(()=>spacing(c,v));return c;});
  t.prove('The real function sets the accessor of a new browser and leaves an older context without the property',
    bool(modern.every((c,i)=>c.letterSpacing===values[i]+'px'&&!Object.keys(c).length)&&older.every(c=>!('letterSpacing' in c)&&same(Object.keys(c),['font']))));
  t.facts={values:values.length};
  return t;
}

const measures=[s=>s.length,s=>[...s].reduce((n,c)=>n+1+(c.codePointAt(0)*7%5)/4,0),
  s=>{let w=0;for(let i=0;i<s.length;i++)w+=2+s.charCodeAt(i)%3-(i&&s[i-1]===s[i]?1:0);return w;}];
const WIDTHS=[1,9,24,60,1e4],pen=measure=>({measureText:s=>({width:measure(s)})});
function greedy(words,gap,width,measure){
  const lines=[],text=(a,b)=>words.slice(a,b).map(w=>w+gap).join('');
  let a=0;
  do{
    let b=Math.min(a+1,words.length);
    while(b<words.length&&(text(a,b)===''||measure(text(a,b)+words[b])<=width))b++;
    lines.push(text(a,b));a=b;
  }while(a<words.length);
  return lines;
}
const helpers=source=>{
  const tree=source.tree(canvasFile);
  return fragment([fn(tree,'wrapWords'),local(tree,'wrap').parent.parent,fn(tree,'ellipsize')],['wrapWords','wrap','ellipsize']);
};
export function shippedTexts(source){
  if(source.canvasTexts)return source.canvasTexts;
  const {rooms,input}=furnishedRooms(source);
  const posts=input.posts.map(({slug})=>{
    const text=source.read('data/posts/'+slug+'.md'),end=text.indexOf('\n---\n',4),head=text.slice(4,end),field=k=>JSON.parse(new RegExp('^'+k+': (.*)$','m').exec(head)[1]);
    const headings=text.slice(end+5).replace(/^```[^]*?^```/gm,'').split('\n').flatMap(l=>/^## +(.+)$/.exec(l)?.[1]??[]);
    return {title:field('title'),description:field('description'),tags:/^tags: \[(.*)\]$/m.exec(head)[1].split(', '),headings};
  });
  const stops=rooms.experience.stations,words=rooms.comms.comms;
  return source.canvasTexts={
    wrap:[...posts.flatMap(p=>[p.title,p.description]),'Library catalogue',...rooms.writing.screens.list.slice(1).map(c=>c.name),...stops.flatMap(s=>[s.specs[0][1],s.specs[1][1],s.sub])],
    wrapWords:[words.intro,words.invitation],
    ellipsize:[...posts.flatMap(p=>[p.title,p.description,...p.headings,p.tags.join('  ·  ').toUpperCase()]),'and more'],
    headings:posts.flatMap(p=>p.headings),
  };
}

export function cnvWrapWords(source){
  const t=new Theory('cnv-wrap-words','Line breaks keep every word once and in order','QF_LIRA');
  const tree=source.tree(canvasFile),m=fn(tree,'wrapWords');
  const n=t.int('wordCount'),width=t.real('width'),gapGiven=t.bool('gapGiven'),gapArgument=t.bool('gapArgumentHasText'),wordText=t.bool('wordHasText'),i=t.int('word');
  t.assume(le(0,n),le(0,i),le(i,n));
  const LINE={first:'Int',next:'Int',filled:'Bool',some:'Bool',exact:'Bool',fits:'Bool'},OUT={count:'Int',end:'Int',kept:'Bool',blank:'Bool',fitted:'Bool'},ALL={...LINE,...OUT};
  const words=Rec({},{list:'words'}),finished=Rec({});
  let run,usual,gapText,here='0',versions=[{}],widths=new Map(),count=0,base,before,after,go,broke,up,read=false;
  function measure(parts){
    const [head,...rest]=parts;
    if(head?.atom==='line'&&head.version>0){
      const {pc,value}=versions[head.version];
      return ite(pc,measure([...value,...rest]),measure([atom('line',{version:head.version-1}),...rest]));
    }
    const key=parts.map(p=>typeof p==='string'?JSON.stringify(p):p.atom).join(' ');
    if(!widths.has(key)){const w=t.real('measured'+(++count));t.assume(le('0.0',w));widths.set(key,w);}
    return widths.get(key);
  }
  const state=()=>Object.fromEntries(Object.keys(ALL).map(k=>[k,run.f.get(k)]));
  const store=(kinds,s,pc)=>{for(const [k,sort] of Object.entries(kinds))run.f.set(k,{sort,code:s[k]},pc);};
  const current=v=>v.parts[0].version===versions.length-1;
  const line={
    read:()=>Str([atom('line',{version:versions.length-1})],{truthy:run.f.get('filled')}),
    write(v,pc){
      const s=state(),stored={
        '':()=>({first:here,next:here,filled:'false',some:'false',exact:'true',fits:'true'}),
        'word gap':()=>({first:here,next:add(here,1),filled:or(wordText,gapText),some:wordText,exact:'true',fits:'true'}),
        'line word gap':()=>current(v)&&({first:s.first,next:add(s.next,1),filled:or(s.filled,wordText,gapText),some:or(s.some,wordText),exact:and(s.exact,eq(s.next,here)),
          fits:and(s.fits,or(not(s.filled),le(measure([atom('line',{version:versions.length-1}),atom('word')]),width)))}),
      }[shape(v)]?.()||{...s,exact:'false'};
      store(LINE,stored,pc);
      versions.push({pc,value:v.parts??[atom('unknown')]});
    },
  };
  const out={read:()=>finished,write(v,pc){store(OUT,{count:'0',end:'0',kept:bool(v.sort==='List'&&!v.items.length),blank:'false',fitted:'true'},pc);}};
  const push=([v],pc,node,list)=>{
    const s=state(),whole=list===finished&&shape(v)==='line'&&current(v);
    store(OUT,{count:add(s.count,1),end:s.next,kept:whole?and(s.kept,s.exact,eq(s.first,s.end)):'false',blank:or(s.blank,not(s.filled)),fitted:and(s.fitted,s.fits)},pc);
    run.emit('push',pc);
  };
  const partition=(s,at)=>and(eq(s.next,at),eq(s.first,s.end),le(0,s.count),le(s.count,s.end),le(s.end,at),or(le(at,0),lt(s.first,at)),
    s.exact,s.kept,not(s.blank),s.fits,s.fitted,or(not(s.some),lt(s.first,at)),eq(s.filled,and(lt(s.first,at),or(s.some,gapText))));
  const free=key=>{for(const [k,sort] of Object.entries(ALL))run.f.vars[k]={sort,code:t.declare(key+k[0].toUpperCase()+k.slice(1),sort)};versions=[{}];widths=new Map();};
  function loop(r,node,pc){
    const list=ts.isForOfStatement(node)&&r.value(node.expression,pc);
    base=state();
    free('at');here=i;before=state();
    [go]=r.f.condition(pc,and(partition(before,i),lt(i,n)),node,'words');
    r.env[node.initializer.declarations[0].name.getText()]=Str([atom('word')],{truthy:wordText});
    const start=r.log.length,body=r.f.walk(node.statement,go);
    broke=union(...r.log.slice(start).filter(e=>e.name==='push').map(e=>e.pc));
    up=measure([atom('line',{version:0}),atom('word')]);after=state();
    read=list===words&&[body.ret,body.stop,body.fail].every(x=>x==='false');
    free('end');here=n;
    t.assume(partition(state(),n));
    return outcome(pc);
  }
  execute(t,source,m,'wrapWords','d74fc32b8ac27b61459bcf5f43302df721a58d0fd8b1784526f43899fd8dc440',{env:{words,width:Real(width),c:Rec({}),gap:Str([atom('gap')])},cells:{line,out},loop,
    calls:{'c.measureText':([v])=>Rec({width:Real(v?.sort==='Str'?measure(v.parts):run.fresh('Real','other'))}),'.push':push},
    start:r=>{
      run=r;
      for(const [k,sort] of Object.entries(ALL))r.f.vars[k]={sort,code:sort==='Int'?'0':'false'};
      usual=literal(r.value(m.parameters[3].initializer));
      gapText=t.bool('gapHasText',ite(gapGiven,gapArgument,bool(usual)));
    },
    notes:'measureText is any function from a text to a width of at least 0. Nothing else about it is assumed, so kerning, ligatures and letter spacing are covered. A line is modelled by the words that it holds and by whether it has text. '+
      'The proof is an induction over the words: it checks the state before the loop, one arbitrary step and the state after it. The word list is finite and does not change. A width is the measured width of the text up to the last word, without the gap after it. The returned lines keep that last gap. '+
      'src/engine/comms.ts passes words that end with their own space and an empty gap.'});
  const end=state();
  t.prove('Words are separated by one space unless a gap is given, and the loop reads the given words in their order',and(run.complete(),bool(usual===' '&&read&&run.returns.length===1&&run.returns[0].value===finished)));
  t.prove('Wrapping starts with no finished line and an empty open line',and(partition(base,'0'),eq(base.count,0)));
  t.prove('A line ends before a word exactly when it has text and the text up to that word is wider than the width',implies(go,eq(broke,and(before.filled,lt(width,up)))));
  t.prove('Each word joins the end of the open line once, with one gap after it',implies(go,and(after.exact,eq(after.next,add(i,1)),
    eq(after.first,ite(broke,i,before.first)),eq(after.end,ite(broke,i,before.end)),eq(after.count,ite(broke,add(before.count,1),before.count)))));
  t.prove('A line takes a word after other text only when the text up to that word fits the width',and(implies(go,and(after.fits,after.fitted)),end.fitted));
  t.prove('Each step keeps the finished lines and the open line a partition of the words read so far',implies(go,partition(after,add(i,1))));
  t.prove('The result holds every word once and in order, in at least one line and in at most one line for each word',
    and(end.kept,eq(end.end,n),le(1,end.count),le(end.count,ite(lt(n,1),1,n)),run.events('push').at(-1)?.pc??'false'));
  t.prove('No words give one empty line, and one word gives one line however wide it is',
    and(implies(eq(n,0),and(eq(end.count,1),eq(end.end,0),not(end.filled))),implies(eq(n,1),and(eq(end.count,1),eq(end.first,0),eq(end.end,1)))));
  t.prove('No line before the last one is empty, and with visible gaps the last one is empty only without words',
    and(implies(go,not(after.blank)),implies(gapText,eq(not(end.filled),eq(n,0)))));

  const {wrapWords}=helpers(source),texts=shippedTexts(source);
  const lists=[[[],' '],[['solo'],' '],[['averylongword'],' '],[['a','averylongword','b'],' '],[['','a','','','b'],' '],[['','a','','b'],''],[['one','two','three','four'],'--'],
    ...texts.wrap.map(s=>[s.split(' '),' ']),...texts.wrapWords.map(s=>[s.split(/(?<= )/),''])];
  let lines=0;
  const runs=lists.flatMap(([list,gap])=>measures.flatMap(f=>WIDTHS.map(w=>{
    const r=attempt(()=>Array.from(wrapWords(pen(f),list,w,...(gap===' '?[]:[gap])))).value??[];
    lines+=r.length;
    return same(r,greedy(list,gap,w,f))&&r.join('')===list.map(x=>x+gap).join('')&&r.slice(0,-1).every(Boolean);
  })));
  t.prove('The real function gives the greedy lines of the shipped texts and of short and empty word lists',bool(runs.every(Boolean)));
  t.facts={lists:lists.length,runs:runs.length,lines};
  return t;
}

export function cnvWrap(source){
  const t=new Theory('cnv-wrap','Text is wrapped at single spaces and its lines are trimmed','QF_LIRA');
  const tree=source.tree(canvasFile),m=local(tree,'wrap').initializer,[trim]=all(m.body,ts.isArrowFunction);
  const c=t.int('contextNumber'),width=t.real('width'),spaces=t.int('spaces');
  let run;
  const start=r=>{run=r;},calls={
    '.split':([by],pc,node,text)=>Rec({},{words:shape(text),by:literal(by)}),
    'wrapWords':(args,pc)=>{run.emit('wrap',pc,{args});return Rec({},{lines:true});},
    '.map':([f],pc,node,list)=>Rec({},{of:list?.lines,item:f?.sort==='Fn'?run.inline(f.node,[Str([atom('line')])],pc):NONE}),
    '.trim':(args,pc,node,text)=>Str([atom('trimmed('+shape(text)+')')]),
  };
  const whole=evaluate(t,source,m,'wrap','2e40debace929e69c1deb91e1981e61f04fa4cba84b0ee2cfbb9ccd9a6004442',{start,calls,env:{c:Id(c),text:Str([atom('text')]),width:Real(width)},
    notes:'The body has no branch, so one evaluation with opaque inputs covers every text, width and context. split(" ") cuts at each single space, so the words joined with a space after each are the text and one space. The line breaks are those of wrapWords in cnv-wrap-words with its default gap. '+
      'Repeated spaces make empty words. They stay inside a line, and trim removes them at its ends. A tab or a line break is part of a word, so it never ends a line. The canvas draws it as a space.'});
  const [w]=whole.events('wrap'),args=w?.args??[];
  t.prove('The words between single spaces are wrapped once, with the given context and width and the default gap',
    and(whole.complete(),bool(whole.events('wrap').length===1&&args.length===3&&args[1]?.words==='text'&&args[1]?.by===' '),eq(args[0]?.code??'0',c),eq(whole.real(args[2]??zero),width)));
  t.prove('The result is those lines in their order, each without white space at its ends',bool(whole.result?.of===true&&shape(whole.result.item)==='trimmed(line)'));
  const each=trim&&evaluate(t,source,trim,'wrap line','60537f2477e8a4c21eaf62e03302d7c6c7ab6cce32f4cde5a88f9c8e1773019f',{start,calls,env:{line:Str([atom('line')])},notes:'String.prototype.trim removes white space and line ends at both ends of the line. The call in wrap is part of the evaluation above.'});
  t.prove('A line keeps its text and loses the white space at both ends',each?and(each.complete(),bool(shape(each.result)==='trimmed(line)')):'false');

  const {wrap,wrapWords}=helpers(source),texts=shippedTexts(source),list=[...texts.wrap,'','one','a  b','  a b  ','tab\tand\nline break','San José, a·b'];
  const runs=list.flatMap(s=>measures.flatMap(f=>WIDTHS.map(w=>{
    const r=attempt(()=>Array.from(wrap(pen(f),s,w))).value??[],raw=attempt(()=>Array.from(wrapWords(pen(f),s.split(' '),w))).value??[];
    return same(r,greedy(s.split(' '),' ',w,f).map(l=>l.trim()))&&raw.join('')===s+' '&&same(r,raw.map(l=>l.trim()));
  })));
  t.prove('The real function loses only white space at line ends on the shipped texts and on unusual ones',bool(runs.every(Boolean)));
  const lines=(s,w)=>attempt(()=>Array.from(wrap(pen(measures[0]),s,w))).value??[];
  t.prove('Repeated spaces stay inside a line and vanish at a break, and a tab or a line break does not end a line',
    bool(same(lines('a  b',9),['a  b'])&&same(lines('aa  bb',3),['aa','bb'])&&same(lines('a\tb\nc d',5),['a\tb\nc','d'])&&same(lines('',5),[''])&&same(lines('\ta\n',9),['a'])));
  const run6=lines('a'+' '.repeat(6)+'b',3);
  t.goal('A run of spaces wider than the line gives an empty line between two words',and(eq(spaces,6),bool(run6[0]==='a'&&run6.at(-1)==='b'&&run6.slice(1,-1).includes(''))),'sat','boundary');
  t.facts={texts:list.length,runs:runs.length,sixSpaces:run6};
  return t;
}

export function cnvEllipsize(source){
  const t=new Theory('cnv-ellipsize','Shortened text is the longest beginning that fits with its mark','QF_LIRA');
  const tree=source.tree(canvasFile),m=fn(tree,'ellipsize');
  const length=t.int('textLength'),width=t.real('width'),full=t.real('textWidth'),shown=t.real('resultWidth');
  const tracked=t.int('trackedLength'),trackedWidth=t.real('trackedWidth');
  t.assume(le(0,length),le('0.0',full),or(ne(length,0),eq(full,'0.0')),le('0.0',shown));
  let run,version=0,base,before,after,go,wide,exit;
  const marks=new Map(),state=()=>({kept:run.f.get('kept'),exact:run.f.get('exact')});
  const text={
    read:()=>Str([atom('text',{version})],{length:run.f.get('kept'),truthy:ne(run.f.get('kept'),0)}),
    write(v,pc){
      const s=state(),[cut]=v.parts??[],own=shape(v)==='cut'&&cut.of===version;
      run.f.set('kept',{sort:'Int',code:own?v.length:run.fresh('Int','other')},pc);
      run.f.set('exact',{sort:'Bool',code:own?and(s.exact,cut.whole):'false'},pc);
      version++;
    },
  };
  function measure(v){
    if(shape(v)==='text')return v.parts[0].version===0?full:run.fresh('Real','width');
    if(shape(v)!=='text "…"')return run.fresh('Real','width');
    const k=v.parts[0].version;
    if(!marks.has(k)){
      const w=t.real('markedWidth'+k);
      marks.set(k,w);
      t.assume(le('0.0',w),implies(eq(run.f.get('kept'),tracked),eq(w,trackedWidth)));
    }
    return marks.get(k);
  }
  const steady=s=>and(s.exact,le(0,s.kept),le(s.kept,length),or(eq(s.kept,length),le(1,s.kept)),or(le(tracked,s.kept),lt(length,tracked),lt(width,trackedWidth)));
  const free=key=>{run.f.vars.kept={sort:'Int',code:t.int(key+'Kept')};run.f.vars.exact={sort:'Bool',code:t.bool(key+'Exact')};version++;};
  function loop(r,node,pc){
    base=state();
    free('at');before=state();
    const test=r.test(node.expression,pc);
    [go]=r.f.condition(pc,and(steady(before),test),node,'while');
    wide=marks.get(version);
    r.f.walk(node.statement,go);after=state();
    free('end');exit=state();
    t.assume(steady(exit),not(r.test(node.expression,pc)));
    return outcome(pc);
  }
  execute(t,source,m,'ellipsize','14ec02bceeec10d1f08b2f4449b68308c15051d3e800d1c9ee3b72f7109bca41',{env:{c:Rec({}),text,width:Real(width)},loop,
    calls:{
      'c.measureText':([v])=>Rec({width:Real(measure(v))}),
      '.slice':([a,b],pc,node,s)=>{
        const n=s?.length??'0',place=(v,rest)=>!v?rest:v.sort!=='Int'?run.fresh('Int','cut'):v.code.startsWith('(-')?ite(lt(add(n,v.code),0),0,add(n,v.code)):ite(lt(n,v.code),n,v.code);
        const from=place(a,'0'),to=place(b,n);
        return Str([atom('cut',{of:s?.parts?.[0]?.version,whole:eq(from,0)})],{length:ite(lt(from,to),sub(to,from),0)});
      },
      '.trimEnd':(args,pc,node,s)=>Str([atom('trimmed('+shape(s)+')')]),
    },
    start:r=>{run=r;r.f.vars.kept={sort:'Int',code:length};r.f.vars.exact={sort:'Bool',code:'true'};},
    notes:'Measuring contract: measureText gives a width of at least 0, the empty text measures 0, and leaving out the white space at the end of a text does not make it wider. Nothing else about the widths is assumed. For a width below zero even the empty text gets the mark. '+
      'The proof is an induction over the removed characters. A character is one UTF-16 unit, so a cut can split a surrogate pair or remove a combining mark. cnv-callers checks that no shipped text of the callers has either.'});
  const [plain,cut]=run.returns,end=marks.get(version);
  t.assume(le(shown,end??'0.0'));
  t.prove('A text comes back as it is exactly when it fits the width',and(run.complete(),bool(run.returns.length===2&&shape(plain?.value)==='text'&&plain.value.parts[0].version===0),eq(plain?.pc??'false',le(full,width))));
  t.prove('Shortening starts from the whole text and removes its last character exactly while more than one is left and the text with the mark is too wide',
    and(eq(base.kept,length),base.exact,implies(steady(before),eq(go,and(lt(width,full),lt(1,before.kept),lt(width,wide??'0.0')))),implies(go,and(after.exact,eq(after.kept,sub(before.kept,1))))));
  t.prove('Every step leaves at least one character, so shortening ends',implies(go,and(le(1,after.kept),lt(after.kept,before.kept))));
  t.prove('Each step keeps every longer beginning too wide with the mark',and(steady(base),implies(go,steady(after))));
  t.prove('The result is the kept beginning without white space at its end, followed by the mark',and(eq(cut?.pc??'false',lt(width,full)),bool(shape(cut?.value)==='trimmed(text) "…"'),exit.exact));
  t.prove('The result fits the width or has at most one character before the mark',or(le(shown,width),le(exit.kept,1)));
  t.prove('No longer beginning of the text fits with the mark',implies(and(lt(exit.kept,tracked),le(tracked,length)),lt(width,trackedWidth)));
  t.prove('A text without characters stays empty for a width of at least zero',implies(and(eq(length,0),le('0.0',width)),plain?.pc??'false'));

  const {ellipsize}=helpers(source),texts=shippedTexts(source).ellipsize;
  const list=[...texts,'','a','ab',' ','a ','a b c','word    end','San José'];
  function longest(s,w,f){
    if(f(s)<=w)return s;
    const fits=Array.from({length:s.length},(_,i)=>s.slice(0,i+1)).filter(x=>f(x+'…')<=w);
    return (fits.at(-1)??s.slice(0,1)).trimEnd()+'…';
  }
  let shortened=0;
  const runs=list.flatMap(s=>measures.flatMap(f=>[0,1,2,3,...WIDTHS].map(w=>{
    const r=attempt(()=>ellipsize(pen(f),s,w)).value;
    if(r!==s)shortened++;
    return r===longest(s,w,f);
  })));
  t.prove('The real function agrees with this definition on the shipped texts and on short ones',bool(runs.every(Boolean)));
  const pair=t.int('pairStart'),half=attempt(()=>ellipsize(pen(measures[0]),'ab\u{1f600}cd',4)).value,accent=attempt(()=>ellipsize(pen(measures[0]),'Jose\u0301 Luis',5)).value;
  t.goal('A cut can split a surrogate pair or take a combining mark from its letter',
    and(cut?.pc??'false',le(0,pair),le(add(pair,2),length),eq(exit.kept,add(pair,1)),bool(half==='ab\ud83d…'&&accent==='Jose…')),'sat','boundary');
  t.facts={texts:list.length,runs:runs.length,shortened};
  return t;
}

export function cnvCallers(source){
  const t=new Theory('cnv-callers','The canvas sizes and texts that the site uses','QF_LIRA');
  const files=programFiles(source),run=new Run(t),any=()=>[Real(run.fresh('Real','anyNumber'))];
  const target=(path,spec)=>spec.startsWith('.')?posix.normalize(posix.join(posix.dirname(path),spec)):spec;
  const naming=file=>files.flatMap(([path,,tree])=>all(tree,n=>ts.isStringLiteralLike(n)&&target(path,n.text)===file).map(node=>({path,tree,node})));
  const users=naming(canvasFile).map(({path,tree,node})=>{
    const names=ts.isImportDeclaration(node.parent)?node.parent.importClause?.namedBindings:undefined;
    return {path,tree,names:names&&ts.isNamedImports(names)?Object.fromEntries(names.elements.map(e=>[(e.propertyName??e.name).text,e.name.text])):undefined};
  });
  const using=name=>users.filter(u=>u.names?.[name]).map(u=>u.path);
  function values(tree,e){
    const free=[...new Set(all(e,ts.isIdentifier).filter(n=>n.text!=='Math'&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.name===n)).map(n=>n.text))];
    let cases=[{}];
    for(const name of free){const found=meaning(tree,e,name);cases=cases.flatMap(env=>found.map(v=>({...env,[name]:v})));}
    return cases.map(env=>{run.env=env;return run.value(e);});
  }
  function meaning(tree,e,name){
    for(let n=e.parent;n;n=n.parent){
      const at=ts.isFunctionLike(n)?n.parameters.findIndex(p=>p.name.getText()===name):-1;
      if(at>=0){
        const calls=ts.isFunctionDeclaration(n)&&!n.modifiers?.length?all(tree,c=>ts.isCallExpression(c)&&c.expression.getText()===n.name.text):[];
        return calls.length&&calls.every(c=>c.arguments.length>at)?calls.flatMap(c=>values(tree,c.arguments[at])):any();
      }
      const own=(ts.isBlock(n)||ts.isSourceFile(n)?n.statements:[]).filter(ts.isVariableStatement).flatMap(s=>[...s.declarationList.declarations]).find(d=>d.name.getText()===name);
      if(own)return own.initializer&&own.parent.flags&ts.NodeFlags.Const?values(tree,own.initializer):any();
    }
    return any();
  }
  const usual=fn(source.tree(canvasFile),'canvas2d').parameters.map(p=>run.value(p.initializer)),sizes=[];
  let whole=true;
  for(const {path,tree,names} of users.filter(u=>u.names?.canvas2d)){
    const calls=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()===names.canvas2d);
    whole&&=calls.length>0&&all(tree,n=>ts.isIdentifier(n)&&n.text===names.canvas2d&&!ts.isImportSpecifier(n.parent)).length===calls.length;
    for(const c of calls){
      const [w,h]=usual.map((d,i)=>c.arguments[i]?values(tree,c.arguments[i]):[d]);
      sizes.push([path,[w,h]]);
    }
  }
  const list=sizes.flatMap(([,pair])=>pair.flat());
  t.prove('Every canvas that the site makes with the helper has whole numbers of at least one pixel as its size',and(run.complete(),bool(whole&&users.every(u=>u.names)&&list.length>0&&list.every(v=>v.sort==='Int')),...list.map(v=>le(1,v.code))));
  t.prove('Only the invitation panel, the books, the library shelves and the route cards break or shorten text',
    bool(same(using('wrapWords'),['src/engine/comms.ts'])&&same(using('wrap'),['src/engine/drone.ts','src/engine/library.ts','src/engine/routemap.ts'])&&same(using('ellipsize'),['src/engine/drone.ts','src/engine/library.ts'])));
  const texts=shippedTexts(source),every=[...texts.wrap,...texts.wrapWords,...texts.ellipsize],split=new Intl.Segmenter('en',{granularity:'grapheme'});
  t.prove('Every character of their shipped texts is one UTF-16 unit, so no cut can split one',
    bool(texts.headings.length>0&&texts.headings.every(s=>!/[`*_[\]<>&\\!]/.test(s))&&every.every(s=>[...split.segment(s)].length===s.length)));
  t.prove('Their shipped texts have no white space at an end, no tab and no line break, and two spaces in a row only in tag lines',
    bool(every.every(s=>s!==''&&s===s.trim()&&!/[^\S ]/.test(s))&&[...texts.wrap,...texts.wrapWords].every(s=>!s.includes('  '))));
  const css=source.read('src/styles/tokens.css'),faces=[...css.matchAll(/@font-face \{ font-family: ("[^"]+")/g)].map(m=>m[1]);
  const stack=Object.fromEntries(['SANS','SANS_LABEL','SERIF','MONO'].map(k=>[k,(literal(run.value(local(source.tree(canvasFile),k).initializer))??'').split(', ')]));
  t.prove('The plain canvas font is the text font of the style sheet, and the label and code fonts start with its two web fonts',
    bool(css.includes('--text: '+stack.SANS.join(', ')+';')&&same([stack.SANS_LABEL[0],stack.MONO[0]],faces)&&css.includes('--display: '+stack.SANS_LABEL[0]+', ')&&css.includes('--mono: '+stack.MONO[0]+', ')));
  t.prove('Every canvas font ends with a generic family',bool(same(Object.values(stack).map(s=>s.at(-1)),['sans-serif','sans-serif','serif','monospace'])));
  t.prove('No production module imports the recorder',bool(files.length>100&&files.some(([path])=>path===dirtyFile)&&naming(dirtyFile).length===0));
  t.facts={modules:files.length,sizes:sizes.map(([path,pair])=>[path,pair.map(vs=>vs.map(v=>/^\d+$/.test(v.code)?Number(v.code):'at least 1'))]),texts:every.length};
  return t;
}

const cases=(v,pc)=>v.sort==='Choice'?[...cases(v.yes,and(pc,v.cond)),...cases(v.no,and(pc,not(v.cond)))]:[{pc,v}];

const recorderParts=source=>{
  const tree=source.tree(dirtyFile),cls=recorderNode(tree);
  return {tree,cls,part:name=>one(cls,n=>ts.isMethodDeclaration(n)&&n.parent===cls&&n.name.getText()===name,'method '+name)};
};
const SIDES=['x0','y0','x1','y1'];

export function cnvRecordForward(source){
  const t=new Theory('cnv-record-forward','The recording context passes every read, write and call to the real context');
  const {cls}=recorderParts(source),words=new Words(),make=one(cls,ts.isConstructorDeclaration,'constructor');
  const [pass]=all(make,n=>ts.isArrowFunction(n)&&ts.isVariableDeclaration(n.parent)),[get]=all(make,n=>ts.isMethodDeclaration(n)&&n.name.getText()==='get'),[back]=get?all(get,ts.isArrowFunction):[];
  const set=all(make,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='set')[0]?.initializer;
  const context=t.int('contextObject'),proxy=t.int('proxyObject'),target=t.int('targetObject'),key=t.int('propertyKey'),value=t.int('propertyValue'),list=t.int('argumentList'),result=t.int('methodResult');
  const named=t.bool('keyIsString'),callable=t.bool('valueIsMethod'),other=t.int('otherType'),written=t.bool('writeSucceeds');
  const type=(yes,name,no)=>ite(yes,words.code(name),no);
  const K=Word(key,{type:type(named,'string',words.code('symbol'))}),V=Id(value,{type:type(callable,'function',other)});
  t.assume(ne(context,0),ne(proxy,0),ne(target,0),ne(other,words.code('function')));
  let run;
  const log=name=>(args,pc)=>{run.emit(name,pc,{args});},start=r=>{run=r;};
  const built=execute(t,source,make,'Recorder','56ac02750596012605bcb1211cbfa78ccecd791b91bf04b19e60a74da47b673c',{words,env:{ctx:Id(context)},calls:{'new Proxy':(args,pc)=>{log('proxy')(args,pc);return Id(proxy);}},
    start:r=>{run=r;r.env['this.c']={read:()=>NONE,write:(v,pc)=>r.emit('c',pc,{v})};},
    notes:'Proxy without another trap passes every other operation to its target. The methods and accessors of a canvas context are on its prototype, so the target has no own property that forbids a wrapped method. The fields get their initial values and the parameters are stored before the body runs. Nothing in production makes a Recorder (cnv-callers).'});
  const [p]=built.events('proxy'),[c]=built.events('c'),traps=p?.args[1]?.fields??{};
  t.prove('The recording context is one proxy of the given context that changes only reads and writes',and(built.complete(),
    bool(built.events('proxy').length===1&&built.events('c').length===1&&same(Object.keys(traps),['get','set'])&&get&&set&&traps.get.node===get&&traps.set.node===set),
    p?.pc??'false',c?.pc??'false',eq(p?.args[0]?.code??'0',context),eq(c?.v.code??'0',proxy)));
  const fields=Object.fromEntries(cls.members.filter(n=>ts.isPropertyDeclaration(n)&&n.initializer).map(n=>[n.name.getText(),built.value(n.initializer)]));
  const empty=v=>v?.sort==='List'&&v.items.length===0;
  t.prove('A new recorder keeps the context and the size and has no calls, no earlier drawing, no path and no dash',
    bool(same(make.parameters.filter(x=>x.modifiers?.length).map(x=>x.name.getText()),['ctx','width','height'])&&empty(fields.ops)&&empty(fields.pts)&&fields.last?.sort==='None'&&literal(fields.path)===''&&literal(fields.dash)==='[]'));

  const read=get&&execute(t,source,get,'get','de98c7765091ec81af2c90e6642db18b02f457b6099967bcc2e343934e5ca47b',{words,start,env:{t:Id(target),k:K},calls:{'Reflect.get':(args,pc)=>{log('read')(args,pc);return V;}},
    notes:'The value is any value and its type is what typeof gives. Each read of a method makes a new function.'});
  const [r]=read?.events('read')??[],[plain,wrapped]=read?.returns??[];
  t.prove('A read takes the property once from the real context, with the real context as its receiver',and(read?.complete()??'false',bool(read?.events('read').length===1&&r?.args.length>1),r?.pc??'false',
    eq(r?.args[0]?.code??'0',target),eq(r?.args[1]?.code??'0',key),eq((r?.args[2]??r?.args[0])?.code??'0',target)));
  t.prove('A property that is not a method comes back as it is, and a method comes back as a function that forwards its calls',and(bool(back&&read?.returns.length===2&&wrapped?.value.node===back),
    eq(plain?.pc??'false',not(callable)),eq(plain?.value.code??'0',value),eq(wrapped?.pc??'false',callable)));
  const call=back&&execute(t,source,back,'forwarded call','eb549b1d08ff7d07a9650224a20b4a52002f87934d7c8003bcac2f2b2836b4e5',{words,start,env:{t:Id(target),k:K,v:V,a:Id(list),op:pass?{sort:'Fn',node:pass}:NONE},
    calls:{'this.op':log('record'),'Reflect.apply':(args,pc)=>{log('apply')(args,pc);return Id(result);}},
    notes:'The rest parameter holds the arguments in their order. Reflect.apply calls the method with this receiver and these arguments and gives its result or its exception. A property key is a string or a symbol.'});
  const [record]=call?.events('record')??[],[apply]=call?.events('apply')??[];
  t.prove('A call is recorded once with its name and arguments, before it runs, exactly when its name is a string',!call?'false':and(call.complete(),bool(call.events('record').length===1&&record?.args.length===2),
    eq(record?.pc??'false',named),eq(record?.args[0]?.code??'0',key),eq(record?.args[1]?.code??'0',list),call.before('record','apply')));
  t.prove('Each call runs the real method once, on the real context, with the same arguments, and gives back its result',!call?'false':and(bool(call.events('apply').length===1&&apply?.args.length===3&&call.returns.length===1),
    apply?.pc??'false',eq(apply?.args[0]?.code??'0',value),eq(apply?.args[1]?.code??'0',target),eq(apply?.args[2]?.code??'0',list),call.returns[0]?.pc??'false',eq(call.returns[0]?.value.code??'0',result)));
  const step=pass&&evaluate(t,source,pass,'op','a8937c7957e9b275512c1660187ed67650ef5406c28fe40b65a6683bf7e83bef',{words,start,env:{k:K,a:Id(list)},calls:{'this.op':log('step')},notes:'The arrow keeps the recorder as this, because the traps run with the handler as this. The recorded call above inlines it.'});
  t.prove('The recording step gives the name and the arguments to the recorder',!step?'false':and(step.complete(),bool(step.events('step').length===1),eq(step.events('step')[0]?.args[0]?.code??'0',key),eq(step.events('step')[0]?.args[1]?.code??'0',list)));
  const write=set&&evaluate(t,source,set,'set','eb68dbb6ca88a556e49c79004388385414bb0015a0375688087a7f280d9b828d',{words,start,env:{t:Id(target),k:K,v:Id(value)},calls:{'Reflect.set':(args,pc)=>{log('write')(args,pc);return Bool(written);}},notes:'In strict code a write that fails throws a TypeError, on the proxy as on the context itself.'});
  const [w]=write?.events('write')??[];
  t.prove('A write sets the property once on the real context, with the real context as its receiver, and reports its outcome',!write?'false':and(write.complete(),bool(write.events('write').length===1&&w?.args.length>2),
    eq(w?.args[0]?.code??'0',target),eq(w?.args[1]?.code??'0',key),eq(w?.args[2]?.code??'0',value),eq((w?.args[3]??w?.args[0])?.code??'0',target),eq(write.result.code??'false',written)));

  const {Recorder}=recorder(source),tag=Symbol('tag'),seen=[];
  class Host{
    #own='first';lineWidth=1;font='10px a';plain={};
    get mode(){return this.#own;}
    set mode(v){this.#own=v;}
    #note(name,given){seen.push([name,this===host,this.#own,rec.ops.length,given]);return given;}
    measure(...given){return this.#note('measure',given);}
    [tag](...given){return this.#note('tag',given);}
    fail(){this.#note('fail',[]);throw new Error('stopped');}
  }
  const host=new Host(),rec=new Recorder(host,40,30),given=[1,'b',{}];
  const out=attempt(()=>rec.c.measure(...given)).value,silent=attempt(()=>rec.c[tag](7)).value,failed=attempt(()=>rec.c.fail()).error,before=attempt(()=>rec.c.mode).value;
  attempt(()=>{rec.c.mode='second';});
  t.prove('The real proxy reads, writes and calls a context that rejects any other receiver',bool(before==='first'&&host.mode==='second'&&attempt(()=>rec.c.mode).value==='second'&&!Object.hasOwn(host,'mode')&&
    rec.c.plain===host.plain&&rec.c.missing===undefined&&'mode' in rec.c&&out?.length===3&&given.every((v,i)=>out[i]===v)&&silent?.[0]===7&&failed==='stopped'&&
    same(seen.map(x=>x.slice(0,4)),[['measure',true,'first',1],['tag',true,'first',1],['fail',true,'first',2]])));
  t.facts={calls:seen.length};
  return t;
}

export function cnvRecordState(source){
  const t=new Theory('cnv-record-state','A recorded call carries the listed state, the dash and the call itself');
  const {tree,part}=recorderParts(source),words=new Words(),whole=part('state'),each=one(whole,ts.isArrowFunction,'property text'),push=part('add');
  const LISTED=['font','fillStyle','strokeStyle','textAlign','textBaseline','letterSpacing','globalAlpha','lineWidth','globalCompositeOperation'],KINDS=['string','number','undefined','object','boolean','function'];
  function property(key){
    const type=t.int(key+'Type'),missing=t.bool(key+'Missing'),text=t.int(key+'Text'),is=k=>eq(type,words.code(k));
    t.assume(or(...KINDS.map(is)),implies(missing,or(is('undefined'),is('object'))),implies(is('undefined'),missing));
    return {value:Id(text,{type,nullish:missing}),entry:ite(or(is('string'),is('number')),text,ite(missing,words.code(''),words.code('object')))};
  }
  let run;
  const one_=property('value'),props=Object.fromEntries(LISTED.map(k=>[k,property(k)])),start=r=>{run=r;};
  const calls={'String':([v])=>Word(v?.code??run.fresh('Int','text')),'.map':([f],pc,node,list)=>f?.sort==='Fn'&&list?.sort==='List'?List(list.items.map(x=>run.inline(f.node,[x],pc))):NONE,
    '.join':([by],pc,node,list)=>Str((list?.items??[]).flatMap((v,i)=>[...(i?[literal(by)??atom('unknown')]:[]),...run.textOf(v)]))};
  const text=execute(t,source,each,'property text','d42e4f0b69c43c1d793035c573697014c54c69783a2440e34b510bfa612c6ac5',{words,calls,start,scope:'body',env:{k:Str([atom('name')]),ctx:Rec({},{at:k=>shape(k)==='name'?one_.value:NONE})},
    notes:'A value is described by its type, by whether it is null or undefined, and by the text that String gives for it. Canvas gives back colours, fonts and keywords in one serialized form.'});
  t.prove('A text or a number gives its text, a missing property an empty text, and any other value the word object',and(text.complete(),bool(text.returns.length===1),eq(run.name(text.returns[0]?.value??NONE)??'0',one_.entry)));
  const all_=execute(t,source,whole,'state','60aee9ecd6ff12c4141abec26a3cedcb65eab522d2fa6d0e90d55bf9d0231906',{words,calls,scope:'body',
    env:{'this.ctx':Rec({},{at:k=>props[literal(k)]?.value??NONE}),'this.dash':Str([atom('dash')])},start:r=>{run=r;r.env.STATE=r.value(local(tree,'STATE').initializer);},
    notes:'STATE is evaluated from the source. The other writable attributes of the context, which TypeScript lists for CanvasRenderingContext2D, are not part of the text: cnv-record-misses has the consequences. The text splits back into its values because none of them contains a bar; the font stacks of kit/canvas.ts do not.'});
  t.prove('The state text has the nine listed properties in their order, separated by bars, and then the dash',and(all_.complete(),bool(all_.returns.length===1),
    run.sameText(all_.returns[0]?.value??NONE,Str([...LISTED.flatMap(k=>[atom('word',{code:props[k].entry}),'|']),atom('dash')]))));
  const box=Rec({}),ops=Rec({});
  const added=execute(t,source,push,'add','87536f794d81a5ebe91f11d667d029bbe60828e9aa52a5ea371c62f58d27db3d',{words,scope:'body',start,env:{sig:Str([atom('call')]),box,'this.ops':ops},
    calls:{'this.state':()=>Str([atom('state')]),'.push':([v],pc,node,list)=>{run.emit('push',pc,{v,list});}},notes:'The state is read when the call is recorded, before the call runs.'});
  const [e]=added.events('push');
  t.prove('A recorded call is appended once as its state, a separator, the call text and its box',and(added.complete(),bool(added.events('push').length===1&&e?.list===ops&&e?.v?.items?.length===2&&shape(e.v.items[0])==='state "#" call'&&e.v.items[1]===box),e?.pc??'false'));

  const {Recorder,STATE}=recorder(source),values={font:'600 21px "A b", serif',fillStyle:'#112233',strokeStyle:'rgba(1, 2, 3, 0.5)',textAlign:'center',textBaseline:'middle',letterSpacing:'2px',globalAlpha:.25,lineWidth:3,globalCompositeOperation:'lighter'};
  const cases=[values,{...values,fillStyle:{},strokeStyle:new Raster(2,2).createLinearGradient(0,0,1,0)},{...values,letterSpacing:undefined,font:null}].map(v=>{
    const host={...v,fillRect(){},setLineDash(){}},r=new Recorder(host,9,9);
    attempt(()=>{r.c.setLineDash([4,2]);r.c.fillRect(1,2,3,4);});
    const shown=x=>x===undefined||x===null?'':typeof x==='object'?'object':String(x);
    return r.ops.length===1&&r.ops[0][0]===[...LISTED.map(k=>shown(v[k])),'[4,2]'].join('|')+'#fillRect[1,2,3,4]'&&same(r.ops[0][1],[1,2,4,6]);
  });
  const fonts=['SANS','SANS_LABEL','SERIF','MONO'].map(k=>run.value(local(source.tree(canvasFile),k).initializer)).map(v=>literal(v));
  t.prove('The real recorder writes this text for texts, numbers, gradients and missing properties, and the site fonts contain no bar',bool(same(Array.from(STATE),LISTED)&&cases.every(Boolean)&&fonts.every(f=>f&&!f.includes('|'))));
  t.facts={properties:LISTED.length};
  return t;
}

export function cnvRecordPath(source){
  const t=new Theory('cnv-record-path','The box around a path is the smallest box of its points with the padding on each side','QF_LIRA');
  const {part}=recorderParts(source),m=part('around'),pad=t.real('padding'),count=t.int('pointCount'),j=t.int('trackedPoint'),k=t.int('point');
  const P=[t.real('trackedX'),t.real('trackedY')],C=[t.real('pointX'),t.real('pointY')],low=[t.real('lowX'),t.real('lowY')],high=[t.real('highX'),t.real('highY')];
  t.assume(le(0,count),le(0,k),le(k,count));
  for(const Q of [P,C])for(const a of [0,1])t.assume(le(low[a],Q[a]),le(Q[a],high[a]));
  const tracked=n=>and(le(0,j),lt(j,n)),points=Rec({},{length:op('*',2,count),at:index=>{
    const is=(n,a)=>eq(index.code??run.fresh('Int','index'),add(op('*',2,n),a));
    return Real(ite(and(tracked(count),is(j,0)),P[0],ite(and(tracked(count),is(j,1)),P[1],ite(is(k,0),C[0],ite(is(k,1),C[1],run.fresh('Real','coordinate'))))));
  }});
  let run,base,before,after,go,end;
  const steps=t.int('pointsVisited'),state=()=>({...Object.fromEntries(SIDES.map(s=>[s,run.env[s].read()])),i:run.env.i.read().code});
  function free(key,i){
    for(const s of SIDES){run.f.vars[s]={sort:'Real',code:t.real(key+s.toUpperCase())};run.f.vars[s+'.side']={sort:'Int',code:t.int(key+s.toUpperCase()+'Side')};}
    run.f.vars.i={sort:'Int',code:i};
  }
  const found=(s,n)=>and(le(0,n),le(n,count),eq(s.i,op('*',2,n)),...SIDES.map((x,a)=>eq(s[x].cls,ite(eq(n,0),a<2?1:'(- 1)',0))),
    ...[0,1].map(a=>and(run.less(Real(low[a]),s[SIDES[a]],false),run.less(s[SIDES[a+2]],Real(high[a]),false),
      or(not(tracked(n)),and(run.less(s[SIDES[a]],Real(P[a]),false),run.less(Real(P[a]),s[SIDES[a+2]],false))))));
  function loop(r,node,pc){
    for(const d of node.initializer.declarations)r.bind(d,pc,true);
    base=state();
    free('at',op('*',2,k));before=state();
    [go]=r.f.condition(pc,and(found(before,k),r.test(node.condition,pc)),node,'points');
    const body=r.f.walk(node.statement,go);
    r.value(node.incrementor,union(body.next,body.skip));after=state();
    free('end',t.int('endIndex'));end=state();
    t.assume(found(end,steps),not(r.test(node.condition,pc)));
    return outcome(pc);
  }
  execute(t,source,m,'around','adc5da60ce4cd270b80b6f9f21e7acfcfaa684069fc25259294808c25eaa2e87',{wide:SIDES,env:{pad:Real(pad),'this.pts':points},loop,start:r=>{run=r;},
    notes:'The point list holds pairs of finite numbers. Canvas ignores a path command with a number that is not finite, but the recorder keeps it: cnv-record-misses has the consequence. Math.min and Math.max start from the infinities, which are smaller or larger than every number. The proof is an induction over the points with one arbitrary tracked point and arbitrary bounds. The index certificate of lib/indices.mjs covers the array reads.'});
  const [none_,box]=run.returns,sides=(box?.value.items??[]).map(v=>run.ext(v)),ready=sides.length===4;
  t.prove('A path without points gives an empty box at the corner of the canvas',and(run.complete(),bool(run.returns.length===2&&none_?.value.items?.length===4),eq(none_?.pc??'false',eq(count,0)),...(none_?.value.items??[]).map(v=>eq(run.real(v),'0.0'))));
  t.prove('The search starts without a point and each step takes the next pair of numbers as one point',and(implies(lt(0,count),found(base,'0')),implies(go,found(after,add(k,1)))));
  t.prove('The box holds every point of the path with the padding on each side',implies(tracked(count),and(bool(ready),...sides.map(s=>eq(s.cls,0)),
    ...(ready?[0,1].flatMap(a=>[le(sides[a].code,sub(P[a],pad)),le(add(P[a],pad),sides[a+2].code)]):[]))));
  t.prove('The box is no larger than any bounds around the points, widened by the padding',implies(lt(0,count),and(bool(ready),...(ready?[0,1].flatMap(a=>[le(sub(low[a],pad),sides[a].code),le(sides[a+2].code,add(high[a],pad))]):[]))));
  t.facts={sides:sides.length};
  return t;
}

const given=(premise,claim)=>or(not(premise),claim);

export function cnvRecordBounds(source){
  const t=new Theory('cnv-record-bounds','Each recorded box holds what its call draws','QF_LIRA');
  const {tree,part}=recorderParts(source),m=part('op'),words=new Words(),key=t.int('methodName'),is=(...list)=>or(...list.map(s=>eq(key,words.code(s))));
  const n=Array.from({length:6},(_,i)=>t.real('n'+i)),lw=t.real('lineWidth'),W=t.int('canvasWidth'),H=t.int('canvasHeight');
  const pathBox=SIDES.map(s=>t.real('path'+s.toUpperCase())),drawn=t.bool('pathHasPoints'),ink=['left','ascent','right','descent'].map(s=>t.real(s+'Ink'));
  const length=t.int('textLength'),spaced=t.bool('letterSpacingSupported'),spacingText=t.int('letterSpacingText'),numeric=t.bool('letterSpacingIsNumber'),spacing=t.real('letterSpacingNumber'),total=t.real('spacingTotal');
  t.assume(lt('0.0',lw),lt(0,W),lt(0,H),le(pathBox[0],pathBox[2]),le(pathBox[1],pathBox[3]),le('0.0',add(ink[0],ink[2])),le('0.0',add(ink[1],ink[3])),le(0,length),le('0.0',total));
  const PIECES=['moveTo','lineTo','rect','arc','quadraticCurveTo','bezierCurveTo'],TEXT=[...PIECES,'closePath'];
  const SILENT=['measureText','createLinearGradient','createRadialGradient','createConicGradient','createPattern','getLineDash','getContextAttributes','isPointInPath','isPointInStroke','getImageData','getTransform'];
  const list=Rec({},{name:'a',at:i=>Rec({},{name:'a['+i.code+']'})}),numbers=Rec({},{at:i=>Real(n[Number(i.code)]??run.fresh('Real','argument'))}),points=Rec({}),factors=[];
  let run,quiet=[];
  const log=(name,v)=>({read:()=>v,write:(w,pc)=>run.emit(name,pc,{v:w})});
  execute(t,source,m,'op','a7982385cbb6e1e59811b8d7e9aa1dec3963de3bcf073bd677e719e29883864d',{words,
    env:{k:Word(key),a:list,Number:Rec({},{name:'Number'}),'this.ctx':Rec({lineWidth:Real(lw),letterSpacing:Word(spacingText,{nullish:not(spaced)})}),'this.width':Int(W),'this.height':Int(H),
      'this.pts':log('new points',points),'this.path':log('path text',Str([atom('path')])),'this.dash':log('dash',Str([atom('dash')]))},
    start:r=>{run=r;const [names]=local(tree,'QUIET').initializer.arguments??[];quiet=names?(r.value(names).items??[]).map(literal):[];},
    multiply:(a,b)=>{factors.push([a,b]);return Real(factors.length===1?total:run.fresh('Real','product'));},
    calls:{
      '.map':([f],pc,node,v)=>v===list&&f?.name==='Number'?numbers:NONE,
      'JSON.stringify':([v])=>Str([atom('json('+(v?.name??'?')+')')]),
      'String':([v])=>v?.name==='a[0]'?Str([atom('text')],{length}):v??NONE,
      'this.ctx.measureText':([v],pc)=>{run.emit('measure',pc,{v});return Rec(Object.fromEntries(['Left','Ascent','Right','Descent'].map((s,i)=>['actualBoundingBox'+s,Real(ink[i])])));},
      'parseFloat':([v])=>{const zeroText=eq(run.name(v??NONE)??run.fresh('Int','text'),words.code('0'));return Real(ite(zeroText,'0.0',spacing),{truthy:and(or(zeroText,numeric),ne(ite(zeroText,'0.0',spacing),'0.0'))});},
      '.push':(args,pc,node,to)=>{run.emit('points',pc,{args,to});},
      'this.add':([sig,box],pc)=>{run.emit('add',pc,{sig,box:(box?.items??[]).map(v=>run.real(v))});},
      'this.around':([by])=>List(pathBox.map((v,a)=>Real(ite(drawn,(a<2?sub:add)(v,run.real(by??NONE)),'0.0')))),
      'QUIET.has':([v])=>Bool(v?.code===key?is(...quiet):run.fresh('Bool','member')),
    },
    notes:'The numbers are finite, the line width is above 0 (Canvas keeps no other), and an arc has a radius of at least 0 (Canvas throws for another one). around gives the box of cnv-record-path. measureText gives the ink of the text around its anchor for the current font, alignment and baseline. The shapes follow Canvas 2D without a transform. '+
      'A square cap reaches 0.71 line widths from the end of a line, a miter join of 60 degrees or more reaches one line width, and a sharper one can reach further: cnv-record-misses has the case. The outline of a letter with a sharp corner can reach further than the line width and four pixels in the same way. '+
      'The compositing modes copy, source-in, source-out, destination-in and destination-atop also clear the canvas around a shape, and a shadow paints there: cnv-record-misses has both cases. A blur filter, which no case shows, spreads the shape in the same way. The two extra pixels are for antialiasing.'});
  const once=name=>{const e=run.events(name);return and(...e.flatMap((x,i)=>e.slice(i+1).map(y=>not(and(x.pc,y.pc)))),'true');};
  const adds=run.events('add'),pushes=run.events('points'),real=v=>run.real(v);
  const boxed=(names,sides)=>and(...adds.map(e=>given(and(e.pc,is(...names)),e.box.length===4?and(...e.box.map((v,a)=>eq(v,sides[a]))):'false')));
  t.prove('Each call starts a path, adds to it, sets the dash, is recorded once, or only reads or creates something',and(run.complete(),
    eq(run.when('new points'),is('beginPath')),eq(run.when('points'),is(...PIECES)),eq(run.when('path text'),is('beginPath',...TEXT)),eq(run.when('dash'),is('setLineDash')),
    eq(run.when('add'),not(is('beginPath',...TEXT,'setLineDash',...SILENT))),...['new points','points','path text','dash','add'].map(once)));
  t.prove('beginPath empties the path, and every other path command adds its name and arguments to the path text',and(bool(run.events('new points').every(e=>e.v.sort==='List'&&!e.v.items.length)),
    ...run.events('path text').flatMap(e=>[given(and(e.pc,is('beginPath')),bool(literal(e.v)==='')),given(and(e.pc,is(...TEXT)),run.sameText(e.v,Str([atom('path'),atom('word',{code:key}),atom('json(a)'),';'])))]),
    bool(run.events('dash').every(e=>shape(e.v)==='json(a[0])'))));
  const corner=(x,y)=>[add(n[0],x),add(n[1],y)],ENDS={moveTo:n.slice(0,2),lineTo:n.slice(0,2),rect:[n[0],n[1],...corner(n[2],n[3])],arc:[sub(n[0],n[2]),sub(n[1],n[2]),...corner(n[2],n[2])],quadraticCurveTo:n.slice(0,4),bezierCurveTo:n};
  t.prove('Each path command adds exactly its end and control points, the opposite corners of its rectangle or those of the square around its circle',and(bool(pushes.every(e=>e.to===points)),
    ...Object.entries(ENDS).flatMap(([name,want])=>pushes.map(e=>given(and(e.pc,is(name)),e.args.length===want.length?and(...e.args.map((v,i)=>eq(real(v),want[i]))):'false')))));

  const B=SIDES.map(s=>t.real('any'+s.toUpperCase())),spot=key=>[t.real(key+'X'),t.real(key+'Y')],[now,begin,q,u,v,w,r,s_]=['current','subpathStart','drawn','u','v','w','r','s'].map(spot);
  const holds=(box,[x,y])=>and(le(box[0],x),le(x,box[2]),le(box[1],y),le(y,box[3])),mid=(x,a,b)=>or(and(le(a,x),le(x,b)),and(le(b,x),le(x,a))),on=(x,a,b)=>and(mid(x[0],a[0],b[0]),mid(x[1],a[1],b[1]));
  const held=and(holds(B,now),holds(B,begin),...pushes.flatMap(e=>e.args.flatMap((_,i)=>i%2||!e.args[i+1]?[]:[given(e.pc,holds(B,[real(e.args[i]),real(e.args[i+1])]))])));
  const near=([x,y])=>and(le('0.0',n[2]),le(sub(n[0],n[2]),x),le(x,add(n[0],n[2])),le(sub(n[1],n[2]),y),le(y,add(n[1],n[2]))),A=n.slice(0,2),D=n.slice(2,4),E=n.slice(4,6);
  const lines={moveTo:and(...q.map((x,a)=>eq(x,A[a]))),lineTo:on(q,now,A),rect:on(q,A,corner(n[2],n[3])),arc:or(near(q),and(near(s_),on(q,now,s_))),closePath:on(q,now,begin)};
  t.prove('A box around the current point and the added points holds every drawn line, rectangle and circle',implies(and(is(...Object.keys(lines)),held,...Object.entries(lines).map(([name,x])=>given(is(name),x))),holds(B,q)));
  t.prove('The same box holds every point of a quadratic and of a cubic curve',implies(and(is('quadraticCurveTo','bezierCurveTo'),held,on(u,now,A),on(v,A,D),
    ite(is('quadraticCurveTo'),on(q,u,v),and(on(w,D,E),on(r,u,v),on(s_,v,w),on(q,r,s_)))),holds(B,q)));

  const least=(a,b)=>ite(le(a,b),a,b),largest=(a,b)=>ite(le(a,b),b,a),far=corner(n[2],n[3]),R=[least(n[0],far[0]),least(n[1],far[1]),largest(n[0],far[0]),largest(n[1],far[1])];
  const wider=(box,by)=>box.map((x,a)=>(a<2?sub:add)(x,by));
  t.prove('A filled or cleared rectangle has exactly itself as its box, and an outlined one is widened by the line width, for sides of either sign',and(boxed(['fillRect','clearRect'],R),boxed(['strokeRect'],wider(R,lw))));
  t.prove('A fill has the box of its path and two pixels around it, and a stroke one line width more',implies(drawn,and(boxed(['fill'],wider(pathBox,'2.0')),boxed(['stroke'],wider(pathBox,add(lw,'2.0'))))));
  const size=ite(lt(spacing,'0.0'),op('-',spacing),spacing),pad=op('+','4.0',total,ite(is('strokeText'),lw,'0.0'));
  t.prove('A text has its measured ink as its box, with four pixels, the letter spacing of every character and the line width of an outline around it',
    and(bool(factors.length===1&&run.events('measure').every(e=>shape(e.v)==='text')),eq(run.when('measure'),is('fillText','strokeText')),
      given(is('fillText','strokeText'),and(eq(real(factors[0]?.[0]??NONE),ite(and(spaced,or(eq(spacingText,words.code('0')),numeric),ne(spacingText,words.code('0'))),size,'0.0')),eq(factors[0]?.[1].code??'0',add(length,1)))),
      boxed(['fillText','strokeText'],[sub(sub(n[1],ink[0]),pad),sub(sub(n[2],ink[1]),pad),add(add(n[1],ink[2]),pad),add(add(n[2],ink[3]),pad)])));
  const BOUNDED=['fillRect','clearRect','strokeRect','fill','stroke','fillText','strokeText'];
  t.prove('Every other recorded call has the whole canvas as its box',and(...adds.map(e=>given(and(e.pc,not(is(...BOUNDED))),e.box.length===4?and(...e.box.map((x,a)=>eq(x,a<2?'0.0':op('to_real',a===2?W:H)))):'false'))));
  t.prove('A record names its method and arguments, and that of a fill or a stroke the path as well',and(...adds.flatMap(e=>[given(and(e.pc,is('fill','stroke')),run.sameText(e.sig,Str([atom('word',{code:key}),atom('path'),atom('json(a)')]))),
    given(and(e.pc,not(is('fill','stroke'))),run.sameText(e.sig,Str([atom('word',{code:key}),atom('json(a)')])))])));
  t.prove('The sides of every recorded box are in order',and(...adds.map(e=>given(e.pc,e.box.length===4?and(le(e.box[0],e.box[2]),le(e.box[1],e.box[3])):'false'))));
  const {methods}=contextApi(),painting=Object.keys(methods).filter(k=>methods[k].includes('void'));
  t.prove('In the DOM types every ignored method returns something, and every method that the recorder names exists',bool(same([...quiet].sort(),[...SILENT].sort())&&quiet.every(k=>methods[k]&&!painting.includes(k))&&['beginPath','setLineDash',...TEXT,...BOUNDED].every(k=>painting.includes(k))));
  t.facts={ignored:quiet.length,painting:painting.length};
  return t;
}

export function cnvRecordTake(source){
  const t=new Theory('cnv-record-take','The returned rectangle holds everything that changed between two drawings','QF_LIRA');
  const {part}=recorderParts(source),m=part('take'),arrow=local(m,'grow').initializer;
  const W=t.int('canvasWidth'),H=t.int('canvasHeight'),earlier=t.bool('earlierDrawing'),i=t.int('position'),j=t.int('trackedPosition'),repeated=t.bool('everyCallRepeated');
  const count={now:t.int('newCallCount'),was:t.int('oldCallCount')},most=ite(lt(count.now,count.was),count.was,count.now),WHO=['now','was'];
  const entry=key=>{const e={record:t.int(key+'Record'),box:SIDES.map(s=>t.real(key+s.toUpperCase()))};t.assume(le(e.box[0],e.box[2]),le(e.box[1],e.box[3]));return e;};
  const T={now:entry('trackedNew'),was:entry('trackedOld')},C={now:entry('new'),was:entry('old')};
  const choose=(index,a,b,rest)=>ite(eq(index,j),a,ite(eq(index,i),b,rest));
  const here=Object.fromEntries(WHO.map(w=>[w,{record:choose(i,T[w].record,C[w].record,0),box:SIDES.map((_,a)=>choose(i,T[w].box[a],C[w].box[a],'0.0'))}]));
  const changed=(e,n)=>and(le(0,n),lt(n,most),or(not(lt(n,count.now)),not(lt(n,count.was)),ne(e.now.record,e.was.record)));
  const low=[t.real('lowX'),t.real('lowY')],high=[t.real('highX'),t.real('highY')];
  t.assume(lt(0,W),lt(0,H),le(0,count.now),le(0,count.was),le(0,i));
  for(const [e,n] of [[T,j],[here,i]]){
    t.assume(given(repeated,not(changed(e,n))));
    for(const w of WHO)t.assume(given(and(changed(e,n),lt(n,count[w])),and(...[0,1].flatMap(a=>[le(low[a],e[w].box[a]),le(e[w].box[a+2],high[a])]))));
  }
  let run,base,before,after,go,end,left='true';
  const drawing=(w,more={})=>Rec({},{length:count[w],...more,at:index=>{
    const n=index.code??run.fresh('Int','index');
    return List([Word(choose(n,T[w].record,C[w].record,run.fresh('Int','record'))),List(SIDES.map((_,a)=>Real(choose(n,T[w].box[a],C[w].box[a],run.fresh('Real','side')))))],and(le(0,n),lt(n,count[w])));
  }});
  const fresh=drawing('now'),old=drawing('was',{truthy:earlier,nullish:not(earlier)}),kept={};
  const cell=(key,v)=>({read:()=>v,write:(w,pc)=>{v=run.pick(pc,w,v);kept[key]=v;}});
  const state=()=>({...Object.fromEntries(SIDES.map(s=>[s,run.env[s].read()])),i:run.env.i.read().code});
  const free=(key,n)=>{
    for(const s of SIDES){run.f.vars[s]={sort:'Real',code:t.real(key+s.toUpperCase())};run.f.vars[s+'.side']={sort:'Int',code:t.int(key+s.toUpperCase()+'Side')};}
    run.f.vars.i={sort:'Int',code:n};
  };
  const inside=(box,s)=>and(...[0,1].flatMap(a=>[run.less(s[SIDES[a]],Real(box[a]),false),run.less(Real(box[a+2]),s[SIDES[a+2]],false)]));
  const seen=s=>eq(s.x0.cls,0),covers=s=>and(le(0,s.i),le(s.i,most),
    ite(seen(s),and(...SIDES.map(x=>eq(s[x].cls,0)),le(s.x0.code,s.x1.code),le(s.y0.code,s.y1.code),not(repeated),...[0,1].flatMap(a=>[le(low[a],s[SIDES[a]].code),le(s[SIDES[a+2]].code,high[a])])),
      and(...SIDES.map((x,a)=>eq(s[x].cls,a<2?1:'(- 1)')))),
    given(and(changed(T,j),lt(j,s.i)),and(seen(s),...WHO.map(w=>given(lt(j,count[w]),inside(T[w].box,s))))));
  function loop(r,node,pc){
    for(const d of node.initializer.declarations)r.bind(d,pc,true);
    base=state();
    free('at',i);before=state();
    [go]=r.f.condition(pc,and(covers(before),r.test(node.condition,pc)),node,'positions');
    const body=r.f.walk(node.statement,go);
    r.value(node.incrementor,union(body.next,body.skip));after=state();
    left=and(...[body.ret,body.fail,body.stop].map(not));
    free('end',t.int('endPosition'));end=state();
    t.assume(covers(end),not(r.test(node.condition,pc)));
    return outcome(pc);
  }
  execute(t,source,m,'take','070bf77777f5deee8de3cebfcb6abb02839a67ff309ca8d5f5ddb1db7d301583',{wide:SIDES,loop,start:r=>{run=r;},
    env:{'this.ops':cell('ops',fresh),'this.last':cell('last',old),'this.pts':cell('pts',Rec({})),'this.path':cell('path',Str([atom('path')])),'this.width':Int(W),'this.height':Int(H)},
    notes:'The canvas has whole numbers of pixels and every box has finite sides. A drawing covers the canvas before it paints anything else, as a repaint does. The proof is an induction over the positions of the two lists with one arbitrary tracked position and arbitrary bounds. Calls are compared at the same position, so an inserted or removed call makes the later calls count as changed: the rectangle gets larger and stays correct. The first calls of a drawing are recorded with the state that the last one left, so they too can count as changed until the drawing sets that state again. '+
      'The painting contract of the pixel claim: equal records paint a pixel alike, and a call paints no pixel outside its box. cnv-record-state and cnv-record-bounds give the reasons, and cnv-record-misses has the cases where it fails, such as compositing modes that clear the canvas around a shape, shadows and fonts that load between two drawings. The dash text stays from one drawing to the next, as the dash of the context does. The path text and its points do not, although the context keeps its path, so a drawing has to begin its own paths.'});
  const grown=[],adder=execute(t,source,arrow,'grow','bc07352abd9d9f9ee932d589031f92bf07e954b80b6d62b5bab9f7abb25cd2a5',{scope:'body',env:{b:List(T.now.box.map(x=>Real(x)))},
    start:r=>{for(const s of SIDES){const v=Ext(t.int('grow'+s.toUpperCase()+'Side'),t.real('grow'+s.toUpperCase()));grown.push(v);r.env[s]=r.variable('grown_'+s,v);}},
    notes:'The steps of the comparison inline this function. Its variables can still be infinite.'});
  t.prove('Growing takes the outer side of the two boxes on each side',and(adder.complete(),...SIDES.map((s,a)=>{
    const v=adder.env[s].read(),x=grown[a],y=Real(T.now.box[a]),out=a<2?(p,q)=>adder.less(p,q,false):(p,q)=>adder.less(q,p,false);
    return and(out(v,x),out(v,y),or(adder.equal(v,x),adder.equal(v,y)));
  })));

  const results=run.returns.map(r=>cases(r.value,r.pc)),[first=[],...later]=results;
  t.prove('The first drawing gives the whole canvas',and(run.complete(),bool(first.length===1&&first[0].v.sort==='Rec'),eq(first[0]?.pc??'false',not(earlier)),
    ...['x','y','w','h'].map((k,a)=>eq(run.int(first[0]?.v.fields?.[k]??NONE),[0,0,W,H][a]))));
  const gone=v=>v?.sort==='List'&&v.items.length===0;
  t.prove('Each drawing is kept for the next comparison, and the next one starts without calls and without a path',bool(kept.last===fresh&&gone(kept.ops)&&gone(kept.pts)&&literal(kept.path)===''));
  t.prove('The comparison starts with an empty box, and each step adds the old and the new box of a changed call and nothing for a repeated one',
    and(implies(earlier,covers(base)),implies(go,and(covers(after),eq(after.i,add(i,1)),left))));
  t.prove('After the comparison the box holds the old and the new box of every changed call',implies(and(earlier,changed(T,j)),and(seen(end),...WHO.map(w=>given(lt(j,count[w]),inside(T[w].box,end))))));
  t.prove('A drawing that repeats every call of the last one gives nothing',implies(and(earlier,repeated),union(...later.flat().filter(r=>r.v.sort==='None').map(r=>r.pc))));
  t.facts={returns:results.map(r=>r.length)};
  return t;
}

export function cnvRecordRectangle(source){
  const t=new Theory('cnv-record-rectangle','From the box of the changes to whole pixels of the canvas','QF_LIRA');
  const {part}=recorderParts(source),m=part('take'),statements=[...m.body.statements],W=t.int('canvasWidth'),H=t.int('canvasHeight');
  const U=SIDES.map(s=>t.real('changes'+s.toUpperCase())),any=SIDES.map(s=>t.real('call'+s.toUpperCase())),px=t.int('pixelX'),py=t.int('pixelY');
  const ordered=box=>and(le(box[0],box[2]),le(box[1],box[3])),inside=(a,b)=>and(le(b[0],a[0]),le(b[1],a[1]),le(a[2],b[2]),le(a[3],b[3]));
  t.assume(lt(0,W),lt(0,H));
  const run=follow(t,source,m,'rectangle',statements.slice(statements.findIndex(ts.isForStatement)+1),{env:{'this.width':Int(W),'this.height':Int(H),...Object.fromEntries(SIDES.map((s,a)=>[s,Real(U[a])]))}});
  const results=run.returns.flatMap(r=>cases(r.value,r.pc)),rects=results.filter(r=>r.v.sort==='Rec').map(({pc,v})=>({pc,...v.fields})),nothing=union(...results.filter(r=>r.v.sort==='None').map(r=>r.pc));
  const AXES=[['x','w',W,px],['y','h',H,py]],real=v=>op('to_real',v),onCanvas=and(le(0,px),lt(px,W),le(0,py),lt(py,H));
  const touches=(box,by)=>and(...AXES.flatMap(([,,,p],a)=>[lt(sub(box[a],by),add(real(p),'1.0')),lt(real(p),add(box[a+2],by))]));
  const returned=or(...rects.map(r=>and(r.pc,...AXES.flatMap(([o,l,,p])=>[le(run.int(r[o]),p),lt(p,add(run.int(r[o]),run.int(r[l])))]))),'false');
  t.prove('The result is a rectangle with whole sides that is not empty and lies on the canvas, or nothing',and(run.complete(),bool(rects.length===1&&results.every(r=>['Rec','None'].includes(r.v.sort))&&rects.every(r=>['x','y','w','h'].every(k=>r[k]?.sort==='Int'))),
    eq(nothing,not(union(...rects.map(r=>r.pc)))),...rects.map(r=>implies(r.pc,and(...AXES.flatMap(([o,l,size])=>[le(0,run.int(r[o])),lt(0,run.int(r[l])),le(add(run.int(r[o]),run.int(r[l])),size)]))))));
  t.prove('Every pixel of the canvas that touches a box of a changed call, or the pixel around it, is in the rectangle',implies(and(ordered(any),inside(any,U),onCanvas,touches(any,'1.0')),returned));
  t.prove('The rectangle ends less than two pixels outside the box of the changes',and(...rects.map(r=>implies(r.pc,and(...AXES.flatMap(([o,l],a)=>[lt(sub(U[a],'2.0'),real(run.int(r[o]))),lt(real(add(run.int(r[o]),run.int(r[l]))),add(U[a+2],'2.0'))]))))));
  t.prove('Nothing comes back for changed calls exactly when their boxes end a pixel or more outside the canvas on one side',
    implies(ordered(U),eq(nothing,or(...AXES.flatMap(([,,size],a)=>[le(U[a+2],'(- 1.0)'),le(add(real(size),'1.0'),U[a])])))));
  const [b0,b1,a0,a1]=['oldColourBefore','newColourBefore','oldColourAfter','newColourAfter'].map(k=>t.int(k)),repeated=t.bool('recordRepeated'),calls=['old','new'].map(k=>({there:t.bool(k+'CallExists'),box:SIDES.map(s=>t.real(k+s.toUpperCase()))}));
  const paints=c=>and(c.there,touches(c.box,'0.0'));
  t.prove('Position by position, the calls of both drawings leave a pixel outside the rectangle with the same colour',implies(and(onCanvas,not(returned),eq(b0,b1),
    ...calls.map(c=>and(ordered(c.box),or(repeated,not(c.there),inside(c.box,U)))),or(not(repeated),eq(a0,a1)),or(repeated,and(...calls.map((c,i)=>or(paints(c),eq([a0,a1][i],[b0,b1][i])))))),eq(a0,a1)));
  t.facts={results:results.length};
  return t;
}

export function cnvRecordMisses(source){
  const t=new Theory('cnv-record-misses','Real drawings through the recorder, and the changes that it does not see');
  const {Recorder,STATE}=recorder(source),W=44,H=32,px=t.int('pixelX'),py=t.int('pixelY'),RED='#c03020',BLUE='#2050c0',start=repaint(W,H);
  const tests=siteTests(source,dirtyTest,{Recorder});
  t.prove('The recorder passes the tests that the site has for it',bool(tests.length===6&&tests.every(r=>r.passed)));
  const runs=[1,2].flatMap(seed=>drawings(seed,96,W,H)).map(({first,second})=>attempt(()=>compare(Recorder,W,H,first,second,c=>{c.lineJoin='round';c.lineCap='square';})).value);
  t.prove('Drawings painted through the recorder have the same pixels as without it, and every pixel that changes is in the rectangle',
    bool(runs.every(r=>r&&r.direct&&!r.missed.length&&same(r.start,{x:0,y:0,w:W,h:H}))&&runs.some(r=>r.changed.length&&r.rect&&r.rect.w*r.rect.h<W*H)));
  const corners=(k,r)=>Array.from({length:k},(_,i)=>[22+r*Math.cos(2*Math.PI*i/k+.3),16+r*Math.sin(2*Math.PI*i/k+.3)]);
  const joins=[3,4,6].flatMap(k=>[1,3,6].flatMap(width=>[true,false].map(closed=>{
    const [first,...rest]=corners(k,8),draw=c=>[...repaint(W,H),['set','lineCap','square'],['set','strokeStyle',c],['set','lineWidth',width],['beginPath'],['moveTo',...first],...rest.map(p=>['lineTo',...p]),...(closed?[['closePath']]:[]),['stroke']];
    return attempt(()=>compare(Recorder,W,H,draw(RED),draw(BLUE))).value;
  })));
  t.prove('Square caps and miter joins of 60 degrees or more stay in the box of their stroke',bool(joins.every(r=>r&&r.changed.length>0&&!r.missed.length)));
  const bar=(x,c)=>[['set','fillStyle',c],['fillRect',x,10,3,3]],bars=[...bar(4,RED),...bar(14,BLUE),...bar(24,RED)];
  const change=(first,second,earlier)=>attempt(()=>compare(Recorder,W,H,first,second,undefined,earlier)).value;
  t.prove('An inserted call shifts the later calls, so the rectangle covers all of them, and an added last call gives only its own box',
    bool(same(change([...start,...bars],[...start,...bar(34,BLUE),...bars])?.rect,{x:3,y:9,w:35,h:5})&&same(change([...start,...bars],[...start,...bars,...bar(34,BLUE)])?.rect,{x:33,y:9,w:5,h:5})));

  class Picture{#look;constructor(look){this.#look=look;}get look(){return this.#look;}get width(){return 12;}get height(){return 12;}}
  class Shape{#x;constructor(x){this.#x=x;}get polygons(){const x=this.#x;return [[[x,8],[x+9,8],[x+9,20],[x,20]]];}}
  const paint=(style,...more)=>[...start,['set','fillStyle',style],...more],line=[['beginPath'],['moveTo',8,16],['lineTo',30,16],['stroke']];
  const placed=(...moves)=>[6,9].map(size=>paint(RED,['save'],...moves,['fillRect',2,2,size,size],['restore']));
  const strokes=(...steps)=>[...start,['set','strokeStyle',RED],['set','lineWidth',4],...steps,...line];
  const shade=(...stops)=>c=>{const g=c.createLinearGradient(0,0,W,0);stops.forEach((s,i)=>g.addColorStop(i,s));c.fillStyle=g;};
  const kinds={
    'A change inside a moved, turned or scaled drawing is looked for at the place that it has without the transform':[placed(['translate',24,12]),placed(['rotate',.5]),placed(['scale',3,2])],
    'A change of a context property that is not listed, such as the line cap or the shadow, is not seen':[['butt','square'].map(v=>strokes(['set','lineCap',v])),
      [3,9].map(d=>[...start,['set','shadowColor',BLUE],['set','shadowOffsetX',d],['set','fillStyle',RED],['fillRect',10,10,6,6]])],
    'A change of the colours of a gradient or of the picture of a pattern is not seen':[[RED,BLUE].map(c=>[...start,shade(c,'#ffffff'),['fillRect',6,6,20,12]]),
      ['a','b'].map(look=>[...start,c=>{c.fillStyle=c.createPattern({look},'repeat');},['fillRect',6,6,20,12]])],
    'A new clip path under the same calls is not seen':[[4,24].map(x=>[...start,['save'],['beginPath'],['rect',x,4,10,20],['clip'],['set','fillStyle',RED],['fillRect',2,2,38,26],['restore']])],
    'A new colour for a path object, an ellipse or a round rectangle is looked for in the corner of the canvas':[[[],new Shape(20)],[['ellipse',22,16,12,8]],[['roundRect',10,8,20,12]]].map(([p,...own])=>[RED,BLUE].map(c=>[...start,['beginPath'],...(p.length?[p]:[]),['set','fillStyle',c],['fill',...own]])),
    'A compositing mode that clears the canvas around a shape changes pixels outside the box of the call':['copy','source-in','source-out','destination-in','destination-atop'].map(mode=>['source-over',mode].map(v=>[...start,['set','fillStyle',RED],['set','globalCompositeOperation',v],['fillRect',10,10,6,6]])),
    'The shadow of a moved shape lies outside the boxes of its call':[[10,13].map(x=>[...start,['set','shadowColor',BLUE],['set','shadowOffsetX',14],['set','fillStyle',RED],['fillRect',x,10,6,6]])],
    'A font that loads between two drawings changes the same text and is not seen':[[()=>Raster.faces.clear(),()=>Raster.faces.set('late',1.5)].map(load=>[load,...start,['set','font','9px late'],['fillText','Station',6,18]])],
    'A path that began before the last comparison is looked for in the corner of the canvas':[[RED,BLUE].map(c=>[...start,['set','fillStyle',c],['fill']])],
    'Another image or path object in the same call is not seen':[['a','b'].map(look=>paint(RED,['drawImage',new Picture(look),8,8])),[6,20].map(x=>paint(RED,['fill',new Shape(x)]))],
    'A changed call with a number that is not finite hides every other change':[[[RED,2],[BLUE,3]].map(([c,h])=>paint(c,['fillRect',20,10,8,8],['fillRect',NaN,1,2,h]))],
    'The tip of a sharp miter join lies outside the box of a stroke or of an outlined text':[[RED,BLUE].map(c=>[...start,['set','strokeStyle',c],['set','lineWidth',4],['beginPath'],['moveTo',6,12],['lineTo',30,16],['lineTo',6,20],['stroke']]),
      [RED,BLUE].map(c=>[...start,['set','strokeStyle',c],['set','lineWidth',10],['set','font','12px a'],['set','textAlign','center'],['strokeText','\u25b2',22,30]])],
    'A dash that restore takes back stays in the records, so setting it again is not seen':[[[],[['setLineDash',[4,4]]]].map(more=>[...start,['save'],['setLineDash',[4,4]],['restore'],['set','strokeStyle',RED],['set','lineWidth',4],...more,...line])],
  };
  const EARLIER={'A path that began before the last comparison is looked for in the corner of the canvas':[...start,['beginPath'],['rect',10,8,20,12]]};
  const missed={};
  Raster.faces.clear();
  for(const [name,pairs] of Object.entries(kinds)){
    const all=pairs.map(([first,second])=>change(first,second,EARLIER[name])),r=all[0],[x,y,w,h]=r?.rect?[r.rect.x,r.rect.y,r.rect.w,r.rect.h]:[0,0,0,0];
    missed[name]=all.map(v=>v?.missed.length??0);
    t.goal(name,and(bool(all.every(v=>v&&v.direct&&v.missed.length>0)),or(...(r?.missed??[]).slice(0,48).map(([a,b])=>and(eq(px,a),eq(py,b))),'false'),not(and(le(x,px),lt(px,x+w),le(y,py),lt(py,y+h)))),'sat','boundary');
  }
  Raster.faces.clear();
  const {attributes,paths}=contextApi(),unlisted=attributes.filter(k=>!Array.from(STATE).includes(k));
  t.prove('A change of any other writable property of the context alone gives nothing',bool(unlisted.length>0&&Array.from(STATE).every(k=>attributes.includes(k))&&unlisted.every(k=>{
    const r=new Recorder(new Raster(W,H),W,H),draw=v=>{r.c[k]=v;r.c.fillRect(0,0,W,H);return r.take();};
    return attempt(()=>draw('first')!==null&&draw('second')===null).value===true;
  })));
  const alone=paths.filter(k=>{
    const r=new Recorder({lineWidth:1,[k](){}},W,H);
    attempt(()=>r.c[k](1,2,3,4,5,6));
    return r.ops.length!==0||r.pts.length===0&&r.path==='';
  });
  t.prove('Of the path methods of the context only arcTo, ellipse and roundRect are recorded as calls of their own and add nothing to the path',bool(paths.length>alone.length&&same([...alone].sort(),['arcTo','ellipse','roundRect'])));
  t.facts={drawings:runs.length,changed:runs.filter(r=>r?.changed.length).length,nothing:runs.filter(r=>r&&!r.rect).length,missed,unlisted};
  return t;
}

export function canvasKit(source){
  return [cnvContext,cnvTexture,cnvSpacing,cnvWrapWords,cnvWrap,cnvEllipsize,cnvCallers,cnvRecordForward,cnvRecordState,cnvRecordPath,cnvRecordBounds,cnvRecordTake,cnvRecordRectangle,cnvRecordMisses].map(f=>f(source));
}
