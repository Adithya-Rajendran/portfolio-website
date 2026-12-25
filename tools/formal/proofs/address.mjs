// Symbolic URL normalization, first-segment routing and reader selection.
import assert from 'node:assert/strict';
import { fn, local, ts, call } from '../lib/source.mjs';
import { effectValue } from '../lib/control.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { addressFile, contentFile, roomNames } from './routes.mjs';

const literal = text => {
  assert(/^[A-Za-z0-9/_.-]*$/.test(text),'This source literal needs escaping');
  return '"'+text+'"';
};
const len = s => op('str.len',s);
const cat = (...xs) => op('str.++',...xs);
const ends = (a,b) => op('str.suffixof',a,b);
const sub = (s,i,n) => op('str.substr',s,i,n);
const lookup = (tests,values,otherwise) => tests.reduceRight((v,c,i)=>ite(c,values[i],v),otherwise);
const names = (t,name,value) => t.declare(name,'String',value);

function segmentRule() {
  const t=new Theory('segment','Empty first-segment replacement');
  const n=t.int('componentLength'),i=t.int('adjacentPairStart');
  t.assume(between(i,0,n));
  const slash=k=>or(eq(k,0),eq(k,op('+',n,1)));
  const pair=and(slash(i),slash(op('+',i,1)));
  t.prove('Only an empty slash-free first component can put adjacent delimiters in its wrapper',
    eq(pair,and(eq(i,0),eq(n,0))));
  t.cover('The root triggers the double slash replacement',pair);
  t.cover('Nonempty components pass through unchanged',and(op('>',n,0),not(pair)));
  return t;
}

function normalize(expr,raw) {
  if (expr.getText()==='where.pathname') return raw;
  assert(ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression));
  assert.equal(expr.expression.name.text,'replace');
  const prev=normalize(expr.expression.expression,raw);
  const [pattern,value]=expr.arguments;
  assert.equal(expr.arguments.length,2);
  assert(ts.isStringLiteral(value));
  const replacement=literal(value.text);
  switch (pattern.getText()) {
    case '/\\/index\\.html$/':
      return ite(ends('"/index.html"',prev),cat(sub(prev,0,op('-',len(prev),11)),replacement),prev);
    case '/\\/?$/':
      return cat(ite(ends('"/"',prev),sub(prev,0,op('-',len(prev),1)),prev),replacement);
    default: throw Error('Unsupported path normalization '+pattern.getText());
  }
}

function normalization(source) {
  const tree=source.tree(addressFile);
  const route=local(tree,'route').initializer;
  const input=local(route,'path').initializer;
  const t=new Theory('normalize','Index pages and canonical path normalization','QF_SLIA');
  const path=names(t,'pathname');
  const out=names(t,'normalized',normalize(input,path));
  t.assume(op('str.prefixof','"/"',path));
  const index=ends('"/index.html"',path);
  t.prove('A normalized path always ends in a slash',ends('"/"',out));
  t.prove('An index suffix shortens to the containing directory',implies(index,eq(out,sub(path,0,op('-',len(path),10)))));
  t.prove('A missing slash is appended only when there is no index suffix',
    implies(and(not(index),not(ends('"/"',path))),eq(out,cat(path,'"/"'))));
  const stem=names(t,'canonicalStem'),canonical=cat(stem,'"/"');
  t.prove('Every path ending in a slash consists of a stem and exactly that last slash',
    implies(ends('"/"',path),eq(path,cat(sub(path,0,op('-',len(path),1)),'"/"'))));
  t.prove('An already canonical path is preserved',eq(normalize(input,canonical),canonical));
  t.cover('An index page can normalize to the root',and(index,eq(out,'"/"')));
  return t;
}

