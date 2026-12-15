# Arcadia habitat register, vector publication and room drawing update.
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory

import crew
import deck_cad
import sheets
import transfer
import travel
from arrangements import compute
from drawing import Drawing, H, W, offset
from model import OUT, ROOMS, SLOTS, STRUCT as D, rounded, save

INDEX = [
    ('400','Crew spaces and circulation','Register, berth allocation and distance between lift faces','NTS'),
    ('401','Transfer and deck section','Lift travel, pressure head and support deck clearances','As shown'),
    ('402','Crew deck','Private cabins, meals, hygiene, exercise, medical care and storage','As shown'),
    ('403','Service deck','Life support, equipment access and replacement of rack units','As shown'),
    ('404','Movement and habitability','Design allowances, open tests, water reserves and references','As shown'),
    *[(str(411+i),row['id']+'   /   '+ROOMS[name]['name'],ROOMS[name]['technical']+'  •  Crew routes and work areas','As shown')
      for i,(name,row) in enumerate(SLOTS.items())]
]


def deck_stack(d,data,web=False):
    x=142
    def project(u,a):
        return x+a*3.65+u*2.15, baseline-a*.83+u*1.42
    def rectangle(x0,y0,x1,y1,ink='pen',weight=.3,fill='paper',drop=0):
        points = [offset(project(u,a),0,drop) for u,a in [(x0,y0),(x0,y1),(x1,y1),(x1,y0)]]
        d.polygon(points,ink,weight,fill)
    def circle(u,a,r,ink='fore',fill='paper',weight=.38):
        points = [project(u+r*math.cos(j*math.pi/20),a+r*math.sin(j*math.pi/20)) for j in range(40)]
        d.polygon(points,ink,weight,fill)
    for sign in (-1,1):
        baseline=75
        start=project(0,sign*D['liftAxis'])
        d.line(offset(start,0,-10),offset(start,0,135),'rule',.29,'centre')
        for side in (-1,1):
            pen=offset(start,side*8.43)
            d.line(pen,offset(pen,0,120),'dull',.28,'hidden')
    for name,baseline,level in [('service',193,'SERVICE'),('crew',134,'CREW'),('main',75,'MAIN')]:
        ink = 'aft' if name=='service' else 'fore'
        if name=='main':
            half=math.sqrt(D['moduleRadius']**2-D['deckOffset']**2)
            bounds=[-half,-24,half,24]
            floor=0
        else:
            info=data['decks'][name]
            bounds=info['bounds']
            floor=info['floor']
        rectangle(*bounds,'pen',.48,'shade',2.53)
        rectangle(*bounds,'pen',.49,'field')
        if name=='main':
            row=data['rooms']['lobby']
            v0=row['originV']
            room=ROOMS['lobby']
            rectangle(-10,room['y'][0]-v0,10,room['y'][1]-v0,'pen',.38,'paper')
            rectangle(-6.8,26-v0,6.8,29.44-v0,'pen',.37,'shade')
            for sign in [-1,1]:
                for a,b in [(-14.6,-12.6),(-10,-6.2),(-3.8,.5),(3.2,6.7),(7.5,10.2)]:
                    rectangle(7.14*sign,a,8.5*sign,b,'rule',.23,'shade')
                for a in [-11.2,1.7]:
                    circle(7.7*sign,a,.81,'rule','paper',.24)
            for r,fill,color in [(3.92,'foreFill','fore'),(2.7,'paper','pen'),(1.47,'foreFill','fore')]:
                circle(0,7.5-v0,r,color,fill)
            for route in row['routes']:
                path=[project(u,v-v0) for u,v in [*route['rear'][:-1],*route['room'],*route['gallery'][1:]]]
                d.poly(path,'foreFill',3.68)
            for route in row['routes']:
                path=[project(u,v-v0) for u,v in [*route['rear'][:-1],*route['room'],*route['gallery'][1:]]]
                d.poly(path,'fore',.68)
            model=project(0,7.5-v0)
            d.line(model,offset(model,0,-12),'fore',.56,'hidden')
            d.emblem(*offset(model,0,-12),4.32)
        else:
            for zone,rect in info['zones'].items():
                if zone=='Passage':
                    continue
                u0,a0,u1,a1=rect
                if zone.endswith('rack'):
                    for i in range(5):
                        rectangle(u0,a0+i*1.2,u1,a0+(i+1)*1.2,'aft',.21,'aftFill')
                elif zone.endswith('chase'):
                    rectangle(*rect,'rule',.23,'shade')
                    for u in [u0+.62,u1-.62]:
                        d.line(project(u,a0),project(u,a1),'aft',.23)
                else:
                    rectangle(*rect,'dull',.29,'foreFill' if zone.startswith('Q') else 'paper')
                if zone.startswith('Q'):
                    sign=1 if u0>0 else -1
                    rectangle(2.74*sign,a0+1.86,4.89*sign,a0+2.7,'fore',.22,'paper')
                    rectangle(3.7*sign,a0+.21,4.89*sign,a0+1.28,'dull',.19,'shade')
                if zone in ['Clean kits','First aid','Repair kits','Returns','Exercise','Mess']:
                    for j in range(4):
                        rectangle(u0+.62+1.73*j,a0+.3,u0+1.96+1.73*j,a0+1.19,'dull',.2,'shade')
                if zone in ['Exercise','Mess']:
                    rectangle(u0+2.4,a0+2.37,u1-2.4,a1-1.5,'pen',.21,'field')
            rectangle(-1.2,-19.8,1.2,19.8,ink,.32,ink+'Fill')
            d.line(project(0,-19.8),project(0,19.8),ink,.57)
        for sign in [-1,1]:
            a=sign*D['liftAxis']
            circle(0,a,D['liftRadius'],ink,'shade',.45)
            circle(0,a,D['clearBore']/2,ink,'paper',.29)
            d.cross(project(0,a),1.41,ink,.29)
        anchor=project(bounds[2],bounds[3])
        a,b=262,baseline-4
        d.poly([anchor,(max(253,anchor[0]+.5),anchor[1]),(a-4,b)],ink,.39)
        d.circle(anchor,.88,ink,.24,ink)
        d.label(a,b+1.38,level,9.1 if web else 5.39,ink,bold=True)
        d.label(a,b+10.4,f'w {floor:+.2f} m' if floor else 'w  0.00 m',6.85 if web else 3.62,'dull',bold=True,mono=True)
    if not web:
        d.label(25,44,'A01   /   EXPLODED',3.42,'dull',bold=True,mono=True)
        d.label(25,52,'+a TO L1',3.27,'dull',mono=True)
        d.leader((65.35,92.43),(45,83),'L2','fore','right',3.53)
        d.leader((218.65,57.57),(236,45),'L1','fore',size=3.53)
    else:
        d.label(36,51,'A01   /   ATRIUM',6.43,'dull',bold=True,mono=True)


