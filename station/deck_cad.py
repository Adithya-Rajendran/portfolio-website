# Model-space DXF plans of the crew and service decks in module coordinates.
from __future__ import annotations

from zipfile import ZipFile

from ezdxf.enums import TextEntityAlignment

from arcadia_tools.arrangement import route_clearance

from arrangements import AISLE, FACE, SERVICE
from crew import fittings
from exchange2d import View, write_view
from model import ROUTES, SUPPORT, STRUCT as D

LAYERS = {
    'CABIN-FIT': (7,18), 'SILL': (4,25), 'TURN': (4,25), 'SHAFT': (7,35),
    'RACK': (7,35), 'FEED': (4,18), 'DRAWER': (30,25), 'ACCESS': (8,18),
    'APPROACH': (8,13), 'OPERATOR': (2,18)
}


class PlanMarks:
    scale = 8

    def __init__(self, view):
        self.view = view
        self.boxes = {}
        self.room = ''

    def bound(self, u0, a0, u1, a1):
        self.boxes[f'{self.room} / {len(self.boxes)+1}'] = [u0, a0, u1, a1]

    def project(self, u, a):
        return u*self.scale, -a*self.scale

    def xy(self, point):
        return point[0]/self.scale, -point[1]/self.scale

    def rect(self, x, y, w, h, *args, **kwargs):
        u,a = self.xy((x,y+h))
        self.bound(u,a,u+w/self.scale,a+h/self.scale)
        self.view.box(u, a, w/self.scale, h/self.scale, 'CABIN-FIT')

    def line(self, p, q, *args):
        self.view.line(self.xy(p), self.xy(q), 'CABIN-FIT')

    def circle(self, p, r, *args):
        u,a = self.xy(p)
        radius = r/self.scale
        self.bound(u-radius,a-radius,u+radius,a+radius)
        self.view.circle((u,a), radius, 'CABIN-FIT')

    def ellipse(self, p, rx, ry, *args):
        u,a = self.xy(p)
        self.bound(u-rx/self.scale,a-ry/self.scale,u+rx/self.scale,a+ry/self.scale)
        self.view.msp.add_ellipse((u,a), major_axis=(rx/self.scale,0), ratio=ry/rx,
                                  dxfattribs={'layer':'CABIN-FIT'})

    def cross(self, p, size, *args):
        self.line((p[0]-size,p[1]), (p[0]+size,p[1]))
        self.line((p[0],p[1]-size), (p[0],p[1]+size))

    def label(self, x, y, text, size, *args, turn=0, **kwargs):
        item = self.view.msp.add_text(text, dxfattribs={
            'layer':'ANNOTATION', 'height':.68*size/self.scale, 'rotation':-turn
        })
        item.set_placement(self.xy((x,y-.33*size)), align=TextEntityAlignment.MIDDLE_CENTER)


def door_approaches(v, doors, fixtures):
    depth = SUPPORT['openings']['approach']
    width = SUPPORT['openings']['approachWidth']
    trials = {}
    for key, ((x0,y0),(x1,y1)) in doors.items():
        u,a = (x1+x0)/2,(y1+y0)/2
        du,da = (depth,0) if x0==x1 else (0,depth)
        path = [[u-du,a-da],[u+du,a+da]]
        check = route_clearance(path,width,fixtures)
        if check['gap']<0 or (x1-x0)+(y1-y0)<width:
            raise ValueError(f'Crew door {key} has insufficient space near {check["obstruction"]}')
        obstacle = check['obstruction']
        trials[key] = dict(centerline=path, fixtureGap=check['gap'],
                           nearestRoom=obstacle.split(' / ')[0], nearestBounds=fixtures[obstacle])
        v.line(*path,'APPROACH')
    return dict(width=width, depthEachSide=depth, doors=trials,
                scope='Round-ended segment against rectangular bounds of drawn fittings. Excludes doors in motion, people and tools.')


def cabins(v, info):
    for a,b in info['walls']:
        v.line(a,b,'WALL-CUT')
    for a,b in info['doors'].values():
        v.line(a,b,'SILL')
        v.circle(a,.05,'SILL')
        v.circle(b,.05,'SILL')
    marks = PlanMarks(v)
    for key, rect in info['zones'].items():
        if key != 'Passage':
            marks.room = key
            fittings(marks,marks.project,key,rect)
    approaches = door_approaches(v,info['doors'],marks.boxes)
    v.text((-9,-27.3),'Q1 TO Q8     B01 USES Q8 FOR LINEN AND ONE MAIN BERTH',size=.88)
    v.text((-9,-27.92),'SILL LAYER SHOWS SLIDING DOOR OPENINGS     NO LEAF OR FRAME ALLOWANCE',size=.88)
    v.text((-9,-28.54),'APPROACH LAYER     1 M WIDE TRIAL PATH     1.20 M EITHER SIDE OF DOOR',size=.88)
    return approaches


