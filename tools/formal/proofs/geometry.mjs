// Geometry selection, versioned resource names and shadow settings.
import assert from 'node:assert/strict';
import { fn, local, ts } from '../lib/source.mjs';
import { predicate, lower, flag, num } from '../lib/translate.mjs';
import { Theory, op, and, or, not, eq, ne, implies, ite, between } from '../lib/logic.mjs';
import { effectValue } from '../lib/control.mjs';
import { modelFile } from './ownership.mjs';

const cat = (...terms) => op('str.++',...terms);
const quote = v => { assert(/^[./?a-z=_]*$/.test(v)); return '"'+v+'"'; };

function textTerm(expr,env) {
  const key = expr.getText();
  if (Object.hasOwn(env,key)) return env[key];
  if (ts.isStringLiteral(expr)) return quote(expr.text);
  if (ts.isTemplateExpression(expr)) return cat(quote(expr.head.text),
    ...expr.templateSpans.flatMap(s=>[textTerm(s.expression,env),quote(s.literal.text)]));
  if (ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.PlusToken)
    return cat(textTerm(expr.left,env),textTerm(expr.right,env));
  throw Error('Unexpected geometry string '+key);
}

export function geometry(source) {
  const tree=source.tree(modelFile);
  const compact=fn(tree,'compact'), detail=fn(tree,'roomDetail');
  const t=new Theory('geometry','Mobile geometry, versioned GLB paths and shadows','QF_SLIA');
  const quality=t.int('quality'), memory=t.int('memoryClass'), net=t.int('network');
  const override=t.bool('hasOverride'), pin=t.bool('overrideTruthy'), software=t.bool('software');
  const phone=t.bool('handheld'), save=t.bool('saveData'), mobile=t.bool('hasMobileModel'), packed=t.bool('hasGzip'), api=t.bool('canUnzip');
  t.assume(between(quality,1,4),between(memory,0,3),between(net,0,2));
  const [read,guard,hints,limit,slow,ret]=compact.body.statements;
  assert.equal(compact.body.statements.length,6);
  assert.equal(read.getText(),"const pin = parseFloat(params().get('compact') ?? '');");
  assert.equal(hints.getText(),'const quality = getTextureQuality(), { handheld, deviceMemory, connection } = streamHints();');
  assert(!guard.elseStatement && ts.isReturnStatement(guard.thenStatement) && ts.isReturnStatement(ret));
  const env={
    pin:flag(pin),'Number.isNaN(pin)':flag(not(override)),quality:num(quality),"'economy'":num(2),"'ultra'":num(4),
    handheld:flag(phone),software:flag(software),'connection?.saveData':flag(save),deviceMemory:num(memory),
    'connection?.effectiveType':num(net),"'2g'":num(1),"'slow-2g'":num(2),
  };
  for (const stmt of [limit,slow]) {
    const [d]=stmt.declarationList.declarations;
    assert.equal(stmt.declarationList.declarations.length,1);
    env[d.name.getText()]=flag(t.bool(d.name.getText(),predicate(d.initializer,env)));
  }
  const compactResult=t.bool('compact',ite(predicate(guard.expression,env),
    predicate(guard.thenStatement.expression,env),predicate(ret.expression,env)));
  t.prove('A numeric compact override is followed in either direction',implies(override,eq(compactResult,pin)));
  const forced=or(between(memory,1,2),eq(quality,2));
  t.prove('Without an override, low memory and economy force compact geometry',
    implies(and(not(override),forced),compactResult));
  t.prove('All remaining geometry decisions follow the software, handheld, network and quality inputs',
    implies(and(not(override),not(forced)),eq(compactResult,and(ne(quality,4),or(phone,software,save,ne(net,0))))));
  const string=(name,value)=>t.declare(name,'String',value);
  const base=string('base'), special=string('modelVersion'), common=string('sceneVersion');
  const explicit=t.bool('truthyModelVersion'), general=t.bool('truthySceneVersion');
  const model=local(detail,'model').initializer, zip=local(detail,'gzip').initializer;
  assert.equal(detail.body.statements.length,5);
  assert.equal(detail.body.statements[1].declarationList.declarations.length,2);
  assert(ts.isConditionalExpression(model)&&ts.isConditionalExpression(zip));
  const useMobile=predicate(model.condition,{'info.mobile_model':flag(mobile),'compact(software)':flag(compactResult)});
  const variant=string('variant',ite(useMobile,textTerm(model.whenTrue,{}),textTerm(model.whenFalse,{})));
  const file=string('file',textTerm(local(detail,'file').initializer,{base,model:variant}));
  const versionExpr=local(detail,'version').initializer;
  assert.equal(versionExpr.templateSpans.length,1);
  const code=versionExpr.templateSpans[0].expression;
  const orValue = n => {
    if (ts.isBinaryExpression(n)) {
      assert.equal(n.operatorToken.kind,ts.SyntaxKind.BarBarToken);
      const [ok,value]=orValue(n.left), [otherwise,alt]=orValue(n.right);
      return [or(ok,otherwise),ite(ok,value,alt)];
    }
    const leaf={'info.model_v':[explicit,special],'info.v':[general,common],'0':['false','"0"']}[n.getText()];
    assert(leaf);return leaf;
  };
  const version=string('version',textTerm(versionExpr,{[code.getText()]:orValue(code)[1]}));
  const compress=predicate(zip.condition,{'info.model_gzip':flag(packed),"typeof DecompressionStream === 'function'":flag(api)});
  assert.equal(zip.whenFalse.getText(),'null');
  const gzip=string('gzip',ite(compress,textTerm(zip.whenTrue,{file,version}),'""'));
  const shadow=lower(local(detail,'shadowSize').initializer,{software:flag(software),'getTextureQuality()':num(quality),"'ultra'":num(4)});
  const retObj=detail.body.statements.at(-1).expression;
  assert.deepEqual(retObj.properties.map(p=>p.name.getText()),['url','gzip','shadowSize']);
  assert.equal(effectValue(retObj,'gzip').getText(),'gzip');
  assert.equal(effectValue(retObj,'shadowSize').getText(),'shadowSize');
  const url=string('url',textTerm(effectValue(retObj,'url'),{file,version}));
  const name=ite(and(mobile,compactResult),'"/mobile.glb"','"/room.glb"');
  const expectedVersion=cat('"?v="',ite(explicit,special,ite(general,common,'"0"')));
  t.prove('Only an available compact model can select the mobile path',eq(file,cat(base,name)));
  t.prove('The model version takes precedence over the scene version and then zero',eq(version,expectedVersion));
  t.prove('The regular model URL retains the base, geometry name and version',eq(url,cat(base,name,expectedVersion)));
  t.prove('The compressed URL requires both support flags and shares the exact version and geometry',
    eq(gzip,ite(and(packed,api),cat(base,name,'".gz"',expectedVersion),'""')));
  t.prove('Software mode reduces shadows unless Ultra was selected',eq(shadow.code,ite(and(software,ne(quality,4)),1024,2048)));
  t.cover('Mobile compressed models are reachable',and(useMobile,compress));
  t.cover('A compact choice can fall back to a regular GLB with no mobile variant',and(compactResult,not(mobile),not(compress)));
  for (const n of [compact,detail]) source.account(t,n,n.name.text,'body',{notes:'Actual preference, detail and URL expressions. Memory is partitioned by absence or zero, up to 2 GB and above 2 GB. Inputs to formatting are their JS string conversions.'});
  return t;
}