def comparison(d,data):
    d.section(23,240,301,'02','Centerline between lift faces','m')
    d.label(24,252,'04 TO L2',3.26,'dull',bold=True,mono=True)
    d.label(75,252,'THROUGH ROOM',3.26,'fore',bold=True,mono=True)
    d.label(145,252,'FROM ENTRY TO L1',3.26,'aft',bold=True,mono=True)
    d.label(323,252,'TOTAL',3.26,'dull','right',True,True)
    for i,row in enumerate(data['rooms'].values()):
        y = 264+12*i
        x = 49
        route = row['routes'][0]
        d.label(24,y+1.2,row['id'],3.87,'bold',bold=True,mono=True)
        for key,ink in [('toRear','dull'),('inside','fore'),('toLift','aft')]:
            value=route[key]
            span=value*4.1
            d.rect(x,y-4.1,span,8.2,ink,.26,'shade' if ink=='dull' else ink+'Fill')
            if span>15:
                crew.tag(d,(x+span/2,y),f'{value:.2f}',ink,3.21)
            else:
                d.label(x-1.3,y+1,f'{value:.2f}',3.05,ink,'right',True,True)
            x+=span
        d.label(323,y+1.2,f"{route['lengthToFaces']:.2f}",3.87,'pen','right',True,True)
    d.words(24,340,299,'The lengths include the passages outside each room. Both Atrium entries connect to L1. From the rear exit at 04 the crew can reach L2. On either lower deck the straight route measures 37.60 m.',3.75,line=5.8)


def register(d,data):
    d.line((337,22),(337,355),'light',.26)
    d.section(23,26,301,'01','Three levels in each pressure module','NTS')
    d.grid(24,36,299,190,10)
    deck_stack(d,data)
    comparison(d,data)
    d.section(350,26,221,'03','Crew supplement',f'{len(INDEX)} A2')
    d.words(350,42,220,'In the PDF select a row to open a sheet. Use the Arcadia mark to return to this register.',3.76,'dull',5.74)
    for i,(code,title,_,_) in enumerate(INDEX):
        y=63+i*11.36
        ink='fore' if i<8 else 'aft'
        d.label(350,y,'AR-'+code,4.04,ink,bold=True,mono=True)
        d.label(384,y,title,4.33,'bold' if not i else 'pen',max_width=160)
        d.label(569,y,f'{i+1:02}',3.78,'dull','right',True,True)
        d.line((350,y+3.7),(571,y+3.7),'light',.24)
        d.links.append(((349,y-7.6,571,y+3.61),code))
    d.section(350,196,221,'04','How to read the set')
    d.field(350,211,'Crew',str(data['occupancy']['crew']),58,'fore')
    d.field(421,211,'Below deck',f"{data['occupancy']['lowerBerths']} berths",67)
    d.field(496,211,'B01 main','1 berth',71,'aft')
    d.words(350,232,221,'Each module houses eight people. The upper space serves one mission function. The crew deck includes meals, hygiene, rest and care. The service deck keeps repairs clear of the main passage.',3.8,line=5.85)
    d.words(350,258,221,'Room plans use local coordinates u and v. For the lower decks, use a = v − v₀. The origin v₀ is at the center of the module. The lift axes are at a = ±21 m. Heights w start at the main floor and increase toward the spin axis.',3.8,line=5.85)
    d.words(350,291,221,'AR-105 gives the pressure shell and installation axes. AR-201 to AR-206 give room cuts and world positions. See the separate configuration set for those sheets. Scales apply to A2 at 100%.',3.8,line=5.85)
    d.label(350,322,'DESIGN STUDY   /   OPEN VERIFICATION',3.6,'aft',bold=True,mono=True)
    d.words(350,332,221,'Circulation bands, support spaces, lift cars and equipment areas are proposed allocations. Test clearances and emergency operations before use. This project has no agency affiliation.',3.8,line=5.85)


