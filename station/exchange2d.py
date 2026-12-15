# Layered, metre-based model-space DXF views and archive checks.
from __future__ import annotations

import argparse
import io
import math
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import ezdxf
from ezdxf import units, zoom
from ezdxf.enums import TextEntityAlignment

import edges
from model import CONFIG, OUT, ROOMS, ROUTES, SLOTS, SPIN, SOLAR, SUPPORT, THERMAL, STRUCT as D, geometry, polar, room_points

G = geometry()
LAYERS = {
    'A-ROTOR': (4, 35), 'B-ROTOR': (30, 35), 'FIXED': (7, 35), 'UTILITY': (5, 25),
    'WALL-CUT': (7, 60), 'DETAIL': (8, 18), 'SECTION': (3, 25), 'DATUM': (9, 18),
    'DIM': (3, 18), 'ANNOTATION': (7, 18), 'RESERVE': (1, 25), 'REFERENCE': (4, 18),
    'ROUTE': (4, 35), 'TASK-AREA': (30, 25), 'DECKS': (5, 35)
}
ezdxf.options.write_fixed_meta_data_for_testing = True


class View:
    def __init__(self, height):
        self.doc = ezdxf.new('R2010', units=units.M)
        self.msp = self.doc.modelspace()
        self.height = height
        for key, (color, weight) in LAYERS.items():
            self.doc.layers.add(name=key, color=color, lineweight=weight)
        self.doc.dimstyles.new('AR-M', dxfattribs={
            'dimtxt': height, 'dimasz': height*.84, 'dimexe': height*.56, 'dimexo': height*.4, 'dimdec': 3,
            'dimgap': height*.4, 'dimtad': 1, 'dimzin': 8, 'dimtxsty': 'Standard'
        })

    def line(self, a, b, layer='FIXED'):
        self.msp.add_line(a, b, dxfattribs={'layer': layer})

    def circle(self, p, radius, layer='FIXED'):
        self.msp.add_circle(p, radius, dxfattribs={'layer': layer})

    def box(self, x, y, width, height, layer='FIXED'):
        points = [(x,y), (x+width,y), (x+width,y+height), (x,y+height)]
        self.msp.add_lwpolyline(points, close=True, dxfattribs={'layer': layer})

    def text(self, p, value, layer='ANNOTATION', size=1, center=False):
        entity = self.msp.add_text(value, dxfattribs={'height': self.height*size, 'layer': layer})
        alignment = TextEntityAlignment.MIDDLE_CENTER if center else TextEntityAlignment.LEFT
        entity.set_placement(p, align=alignment)

    def caption(self, x, y, title, note):
        self.text((x,y), 'ARCADIA    /    '+title.upper(), size=1.34)
        self.text((x,y-self.height*2), note, size=.88)
        self.text((x,y-self.height*3.7), 'REV A   +   MODEL SPACE IN METERS   +   CONCEPT ONLY', 'RESERVE', .8)

    def dim(self, a, b, anchor, vertical=False):
        dim = self.msp.add_linear_dim(base=anchor, p1=a, p2=b, angle=90 if vertical else 0,
                                      dimstyle='AR-M', dxfattribs={'layer': 'DIM'})
        dim.render()

    def symbols(self, c, radius):
        x, y = c
        self.circle(c, radius, 'REFERENCE')
        self.line((x-radius*1.5, y), (x+radius*1.5, y), 'DATUM')
        self.line((x, y-radius*1.5), (x, y+radius*1.5), 'DATUM')

    def save(self):
        zoom.extents(self.msp, factor=1.12)
        stream = io.StringIO()
        for dxftype in sorted(self.doc.entitydb.dxf_types_in_use()):
            self.doc.classes.add_class(dxftype)
        self.doc.write(stream)
        text = stream.getvalue()
        doc = ezdxf.read(io.StringIO(text))
        audit = doc.audit()
        if audit.has_errors or doc.units != units.M or len(doc.modelspace()) != len(self.msp):
            raise ValueError('DXF did not pass the exchange checks')
        return text.encode('utf-8')


def trace(v, section, data):
    for key, layer in [('edges', 'DETAIL'), ('cut', 'WALL-CUT')]:
        for points in data[section][key]:
            if len(points) == 2:
                v.line(*points, layer)
            else:
                closed = points[0] == points[-1]
                v.msp.add_lwpolyline(points[:-1] if closed else points, close=closed, dxfattribs={'layer': layer})


