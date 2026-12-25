// Lexical initialization certificates for same-frame references and dominated closure creation.
import assert from 'node:assert/strict';
import { ts, hash } from '../lib/source.mjs';
import { Theory, and, or, not, eq, implies, op, between, ite } from '../lib/logic.mjs';
import { lexicalProgram } from './isolation.mjs';
import { imports } from './imports.mjs';
import { callbackContracts, activationRules } from '../lib/activation.mjs';

const runtime=n=>!ts.isPartOfTypeNode(n)&&!ts.findAncestor(n,ts.isTypeQueryNode);
const below=(anchor,where)=>where.pos<=anchor.pos&&anchor.end<=where.end;
const indexOf=(seq,anchor)=>seq.findIndex(n=>below(anchor,n));
const bound=n=>ts.isVariableDeclaration(n)||ts.isParameter(n);
const textKey=(node,site)=>site.getLineAndCharacterOfPosition(node.getStart());
function valueSymbol(identifier,checker){
  const parent=identifier.parent;
  if(ts.isPropertyAccessExpression(parent)&&parent.name===identifier)return;
  const shorthand=ts.isShorthandPropertyAssignment(parent)&&parent.name===identifier;
  return shorthand?checker.getShorthandAssignmentValueSymbol(parent):checker.getSymbolAtLocation(identifier);
}
function declaration(identifier,symbol,ids){
  const name=symbol?.valueDeclaration;
  if(!name||name.getSourceFile()!==identifier.getSourceFile()||name.name===identifier)return;
  let base=name;
  while(ts.isBindingElement(base))base=base.parent.parent;
  if(!bound(base)||(ts.isParameter(base)&&!ids.has(base.parent)))return;
  assert(ts.isIdentifier(name.name)&&name.name.text===identifier.text,'Binding identity mismatch at '+identifier.getText());
  return {name:name.name,base};
}
function anchorForUse(node,frame,ids){
  let anchor=node,gate;
  for(let p=node.parent;p!==frame;p=p.parent){
    assert(p,'Unexpected reference '+node.getSourceFile().fileName+' '+node.parent.getText().slice(0,70)+' in '+frame.getText().slice(0,40));
    if(ids.has(p)){
      anchor=ts.isFunctionDeclaration(p)?p.parent:p;
      gate=ts.isFunctionDeclaration(p)||ts.isArrowFunction(p)||ts.isFunctionExpression(p)||ts.isMethodDeclaration(p)?p:undefined;
    }else if(ts.isClassDeclaration(p)||ts.isClassExpression(p)){anchor=p;gate=undefined;}
  }
  return {anchor,gate};
}
function ordered(base,anchor){
  if(ts.isParameter(base)){
    const frame=base.parent,params=frame.parameters,decl=params.indexOf(base);
    assert(decl>=0);
    if(below(anchor,frame.body))return ['parameter-body',decl,params.length];
    const use=indexOf(params,anchor);
    assert(use>=0,'Parameter use outside of its frame');
    return ['parameter-default',decl,use];
  }
  if(ts.isCatchClause(base.parent)){
    return ['catch',0,Number(below(anchor,base.parent.block))];
  }
  const list=base.parent;
  assert(ts.isVariableDeclarationList(list)&&(list.flags&ts.NodeFlags.BlockScoped),'Unsupported non-lexical declaration');
  const container=list.parent;
  const own=indexOf(list.declarations,anchor);
  if(own>=0)return ['declarator',list.declarations.indexOf(base),own];
  if(ts.isForOfStatement(container)||ts.isForInStatement(container)){
    return ['iteration',0,Number(below(anchor,container.statement))];
  }
  if(ts.isForStatement(container)){
    const later=[container.condition,container.incrementor,container.statement].filter(Boolean);
    return ['for-initializer',0,Number(indexOf(later,anchor)>=0)];
  }
  assert(ts.isVariableStatement(container),'Unsupported declaration context');
  const scope=container.parent;
  assert(ts.isBlock(scope)||ts.isSourceFile(scope),'Case or module scope requires a separate sequencing proof');
  const slot=scope.statements.indexOf(container);
  assert(slot>=0);
  return ['statement',slot,indexOf(scope.statements,anchor)];
}

