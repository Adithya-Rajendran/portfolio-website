// Exact fractions for each distinct control tuple, computed without TypeScript or site code during the replay.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const D=100000000n,sun=6378326741n,dark=3519624120n,supply=190747627800n;
const storage=85540000000n,extraHeat=17124000000n,reject=197680248200n;
const diff=([a,b],[c,d])=>[a*d-c*b,b*d];
const product=([a,b],[c,d])=>[a*c,b*d];
const less=([a,b],[c,d])=>a*d<c*b;
const abs=x=>x<0n?-x:x;
const floor=([a,b])=>a>=0n?a/b:-((-a+b-1n)/b);
const memory=new DataView(new ArrayBuffer(8));
export function exactFloat(x){
  assert(Number.isFinite(x));
  memory.setFloat64(0,x,false);
  const bits=memory.getBigUint64(0,false),exp=Number(bits>>52n&2047n);
  const significand=(bits&(2n**52n-1n))+(exp?2n**52n:0n);
  const shift=BigInt((exp||1)-1075),signed=bits>>63n?-significand:significand;
  return shift>0n?[signed<<shift,1n]:[signed,1n<<-shift];
}
export function decimalText([a,b],digits){
  const scale=10n**BigInt(digits);
  const raw=(2n*abs(a)*scale+b)/(2n*b);
  return (a<0n?'-':'')+raw/scale+(digits?'.'+String(raw%scale).padStart(digits,'0'):'');
}

function reference(extra,sink,wing,panel){
  const watts=760n+BigInt(extra),k=wing?3n:4n,q=panel?3n:4n;
  const need=9n*sun+10n*dark;
  const heat=[reject*q*(300n**4n-BigInt(sink)**4n),4n*D*(300n**4n-250n**4n)];
  const capacities=[[k*supply,4n*D],[storage,D],heat];
  const costs=[[watts*need,540n*D],[watts*dark,60n*D],[watts*D+extraHeat,D]];
  const limits=[[k*supply*540n,4n*need],[60n*storage,dark],diff(heat,[extraHeat,D])];
  const first=limits.reduce((a,l,i)=>less(l,limits[a])?i:a,0);
  const bound=limits[first];
  const rows=capacities.map((capacity,i)=>[capacity,costs[i],diff(capacity,costs[i])]);
  return {watts,bound,first,rows};
}

function rotation(index){
  const omega=[3141592653589793n*BigInt(index),600000000000000000n];
  const scale=product(product(omega,omega),[100000n,980665n]);
  return [product(scale,[224n,1n]),product(scale,[2222n,10n]),product(omega,[224n,1n]),product(omega,[28n,10n])];
}

export function validateFigures(bytes){
  const digest=createHash('sha256').update(bytes).digest('hex');
  const {spin,loads,path}=JSON.parse(gunzipSync(bytes,{maxOutputLength:20<<20}));
  const result={digest,settings:0,pass:0,negative:[0,0,0],limiting:[0,0,0],roundToZero:0,
    checkedNumbers:0,absoluteErrorBelow:'1e-9',renderedNumbers:0,curvePoints:0};
  function compare(binary,rat){
    const exact=exactFloat(binary),[difference,denom]=diff(exact,rat);
    assert(denom>0n&&abs(difference)*1000000000n<denom,'Numeric value outside rational interval');
    assert.equal(binary<0,rat[0]<0n);
    assert.equal(binary===0,rat[0]===0n);
    result.checkedNumbers++;
    return exact;
  }
  function displayed(text,exact,digits){
    assert.equal(text,decimalText(exact,digits));result.renderedNumbers++;
  }
  assert.equal(spin.length,61);
  const parts=[];
  for(let i=0;i<=60;i++){
    const [values,words,y,vertical]=spin[i],ref=rotation(i);
    assert.equal(values.length,4);assert.equal(words.length,4);
    for(const [k,expected] of ref.entries()){
      const exact=compare(values[k],expected),digits=[3,3,1,2][k];
      displayed(words[k],exact,digits);
      assert.equal(words[k],decimalText(expected,digits));
    }
    const height=diff([144n,1n],product(ref[0],[60n,1n]));
    displayed(vertical,compare(y,height),2);
    assert.equal(vertical,decimalText(height,2));
    parts.push((i?'L':'M')+i*5+','+vertical);
    result.curvePoints++;
  }
  assert.equal(path,parts.join(' '));
  assert.equal(loads.length,151*81*4);
  for(let i=0;i<=750;i+=5)for(let k=210;k<=290;k++)for(const wing of [false,true])for(const panel of [false,true]){
    const [load,max,advice,...a]=loads[result.settings++];
    assert.equal(a.length,12);
    const {watts,bound,first,rows}=reference(i,k,wing,panel);
    result.limiting[first]++;
    compare(load,[watts,1n]);compare(max,bound);
    const headroom=diff(bound,[watts,1n]);
    const pass=headroom[0]>=0n;
    assert.equal(max>=load,pass);
    if(pass)result.pass++;
    const whole=floor(headroom);
    assert.equal(advice,pass?whole+' kW left for experiments.':'Reduce demand by at least '+(-whole)+' kW.');
    let feasible=true;
    for(const [j,pair] of rows.entries()){
      const [capacity,used,delta,text]=a.slice(j*4,j*4+4);
      compare(capacity,pair[0]);compare(used,pair[1]);
      const [n,d]=compare(delta,pair[2]);
      if(n<0n){feasible=false;result.negative[j]++;}
      const sign=n<0n?'−':'+';
      assert.equal(text.at(0),sign);
      displayed(text.slice(1),[abs(n),d],1);
      assert.equal(text.slice(1),decimalText([abs(pair[2][0]),pair[2][1]],1));
      if(text==='+0.0'||text==='−0.0')result.roundToZero++;
    }
    assert.equal(pass,feasible);
  }
  return result;
}
