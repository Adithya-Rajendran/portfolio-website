// Host doubles for the canvas proofs: a document, a small software canvas and the runs of the real Recorder on it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ts, one, local, parse, fragment } from './source.mjs';

export const canvasFile='src/engine/kit/canvas.ts',dirtyFile='src/engine/kit/dirty.ts',dirtyTest='src/engine/kit/dirty.test.ts';

export function documentDouble({context=true}={}){
  const made=[],unsigned=(v,d)=>{const n=v>>>0;return n>0x7fffffff?d:n;};
  class Element{
    constructor(tag){this.localName=tag;}
  }
  class Canvas extends Element{
    #w=300;#h=150;#context=null;
    get width(){return this.#w;}
    set width(v){this.#w=unsigned(v,300);}
    get height(){return this.#h;}
    set height(v){this.#h=unsigned(v,150);}
    getContext(kind,settings){
      if(kind!=='2d'||!context)return null;
      return this.#context??={canvas:this,settings,sizeAtFirstUse:[this.#w,this.#h]};
    }
  }
  return {made,createElement(tag){const e=tag==='canvas'?new Canvas(tag):new Element(tag);made.push(e);return e;}};
}

const tone=text=>{let h=0x811c9dc5;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),0x01000193);return h>>>0;};
const blend=(old,t,n)=>{let h=Math.imul(old^t,0x9e3779b1);h=Math.imul(h^(h>>>15)^Math.imul(n,0x85ebca6b),0xc2b2ae35);return (h^(h>>>13))>>>0;};
const SAMPLES=[1/6,1/2,5/6],FULL=9;
const DEFAULTS={font:'10px sans-serif',fillStyle:'#000000',strokeStyle:'#000000',textAlign:'start',textBaseline:'alphabetic',letterSpacing:'0px',globalAlpha:1,
  lineWidth:1,globalCompositeOperation:'source-over',lineCap:'butt',lineJoin:'miter',miterLimit:10,lineDashOffset:0,direction:'ltr',
  shadowColor:'rgba(0, 0, 0, 0)',shadowOffsetX:0,shadowOffsetY:0,shadowBlur:0,filter:'none'};
const CLEARING=['copy','source-in','source-out','destination-in','destination-atop'];
class Gradient{
  constructor(at){this.at=at;this.stops=[];}
  addColorStop(k,c){this.stops.push([k,c]);}
}
function winding(polygons,x,y){
  let n=0;
  for(const p of polygons)for(let i=0;i<p.length;i++){
    const [x0,y0]=p[i],[x1,y1]=p[(i+1)%p.length];
    if((y0<=y)===(y1<=y))continue;
    const cross=(x1-x0)*(y-y0)-(x-x0)*(y1-y0);
    if(y1>y0){if(cross>0)n++;}else if(cross<0)n--;
  }
  return n;
}
const boxOf=points=>points.reduce(([a,b,c,d],[x,y])=>[Math.min(a,x),Math.min(b,y),Math.max(c,x),Math.max(d,y)],[Infinity,Infinity,-Infinity,-Infinity]);

export class Raster{
  static faces=new Map();
  #w;#h;#px;#clip=null;#m=[1,0,0,1,0,0];#dash='[]';#state={...DEFAULTS};#stack=[];#path=[];
  constructor(w,h){this.#w=w;this.#h=h;this.#px=Array.from({length:w*h}).fill(0);}
  static{
    for(const k of Object.keys(DEFAULTS))Object.defineProperty(Raster.prototype,k,{enumerable:true,configurable:true,
      get(){return this.#state[k];},set(v){this.#state[k]=v;}});
  }
  get canvas(){return {width:this.#w,height:this.#h};}
  get pixels(){return this.#px.slice();}

  #to(x,y){const [a,b,c,d,e,f]=this.#m;return [a*x+c*y+e,b*x+d*y+f];}
  #times([a,b,c,d,e,f]){const m=this.#m;this.#m=[m[0]*a+m[2]*b,m[1]*a+m[3]*b,m[0]*c+m[2]*d,m[1]*c+m[3]*d,m[0]*e+m[2]*f+m[4],m[1]*e+m[3]*f+m[5]];}
  save(){this.#stack.push([{...this.#state},this.#m,this.#clip,this.#dash]);}
  restore(){const top=this.#stack.pop();if(top)[this.#state,this.#m,this.#clip,this.#dash]=top;}
  translate(x,y){this.#times([1,0,0,1,x,y]);}
  scale(x,y){this.#times([x,0,0,y,0,0]);}
  rotate(t){this.#times([Math.cos(t),Math.sin(t),-Math.sin(t),Math.cos(t),0,0]);}
  setTransform(...m){this.#m=m.length===6?m:[1,0,0,1,0,0];}
  setLineDash(list){if(list.every(v=>Number.isFinite(v)&&v>=0))this.#dash=JSON.stringify(list);}

  #paint(polygons,circles,style,extra='',dx=0,dy=0,rule){
    const s=this.#state,w=this.#w,h=this.#h,cover=new Uint16Array(w*h);
    const parts=rule!=='any'?[[boxOf(polygons.flat()),(x,y)=>winding(polygons,x,y)!==0]]:
      [...polygons.map(p=>[boxOf(p),(x,y)=>winding([p],x,y)!==0]),...circles.map(([a,b,r])=>[[a-r,b-r,a+r,b+r],(x,y)=>(x-a)**2+(y-b)**2<=r*r])];
    for(const [[x0,y0,x1,y1],inside] of parts)
      for(let j=Math.max(0,Math.floor(y0+dy));j<Math.min(h,Math.ceil(y1+dy));j++)for(let i=Math.max(0,Math.floor(x0+dx));i<Math.min(w,Math.ceil(x1+dx));i++){
        let bits=cover[j*w+i],bit=1;
        if(bits===511)continue;
        for(const v of SAMPLES)for(const u of SAMPLES){if(!(bits&bit)&&inside(i+u-dx,j+v-dy))bits|=bit;bit*=2;}
        cover[j*w+i]=bits;
      }
    const plain=typeof style==='string',base=tone([plain?style:JSON.stringify(style),extra,s.globalAlpha,s.globalCompositeOperation,s.filter].join(' '));
    const solid=plain&&/^#[0-9a-f]{3,6}$/i.test(style)&&s.globalAlpha===1&&s.globalCompositeOperation==='source-over'&&!extra;
    const clears=style!==null&&CLEARING.includes(s.globalCompositeOperation);
    for(let at=0;at<cover.length;at++){
      if(this.#clip&&!this.#clip[at])continue;
      if(!cover[at]){if(clears)this.#px[at]=0;continue;}
      let n=0;
      for(let bits=cover[at];bits;bits&=bits-1)n++;
      const t=style?.at?tone(base+' '+Math.floor((at%w-style.at[0])/8)):base;
      this.#px[at]=style===null?(n===FULL?0:blend(this.#px[at],1,n)):solid&&n===FULL?t:blend(this.#px[at],t,n);
    }
  }
  #draw(polygons,circles,style,extra,rule){
    const s=this.#state;
    if(style!==null&&(s.shadowOffsetX||s.shadowOffsetY)&&s.shadowColor!==DEFAULTS.shadowColor)this.#paint(polygons,circles,s.shadowColor,'shadow',s.shadowOffsetX,s.shadowOffsetY,rule);
    this.#paint(polygons,circles,style,extra,0,0,rule);
  }
  #corners(x,y,w,h){return [this.#to(x,y),this.#to(x+w,y),this.#to(x+w,y+h),this.#to(x,y+h)];}
  fillRect(x,y,w,h){if([x,y,w,h].every(Number.isFinite))this.#draw([this.#corners(x,y,w,h)],[],this.#state.fillStyle);}
  clearRect(x,y,w,h){if([x,y,w,h].every(Number.isFinite))this.#paint([this.#corners(x,y,w,h)],[],null);}
  drawImage(image,x,y){this.#draw([this.#corners(x,y,image.width,image.height)],[],'#fff','image '+image.look);}
  putImageData(data,x,y){this.#paint([this.#corners(x,y,data.width,data.height)],[],'#fff','data '+data.look);}

  beginPath(){this.#path=[];}
  #open(){return this.#path.at(-1)&&!this.#path.at(-1).closed?this.#path.at(-1):undefined;}
  #line(points){
    const open=this.#open();
    if(open)open.points.push(...points);else this.#path.push({points:[...points],closed:false});
  }
  moveTo(x,y){if(Number.isFinite(x+y))this.#path.push({points:[this.#to(x,y)],closed:false});}
  lineTo(x,y){if(Number.isFinite(x+y))this.#line([this.#to(x,y)]);}
  closePath(){const open=this.#open();if(open){open.closed=true;this.#path.push({points:[open.points[0]],closed:false});}}
  rect(x,y,w,h){this.#path.push({points:this.#corners(x,y,w,h),closed:true},{points:[this.#to(x,y)],closed:false});}
  roundRect(x,y,w,h){this.rect(x,y,w,h);}
  arc(x,y,r,a,b){
    const turn=2*Math.PI,sweep=b-a>=turn?turn:((b-a)%turn+turn)%turn,n=Math.max(2,Math.ceil(sweep/turn*48));
    this.#line(Array.from({length:n+1},(_,i)=>this.#to(x+r*Math.cos(a+sweep*i/n),y+r*Math.sin(a+sweep*i/n))));
  }
  ellipse(x,y,rx,ry){this.#line(Array.from({length:49},(_,i)=>this.#to(x+rx*Math.cos(Math.PI*i/24),y+ry*Math.sin(Math.PI*i/24))));}
  #curve(points){
    const open=this.#open(),first=open?open.points.at(-1):points[0],all=[first,...points];
    const at=t=>{let row=all;while(row.length>1)row=row.slice(1).map(([x,y],i)=>[row[i][0]+t*(x-row[i][0]),row[i][1]+t*(y-row[i][1])]);return row[0];};
    this.#line(Array.from({length:12},(_,i)=>at((i+1)/12)));
  }
  quadraticCurveTo(a,b,x,y){this.#curve([this.#to(a,b),this.#to(x,y)]);}
  bezierCurveTo(a,b,c,d,x,y){this.#curve([this.#to(a,b),this.#to(c,d),this.#to(x,y)]);}
  fill(path){this.#draw(path?.polygons??this.#path.map(s=>s.points),[],this.#state.fillStyle);}
  clip(){
    const polygons=this.#path.map(s=>s.points),old=this.#clip;
    this.#clip=this.#px.map((_,at)=>(!old||old[at])&&winding(polygons,at%this.#w+.5,Math.floor(at/this.#w)+.5)!==0);
  }
  #outline(paths){
    const s=this.#state,[a,b,c,d]=this.#m,half=s.lineWidth*Math.sqrt(Math.abs(a*d-b*c))/2,polygons=[],circles=[];
    for(const {points,closed} of paths){
      const line=points.filter((p,i)=>!i||Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])>1e-9);
      if(closed&&line.length>1&&Math.hypot(line[0][0]-line.at(-1)[0],line[0][1]-line.at(-1)[1])>1e-9)line.push(line[0]);
      if(line.length<2)continue;
      const way=line.slice(1).map((q,i)=>{const p=line[i],n=Math.hypot(q[0]-p[0],q[1]-p[1]);return [(q[0]-p[0])/n,(q[1]-p[1])/n];});
      way.forEach(([u,v],i)=>{
        const [p,q]=[line[i],line[i+1]],lead=s.lineCap==='square'&&!closed&&i===0?half:0,tail=s.lineCap==='square'&&!closed&&i===way.length-1?half:0;
        const from=[p[0]-u*lead,p[1]-v*lead],to=[q[0]+u*tail,q[1]+v*tail];
        polygons.push([[from[0]-v*half,from[1]+u*half],[to[0]-v*half,to[1]+u*half],[to[0]+v*half,to[1]-u*half],[from[0]+v*half,from[1]-u*half]]);
      });
      const joint=(p,[u0,v0],[u1,v1])=>{
        if(s.lineJoin==='round')return circles.push([...p,half]);
        const cross=u0*v1-v0*u1,side=cross>0?-1:1,x=[p[0]-side*v0*half,p[1]+side*u0*half],y=[p[0]-side*v1*half,p[1]+side*u1*half];
        const cosine=u0*u1+v0*v1,ratio=1/Math.sqrt(Math.max(1e-12,(1+cosine)/2));
        if(s.lineJoin==='miter'&&ratio<=s.miterLimit){
          const mx=x[0]+y[0]-2*p[0],my=x[1]+y[1]-2*p[1],n=Math.hypot(mx,my)||1;
          polygons.push([p,x,[p[0]+mx/n*half*ratio,p[1]+my/n*half*ratio],y]);
        }else polygons.push([p,x,y]);
      };
      for(let i=1;i<way.length;i++)joint(line[i],way[i-1],way[i]);
      if(closed)joint(line[0],way.at(-1),way[0]);
      else if(s.lineCap==='round')circles.push([...line[0],half],[...line.at(-1),half]);
    }
    return [polygons,circles];
  }
  stroke(){const [p,c]=this.#outline(this.#path);if(p.length)this.#draw(p,c,this.#state.strokeStyle,this.#dash==='[]'?'':this.#dash,'any');}
  strokeRect(x,y,w,h){const [p,c]=this.#outline([{points:this.#corners(x,y,w,h),closed:true}]);if(p.length)this.#draw(p,c,this.#state.strokeStyle,this.#dash==='[]'?'':this.#dash,'any');}

  measureText(text){
    const s=this.#state,[,given,face]=/(\d+(?:\.\d+)?)px (.*)$/.exec(s.font),size=given*(Raster.faces.get(face)??1),total=text.length*(size*.6+parseFloat(s.letterSpacing));
    const align=s.textAlign==='start'?(s.direction==='rtl'?'right':'left'):s.textAlign==='end'?(s.direction==='rtl'?'left':'right'):s.textAlign;
    const [left,right]=align==='left'?[size/10,total+size/10]:align==='right'?[total,0]:[total/2,total/2];
    const [up,down]={alphabetic:[.8,.2],middle:[.5,.5],top:[0,1],bottom:[1,0],hanging:[.1,.9],ideographic:[.9,.1]}[s.textBaseline];
    return {width:total,actualBoundingBoxLeft:left,actualBoundingBoxRight:right,actualBoundingBoxAscent:up*size,actualBoundingBoxDescent:down*size};
  }
  #ink(text,x,y,by){
    const m=this.measureText(text);
    return this.#corners(x-m.actualBoundingBoxLeft-by,y-m.actualBoundingBoxAscent-by,m.actualBoundingBoxLeft+m.actualBoundingBoxRight+2*by,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent+2*by);
  }
  #triangle(text,x,y){const [a,b,c,d]=this.#ink(text,x,y,0);return [d,c,[(a[0]+b[0])/2,(a[1]+b[1])/2]];}
  fillText(text,x,y){text=String(text);if(text)this.#draw([text==='\u25b2'?this.#triangle(text,x,y):this.#ink(text,x,y,0)],[],this.#state.fillStyle,'text '+text+' '+this.#state.font);}
  strokeText(text,x,y){
    text=String(text);
    if(!text)return;
    const [polygons,circles]=text==='\u25b2'?this.#outline([{points:this.#triangle(text,x,y),closed:true}]):[[this.#ink(text,x,y,this.#state.lineWidth/2)],[]];
    this.#draw(polygons,circles,this.#state.strokeStyle,'outline '+text+' '+this.#state.font,'any');
  }
  createLinearGradient(...at){return new Gradient(at);}
  createRadialGradient(...at){return new Gradient(at);}
  createPattern(image){return {pattern:image.look};}
  getLineDash(){return JSON.parse(this.#dash);}
}

const variable=(tree,name)=>local(tree,name).parent.parent;
export const recorderNode=tree=>one(tree,n=>ts.isClassDeclaration(n)&&n.name?.text==='Recorder','class Recorder');
export function recorder(source){
  const tree=source.tree(dirtyFile);
  return fragment([variable(tree,'STATE'),variable(tree,'QUIET'),recorderNode(tree)],['Recorder','STATE','QUIET']);
}
export function play(c,commands){
  for(const step of commands){
    if(typeof step==='function'){step(c);continue;}
    const [name,...args]=step;
    if(name==='set')c[args[0]]=args[1];else c[name](...args);
  }
}

export function contextApi(){
  const text=readFileSync(join(dirname(ts.getDefaultLibFilePath({})),'lib.dom.d.ts'),'utf8').replace(/\r\n/g,'\n');
  const block=name=>{const from=text.indexOf('\ninterface '+name+' ')+1;return text.slice(from,text.indexOf('\n}\n',from)+3);};
  const own='CanvasRenderingContext2D',mixins=/ extends ([\w, ]+) \{/.exec(block(own))[1].split(', ');
  const file=ts.createSourceFile('context.d.ts',[own,...mixins].map(block).join(''),ts.ScriptTarget.Latest,true),methods={},attributes=[];
  const paths=file.statements.find(n=>n.name.text==='CanvasPath').members.filter(ts.isMethodSignature).map(m=>m.name.getText());
  for(const m of file.statements.flatMap(n=>[...n.members])){
    if(ts.isMethodSignature(m))(methods[m.name.getText()]??=[]).push(m.type.getText());
    else if(ts.isPropertySignature(m)&&!m.modifiers?.some(x=>x.kind===ts.SyntaxKind.ReadonlyKeyword))attributes.push(m.name.getText());
  }
  return {methods,attributes,paths:[...new Set(paths)]};
}

export function compare(Recorder,w,h,first,second,prepare,earlier){
  const canvas=new Raster(w,h),plain=new Raster(w,h);
  for(const c of [canvas,plain])prepare?.(c);
  const r=new Recorder(canvas,w,h);
  if(earlier){play(r.c,earlier);play(plain,earlier);r.take();}
  play(r.c,first);play(plain,first);
  const start=r.take(),old=canvas.pixels;
  play(r.c,second);play(plain,second);
  const rect=r.take(),now=canvas.pixels,direct=plain.pixels,changed=[];
  for(let i=0;i<now.length;i++)if(now[i]!==old[i])changed.push([i%w,Math.floor(i/w)]);
  const holds=([x,y])=>!!rect&&x>=rect.x&&x+1<=rect.x+rect.w&&y>=rect.y&&y+1<=rect.y+rect.h;
  return {start:start&&{...start},rect:rect&&{...rect},changed,missed:changed.filter(p=>!holds(p)),direct:direct.every((v,i)=>v===now[i])};
}

export const repaint=(w,h)=>[...Object.entries(DEFAULTS).slice(0,9).map(([k,v])=>['set',k,v]),['setLineDash',[]],['set','fillStyle','#102030'],['fillRect',0,0,w,h]];

export function drawings(seed,count,w,h){
  const next=()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
  const choose=list=>list[Math.floor(next()*list.length)],at=(lo,hi)=>Math.round((lo+(hi-lo)*next())*4)/4;
  const point=()=>[at(-6,w+6),at(-6,h+6)],size=n=>[at(-n,n),at(-n,n)],colour=()=>choose(['#c03020','#2050c0','#40a060','rgba(200,180,40,0.5)']);
  const route=()=>[['moveTo',...point()],...Array.from({length:1+Math.floor(next()*3)},()=>choose([()=>['lineTo',...point()],()=>['quadraticCurveTo',...point(),...point()],
    ()=>['bezierCurveTo',...point(),...point(),...point()],()=>['arc',...point(),at(1,7),at(0,6),at(0,9)],()=>['rect',...point(),...size(8)]])())];
  const letters=()=>[['set','font',choose(['6px a','9px a'])],['set','textAlign',choose(['left','center','right','start','end'])],
    ['set','textBaseline',choose(['alphabetic','middle','top','bottom'])],['set','letterSpacing',choose(['0px','1.5px','-1px'])]];
  const words=()=>[choose(['Ab','Station','x y z']),...point()];
  const group=()=>choose([
    ()=>[['set','fillStyle',colour()],['fillRect',...point(),...size(14)]],
    ()=>[['clearRect',...point(),...size(10)]],
    ()=>[['set','strokeStyle',colour()],['set','lineWidth',at(.5,5)],['strokeRect',...point(),...size(14)]],
    ()=>[['set','fillStyle',colour()],['beginPath'],...route(),...(next()<.5?[['closePath']]:[]),['fill']],
    ()=>[['set','strokeStyle',colour()],['set','lineWidth',at(.5,6)],['setLineDash',choose([[],[2,1]])],['beginPath'],...route(),...(next()<.5?[['closePath']]:[]),['stroke']],
    ()=>[...letters(),['set','fillStyle',colour()],['fillText',...words()]],
    ()=>[...letters(),['set','strokeStyle',colour()],['set','lineWidth',at(.5,4)],['strokeText',...words()]],
  ])();
  const flat=groups=>[...repaint(w,h),...groups.flat()];
  return Array.from({length:count},(_,i)=>{
    const groups=Array.from({length:3+Math.floor(next()*4)},group),other=groups.map(g=>g.map(c=>[...c])),k=Math.floor(next()*groups.length);
    const edit=i%6;
    if(edit===0){const c=choose(other[k].filter(c=>typeof c.at(-1)==='number'&&c[0]!=='set')??[]);if(c)c[c.length-1]+=choose([-9,-3,.25,5,12]);}
    if(edit===1)other[k].unshift(['set','globalAlpha',choose([.5,.75])]);
    if(edit===2)other.splice(k,1);
    if(edit===3)other.splice(k,0,group());
    if(edit===4){const j=(k+1)%other.length;[other[k],other[j]]=[other[j],other[k]];}
    return {first:flat(groups),second:flat(other)};
  });
}

export function siteTests(source,path,globals){
  const file=parse(path,source.read(path)),results=[];
  let checks=[];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const expect=v=>Object.fromEntries(Object.entries({toEqual:x=>same(v,x),toBeNull:()=>v===null,toBeLessThanOrEqual:x=>v<=x,toBeGreaterThanOrEqual:x=>v>=x,
    toBeGreaterThan:x=>v>x,toBeLessThan:x=>v<x,toBe:x=>Object.is(v,x)}).map(([k,f])=>[k,x=>{checks.push(f(x));}]));
  const it=(name,f)=>{
    checks=[];
    let error='';
    try{f();}catch(e){error=String(e?.message??e);}
    results.push({name,passed:!error&&checks.length>0&&checks.every(Boolean)});
  };
  fragment(file.statements.filter(n=>!ts.isImportDeclaration(n)),[],{describe:(name,f)=>f(),it,test:it,expect,...globals});
  return results;
}
