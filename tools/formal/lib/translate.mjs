// Checked translation of side-effect-free TypeScript tests and scalar arithmetic.
import assert from 'node:assert/strict';
import { ts } from './source.mjs';
import { op, ite, eq, ne, and, or, not } from './logic.mjs';

export const flag = value => ({ sort: 'Bool', code: String(value) });
export const num = value => ({ sort: 'Int', code: String(value) });
export const real = value => ({ sort: 'Real', code: String(value) });
const truth = a => a.sort === 'Bool' ? a.code : ne(a.code,a.sort==='Real' ? '0.0' : 0);

function pair(a,b) {
  if (a.sort === b.sort) return [a,b];
  assert(![a.sort,b.sort].includes('Bool'), 'Incompatible types in source expression');
  return [a,b].map(t => t.sort === 'Int' ? real(op('to_real',t.code)) : t);
}

export function predicate(expr, env) {
  if (ts.isParenthesizedExpression(expr)) return predicate(expr.expression,env);
  if (ts.isBinaryExpression(expr)) {
    const kind = expr.operatorToken.kind;
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken || kind === ts.SyntaxKind.BarBarToken) {
      const connect = kind === ts.SyntaxKind.AmpersandAmpersandToken ? and : or;
      return connect(predicate(expr.left,env), predicate(expr.right,env));
    }
  }
  return truth(lower(expr,env));
}

export function lower(expr, env) {
  const text = expr.getText();
  if (Object.hasOwn(env,text)) return env[text];
  if (ts.isParenthesizedExpression(expr)) return lower(expr.expression,env);
  if (ts.isNumericLiteral(expr)) {
    if (Number.isSafeInteger(Number(expr.text))) return num(Number(expr.text));
    assert(/^\d+\.\d+$/.test(expr.text), 'Unsupported numeric literal ' + text);
    return real(expr.text);
  }
  if (expr.kind === ts.SyntaxKind.TrueKeyword || expr.kind === ts.SyntaxKind.FalseKeyword) return flag(text);
  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.ExclamationToken)
    return flag(not(predicate(expr.operand,env)));
  if (ts.isConditionalExpression(expr)) {
    const [t,f] = pair(lower(expr.whenTrue,env),lower(expr.whenFalse,env));
    return { sort: t.sort, code: ite(predicate(expr.condition,env),t.code,f.code) };
  }
  if (ts.isBinaryExpression(expr)) {
    const operator = expr.operatorToken.getText();
    const [a,b] = pair(lower(expr.left,env),lower(expr.right,env));
    if (operator === '===' || operator === '!==') return flag((operator === '===' ? eq : ne)(a.code,b.code));
    if (operator === '&&' || operator === '||') {
      assert.equal(a.sort,'Bool','Non-Boolean logical expression used as a value');
      return flag((operator === '&&' ? and : or)(a.code,b.code));
    }
    assert.notEqual(a.sort,'Bool','Non-numeric comparison');
    if (['<','>','<=','>='].includes(operator)) return flag(op(operator,a.code,b.code));
    if (['+','-','*'].includes(operator)) return { sort: a.sort, code: op(operator,a.code,b.code) };
    if (operator === '/' && a.sort === 'Real') return real(op('/',a.code,b.code));
  }
  if (ts.isCallExpression(expr)) {
    const name = expr.expression.getText();
    if (['Math.min','Math.max'].includes(name)) return expr.arguments.map(n => lower(n,env)).reduce((x,y) => {
      const [a,b] = pair(x,y);
      assert.notEqual(a.sort,'Bool');
      return { sort: a.sort, code: ite(op(name === 'Math.min' ? '<=' : '>=',a.code,b.code),a.code,b.code) };
    });
  }
  throw new Error('Unmodelled source expression in ' + expr.getSourceFile().fileName + '  ' + text);
}

export function decisions(theory, body, environment, prefix) {
  const env = { ...environment }, branches = [];
  let result;
  for (const stmt of body.statements) {
    assert(!result, 'Unreachable source code in ' + prefix);
    if (ts.isVariableStatement(stmt)) {
      assert(stmt.declarationList.flags & ts.NodeFlags.Const, 'Only constant bindings are allowed');
      for (const decl of stmt.declarationList.declarations) {
        assert(ts.isIdentifier(decl.name), 'Unexpected destructuring in ' + prefix);
        const name = decl.name.text;
        assert(!Object.hasOwn(env,name), 'Name collision at ' + name);
        const value = lower(decl.initializer,env);
        env[name] = { sort: value.sort, code: theory.declare(prefix + '_' + name,value.sort,value.code) };
      }
    } else if (ts.isIfStatement(stmt) && !stmt.elseStatement) {
      const body = stmt.thenStatement;
      const ret = ts.isBlock(body) && body.statements.length === 1 ? body.statements[0] : body;
      assert(ts.isReturnStatement(ret),'Only a single return can follow an early decision');
      branches.push([predicate(stmt.expression,env),lower(ret.expression,env)]);
    } else if (ts.isReturnStatement(stmt)) {
      result = lower(stmt.expression,env);
    } else throw new Error('Unsupported decision in ' + prefix + '  ' + stmt.getText());
  }
  assert(result,'Missing return in ' + prefix);
  for (const [guard,value] of branches.reverse()) {
    assert.equal(value.sort,result.sort);
    result = { sort: result.sort, code: ite(guard,value.code,result.code) };
  }
  return theory.declare(prefix,result.sort,result.code);
}
