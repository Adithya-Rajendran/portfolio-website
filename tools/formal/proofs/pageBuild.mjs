// Page generator proofs: the reader navigation of every generated page, article HTML without hydration markers, and the
import assert from 'node:assert/strict';
import { posix, win32 } from 'node:path';
import * as web from '@solidjs/web';
import { ts, fn, one, all, local, fragment, parse } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ite, implies, op } from '../lib/logic.mjs';
import { guarded } from '../lib/guarded.mjs';
import { outcome } from '../lib/control.mjs';
import { createView, serverView, jsxHoles, term, text, same, observe, translation } from '../lib/ui-components.mjs';
import { renderModule } from '../lib/static-render.mjs';
import { documents, at, tag, attr } from '../lib/page-schema.mjs';
import { orderedRoutes, top } from '../lib/page-model.mjs';
import fixture from '../lib/page-inputs.json' with {type:'json'};

const NAV='src/pages/site/reader-nav.tsx', ARTICLE='src/pages/site/article.tsx', SETUP='src/app/components/article/pages.setup.ts';
const LOCATIONS='src/content/locations.ts', APPROACH='src/pages/site/approach.tsx', TYPES='src/app/components/article/types.ts';
const MARKDOWN='src/pages/site/markdown.ts', PARTS='src/app/components/article/parts.tsx', PAGES='src/pages/site/pages.tsx';
const D={
  navImports:'0f088aad2eee3a939751f26732f68251aa44dbaddfbeba9c7587649dafcf35d5',navCurrent:'1fdce65cda48a63e6051bbe9c4d10fa787ffa2585c9c3f13182488c27768539b',navBody:'bb8d8eea8425830d0eaaa937f10a8bd57bf8640326f95475f1c14e0ea66771a1',navItem:'fb4af7207709b400b0ce514636972c7a4b6a0ca1c0bb3ab013db347716e0d508',
  articleImports:'35e149e51553a16271cf959366d56179788bfe7afb0c73582c9839b897d71503',
  setupImports:'2dcbbbc81ad77dc7d416df6649b3d8dd7352c9c782edd8bc4ce733f5b0a68a82',run:'01bb06fe6999734251633817280d00dc2753c440b30eef406f94e58a63388a24',setup:'c36505753fe594abcf83a303e380ed3317d5ad24616b784025c964ffb7bd3fd3',count:'e644c7803bf6c18eb25ef342c5515d25bebf51345af9b173e26ea20ece59d4d5',views:'e644c7803bf6c18eb25ef342c5515d25bebf51345af9b173e26ea20ece59d4d5',read:'34f14a8738aaca9ef7d7765587bf6172c2b49d3bfb1b4f52a5243c610000389d',
  sep:'e644c7803bf6c18eb25ef342c5515d25bebf51345af9b173e26ea20ece59d4d5',
};

const unwrap=e=>{while(ts.isParenthesizedExpression(e))e=e.expression;return e;};
const returned=f=>{
  if(!ts.isBlock(f.body))return unwrap(f.body);
  const last=f.body.statements.at(-1);
  assert(ts.isReturnStatement(last)&&last.expression,'Expected a final return in '+(f.name?.getText()??'callback'));
  return unwrap(last.expression);
};
const lit=(ctx,s)=>({...text(ctx.lits.code(String(s)),{kind:'literal'}),value:String(s)});
const UNDEF=text(0,{present:'false',kind:'none',nil:'false'});
const attrOf=(node,name)=>node?.attrs?.[name]??UNDEF;
const MINUS1='(- 1)';
function pinImports(source,tree,label,digest,extra=[]){
  const decls=tree.statements.filter(n=>ts.isImportDeclaration(n)||ts.isExportDeclaration(n));
  source.review(label,[...decls,...extra],digest);
  return decls.map(n=>n.moduleSpecifier?.text??'').filter(Boolean);
}

const TESTS=['startsWith','endsWith','includes'];
class StringTests{
  constructor(t,ctx,prefix){Object.assign(this,{t,ctx,prefix,atoms:new Map(),universe:new Map(),done:false});}
  known(v){return v.kind==='literal';}
  range(v,values){
    assert(!this.known(v));
    const set=this.universe.get(v.code)??new Set();
    for(const x of values)set.add(x);
    this.universe.set(v.code,set);
  }
  test(method,recv,arg){
    assert(TESTS.includes(method),'Unmodelled string test '+method);
    for(const v of [recv,arg])assert(v?.sort==='Text'&&['literal','opaque'].includes(v.kind)&&v.present==='true','String tests need present strings');
    if(this.known(recv)&&this.known(arg))return String(recv.value[method](arg.value));
    assert(!this.done,'String test after its laws');
    const key=[method,recv.code,arg.code].join(' ');
    if(!this.atoms.has(key))this.atoms.set(key,{method,recv,arg,code:this.t.bool(this.prefix+'_'+method+'_'+(this.atoms.size+1))});
    return this.atoms.get(key).code;
  }
  laws(){
    this.done=true;
    const code=s=>this.ctx.lits.code(s),out=[];
    const values=v=>this.known(v)?[v.value]:[...(this.universe.get(v.code)??[])];
    const fix=(v,s)=>this.known(v)?'true':eq(v.code,code(s));
    const list=[...this.atoms.values()];
    for(const a of list){
      const {method,recv,arg}=a;
      if(!this.known(recv)&&!this.known(arg))out.push(implies(eq(recv.code,arg.code),a.code));
      if(!this.known(recv)&&this.known(arg))out.push(implies(eq(recv.code,code(arg.value)),a.code));
      if(this.known(recv)&&!this.known(arg))out.push(implies(eq(arg.code,code(recv.value)),a.code));
      for(const x of values(recv))for(const y of values(arg))out.push(implies(and(fix(recv,x),fix(arg,y)),x[method](y)?a.code:not(a.code)));
    }
    for(const [i,a] of list.entries())for(const b of list.slice(i+1)){
      if(a.method!==b.method||this.known(a.recv)||a.recv.code!==b.recv.code||!this.known(a.arg)||!this.known(b.arg))continue;
      const rel=(p,q)=>p[a.method](q),x=a.arg.value,y=b.arg.value;
      if(rel(x,y))out.push(implies(a.code,b.code));
      if(rel(y,x))out.push(implies(b.code,a.code));
      if(a.method!=='includes'&&!rel(x,y)&&!rel(y,x))out.push(not(and(a.code,b.code)));
    }
    if(out.length)this.t.assume(...out);
    return out.length;
  }
}
const TEXT_METHODS=['toLowerCase','toUpperCase','trim','trimStart','trimEnd','slice','substring','replace','replaceAll','padStart','padEnd','normalize','concat','charAt','repeat'];
const NUMBER_METHODS=['indexOf','lastIndexOf','search','charCodeAt','codePointAt','localeCompare'];
function stringTerm(expr,env,ctx,S){
  const extra={};
  const known=(n,scope)=>{try{const v=term(n,scope,ctx);return v.sort==='Text'&&['literal','opaque'].includes(v.kind)&&v.present==='true'?v:null;}catch{return null;}};
  const visit=n=>{
    if(n!==expr&&ts.isFunctionLike(n))return;
    ts.forEachChild(n,visit);
    const scope={...env,...extra};
    if(Object.hasOwn(scope,n.getText()))return;
    const method=ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)?n.expression.name.text:undefined;
    if(ts.isPropertyAccessExpression(n)&&n.name.text==='length'&&known(n.expression,scope)){
      const v=known(n.expression,scope);
      extra[n.getText()]=v.kind==='literal'?{sort:'Int',code:String(v.value.length)}:{sort:'Int',code:ctx.t.int(ctx.fresh('textLength'))};
    }
    else if([...TEXT_METHODS,...NUMBER_METHODS].includes(method)&&known(n.expression.expression,scope))
      extra[n.getText()]=TEXT_METHODS.includes(method)?text(ctx.t.int(ctx.fresh('textValue'))):{sort:'Int',code:ctx.t.int(ctx.fresh('textNumber'))};
    else if(ts.isCallExpression(n)&&TESTS.includes(method)){
      const recv=known(n.expression.expression,scope),arg=n.arguments.length===1?known(n.arguments[0],scope):null;
      extra[n.getText()]={sort:'Bool',code:recv&&arg?S.test(method,recv,arg):ctx.t.bool(ctx.fresh('textTest'))};
    }
    else if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.PlusToken){
      const a=term(n.left,scope,ctx),b=term(n.right,scope,ctx);
      if([a,b].every(v=>v.sort==='Template'||v.sort==='Text'&&['literal','opaque'].includes(v.kind))){
        const parts=v=>v.sort==='Template'?v.parts:v.kind==='literal'?[v.value]:[v];
        const joined=[...parts(a),...parts(b)];
        extra[n.getText()]=joined.every(p=>typeof p==='string')?lit(ctx,joined.join('')):{sort:'Template',parts:joined};
      }
    }
    else if(ts.isBinaryExpression(n)&&['===','!=='].includes(n.operatorToken.getText())){
      const sides=[n.left,n.right].map(x=>{try{return term(x,scope,ctx);}catch{return null;}});
      if(sides.some(v=>v?.sort==='Template'))extra[n.getText()]={sort:'Bool',code:ctx.t.bool(ctx.fresh('textCompare'))};
    }
    else if(ts.isElementAccessExpression(n)&&ts.isCallExpression(n.expression)&&ts.isPropertyAccessExpression(n.expression.expression)&&
      n.expression.expression.name.text==='split'&&known(n.expression.expression.expression,scope))
      extra[n.getText()]=text(ctx.t.int(ctx.fresh('textValue')));
  };
  visit(expr);
  return term(expr,{...env,...extra},ctx);
}
const OPAQUE=/^(?:textValue|textNumber|textTest|textLength|textCompare|otherArgument)_\d+$/;
const opaqueCount=t=>[...t.names].filter(n=>OPAQUE.test(n)).length;
const like=(a,b)=>a?.sort==='Text'&&b?.sort==='Text'?same(a,b):'false';
const marked=xs=>xs.length?op('+','0',...xs.map(x=>ite(x,'1','0'))):'0';
const flat=v=>v?.sort==='Node'?{...v,kids:v.kids.flatMap(k=>k?.sort==='List'?k.items.map(flat):[flat(k)])}:v;
const anchorsOf=v=>{const out=[];const walk=x=>{if(x?.sort!=='Node')return;if(x.tag==='a')out.push(x);x.kids.forEach(walk);};walk(v);return out;};

