// Forward symbolic execution of TypeScript statements, returns and exception edges.
import assert from 'node:assert/strict';
import { ts } from './source.mjs';
import { and, or, not, ite, eq, implies } from './logic.mjs';
import { predicate, lower } from './translate.mjs';

export const none = 'false';
export const union = (...xs) => {
  const set = [...new Set(xs)].filter(x => x !== none);
  return set.length === 0 ? none : set.length === 1 ? set[0] : or(...set);
};
export const outcome = (next,ret=none,fail=none,skip=none,stop=none) => ({next,ret,fail,skip,stop});
const modes = ['next','ret','fail','skip','stop'];
function merge(...results) {
  return Object.fromEntries(modes.map(k => [k,union(...results.map(r=>r[k]))]));
}
const suffix = x => x.replace(/[^A-Za-z0-9]/g,'_');
export const lineOf = node => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line+1;

export class Flow {
  count = 0;
  effects = [];
  ledger = [];
  branches = [];
  vars = {};
  seen = new Set();
  constructor(t,source,node,name,initial={}) {
    this.t = t;
    this.source = source;
    this.node = node;
    this.name = name;
    this.id = suffix(name).replace(/^[^A-Za-z]/,'fn_')+'_';
    this.initial = initial;
    this.vars = {...initial};
  }
  fresh(key) { return this.id + suffix(key) + '_' + ++this.count; }
  def(key,value) {
    if (value==='true' || value===none) return value;
    return this.t.bool(this.fresh(key),value);
  }
  set(key,expr,pc) {
    const old = this.vars[key];
    assert(old && old.sort===expr.sort,'Invalid write to '+key);
    const has = pc==='true' ? expr.code : ite(pc,expr.code,old.code);
    this.vars[key] = {sort:expr.sort,code:this.t.declare(this.fresh(key),expr.sort,has)};
  }
  get(key) {
    assert(Object.hasOwn(this.vars,key),'No symbolic value for '+key);
    return this.vars[key].code;
  }
  env() { return {...this.vars,...this.inputs?.()}; }
  read(expr) { return lower(expr,this.env()); }
  test(expr) { return predicate(expr,this.env()); }
  emit(name,pc,data={}) { this.effects.push({name,pc,data}); }
  calls(name) { return this.effects.filter(e=>e.name===name); }
  did(name) {
    const list = this.calls(name);
    assert(list.length,'Missing source effect '+name);
    return union(...list.map(e=>e.pc));
  }
  once(name) {
    const xs = this.calls(name);
    assert(xs.length,'Missing effect '+name);
    return and(...xs.flatMap((x,i) => xs.slice(i+1).map(y=>not(and(x.pc,y.pc)))));
  }
  condition(pc,guard,node,kind='if',both=true) {
    const line = lineOf(node);
    const yes = this.def('yes',and(pc,guard));
    const no = this.def('no',and(pc,not(guard)));
    const name = this.name+' L'+line+' '+kind+' '+(this.branches.length+1);
    this.branches.push({line,kind,yes,no,both});
    if (both) {
      this.t.path(name+' taken',yes);
      this.t.path(name+' skipped',no);
    }
    return [yes,no];
  }
  mayThrow(node,pc,guard,what) {
    const [failure,success] = this.condition(pc,guard,node,what);
    return outcome(success,none,failure);
  }
  sequence(stmts,pc) {
    let acc = outcome(pc);
    for (const stmt of stmts) {
      const next = this.walk(stmt,acc.next);
      acc = merge({...acc,next:none},next);
    }
    return acc;
  }
  walk(n,pc) {
    assert(!this.seen.has(n),'The same syntax node was processed twice');
    this.seen.add(n);
    if (ts.isBlock(n)) return this.sequence(n.statements,pc);
    const item = { line:lineOf(n),kind:ts.isVariableStatement(n)?'VariableStatement':ts.SyntaxKind[n.kind],pc };
    this.ledger.push(item);
    if (ts.isIfStatement(n)) {
      const [yes,no] = this.condition(pc,this.guard ? this.guard(n.expression,pc) : this.test(n.expression),n);
      return merge(this.walk(n.thenStatement,yes),n.elseStatement ? this.walk(n.elseStatement,no) : outcome(no));
    }
    if (ts.isTryStatement(n)) {
      let acc = this.walk(n.tryBlock,pc);
      if (n.catchClause) {
        assert(!n.catchClause.variableDeclaration || ts.isIdentifier(n.catchClause.variableDeclaration.name));
        acc = merge({...acc,fail:none},this.walk(n.catchClause.block,acc.fail));
      }
      if (!n.finallyBlock) return acc;
      const clean = this.walk(n.finallyBlock,union(...Object.values(acc)));
      const completed = Object.fromEntries(modes.map(k=>[k,this.def('clean_'+k,and(acc[k],clean.next))]));
      return merge(completed,{...clean,next:none});
    }
    if (ts.isReturnStatement(n)) {
      if (n.expression) {
        assert(this.returned,'Missing symbolic return in '+this.name);
        const special=this.returned(n.expression,pc,item);
        if(special!==undefined){
          assert(modes.every(k=>typeof special[k]==='string'),'Invalid return completion in '+this.name);
          return special;
        }
      }
      return outcome(none,pc);
    }
    if (ts.isThrowStatement(n)) {
      if (this.thrown) this.thrown(n.expression,pc,item);
      else assert.equal(n.expression.getText(),'e');
      return outcome(none,none,pc);
    }
    if (ts.isContinueStatement(n)) { assert(!n.label); return outcome(none,none,none,pc); }
    if (ts.isBreakStatement(n)) { assert(!n.label); return outcome(none,none,none,none,pc); }
    assert(this.action,'No action handler in '+this.name);
    const result = this.action(n,pc,item);
    assert(result && modes.every(k=>typeof result[k]==='string'),
      'Unhandled action at '+this.name+' '+lineOf(n)+' '+n.getText().slice(0,100));
    return result;
  }
  run(scope='control',notes='') {
    assert(this.node.body && ts.isBlock(this.node.body));
    const result = this.walk(this.node.body,'true');
    const missing = [];
    const collect = n => {
      if (n!==this.node.body && ts.isFunctionLike(n)&&!ts.isFunctionDeclaration(n)) return;
      if (ts.isStatement(n) && !this.seen.has(n)) missing.push(n.getText().slice(0,80));
      if (ts.isFunctionDeclaration(n))return;
      ts.forEachChild(n,collect);
    };
    collect(this.node.body);
    assert.deepEqual(missing,[],'Unprocessed statements in '+this.name);
    const done = this.def('returned',union(result.ret,result.next));
    const fail = this.def('thrown',result.fail);
    this.t.prove(this.name+' has one normal or exceptional exit on every modeled path',
      and(eq(done,not(fail)),not(result.skip),not(result.stop)));
    this.source.account(this.t,this.node,this.name,scope,{
      statements:this.ledger.length,branches:this.branches,ledger:this.ledger,notes,
    });
    return {done,fail,next:result.next,ret:result.ret};
  }
}

export function effectValue(node,field) {
  assert(ts.isObjectLiteralExpression(node));
  const items = node.properties.filter(p=>p.name?.getText()===field);
  assert.equal(items.length,1,'Expected one field '+field);
  const item = items[0];
  if (ts.isShorthandPropertyAssignment(item)) return item.name;
  assert(ts.isPropertyAssignment(item));
  return item.initializer;
}

export function expression(node) {
  assert(ts.isExpressionStatement(node),'Expected an expression at line '+lineOf(node));
  return node.expression;
}

export function assignment(expr) {
  assert(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.EqualsToken,'Expected assignment '+expr.getText());
  return [expr.left.getText(),expr.right];
}

export function atMostOne(...modes) {
  return and(...modes.flatMap((a,i)=>modes.slice(i+1).map(b=>implies(a,not(b)))));
}
