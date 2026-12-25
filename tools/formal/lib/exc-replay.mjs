// Executed replays of the three Fabrication Bay cameras (instrument, clock demonstration, drag inspection) with real Three.js.
import * as THREE from 'three';
import { ts, all, fn, local, fragment, parse } from './source.mjs';
import { projectInputs } from './catalog.mjs';

export const instrumentFile='src/engine/room/instrument.ts',occlusionFile='src/engine/room/occlusion.ts',showcaseFile='src/engine/room/showcase.ts';
export const motionFile='src/engine/kit/motion.ts',viewFile='src/engine/kit/view.ts',kitFile='src/engine/kit/index.ts',pickingFile='src/engine/picking.ts';
export const clockFile='src/engine/room/clock-view.ts',locationsFile='src/content/locations.ts',displaysFile='src/engine/room/displays.ts';
export const studiesFile='blender/studies.json',designFile='station/design.json',clockTool='tools/clock-visibility.mjs',clockStyles='src/styles/clock.css';
const {MathUtils,PerspectiveCamera,Spherical,Vector3}=THREE;
const code=tree=>tree.statements.filter(n=>!ts.isImportDeclaration(n)&&!ts.isExportDeclaration(n));
const near=(a,b,e=1e-9)=>Math.abs(a-b)<=e*Math.max(1,Math.abs(a),Math.abs(b));
const wrap=a=>a-2*Math.PI*Math.round(a/(2*Math.PI));
const radians=d=>d*Math.PI/180;

export function cameraModules(source){
  const statement=(path,name)=>local(source.tree(path),name).parent.parent;
  const {smooth01}=fragment([statement(motionFile,'smooth01')],['smooth01'],{THREE});
  const {tanHalf}=fragment([statement(viewFile,'tanHalf')],['tanHalf'],{THREE});
  const {toRect}=fragment([fn(source.tree(pickingFile),'toRect')],['toRect']);
  const clock=fragment(code(source.tree(clockFile)),['clockAim','clockVisible','clockEye','clockFov','visibility']);
  const places=source.tree(locationsFile),{exhibits,exhibit}=fragment([statement(locationsFile,'exhibits'),fn(places,'exhibit')],['exhibits','exhibit']);
  const {displays,intervals}=fragment(code(source.tree(displaysFile)),['displays','intervals'],{design:JSON.parse(source.read(designFile))});
  const lenses=JSON.parse(source.read(studiesFile));
  const instrument=fragment(code(source.tree(instrumentFile)),['Instrument','wheelControls'],{MathUtils,Spherical,Vector3,smooth01});
  const occlusion=fragment(code(source.tree(occlusionFile)),['Observation','corners','center'],{MathUtils,Vector3,smooth01,toRect,...clock});
  const showcase=fragment(code(source.tree(showcaseFile)),['Inspection','study','crane','vector','limits','landscapeWheel'],{MathUtils,Vector3,exhibit,lenses,tanHalf});
  return {smooth01,tanHalf,toRect,...clock,exhibits,exhibit,displays,intervals,lenses,...instrument,...occlusion,...showcase};
}

