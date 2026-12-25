// The flight module's closed vector algebra, configured frames and its exported call boundaries.
import assert from 'node:assert/strict';
import { ts, all, fn, local } from './source.mjs';
import { roomNames } from '../proofs/routes.mjs';

export const flightFile='src/flight/camera.ts',framesFile='src/flight/frames.json';
export const flightNames=['portal','zenith'];
const v=(node,key)=>local(node,key).initializer;
const object=n=>n.body.statements.at(-1).expression;
const vectors=new Set(['scale','unit','add','cross','turn','hatch']);
export function frameInputs(source){
  const config=JSON.parse(source.read(framesFile));
  const valid=vector=>assert(Array.isArray(vector)&&vector.length===3&&vector.every(Number.isFinite));
  assert.deepEqual(Object.keys(config.modules).sort(),roomNames.slice().sort());
  for(const name of flightNames){
    const f=config[name];
    for(const key of ['eye','right','up','sun','earth'])valid(f[key]);
    assert(f.lens>0&&f.crop>0&&Number.isFinite(f.shift));
  }
  assert(Number.isFinite(config.hatch));
  Object.values(config.modules).forEach(valid);
  return config;
}

export function vectorShapes(source,tree){
  frameInputs(source);
  const widths=new Map(),sites=new Map(),inputs=[];
  const routines=[...['length','scale','unit','add','cross','dot'].map(key=>[key,v(tree,key)]),
    ...['turn','matrix','shadow','hatch','camera','project'].map(key=>[key,fn(tree,key)])];
  for(const [name,f] of routines){
    const args=f.parameters.map((p,i)=>p.type?.getText()==='V'?i:-1).filter(i=>i>=0);
    widths.set(name,{args,node:f});
  }
  const fixedArray=n=>{
    assert(ts.isArrayLiteralExpression(n)&&n.elements.every(x=>!ts.isOmittedExpression(x)&&!ts.isSpreadElement(x)),n.getText());
    return n.elements.length;
  };
  assert.equal(fixedArray(v(tree,'origin')),3);
  for(const name of ['scale','add']){
    const n=widths.get(name).node;
    assert.equal(n.body.expression.getText(),'a.map');
    assert.equal(n.parameters[0].type.getText(),'V');
    if(name==='add'){
      const cb=n.body.arguments[0];
      assert.equal(cb.parameters[1].name.text,'i');
      assert.equal(n.parameters[1].type.getText(),'V');
    }
  }
  assert.equal(fixedArray(widths.get('cross').node.body),3);
  for(const key of ['turn','hatch'])assert.equal(fixedArray(object(widths.get(key).node)),3);
  assert.equal(v(tree,'unit').body.expression.getText(),'scale');
  assert.equal(fixedArray(object(widths.get('matrix').node).arguments[0]),16);
  assert.equal(fn(tree,'hatch').body.statements[0].getText(),'const [x, y, z] = modules[room];');
  const bindings=new Map();
  function vector(n){
    if(ts.isArrayLiteralExpression(n)){assert.equal(fixedArray(n),3);return;}
    if(ts.isPropertyAccessExpression(n)){assert(/^frame\.(eye|up|right|sun)$/.test(n.getText()));return;}
    if(ts.isCallExpression(n)){
      if(n.expression.getText()==='a.map')return;
      assert(vectors.has(n.expression.getText()),'An unexpected vector producer '+n.getText());
      return;
    }
    assert(ts.isIdentifier(n));
    if(n.text==='origin')return;
    let def;
    for(let p=n.parent;p;p=p.parent){
      if(ts.isFunctionLike(p)){
        const param=p.parameters.find(arg=>arg.name.getText()===n.text);
        if(param){assert.equal(param.type?.getText(),'V');return;}
      }else if(ts.isBlock(p)){
        for(const stmt of p.statements){
          if(!ts.isVariableStatement(stmt))continue;
          def=stmt.declarationList.declarations.find(d=>d.name.getText()===n.text&&d.end<n.getStart());
          if(def)break;
        }
        if(def)break;
      }
    }
    assert(def,'Unresolved vector '+n.getText());
    assert(def.parent.flags&ts.NodeFlags.Const);
    if(!bindings.has(def)){bindings.set(def,true);vector(def.initializer);}
  }
  for(const node of all(tree,ts.isCallExpression)){
    const name=node.expression.getText(),target=widths.get(name);
    if(!target)continue;
    for(const i of target.args){
      const arg=node.arguments[i]??target.node.parameters[i].initializer;
      assert(arg);
      vector(arg);inputs.push({name,i});
    }
  }
  for(const [,f] of routines){
    for(const p of f.parameters)if(p.type?.getText()==='V'&&p.initializer)vector(p.initializer);
  }
  for(const n of all(tree,ts.isElementAccessExpression)){
    if(n.expression.getText()==='modules')continue;
    const inside=ts.findAncestor(n,node=>routines.some(([,f])=>f===node));
    assert(inside);
    const p=inside.parameters.find(p=>p.type?.getText()==='V'&&p.name.getText()===n.expression.getText());
    assert(p);
    const arg=n.argumentExpression;
    let bounds;
    if(ts.isNumericLiteral(arg))bounds=[Number(arg.text),Number(arg.text)];
    else{
      assert.equal(inside,v(tree,'add'));assert.equal(arg.getText(),'i');
      assert.equal(ts.findAncestor(n,ts.isFunctionLike),inside.body.arguments[0]);
      bounds=[0,2];
    }
    sites.set(n,{basis:'vector',origin:[p.getStart(),p.end],rule:['fixed',3,...bounds]});
  }
  assert.equal(sites.size,36);
  return {sites,inputs};
}
