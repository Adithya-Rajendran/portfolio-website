// Recheck the UI ledger against exact-rationally checked calculator rows and the display contract.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { exactFloat, decimalText } from './figure-oracle.mjs';

const decode=bytes=>JSON.parse(gunzipSync(bytes,{maxOutputLength:20<<20}));
export function validateInstruments(bytes,figures){
  const {settings,initial,normal,spin,power}=decode(bytes),base=decode(figures);
  const digest=createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(settings,[['rpm','range','0','3','0.05','2'],['extra','range','0','750','5','0'],
    ['sink','range','210','290','1','250'],['wing','checkbox',null,null,null,''],['panel','checkbox',null,null,null,'']]);
  assert.equal(spin.length,61);assert.equal(power.length,48924);
  for(const [i,row] of spin.entries()){
    const [,numbers,,y]=base.spin[i];
    const x=i*5+'.0',rpm=Math.floor(i/20)+'.'+String((i%20)*5).padStart(2,'0');
    assert.deepEqual(row,[String(i/20),rpm+' rpm',rpm+' revolutions per minute',
      ...numbers.map((v,j)=>v+[' g',' g',' m/s',' m/s²'][j]),'M'+x+' 144V'+y,x,y]);
  }
  let count=0,red=0,full=0;
  for(let i=0;i<=750;i+=5)for(let k=210;k<=290;k++)for(const w of [false,true])for(const p of [false,true]){
    const [load,max,advice,...limits]=base.loads[count];
    const expected=[String(i),String(k),w,p,i+' kW',i+' kilowatts',k+' K',k+' kelvin',advice,max<load];
    let deficit=false;
    for(let j=0;j<3;j++){
      const [capacity,used,delta,text]=limits.slice(4*j,4*j+4);
      assert(used>=0&&capacity>0);
      const percent=decimalText(exactFloat(Math.min(100,100*used/capacity)),2);
      assert(Number(percent)>=0&&Number(percent)<=100);
      expected.push(text+(j===2?' kW':' kWh'),percent+'%',delta<0);
      if(delta<0){red++;deficit=true;assert.equal(percent,'100.00');}
      if(percent==='100.00')full++;
    }
    assert.equal(deficit,max<load);
    assert.deepEqual(power[count++],expected);
  }
  assert.deepEqual(normal,{spin:spin[40],power:power[160]});
  const startSpin=[...normal.spin],startPower=[...normal.power];
  startSpin[2]=startPower[5]=startPower[7]=null;
  startSpin[7]='M200 144V'+base.spin[40][3];startSpin[8]='200';startSpin[9]=String(base.spin[40][2]);
  assert.deepEqual(initial,{spin:startSpin,power:startPower});
  return {digest,speeds:spin.length,settings:power.length,compared:10*spin.length+19*power.length,
    red,full,defaultAdvice:startPower[8]};
}
