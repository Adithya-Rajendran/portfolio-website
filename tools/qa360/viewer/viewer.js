// Room explorer, video player, directional snapshots and camera measurements.
'use strict';
const $=id=>document.getElementById(id);
const {rooms,quick,width,height}=window.review;
const num=value=>value.toLocaleString('en-US');
const make=(tag,text,parent,cls)=>{
  const e=document.createElement(tag);
  if(text!==null)e.textContent=text;
  if(cls)e.className=cls;
  if(parent)parent.append(e);
  return e;
};
const link=(parent,url,label)=>{
  const a=make('a',label,parent);
  a.href=url;
  a.target='_blank';
  a.rel='noopener';
  return a;
};
const photo=(parent,src,alt='')=>{
  const image=make('img',null,parent);
  image.alt=alt;
  image.draggable=false;
  image.src=src;
  return image;
};
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const angle=value=>((value%360)+360)%360;
const keydown=(event,keys)=>{
  if(event.ctrlKey||event.altKey||event.metaKey||!Object.hasOwn(keys,event.key))return;
  event.preventDefault();
  keys[event.key]();
};
const lens=$('lens'),world=$('world'),movie=$('movie'),viewer=$('viewer');
const faces={front:'rotateY(0deg)',right:'rotateY(-90deg)',back:'rotateY(180deg)',left:'rotateY(90deg)',top:'rotateX(-90deg)',bottom:'rotateX(90deg)'};
let active=0,token=0,yaw=0,pitch=0,z=1,focal=400,film=false,orbit=false,moving=false,tick=0,last=0,ready=false;
const pointers=new Map();
const slow=window.matchMedia('(prefers-reduced-motion:reduce)');
function draw(){
  if(film)return;
  yaw=angle(yaw);
  pitch=clamp(pitch,-90,90);
  z=clamp(z,.78,2.6);
  const w=lens.clientWidth,h=lens.clientHeight;
  if(!w||!h)return;
  focal=Math.max(w*.37,h*(w < h ? .65 : .84))*z;
  lens.style.perspective=focal+'px';
  world.style.transform='translateZ('+focal+'px) rotateX('+pitch+'deg) rotateY('+yaw+'deg)';
  $('needle').style.transform='rotate('+yaw+'deg)';
  $('degrees').textContent=String(Math.round(yaw)%360).padStart(3,'0')+'°';
  $('minus').disabled=z<=.78;
  $('plus').disabled=z>=2.6;
}
function loop(now){
  if(!moving)return;
  if(last)yaw+=Math.min(50,now-last)*.009;
  last=now;
  draw();
  tick=requestAnimationFrame(loop);
}
function turn(on){
  moving=on&&!film;
  $('rotate').setAttribute('aria-pressed',String(moving));
  cancelAnimationFrame(tick);
  last=0;
  if(moving)tick=requestAnimationFrame(loop);
}
function reset(){
  turn(false);
  yaw=0;pitch=rooms[active].pitch;z=1;
  draw();
}
function adjust(dx,dy,ratio=1){
  turn(false);
  yaw+=dx;pitch+=dy;z*=ratio;
  draw();
}
function gesture(){
  const pts=[...pointers.values()];
  if(pts.length<2)return {...pts[0],d:0};
  const [a,b]=pts;
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
}
lens.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  turn(false);
  lens.focus({preventScroll:true});
  lens.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
});
lens.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  const old=gesture();
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const p=gesture(),scale=180/(Math.PI*focal);
  adjust((old.x-p.x)*scale,(p.y-old.y)*scale,old.d&&p.d?p.d/old.d:1);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])lens.addEventListener(event,e=>pointers.delete(e.pointerId));
