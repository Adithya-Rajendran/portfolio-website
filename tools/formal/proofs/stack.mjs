// Unbounded session entries of the browser under the push, replace and traversal contracts.
import assert from 'node:assert/strict';
import { fn, method, ts, local, one } from '../lib/source.mjs';
import { flag, predicate } from '../lib/translate.mjs';
import { Theory, op, eq, ne, and, not, implies, ite, between } from '../lib/logic.mjs';
import { historyFile } from './history.mjs';
import { addressFile } from './routes.mjs';

const select = (table,index) => op('select',table,index);
const put = (table,index,value) => op('store',table,index,value);
const next = i => op('+',i,1);
const prev = i => op('-',i,1);
const array = (t,name,value) => t.declare(name,'(Array Int Int)',value);

function historyStack(source) {
  const tree = source.tree(historyFile);
  const adapter = fn(tree,'stationHistory'), direct = fn(tree,'replaceLocation');
  const setter = method(adapter,'set'), [branch] = setter.body.statements;
  assert(ts.isIfStatement(branch) && branch.elseStatement);
  source.review('History adapter and location replacement',[adapter,direct],
    '2cf00d70a07874c47d87897ad5710771e4fae7fe1dd23f1e11f4311e1fcb844a',[branch.expression,branch.thenStatement,branch.elseStatement]);
  const t = new Theory('stack','History mutations, Back and Forward','QF_AUFLIA');
  source.account(t,setter,'stationHistory.set','body',{notes:'The branch selects push or replace under the browser stack contract.'});
  source.account(t,direct,'replaceLocation','body',{notes:'The receiving browser history has a current entry and accepts the URL.'});
  const at = t.int('cursor'), size = t.int('entries'), index = t.int('probeIndex');
  const urls = array(t,'urls'), meta = array(t,'payloads'), dest = t.int('url'), replace = t.bool('replace');
  t.assume(op('>',size,0),between(at,0,prev(size)),op('>',dest,0));
  function operation(stmt) {
    assert(ts.isExpressionStatement(stmt) && ts.isCallExpression(stmt.expression));
    const call = stmt.expression;
    assert.deepEqual(call.arguments.map(a=>a.getText()),['null',"''",'value']);
    const name = call.expression.getText();
    assert(['history.replaceState','history.pushState'].includes(name));
    return name === 'history.replaceState';
  }
  const test = predicate(branch.expression,{replace:flag(replace)});
  const overwrite = t.bool('overwrites',ite(test,operation(branch.thenStatement),operation(branch.elseStatement)));
  const cursor = t.int('nextCursor',ite(overwrite,at,next(at)));
  const length = t.int('nextLength',ite(overwrite,size,next(cursor)));
  const changed = array(t,'nextURLs',put(urls,cursor,dest));
  const state = array(t,'nextPayloads',put(meta,cursor,0));
  const unchanged = and(eq(select(changed,index),select(urls,index)),eq(select(state,index),select(meta,index)));
  const oldValid = between(index,0,prev(size));
  const newValid = between(index,0,prev(length));
  const touched = and(eq(select(changed,cursor),dest),eq(select(state,cursor),0));
  t.prove('The new cursor always points at an existing entry',between(cursor,0,prev(length)));
  t.prove('A route write installs its URL and clears that entry’s reading metadata',touched);
  t.prove('A requested replacement retains the cursor and stack length',implies(replace,and(eq(cursor,at),eq(length,size))));
  t.prove('A replacement preserves all other entries including the forward list',
    implies(and(replace,oldValid,ne(index,at)),and(newValid,unchanged)));
  t.prove('A push appends after the current entry and ends the accessible forward list',
    implies(not(replace),and(eq(cursor,next(at)),eq(length,next(cursor)))));
  t.prove('A push preserves the entire accessible prefix through the prior cursor',
    implies(and(not(replace),between(index,0,at)),and(newValid,unchanged)));
  const back = t.int('backCursor',prev(cursor));
  t.prove('After a push, Back retrieves the prior URL and metadata',
    implies(not(replace),and(eq(back,at),eq(select(changed,back),select(urls,at)),eq(select(state,back),select(meta,at)))));
  t.prove('After a push, Back followed by Forward returns to the new entry',
    implies(not(replace),and(eq(next(back),cursor),eq(select(changed,next(back)),dest),eq(select(state,next(back)),0))));
  const [write] = direct.body.statements;
  assert.equal(direct.body.statements.length,1);
  const action = write.expression;
  assert(ts.isCallExpression(action));
  assert.equal(action.expression.getText(),'history.replaceState');
  const [data,title,value] = action.arguments;
  assert.equal(title.getText(),"''");
  assert.equal(value.getText(),'url');
  assert(['history.state','null'].includes(data.getText()));
  const directMeta = put(meta,at,data.getText()==='history.state' ? select(meta,at) : 0);
  const directURLs = put(urls,at,dest);
  t.prove('A location-only replacement preserves all payloads and changes only the current URL',
    implies(oldValid,and(eq(select(directMeta,index),select(meta,index)),
      eq(select(directURLs,index),ite(eq(index,at),dest,select(urls,index))))));
  t.cover('A push can truncate multiple forward entries',and(not(replace),op('>',size,length)));
  t.cover('A replacement can leave a nonempty forward list',and(replace,op('<',next(at),size)));
  return t;
}