const LAWS='Strings are identity codes as in lib/ui-components.mjs: equal codes are equal strings and literals have distinct codes. '+
  'Each startsWith or endsWith test with an unknown string is a Boolean constrained only by facts that hold for all strings (a string starts and ends with itself; '+
  'two prefixes or two suffixes of one string are related, so unrelated ones exclude each other and a prefix of a prefix is a prefix)';
const STRINGS=LAWS+' and by its JavaScript value for each concrete path of the replays. ';
const NEAR=['/blog','/blogroll/','/contact/thanks/','/station/plans/','/about','/unknown/'];
function menuList(call,rows){
  const callee=call.expression;
  if(!ts.isPropertyAccessExpression(callee)||callee.name.text!=='map'||call.arguments.length!==1)return [];
  try{
    const list=fragment([parse('reader-nav-menu.ts','const menu = '+callee.expression.getText()+';')],['menu'],{routes:rows.map(r=>({...r}))}).menu;
    return Array.isArray(list)?Array.from(list):[];
  }catch{return [];}
}
function readerNavModel(source,pages){
  const tree=source.tree(NAV),m=fn(tree,'readerNav');
  const t=new Theory('gen-reader-nav','Reader navigation: menu rows, the lobby name and the current link on every page');
  const ctx=translation(t),S=new StringTests(t,ctx,'pathTest');
  const imports=pinImports(source,tree,'Reader navigation imports',D.navImports);
  const routesStmt=local(tree,'routes').parent.parent,row=one(routesStmt,ts.isArrowFunction,'menu row callback');
  const locTree=source.tree(LOCATIONS);
  const loc=fragment(['roomCodes','doorLabel'].map(k=>local(locTree,k).parent.parent),['roomCodes','doorLabel']);
  const {routes}=fragment([routesStmt],['routes'],{roomCodes:loc.roomCodes,doorLabel:loc.doorLabel});
  const content=JSON.parse(source.read('public/content.json'));
  const rooms=Object.keys(loc.roomCodes).filter(id=>id!=='lobby'&&id!=='comms');
  const want=[...rooms.map(id=>({code:loc.roomCodes[id][0],label:loc.doorLabel(id),href:content.rooms[id]?.path})),{code:'AR',label:'Station plans',href:'/station/'}];
  const rows=Array.from(routes??[]);
  const rowsOk=rows.length===want.length&&rows.every((r,i)=>r&&Object.keys(r).join()==='code,label,href'&&['code','label','href'].every(k=>r[k]===want[i][k]));
  t.prove('The menu lists every room but the lobby and comms in station order with its room code, door label and page path, then the station plans',
    t.bool('menuRows',String(rowsOk)));
  const current=local(m,'current').initializer,home=local(m,'home').initializer,root=returned(m);
  assert(ts.isArrowFunction(current)&&current.parameters.length===1);
  const P=text(t.int('pagePath')),N=text(t.int('profileName')),H=text(t.int('linkHref'));
  const ARROWV={sort:'Arrow',code:t.int('arrowIcon')};
  source.review('Reader navigation current mark',[current],D.navCurrent,[current.body]);
  const param=current.parameters[0].name.getText();
  const markOf=href=>stringTerm(current.body,{path:P,[param]:href},ctx,S);
  const calls=(scope,node)=>{
    const extra={};
    for(const c of all(node,n=>ts.isCallExpression(n)&&ts.isIdentifier(n.expression))){
      if(ts.findAncestor(c.parent,x=>x===node?'quit':ts.isFunctionLike(x)))continue;
      if(c.expression.text==='current'&&c.arguments.length===1)extra[c.getText()]=markOf(stringTerm(c.arguments[0],scope,ctx,S));
      if(c.expression.text==='arrow'&&c.arguments.length===0)extra[c.getText()]=ARROWV;
    }
    return {...scope,...extra};
  };
  const mapCall=one(root,n=>ts.isCallExpression(n)&&ts.isJsxExpression(n.parent)&&n.arguments.length>0&&ts.isArrowFunction(n.arguments[0]),'menu list call');
  const cb=mapCall.arguments[0],item=returned(cb);
  assert(ts.isObjectBindingPattern(cb.parameters[0]?.name));
  source.review('Reader navigation menu item',[cb],D.navItem,jsxHoles(item));
  const names=cb.parameters[0].name.elements.map(e=>e.name.getText());
  const itemOf=values=>{const scope=Object.fromEntries(names.map(k=>[k,values[k]]));return flat(stringTerm(item,calls(scope,item),ctx,S));};
  const items=menuList(mapCall,rows).map(r=>itemOf({href:lit(ctx,r?.href),code:lit(ctx,r?.code),label:lit(ctx,r?.label)}));
  const homeV=stringTerm(home,{path:P,'profile.name':N},ctx,S);
  const scope={path:P,'profile.name':N,home:homeV,[mapCall.getText()]:{sort:'List',items}};
  const nav=flat(stringTerm(root,calls(scope,root),ctx,S));
  source.review('Reader navigation',[m],D.navBody,[current,home,...jsxHoles(root)]);
  const links=anchorsOf(nav).map(a=>({node:a,href:attrOf(a,'href'),mark:attrOf(a,'aria-current')}));
  const hrefsKnown=links.every(l=>l.href.kind==='literal');
  const PAGE=lit(ctx,'page'),LOCATION=lit(ctx,'location'),ROOT=lit(ctx,'/'),STATION=lit(ctx,'Arcadia Station');
  const isPage=v=>like(v,PAGE),isLoc=v=>like(v,LOCATION),none=v=>like(v,UNDEF);
  const g=markOf(H);
  t.prove('A link is marked page exactly when the path equals its address, and location exactly when it is not the lobby link and its address is a proper prefix of the path',
    and(eq(isPage(g),same(P,H)),eq(isLoc(g),and(not(same(H,ROOT)),S.test('startsWith',P,H),not(same(P,H))))));
  t.prove('Every other link carries no aria-current attribute',or(isPage(g),isLoc(g),none(g)));
  const [hs,cs,ls]=['rowHref','rowCode','rowLabel'].map(k=>text(t.int(k)));
  const generic=itemOf({href:hs,code:cs,label:ls}),[b,shown,icon]=generic.kids??[];
  const itemShape=generic.tag==='a'&&generic.kids.length===3&&b?.sort==='Node'&&b.tag==='b'&&b.kids.length===1&&icon?.sort==='Arrow'&&
    Object.keys(generic.attrs).sort().join()==='aria-current,href'&&Object.keys(b.attrs).join()==='aria-hidden';
  t.prove('Each menu item links its row address with the current mark of that address and shows the row code hidden from assistive technology, then the row label and the arrow',
    and(String(itemShape),...(itemShape?[like(attrOf(generic,'href'),hs),like(attrOf(generic,'aria-current'),markOf(hs)),
      like(attrOf(b,'aria-hidden'),lit(ctx,'true')),like(b.kids[0],cs),like(shown,ls)]:[])));
  const on=links.map(l=>l.mark.present??'false');
  const reached=links.map(l=>l.href.value).sort(),pagesTop=[...top].sort();
  t.prove('The navigation links reach the top-level pages of the site, each exactly once',
    t.bool('topPages',String(hrefsKnown&&reached.length===pagesTop.length&&reached.every((h,i)=>h===pagesTop[i]))));
  t.prove('At most one navigation link carries aria-current on any path',and(String(links.length===7&&hrefsKnown),op('<=',marked(on),'1')));
  const others=k=>links.filter((_,j)=>j!==k).map(o=>none(o.mark));
  t.prove('A path equal to a navigation address marks exactly that link as the page',
    and(String(hrefsKnown),...(hrefsKnown?links.map((l,k)=>implies(same(P,l.href),and(isPage(l.mark),...others(k)))):[])));
  t.prove('A path below the contact or a menu address marks exactly that link as its location',
    and(String(hrefsKnown),...(hrefsKnown?links.flatMap((l,k)=>l.href.value==='/'?[]:
      [implies(and(S.test('startsWith',P,l.href),not(same(P,l.href))),and(isLoc(l.mark),...others(k)))]):[])));
  const ship=nav.kids?.[0],name=ship?.kids?.[1],label=ship?.attrs?.['aria-label'];
  const shipOk=ship?.sort==='Node'&&ship.tag==='a'&&ship.kids.length===2&&ship.kids[0]?.tag==='img'&&name?.sort==='Text'&&
    label?.sort==='Template'&&label.parts.length===2&&label.parts[0]?.sort==='Text'&&label.parts[1]===' · Lobby';
  t.prove('The lobby link names Arcadia Station on the lobby path and the profile name on every other path, in its text and its label',
    and(String(shipOk),...(shipOk?[implies(same(P,ROOT),same(name,STATION)),implies(not(same(P,ROOT)),same(name,N)),same(label.parts[0],name)]:[])));
  const valueOf=v=>v?.sort==='Text'&&v.kind==='literal'?v.value:undefined;
  const menuLinks=anchorsOf(nav.kids?.[2]).map(a=>({href:valueOf(attrOf(a,'href')),code:valueOf(a.kids?.[0]?.kids?.[0]),label:valueOf(a.kids?.[1])}));
  const inOrder=menuLinks.length===rows.length&&menuLinks.every((l,i)=>['code','label','href'].every(k=>l[k]!==undefined&&l[k]===rows[i]?.[k]));
  t.prove('The menu shows every row of the routes table once, in table order, with its code, label and address',t.bool('menuOrder',String(inOrder)));
  const nodes=[];
  const walk=v=>{if(v?.sort!=='Node')return;nodes.push(v);v.kids.forEach(walk);};
  walk(nav);
  const svgs=nodes.filter(n=>n.tag==='svg'),imgs=nodes.filter(n=>n.tag==='img'),logo=valueOf(attrOf(imgs[0],'src'));
  const logoFile=()=>{try{const s=source.read('public'+logo);return !logo.endsWith('.svg')||/<svg[\s>]/.test(s);}catch{return false;}};
  const shippedLogo=imgs.length===1&&!!logo&&/^\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9]+)+$/.test(logo)&&logoFile();
  t.prove('Every icon of the navigation is hidden from assistive technology and the logo is a decorative image that the site ships',
    and(String(svgs.length>0&&shippedLogo),...svgs.map(s=>like(attrOf(s,'aria-hidden'),lit(ctx,'true'))),...imgs.map(i=>like(attrOf(i,'alt'),lit(ctx,'')))));
  const contact=nav.kids?.[1],visible=contact?.kids?.[1]?.kids?.[0],title=valueOf(attrOf(ship,'title'));
  const titled=shipOk&&title!==undefined&&' · '+title===label.parts[1]&&contact?.tag==='a'&&visible?.sort==='Text'&&visible.kind==='literal';
  t.prove('The navigation keeps its landmark id and name and the link classes, the lobby link is titled by the destination its label names, and the contact link is named and titled by its visible text',
    and(String(titled),like(attrOf(nav,'id'),lit(ctx,'pagenav')),like(attrOf(nav,'aria-label'),lit(ctx,'Site')),like(attrOf(ship,'class'),lit(ctx,'ship')),
      like(attrOf(contact,'class'),lit(ctx,'reach')),like(attrOf(contact,'aria-label'),visible),like(attrOf(contact,'title'),visible)));
  const generated=pages?pages.record.routes:orderedRoutes(fixture.payload);
  const code=s=>ctx.lits.code(s);
  S.range(P,[...generated,...NEAR,...links.filter(l=>l.href.kind==='literal').map(l=>l.href.value)]);
  t.prove('Every generated page path marks exactly one navigation link',
    and(...generated.map(p=>implies(eq(P.code,code(p)),eq(marked(on),'1')))));
  const ARROW={sentinel:'arrow icon'},NAME='profile name sentinel';
  const view=createView(source,{modules:{[APPROACH]:{arrow:()=>ARROW}}});
  const {readerNav}=view.load(NAV);
  const obs={...ctx,inputs:new Map([[NAME,N.code],[ARROW,ARROWV.code]]),component:()=>({module:'',name:''})};
  const replayed=[...generated,...NEAR].map(p=>{
    const out=view.mount(()=>readerNav({name:NAME},p));
    out.dispose();
    return implies(eq(P.code,code(p)),observe(nav,out.value,obs));
  });
  t.prove('Compiled executions render the translated navigation on every generated page path and on nearby paths',and(...replayed));
  const facts={rows:rows.length,links:links.length,menu:menuLinks.length,icons:svgs.length,logo:logo??null,replayed:replayed.length,opaque:opaqueCount(t),imports};
  if(pages){
    const {build,record}=pages,ssr={...ctx,inputs:new Map([[build.profile.name,N.code]]),component:obs.component};
    const checks=record.routes.map(route=>{
      const menu=record.html[route].menu,first=tag(at(build.pages.get(route).document,'pagenav'),'a')[0];
      const marks=links.map((l,k)=>and(observe(l.href,menu[k]?.href,ssr),observe(l.mark,menu[k]?.current??undefined,ssr)));
      return implies(eq(P.code,code(route)),and(String(menu.length===links.length),...marks,shipOk?observe(label,attr(first,'aria-label'),ssr):'false'));
    });
    t.prove('Every generated document carries the translated navigation addresses, current marks and lobby label',and(...checks));
    facts.documents=checks.length;
  }
  facts.laws=S.laws();
  const notes=STRINGS+'Pinned TypeScript and Solid 2.0.3 compiler output. ';
  source.account(t,row,'reader-nav routes row','finite',{notes:'Finite: the callback runs only on the four ids of the literal list it maps. The replay executes the statement with the real roomCodes and doorLabel of src/content/locations.ts (proved in proofs/locations.mjs) and compares every row with the room table and the room page paths of public/content.json.'});
  source.account(t,current,'readerNav.current','body',{notes:notes+'The arrow only compares its argument with the closed-over path, so the translation is exact for every path and address.'});
  source.account(t,m,'readerNav','body',{notes:notes+'The JSX is translated with term; the menu list is the receiver of its map call, executed with a copy of the executed routes, and the menu links are claimed in table order. '+
    'Literal attributes are translated holes. The claims cover the addresses, the current marks, the lobby name and label, the landmark id and name, the link classes and titles, the contact name, the aria-hidden icons and the decorative logo, an svg file of public/ that the proof reads. '+
    'The svg geometry and the logo size are presentational and not claimed. '+
    'approach.tsx returns, for arrow() without arguments, a decorative icon that adds no text and no link (proved in prt-icons); the universal replay replaces it by a sentinel. data.ts only gives the Rec type, and the profile name is an opaque string. '+
    'The universal replay renders the compiled function on the generated page paths and six nearby paths. The full build also compares the navigation of every generated document (server output of the real modules, with the real arrow) with the translation, so those documents have exactly the seven translated links; an absent aria-current there reads as undefined, as Solid omits an undefined attribute.'});
  source.account(t,cb,'readerNav menu item','body',{notes:notes+'Translated over opaque row values and over every executed row; the item calls current with its own address and arrow() without arguments.'});
  t.facts=facts;
  return t;
}
export const pageNav=source=>readerNavModel(source);

