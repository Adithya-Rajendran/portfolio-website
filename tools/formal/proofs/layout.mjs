// Binary64 fallback witness and the uniform block-row contract for the live upload caller.
import assert from 'node:assert/strict';
import { fn, method, local, fragment, call, ts } from '../lib/source.mjs';
import { Theory, eq, op, and, ne } from '../lib/logic.mjs';
import { flag, num, lower } from '../lib/translate.mjs';
import { uploadFile } from './uploads.mjs';

export const textureFile='src/engine/room/textures.ts';
const times=(a,b)=>op('*',a,b), sub=(a,b)=>op('-',a,b), lt=(a,b)=>op('<',a,b);
const range=(x,a,b)=>and(op('<=',a,x),lt(x,b));

export function layout(source) {
  const textures=source.tree(textureFile), rows=method(textures,'rows');
  const bands=fn(source.tree(uploadFile),'bands');
  const formats=local(textures,'BLOCKS').initializer.arguments[0];
  assert(ts.isArrayLiteralExpression(formats));
  const allowed=formats.elements.map(x=>x.getText().replace('THREE.',''));
  assert.deepEqual(allowed,['RGBA_ASTC_4x4_Format','RGBA_BPTC_Format','RGBA_ETC2_EAC_Format','RGB_ETC2_Format',
    'RGB_S3TC_DXT1_Format','RGBA_S3TC_DXT1_Format','RGBA_S3TC_DXT3_Format','RGBA_S3TC_DXT5_Format']);
  assert.equal(call(rows,'bands').getText(),'bands(height, data.byteLength, this.staged.budget)');
  assert.equal(call(rows,'bytes.subarray').getText(),'bytes.subarray(from, to)');
  assert.equal(call(method(textures,'glFormat'),'BLOCKS.has').getText(),'BLOCKS.has(format)');
  const code=bands.getText().replace(/^export /,'')+'\nclass Rows { '+rows.getText()+' }';
  const impl=fragment([],['Rows','bands'],{},code);
  const stage=new impl.Rows();
  stage.renderer={getContext:()=>({})};
  stage.staged={budget:4096};
  const height=28, bytes=488, blocks=7;
  const run=stage.rows(0,{},0,{width:32,height,data:new Uint8Array(bytes)},1);
  const sample=impl.bands(height,bytes,stage.staged.budget);
  assert.equal(sample.length,1);
  assert.equal(run.length,1);
  assert.equal(run[0].bytes,487);
  assert.equal(sample[0].to,487.99999999999994);
  const t=new Theory('fractional','Boundary case for nonuniform block-row byte counts');
  const q=t.int('divideSignificand'), m=t.int('productSignificand');
  const d=String(488n<<46n), scale=String(1n<<44n);
  const rounding=(value,unit,rounded)=>and(
    lt(times(2,sub(value,times(unit,rounded))),unit),
    lt(times(2,sub(times(unit,rounded),value)),unit));
  t.assume(rounding(d,7,q),rounding(times(7,q),4,m));
  const n=lower(local(bands,'n').initializer,{
    'Number.isInteger(per)':flag(false),'Number.isFinite(budget)':flag(true),'Math.floor(budget / per)':num(58),blocks:num(blocks),
  });
  const per=t.int('bytesPerBlockRow');
  t.prove('The fractional case produces one fallback band',eq(n.code,blocks));
  t.prove('Both rounded significands fit the normal binary64 range for these exponents',
    and(range(q,String(1n<<52n),String(1n<<53n)),range(m,String(1n<<52n),String(1n<<53n))));
  t.prove('The rounded byte endpoint falls strictly between 487 and 488',
    and(lt(times(487,scale),m),lt(m,times(488,scale))));
  t.prove('This buffer cannot satisfy the uniform four-row block contract',ne(times(blocks,per),bytes));
  t.goal('Fractional fallback can truncate the last byte of a synthetic input',eq(m,sub(times(488,scale),1)),'sat','boundary');
  t.facts={height,bytes,blocks,endpoint:sample[0].to,reported:run[0].bytes,allowed};
  source.record('Fractional caller witness. See texture-rows for symbolic upload bounds.',[rows]);
  return t;
}
