// Screen ratio limits, supersampling, adaptive scales and reflection interpolation.
import assert from 'node:assert/strict';
import { ts, fn, one, local, fragment } from '../lib/source.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { Theory, and, or, eq, not, op, between, implies, ite } from '../lib/logic.mjs';
import { effectValue } from '../lib/control.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { roomNames } from './routes.mjs';
import { policyFile } from './streaming.mjs';

export const resolutionFile='src/engine/resolution.ts';
const zero='0.0',oneR='1.0',le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b);
const sub=(a,b)=>op('-',a,b),mul=(a,b)=>op('*',a,b),plus=(a,b)=>op('+',a,b);
const min=(a,b)=>ite(lt(a,b),a,b);
const start=(node,name)=>local(node,name).initializer;
function output(node,n){
  assert.equal(node.body.statements.length,n);
  const last=node.body.statements.at(-1);assert(ts.isReturnStatement(last));return last.expression;
}

function controls(source,tree){
  const t=new Theory('render-controls','Render mode selection and quality cache keys');
  const automatic=fn(tree,'automaticResolution'),manual=one(automatic,ts.isArrowFunction,'override test');
  const ret=output(automatic,1);
  assert.equal(ret.getText(),"!['tier', 'msaa', 'scale', 'fx', 'dpr'].some((key) => query.has(key))");
  const keys=['tier','msaa','scale','fx','dpr'],bits=keys.map(key=>t.bool(key));
  const test=bits.map(key=>predicate(manual.body,{'query.has(key)':flag(key)}));
  const on=not(or(...test));
  t.prove('An explicit tier, MSAA, scale, FX or DPR setting disables automatic resolution',eq(on,and(...bits.map(not))));
  const mode=fn(tree,'modeKey'),keyExpr=output(mode,1);
  assert.equal(keyExpr.getText(),"quality === 'auto' ? room : room + ':' + quality");
  const type=one(source.tree(policyFile),n=>ts.isTypeAliasDeclaration(n)&&n.name.text==='TextureQuality','texture quality');
  const quality=type.type.types.map(n=>n.literal.text);
  assert.deepEqual(quality,['auto','economy','balanced','ultra']);
  const software=fn(tree,'softwareRenderer'),ext=t.bool('debugInfo'),match=t.bool('softwarePattern');
  const f=recordedFlow(t,source,software,'softwareRenderer',{ext:flag(ext)},[
    ['extension',"const ext = gl.getExtension('WEBGL_debug_renderer_info');"],['no','false'],
    ['parameter','const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));'],
    ['test','/swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver/i.test(renderer)'],
  ],'The GL extension and parameter calls return normally. The regex is checked for its source shape and treated as an observed Boolean result.');
  t.prove('The renderer parameter is never read without the debug extension',
    and(f.result.ret,eq(f.did('no'),not(ext)),eq(f.did('parameter'),ext),eq(f.did('test'),ext),
      eq(and(f.did('test'),match),and(ext,match))));
  const api=fragment([automatic,mode,software],['automaticResolution','modeKey','softwareRenderer']);
  let combinations=0;
  for(let mask=0;mask<32;mask++){
    const query=new URLSearchParams('view=3d');
    keys.forEach((key,i)=>{if(mask&(1<<i))query.set(key,'');});
    assert.equal(api.automaticResolution(query),mask===0);combinations++;
  }
  const actual=roomNames.flatMap(name=>quality.map(q=>api.modeKey(name,q)));
  const index=new Map(actual.map((name,i)=>[name,i+1]));
  const cases=actual.map(name=>index.get(name));
  const code=t.int('roomAndQuality');t.assume(between(code,1,actual.length));
  const found=cases.reduceRight((prev,v,i)=>ite(eq(code,i+1),v,prev),0);
  t.prove('The 24 room and quality combinations have unique mode keys',eq(code,found));
  for(const room of roomNames)assert.equal(api.modeKey(room,'auto'),room);
  const values=['Google SwiftShader','LLVMPipe','softpipe','SOFTWARE RASTERIZER','Basic Render Driver','Hardware'];
  for(const label of values)for(const available of [false,true]){
    const gl={getExtension:()=>available?{}:null,getParameter:()=>{assert(available);return label;}};
    assert.equal(api.softwareRenderer(gl),available&&label!=='Hardware');
  }
  for(const [n,name,scope] of [[automatic,'automaticResolution','body'],[manual,'hasOverride','shape'],[mode,'modeKey','finite']])
    source.account(t,n,name,scope,{notes:'The five override keys have 32 presence patterns. Mode keys are checked over all six configured rooms and the four declared qualities.'});
  t.facts={combinations,modeKeys:actual.length,rendererCases:values.length*2};
  return t;
}

