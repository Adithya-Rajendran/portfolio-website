// Proof obligations in SMT-LIB and a counterexample search with Z3.
import assert from 'node:assert/strict';

export const op = (name, ...args) => '(' + name + ' ' + args.join(' ') + ')';
export const eq = (a,b) => op('=',a,b);
export const ne = (a,b) => op('distinct',a,b);
export const not = a => op('not',a);
export const and = (...args) => args.length===1 ? String(args[0]) : args.length ? op('and',...args) : 'true';
export const or = (...args) => args.length===1 ? String(args[0]) : args.length ? op('or',...args) : 'false';
export const implies = (a,b) => op('=>',a,b);
export const ite = (p,a,b) => op('ite',p,a,b);
export const between = (n,lo,hi) => and(op('<=',lo,n),op('<=',n,hi));

export class Theory {
  lines = [];
  names = new Set();
  goals = [];
  constructor(id, title, logic = 'QF_LIA') {
    assert.match(id,/^[a-z0-9-]+$/);
    this.id = id;
    this.title = title;
    this.logic = logic;
    this.cover('The input domain is inhabited', 'true');
  }
  declare(name, sort, value) {
    assert.match(name, /^[A-Za-z][A-Za-z0-9_]*$/);
    assert(!this.names.has(name), 'Duplicate symbol ' + name);
    this.names.add(name);
    this.lines.push(value === undefined ? op('declare-const',name,sort) : op('define-fun',name,'()',sort,value));
    return name;
  }
  bool(name, value) { return this.declare(name,'Bool',value); }
  int(name, value) { return this.declare(name,'Int',value); }
  real(name, value) { return this.declare(name,'Real',value); }
  assume(...args) { for (const arg of args) this.lines.push(op('assert',arg)); }
  goal(name, predicate, expected, kind = expected === 'unsat' ? 'property' : 'witness') {
    assert(!this.goals.some(g => g.name === name), 'Duplicate claim ' + name);
    assert.equal(typeof predicate,'string');
    assert(!/[\n\r]/.test(name));
    this.goals.push({ name, predicate, expected, kind });
  }
  prove(name, predicate) { this.goal(name, not(predicate), 'unsat'); }
  cover(name, predicate) { this.goal(name, predicate, 'sat'); }
  path(name,predicate) { this.goal(name,predicate,'sat','branch'); }
  prelude() { return ['(set-logic ' + this.logic + ')', ...this.lines].join('\n'); }
  script() {
    const checks = this.goals.map(({name,expected,predicate}) =>
      ['; ' + expected + '  ' + name, '(push 1)', op('assert',predicate), '(check-sat)', '(pop 1)'].join('\n'));
    return [this.prelude(), ...checks, '(exit)', ''].join('\n');
  }
}

export async function createSolver() {
  const { init } = await import('z3-solver');
  const { Context, getFullVersion, em } = await init();
  const ctx = new Context('Arcadia'), limit = 20000;
  async function again(prelude,predicate) {
    for (const seed of [1,2,3,4,5]) {
      const fresh = new Context('Arcadia'+seed), next = new fresh.Solver();
      next.set('timeout', limit);
      next.set('random_seed', seed);
      next.fromString(prelude);
      next.fromString(op('assert',predicate));
      const status = await next.check();
      if (status !== 'unknown') return { status, next };
      next.release();
    }
    return { status:'unknown' };
  }
  async function check(theory,{counterexample=false}={}) {
    assert(theory.goals.some(g => g.expected === 'unsat'), 'Empty proof ' + theory.id);
    const prelude = theory.prelude();
    const results = [];
    const solver = new ctx.Solver();
    try {
      solver.set('timeout', limit);
      solver.fromString(prelude);
      for (const {name,predicate,expected,kind,premises} of theory.goals) {
        solver.push();
        solver.fromString(op('assert',predicate));
        let status = await solver.check(), next;
        if (status === 'unknown') {
          ({ status, next } = await again(prelude,predicate));
          if (next) console.log('Z3 answered after a fresh start:',theory.id,'/',name);
        }
        if (status !== expected) {
          const reason = status === 'unknown' ? solver.reasonUnknown()
            : status === 'sat' ? (counterexample?'Countermodel found':(next??solver).model().toString()) : 'The requested witness is unreachable.';
          const error = new Error(theory.id + ' / ' + name + '\nExpected ' + expected + ', got ' + status + '\n' + reason);
          Object.assign(error,{ id:theory.id, nameOfGoal:name, expected, status, reason });
          throw error;
        }
        let witness;
        if (['defect','boundary'].includes(kind)) {
          const model=(next??solver).model();
          const inputs=theory.lines.filter(l=>l.startsWith('(declare-const ')).map(l=>l.split(' ')[1]);
          witness=Object.fromEntries(model.decls().filter(d=>inputs.includes(d.name())).map(d=>
            [d.name(),model.get(d).toString()]).sort(([a],[b])=>a<b?-1:a>b?1:0));
        }
        results.push({ name, status, kind, ...(premises ? {premises} : {}), ...(witness ? {witness} : {}) });
        solver.pop();
        next?.release();
      }
    } finally {
      solver.release();
    }
    return { id: theory.id, title: theory.title, results };
  }
  return { check, version: getFullVersion(), close: () => em.PThread.terminateAllThreads() };
}
