// Inductive transfer batches and bandwidth hysteresis in the streaming policy.
import assert from 'node:assert/strict';
import { method, ts } from '../lib/source.mjs';
import { flag, num, real, lower } from '../lib/translate.mjs';
import { Flow, outcome, assignment, expression } from '../lib/control.mjs';
import { Theory, and, or, not, eq, ne, op, ite, implies, between } from '../lib/logic.mjs';
import { policyFile } from './streaming.mjs';

const add=(a,b)=>op('+',a,b), sub=(a,b)=>op('-',a,b), ge=(a,b)=>op('>=',a,b), lt=(a,b)=>op('<',a,b);
function counters(source,tree) {
  const t=new Theory('transfers','Concurrent transfer batches, cache classification and rate admission','QF_LIRA');
  const begin=method(tree,'begin'), end=method(tree,'end');
  const n=t.int('transfers'), start=t.real('start'), now=t.real('now');
  const count=t.int('completedBytes'), network=t.int('networkBytes'), unknown=t.int('unknownBytes'), origin=t.int('origin');
  const cache=t.bool('possibleCache'), elapsed=t.real('elapsedMs'), raw=t.real('computedMbps');
  t.assume(ge(n,0),ge(count,0),ge(network,0),ge(unknown,0),between(origin,0,2),ge(raw,'0.0'));
  const b=new Flow(t,source,begin,'begin',{'this.transfers':num(n),'this.start':real(start),now:real(now)});
  b.guard=(expr,pc)=>{
    assert(ts.isPrefixUnaryExpression(expr)&&expr.operator===ts.SyntaxKind.ExclamationToken);
    assert.equal(expr.operand.getText(),'this.transfers++');
    const before=b.get('this.transfers');
    b.set('this.transfers',num(add(before,1)),pc);
    return eq(before,0);
  };
  b.action=(stmt,pc,item)=>{
    const [left,right]=assignment(expression(stmt));
    assert.equal(left,'this.start');b.set(left,b.read(right),pc);
    item.effect='begin clock';return outcome(pc);
  };
  b.run('body','The clock value is an input. The active request count is a safe integer.');
  t.prove('Every begin adds exactly one transfer and only the first restarts timing',
    and(eq(b.get('this.transfers'),add(n,1)),eq(b.get('this.start'),ite(eq(n,0),now,start))));
  const active=t.int('beforeEnd');
  t.assume(ge(active,1));
  const f=new Flow(t,source,end,'end',{
    'this.transfers':num(active),'this.bytes':num(network),'this.unverifiedBytes':num(unknown),'this.possibleCache':flag(cache),
    origin:num(origin),"'cache'":num(1),"'unknown'":num(2),bytes:num(count),elapsed:real(elapsed),total:num(0),rate:real('0.0'),
  });
  f.guard=(expr,pc)=>{
    if(ts.isPrefixUnaryExpression(expr)&&expr.operator===ts.SyntaxKind.MinusMinusToken){
      assert.equal(expr.operand.getText(),'this.transfers');
      f.set('this.transfers',num(sub(f.get('this.transfers'),1)),pc);
      return ne(f.get('this.transfers'),0);
    }
    return f.test(expr);
  };
  f.action=(stmt,pc,item)=>{
    const mark=(name,data={})=>{item.effect=name;f.emit(name,pc,data);};
    if(ts.isVariableStatement(stmt)){
      const d=stmt.declarationList.declarations[0], name=d.name.getText();
      assert.equal(stmt.declarationList.declarations.length,1);
      if(name==='elapsed')assert.equal(d.initializer.getText(),'now - this.start');
      else if(name==='total'){
        assert.equal(d.initializer.getText(),'this.bytes || this.unverifiedBytes');
        f.set(name,num(ite(ne(f.get('this.bytes'),0),f.get('this.bytes'),f.get('this.unverifiedBytes'))),pc);
      } else {
        assert.equal(name,'rate');
        const init=d.initializer;
        assert.equal(init.arguments[1].getText(),'total * 0.008 / elapsed');
        const cap=lower(init,{'total * 0.008 / elapsed':real(raw)});
        f.set(name,cap,pc);
      }
      mark(name);return outcome(pc);
    }
    const e=expression(stmt);
    if(ts.isCallExpression(e)) {
      assert.equal(e.getText(),'this.measure(rate)');
      f.set('this.possibleCache',flag(false),pc);
      mark('measure');return outcome(pc);
    }
    assert(ts.isBinaryExpression(e));
    const target=e.left.getText();
    if (e.operatorToken.getText()==='+=') {
      assert(['this.bytes','this.unverifiedBytes'].includes(target));
      f.set(target,num(add(f.get(target),f.read(e.right).code)),pc);
    } else if(target==='this.possibleCache'){
      assert.equal(e.operatorToken.getText(),'=');
      f.set(target,f.read(e.right),pc);
    } else {
      assert.equal(target,'this.bytes');
      assert.equal(e.operatorToken.getText(),'=');
      const [second,value]=assignment(e.right);
      assert.equal(second,'this.unverifiedBytes');
      f.set(target,f.read(value),pc);f.set(second,f.read(value),pc);
    }
    mark(target);return outcome(pc);
  };
  f.run('control','Requires a matching begin for every end. Clock differences and raw throughput are input readings. measure is checked separately. No overflow in counters.');
  const last=eq(active,1), net=ite(eq(origin,0),add(network,count),network), other=ite(eq(origin,2),add(unknown,count),unknown);
  const total=ite(ne(net,0),net,other);
  const applicable=and(last,ge(total,65536),op('>',elapsed,'0.0'));
  const trusted=and(applicable,or(ne(net,0),lt(raw,'10.0')));
  t.prove('A matched end decrements the active count without underflow',
    and(eq(f.get('this.transfers'),sub(active,1)),ge(f.get('this.transfers'),0)));
  t.prove('Only verified transfers contribute network bytes, and only unknown ones contribute fallback bytes',
    and(eq(f.get('this.bytes'),ite(last,0,net)),eq(f.get('this.unverifiedBytes'),ite(last,0,other))));
  t.prove('Only the final end computes the elapsed time and it prefers network bytes',
    and(eq(f.did('elapsed'),last),eq(f.get('total'),ite(last,total,0))));
  t.prove('At least 64 KiB and a positive interval are required before calculating a rate',
    eq(f.did('rate'),applicable));
  t.prove('Rate input is capped at 150 Mbps and fast unverified transfers do not drive the estimate',
    and(eq(f.did('measure'),trusted),implies(applicable,eq(f.get('rate'),ite(lt(raw,'150.0'),raw,'150.0')))));
  t.prove('Cache observations persist until measurement, which clears the flag',
    eq(f.get('this.possibleCache'),and(not(trusted),or(cache,eq(origin,1),applicable))));
  t.cover('A completed large network transfer updates the estimate',and(f.did('measure'),eq(origin,0),ge(raw,'150.0')));
  return t;
}