const MARKERS=['<!--$-->','<!--/-->','<!--!$-->'];
function strip(s){
  let out='';
  for(let i=0;i<s.length;){
    const hit=MARKERS.find(x=>s.startsWith(x,i));
    if(hit)i+=hit.length;else out+=s[i++];
  }
  return out;
}
const markers=s=>MARKERS.reduce((n,x)=>n+s.split(x).length-1,0);
const SOLID_MARK=/<!--(?:!?\$|\/|lh:|rh\d|pl-|lr-->|xs-->)/;
const RENDER=' \n<!--$--><p>Article <b>Text</b></p><!--/-->\t';
const RAWS=['a<!--$-->b<!--/-->c<!--!$-->d','<!--!$--><!--!$--><!--!$-->','x<!--$-->y<!--$-->z<!--/--><!--/-->',
  '<!----><!-- $ --><!--$$--><!--!--><!--/ --><!--#--><!--!$ -->','<p title="&lt;!--$--&gt;">&lt;!--/--&gt;</p>','<!--<!--$-->$-->','',
  '<!--$--><!-- The shell -->text<!--!$-->','<!--!$7-->x<!--!$/7--><!--lh:1--><!--rh2--><!--pl-k--><!--lr--><!--xs-->',
  ' \n<!--$-->a<!--/-->\n ','<!--!$-->\n','\t<p>x</p><!--/-->\r\n',RENDER];
function literalAlternation(node){
  if(!node||!ts.isRegularExpressionLiteral(node))return null;
  const m=/^\/([\s\S]*)\/([a-z]*)$/.exec(node.text),body=m&&m[2]==='g'?/^<!--\(\?:([\s\S]*)\)-->$/.exec(m[1]):null;
  if(!body)return null;
  const out=[];
  for(const alt of body[1].split('|')){
    let s='';
    for(let i=0;i<alt.length;i++){
      const c=alt[i];
      if(c==='\\'){const d=alt[++i];if(d===undefined||/[A-Za-z0-9]/.test(d))return null;s+=d;}
      else if('^$.*+?()[]{}|'.includes(c))return null;
      else s+=c;
    }
    if(!s)return null;
    out.push('<!--'+s+'-->');
  }
  return out.every((a,i)=>out.every((b,j)=>i===j||!b.startsWith(a)))?out:null;
}
const branchFree=f=>!all(f.body,n=>ts.isIfStatement(n)||ts.isConditionalExpression(n)||ts.isSwitchStatement(n)||ts.isIterationStatement(n,false)||
  ts.isBinaryExpression(n)&&[ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken].includes(n.operatorToken.kind)).length;