def room_view(key, view, directory):
    v = View(.22)
    room, slot = ROOMS[key], SLOTS[key]
    data = edges.room(key, directory)
    trace(v, view, data)
    a, b = room['y']
    half, h = room['width']/2, room['height']
    label = slot['id']+'   /   '+room['name']
    if view == 'plan':
        v.symbols((0, 0), .17)
        if room['shape']=='round':
            v.circle((0, 0), half, 'REFERENCE')
        else:
            v.box(-half, a, 2*half, b-a, 'REFERENCE')
        v.dim((-half, a), (half, a), (-half, a-1.5))
        v.dim((-half, a), (-half, b), (-half-1.5, a), True)
        v.line((edges.SIDE_CUT, a-.8), (edges.SIDE_CUT, b+.8), 'SECTION')
        v.text((.25, b+.8), 'S-S', 'SECTION')
        v.caption(-half, a-3, label+'   /   PLAN', 'XY = (u,v)     CUT AT w = +1.450     VIEW -w')
        points = room_points(key)
        feature = {'projects': (1.48, .27), 'writing': (.70, 0), 'experience': (.79, .65)}.get(key, (1.29, .61))
        offsets = {'01': (.70, .75), '02': feature, '03': (.39, .87), '04': (.39, -.86), '05': (.70, .75)}
        for number, (_, p) in points.items():
            v.symbols(p[:2], .22)
            dx, dy = offsets[number]
            v.text((p[0]+dx, p[1]+dy), number, 'ROUTE' if number == '04' else 'ANNOTATION')
        route = ROUTES['rooms'][key]
        for path in route['paths']:
            v.msp.add_lwpolyline(path,dxfattribs={'layer':'ROUTE'})
        for center in route['turns']:
            v.circle(center, ROUTES['turnDiameter']/2, 'ROUTE')
        u, y, width, depth = route['service']
        v.box(u-width/2, y-depth/2, width, depth, 'TASK-AREA')
        u, y = room['reserve']
        for s in (-1, 1):
            x = u+s*ROUTES['doorWidth']/2
            v.line((x,y-.23), (x,y+.23), 'ROUTE')
        ref = 411 + list(SLOTS).index(key)
        v.text((-half, a-4.26), f'04   /   LEVEL EXIT TO L2     PROPOSED ROUTE   AR-{ref}', 'ROUTE', .8)
        if '05' in points:
            v.text((-half, a-4.72), f"01   /   {points['01'][0].upper()}     05   /   {points['05'][0].upper()}", size=.8)
    else:
        v.line((a, 0), (b, 0), 'DATUM')
        v.line((a, edges.PLAN_CUT), (b, edges.PLAN_CUT), 'SECTION')
        v.dim((a, 0), (b, 0), (a, -1.65))
        v.dim((a, 0), (a, h), (a-1.5, 0), True)
        v.caption(a, -3.1, label+'   /   SECTION S-S', 'XY = (v,w)     CUT AT u = +0.025     VIEW -u')
    return v


def rotor_view():
    v = View(3.6)
    v.line((0,-255), (0,255), 'DATUM')
    v.line((-255,0), (255,0), 'DATUM')
    for r in [D['spineRadius'], D['hubInner'], D['hubOuter']]:
        v.circle((0, 0), r)
    for rotor in SPIN['rotors']:
        layer = rotor['id']+'-ROTOR'
        phase = rotor['phase']
        n = D['bays']
        def at(i, radius):
            return polar(0, radius, phase+360*i/n)[1:]
        lo, hi = D['rimInner']+G['rimRailRadius'], D['rimOuter']-G['rimRailRadius']
        for i in range(n):
            for r in (lo, hi):
                v.line(at(i, r), at(i+1, r), layer)
            v.line(at(i, lo), at(i, hi), layer)
            v.line(at(i, lo if i%2 else hi), at(i+1, hi if i%2 else lo), layer)
    for slot in SLOTS.values():
        angle = slot['angle']
        layer = slot['rotor']+'-ROTOR'
        def location(r, s=0):
            _, u, w = polar(0, r, angle)
            _, a, c = polar(0, s, angle+90)
            return (u+a, w+c)
        center = location(G['moduleAxisRadius'])
        v.circle(center, D['moduleRadius'], layer)
        v.symbols(center, 1.15)
        for t in [-3.5, -D['liftRadius'], D['liftRadius'], 3.5]:
            v.line(location(D['spokeLoadRadius'], t), location(G['moduleAxisRadius']-D['moduleRadius'], t), layer)
        v.text(location(261), slot['id'], layer, 1.54, True)
    v.circle((0,0), D['rimOuter'], 'RESERVE')
    v.dim((-241, 0), (241, 0), (-241, -276))
    v.caption(-250, -296, 'AR-101   /   ROTORS', 'XY = (Y,Z)    AXIAL FROM +X    CENTER LINES    REFERENCE TIME 0 s')
    return v