def draw(i,data,cache):
    code,title,detail,scale=INDEX[i]
    d=Drawing(code,title,'Crew operations   /   AR-400',detail,scale,i+1,len(INDEX))
    if i < 5:
        [register, transfer.transfer, crew.living, crew.utility, transfer.basis][i](d,data)
    else:
        name=list(SLOTS)[i-5]
        travel.draw(d,name,data['rooms'][name],cache)
    d.frame()
    d.links=[(bounds,'400' if target=='000' else target) for bounds,target in d.links]
    return d


def web_figure(data):
    d=Drawing('400','Atrium levels','Crew operations','A main room with two decks beneath it','NTS',1,len(INDEX))
    deck_stack(d,data,True)
    return d.svg().replace(f'viewBox="0 0 {W} {H}"','viewBox="19 32 305 200"')


def generate(cache,review,keys,width=1550):
    if keys and not review:
        raise ValueError('Select a proof directory for a partial run')
    data=compute()
    decks=data['decks']
    plans={}
    plans['crew'], decks['crew']['approaches']=deck_cad.plan('crew',decks['crew'])
    plans['service'], _=deck_cad.plan('service',decks['service'])
    for name,row in data['rooms'].items():
        row['operations']=[dict(task=title,method=body) for title,body in travel.TASKS[name]]
    base=review or OUT
    path=base/'habitat'
    path.mkdir(exist_ok=True,parents=True)
    pages, pdfs, files = [],[],[]
    for i,(code,title,detail,scale) in enumerate(INDEX):
        if keys and code not in keys:
            continue
        d=draw(i,data,cache)
        pages.append(d)
        pdfs.append(d.pdf())
        for error in d.warnings:
            print(code,error,flush=True)
        if review:
            sheets.proof(pdfs[-1],base/(code+'.png'),width)
        source=d.svg()
        files.append((code,source))
        print(code,len(d.labels),'labels',len(d.warnings),'warnings',len(source),'characters',flush=True)
    if not pages:
        raise ValueError('No drawing selected')
    if any(page.warnings for page in pages) and not review:
        raise ValueError('Inspect drawing warnings')
    for code,source in files:
        (path/('ar-'+code+'.svg')).write_text(source,encoding='utf-8')
    pdf=sheets.merge(pages,pdfs,'Arcadia Station / Crew spaces and circulation / ')
    (base/'arcadia-habitat.pdf').write_bytes(pdf)
    if not keys:
        deck_cad.save(base, plans)
    data['drawings']=[dict(code=d.code,sheet=d.index,title=d.title,detail=d.detail) for d in pages]
    (base/'habitat.json').write_text(json.dumps(rounded(data),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    (base/'habitat.svg').write_text(web_figure(data),encoding='utf-8')
    print(len(pages),'sheets',len(pdf),'bytes',flush=True)


def update(cache):
    import check
    import exchange2d
    fits=rounded(check.check())
    save(OUT/'model.json')
    (OUT/'clearances.json').write_text(json.dumps(fits,indent=2)+'\n',encoding='utf-8')
    sheets.generate(cache,None,[])
    exchange2d.save(cache)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description='Update Arcadia crew drawings and data.')
    parser.add_argument('--all',action='store_true',help='Also update room checks, model data, core drawings and DXF files')
    parser.add_argument('--cache',type=Path)
    parser.add_argument('--proof',type=Path)
    parser.add_argument('--width',type=int,default=1550)
    parser.add_argument('drawings',nargs='*')
    args=parser.parse_args()
    if args.all and (args.proof or args.drawings):
        parser.error('--all only applies to a complete publication')
    with TemporaryDirectory() as temp:
        cache=args.cache or Path(temp)
        if args.all:
            update(cache)
        generate(cache,args.proof,args.drawings,args.width)