function query(source) {
  const cleaner = fn(source.tree(addressFile),'keptSearch');
  const [copy,...tail] = cleaner.body.statements;
  const [serialize,finish] = tail.splice(-2);
  assert.equal(copy.getText(),'const kept = new URLSearchParams(switches);');
  assert.equal(serialize.getText(),'const text = kept.toString();');
  assert.equal(finish.getText(),"return text ? `?${text}` : '';");
  source.record('Search parameter retention',[cleaner],undefined,'translated');
  const keys = ['room','model','try','view'];
  const deleted = tail.map(stmt => {
    assert(ts.isExpressionStatement(stmt) && ts.isCallExpression(stmt.expression));
    assert.equal(stmt.expression.expression.getText(),'kept.delete');
    const args = stmt.expression.arguments;
    assert(args.length===1 && ts.isStringLiteral(args[0]));
    if (!keys.includes(args[0].text)) keys.push(args[0].text);
    return keys.indexOf(args[0].text)+1;
  });
  const t = new Theory('query','Search parameters retained on room changes');
  source.account(t,cleaner,'keptSearch','body',{notes:'All delete operations over arbitrary key multiplicities, under URLSearchParams copy, delete and serialization contracts.'});
  const key = t.int('parameterName'), original = t.int('occurrences');
  t.assume(op('>=',key,1),op('>=',original,0));
  const apply = count => deleted.reduce((v,dropped)=>ite(eq(key,dropped),0,v),count);
  const kept = t.int('remaining',apply(original));
  t.prove('All occurrences of room, model and try are removed',implies(between(key,1,3),eq(kept,0)));
  t.prove('Other names, including view, keep every occurrence',implies(op('>',key,3),eq(kept,original)));
  t.prove('Cleaning a second time is idempotent',eq(apply(kept),kept));
  t.cover('Multiple unrelated values can survive a room change',and(eq(key,4),op('>',kept,1)));
  return t;
}

function adapter(source) {
  const tree=source.tree(historyFile), create=fn(tree,'stationHistory');
  const init=method(create,'init'), on=local(init,'changed').initializer;
  const get=one(create,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='get','get handler').initializer;
  const [callback,register,returned]=init.body.statements;
  const off=returned.expression;
  assert.equal(init.body.statements.length,3);
  assert.equal(callback.getText(),'const changed = () => notify();');
  assert(ts.isArrowFunction(get) && ts.isArrowFunction(off));
  const t=new Theory('adapter','History reads and popstate listener lifetime','QF_SLIA');
  const names=['location.pathname','location.search','location.hash'];
  const parts=names.map(n=>t.declare(n.split('.')[1]+'Part','String'));
  const read = n => {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind===ts.SyntaxKind.PlusToken)
      return op('str.++',read(n.left),read(n.right));
    const value=parts[names.indexOf(n.getText())];
    assert(value,'Unrecognized address term');
    return value;
  };
  const before=t.bool('listening'), event=t.int('action'), same=t.bool('matchingPopstate');
  t.assume(between(event,1,3));
  function eventCall(n,fnName) {
    assert(ts.isCallExpression(n));
    assert.equal(n.expression.getText(),fnName);
    assert.equal(n.arguments.length,2);
    assert.equal(n.arguments[1].getText(),'changed');
    return n.arguments[0].getText()==="'popstate'";
  }
  const attach=eventCall(register.expression,'addEventListener');
  const detach=eventCall(off.body,'removeEventListener');
  const live=t.bool('listenerAfter',ite(eq(event,1),attach,ite(and(eq(event,3),detach),'false',before)));
  const notify=t.bool('notify',and(eq(event,2),same,before,on.body.getText()==='notify()'));
  t.prove('Reading preserves the complete pathname, search and hash in order',eq(read(get.body),op('str.++',...parts)));
  t.prove('Initialization subscribes and cleanup removes exactly the registered callback',
    and(implies(eq(event,1),live),implies(eq(event,3),not(live))));
  t.prove('Only a matching event on a live subscription notifies the router',eq(notify,and(eq(event,2),same,before)));
  t.cover('An active listener can notify the router',notify);
  for (const [node,name] of [[create,'stationHistory'],[get,'stationHistory.get'],[init,'stationHistory.init'],[on,'changed'],[off,'unsubscribe']])
    source.account(t,node,name,'body',{notes:'Under the browser event and URL component contracts. The initial clear is proved in history, and the setter in stack.'});
  return t;
}

export function stack(source) {
  return [historyStack(source),query(source),adapter(source)];
}