def bus_view():
    v = View(3.42)
    v.line((-234,0), (234,0), 'DATUM')
    v.line((0,-248), (0,248), 'DATUM')
    v.box(-190,-6,380,12)
    for s in [-1,1]:
        v.box(s*190,-3.2,s*20,6.4)
        v.box(s*42-26,-19,52,38,'A-ROTOR' if s>0 else 'B-ROTOR')
        v.box(s*42-30.5,-241,61,482,'RESERVE')
    for family, data in [('PV', SOLAR), ('HX', THERMAL)]:
        for row, x in enumerate(data['stations']):
            for j, side in enumerate([-1,1]):
                root = side*data['root']
                v.line((x,0),(x,root),'UTILITY')
                v.box(x-data['chord']/2,root,data['chord'],side*data['span'],'UTILITY')
                v.text((x, root+side*data['span']/2), family+f'{2*row+j+1:02}', 'UTILITY', .77, True)
    v.dim((-210,0), (210,0), (-210,-265))
    v.dim((-72.5,241),(-11.5,241),(-72.5,261))
    v.caption(-220, -285, 'AR-104   /   FIXED FRAME', 'XY = (X,Y) OVER PV    XY = (X,Z) OVER HX    SPIN ENVELOPE IN RED')
    return v


def module_view(directory):
    v = View(.4)
    s = SLOTS['lobby']
    home, down = s['roomOriginY'], D['deckOffset']
    half, radius = D['barrel']/2, D['moduleRadius']
    for sign in [-1, 1]:
        x = sign*half
        v.line((-half, radius*sign), (half, radius*sign))
        v.line((x, -radius), (x, radius), 'DETAIL')
        v.msp.add_ellipse((x,0), major_axis=(0,radius), ratio=D['head']/radius,
                          start_param=math.pi if sign==1 else 0., end_param=math.tau if sign==1 else math.pi, dxfattribs={'layer':'FIXED'})
        bottom = SUPPORT['decks']['service']['floor']-down
        v.box(sign*D['liftAxis']-D['liftRadius'], bottom, D['liftRadius']*2, radius-bottom, 'RESERVE')
        v.text((sign*D['liftAxis'],radius-2),'L1' if sign>0 else 'L2','ROUTE',1,True)
    for name,deck in SUPPORT['decks'].items():
        z = deck['floor']-down
        half_length = deck['length']/2
        v.box(-half_length,z,deck['length'],deck['height'],'DECKS')
        v.text((0,z+deck['height']/2),name.upper()+' DECK','DECKS',1,True)
        for sign in (-1,1):
            v.line((sign*half_length,z),(sign*(D['liftAxis']-D['liftRadius']),z),'DECKS')
    v.line((-34,0), (34,0), 'DATUM')
    v.line((0,-15), (0,15), 'DATUM')
    side = edges.room('lobby',directory)['side']
    lines = {key: [[(a-home, b-down) for a,b in path] for path in lines] for key,lines in side.items()}
    trace(v, 'side', {'side':lines})
    v.dim((-half, radius), (half, radius), (-half,17))
    v.dim((-30.5, 0),(30.5,0),(-30.5,-17))
    v.dim((half,-radius),(half,radius),(34,0),True)
    v.caption(-30.5, -20, 'AR-105   /   SHELL AND A01', f"XY = (v - {SLOTS['lobby']['roomOriginY']:.2f}, w - {D['deckOffset']:g})   ORIGIN AT BARREL CENTER")
    return v


def write_view(bundle, name, view):
    data = view.save()
    item = ZipInfo(name+'.dxf', tuple(map(int, CONFIG['issued'].split('-'))) + (0,0,0))
    bundle.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(name, len(view.msp), 'entities', len(data), 'bytes', flush=True)


def save(directory):
    with ZipFile(OUT/'arcadia-a-dxf.zip', 'w') as bundle:
        def write(name, v):
            write_view(bundle, name, v)
        write('ar-101-axial', rotor_view())
        write('ar-104-spine', bus_view())
        write('ar-105-installation', module_view(directory))
        for i, name in enumerate(SLOTS):
            for cut in ['plan','side']:
                write(f'ar-{201+i}-{cut}', room_view(name, cut, directory))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as scratch:
        save(args.cache or Path(scratch))
