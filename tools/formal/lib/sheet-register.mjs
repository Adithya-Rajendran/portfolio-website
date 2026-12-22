// Exact register, SVG title and PDF outline destinations for both shipped station books.
import assert from 'node:assert/strict';
import { stationDocument } from './station-document.mjs';

function pdfRows(bytes){
  const pdf=bytes.toString('latin1');
  assert(pdf.startsWith('%PDF-1.7'));
  const tree=pdf.match(/\/Type\/Pages\/Count (\d+)\/Kids\[([\d R]+)\]/);
  assert(tree);
  const list=Array.from(tree[2].matchAll(/(\d+) 0 R/g),m=>m[1]);
  assert.equal(list.length,Number(tree[1]));
  assert.equal(new Set(list).size,list.length);
  const pages=new Set(Array.from(pdf.matchAll(/\n(\d+) 0 obj\n<<\/Type\/Page\/[^\n]+?\/MediaBox\[0 0 1683.7796 1190.5512\]/g),p=>p[1]));
  assert.deepEqual(pages,new Set(list));
  const labels=Array.from(pdf.matchAll(/\/S\/GoTo\/D\[(\d+) 0 R\/XYZ[^\n]*?\/Title\(AR-(\d+) +([^)\n]+)\)/g),m=>({target:m[1],code:m[2],title:m[3]}));
  assert.equal(labels.length,list.length);
  return list.map(id=>{
    const matches=labels.filter(x=>x.target===id);
    assert.equal(matches.length,1);
    return matches[0];
  });
}

export function sheetRegister(source){
  const {one,byId,document}=stationDocument(source);
  const sheets=one('.drawing-list').querySelectorAll('a[data-code]'),links=document.querySelectorAll('[data-jump]');
  const rows=[],targets=[];
  for(const group of ['a','habitat']){
    const extra=group==='habitat',path='/station/arcadia-'+group+'.pdf';
    const expected=extra?JSON.parse(source.read('public/station/habitat.json')).drawings:JSON.parse(source.read('public/station/drawings.json'));
    const pdf=pdfRows(source.asset('public'+path));
    assert.equal(pdf.length,extra?11:19);assert.equal(pdf.length,expected.length);
    for(const [i,page] of expected.entries()){
      const {code,sheet,title,detail}=page;
      const match=sheets[rows.length];
      const url='/station/'+(extra?'habitat':'drawings')+'/ar-'+code+'.svg';
      const svg=source.read('public'+url);
      assert.equal(code,pdf[i].code);
      assert.equal(pdf[i].title.replace(/\s+/g,' '),title.replace(/\s+/g,' '));
      assert.equal(sheet,i+1);
      assert(svg.startsWith('<svg ')&&svg.includes('viewBox="0 0 594 420"'));
      assert(svg.includes('<title id="name">AR-'+code+' / '+title+'</title>'));
      assert.deepEqual(match.dataset,{code,title:title.replace(/\s+\/\s+/g,' · '),detail,sheet:String(sheet)});
      assert.equal(match.href,url);
      assert.equal(match.parentElement.dataset.book,path);
      assert.equal(match.parentElement.dataset.edition,extra?'Crew set (PDF)':'Main set (PDF)');
      rows.push({code,title:match.dataset.title,detail,sheet,book:extra?1:0,id:pdf[i].target,url,path});
    }
  }
  assert.equal(sheets.length,30);assert.equal(new Set(rows.map(r=>r.code)).size,30);
  for(const node of links){
    const index=rows.findIndex(r=>r.code===node.dataset.jump);
    assert.equal(node.href,rows[index].url);targets.push(index);
  }
  assert.equal(links.length,33);
  const steps=document.querySelectorAll('[data-step]').map(n=>Number(n.dataset.step));
  const adjust=document.querySelectorAll('[data-adjust]').map(n=>Number(n.dataset.adjust));
  assert.deepEqual(steps,[-1,1,-1,1]);assert.deepEqual(adjust,[-1,1]);
  const parts=byId('assembly').options.map(n=>rows.findIndex(row=>row.code===n.dataset.code));
  assert.equal(parts.length,20);assert(parts.every(x=>x>=0));
  assert.equal(rows[1].code,'101');
  assert.equal(byId('preview').href,rows[1].url);
  assert.equal(byId('print-sheet').href,rows[1].path+'#page=2');
  return {rows,targets,steps,adjust,parts};
}