const nullish=f=>all(f.body,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.QuestionQuestionToken).length;
function articleModel(source,pages){
  const tree=source.tree(ARTICLE);
  const t=new Theory('gen-article-html','Article HTML: one marker-free server render of each part, and the inline and Markdown entry points');
  const imports=pinImports(source,tree,'Article module imports and re-exports',D.articleImports);
  const htmlFn=fn(tree,'html'),inlineFn=fn(tree,'renderInline'),mdFn=fn(tree,'markdownHtml');
  const arrows=[htmlFn,inlineFn,mdFn].map(f=>all(f,ts.isArrowFunction));
  const [htmlCb,inlineCb,mdCb]=arrows.map(a=>a[0]),[htmlOne,inlineOne,mdOne]=arrows.map(a=>a.length===1);
  const log=[];let raw='';
  const PART={sentinel:'part'},NODES={sentinel:'nodes'},INLINE={sentinel:'inline'},LIST={sentinel:'list'},BLOCKS={sentinel:'blocks'},DOC={sentinel:'rendered doc'};
  const webStub={
    NoHydration(props){const node={sentinel:'no hydration',props};log.push(['NoHydration',props,node]);return node;},
    renderToString(f,...rest){log.push(['render',rest.length]);const node=f();log.push(['rendered',node]);return raw;},
  };
  class Doc{constructor(...args){this.args=args;log.push(['Doc',this,args]);}}
  const markdownStub={Doc,parseInline(...a){log.push(['parseInline',a]);return NODES;},renderMarkdown(...a){log.push(['renderMarkdown',a]);return [LIST,DOC];}};
  const partsStub={inline(...a){log.push(['inline',a]);return INLINE;},blocks(...a){log.push(['blocks',a]);return BLOCKS;},
    block(){},join(){},lines(){},nested(){}};
  const A=serverView(source,{modules:{'@solidjs/web':webStub,[MARKDOWN]:markdownStub,[PARTS]:partsStub}}).load(ARTICLE);
  const exec=f=>{log.length=0;let value,error=null;try{value=f();}catch(e){error=e;}return {value,error,log:log.slice()};};
  const ops=r=>r.log.map(x=>x[0]).join();
  const rendered=(r,child)=>{
    const nh=r.log.filter(x=>x[0]==='NoHydration'),done=r.log.filter(x=>x[0]==='rendered');
    return nh.length===1&&done.length===1&&done[0][1]===nh[0][2]&&Object.keys(nh[0][1]).join()==='children'&&nh[0][1].children===child&&
      r.log.find(x=>x[0]==='render')?.[1]===0;
  };
  raw=RAWS[0];
  const h=exec(()=>A.html(()=>{log.push(['make']);return PART;}));
  t.prove('html calls make once and then renders exactly its part inside NoHydration, once',
    t.bool('htmlRender',String(branchFree(htmlFn)&&htmlOne&&!h.error&&ops(h)==='make,render,NoHydration,rendered'&&rendered(h,PART))));
  const table=RAWS.map(s=>{raw=s;const r=exec(()=>A.html(()=>PART));return {raw:s,out:r.value,ok:!r.error&&r.value===strip(s)};});
  const marksDecls=all(tree,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='MARKS');
  const pattern=marksDecls.length===1&&(ts.getCombinedNodeFlags(marksDecls[0])&ts.NodeFlags.Const)?literalAlternation(marksDecls[0].initializer):null;
  const markerSet=!!pattern&&pattern.length===MARKERS.length&&MARKERS.every(x=>pattern.includes(x));
  const last=htmlFn.body.statements.at(-1),ret=last&&ts.isReturnStatement(last)&&last.expression?unwrap(last.expression):undefined;
  const replaceOk=!!ret&&ts.isCallExpression(ret)&&ts.isPropertyAccessExpression(ret.expression)&&ret.expression.name.text==='replace'&&
    ret.arguments.length===2&&ts.isIdentifier(ret.arguments[0])&&ret.arguments[0].text==='MARKS'&&ts.isStringLiteral(ret.arguments[1])&&ret.arguments[1].text===''&&
    ts.isCallExpression(ret.expression.expression)&&ret.expression.expression.expression.getText()==='renderToString';
  t.prove('html returns the server render with every whole hydration marker removed and every other character kept',
    t.bool('htmlMarkers',String(markerSet&&replaceOk&&table.every(x=>x.ok))));
  raw=RENDER;
  const box=x=>typeof x==='string'?new String(x):new Number(x);
  const TEXT=box('inline text sentinel'),GIVEN={sentinel:'given doc'},[L3,L7]=[3,7].map(box);
  const inlineCases=[[TEXT,GIVEN,L7],[TEXT,GIVEN],[TEXT,null,L7],[TEXT,null],[TEXT],[TEXT,undefined,null],[TEXT,GIVEN,null],[TEXT,undefined,L3]];
  const inlineOk=inlineCases.every(args=>{
    const r=exec(()=>A.renderInline(...args));
    const docs=r.log.filter(x=>x[0]==='Doc'),parse=r.log.filter(x=>x[0]==='parseInline'),inl=r.log.filter(x=>x[0]==='inline');
    const given=args[1]!==null&&args[1]!==undefined,doc=given?args[1]:docs[0]?.[1],line=args[2]===undefined?null:args[2];
    return !r.error&&docs.length===(given?0:1)&&(given||docs[0][2].length===0)&&parse.length===1&&parse[0][1].length===3&&parse[0][1][0]===TEXT&&
      parse[0][1][1]===doc&&parse[0][1][2]===line&&inl.length===1&&inl[0][1].length===1&&inl[0][1][0]===NODES&&rendered(r,INLINE)&&
      ops(r)===(given?'':'Doc,')+'parseInline,inline,render,NoHydration,rendered'&&r.value===strip(raw);
  });
  t.prove('renderInline parses the text with the given document, or one fresh default Doc exactly when none is given, with the line or null, and returns html of inline of the parsed nodes',
    t.bool('inlineCalls',String(branchFree(inlineFn)&&inlineOne&&nullish(inlineFn)===1&&inlineOk)));
  const MD=box('markdown sentinel'),SLUG=box('slug');
  const mdCases=[[MD],[MD,SLUG],[MD,SLUG,L3],[MD,SLUG,L3,GIVEN],[MD,undefined,undefined,undefined],[MD,SLUG,undefined,null],[MD,undefined,L7,GIVEN]];
  const mdOk=mdCases.every(args=>{
    const r=exec(()=>A.markdownHtml(...args));
    const want=[MD,args[1]===undefined?'post':args[1],args[2]===undefined?1:args[2],args[3]===undefined?null:args[3]];
    const rm=r.log.filter(x=>x[0]==='renderMarkdown'),bl=r.log.filter(x=>x[0]==='blocks');
    return !r.error&&rm.length===1&&rm[0][1].length===4&&want.every((w,i)=>rm[0][1][i]===w)&&bl.length===1&&bl[0][1].length===1&&bl[0][1][0]===LIST&&
      rendered(r,BLOCKS)&&ops(r)==='renderMarkdown,blocks,render,NoHydration,rendered'&&Array.isArray(r.value)&&r.value.length===2&&
      r.value[0]===strip(raw)&&r.value[1]===DOC;
  });
  t.prove('markdownHtml passes the Markdown with name post, first line 1 and no document by default, renders the returned blocks through html and returns the document of renderMarkdown unchanged',
    t.bool('markdownCalls',String(branchFree(mdFn)&&mdOne&&nullish(mdFn)===0&&mdOk)));
  const facts={imports,pattern,table:table.map(x=>({raw:x.raw,out:x.out??null})),inlineCases:inlineCases.length,markdownCases:mdCases.length};
  if(pages){
    const {build}=pages,r=renderModule(source),raws=[];
    r.api.modules['@solidjs/web']={...web,renderToString:(f,o)=>{const x=web.renderToString(f,o);raws.push(x);return x;}};
    const real=r.load(ARTICLE),P=r.load(PAGES);
    const md=[...fixture.payload.posts,...fixture.payload.projects].map(item=>{
      raws.length=0;
      const [out,doc]=real.markdownHtml(item.body);
      return {ok:raws.length===1&&out===strip(raws[0])&&!out.includes('<!--')&&!!doc&&typeof doc==='object',removed:raws.length?markers(raws[0]):0};
    });
    const views=[...build.outputs].filter(([n])=>n.endsWith('/article.json')).map(([n,bytes])=>{
      raws.length=0;
      const out=P.articleHtml(JSON.parse(bytes.toString('utf8')));
      const page=build.outputs.get(n.slice(0,-'article.json'.length)+'index.html')?.toString('utf8')??'';
      const between=/<main id="page">\n([\s\S]*?)\n<\/main>/.exec(page);
      return {ok:raws.length===1&&out===strip(raws[0])&&!out.includes('<!--')&&between?.[1]===out,removed:raws.length?markers(raws[0]):0};
    });
    const clean=[...build.pages.values()].every(p=>!SOLID_MARK.test(p.html));
    t.prove('Every shipped Markdown document and every generated article view renders without hydration markers and keeps every other character of its server render, and each view renders the article of its page',
      t.bool('shippedRenders',String(md.length>0&&views.length>0&&md.every(x=>x.ok)&&views.every(x=>x.ok)&&clean)));
    Object.assign(facts,{markdown:md.length,views:views.length,markersRemoved:[...md,...views].reduce((n,x)=>n+x.removed,0),pages:build.pages.size});
  }
  const RUN='Pinned TypeScript and Solid 2.0.3 server compiler output, run in a VM with recording stubs for @solidjs/web (NoHydration, renderToString), markdown.ts (Doc, proved in proofs/publishedFacts.mjs; parseInline and renderMarkdown, not proved) and article parts.tsx (inline, blocks; proved in prt-inline and prt-blocks). ';
  const PARAM='Parametricity: the function never branches on its arguments except as checked syntactically, so the executions with distinct sentinels stand for every value. '+
    'String and number arguments are boxed String and Number objects, so any operation on them other than forwarding gives a primitive that the identity checks refuse, and the render that renderInline and markdownHtml pass through html has white space, capitals and markup around its markers. ';
  const SOLID='Solid behavior assumed: renderToString calls its function once and returns the server HTML. The pinned server build puts <!--!$--> between adjacent text nodes; its stream, list and placeholder markers (<!--lh:..-->, <!--rh..-->, <!--pl-..-->, <!--lr-->, <!--xs-->) are kept by html and occur in no generated page. '+
    'Solid escapes < in text and attributes, and the one innerHTML of the generated pages, the JSON-LD script of pages.tsx, is the output of jsonLdText (data.ts, proved in proofs/publishedFacts.mjs), which replaces every <. So a marker split by another marker, such as <!--<!--$-->$-->, which one replacement pass leaves whole, cannot reach html. ';
  const REAL=pages?'The full build also replays the real modules over the '+facts.markdown+' shipped Markdown bodies and the '+facts.views+' generated article views: each raw render holds only the removed markers as comments, and the result for each view is the article of its page. ':'';
  source.account(t,htmlFn,'html','body',{notes:RUN+PARAM+SOLID+REAL+'For every render string: the claim reads the return of html as renderToString(...).replace(MARKS, \'\') and MARKS as one const global alternation of literal texts inside <!-- -->, exactly the three markers, none a prefix of another. '+
    'A global replace with such a pattern starts at index 0, scans left to right and removes each whole occurrence at the scan position, which is the one-pass removal the claim compares with (JavaScript regular expression semantics, assumed). '+
    'Executed once with a recording make and with a table of server renders that holds every marker, repeated markers, near misses, other comments and leading and trailing white space.'});
  if(htmlCb)source.account(t,htmlCb,'html render callback','body',{notes:RUN+PARAM+'Executed by every html call: it returns the NoHydration node made with the part as its only child.'});
  source.account(t,inlineFn,'renderInline','body',{notes:RUN+PARAM+'The only branch is doc ?? new Doc(), covered with a given, a null and an omitted document; the line default is covered with a given, a null and an omitted line.'});
  if(inlineCb)source.account(t,inlineCb,'renderInline render callback','body',{notes:RUN+PARAM+'Executed by every renderInline call: it calls inline once with the parsed nodes and returns its result.'});
  source.account(t,mdFn,'markdownHtml','body',{notes:RUN+PARAM+'The parameter defaults are covered with omitted, undefined and given values. Creating a document when none is given is the job of renderMarkdown, which is not proved.'});
  if(mdCb)source.account(t,mdCb,'markdownHtml render callback','body',{notes:RUN+PARAM+'Executed by every markdownHtml call: it calls blocks once with the rendered list and returns its result.'});
  source.record('Article rendering',[htmlFn,inlineFn,mdFn],undefined,'executed');
  t.facts=facts;
  return t;
}
export const pageArticle=source=>articleModel(source);

