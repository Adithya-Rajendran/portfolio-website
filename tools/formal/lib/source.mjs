// TypeScript syntax, review boundaries and read-only Arcadia inputs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { Script } from 'node:vm';
import ts from 'typescript';

export { ts };
export const hash = data => createHash('sha256').update(data).digest('hex');

const observers=new WeakMap();
export class Source {
  files = new Map();
  models = new Map();
  assets = new Map();
  trees = new Map();
  bindings = [];
  coverage = [];
  constructor(root, ref, overrides = {}) {
    this.root = resolve(root);
    this.overrides = overrides;
    if (ref) {
      assert.match(ref, /^[a-f0-9]{7,40}$/i, 'Use a Git commit ID for --ref');
      this.ref = this.git('rev-parse', '--verify', ref + '^{commit}').trim();
    }
  }

  git(...args) {
    return execFileSync('git', ['-C', this.root, ...args], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 << 20,
      env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' },
    });
  }

  fork(changed){
    const result=new Source(this.root,null,{...this.overrides,...changed});
    result.ref=this.ref;
    result.cachedInputs=this.files;
    return result;
  }

  preloadAssets(paths){
    if(!this.ref)return;
    const toLoad=paths.filter(p=>!this.assets.has(p)&&!p.endsWith('.yaml'));
    if(!toLoad.length)return;
    for(const p of toLoad)this.assetPath(p);
    const blocks=execFileSync('git',['-C',this.root,'cat-file','--batch'],{
      input:toLoad.map(p=>this.ref+':'+p+'\n').join(''),maxBuffer:96<<20,
      env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0'},
    });
    let offset=0;
    for(const p of toLoad){
      const end=blocks.indexOf(10,offset);
      const fields=blocks.toString('ascii',offset,end).split(' '),size=Number(fields[2]);
      assert.equal(fields[1],'blob',p);assert(Number.isSafeInteger(size)&&size>0);
      offset=end+1;
      this.assets.set(p,blocks.subarray(offset,offset+size));
      offset+=size;assert.equal(blocks[offset++],10);
    }
    assert.equal(offset,blocks.length);
  }

  assetPath(path){
    if(path.startsWith('public/'))return assert.match(path,/^public\/(?:arrival\/(?:cards\/[a-f0-9]+\.jpg|[a-z0-9-]+-preview\.webp)|station\/[a-z0-9-]+\.(?:zip|pdf|glb(?:\.gz)?))$/);
    assert.match(path,/^data\/assets\/(?:images\/[a-f0-9]{40}-[0-9]+x[0-9]+\.(?:png|jpg|webp)|files\/[a-f0-9]{40}\.(?:pdf|yaml))$/);
  }

  asset(path){
    this.assetPath(path);
    if(!this.assets.has(path)){
      const bytes=path.endsWith('.yaml')?Buffer.from(this.read(path)):
        this.ref?execFileSync('git',['-C',this.root,'cat-file','blob',this.ref+':'+path],{
          maxBuffer:64<<20,env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0'},
        }):readFileSync(join(this.root,path));
      this.assets.set(path,bytes);
    }
    return this.assets.get(path);
  }

  model(path){
    assert.match(path,/^assets-src\/[a-z]+\/room\.glb$/);
    if(!this.models.has(path)){
      const data=this.ref?execFileSync('git',['-C',this.root,'cat-file','blob',this.ref+':'+path],{
        maxBuffer:64<<20,env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0'},
      }):readFileSync(join(this.root,path));
      this.models.set(path,data);
    }
    return this.models.get(path);
  }

  read(path) {
    assert.match(path, /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/);
    if (!this.files.has(path)) {
      const data = Object.hasOwn(this.overrides,path)?this.overrides[path]:this.cachedInputs?.get(path)??
        (this.ref ? this.git('show', this.ref + ':' + path) : readFileSync(join(this.root, path), 'utf8'));
      this.files.set(path, data.replace(/\r\n/g, '\n'));
    }
    return this.files.get(path);
  }

  inventory() {
    return Object.fromEntries([...this.files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([path, data]) => [path, hash(data)]));
  }

  tree(path) {
    if (!this.trees.has(path)) this.trees.set(path, parse(path, this.read(path)));
    const file=this.trees.get(path);
    if(this.tracer)observers.set(file,this.tracer);
    return file;
  }

  record(label, nodes, digest = hash(nodes.map(n => n.getText()).join('\n')), method = 'executed') {
    for (const node of nodes) {
      const tree = node.getSourceFile();
      const line = pos => tree.getLineAndCharacterOfPosition(pos).line + 1;
      this.bindings.push({ label, path: tree.fileName, start: line(node.getStart()), end: line(node.end), method, digest });
    }
  }

  account(theory,node,name,scope,details = {}) {
    assert(['body','control','guard','finite','sample','shape'].includes(scope));
    const tree = node.getSourceFile();
    const line = pos => tree.getLineAndCharacterOfPosition(pos).line + 1;
    this.coverage.push({ id:theory.id, path:tree.fileName, name, scope, line:line(node.getStart()),
      end:line(node.end), start:node.getStart(), digest:hash(node.getText()), ...details });
  }

  review(label, nodes, expected, holes = []) {
    const translated = new Set();
    const digest = hash(nodes.map(n => {
      let code = n.getText();
      const cuts = holes.filter(h => h.getSourceFile() === n.getSourceFile() && n.getStart() <= h.getStart() && h.end <= n.end);
      let end = n.end;
      for (const h of cuts.sort((a,b) => b.getStart() - a.getStart())) {
        assert(h.end <= end, 'Syntax holes must be disjoint');
        assert(!translated.has(h),'An expression cannot be translated twice in one review');
        translated.add(h);
        code = code.slice(0, h.getStart() - n.getStart()) + '__CHECKED_EXPRESSION__' + code.slice(h.end - n.getStart());
        end = h.getStart();
      }
      return code;
    }).join('\n'));
    assert.equal(translated.size,holes.length,'Missing subexpression in ' + label);
    this.record(label,nodes,digest,'reviewed');
    assert.equal(digest, expected, label + ' changed outside the translated expressions. Review its effects before updating the proof.');
  }
}