function screen(source,tree){
  const t=new Theory('screen-budget','Screen ratio and sampling limits','QF_LIRA');
  const s=fn(tree,'screenRatio'),m=fn(tree,'samplingLimit');
  const economy=t.int('economy'),mobile=t.bool('mobile'),software=t.bool('software'),stress=t.bool('stressed');
  const dpr=t.real('dpr'),sqrt=t.real('pixelRatio'),hand=t.bool('handheld'),memory=t.real('memory'),timed=t.bool('timed');
  t.assume(between(economy,0,2),lt(zero,dpr),lt(zero,sqrt),le(zero,memory));
  const env={economy:num(economy),"'handheld'":num(2),mobile:flag(mobile),software:flag(software),stressed:flag(stress)};
  const compact=predicate(start(s,'compact'),env);env.compact=flag(compact);
  const cap=t.int('cap',lower(start(s,'cap'),env).code);
  assert.equal(start(s,'ratio').getText(),'Math.sqrt(cap / Math.max(1, width * height))');
  const ratio=t.real('screenRatio',lower(output(s,4),{...env,dpr:real(dpr),ratio:real(sqrt)}).code);
  const handheld=eq(economy,2);
  const budget=ite(software,580000,ite(handheld,720000,ite(or(stress,eq(economy,1)),810000,ite(mobile,1048576,8294400))));
  t.prove('Software rendering takes precedence over the economy, stress and mobile pixel budgets',eq(cap,budget));
  t.prove('The selected pixel ratio is positive and cannot exceed device, pixel-budget or compact limits',
    and(lt(zero,ratio),eq(ratio,min(dpr,min(sqrt,ite(handheld,'1.5','2.0'))))));
  source.account(t,s,'screenRatio','body',{notes:'Positive finite device ratio and observed square root of cap divided by at least one pixel. Budget selection and the final minimum are symbolic.'});
  const extraRoot=t.real('extraRoot'),limitRoot=t.real('budgetRoot'),edge=t.real('edgeRatio');
  t.assume(lt(zero,extraRoot),lt(zero,limitRoot),le(zero,edge));
  const scalar={handheld:flag(hand),timed:flag(timed),memory:real(memory),'memory ?? 0':real(memory),
    'Math.sqrt(12_960_000 / pixels)':real(extraRoot),'Math.sqrt(budget / pixels)':real(limitRoot),
    'edge / Math.max(1, width, height)':real(edge)};
  assert.equal(start(m,'pixels').getText(),'Math.max(1, width * height)');
  const budgetExpr=start(m,'budget'),low=budgetExpr.whenFalse;
  const value=ite(predicate(budgetExpr.condition,scalar),lower(budgetExpr.whenTrue,scalar).code,
    ite(predicate(low.condition,scalar),lower(low.whenTrue,scalar).code,lower(low.whenFalse,scalar).code));
  const extra=t.real('extra',lower(start(m,'extra'),scalar).code);
  const factor=t.real('factor',lower(start(m,'factor'),{...scalar,extra:real(extra)}).code);
  const result=output(m,5);
  assert.equal(result.getText(),'Math.max(1, Math.floor(factor * 1000) / 1000)');
  const thousandths=t.int('thousandths'),raw=op('to_real',thousandths);
  t.assume(le(raw,mul(factor,'1000.0')),lt(mul(factor,'1000.0'),plus(raw,oneR)));
  const rounded=lower(result,{'Math.floor(factor * 1000)':real(raw)}).code;
  const small=and(lt(zero,memory),le(memory,'4.0')),boost=and(timed,not(hand),le('8.0',memory));
  t.prove('Handheld sampling gets the smaller budget. Only known low memory selects the middle desktop budget',
    eq(value,ite(hand,2097152,ite(small,4147200,8294400))));
  t.prove('Only a timed desktop with at least eight GB can use the extra sampling allowance',
    eq(extra,ite(boost,min('1.25',extraRoot),oneR)));
  t.prove('The unrounded factor fits the edge limit and device ceiling',
    and(between(factor,zero,edge),le(factor,ite(hand,'1.4','2.0'))));
  t.prove('Sampling stays between one and the device ceiling and rounds down above one',
    and(between(rounded,oneR,ite(hand,'1.4','2.0')),
      implies(le(oneR,factor),and(le(rounded,factor),lt(sub(factor,rounded),'0.001')))));
  t.prove('An edge ratio below one still yields the mandatory unit minimum',implies(lt(edge,oneR),eq(rounded,oneR)));
  t.cover('The minimum sample factor may exceed a restrictive edge ratio',lt(edge,rounded));
  source.account(t,m,'samplingLimit','body',{notes:'Nonnegative memory with zero for missing data. Positive observed square roots, nonnegative edge ratio. Rounding uses mathematical thousandths. Concrete binary64 runs check a grid of limits separately.'});
  return t;
}