const EXEC='/opt/node/bin/node',TMPDIR='/tmp',TEMP='/tmp/page-articles-x1',VITE='node_modules/vite/bin/vite.js',CLI='node_modules/.cache/pages/cli.js';
const CLI_SOURCE='src/pages/site/cli.ts';
const SETUP_NOTE='Vitest global setup, executed through fragment with recording fakes for node:child_process, node:fs, node:os and node:path. '+
  'Node contract: spawnSync reports a failed or killed child through status, a number or null for a signal or a spawn error, and throws only for invalid arguments; '+
  'mkdtempSync, readdirSync, readFileSync, rmSync and project.provide may throw. Vitest runs the setup in the site root. vite.config.ts and cli.ts are parsed, not executed: '+
  'gen-setup-flow checks that the pages mode builds src/pages/site/cli.ts into the file the page command runs and that cli.ts passes the command arguments to main of build.ts. '+
  'build.ts is not read; it is assumed to write the generator outputs of lib/static-render.mjs into the --out folder. ';
function pageCommand(source){
  const vite=parse('vite.config.ts',source.read('vite.config.ts'));
  const str=e=>e&&(ts.isStringLiteral(e)||ts.isNoSubstitutionTemplateLiteral(e))?e.text:null;
  const prop=(o,k)=>o&&ts.isObjectLiteralExpression(o)?o.properties.find(p=>ts.isPropertyAssignment(p)&&p.name.getText()===k)?.initializer:undefined;
  const roots=all(vite,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='ROOT');
  const root=roots.length===1&&roots[0].initializer?.getText()==="fileURLToPath(new URL('.', import.meta.url))";
  const rooted=e=>root&&e&&ts.isCallExpression(e)&&e.expression.getText()==='resolve'&&e.arguments.length===2&&e.arguments[0].getText()==='ROOT'?str(e.arguments[1]):null;
  const decls=all(vite,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='pages');
  const build=prop(decls.length===1?decls[0].initializer:undefined,'build');
  const picks=all(vite,n=>ts.isConditionalExpression(n)&&unwrap(n.whenTrue).getText()==='pages'&&!!ts.findAncestor(n,ts.isExportAssignment)&&
    ts.isBinaryExpression(n.condition)&&n.condition.operatorToken.kind===ts.SyntaxKind.EqualsEqualsEqualsToken&&n.condition.left.getText()==='mode');
  const cli=source.tree(CLI_SOURCE);
  const imported=cli.statements.some(s=>ts.isImportDeclaration(s)&&s.moduleSpecifier.text==='./build.ts'&&!s.importClause?.isTypeOnly&&
    (s.importClause?.namedBindings?.elements??[]).some(e=>!e.isTypeOnly&&!e.propertyName&&e.name.text==='main'));
  const calls=all(cli,n=>ts.isCallExpression(n)&&n.expression.getText()==='main');
  return {mode:picks.length===1?str(picks[0].condition.right):null,ssr:rooted(prop(build,'ssr')),outDir:rooted(prop(build,'outDir')),
    entry:str(prop(prop(prop(build,'rollupOptions'),'output'),'entryFileNames')),
    main:imported&&calls.length===1&&calls[0].arguments.length===1&&calls[0].arguments[0].getText()==='process.argv.slice(2)'};
}
const viewFile=source=>{
  const init=local(source.tree(TYPES),'VIEW_FILE').initializer;
  assert(ts.isStringLiteral(init));
  return init.text;
};
function setupModule(source,fakes){
  return fragment([source.tree(SETUP)],['setup','run','START','END'],{
    require:spec=>{if(!Object.hasOwn(fakes,spec))throw new Error('No module '+spec);return fakes[spec];},exports:{},process:{execPath:EXEC}},'',ts.ModuleKind.CommonJS);
}
function setupWorld(source,{listing=[],files=new Map(),sep='/',fail={}},go=true){
  const log=[],VIEW=viewFile(source);
  const relOf=p=>{const q=String(p).replace(/\\/g,'/');return q.startsWith(TEMP+'/')?q.slice(TEMP.length+1):null;};
  const fakes={
    'node:child_process':{spawnSync(cmd,args,opts){
      log.push({op:'spawn',cmd,args:Array.from(args),opts});
      const tool=args[0];
      if(fail.spawn===tool)throw new Error('spawn '+tool);
      return {status:Object.hasOwn(fail.status??{},tool)?fail.status[tool]:0,stdout:'stdout of '+tool,stderr:'stderr of '+tool};
    }},
    'node:fs':{
      mkdtempSync(prefix){log.push({op:'mkdtemp',prefix});if(fail.temp)throw new Error('mkdtemp');return sep==='/'?TEMP:TEMP.replaceAll('/','\\');},
      readdirSync(dir,opts){log.push({op:'readdir',dir,opts});if(fail.list)throw new Error('readdir');return listing.map(n=>n.split('/').join(sep));},
      readFileSync(p,enc){
        log.push({op:'read',path:relOf(p),enc});
        const rel=relOf(p);
        if(rel===null||!files.has(rel)||fail.read===rel)throw new Error('ENOENT '+p);
        return files.get(rel);
      },
      rmSync(p,opts){log.push({op:'rm',path:String(p).replace(/\\/g,'/'),opts});if(fail.remove)throw new Error('rm');},
    },
    'node:os':{tmpdir(){log.push({op:'tmpdir'});return TMPDIR;}},
    'node:path':{join:sep==='/'?posix.join:win32.join},
    './types.ts':{VIEW_FILE:VIEW},
  };
  const api=setupModule(source,fakes),provided=new Map();
  const project={provide(key,value){log.push({op:'provide',key});if(fail.provide===key)throw new Error('provide '+key);provided.set(key,value);}};
  let threw=null;
  if(go)try{api.setup(project);}catch(e){threw=e;}
  return {log,provided,threw,api};
}
const PAGE_HTML=body=>'<!doctype html><html><body><nav id="pagenav"><a href="/">Lobby</a></nav>\n<main id="page">\n'+body+'\n</main>\n<footer>end</footer></body></html>';
function syntheticOutput(){
  const files=new Map([
    ['index.html',PAGE_HTML('<section>lobby</section>')],['station/index.html','<!doctype html><main id="station">plans</main>'],
    ['about/index.html',PAGE_HTML('<article>about</article>')],['about/article.json','{"kind":"about"}'],
    ['blog/index.html',PAGE_HTML('<section class="post-list">posts</section>')],['blog/article.json','{"kind":"posts"}'],
    ['blog/first-post/index.html',PAGE_HTML('<article class="post">first\n<p>two lines</p></article>')],['blog/first-post/article.json','{"kind":"post"}'],
    ['blog/first-post/index.md','# First'],['portfolio/kit/index.html',PAGE_HTML('<article>kit</article>')],['portfolio/kit/article.json','{"kind":"project"}'],
    ['blog/media/figure.webp','RIFF'],['sitemap.xml','<urlset/>'],['feed.xml','<rss/>'],
  ]);
  return withFolders(files);
}
function withFolders(files){
  const dirs=new Set();
  for(const n of files.keys()){const parts=n.split('/');for(let i=1;i<parts.length;i++)dirs.add(parts.slice(0,i).join('/'));}
  return {files,names:[...files.keys(),...dirs]};
}
const realOutput=build=>withFolders(new Map(Array.from(build.outputs,([n,b])=>[n,b.toString('utf8')])));