function storedAs(node){
  if(ts.isFunctionDeclaration(node))return node;
  let p=node;
  if(ts.isConditionalExpression(p.parent)&&p.parent.condition!==p)p=p.parent;
  if(ts.isPropertyAssignment(p.parent)&&p.parent.initializer===p)p=p.parent;
  if((ts.isPropertyAssignment(p)||ts.isShorthandPropertyAssignment(p)||ts.isMethodDeclaration(p))&&ts.isObjectLiteralExpression(p.parent))p=p.parent;
  const d=p.parent;
  return ts.isVariableDeclaration(d)&&d.initializer===p&&ts.isVariableDeclarationList(d.parent)&&
    (d.parent.flags&ts.NodeFlags.Const)&&ts.isIdentifier(d.name)?d:null;
}

function traceCaptures(tree,ids,checker,uses,exported,open,rules){
  const graph=new Map();
  const solve=(gate,name,base,origin)=>{
    if(!gate||!ts.isExternalModule(tree))return null;
    const key=name.getStart()+'@'+ids.get(gate);
    if(graph.has(key))return graph.get(key);
    const decl=storedAs(gate);
    if(!decl)return null;
    if(!decl.name||!ts.isIdentifier(decl.name))return null;
    if(!ts.isBlock(decl.parent)&&!ts.isSourceFile(decl.parent)&&decl===gate)return null;
    const symbol=checker.getSymbolAtLocation(decl.name);
    if(!symbol||symbol.declarations?.length!==1)return null;
    const moduleLevel=ts.isSourceFile(ts.isFunctionDeclaration(decl)?decl.parent:decl.parent.parent.parent);
    const publicAPI=moduleLevel&&(exported.has(decl.name.text)||
       (ts.getCombinedModifierFlags(decl)&(ts.ModifierFlags.Export|ts.ModifierFlags.Default)));
    const references=uses.get(symbol)??[];
    if(!references.length&&!publicAPI)return null;
    const node={gate:ids.get(gate),base:name.getStart(),list:[],blocked:false,hasRoot:false};
    graph.set(key,node);
    if(publicAPI){
      assert.equal(origin,tree);
      const [,init]=ordered(base,tree);
      node.list.push({site:decl.name,rule:'module-completion',init,use:tree.statements.length,through:null});
      node.hasRoot=true;
    }
    for(const ref of references){
      let site=rules.later.get(ref)??ref;
      let {anchor,gate:caller}=anchorForUse(site,origin,ids);
      let [rule,init,use]=ordered(base,anchor);
      if(throughObject(site,base)){rule='stored-member';init=0;use=1;}
      if(init>=use){
        const delay=rules.delayed(base,caller,site);
        if(typeof delay==='string'){rule=delay;init=0;use=1;}
        else if(delay){
          site=delay;
          ({anchor,gate:caller}=anchorForUse(site,origin,ids));
          [rule,init,use]=ordered(base,anchor);
        }
      }
      const through=use<=init?solve(caller,name,base,origin):null;
      if(init<use)node.hasRoot=true;
      else if(!through)node.blocked=true;
      node.list.push({site,init,use,rule,through});
    }
    return node;
  };
  for(const r of open){
    const delay=rules.delayed(r.base,r.gate,null);
    if(typeof delay==='string'){
      Object.assign(r.item,{type:'closure',rule:delay,init:0,use:1});continue;
    }
    if(delay){
      const {anchor,gate}=anchorForUse(delay,r.origin,ids);
      const [rule,init,use]=ordered(r.base,anchor);
      if(init<use){
        Object.assign(r.item,{rule,init,use,type:'closure'});continue;
      }
      r.gate=gate;
    }
    r.node=solve(r.gate,r.name,r.base,r.origin);
  }
  function close(update){
    let changed=true;
    while(changed){
      changed=false;
      for(const n of graph.values())if(update(n))changed=true;
    }
  }
  close(n=>{
    if(n.hasRoot||!n.list.some(e=>e.through?.hasRoot))return false;
    n.hasRoot=true;return true;
  });
  close(n=>{
    if(n.blocked||(n.hasRoot&&!n.list.some(e=>e.through?.blocked)))return false;
    n.blocked=true;return true;
  });
  const extra=[],visited=new Set();
  function register(node,binding){
    if(visited.has(node))return;
    visited.add(node);assert(node.hasRoot&&!node.blocked);
    for(const {site,init,use,rule,through} of node.list){
      assert(init<use||through);
      extra.push({...binding,id:node.gate,label:site.text,ref:site.getStart(),line:textKey(site,tree).line+1,
        rule,init,use,type:'exposure',write:false,immutable:false,via:through?.gate??0});
      if(through)register(through,binding);
    }
  }
  for(const {item,node} of open)if(node&&!node.blocked){
    item.type='deferred';item.via=node.gate;
    register(node,item);
  }
  return extra;
}
function throughObject(site,base){
  const p=site.parent;
  return (ts.isShorthandPropertyAssignment(p)||ts.isPropertyAssignment(p)&&p.initializer===site)&&
    ts.isObjectLiteralExpression(p.parent)&&p.parent===base.initializer&&ts.isIdentifier(base.name);
}
function records(source){
  const {inventory,checker,ids,allBodies,files}=lexicalProgram(source);
  const contracts=callbackContracts(files);
  const rows=[],edges=[],probes=[],summary=Array.from({length:allBodies.length+1},()=>({direct:0,closure:0,deferred:0,open:0,writes:0}));
  const frame=n=>ts.findAncestor(n,p=>ids.has(p));
  let declarations=0;
  for(const [,,tree] of inventory){
    const uses=new Map(),exported=new Set(),open=[];
    function walk(n){
      assert(!ts.isWithStatement(n),'Dynamic lexical scope requires review');
      if(ts.isVariableDeclarationList(n))assert(n.flags&ts.NodeFlags.BlockScoped,'A var declaration requires separate initialization rules');
      if(ts.isVariableDeclaration(n)||ts.isParameter(n)&&ids.has(n.parent))declarations++;
      if(ts.isExportSpecifier(n))exported.add((n.propertyName??n.name).text);
      if(ts.isIdentifier(n)&&runtime(n)){
        const symbol=valueSymbol(n,checker);
        if(symbol&&symbol.valueDeclaration?.name!==n){
          if(!uses.has(symbol))uses.set(symbol,[]);
          uses.get(symbol).push(n);
        }
        const binding=declaration(n,symbol,ids);
        if(binding){
          const {name,base}=binding;
          const owner=frame(n),origin=frame(base);
          const {anchor,gate}=anchorForUse(n,origin,ids);
          const [rule,init,use]=ordered(base,anchor);
          const write=!!ts.isWriteAccess(n);
          const immutable=ts.isVariableDeclarationList(base.parent)&&!!(base.parent.flags&ts.NodeFlags.Const);
          const type=anchor===n?'direct':init<use?'closure':'open';
          const id=ids.get(owner),parent=ids.get(origin);
          assert(Number.isInteger(id)&&Number.isInteger(parent));
          const loc=textKey(n,tree),def=textKey(name,tree);
          const item={id,parent,ref:n.getStart(),decl:name.getStart(),label:n.text,rule,init,use,type,write,immutable,
            line:loc.line+1,bindingLine:def.line+1,via:0};
          assert(!/[\n\r\t]/.test(item.label));
          rows.push(item);
          if(type==='open')open.push({item,name,base,origin,gate});
        }
      }
      ts.forEachChild(n,walk);
    }
    walk(tree);
    const activations=activationRules(tree,checker,uses,contracts);
    for(const {site,base,origin} of activations.stationReferences()){
      const {anchor,gate}=anchorForUse(site,origin,ids);
      const [rule,init,use]=ordered(base,anchor);
      assert(init>=use);
      const item={id:ids.get(frame(site)),parent:ids.get(origin),ref:site.getStart(),decl:base.name.getStart(),label:site.text,rule,init,use,
        type:'open',write:false,immutable:false,line:textKey(site,tree).line+1,bindingLine:textKey(base.name,tree).line+1,via:0};
      probes.push(item);open.push({item,name:base.name,base,origin,gate});
    }
    edges.push(...traceCaptures(tree,ids,checker,uses,exported,open,activations));
  }
  assert(probes.length>0&&probes.every(r=>r.type==='deferred'),'Station host callbacks may escape during construction');
  for(const p of probes)p.type='station-barrier';
  for(const {id,type,write} of rows){
    summary[id][type]++;summary[id].writes+=Number(write);
  }
  const columns=['id','parent','ref','decl','label','rule','init','use','type','write','immutable','line','bindingLine','via'];
  const tsv=[columns.join('\t'),...[...rows,...probes,...edges].map(item=>columns.map(key=>item[key]).join('\t'))].join('\n')+'\n';
  return {rows,edges,summary,tsv,declarations};
}