function scales(source,tree){
  const t=new Theory('adaptive-scale','Resolution floor, range rounding and canvas clamping','QF_LIRA');
  const range=fn(tree,'scaleRange'),canvas=fn(tree,'canvasRatio');
  const ratio=t.real('ratio'),reduced=t.real('reduced'),quotient=t.real('quotient'),product=t.real('scaledRatio');
  t.assume(le(zero,ratio),le(zero,reduced),le(zero,quotient));
  const env={ratio:real(ratio),reduced:real(reduced),'reduced / ratio':real(quotient),'ratio * scale / .65':real(product)};
  const span=t.real('span',lower(start(range,'span'),env).code);
  const fields=output(range,2),minimum=effectValue(fields,'min');
  assert.equal(minimum.getText(),'Math.round(5000 * span) / 10000');
  const grid=t.int('rounded'),rounded=op('to_real',grid),scaled=mul('5000.0',span);
  t.assume(le(sub(rounded,'0.5'),scaled),lt(scaled,plus(rounded,'0.5')));
  const low=lower(minimum,{'Math.round(5000 * span)':real(rounded)}).code;
  const floor=lower(effectValue(fields,'temporalFloor'),{span:real(span)}).code;
  t.prove('The span is bounded and a zero ratio uses the default full span',
    and(between(span,zero,oneR),implies(eq(ratio,zero),eq(span,oneR))));
  t.prove('The scale floor stays within half scale and differs from half the span by at most half a grid step',
    and(between(low,zero,'0.5'),between(sub(low,mul('0.5',span)),'(- 0.00005)','0.00005')));
  t.prove('The temporal floor is bounded by 65 percent and three quarters of the span',
    eq(floor,min('0.65',mul('0.75',span))));
  const out=t.real('canvas',lower(output(canvas,1),env).code);
  t.prove('Canvas scaling stays between the smaller input ratio and the original ratio',
    and(between(out,min(reduced,ratio),ratio),implies(le(ratio,reduced),eq(out,ratio))));
  t.prove('A proposed canvas ratio already in range is preserved',implies(between(product,reduced,ratio),eq(out,product)));
  for(const n of [range,canvas])source.account(t,n,n.name.text,'body',{notes:'Finite ratios. The quotient and proposed scale are sampled JS results. The grid calculation uses real arithmetic and round-to-nearest with upward ties.'});
  return t;
}

function reflection(source,tree){
  const t=new Theory('reflection','Reflection quality tiers and interpolation endpoints','QF_NIRA');
  const root=fn(tree,'reflectionRatio'),scale=t.real('scale'),factor=t.real('factor'),tier=t.bool('tier'),effects=t.bool('effects');
  t.assume(between(scale,zero,oneR),between(factor,zero,oneR));
  const [early,,,,guard,ret]=root.body.statements;
  assert.equal(root.body.statements.length,6);assert(ts.isIfStatement(early)&&ts.isIfStatement(guard)&&ts.isReturnStatement(ret));
  const env={tier:flag(tier),scale:real(scale),factor:real(factor),effects:flag(effects)};
  for(const key of ['peak','mid','low'])env[key]=real(t.real(key,lower(start(root,key),env).code));
  const a=lower(early.thenStatement.expression,env).code,b=lower(guard.thenStatement.expression,env).code,c=lower(ret.expression,env).code;
  const choose=predicate(guard.expression,env);
  const value=t.real('result',ite(predicate(early.expression,env),a,ite(choose,b,c)));
  const lo=env.low.code,mid=env.mid.code,hi=env.peak.code;
  t.prove('The zero tier bypasses reflection scaling',implies(not(tier),eq(value,factor)));
  t.prove('The low, middle and peak ratios remain ordered within zero and one',
    and(between(lo,zero,mid),between(mid,lo,hi),le(hi,oneR),le(mid,'0.54'),implies(not(effects),le(lo,'0.39')),implies(effects,eq(lo,mid))));
  t.prove('Each tiered interpolation remains between its two end values',
    implies(tier,ite(lt(scale,'0.65'),between(value,lo,mid),between(value,mid,hi))));
  t.prove('The lower plateau ends at 50 percent, the join is at 65 percent and the upper plateau starts at 85 percent',
    and(implies(and(tier,le(scale,'0.5')),eq(value,lo)),implies(and(tier,eq(scale,'0.65')),eq(value,mid)),
      implies(and(tier,le('0.85',scale)),eq(value,hi))));
  source.account(t,root,'reflectionRatio','body',{notes:'Real arithmetic on a scale and factor between zero and one. The tier is classified by truthiness. Binary64 executions use a separate comparison tolerance.'});
  return t;
}
export function resolutionClaims(source){
  const tree=source.tree(resolutionFile);
  return [controls(source,tree),screen(source,tree),scales(source,tree),reflection(source,tree)];
}