function same(a,b){
  if(Object.is(a,b))return true;
  if(typeof a!=='object'||typeof b!=='object'||!a||!b||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=o=>Object.keys(o).filter(k=>o[k]!==undefined),mine=keys(a);
  return mine.length===keys(b).length&&mine.every(k=>same(a[k],b[k]));
}
export function runTests(source,path,globals){
  const list=[],result={tests:0,checks:0,failed:[]};
  const expect=value=>{
    const check=(name,ok)=>{result.checks++;if(!ok)throw new Error(name+' '+String(value));};
    return {
      toBe:x=>check('toBe '+String(x),Object.is(value,x)),
      toBeCloseTo:(x,digits=2)=>check('toBeCloseTo '+x,Math.abs(value-x)<10**-digits/2),
      toBeGreaterThan:x=>check('toBeGreaterThan '+x,value>x),
      toBeGreaterThanOrEqual:x=>check('toBeGreaterThanOrEqual '+x,value>=x),
      toBeLessThan:x=>check('toBeLessThan '+x,value<x),
      toBeNull:()=>check('toBeNull',value===null),
      toBeUndefined:()=>check('toBeUndefined',value===undefined),
      toBeFalsy:()=>check('toBeFalsy',!value),
      toHaveLength:n=>check('toHaveLength '+n,value?.length===n),
      toEqual:x=>check('toEqual',same(value,x)),
    };
  };
  const nodes=code(parse(path,source.read(path)));
  try{
    fragment(nodes,[],{...globals,expect,test:(name,body)=>{list.push([name,body]);}});
  }catch(e){result.failed.push('collection: '+e.message);}
  for(const [name,body] of list){
    result.tests++;
    try{body();}catch(e){result.failed.push(name+': '+e.message);}
  }
  return result;
}
export const testFile=path=>path.replace(/\.ts$/,'.test.ts');
export const roomTest=(source,path)=>runTests(source,testFile(path),{PerspectiveCamera,Vector3,MathUtils,...cameraModules(source)});

function replay(names,body){
  const r=Object.fromEntries(names.split(' ').map(k=>[k,true]));
  const counts={};
  try{body((name,ok)=>{if(!ok)r[name]=false;},name=>{counts[name]=(counts[name]??0)+1;});}
  catch(e){for(const k of Object.keys(r))r[k]=false;r.error=e.message;}
  return {...r,counts};
}
function choices(seed){
  let s=seed*7919+17;
  const next=()=>{s=(s*48271)%2147483647;return s/2147483647;};
  return {next,pick:list=>list[Math.floor(next()*list.length)]};
}
const eased=x=>x*x*(3-2*x),toward=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
const close3=(a,b)=>a.every((v,i)=>near(v,b[i]));
const picture=camera=>JSON.stringify([camera.fov,camera.view?.enabled?['fullWidth','fullHeight','offsetX','offsetY','width','height'].map(k=>camera.view[k]):null]);
function show(camera,look){camera.lookAt(look);camera.updateMatrixWorld();}
function pixel(camera,point,w,h){
  const p=new Vector3().copy(point).project(camera);
  return [w*(p.x+1)/2,h*(1-p.y)/2];
}

const views=[[1440,900,546,105,842,698],[390,844,10,60,370,407],[320,568,8,54,304,167],[844,390,20,55,402,311],[568,320,10,50,239,253],[1024,768,414,60,574,653],
  [1440,900,20,20,60,800],[1440,900,700,30,700,40],[320,568,0,0,320,568],[390,844,385,2,1,1]];
const starts=[[0,2,5],[-3,1.7,-2],[6,4.5,-15]];

const polar=v=>{const r=Math.hypot(...v);return [Math.atan2(v[0],v[2]),r,Math.acos(v[1]/r)];};
function instrumentShot({aim,eye,span},{left,top,width,height},stand,gaze,room,w,h,progress){
  const k=eased(progress),less=(a,b)=>a.map((v,i)=>v-b[i]),[b0,r0,p0]=polar(less(stand,aim)),[b1,r1,p1]=polar(less(eye,aim));
  const b=b0+wrap(b1-b0)*k,r=r0+(r1-r0)*k,p=p0+(p1-p0)*k,lens=2*Math.atan(h*Math.max(span[0]/width,span[1]/height)/(2*r1))*180/Math.PI;
  return {position:[aim[0]+r*Math.sin(p)*Math.sin(b),aim[1]+r*Math.cos(p),aim[2]+r*Math.sin(p)*Math.cos(b)],look:toward(gaze,aim,k),
    optics:[room+(lens-room)*k,k*(w/2-left-width/2),k*(h/2-top-height/2)]};
}
const optics=camera=>[camera.fov,camera.view.offsetX,camera.view.offsetY];
const landed=(shot,camera,look)=>!!camera.view?.enabled&&close3(camera.position.toArray(),shot.position)&&close3(look.toArray(),shot.look)&&close3(optics(camera),shot.optics);
const untouched=(stand,gaze,camera,look)=>stand.every((v,i)=>v===camera.position.toArray()[i])&&gaze.every((v,i)=>v===look.toArray()[i]);

export function instrumentReplay(source){
  const M=cameraModules(source),models=Object.values(M.displays);
  return replay('path stands centred spans annotated report identity current settles wheel turns waits restores repeats clean together',(check,count)=>{
    for(const model of models)for(const [w,h,left,top,width,height] of views)for(const lens of [56.5,96,108])for(const at of starts){
      const camera=new PerspectiveCamera(lens,w/h,.3,3000),view=new M.Instrument(camera,false),look=new Vector3(3,1,-3),rect=M.toRect(left,top,width,height);
      camera.position.set(...at);
      view.show(model,rect);
      check('report',view.place(look,lens,w,h,.7)===true);
      show(camera,look);
      const eye=new Vector3(...model.eye),aim=new Vector3(...model.aim),distance=eye.distanceTo(aim);
      check('stands',camera.position.distanceTo(eye)<1e-9&&look.distanceTo(aim)<1e-9);
      const [x,y]=pixel(camera,aim,w,h),middle=[left+width/2,top+height/2];
      check('centred',near(x,middle[0],1e-6)&&near(y,middle[1],1e-6));
      const metres=2*distance*Math.tan(radians(camera.fov/2))/h,wide=width*metres/model.span[0],tall=height*metres/model.span[1];
      const forward=aim.clone().sub(eye).normalize(),right=new Vector3().crossVectors(forward,new Vector3(0,1,0)).normalize(),up=new Vector3().crossVectors(right,forward);
      const across=[-1,1].map(s=>pixel(camera,aim.clone().addScaledVector(right,s*model.span[0]/2),w,h)[0]);
      const down=[1,-1].map(s=>pixel(camera,aim.clone().addScaledVector(up,s*model.span[1]/2),w,h)[1]);
      check('spans',wide>1-1e-9&&tall>1-1e-9&&near(Math.min(wide,tall),1)
        &&across[0]>left-1e-6*w&&across[1]<left+width+1e-6*w&&down[0]>top-1e-6*h&&down[1]<top+height+1e-6*h
        &&(near(across[1]-across[0],width,1e-6)||near(down[1]-down[0],height,1e-6)));
      const points=view.read(w,h),scale=h/(2*Math.tan(radians(camera.fov/2)));
      check('annotated',points?.length===model.marks.length&&points.every((p,i)=>{
        const v=new Vector3(...model.marks[i]).sub(eye),depth=v.dot(forward);
        return near(p.x,middle[0]+v.dot(right)/depth*scale,1e-6)&&near(p.y,middle[1]-v.dot(up)/depth*scale,1e-6);
      }));
      camera.position.set(...at);look.set(3,1,-3);
      check('repeats',view.place(look,lens,w,h,.016)===false&&view.read(w,h)===points);
      count('framings');
    }
    for(const model of models)for(let i=0;i<24;i++){
      const eye=new Vector3(...model.eye),aim=new Vector3(...model.aim),a=2*Math.PI*(i+.37)/24;
      const from=aim.clone().add(new Vector3(5*Math.sin(a),1,5*Math.cos(a))),camera=new PerspectiveCamera(60,1.6,.3,3000),view=new M.Instrument(camera,false);
      view.show(model,M.toRect(100,50,800,700));
      const around=v=>polar(v.clone().sub(aim).toArray()),[b0,r0,p0]=around(from),[b1,r1,p1]=around(eye),turn=wrap(b1-b0);
      for(let step=1;step<=10;step++){
        camera.position.copy(from);
        view.place(new Vector3(),60,1600,1000,.068);
        const k=eased(step/10),[b,r,p]=around(camera.position);
        check('turns',Math.abs(turn)<=Math.PI&&near(wrap(b-b0-turn*k),0,1e-6)&&near(r,r0+(r1-r0)*k,1e-6)&&near(p,p0+(p1-p0)*k,1e-6));
        count('turnFrames');
      }
    }
    for(let seed=1;seed<=60;seed++){
      const {next,pick}=choices(seed),still=seed%5===0;
      let [w,h]=[1440,900],lens=60,open=false,framing=null,space=null,amount=0,last=null,dropped=true;
      const camera=new PerspectiveCamera(lens,w/h,.3,3000),view=new M.Instrument(camera,still);
      const reading=placed=>{
        const points=view.read(w,h),visible=!!framing&&open&&amount===1,kept=!!last&&!dropped;
        check('current',!visible?points===null:!!points&&(kept&&!placed||points.length===framing.marks.length&&points.every((p,i)=>{
          const [x,y]=pixel(camera,new Vector3(...framing.marks[i]),w,h);
          return near(p.x,x)&&near(p.y,y);
        })));
        if(!points)return;
        check('identity',(points===last)===kept);
        count(kept?'keptReadings':'newReadings');
        last=points;dropped=false;
      };
      for(let i=0;i<80;i++){
        const operation=pick(['show','show','hide','small','none','clear','resize','frame','frame','frame','frame','frame','frame','frame','frame','frame']);
        if(operation==='show'||operation==='small'||operation==='none'){
          const plain=pick(models),model=plain.key==='wheel'?{...plain,drive:{rpm:seed+i}}:plain;
          const rect=operation==='none'?undefined:operation==='small'?pick([M.toRect(9,9,.6,300),M.toRect(9,9,300,0)]):M.toRect(...pick([[546,105,842,698],[10,60,370,407],[30,30,1,1]]));
          view.show(model,rect);open=true;dropped=true;
          if(operation==='show'){framing=model;space=rect;}
          check('wheel',M.wheelControls.get(camera)===model.drive&&M.wheelControls.has(camera)===!!model.drive);
          count(operation==='show'?'requests':'smallWindows');
        }else if(operation==='hide'){view.show(null);open=false;dropped=true;check('wheel',!M.wheelControls.has(camera));}
        else if(operation==='clear'){
          const enabled=!!camera.view?.enabled,before=picture(camera);
          const report=view.clear(lens);
          check('restores',report===(!!framing&&enabled)&&(report?camera.fov===lens&&!camera.view.enabled:picture(camera)===before)&&!M.wheelControls.has(camera)&&view.frame===null&&view.model===undefined);
          if(framing){open=false;framing=null;}
          amount=0;dropped=true;
        }else if(operation==='resize'){
          [w,h]=pick([[1440,900],[390,844],[844,390]]);
          if(camera.view?.enabled)camera.clearViewOffset();
          lens=pick([56.5,96,108]);camera.fov=lens;camera.aspect=w/h;camera.updateProjectionMatrix();
        }
        if(next()<.5)reading(false);
        const dt=pick([.004,.016,.016,.1,.25,.68,1]),before=picture(camera),look=new Vector3(3+next(),1,-3);
        camera.position.set(6+next()*.2,2,1);
        const stand=camera.position.toArray(),gaze=look.toArray(),report=view.place(look,lens,w,h,dt);
        if(framing){
          const step=still?1:dt/.68;
          amount=Math.min(1,Math.max(0,amount+(open?step:-step)));
          if(!amount){framing=null;open=false;}
        }
        check('path',framing?landed(instrumentShot(framing,space,stand,gaze,lens,w,h,amount),camera,look):untouched(stand,gaze,camera,look)&&!camera.view?.enabled&&camera.fov===lens);
        if(framing&&amount<1)count(open?'openingFrames':'closingFrames');
        show(camera,look);
        check('report',report===(picture(camera)!==before));
        check('settles',view.settled()===(open?framing!==null&&amount===1:amount===0));
        if(report)dropped=true;
        reading(true);
        count('frames');
      }
      check('restores',(view.clear(lens),camera.fov===lens&&!camera.view?.enabled&&camera.projectionMatrix.equals(new PerspectiveCamera(lens,w/h,.3,3000).projectionMatrix)));
      const again=new PerspectiveCamera(lens,w/h,.3,3000),clean=new M.Instrument(again,still),model=pick(models),rect=M.toRect(30,40,260,210);
      for(const v of [view,clean])v.show(model,rect);
      for(const dt of [.1,.2,.5,.016]){
        const shots=[[camera,view],[again,clean]].map(([c,v])=>{const look=new Vector3(3,1,-3);c.position.set(6,2,1);const report=v.place(look,lens,w,h,dt);show(c,look);return JSON.stringify([report,v.settled(),v.read(w,h),c.position.toArray(),look.toArray(),picture(c)]);});
        check('clean',shots[0]===shots[1]);
      }
    }
    for(const active of ['clock','none',...models])for(const [w,h] of [[1440,900],[390,844],[844,390]]){
      const camera=new PerspectiveCamera(60,w/h,.3,3000),plain=camera.projectionMatrix.clone(),observer=new M.Observation(camera,false),view=new M.Instrument(camera,false);
      if(active==='clock')observer.set(.6);else if(active!=='none')view.show(active,M.toRect(20,30,250,200));
      for(const dt of [.016,.2,.3,.4,.016]){
        const look=new Vector3(3,1,-3),before=picture(camera);
        camera.position.set(6,2,1);
        const reports=[observer.place(look,60,w,h,dt),view.place(look,60,w,h,dt)];
        show(camera,look);
        check('together',!reports[active==='clock'?1:0]&&reports.includes(true)===(picture(camera)!==before)&&(observer.read(w,h)!==null)===(active==='clock'&&observer.settled())&&(view.read(w,h)!==null)===(typeof active==='object'&&view.settled()));
      }
      const before=picture(camera),reports=[observer.clear(60),view.clear(60)];
      check('together',reports.includes(true)===(picture(camera)!==before)&&reports.includes(true)===(active!=='none')&&camera.fov===60&&!camera.view?.enabled&&camera.projectionMatrix.equals(plain)&&observer.settled()&&view.settled());
      count('sharedCameras');
    }
    for(const [width,height] of [[300,0],[0,300],[.9,300],[300,.9],[0,0]]){
      const camera=new PerspectiveCamera(60,1.6,.3,3000),view=new M.Instrument(camera,false),before=picture(camera);
      view.show(models[0],M.toRect(10,60,width,height));
      for(let i=0;i<200;i++){
        const look=new Vector3(3,1,-3);camera.position.set(6,2,1);
        check('waits',view.place(look,60,1600,1000,.05)===false&&view.settled()===false&&view.read(1600,1000)===null&&picture(camera)===before&&look.x===3&&camera.position.x===6);
      }
      view.show(models[0],M.toRect(10,60,400,300));
      check('waits',view.place(new Vector3(3,1,-3),60,1600,1000,.7)===true&&view.settled()===true&&view.read(1600,1000)?.length===models[0].marks.length);
      view.show(models[0],M.toRect(10,60,width,height));
      check('waits',view.place(new Vector3(3,1,-3),60,1600,1000,.016)===false&&view.settled()===true);
      const closed=new M.Instrument(new PerspectiveCamera(60,1.6,.3,3000),false);
      closed.show(models[0],M.toRect(10,60,width,height));closed.show(null);
      check('waits',closed.settled()===true);
    }
  });
}

export function clockBox(source){
  const tree=parse(clockTool,source.read(clockTool)),calls=all(tree,ts.isCallExpression),named=name=>calls.find(n=>ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text===name);
  const size=[...named('setFromCenterAndSize').arguments[1].arguments].map(n=>Number(n.getText()));
  const {turn}=fragment(parse('turn.ts','const turn = '+named('makeRotationY').arguments[0].getText()+';').statements,['turn']);
  return {size,turn};
}
export function mediaRules(text){
  const rules=[];
  for(const m of text.matchAll(/^@media ([^{]+)\{\n([\s\S]*?)\n\}/gm))rules.push({conditions:m[1].trim(),body:m[2]});
  return rules;
}
const screens=[[1440,900],[1024,768],[390,844],[320,568],[320,880],[844,390],[568,320],[740,900],[739,900],[1200,540],[1200,541],[810,540],[702,540],[701,540],[550,320],[549,320]];

export function clockReplay(source){
  const M=cameraModules(source),aim=new Vector3(...M.clockAim);
  const measured=clockBox(source),wall=measured.size.map(x=>x/2+.012);
  const [list,edge]=/#clock-test section \{[^}]*width: min\(([^()]*)\)[^}]*margin: auto max\((\d+)px/.exec(source.read(clockStyles)).slice(1);
  const controls=(w,h)=>Math.min(...list.split(',').map(term=>term.trim().split(/ (?=[+-] )/).reduce((total,part)=>{
    const [,sign,n,unit]=/^([+-] )?([\d.]+)(%|vw|vh|px)$/.exec(part);
    return total+(sign==='- '?-1:1)*Number(n)*{'%':w/100,vw:w/100,vh:h/100,px:1}[unit];
  },0)));
  const shift=(w,h)=>h<=540&&w>=550&&w/h>=1.3?[Math.min(178,.205*w),0]:[0,Math.min(.148*h,w<740?104:78)];
  const clockShot=(at,stand,gaze,room,w,h,progress)=>{
    const k=eased(progress),position=toward(stand,M.clockEye(at),k);
    position[1]+=4*k*(1-k)*Math.max(0,1.78-stand[1]);
    return {position,look:toward(gaze,aim.toArray(),k),optics:[room+(M.clockFov(w/h)-room)*k,...shift(w,h).map(v=>v*k)]};
  };
  const expected=(at,w,h)=>{
    const lens=M.clockFov(w/h),eye=new Vector3(...M.clockEye(at)),forward=aim.clone().sub(eye).normalize();
    const right=new Vector3().crossVectors(forward,new Vector3(0,1,0)).normalize(),up=new Vector3().crossVectors(right,forward),scale=h/(2*Math.tan(radians(lens/2)));
    const xs=[],ys=[],[aside,above]=shift(w,h);
    for(let i=0;i<8;i++){
      const [x,y,z]=wall.map((v,k)=>i>>k&1?v:-v),c=Math.cos(measured.turn),s=Math.sin(measured.turn);
      const v=new Vector3(aim.x+x*c+z*s,aim.y+y,aim.z-x*s+z*c).sub(eye),depth=v.dot(forward);
      xs.push(w/2-aside+v.dot(right)/depth*scale);ys.push(h/2-above-v.dot(up)/depth*scale);
    }
    return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  };
  const agrees=(shot,at,w,h)=>{
    const {rect}=shot,[left,top,right,bottom]=expected(at,w,h);
    return shot.at===at&&shot.percent===M.visibility(at)&&near(rect.left,left,1e-6)&&near(rect.top,top,1e-6)&&near(rect.right,right,1e-6)&&near(rect.bottom,bottom,1e-6)
      &&near(rect.width,right-left,1e-6)&&near(rect.height,bottom-top,1e-6);
  };
  const seen=(shot,at,camera,w,h)=>{
    const c=Math.cos(measured.turn),s=Math.sin(measured.turn),points=Array.from({length:8},(_,i)=>{
      const [x,y,z]=wall.map((v,k)=>i>>k&1?v:-v);
      return pixel(camera,new Vector3(aim.x+x*c+z*s,aim.y+y,aim.z-x*s+z*c),w,h);
    }),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    return shot.at===at&&shot.percent===M.visibility(at)&&near(shot.rect.left,Math.min(...xs),1e-6)&&near(shot.rect.right,Math.max(...xs),1e-6)&&near(shot.rect.top,Math.min(...ys),1e-6)&&near(shot.rect.bottom,Math.max(...ys),1e-6);
  };
  return replay('path bracket report identity current settles clean restores repeats primed jumps clear',(check,count)=>{
    for(const [w,h] of screens)for(let i=0;i<=20;i++){
      const camera=new PerspectiveCamera(56.5,w/h,.3,3000),view=new M.Observation(camera,true),look=new Vector3(3,1,-3),at=i/20;
      camera.position.set(6,2,1);
      view.set(at);
      check('report',view.place(look,56.5,w,h,.016)===true);
      show(camera,look);
      check('bracket',camera.position.distanceTo(new Vector3(...M.clockEye(at)))<1e-9&&look.distanceTo(aim)<1e-9&&agrees(view.read(w,h),at,w,h));
      if(h<=540&&w>=550&&w/h>=1.3){
        const free=view.read(w,h).rect.right<w-edge-controls(w,h);
        check('clear',free);count('besideViews');
      }
      count('brackets');
    }
    for(let h=180;h<=540;h+=12)for(let w=550;w<=1000;w+=6)if(w/h>=1.3)for(let i=0;i<=20;i++){
      const [,,right]=expected(i/20,w,h);
      check('clear',right<w-edge-controls(w,h));count('besideViews');
    }
    for(let seed=1;seed<=80;seed++){
      const {next,pick}=choices(seed),still=seed%5===0;
      let [w,h]=[1440,900],lens=60,open=false,amount=0,at=0,goal=0,start=0,time=1,last=null,dropped=true,prepared=false;
      const camera=new PerspectiveCamera(lens,w/h,.3,3000),view=new M.Observation(camera,still);
      const request=(value,animate)=>{
        view.set(value,animate);
        if(value===null)open=false;
        else if(Number.isFinite(value)){start=at;goal=Math.min(1,Math.max(0,value));time=open&&animate&&!still?0:1;open=true;}
      };
      const reading=placed=>{
        const shot=view.read(w,h),visible=open&&amount===1,kept=!!last&&!dropped;
        check('current',!visible?shot===null:!!shot&&(placed?agrees(shot,at,w,h):kept||seen(shot,at,camera,w,h)));
        if(!shot)return null;
        check('identity',(shot===last)===kept);
        count(kept?'keptReadings':'newReadings');
        last=shot;dropped=false;
        return shot;
      };
      for(let i=0;i<90;i++){
        const operation=pick(['jump','move','move','close','reopen','odd','clear','prime','resize','frame','frame','frame','frame','frame','frame','frame','frame']);
        if(operation==='jump')request(pick([0,1,next(),-.4,1.7]));
        else if(operation==='move')request(pick([0,1,next()]),true);
        else if(operation==='close'){request(null);dropped=true;}
        else if(operation==='reopen'){request(null);request(pick([at,at,1]));dropped=true;}
        else if(operation==='odd')request(pick([NaN,Infinity,-Infinity]),true);
        else if(operation==='clear'||operation==='prime'){
          const enabled=!!camera.view?.enabled,before=picture(camera),report=view.clear(lens);
          check('restores',report===enabled&&(report?camera.fov===lens&&!camera.view.enabled:picture(camera)===before)&&view.frame===null);
          open=false;amount=0;dropped=true;
          if(operation==='prime'){view.prime();start=at;goal=0;time=1;open=true;amount=1;prepared=true;}
        }else if(operation==='resize'){
          [w,h]=pick([[1440,900],[390,844],[844,390],[320,568]]);
          if(camera.view?.enabled)camera.clearViewOffset();
          lens=pick([56.5,96,108]);camera.fov=lens;camera.aspect=w/h;camera.updateProjectionMatrix();
        }
        if(next()<.5)reading(false);
        const dt=prepared?0:pick([.004,.016,.016,.1,.3,.56,1.2]),before=picture(camera),look=new Vector3(3+next(),1,-3),old=at;
        camera.position.set(6+next()*.2,1.6+next(),1);
        const stand=camera.position.toArray(),gaze=look.toArray(),report=view.place(look,lens,w,h,dt);
        if(open||amount){
          const step=still?1:dt/.56;
          amount=Math.min(1,Math.max(0,amount+(open?step:-step)));
          if(!amount)open=false;
          else{time=Math.min(1,time+dt/1.16);const s=eased(time);at=(1-s)*start+s*goal;}
        }
        check('path',amount?landed(clockShot(at,stand,gaze,lens,w,h,amount),camera,look):untouched(stand,gaze,camera,look)&&!camera.view?.enabled&&camera.fov===lens);
        if(amount&&amount<1)count(open?'openingFrames':'closingFrames');
        show(camera,look);
        check('report',report===(picture(camera)!==before));
        check('settles',view.settled()===(open?amount===1&&at===goal:amount===0));
        if(report||at!==old)dropped=true;
        const shot=reading(true);
        if(prepared){check('primed',!!shot&&shot.at===0&&shot.percent===0);prepared=false;}
        count('frames');
      }
      view.clear(lens);
      check('restores',camera.fov===lens&&!camera.view?.enabled&&camera.projectionMatrix.equals(new PerspectiveCamera(lens,w/h,.3,3000).projectionMatrix));
      const again=new PerspectiveCamera(lens,w/h,.3,3000),clean=new M.Observation(again,still),wish=next();
      for(const v of [view,clean])v.set(wish,true);
      for(const dt of [.1,.2,.3,.016]){
        const shots=[[camera,view],[again,clean]].map(([c,v])=>{const look=new Vector3(3,1,-3);c.position.set(6,2,1);const report=v.place(look,lens,w,h,dt);show(c,look);return JSON.stringify([report,v.read(w,h),c.position.toArray(),look.toArray(),picture(c)]);});
        check('clean',shots[0]===shots[1]);
      }
    }
    for(const still of [false,true])for(const [w,h] of screens){
      const camera=new PerspectiveCamera(56.5,w/h,.3,3000),view=new M.Observation(camera,still);
      const frame=dt=>{const look=new Vector3(3,1,-3);camera.position.set(6,2,1);const report=view.place(look,56.5,w,h,dt);show(camera,look);return report;};
      view.set(.4,true);
      frame(.56);
      const shot=view.read(w,h);
      check('jumps',shot?.at===.4);
      check('repeats',frame(.016)===false&&view.read(w,h)===shot);
      view.set(1,true);
      frame(.58);
      const half=view.read(w,h);
      check('jumps',still?half?.at===1:near(half?.at,.7)&&half!==shot&&!view.settled());
      frame(.6);
      check('jumps',view.read(w,h)?.at===1&&view.settled());
      view.set(.2);
      frame(.016);
      check('jumps',view.read(w,h)?.at===.2&&view.settled());
    }
  });
}

export function inspectionReplay(source){
  const M=cameraModules(source),{projects,posts}=projectInputs(source);
  const table=parse(testFile(showcaseFile),source.read(testFile(showcaseFile))).statements.find(n=>ts.isVariableStatement(n)&&n.declarationList.declarations[0].name.getText()==='exhibits');
  const {exhibits}=fragment([table],['exhibits']);
  const models=new Map(Array.from(exhibits,([slug,key])=>['/portfolio/'+slug+'/',key]));
  const floors={rover:1.7,clock:1.7,compute:1.7,cloud:1.7,wheel:2.94};
  const between=(x,a,b)=>Math.min(b,Math.max(a,x)),blend=(a,b,k)=>a+(b-a)*k;
  const axis=key=>{const {eye,aim,angle}=M.lenses[key],d=[eye[0]-aim[0],eye[2]-aim[2],aim[1]-eye[1]],[bearing,length,polarAngle]=polar(d);
    return {target:[aim[0],aim[2],-aim[1]],bearing,elevation:Math.PI/2-polarAngle,half:length*Math.tan(radians(angle/2))};};
  const framing=(key,half,lens,aspect)=>{
    const [,,width,close,far]=M.limits[key],turn=key==='wheel'?eased(between((aspect-1)/.4,0,1)):0,visible=Math.tan(radians(lens/2))*Math.min(1,aspect/width);
    return {radius:between(blend(1.25*half,3.864612676,turn)/visible,close,blend(far,7.2,turn)),drop:blend(.105*half,.467570423,turn)};
  };
  return replay('addresses others inherited poses drags floors sphere limits returns settles',(check,count)=>{
    const camera=new PerspectiveCamera(56.5,16/9,.3,3000);
    const addresses=['','/','/portfolio/','/blog/','/about/','/experience/','/contact/','/station/','homelab','/homelab/','/portfolio','portfolio/homelab/','/PORTFOLIO/homelab/',
      ...projects.map(p=>'/portfolio/'+p.slug+'/'),...posts.map(p=>'/blog/'+p.slug+'/'),...projects.map(p=>'/blog/'+p.slug+'/'),...projects.map(p=>'/'+p.slug+'/')];
    for(const url of addresses){
      const item=M.study(url,camera),key=models.get(url);
      if(key){check('addresses',item instanceof M.Inspection&&item.key===key&&item.target.distanceTo(new Vector3(M.lenses[key].aim[0],M.lenses[key].aim[2],-M.lenses[key].aim[1]))<1e-12);count('exhibits');}
      else{check('others',item===undefined);count('others');}
    }
    check('others',M.study(undefined,camera)===undefined);
    check('addresses',[...models.keys()].every(url=>addresses.includes(url)));
    for(const name of ['constructor','__proto__','toString','hasOwnProperty','valueOf','prototype','isPrototypeOf'])check('inherited',M.study('/portfolio/'+name+'/',camera)===undefined);
    for(const [url,key] of models)for(const [lens,aspect] of [[56.5,16/9],[96,.7],[108,390/844],[108,.2],[20,3],[71,1.2],[62,1.15],[60,1.3]]){
      const camera=new PerspectiveCamera(lens,aspect,.3,3000),item=M.study(url,camera),first=item.pose(),radius=first.pos.distanceTo(item.target);
      const [left,right,,close,far]=M.limits[key],{next,pick}=choices(models.size+lens*aspect);
      const {target,bearing,elevation,half}=axis(key),frame=framing(key,half,lens,aspect),lowest=floors[key]-target[1];
      let yaw=0,tilt=0,goal=0,rise=0;
      const stands=pos=>{
        const height=Math.max(lowest,frame.radius*Math.sin(elevation+tilt)),reach=Math.sqrt(Math.max(0,frame.radius**2-height**2)),b=bearing+yaw;
        return [reach*Math.sin(b),height,reach*Math.cos(b)].every((v,i)=>near(pos.getComponent(i),target[i]+v,1e-7));
      };
      check('poses',near(radius,frame.radius)&&stands(first.pos)&&near(first.tgt.x,target[0])&&near(first.tgt.y,target[1]-frame.drop)&&near(first.tgt.z,target[2]));
      check('limits',radius>close-1e-9&&radius<(key==='wheel'&&aspect>1?7.2:far)+1e-9);
      for(let i=0;i<60;i++){
        const by=[pick([-3,3,next()-.5]),pick([-1,1,next()-.5])];
        item.move(...by);
        goal=between(goal+by[0],-radians(left),radians(right));rise=between(rise+by[1],-.36,.43);
        const alpha=pick([.05,.2,.6,1]),pos=item.place(new Vector3(),alpha);
        check('floors',pos.y>=floors[key]-1e-12);
        check('sphere',near(pos.distanceTo(item.target),radius));
        yaw+=(goal-yaw)*alpha;tilt+=(rise-tilt)*alpha;
        check('drags',stands(pos));
        check('settles',item.settled()===(alpha===1||Math.abs(goal-yaw)+Math.abs(rise-tilt)<1e-4));
        for(const rests of [true,false]){item.rig={update(){},settled:()=>rests};check('settles',item.settled()===(rests&&Math.abs(goal-yaw)+Math.abs(rise-tilt)<1e-4));}
        item.rig=undefined;
        count('drags');
      }
      item.reset();
      check('returns',item.pose().pos.distanceTo(first.pos)<1e-12&&item.settled());
    }
  });
}