function statusTest(expr,S){
  expr=unwrap(expr);
  const isStatus=x=>unwrap(x).getText()==='r.status';
  const truthy=and(not(S.nil),op('distinct',S.code,'0'));
  if(isStatus(expr))return truthy;
  if(ts.isPrefixUnaryExpression(expr)&&expr.operator===ts.SyntaxKind.ExclamationToken)return not(statusTest(expr.operand,S));
  if(ts.isBinaryExpression(expr)){
    const o=expr.operatorToken.getText();
    if(o==='&&'||o==='||')return (o==='&&'?and:or)(statusTest(expr.left,S),statusTest(expr.right,S));
    const [x,y,flip]=isStatus(expr.left)?[expr.left,unwrap(expr.right),false]:isStatus(expr.right)?[expr.right,unwrap(expr.left),true]:[];
    const isNull=y?.kind===ts.SyntaxKind.NullKeyword,isNumber=!!y&&ts.isNumericLiteral(y)&&Number.isSafeInteger(Number(y.text));
    if(x&&(isNull||isNumber)){
      const n=isNull?null:String(Number(y.text));
      if(['===','==','!==','!='].includes(o)){
        const equal=isNull?S.nil:and(not(S.nil),eq(S.code,n));
        return o.startsWith('!')?not(equal):equal;
      }
      if(['<','>','<=','>='].includes(o)&&!isNull){
        const v=ite(S.nil,'0',S.code),[a,b]=flip?[n,v]:[v,n];
        return op(o,a,b);
      }
    }
  }
  return S.opaque(expr);
}

function setupRunModel(source){
  const tree=source.tree(SETUP),m=fn(tree,'run');
  const t=new Theory('gen-setup-run','Page article setup: a child Node process fails the setup exactly when it does not exit with status 0');
  let thrown=0,opaque=0;
  const S={nil:t.bool('statusMissing'),code:t.int('exitStatus'),opaque:()=>t.bool('otherStatusTest'+(++opaque))},spawnFails=t.bool('spawnThrows');
  const f=guarded(t,source,m,'run',{},'spawn',D.run,SETUP_NOTE+'The status test is translated with null kept apart from every number, as === and !== do, and converted to 0 by relational comparisons; it needs no opaque test.',{
    configure(f){f.guard=e=>statusTest(e,S);f.thrown=()=>{thrown++;};},
    step(key,f,n,pc){return f.mayThrow(n,pc,spawnFails,'spawnSync throws');},
  });
  t.prove('Run throws exactly when spawning throws or the child exits with a status other than 0, including no status',
    and(eq(f.result.fail,or(spawnFails,S.nil,op('distinct',S.code,'0'))),String(thrown===1&&opaque===0)));
  const ARGS=['tool.js','--flag','value with space'];
  const runs=[0,1,2,127,null,'throws'].map(status=>{
    const w=setupWorld(source,{fail:status==='throws'?{spawn:'tool.js'}:{status:{'tool.js':status}}},false);
    let threw=null;
    try{w.api.run(ARGS);}catch(e){threw=e;}
    const spawned=w.log.filter(x=>x.op==='spawn');
    const callOk=spawned.length===1&&spawned[0].cmd===EXEC&&JSON.stringify(spawned[0].args)===JSON.stringify(ARGS)&&
      JSON.stringify(spawned[0].opts)==='{"encoding":"utf8"}';
    const message=status==='throws'?'spawn tool.js':'node '+ARGS.join(' ')+': '+status+'\nstdout of tool.jsstderr of tool.js';
    const messageOk=threw===null||String(threw?.message)===message;
    const premise=status==='throws'?spawnFails:and(not(spawnFails),status===null?S.nil:and(not(S.nil),eq(S.code,String(status))));
    return {status,premise,ok:callOk&&messageOk,threw:threw!==null};
  });
  t.prove('Executions spawn the running Node binary once with the given arguments and UTF-8 output, and throw as modeled with the command line, status and output in the message',
    and(String(runs.every(r=>r.ok)),...runs.map(r=>implies(r.premise,eq(f.result.fail,String(r.threw))))));
  t.facts={statuses:runs.map(r=>({status:r.status,threw:r.threw})),opaqueTests:opaque};
  return t;
}
export const pageSetupRun=source=>setupRunModel(source);