function dispatch(source) {
  const tree=source.tree(addressFile);
  const root=fn(tree,'addresses'), split=fn(tree,'split'), paths=local(root,'paths').initializer;
  const at=local(root,'roomAt').initializer, route=local(root,'route').initializer, url=local(root,'urlFor').initializer;
  const rooms=JSON.parse(source.read(contentFile)).rooms, keys=roomNames.map(k=>literal(rooms[k].path));
  assert.equal(new Set(keys).size,keys.length);
  assert.equal(keys[0],'"/"');
  assert.equal(paths.getText(),'Object.entries(rooms).map(([id, room]) => [room.path, id] as const)');
  assert.equal(root.body.statements.length,5);
  assert.equal(root.body.statements.at(-1).getText(),'return { roomAt, route, urlFor };');
  assert.equal(at.body.statements.length,2);
  assert.equal(route.body.statements.length,2);
  assert.equal(route.body.statements[0].declarationList.declarations[1].getText(),'[at, base] = roomAt(path)');
  const first=local(at,'first').initializer;
  assert.equal(first.getText(),"`/${pathname.split('/')[1]}/`.replace('//', '/')");
  const [lookupExpr,base]=at.body.statements[1].expression.elements;
  assert.equal(base.getText(),'first');
  assert.equal(lookupExpr.getText(),"first === '/' ? null : paths.find(([path]) => path === first)?.[1] ?? null");
  const returned=route.body.statements[1].expression;
  const room=effectValue(returned,'id'), reader=effectValue(returned,'read');
  assert(ts.isBinaryExpression(room)&&room.operatorToken.kind===ts.SyntaxKind.QuestionQuestionToken);
  assert.equal(room.left.getText(),'at');
  assert(ts.isStringLiteral(room.right));
  assert(ts.isConditionalExpression(reader));
  assert.equal(reader.whenFalse.getText(),'null');
  const t=new Theory('address','Address lookup over arbitrary path components, fragments and query strings','QF_SLIA');
  const segment=names(t,'firstSegment'), tail=names(t,'remainingPath'), fragment=names(t,'fragment');
  const firstPart=names(t,'base',ite(eq(segment,'""'),'"/"',cat('"/"',segment,'"/"')));
  const path=names(t,'normalizedPath',cat(firstPart,tail));
  const matches=call(at,'paths.find').arguments[0];
  assert.equal(matches.parameters[0].name.getText(),'[path]');
  assert.equal(matches.body.getText(),'path === first');
  const match=keys.map(key=>eq(key,firstPart));
  const found=t.int('foundRoom',ite(eq(firstPart,'"/"'),0,lookup(match,keys.map((_,i)=>i+1),0)));
  const choice=t.int('room',ite(eq(found,0),roomNames.indexOf(room.right.text)+1,found));
  const need=t.bool('read',predicate(reader.condition,{at:num(found),'path !== base':flag(ne(path,firstPart)),'where.hash.length':num(len(fragment))}));
  const concat = (expr,table) => {
    if (ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.PlusToken)
      return cat(concat(expr.left,table),concat(expr.right,table));
    assert(Object.hasOwn(table,expr.getText()),'Unsupported component '+expr.getText());
    return table[expr.getText()];
  };
  const destination=names(t,'readingAddress',ite(need,concat(reader.whenTrue,{path,'where.hash':fragment}),'""'));
  const search=names(t,'search'), key=t.int('requestedRoom');
  t.assume(between(key,1,6));
  const roomPath=names(t,'roomPath',lookup(keys.map((_,i)=>eq(key,i+1)),keys,'""'));
  const full=names(t,'urlFor',concat(url.body,{'rooms[id].path':roomPath,search}));
  const known=or(...match.slice(1));
  t.prove('A missing, empty or unrecognized first segment falls back to the lobby without reading',
    implies(not(known),and(eq(choice,1),eq(destination,'""'))));
  t.prove('Every known first segment selects its own room and only that room',
    and(between(choice,1,6),...keys.slice(1).map((s,i)=>eq(eq(choice,i+2),eq(segment,literal(rooms[roomNames[i+1]].path.slice(1,-1)))))));
  const expected=and(known,or(ne(tail,'""'),op('>',len(fragment),1)));
  t.prove('Only a non-lobby subpath or a nonempty fragment opens a reader',eq(need,expected));
  t.prove('A reader receives the complete normalized path and fragment in order',
    eq(destination,ite(expected,cat(path,fragment),'""')));
  t.prove('Room links concatenate the selected room path and the full kept search',
    and(...keys.map((p,i)=>implies(eq(key,i+1),eq(full,cat(p,search))))));
  t.cover('A room root can open a reader through a hash alone',and(need,eq(tail,'""')));
  t.cover('A deeper page can open a reader without a hash',and(need,eq(fragment,'""')));
  const [parse,project]=split.body.statements;
  assert.equal(split.body.statements.length,2);
  const ctor=parse.declarationList.declarations[0].initializer;
  assert(ts.isNewExpression(ctor)&&ctor.expression.getText()==='URL');
  assert.equal(ctor.arguments[0].getText(),'address');
  const parts=['pathname','search','hash'];
  const outputs=parts.map(k=>effectValue(project.expression,k).getText());
  const fields=parts.map(k=>names(t,'parsed_'+k));
  const inputs=Object.fromEntries(parts.map((k,i)=>['url.'+k,fields[i]]));
  t.prove('Split preserves all three URL components returned by the URL parser',
    and(...outputs.map((expr,i)=>eq(concatComponent(expr,inputs),fields[i]))));
  for(const [n,name] of [[root,'addresses'],[paths.arguments[0],'paths.map'],[matches,'paths.find'],[at,'roomAt'],[route,'route'],[url,'urlFor'],[split,'split']])
    source.account(t,n,name,'body',{notes:'Under serialized absolute path, string split and URL constructor contracts. The root normalization and slash or index forms are also checked in normalize and routes.'});
  return t;
}
function concatComponent(expr,table) {
  assert(Object.hasOwn(table,expr));
  return table[expr];
}

export function address(source) { return [normalization(source),segmentRule(),dispatch(source)]; }