export function resolution(source){
  const theories=resolutionClaims(source),tree=source.tree(resolutionFile);
  const names=['screenRatio','samplingLimit','scaleRange','canvasRatio','reflectionRatio'];
  const api=fragment(names.map(name=>fn(tree,name)),names);
  const bits=[false,true],ratios=new Set([0,.25,.65,1,1.5,2]);
  const levels=[0,.2,.49,.5,.5000000001,.6499999999,.65,.6500000001,.7,.8499999999,.85,.8500000001,1];
  let screens=0,samples=0,ranges=0,canvases=0,reflections=0,maxError=0;
  const close=(a,b)=>{
    const error=Math.abs(a-b);
    assert(error<=2e-15);maxError=Math.max(error,maxError);
  };
  for(const [w,h] of [[0,0],[1,1],[375,812],[720,1280],[1280,720],[1440,900],[1920,1080],[3840,2160],[8192,8192],[65535,1]]){
    for(const dpr of [.5,1,1.25,2,3,4])for(const economy of [undefined,'desktop','handheld'])
      for(const mobile of bits)for(const software of bits)for(const stressed of bits){
        const result=api.screenRatio(w,h,dpr,{mobile,software,stressed,economy});
        const cap=software?580000:economy==='handheld'?720000:economy==='desktop'||stressed?810000:mobile?1048576:8294400;
        const ceiling=Math.min(dpr,economy==='handheld'?1.5:2);
        assert(result>0&&result<=ceiling);
        close(result,Math.min(ceiling,Math.sqrt(cap/Math.max(1,h*w))));
        ratios.add(result);screens++;
      }
    for(const edge of [0,512,2048,4096,16384])for(const handheld of bits)
      for(const memory of [undefined,0,2,4,4.001,7.99,8,16])for(const timed of bits){
        const result=api.samplingLimit(w,h,edge,handheld,memory,timed);
        const max=handheld?1.4:2;
        assert(result>=1&&result<=max);
        const pixels=Math.max(1,w*h),bound=edge/Math.max(1,w,h);
        const base=Math.sqrt((handheld?2097152:memory>0&&memory<=4?4147200:8294400)/pixels);
        const boost=timed&&!handheld&&memory>=8?Math.min(1.25,Math.sqrt(12960000/pixels)):1;
        const allowed=Math.max(1,Math.min(max,bound,Math.max(base,boost)));
        assert(result<=allowed+2e-15&&allowed-result<=.001+2e-15);
        samples++;
      }
  }
  for(const ratio of ratios)for(const reduced of ratios){
    const range=api.scaleRange(ratio,reduced),span=ratio===0?1:Math.min(reduced/ratio,1);
    assert(Math.abs(range.min-span/2)<=.00005+2e-15);
    close(range.temporalFloor,Math.min(.65,.75*span));ranges++;
    for(const scale of levels){
      const result=api.canvasRatio(ratio,reduced,scale);
      assert(result>=Math.min(reduced,ratio)&&result<=ratio);
      close(result,Math.max(Math.min(ratio,reduced),Math.min(ratio,ratio*(scale/.65))));canvases++;
    }
  }
  for(const tier of [0,1,2])for(const effects of bits)for(const factor of [0,.1,.3,.39,.4,.54,.6,.75,1]){
    const peak=Math.min(factor*1.3,1),mid=Math.min(peak,.54),low=effects?mid:Math.min(mid,.39);
    let previous=0;
    for(const scale of levels){
      const result=api.reflectionRatio(factor,tier,scale,effects);
      assert(result+2e-15>=previous&&result>=0&&result<=1+2e-15);
      const u=Math.min(1,Math.max(0,(scale-.5)/.15)),v=Math.min(1,Math.max(0,(scale-.65)/.2));
      close(result,tier?low*(1-u)+mid*(u-v)+peak*v:factor);
      previous=result;reflections++;
    }
  }
  theories[1].facts={screens,samples,ratios:ratios.size};
  theories[2].facts={ranges,canvases};
  theories[3].facts={reflections,levels,maxGridError:maxError};
  return theories;
}