const STEPS=['temp','build','generate','list','count','pages','remove'];
function setupFlowModel(source){
  const tree=source.tree(SETUP),m=fn(tree,'setup');
  const t=new Theory('gen-setup-flow','Page article setup: the build order, values provided only after both runs succeed, and one removal of the temporary folder on every path');
  const ctx=translation(t);
  const imports=pinImports(source,tree,'Page article setup imports and markers',D.setupImports,[local(tree,'START').parent.parent]);
  const fault=Object.fromEntries(STEPS.map(k=>[k,t.bool(k+'Fails')]));
  const tryStmt=one(m.body,ts.isTryStatement,'try statement');
  const runCalls=all(tryStmt.tryBlock,n=>ts.isCallExpression(n)&&n.expression.getText()==='run');
  assert.equal(runCalls.length,2);
  const runArgs=runCalls.map(c=>c.arguments[0]);
  const callbacks=all(m,n=>ts.isArrowFunction(n)&&!ts.findAncestor(n.parent,x=>ts.isArrowFunction(x)));
  const f=guarded(t,source,m,'setup',{},STEPS.join(' '),D.setup,SETUP_NOTE+'Each step may throw: run throws as gen-setup-run proves and the callbacks are proved in gen-setup-pages.',{
    holes:[...runArgs,...callbacks],step(key,f,n,pc){return f.mayThrow(n,pc,fault[key],key+' throws');}});
  const T=text(t.int('tempFolder')),S=new StringTests(t,ctx,'argumentTest');
  const arg=e=>{try{return stringTerm(e,{out:T},ctx,S);}catch{return text(t.int(ctx.fresh('otherArgument')));}};
  const argv=runArgs.map(a=>ts.isArrayLiteralExpression(a)?a.elements.map(arg):[]);
  const list=(v,want)=>and(String(v.length===want.length),...want.map((w,i)=>like(v[i],typeof w==='string'?lit(ctx,w):w)));
  const ok=k=>not(fault[k]);
  t.prove('The Vite pages build runs first and the page command runs only after it succeeded, writing into the new temporary folder',
    and(list(argv[0],[VITE,'build','--mode','pages','--logLevel','warn']),list(argv[1],[CLI,'--out',T]),eq(f.did('generate'),and(ok('temp'),ok('build')))));
  const cmd=pageCommand(source),value=v=>v?.sort==='Text'&&v.kind==='literal'?v.value:undefined;
  const modeAt=argv[0].findIndex(v=>value(v)==='--mode');
  t.prove('The page command runs the server entry that the Vite pages mode builds from the page CLI, which passes its arguments to the generator',
    t.bool('pageCommand',String(cmd.main&&!!cmd.mode&&modeAt>=0&&value(argv[0][modeAt+1])===cmd.mode&&cmd.ssr===CLI_SOURCE&&
      !!cmd.outDir&&!!cmd.entry&&value(argv[1][0])===cmd.outDir+'/'+cmd.entry)));
  t.prove('Nothing is provided unless the build, the page command and the listing succeeded, and the pages only after the count',
    and(eq(f.did('count'),and(ok('temp'),ok('build'),ok('generate'),ok('list'))),eq(f.did('pages'),and(ok('temp'),ok('build'),ok('generate'),ok('list'),ok('count')))));
  t.prove('The temporary folder is removed exactly once on every path after it was created and never when creating it failed',
    and(eq(f.did('remove'),ok('temp')),f.once('remove')));
  t.prove('Setup returns normally exactly when every step and the removal succeed',eq(f.result.done,and(...STEPS.map(ok))));
  const {files,names}=syntheticOutput();
  const scenarios=[['none',{},[]],['temp',{temp:true},['temp']],['build',{status:{[VITE]:1}},['build']],['generate',{status:{[CLI]:null}},['generate']],
    ['list',{list:true},['list']],['count',{provide:'pageCount'},['count']],['pages',{read:'blog/first-post/index.html'},['pages']],
    ['remove',{remove:true},['remove']],['build and remove',{status:{[VITE]:2},remove:true},['build','remove']],['spawn',{spawn:CLI},['generate']]];
  const replays=scenarios.map(([label,fail,faults])=>{
    const w=setupWorld(source,{listing:names,files,fail});
    const spawned=tool=>w.log.some(x=>x.op==='spawn'&&x.args[0]===tool);
    const seen={temp:w.log.some(x=>x.op==='mkdtemp'),build:spawned(VITE),generate:spawned(CLI),list:w.log.some(x=>x.op==='readdir'),
      count:w.log.some(x=>x.op==='provide'&&x.key==='pageCount'),pages:w.log.some(x=>x.op==='read'||x.op==='provide'&&x.key==='pages'),
      remove:w.log.some(x=>x.op==='rm')};
    const rm=w.log.filter(x=>x.op==='rm');
    const cleanOk=rm.length<=1&&rm.every(x=>x.path===TEMP&&JSON.stringify(x.opts)==='{"recursive":true,"force":true}');
    const spawns=w.log.filter(x=>x.op==='spawn'),argvs=[[VITE,'build','--mode','pages','--logLevel','warn'],[CLI,'--out',TEMP]];
    const callsOk=spawns.every((x,i)=>x.cmd===EXEC&&JSON.stringify(x.args)===JSON.stringify(argvs[i])&&JSON.stringify(x.opts)==='{"encoding":"utf8"}')&&
      w.log.filter(x=>x.op==='mkdtemp').every(x=>x.prefix==='/tmp/page-articles-')&&
      w.log.filter(x=>x.op==='readdir').every(x=>x.dir===TEMP&&JSON.stringify(x.opts)==='{"recursive":true,"encoding":"utf8"}');
    const premise=and(...STEPS.map(k=>faults.includes(k)?fault[k]:not(fault[k])));
    return {label,threw:w.threw!==null,seen,cleanOk,callsOk,premise};
  });
  t.prove('Executions with recording fakes take the modeled steps with the modeled arguments and fail as modeled for a failure at each step',
    and(String(replays.every(r=>r.cleanOk&&r.callsOk)),...replays.map(r=>implies(r.premise,and(...STEPS.map(k=>eq(f.did(k),String(r.seen[k]))),eq(f.result.fail,String(r.threw)))))));
  t.facts={imports,command:cmd,laws:S.laws(),opaque:opaqueCount(t),scenarios:replays.map(r=>({label:r.label,threw:r.threw,steps:STEPS.filter(k=>r.seen[k])}))};
  return t;
}
export const pageSetupFlow=source=>setupFlowModel(source);

class Positions{
  constructor(t,prefix){Object.assign(this,{t,prefix,atoms:[],n:0,opaques:0});}
  name(k){return this.prefix+'_'+k+'_'+(++this.n);}
  opaque(){this.opaques++;return this.t.int(this.name('opaque'));}
  clamp(x,len){return ite(op('<',x,'0'),ite(op('<',op('+',len,x),'0'),'0',op('+',len,x)),ite(op('<',len,x),len,x));}
  slice(recv,a,b){
    const from=this.t.int(this.name('sliceFrom'),this.clamp(a,recv.len)),end=b===undefined?recv.len:this.clamp(b,recv.len);
    const to=this.t.int(this.name('sliceTo'),ite(op('<',end,from),from,end));
    return {from,to};
  }
  indexOf(recv,search,from){
    assert(search.length>0);
    const pos=this.t.int(this.name('searchFrom'),ite(op('<',from,'0'),'0',ite(op('<',recv.len,from),recv.len,from)));
    const i=this.t.int(this.name('found'));
    this.t.assume(or(eq(i,MINUS1),and(op('<=',pos,i),op('<=',i,op('-',recv.len,String(search.length))))));
    for(const a of this.atoms.filter(a=>a.recv===recv&&a.search===search))for(const [x,y] of [[a,{pos,i}],[{pos,i},a]])
      this.t.assume(implies(op('<=',x.pos,y.pos),and(implies(op('<=',y.pos,x.i),eq(y.i,x.i)),implies(eq(x.i,MINUS1),eq(y.i,MINUS1)),
        implies(op('<=','0',y.i),and(op('<=','0',x.i),op('<=',x.i,y.i))))));
    this.atoms.push({recv,search,pos,i});
    return i;
  }
}
function position(expr,scope,Q){
  expr=unwrap(expr);
  if(ts.isNumericLiteral(expr)&&Number.isSafeInteger(Number(expr.text)))return String(Number(expr.text));
  if(ts.isPrefixUnaryExpression(expr)&&expr.operator===ts.SyntaxKind.MinusToken)return op('-',position(expr.operand,scope,Q));
  if(ts.isBinaryExpression(expr)&&['+','-'].includes(expr.operatorToken.getText()))
    return op(expr.operatorToken.getText(),position(expr.left,scope,Q),position(expr.right,scope,Q));
  if(ts.isIdentifier(expr)&&Object.hasOwn(scope.ints,expr.text))return scope.ints[expr.text];
  if(ts.isPropertyAccessExpression(expr)&&expr.name.text==='length'&&Object.hasOwn(scope.strings,expr.expression.getText())){
    const s=scope.strings[expr.expression.getText()];
    return s.len??String(s.value.length);
  }
  if(ts.isCallExpression(expr)&&ts.isPropertyAccessExpression(expr.expression)&&expr.expression.name.text==='indexOf'){
    const recv=scope.strings[expr.expression.expression.getText()],search=scope.strings[expr.arguments[0]?.getText()];
    if(recv?.len&&typeof search?.value==='string'&&search.value.length>0&&expr.arguments.length>=1&&expr.arguments.length<=2)
      return Q.indexOf(recv,search.value,expr.arguments[1]?position(expr.arguments[1],scope,Q):'0');
  }
  return Q.opaque();
}
function sliced(expr,scope,Q){
  expr=unwrap(expr);
  const call=ts.isCallExpression(expr)&&ts.isPropertyAccessExpression(expr.expression)&&expr.expression.name.text==='slice'&&expr.arguments.length>=1&&expr.arguments.length<=2;
  const recv=call?scope.strings[expr.expression.expression.getText()]:undefined;
  if(!recv?.len)return {from:Q.opaque(),to:Q.opaque()};
  return Q.slice(recv,position(expr.arguments[0],scope,Q),expr.arguments[1]?position(expr.arguments[1],scope,Q):undefined);
}
function lengthOf(expr,scope,Q){
  expr=unwrap(expr);
  if(ts.isStringLiteral(expr))return String(expr.text.length);
  if(ts.isIdentifier(expr)&&Object.hasOwn(scope.strings,expr.text)){const s=scope.strings[expr.text];return s.len??String(s.value.length);}
  if(ts.isBinaryExpression(expr)&&expr.operatorToken.getText()==='+')return op('+',lengthOf(expr.left,scope,Q),lengthOf(expr.right,scope,Q));
  return Q.opaque();
}