function contiguous(values){
  const items=[...new Set(values)].sort((a,b)=>a-b);
  const ranges=[];
  for(const n of items){
    const last=ranges.at(-1);
    if(last&&last[1]+1===n)last[1]=n;
    else ranges.push([n,n]);
  }
  return ranges;
}
const literal=n=>n<0?'(- '+(-n)+')':n;
const member=(ranges,n)=>or(...ranges.map(([l,h])=>l===h?eq(n,literal(l)):between(n,literal(l),literal(h))));
const lt=(x,y)=>op('<',x,y),plus=(x,y)=>op('+',x,y);
export function lexical(source){
  const graph=imports(source);
  assert(graph.facts.modules.every(m=>m.edges.every(id=>graph.facts.modules[id].rank<m.rank)),'The lexical proof requires an acyclic static source graph');
  const t=new Theory('lexical','Lexical references before initialization and const reassignment');
  const {rows,edges,summary,tsv,declarations}=records(source);
  const {inventory,allBodies}=lexicalProgram(source);
  const declaration=t.int('initializationSlot'),next=t.int('currentSlot'),access=t.int('accessSlot');
  const ready=t.bool('initialized'),complete=t.bool('completedNormally');
  t.assume(op('>=',declaration,0),op('>=',next,0));
  const invariant=eq(ready,lt(declaration,next));
  const after=or(ready,eq(next,declaration)),step=ite(complete,plus(next,1),next);
  t.prove('On entry all the bindings tracked in this sequential scope start uninitialized',
    implies(eq(next,0),not(lt(declaration,next))));
  t.prove('One completed slot initializes its own binding and preserves the initialized-prefix invariant',
    implies(invariant,eq(ite(complete,after,ready),lt(declaration,step))));
  t.prove('Stopping before a slot completes cannot enable a later access',
    implies(and(invariant,not(complete),not(ready)),and(eq(step,next),not(lt(declaration,step)))));
  t.prove('A new loop iteration with a fresh binding has the same empty initial prefix',
    implies(eq(declaration,0),and(not(lt(declaration,0)),lt(declaration,1))));
  const rules={},gap=op('-',access,declaration);
  const covered=[...rows.filter(r=>r.type==='direct'||r.type==='closure'),...edges.filter(e=>!e.via)];
  for(const rule of ['statement','declarator','parameter-body','parameter-default','iteration','for-initializer','catch','module-completion','stored-member',
    'frame-registration','store-registration','view-registration','timer-return','timer-then-subscribe','station-return']){
    const matching=covered.filter(r=>r.rule===rule);
    if(!matching.length)continue;
    const distances=contiguous(matching.map(r=>r.use-r.init));
    const belongs=member(distances,gap);
    t.prove('All covered '+rule+' uses are initialized when their execution slot is reached',
      implies(and(belongs,eq(next,access),invariant),ready));
    rules[rule]={uses:matching.length,distances};
  }
  const predecessor=t.bool('viaEarlierExposure'),earlierReady=t.bool('readyAtEarlierExposure');
  const root=and(eq(next,access),invariant,member(contiguous(covered.map(r=>r.use-r.init)),gap));
  const valid=ite(predecessor,earlierReady,root);
  t.prove('At a covered first exposure of a callable the captured binding is already initialized',
    implies(and(valid,not(predecessor)),ready));
  const age=t.int('earlierPrefix'),now=t.int('invocationPrefix');
  t.prove('An indirect exposure or invocation cannot undo initialization in the same captured environment',
    implies(and(valid,predecessor,eq(earlierReady,lt(declaration,age)),op('>=',now,age)),lt(declaration,now)));
  const constBit=t.bool('bindingIsConst'),writeBit=t.bool('isWrite');
  const kinds=[...new Set(rows.map(row=>2*Number(row.immutable)+Number(row.write)))].sort();
  const kind=plus(ite(constBit,2,0),ite(writeBit,1,0));
  t.prove('No resolved lexical write in the reference inventory reassigns a const binding',
    implies(or(...kinds.map(k=>eq(k,kind))),not(and(constBit,writeBit))));
  const typed=k=>rows.filter(row=>row.type===k).length;
  const held=t.int('captureDisposition');
  const categories=['direct','closure','deferred','open'].map((name,i)=>typed(name)?eq(held,i):'false');
  t.prove('Every captured reference has a closure-creation or deferred-exposure certificate',
    implies(and(or(...categories),not(eq(held,0))),between(held,1,2)));
  const has=i=>summary[i+1].direct+summary[i+1].closure+summary[i+1].deferred>0;
  const any=allBodies.filter((n,i)=>!ts.isSourceFile(n)&&has(i)).length;
  const all=allBodies.filter((n,i)=>!ts.isSourceFile(n)&&summary[i+1].open===0&&has(i)).length;
  const facts={files:inventory.length,bodies:allBodies.length-inventory.length,declarations,references:rows.length,
    direct:typed('direct'),closure:typed('closure'),deferred:typed('deferred'),open:typed('open'),exposures:edges.length,rules,kinds,
    writes:rows.filter(r=>r.write).length,withEvidence:any,closed:all,sha256:hash(tsv)};
  source.lexicalEvidence={summary,tsv,facts};
  return t;
}