lens.addEventListener('wheel',e=>{
  if(document.activeElement!==lens&&!document.fullscreenElement&&!viewer.classList.contains('full'))return;
  if(e.ctrlKey||e.metaKey)return;
  e.preventDefault();adjust(0,0,Math.exp(-clamp(e.deltaY,-125,125)*.00185));
},{passive:false});
lens.addEventListener('keydown',e=>{
  const step=e.shiftKey?45:8;
  keydown(e,{ArrowLeft:()=>adjust(-step,0),ArrowRight:()=>adjust(step,0),ArrowUp:()=>adjust(0,step),ArrowDown:()=>adjust(0,-step),Home:reset,'+':()=>adjust(0,0,1.2),'=':()=>adjust(0,0,1.2),'-':()=>adjust(0,0,1/1.2),' ':()=>turn(!moving)});
});
new ResizeObserver(draw).observe(lens);
$('plus').onclick=()=>adjust(0,0,1.22);
$('minus').onclick=()=>adjust(0,0,1/1.22);
$('reset').onclick=reset;
$('rotate').onclick=()=>turn(!moving);
slow.addEventListener('change',()=>turn(false));
document.addEventListener('visibilitychange',()=>{if(document.hidden){turn(false);movie.pause()}});
function fullState(){
  const full=!!document.fullscreenElement||viewer.classList.contains('full');
  $('full').setAttribute('aria-pressed',String(full));
  $('full').setAttribute('aria-label',full?'Exit full screen':'Full screen');
  draw();
}
async function fullScreen(){
  if(document.fullscreenElement)await document.exitFullscreen();
  else if(viewer.classList.contains('full'))viewer.classList.remove('full');
  else try{await viewer.requestFullscreen()}catch{viewer.classList.add('full')}
  fullState();
}
$('full').onclick=fullScreen;
document.addEventListener('fullscreenchange',fullState);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&viewer.classList.contains('full'))fullScreen()});
function status(text){
  $('busy').textContent=text;
  $('busy').hidden=!text;
}
async function panorama(room,request){
  ready=false;
  status('Loading panorama…');
  const field=document.createDocumentFragment();
  try{
    const tiles=Object.entries(faces).map(([side,transform])=>{
      const face=photo(field,'panoramas/'+room.key+'-'+side+'.jpg');
      face.className='face';
      face.style.transform=transform+' translateZ(-512px)';
      return face.decode();
    });
    await Promise.all(tiles);
    if(request!==token)return;
    world.replaceChildren(field);
    ready=true;
    if(!film)status('');
    draw();
  }catch{
    if(request===token&&!film)status('Keep this page next to the panoramas folder.');
  }
}
let filmWait;
function unavailable(){
  if(film)status('Use Open MP4 to watch in a video player.');
}
movie.addEventListener('error',unavailable);
movie.addEventListener('canplay',()=>{clearTimeout(filmWait);if(film)status('')});
function showFilm(show,inUse=false){
  clearTimeout(filmWait);
  film=show;
  orbit=film&&inUse;
  const file=orbit?$('orbit-clip'):$('clip');
  const row=rooms[active];
  $('film-link').href=file.href;
  movie.poster=(orbit?row.orbit:row.turn).cards[0].file;
  movie.setAttribute('aria-label',row.name+(orbit?' orbit':' 360° film'));
  turn(false);
  lens.hidden=film;
  movie.hidden=!film;
  const controls=film?document.querySelector('.tools'):$('stage');
  if($('prev').parentNode!==controls){
    if(film)controls.prepend($('prev'),$('next'));
    else controls.append($('prev'),$('next'));
  }
  $('bearing').hidden=film;
  $('help').hidden=film;
  $('film-link').hidden=!film;
  for(const key of ['minus','plus','rotate','reset'])$(key).hidden=film;
  $('play').setAttribute('aria-pressed',String(film&&!orbit));
  $('orbit').setAttribute('aria-pressed',String(orbit));
  $('pan').setAttribute('aria-pressed',String(!film));
  status('');
  if(film){
    if(movie.src!==file.href)movie.src=file.href;
    filmWait=setTimeout(()=>{if(movie.readyState<2)unavailable()},6000);
    movie.play().catch(e=>{if(e.name!=='AbortError')unavailable()});
  }else{
    movie.pause();
    if(!ready)panorama(rooms[active],++token);
    draw();
  }
}
$('play').onclick=()=>showFilm(true);
$('orbit').onclick=()=>showFilm(true,true);
$('pan').onclick=()=>showFilm(false);
const multiple=rooms.length>1;
const code=i=>String(i+1).padStart(2,'0');
function select(index){
  active=(index+rooms.length)%rooms.length;
  const row=rooms[active],{key,name,track,cube,turn:still,orbit:path}=row;
  for(const [i,btn] of [...$('rooms').children].entries())btn.setAttribute('aria-pressed',String(i===active));
  $('deck').textContent=code(active);
  $('name').textContent=name;
  document.title=name+' • Arcadia Station';
  lens.setAttribute('aria-label',name+' panorama');
  $('description').textContent=width+' × '+height+' pixels per frame, '+cube.size+' pixels per cube edge. Open a still below for a closer look.';
  if(!quick){
    $('clip').href='tours/'+key+'.mp4';
    $('orbit-clip').href='orbits/'+key+'.mp4';
  }
  $('numbers').replaceChildren();
  for(const [title,value] of [['Frames',num(still.frames+path.frames)],['Triangles',num(track.triangles)],['Textures',num(cube.renderer.textures)],['Clearance',track.metres.toFixed(2)+' m']]){
    const item=make('div',null,$('numbers'));
    make('dt',title,item);
    make('dd',value,item);
  }
  $('stills').replaceChildren();
  for(const [label,group] of [['Turn',still],['Orbit',path]]){
    for(const {angle,file} of group.cards){
      const a=link($('stills'),file,null);
      const img=photo(a,file,name+' '+label.toLowerCase()+' at '+angle+' degrees');
      img.loading='lazy';
      img.width=width;
      img.height=height;
      make('span',label+' '+String(angle).padStart(3,'0')+'°',a).setAttribute('aria-hidden','true');
    }
  }
  ready=false;
  ++token;
  reset();
  showFilm(film,orbit);
}
rooms.forEach((room,index)=>{
  const b=make('button',null,$('rooms'));
  photo(b,room.turn.cards[0].file);
  make('span',code(index),b,'mono');
  make('span',room.name,b);
  b.setAttribute('aria-label',room.name);
  b.onclick=()=>select(index);
});
$('prev').onclick=()=>select(active-1);
$('next').onclick=()=>select(active+1);
for(const id of ['rooms','prev','next'])$(id).hidden=!multiple;
for(const id of ['tour','clip','orbit-clip'])$(id).hidden=quick;
document.querySelector('.switch').hidden=quick;
select(0);