def racks(v, info):
    pitch = SERVICE['cellPitch']
    for name,(x0,y0,x1,y1) in info['zones'].items():
        if name=='Passage':
            continue
        zone, kind = name.split()
        x,y = (x0+x1)/2, (y0+y1)/2
        sign = -1 if x<0 else 1
        if kind=='rack':
            for i in range(round((y1-y0)/pitch)):
                low = y0+i*pitch
                v.box(x0,low,x1-x0,pitch,'RACK')
                v.box(x0+.18,low+.16,x1-x0-.36,pitch-.32,'DETAIL')
                v.line((x-.16,low+.57),(x+.16,low+.57),'DETAIL')
        elif kind=='chase':
            v.box(x0,y0,x1-x0,y1-y0,'ACCESS')
            for u in [x-.37,x,x+.37]:
                v.line((u,y0),(u,y1),'FEED')
                for a in [y0+.37,y1-.37]:
                    v.circle((u,a),.08,'FEED')
        else:
            v.box(x0,y0,x1-x0,y1-y0,'ACCESS')
            v.text((x,y),zone,'ANNOTATION',1.3,True)
            start = sign*(AISLE+SERVICE['access'])
            v.box(start,y-pitch-SERVICE['cellWidth']/2,-sign*SERVICE['drawer'],SERVICE['cellWidth'],'DRAWER')
            v.box(sign*AISLE,y-pitch-SERVICE['cellWidth']/2,sign*SERVICE['operator'],SERVICE['cellWidth'],'OPERATOR')
    v.text((-6,-27.3),'DRAWER     SAMPLE EXTENSION 0.65 M     TASK AREA     0.90 M FOR OPERATOR',size=.88)
    v.text((-6,-27.92),'ROW 1 AT NEGATIVE U     ROW 2 AT POSITIVE U     PITCH 1.20 M',size=.88)
    for i,(code,title,*_) in enumerate(SERVICE['bays']):
        v.text((8.5,15-i*6),f'{code}1 / {code}2     {title.upper()}',size=.96)


def plan(name, info):
    v = View(.26)
    for layer,(color,weight) in LAYERS.items():
        v.doc.layers.add(name=layer,color=color,lineweight=weight)
    left,bottom,right,top = info['bounds']
    approaches = cabins(v,info) if name=='crew' else racks(v,info)
    v.line(*info['transfers'],'ROUTE')
    for center in info['turnCenters']:
        v.circle(center,ROUTES['turnDiameter']/2,'TURN')
    for sign,stop in [(1,'L1'),(-1,'L2')]:
        axis = sign*D['liftAxis']
        v.circle((0,axis),D['liftRadius'],'SHAFT')
        v.circle((0,axis),D['clearBore']/2,'SHAFT')
        v.text((0,axis),stop,'ANNOTATION',1.65,True)
        v.line((-ROUTES['doorWidth']/2,sign*FACE),(ROUTES['doorWidth']/2,sign*FACE),'SILL')
        v.line((sign*ROUTES['clearWidth']/2,-FACE),(sign*ROUTES['clearWidth']/2,FACE),'ACCESS')
        v.line((sign*AISLE,-FACE),(sign*AISLE,bottom),'FIXED')
        v.line((sign*AISLE,top),(sign*AISLE,FACE),'FIXED')
    v.dim((left,top),(right,top),(left,24))
    v.dim((left,bottom),(left,top),(left-1.7,bottom),True)
    v.dim((0,-FACE),(0,FACE),(left-3.4,0),True)
    v.dim((-AISLE,bottom),(AISLE,bottom),(-AISLE,-24))
    limits = [18,14,6,3,0,-3,-6,-14,-18] if name=='crew' else [18,12,6,0,-6,-12,-18]
    for a0,a1 in zip(limits,limits[1:]):
        v.dim((right,a1),(right,a0),(right+1.35,a1),True)
    code = '402' if name=='crew' else '403'
    v.caption(left,-25.5,'AR-'+code+'    /    '+name.upper()+' DECK',
              f"XY = (u,a)     a = v - v0     w = {info['floor']:+.2f}     VIEW -w     L1 AT +a")
    return v, approaches


def save(base, plans):
    with ZipFile(base/'arcadia-habitat-dxf.zip','w') as bundle:
        for code,key in [('402','crew'),('403','service')]:
            write_view(bundle,f'ar-{code}-{key}',plans[key])