function setupPagesModel(source,real){
  const tree=source.tree(SETUP),m=fn(tree,'setup');
  const t=new Theory('gen-setup-pages','Page article setup: separator normalization, the page count, the article data list and the article slice of each page');
  const ctx=translation(t),S=new StringTests(t,ctx,'nameTest'),VIEW=viewFile(source);
  const callbacks=all(m,n=>ts.isArrowFunction(n)&&!ts.findAncestor(n.parent,x=>ts.isArrowFunction(x)));
  assert.equal(callbacks.length,4);
  const [sep,count,views,read]=callbacks;
  const START=local(tree,'START').initializer.text,END=local(tree,'END').initializer.text;
  const synthetic=syntheticOutput(),outputs=[synthetic,...(real?[real]:[])];
  source.review('Listed name normalization',[sep],D.sep,[sep.body]);
  const normalize=fragment([sep],['normalize'],{},'const normalize =').normalize;
  const sepOk=outputs.every(o=>o.names.every(n=>!n.includes('\\')&&normalize(n)===n&&normalize(n.split('/').join('\\'))===n));
  t.prove('Normalizing a listed name turns each backslash into a slash and keeps every other character',
    t.bool('separators',String(splitJoin(sep,'\\','/')&&sepOk)));
  const R=text(t.int('listedName'));
  source.review('Page count filter',[count],D.count,[count.body]);
  const counted=stringTerm(count.body,{[count.parameters[0].name.getText()]:R},ctx,S);
  t.prove('A listed file counts as a page exactly when it is an index.html inside a folder other than station',
    and(String(counted.sort==='Bool'),eq(counted.code??'false',and(S.test('endsWith',R,lit(ctx,'/index.html')),not(same(R,lit(ctx,'station/index.html')))))));
  source.review('Article data filter',[views],D.views,[views.body]);
  const viewSel=stringTerm(views.body,{[views.parameters[0].name.getText()]:R,VIEW_FILE:lit(ctx,VIEW)},ctx,S);
  t.prove('A listed file is article data exactly when it is the view file inside a folder',
    and(String(viewSel.sort==='Bool'),eq(viewSel.code??'false',S.test('endsWith',R,lit(ctx,'/'+VIEW)))));
  const Q=new Positions(t,'text');
  const rel={len:t.int('dataNameLength')},page={len:t.int('pageLength')};
  t.assume(op('<=',String(VIEW.length+1),rel.len),op('<=','0',page.len));
  const scope={ints:{},strings:{[read.parameters[0].name.getText()]:rel,page,START:{value:START},END:{value:END},VIEW_FILE:{value:VIEW}}};
  assert(ts.isBlock(read.body)&&read.body.statements.length===3);
  const [s1,s2,s3]=read.body.statements;
  assert(ts.isVariableStatement(s1)&&ts.isVariableStatement(s2)&&ts.isReturnStatement(s3)&&ts.isObjectLiteralExpression(s3.expression));
  const [dirDecl]=s1.declarationList.declarations,[startDecl]=s2.declarationList.declarations;
  const field=k=>{const p=s3.expression.properties.find(p=>p.name?.getText()===k);assert(p&&ts.isPropertyAssignment(p));return p.initializer;};
  const pageMissing=t.bool('pageReadFails'),viewMissing=t.bool('viewReadFails');
  let dir,start,pathLength,article;
  const r=guarded(t,source,read,'setup page article',{},'locate start give',D.read,SETUP_NOTE+
    'Strings are modeled by their lengths and positions: slice follows the JavaScript rules for negative and out-of-range bounds, and indexOf returns -1 or a position '+
    'from its clamped start to the length minus the search length, the first one, so two searches for the same text agree beyond the later start. '+
    'The data name ends with the view file after a slash, as the article data filter proves, so it is at least one character longer than the view file.',{
    holes:[dirDecl.initializer,startDecl.initializer,field('path'),field('article')],
    step(key,f,n,pc){
      if(key==='locate'){
        dir=sliced(dirDecl.initializer,scope,Q);
        scope.strings[dirDecl.name.getText()]={len:t.int('folderLength',op('-',dir.to,dir.from))};
        return f.mayThrow(n,pc,pageMissing,'page read throws');
      }
      if(key==='start'){start=t.int('articleStart',position(startDecl.initializer,scope,Q));scope.ints[startDecl.name.getText()]=start;return;}
      pathLength=t.int('pagePathLength',lengthOf(field('path'),scope,Q));
      article=sliced(field('article'),scope,Q);
      const o=f.mayThrow(n,pc,viewMissing,'view read throws');
      return outcome('false',o.next,o.fail);
    }});
  const cut=String(VIEW.length);
  t.prove('The folder of a view is its data name without the view file, and the page path is a slash followed by that folder',
    and(eq(dir.from,'0'),eq(dir.to,op('-',rel.len,cut)),eq(pathLength,op('+','1',op('-',rel.len,cut)))));
  const i1=Q.indexOf(page,START,'0'),j=Q.indexOf(page,END,op('+',i1,String(START.length)));
  t.prove('When the page has the start marker and an end marker after it, the article is exactly the text between the first start marker and the next end marker',
    implies(and(op('<=','0',i1),op('<=','0',j)),and(eq(article.from,op('+',i1,String(START.length))),eq(article.to,j))));
  t.goal('A page without the start marker still yields the text from character 16 up to the next end marker',
    and(eq(i1,MINUS1),eq(article.from,String(START.length-1)),op('<=','0',j),eq(article.to,j),op('<',article.from,article.to)),'sat','boundary');
  t.goal('A page with the start marker but no end marker after it yields the rest of the page without its last character',
    and(op('<=','0',i1),eq(j,MINUS1),eq(article.from,op('+',i1,String(START.length))),eq(article.to,op('-',page.len,'1')),op('<',article.from,article.to)),'sat','boundary');
  t.prove('A view whose page and data can be read gives one page article, and a missing file fails the setup',
    and(eq(r.result.ret,and(not(pageMissing),not(viewMissing))),eq(r.result.fail,or(pageMissing,viewMissing))));
  const between=p=>/<main id="page">\n([\s\S]*?)\n<\/main>/.exec(p)?.[1];
  const checks=outputs.map(o=>{
    const sorted=o.names.slice().sort();
    const data=sorted.filter(n=>n.endsWith('/'+VIEW));
    const want=data.map(n=>{const folder=n.slice(0,n.lastIndexOf('/')+1);return {path:'/'+folder,view:o.files.get(n),article:between(o.files.get(folder+'index.html')??'')};});
    const pagesOk=sorted.filter(n=>n.endsWith('/index.html')&&n!=='station/index.html').length===data.length&&
      data.every(n=>{const p=o.files.get(n.slice(0,n.lastIndexOf('/')+1)+'index.html')??'';return p.split(START).length===2&&p.indexOf(END,p.indexOf(START)+START.length)>=0;});
    const runs=['/','\\'].map(s=>{
      const w=setupWorld(source,{listing:o.names.slice().reverse(),files:o.files,sep:s});
      const got=w.provided.get('pages');
      const reads=w.log.filter(x=>x.op==='read').map(x=>x.path);
      const wantReads=data.flatMap(n=>[n.slice(0,n.lastIndexOf('/')+1)+'index.html',n]);
      return !w.threw&&w.provided.get('pageCount')===data.length&&JSON.stringify(got)===JSON.stringify(want)&&
        JSON.stringify(reads)===JSON.stringify(wantReads)&&w.log.filter(x=>x.op==='provide').map(x=>x.key).join()==='pageCount,pages';
    });
    return {ok:runs.every(Boolean),pagesOk,views:data.length,names:o.names.length};
  });
  t.prove('On the listed output the page count equals the number of article views and each view comes with its page path, its data and the article between the page markers, with either separator',
    t.bool('listedPages',String(checks.every(c=>c.ok))));
  t.prove('Every listed page with article data has the start marker once and an end marker after it',t.bool('markedPages',String(checks.every(c=>c.pagesOk))));
  const laws=S.laws();
  const notes=SETUP_NOTE+LAWS+'. The listed name has no replay values in this theory; the executions of setup on the listings check both filters on every listed name. ';
  source.account(t,sep,'setup name normalization','body',{notes:'For every string: the claim reads the callback in the source as the split of its parameter at a one-character backslash literal joined with a slash literal. '+
    'String.prototype.split with a string separator cuts the name at every backslash and Array.prototype.join puts one slash between the pieces, so the result is the name with each backslash replaced by a slash and every other character kept (JavaScript semantics, assumed). '+
    'Executed on every name of a synthetic listing with the lobby, station, section, post and project pages, media and feeds'+(real?', and of the '+real.files.size+' generator outputs of the pinned content with their folders,':'')+
    ' in the Windows form with backslashes and the POSIX form. On POSIX a file name may contain a backslash, which would be listed as a slash, but no listed name contains one.'});
  source.account(t,count,'setup page count filter','body',{notes});
  source.account(t,views,'setup article data filter','body',{notes});
  t.facts={laws,opaque:Q.opaques,opaqueStrings:opaqueCount(t),listings:checks.map(c=>({names:c.names,views:c.views})),start:START.length,end:END.length,view:VIEW};
  return t;
}
function splitJoin(f,from,to){
  const e=ts.isBlock(f.body)?undefined:unwrap(f.body),param=f.parameters.length===1?f.parameters[0].name.getText():undefined;
  const is=(n,s)=>!!n&&ts.isStringLiteral(n)&&n.text===s;
  if(!e||!ts.isCallExpression(e)||!ts.isPropertyAccessExpression(e.expression)||e.expression.name.text!=='join'||e.arguments.length!==1||!is(e.arguments[0],to))return false;
  const inner=unwrap(e.expression.expression);
  return from.length===1&&ts.isCallExpression(inner)&&ts.isPropertyAccessExpression(inner.expression)&&inner.expression.name.text==='split'&&
    inner.arguments.length===1&&is(inner.arguments[0],from)&&ts.isIdentifier(inner.expression.expression)&&inner.expression.expression.text===param;
}
export const pageSetupPages=source=>setupPagesModel(source);

function pageDocuments(source){
  const pages=documents(source);
  for(const key of Object.keys(pages.build.assets).filter(k=>k.endsWith('.yaml')).sort())source.read(key);
  return pages;
}
export function pageBuild(source){
  const pages=pageDocuments(source);
  return [readerNavModel(source,pages),articleModel(source,pages),setupRunModel(source),setupFlowModel(source),setupPagesModel(source,realOutput(pages.build))];
}