function hysteresis(source,tree) {
  const t=new Theory('bandwidth','Bandwidth estimate and hysteresis thresholds','QF_LIRA');
  const m=method(tree,'measure'), old=t.real('previousRate'), value=t.real('rate');
  const initial=t.bool('initial'), band=t.int('previousTier');
  t.assume(between(band,0,2),between(old,'0.0','150.0'),between(value,'0.0','150.0'));
  const env={'this.mbps === null':flag(initial),'this.mbps':real(old),'this.bandwidth':num(band),rate:real(value)};
  const assigned=new Set();
  for (const stmt of m.body.statements) {
    if(ts.isVariableStatement(stmt)){
      for(const d of stmt.declarationList.declarations){
        const name=d.name.getText(), x=lower(d.initializer,env);
        assert(['initial','low','high'].includes(name));
        env[name]={sort:x.sort,code:t.declare('sample_'+name,x.sort,x.code)};
      }
      continue;
    }
    const [key,rhs]=assignment(expression(stmt));
    assert(!assigned.has(key));assigned.add(key);
    if(key==='this.network'||key==='this.downlink'){
      assert.equal(rhs.getText(),key==='this.network'?'this.hints.connection?.effectiveType':'this.hints.connection?.downlink');
    } else {
      const x=lower(rhs,env);
      env[key]={sort:x.sort,code:t.declare('new_'+key.slice(5),x.sort,x.code)};
    }
  }
  assert.deepEqual([...assigned],['this.possibleCache','this.mbps','this.bandwidth','this.downlink','this.network']);
  const next=env['this.mbps'].code, tier=env['this.bandwidth'].code;
  t.prove('A first observation replaces the estimate and every observation clears cache suspicion',
    and(implies(initial,eq(next,value)),not(env['this.possibleCache'].code)));
  t.prove('In real arithmetic the smoothed estimate lies between its two inputs',
    or(between(next,old,value),between(next,value,old)));
  t.prove('The low and high gates remain ordered for all previous tiers',lt(env.low.code,op('to_real',env.high.code)));
  const lo=ite(initial,'1.5',ite(eq(band,0),'2.0','1.2'));
  const hi=ite(initial,10,ite(eq(band,2),8,11));
  t.prove('The computed estimate sets the tier using its previous-tier thresholds',
    eq(tier,ite(lt(next,lo),0,ite(lt(next,op('to_real',hi)),1,2))));
  t.prove('Every resulting bandwidth tier is a valid detail level',between(tier,0,2));
  for(const v of [0,1,2])t.cover('Tier '+v+' can be selected',eq(tier,v));
  source.account(t,m,'measure','body',{notes:'Weighted averaging uses mathematical real arithmetic. No claim about exact binary64 rounding near a threshold.'});
  return t;
}

export function transfers(source) {
  const tree=source.tree(policyFile);
  return [counters(source,tree),hysteresis(source,tree)];
}
