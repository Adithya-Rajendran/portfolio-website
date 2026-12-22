// Offline file and line viewer for the exact normalized inputs in an evidence run.
import assert from 'node:assert/strict';

const prefix='<script type="application/json" id="inputs">';
const suffix='</script>';
export function parseSnapshot(page){
  const start=page.indexOf(prefix),end=page.indexOf(suffix,start);
  assert(start>=0&&end>start&&start===page.lastIndexOf(prefix),'Missing source snapshot');
  return JSON.parse(page.slice(start+prefix.length,end));
}

export function sourceViewer(primary,changes,first,second){
  const payload=JSON.stringify({primary,changes,first,second}).replaceAll('<','\\u003c');
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>Arcadia Station · Source viewer</title><style>'+
    '*{box-sizing:border-box}body{margin:0;background:#f6f7f8;color:#152538;font:14px/1.55 system-ui}header{position:sticky;z-index:1;top:0;background:#101f35;color:white;border-top:4px solid #6dd7bc;padding:15px max(12px,3vw)}'+
    'header a{color:#92efd4}header div{display:flex;flex-wrap:wrap;gap:9px 20px;align-items:center}#info{color:#cad9e6;margin-top:10px}label{display:flex;gap:8px;align-items:center;max-width:100%}select,input{background:#f5f8fa;color:#14243a;border:0;border-radius:5px;height:34px;padding:6px;font:inherit;min-width:0}input{width:75px}'+
    'main{width:100%;padding:12px 0 40vh;background:white}main p{margin:0;display:grid;grid-template-columns:clamp(46px,6vw,84px) minmax(0,1fr);font:14px/1.65 Consolas,monospace;}p a{color:#627a89;text-align:right;padding-right:12px;border-right:1px solid #d7e2eb;text-decoration:none}pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:0 14px;margin:0;tab-size:2}.selected{background:#dcf5ed}.selected a{color:#035c4b;font-weight:bold}main p:hover{background:#eff6fc}'+
    '@media(max-width:520px){header{font-size:12px;padding:8px}header div{gap:6px 12px}main p{font-size:12px}pre{padding:0 8px}#info{margin-top:4px}}</style></head><body>'+
    '<header><div><a href="index.html#coverage">← Proof report</a><label>Source <select id="file"></select></label><label>Revision <select id="rev"></select></label>'+
    '<label>Line <input min="1" type="number" id="line"></label></div><div id="info" role="status"></div></header><main id="code"></main>'+
    prefix+payload+suffix+'<script>'+viewer+'</script></body></html>\n';
}
const viewer=String.raw`
const el=id=>document.getElementById(id);
const {primary,changes,first,second}=JSON.parse(el('inputs').textContent);
const names=Object.keys(primary).sort();
for(const file of names)el('file').add(new Option(file,file));
el('rev').add(new Option(first?.slice(0,12)||'Working tree','0'));
if(second)el('rev').add(new Option(second.slice(0,12),'1'));
const address=(path,line,revision)=>'#'+path+':L'+line+(revision==='1'?'@comparison':'');
function display(){
  const m=location.hash.match(/^#([^:@]+):L(\d+)(?:-L(\d+))?(@comparison)?$/);
  const path=m&&Object.hasOwn(primary,m[1])?m[1]:'src/engine/station.ts';
  const alt=!!(m?.[4]&&second);
  el('file').value=path;el('rev').value=alt?'1':'0';
  const lines=(alt&&Object.hasOwn(changes,path)?changes[path]:primary[path]).split('\n');
  const from=Math.min(lines.length,Math.max(1,Number(m?.[2]??1))),to=Math.max(from,Math.min(lines.length,Number(m?.[3]??from)));
  el('line').max=lines.length;el('line').value=from;
  const label=second?(Object.hasOwn(changes,path)?'Different across revisions':'Identical across revisions'):'';
  el('info').textContent=(from===to?'Line '+from:'Lines '+from+'–'+to)+' of '+lines.length+'   ·   Source input, line endings normalized'+(label?'   ·   '+label:'');
  const group=document.createDocumentFragment();
  for(const [i,text] of lines.entries()){
    const n=i+1,row=document.createElement('p'),link=document.createElement('a'),content=document.createElement('pre');
    if(n>=from&&n<=to)row.className='selected';
    link.textContent=n;link.href=address(path,n,el('rev').value);content.textContent=text;
    row.append(link,content);group.append(row);
  }
  el('code').replaceChildren(group);
  document.title=path+' · Arcadia source';
  const target=document.querySelector('.selected');
  scrollTo(0,Math.max(0,target.getBoundingClientRect().top+scrollY-document.querySelector('header').offsetHeight-24));
}
el('file').onchange=()=>location.hash=address(el('file').value,1,el('rev').value);
el('line').onchange=()=>location.hash=address(el('file').value,Math.min(Number(el('line').max),Math.max(1,Math.trunc(Number(el('line').value)))),el('rev').value);
el('rev').onchange=()=>location.hash=address(el('file').value,el('line').value,el('rev').value);
addEventListener('hashchange',display);
display();
`;
