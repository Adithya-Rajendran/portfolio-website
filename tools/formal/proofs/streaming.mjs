// Symbolic execution of the texture detail, transfer and frame budget getters.
import assert from 'node:assert/strict';
import { method, fn } from '../lib/source.mjs';
import { decisions, flag, num, real, predicate } from '../lib/translate.mjs';
import { Theory, op, ne, eq, and, or, not, implies, between, ite } from '../lib/logic.mjs';

export const policyFile = 'src/engine/room/streaming.ts';
const choices = ["'auto'","'economy'","'balanced'","'ultra'"];
const tags = Object.fromEntries(choices.map((s,i)=>[s,num(i+1)]));
const lt = (a,b) => op('<',a,b), ge = (a,b) => op('>=',a,b);

export function streaming(source) {
  const tree = source.tree(policyFile);
  const [ceiling,target,parallel,upload] = ['ceiling','target','parallel','uploadBytes'].map(name => method(tree,name));
  const validate = fn(tree,'isTextureQuality');
  source.record('Streaming policy decisions',[validate,ceiling,target,parallel,upload],undefined,'translated');
  const [destructure,...tail] = ceiling.body.statements;
  assert.equal(destructure.getText(),'const { handheld, deviceMemory, hardwareConcurrency, connection, maxSize } = this.hints;');
  assert.equal(validate.body.statements.length,1);
  const t = new Theory('streaming','Texture detail, download concurrency and upload limits','QF_LIRA');
  for(const n of [validate,ceiling,target,parallel,upload])
    source.account(t,n,n.name.getText(),'body',{notes:'Every decision and return is translated. Device and frame measurements are finite nonnegative inputs. Absent numeric hints take their source defaults.'});
  const choice = t.int('preference'), option = t.int('arbitraryOption');
  const accepts = predicate(validate.body.statements[0].expression,{value:num(option),...tags});
  const handheld = t.bool('handheld'), rgba = t.bool('uncompressed'), saving = t.bool('dataSaver');
  const size = t.int('maxTexture'), mem = t.real('memoryGB'), cpu = t.int('cores'), type = t.int('connectionType');
  const auto = t.int('automatic'), band = t.int('measuredTier'), measured = t.bool('measured');
  const mbps = t.real('measuredMbps'), cached = t.bool('possibleCache'), down = t.real('downlinkMbps');
  const reported = t.bool('hasDownlink'), frames = t.bool('hasFrameTime'), gpu = t.bool('hasGpuTime');
  const fast = t.int('fastCount'), slow = t.int('slowCount'), frameMs = t.real('frameTime'), gpuMs = t.real('gpuTime');
  t.assume(between(choice,1,4),ge(size,0),ge(mem,'0.0'),ge(cpu,0),between(type,0,3),between(auto,0,2),between(band,0,2),
    ge(mbps,'0.0'),ge(down,'0.0'),between(fast,0,4),between(slow,0,2),ge(frameMs,'0.0'),ge(gpuMs,'0.0'));
  const inputs = {
    ...tags,choice:num(choice),maxSize:num(size),handheld:flag(handheld),deviceMemory:real(mem),
    'this.rgba':flag(rgba),'connection?.saveData':flag(saving),'connection?.effectiveType':num(type),
    "'slow-2g'":num(1),"'2g'":num(2),"'3g'":num(3),
    'connection?.downlink ?? Infinity':real(ite(reported,down,'10.0')),
    'this.mbps !== null':flag(measured),'this.bandwidth':num(band),'this.possibleCache':flag(cached),
    'deviceMemory ?? 0':real(mem),'hardwareConcurrency ?? 4':num(cpu),
  };
  const cap = decisions(t,{statements:tail},inputs,'ceiling');
  const env = { ...tags,'getTextureQuality()':num(choice) };
  const level = decisions(t,target.body,{...env,'this.ceiling(choice)':num(cap),'this.automatic':num(auto)},'target');
  const readings = {
    ...env,'this.target':num(level),'this.slow':num(slow),'this.fast':num(fast),'this.possibleCache':flag(cached),
    'this.mbps === null':flag(not(measured)),'this.mbps':real(mbps),
    'this.hints.connection?.downlink ?? 0':real(ite(reported,down,'0.0')),
    'this.frameMs ?? 0':real(ite(frames,frameMs,'0.0')),
    'this.frameMs !== null':flag(frames),'this.frameMs':real(frameMs),
    'this.gpuMs !== null':flag(gpu),'this.gpuMs':real(gpuMs),
    'this.hints.handheld':flag(handheld),'this.hints.deviceMemory ?? 0':real(mem),
  };
  const count = decisions(t,parallel.body,readings,'transfers');
  const bytes = decisions(t,upload.body,readings,'budgetBytes');
  const isAuto = eq(choice,1), low = eq(level,0), high = eq(level,2);
  const limited = and(ne(mem,'0.0'),op('<=',mem,'2.0'));
  t.prove('The quality validator admits exactly the four supported settings',eq(accepts,between(option,1,4)));
  t.prove('The target never exceeds the selected ceiling',and(between(cap,0,2),between(level,0,cap)));
  t.prove('Economy or a texture limit below 2048 forces the lowest level',implies(or(eq(choice,2),lt(size,2048)),low));
  t.prove('Even Ultra cannot force full detail below 4096, on low memory or with RGBA',
    implies(or(lt(size,4096),limited,rgba),not(high)));
  t.prove('Handheld or low-memory devices use the lowest level with RGBA',implies(and(rgba,or(handheld,limited)),low));
  t.prove('Balanced cannot force the highest level',implies(eq(choice,3),not(high)));
  t.prove('Auto respects the adaptive level',implies(isAuto,op('<=',level,auto)));
  t.prove('Auto honors data saving and both 2G classes',implies(and(isAuto,or(saving,eq(type,1),eq(type,2))),low));
  t.prove('Auto never selects full detail on 3G, fewer than four cores or a handheld under 6 GB',
    implies(and(isAuto,or(eq(type,3),lt(cpu,4),and(handheld,lt(mem,'6.0')))),not(high)));
  t.prove('Auto drops to economy on the lowest measured bandwidth tier',implies(and(isAuto,measured,eq(band,0)),low));
  t.prove('An unmeasured reported link below 1.5 Mbps forces economy in Auto',
    implies(and(isAuto,reported,not(measured),lt(down,'1.5')),low));
  t.prove('The download concurrency setting is always one or two',between(count,1,2));
  t.prove('Economy, a slow interval or a frame time of at least 26 ms forbids parallel fetching',
    implies(or(low,ne(slow,0),and(frames,ge(frameMs,'26.0'))),eq(count,1)));
  t.prove('Measured throughput below 5 Mbps forbids parallel fetching',
    implies(and(measured,lt(mbps,'5.0')),eq(count,1)));
  const buckets = [256,512,1024,2048].map(k=>k*1024);
  t.prove('The budget is one of 256, 512, 1024 or 2048 KiB',or(...buckets.map(n=>eq(bytes,n))));
  t.prove('The lowest detail budget is exactly 256 KiB',implies(low,eq(bytes,buckets[0])));
  t.prove('Only full detail can exceed 512 KiB',implies(op('>',bytes,buckets[1]),high));
  t.prove('The 2 MiB budget requires fast desktop Ultra with memory and timing evidence',
    implies(eq(bytes,buckets[3]),and(high,eq(choice,4),not(handheld),ge(mem,'8.0'),frames,lt(frameMs,'20.0'),gpu,lt(gpuMs,'8.0'),ge(fast,2))));
  for (const n of buckets) t.cover('Reachable budget of '+(n/1024)+' KiB',eq(bytes,n));
  t.cover('Auto can stream full detail with two transfers',and(isAuto,high,eq(count,2)));
  t.cover('Manual Ultra can override the Auto data saver rule',and(eq(choice,4),saving,high));
  return t;
}
