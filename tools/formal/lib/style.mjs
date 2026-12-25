// Local report typography, tables and in-page evidence search.
export const styles=`
.finding+.finding,.paired+.finding{margin-top:18px}.paired>.finding+.finding{margin-top:0}.claim:target td{background:#e0f4ef}.claim{scroll-margin-top:14px}.sequence{line-height:2.3}
*{box-sizing:border-box}html{scroll-padding-top:74px;color-scheme:light}body{margin:0;background:#f6f7f8;color:#162334;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}
.bound{width:min(1100px,92vw);margin:auto}header{background:#101f35;color:#fbfdff;padding:36px 0 44px;border-top:5px solid #6dd7bc}.mast{display:flex;justify-content:space-between;gap:16px;letter-spacing:.16em;font-weight:740;font-size:12px;color:#98e6d0;text-transform:uppercase}.mast span{color:#adc3d9;letter-spacing:.09em;font-weight:550}
h1,h2,h3{font-weight:660;line-height:1.17;letter-spacing:-.026em;margin:.5em 0 .3em}h1{font-size:clamp(34px,5vw,55px);margin-top:40px}h2{font-size:clamp(25px,3.3vw,34px)}h3{font-size:23px}h4{margin:0 0 11px}p{margin:9px 0 14px}.deck{font-size:19px;color:#cddeec;max-width:780px;margin:12px 0 22px}
a{color:#095a76;text-underline-offset:3px;text-decoration-thickness:1px}a:hover{color:#007961}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px;margin-top:36px}.metric{border-top:1px solid #51637a;padding-top:12px}.metric>*{display:block}.metric strong{font-size:35px;line-height:1.4;color:#f8fbff;letter-spacing:-.025em}.metric b{font-size:15px}.metric small{display:block;color:#b3c8dc;font-size:13px;margin-top:5px}
.tag,code{display:inline-block;font:13px/1.45 ui-monospace,Consolas,monospace;vertical-align:baseline;max-width:100%;overflow-wrap:anywhere}code{background:#edf1f5;color:#213a51;padding:1px 5px;border-radius:4px}.tag{border-radius:5px;padding:3px 8px;background:#e9eff7;color:#2a4059;font-size:12px;font-weight:600}.good{background:#dcf4ea;color:#125441}.risk{background:#ffecd2;color:#874509}.meta{display:flex;align-items:center;flex-wrap:wrap;gap:9px}.meta code{background:#263b54;color:#f5f9ff}
nav{background:#fff;position:sticky;z-index:2;top:0;border-bottom:1px solid #d4dfe8}nav>div{display:flex;overflow:auto;gap:clamp(18px,3.2vw,36px)}nav a{font-size:14px;color:#314b62;font-weight:640;text-decoration:none;padding:16px 0;white-space:nowrap}
section{margin:44px 0 52px}.intro{color:#465b71;max-width:890px;margin-top:10px;margin-bottom:22px}.finding,.note{border:1px solid #d9e1e7;border-radius:12px;padding:24px;background:white}.finding p:last-child,.note p:last-child{margin-bottom:0}.note{font-size:14px;background:#ecf3f6;border:0;color:#244359;margin:18px 0}.paired,.traces{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:18px}.traces{border-radius:8px;padding:20px;background:#f3f6f9}.traces ol{list-style:none;padding:0;margin:0;font:14px/1.7 ui-monospace,Consolas,monospace}.traces li span{display:inline-block;min-width:24px;color:#627b90}
.scroll{overflow:auto;border:1px solid #dce3eb;border-radius:9px;background:white;margin:12px 0 18px}table{width:100%;border-collapse:collapse;text-align:left;font-size:14px}td,th{padding:11px 14px;vertical-align:top;border-bottom:1px solid #e4e9ed}td{min-width:112px}tr:last-child td{border:0}th{font-weight:650;background:#edf2f6;color:#3b5167}td:first-child{font-weight:570}.steps{text-align:center;font-weight:590;border-left:1px solid #fff}.s0{color:#5b7081;background:#eef0f4}.s1{background:#d5efe8;color:#0b5948}.s2{background:#e3effa;color:#1b4564}
.panel{background:#fff;border:1px solid #dbe2ea;border-radius:8px;margin:7px 0}.panel>summary{padding:14px 18px;cursor:pointer;font-size:15px}.panel>summary span{color:#516a80;float:right;font-size:13px;padding-top:1px;margin-left:15px}.panel>summary:after{display:block;clear:both;content:''}.panel>summary:hover{background:#f0f5f8}.panel[open]{border-color:#a0bac9}.panel[open]>summary{border-bottom:1px solid #e4eaf1;color:#164862}.body{padding:6px 18px 3px}summary{cursor:pointer}pre{font-size:12px;overflow:auto;background:#f5f7fa;padding:12px}.used{margin:7px 0;font-size:13px}.used summary{color:#135c73}.function,.small{font-size:13px;color:#496175}.faint{color:#60768c}.controls{display:flex;align-items:end;gap:16px;flex-wrap:wrap;margin:16px 0}.filter,label{font-size:14px;color:#334b60;display:block;font-weight:600;margin:0 0 12px}.filter input,.controls input{width:min(390px,78vw)}input,select{display:block;padding:10px 12px;border:1px solid #b9c8d4;border-radius:6px;background:#fff;font:inherit;font-weight:400;margin-top:6px;color:#1c3547}
footer{padding:20px 0 40px;border-top:1px solid #c7d2dd;color:#566f83;font-size:14px}[hidden]{display:none!important}a:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #17816e;outline-offset:3px}
@media(max-width:850px){.metrics{grid-template-columns:1fr 1fr}.panel>summary span{display:block;float:none;margin-left:15px}.paired{grid-template-columns:1fr}.finding{padding:18px}.body{padding:6px 10px}.traces{gap:10px}.traces ol{font-size:12px}.traces li span{min-width:14px}}
@media(max-width:550px){.traces{grid-template-columns:1fr}td,th{padding:8px}table{font-size:13px}.mast{font-size:10px}nav a{font-size:13px}.metric b{font-size:14px}.deck{font-size:16px}}
@media print{nav,.controls,.filter{display:none}header{color:#162334;background:white}.metric strong,.mast,.deck,.metric small{color:#162334}section,.finding{break-inside:avoid}.scroll{overflow:visible}.bound{width:100%}}
`;
export const filters=`
const byId=id=>document.getElementById(id);
const norm=s=>s.toLowerCase().trim();
function selectClaims(){
 const needle=norm(byId('queryClaims').value),kind=byId('kind').value;
 for(const panel of document.querySelectorAll('.claimGroup')){
  let n=0;const group=norm(panel.querySelector('summary').textContent);
  for(const row of panel.querySelectorAll('.claim')){
   row.hidden=!!((kind&&kind!==row.dataset.kind)||(needle&&!group.includes(needle)&&!norm(row.textContent).includes(needle)));
   if(!row.hidden)n++;
  }
  panel.hidden=n===0;panel.open=!panel.hidden&&!!(needle||kind);
 }
}
byId('queryClaims').addEventListener('input',selectClaims);
byId('kind').addEventListener('change',selectClaims);
byId('functions').addEventListener('input',()=>{
 const q=norm(byId('functions').value);
 for(const p of document.querySelectorAll('.fnGroup')){
  const file=norm(p.querySelector('summary').textContent);
  let matched=0;
  for(const row of p.querySelectorAll('tbody tr')){
   row.hidden=!file.includes(q)&&!norm(row.cells[0].textContent).includes(q);if(!row.hidden)matched++;
  }
  p.hidden=!matched;p.open=!p.hidden&&!!q;
 }
 const other=byId('others');
 other.hidden=!other.querySelector('.fnGroup:not([hidden])');
 other.open=!!q&&!other.hidden;
});
function jump(){
 if(!/^#(?:p|q)-/.test(location.hash))return;
 const el=byId(location.hash.slice(1));if(!el)return;
 byId('kind').value='';byId('queryClaims').value='';selectClaims();el.closest('.claimGroup').open=true;el.scrollIntoView();
}
window.addEventListener('hashchange',jump);
jump();
`;