export function parse(path, source) {
  const kind=path.endsWith('.tsx')?ts.ScriptKind.TSX:path.endsWith('.jsx')?ts.ScriptKind.JSX:ts.ScriptKind.TS;
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
  assert.equal(tree.parseDiagnostics.length, 0, 'Invalid TypeScript in ' + path + ' ' +
    tree.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'));
  return tree;
}

export function all(node, predicate) {
  const found = [];
  function walk(n) {
    if (predicate(n)) found.push(n);
    ts.forEachChild(n, walk);
  }
  walk(node);
  return found;
}

export function one(node, predicate, label) {
  const found = all(node, predicate);
  assert.equal(found.length, 1, 'Expected one ' + label + ' in ' + node.getSourceFile().fileName);
  return found[0];
}

export const fn = (node, name) => one(node, n => ts.isFunctionDeclaration(n) && n.name?.text === name, 'function ' + name);
export const local = (node, name) => one(node, n => ts.isVariableDeclaration(n) && n.name.getText() === name, 'variable ' + name);
export const method = (node, name) => one(node, n => (ts.isGetAccessor(n) || ts.isMethodDeclaration(n))
  && n.name.getText() === name, 'method ' + name);
export const call = (node, name) => one(node, n => ts.isCallExpression(n) && n.expression.getText() === name, 'call ' + name);
export const parentIf = node => {
  const guard = ts.findAncestor(node, ts.isIfStatement);
  assert(guard, 'Expected a guarded statement at ' + node.getText());
  return guard.expression;
};

export function fragment(nodes, exports, globals = {}, preface = '', moduleKind = ts.ModuleKind.None) {
  let probe;
  const code=nodes.map(n=>{
    const trace=observers.get(n.getSourceFile?.());
    if(trace){
      assert(!probe||probe===trace);
      probe=trace;
    }
    const text=trace?trace.instrument(n):n.getText();
    return text.replace(/^export\s+/,'');
  }).join('\n');
  const result = ts.transpileModule(preface + '\n' + code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: moduleKind },
    reportDiagnostics: true,
  });
  assert.equal(result.diagnostics.length, 0, 'Cannot compile the selected source');
  const script = new Script('"use strict";\n' + result.outputText + '\n;({' + exports.join(',') + '})');
  return script.runInNewContext({ ...globals, ...probe?.globals }, { timeout: 2000, contextCodeGeneration: { strings: false, wasm: false } });
}
