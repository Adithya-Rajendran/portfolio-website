// Shared offline search, navigation and function lookup for operation-level certificates.
import assert from 'node:assert/strict';
import { styles } from './style.mjs';

export function accessView(evidence,cov,inputs,report,{id,file,prefix,title,intro,example,setup,row,ruleLink,unit='operation',category='Operation'}){
  const theory=report.theories.find(t=>t.id===id);
  const goals=evidence.rules.map((rule,i)=>{
    if(ruleLink)return ruleLink(rule,i);
    const index=theory.results.findIndex(r=>r.name.startsWith(prefix+i+' '));
    assert(index>=0&&theory.results[index].status==='unsat');
    return 'index.html#q-'+id+'-'+(index+1);
  });
  const owners=Object.fromEntries(cov.groups.flatMap(g=>[[g.moduleIndex,'Module'],...g.functions.map(f=>[f.owner,f.name])]));
  const files=Object.fromEntries(cov.groups.map(g=>[g.path,inputs[g.path]]));
  const payload=JSON.stringify({evidence,owners,files,goals}).replaceAll('<','\\u003c');
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+' · Arcadia</title><style>'+
    styles+extra+'</style><body><header><div class="bound"><div class="mast"><a href="index.html#program">← Proof report</a><span>Arcadia Station</span></div>'+
    '<h1>'+title+'</h1><p class="deck">'+intro+'</p></div></header>'+
    '<main class="bound"><section><div class="controls"><label>File, function or expression<input id="find" type="search" placeholder="'+example+'"></label>'+
    '<label>Evidence<select id="basis"></select></label><label>'+category+'<select id="op"></select></label><button id="reset">Clear</button></div>'+
    '<p class="note" id="note"></p><div class="pager"><strong id="count" role="status"></strong><div><button id="prev">Previous</button><button id="next">Next</button></div></div>'+
    '<div id="results"></div><p><a href="'+file+'.json">Raw ledger</a> · <a href="smt/'+id+'.smt2">'+(ruleLink?'First SMT batch':'SMT input')+'</a> · <a href="index.html#p-'+id+'">'+(ruleLink?'First group of claims':'All patterns')+'</a></p>'+
    '</section></main><script id="data" type="application/json">'+payload+'</script><script>'+logic(setup,row,unit)+'</script></body></html>\n';
}
const extra=String.raw`
header a,header a:hover{color:#98e6d0}header{padding-bottom:20px}h1{margin-top:22px}
section{margin-top:24px}.controls{align-items:flex-end}label{margin:0;max-width:100%}select,input{max-width:100%}button{font:inherit;color:#17546a;border:1px solid #b5c8d4;padding:8px 14px;border-radius:6px;background:white;cursor:pointer}button:disabled{color:#6d7885;background:#eee;cursor:auto}
.pager{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:14px;margin:12px 0}button+button{margin-left:7px}
article{display:grid;grid-template-columns:minmax(150px,1fr) minmax(200px,1.4fr) minmax(160px,1fr);gap:16px;background:white;border:1px solid #dbe2ea;border-radius:8px;margin-bottom:9px;padding:17px;font-size:14px}
article>*{min-width:0}article a,article span{display:block;width:fit-content}article code{white-space:pre-wrap}article span+code,article code+span,article a+span,article span+a,article details{margin-top:6px}summary{font-weight:560}article details code{margin-top:5px}article b{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#52677c;font-weight:560}
body.focused header{padding:14px 0 16px}body.focused header .deck{display:none}body.focused h1{font-size:30px;margin:16px 0 0}
body.focused section{margin-top:14px}body.focused .note{margin:10px 0;padding:10px 14px}
article span+b,article a+b,article code+b,article p+b{display:block;margin-top:9px}
@media(max-width:760px){article{grid-template-columns:1fr;gap:12px}.controls{gap:10px}.controls label{width:100%}.controls select,.controls input{width:100%}
body.focused .controls{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,108px);gap:6px 8px}
body.focused .controls label:nth-child(2){grid-row:2}body.focused button#reset{grid-row:1;grid-column:2}
body.focused label{min-width:0;font-size:12px}body.focused h1{font-size:25px}
body.focused select,body.focused input{font-size:13px;padding:6px}body.focused .note{font-size:13px}
}
`;
const logic=(setup,row,unit)=>String.raw`
const el=id=>document.getElementById(id);
const {evidence,owners,files,goals}=JSON.parse(el('data').textContent);
${setup}
const fmt=n=>n.toLocaleString('en-US');
for(const [k,v] of Object.entries(labels))el('basis').add(new Option(v+' · '+fmt(rows.filter(r=>match(r,k)).length),k));
for(const [k,v] of Object.entries(kinds))el('op').add(new Option(v,k));
const node=(tag,msg,cls)=>{const n=document.createElement(tag);n.textContent=msg??'';if(cls)n.className=cls;return n;};
const link=(href,text)=>{const a=node('a',text);a.href=href;return a;};
const source=(path,line,text)=>link('source.html#'+path+':L'+line+'-L'+line,text);
const lineAt=(file,index)=>files[file].slice(0,index).split('\n').length;
let page=0,owner=0,callee=0,selected=[];
const size=24,clip=(s,n=150)=>s.length>n?s.slice(0,n)+'…':s;
const text=r=>files[r.path].slice(r.start,r.end);
function render(){
  const list=document.createDocumentFragment(),first=page*size,end=Math.min(first+size,selected.length);
  el('count').textContent=(selected.length===1?'1 ${unit}':(end?fmt(first+1)+'–'+fmt(end)+' of ':'')+fmt(selected.length)+' ${unit}s')+(owner?' · f'+owner:'')+(callee?' · from f'+callee:'');
  el('prev').disabled=page===0;el('next').disabled=end>=selected.length;
  for(const row of selected.slice(first,end)){
    const {path,line,rule,basis,origin}=row;
    const content=files[path],location=node('div'),what=node('div'),proof=node('div'),box=node('article');
    location.append(source(path,line,path+' · L'+line),node('span',owners[row.owner]+' · f'+row.owner,'small'));
    ${row}
    box.append(location,what,proof);list.append(box);
  }
  if(!selected.length)list.append(node('p','No matching ${unit}s. Clear the filters to view the full ledger.'));
  el('results').replaceChildren(list);
}
function filter(){
  const q=el('find').value.trim().toLowerCase(),op=el('op').value,basis=el('basis').value;
  selected=rows.filter(r=>(!owner||r.owner===owner)&&(!callee||r.callee===callee)&&match(r,basis)&&(op==='all'||op===r.kind)&&
    (!q||(r.path+' '+owners[r.owner]+' '+(owners[r.callee]??'')+' '+(r.search??text(r))).toLowerCase().includes(q)));
  el('note').textContent=(owner?'Filtering to '+owners[owner]+' (f'+owner+'). Use Clear to include all functions. ':'')+
    (callee?'Results produced by '+owners[callee]+' (f'+callee+'). Use Clear to include all calls. ':'')+(notes[basis]??defaultNote);
  page=0;render();
}
let currentHash;
function route(force=false){
  if(!force&&currentHash===location.hash)return;
  currentHash=location.hash;
  const p=new URLSearchParams(location.hash.slice(1));
  owner=Number(p.get('owner'));if(!Object.hasOwn(owners,owner))owner=0;
  callee=Number(p.get('callee'));if(!Object.hasOwn(owners,callee))callee=0;
  document.body.classList.toggle('focused',!!(owner||callee));
  el('basis').value=Object.hasOwn(labels,p.get('basis'))?p.get('basis'):'all';
  el('op').value='all';el('find').value='';filter();
}
el('find').oninput=el('basis').onchange=el('op').onchange=filter;
el('reset').onclick=()=>{location.hash='';route(true);};
el('prev').onclick=()=>{if(page){page--;render();}};
el('next').onclick=()=>{if((page+1)*size<selected.length){page++;render();}};
window.addEventListener('hashchange',()=>route()); route();
`;
