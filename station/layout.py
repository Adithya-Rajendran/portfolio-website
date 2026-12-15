# Assembly drawings, pressure transfer views and construction sequence.
from __future__ import annotations

import math

from axon import project
from drawing import at, offset, pair, truncate
from model import CONFIG, SLOTS, ROOMS, SPIN, STRUCT as D, SOLAR, SUPPORT, THERMAL, geometry, rotation

G = geometry()
S = rotation()


def register(d, index, fits):
    d.label(24, 30, 'ADITHYA RAJENDRAN     /     INDEPENDENT CONCEPT STUDY', 4.33, 'fore', bold=True, mono=True)
    d.label(22, 57, 'Arcadia Station', 23.4, 'bold', bold=True, max_width=296)
    d.label(24, 72, 'A rotating laboratory for robotic perception in Earth orbit', 6.26, 'pen')
    d.grid(24, 83, 300, 230, 10)
    project(d, (175, 198), .427, labels=True)
    d.label(24, 92, 'AXONOMETRIC', 3.4, 'dull', bold=True, mono=True)
    d.label(24, 100, 'EPOCH  /  0 s', 3.4, 'dull', mono=True)
    d.line((24, 311), (34, 311), 'fore', .86)
    d.label(37, 312, 'A    FORWARD', 3.53, 'fore', bold=True, mono=True)
    d.line((24, 302), (34, 302), 'aft', .86)
    d.label(37, 303, 'B    AFT', 3.53, 'aft', bold=True, mono=True)
    d.field(24, 330, 'Orbit altitude', f"{CONFIG['orbit']['altitudeKm']} km")
    d.field(101, 330, 'Rim diameter', f"{G['rimDiameter']} m")
    d.field(178, 330, 'Crew study', f"{CONFIG['habitat']['crew']} people")
    d.field(255, 330, 'Spin rate', f"±{SPIN['rpm']} rpm")
    d.label(24, 354, 'Exploratory geometry and estimates only. No construction authority or agency affiliation.', 3.92, 'dull')
    d.line((336, 22), (336, 356), 'light', .27)
    d.section(349, 29, 220, '00', 'Drawing register', str(len(index))+' A2')
    d.label(349, 43, 'In the PDF, select a row to open a sheet. The Arcadia mark returns here.', 3.75, 'dull')
    groups = ['Arrangement and installation', 'Pressurized spaces', 'Design studies']
    y = 56
    for group, label in enumerate(groups, 1):
        d.rect(349, y-5.9, 220, 9.8, None, fill='shade')
        d.label(352, y+.3, label.upper(), 3.8, 'bold', bold=True, mono=True)
        d.label(566, y+.3, 'SHEET', 3.48, 'dull', 'right', True, True)
        y += 13
        for i, (code, name, detail, scale) in enumerate(index):
            if not code.startswith(str(group)):
                continue
            color = 'aft' if code in ['204', '205', '206'] else 'fore'
            d.label(352, y, 'AR-'+code, 4.09, color, bold=True, mono=True)
            d.label(389, y, name, 4.48, 'pen', max_width=148)
            d.label(566, y, pair(i+1), 3.93, 'dull', 'right', True, True)
            d.line((349, y+3.45), (569, y+3.45), 'light', .21)
            d.links.append(((349, y-7.4, 569, y+3.45), code))
            y += 11
        y += 6.5
    d.label(349, 321, 'INTERPRETATION', 3.68, 'fore', bold=True, mono=True)
    d.words(349, 331, 219, 'Use written dimensions. NTS means no scale. The STEP file gives the limits of the main parts. The separate AR-400 supplement shows crew facilities and travel paths.', 3.76, 'pen', 5.72)


def shaft(d, a, b, radius, ink='pen', fill='paper', weight=.28):
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = math.hypot(dx, dy)
    x, y = dy/length*radius, -dx/length*radius
    d.polygon([offset(a, x, y), offset(b, x, y), offset(b, -x, -y), offset(a, -x, -y)], ink, weight, fill)


def front(d, center, k, rotors='BA', wings=False, detailed=False, ids=True, phase=0):
    x, y = center
    if wings:
        for sx, sy, span in [(1, 0, SOLAR['span']+SOLAR['root']), (0, 1, THERMAL['span']+THERMAL['root'])]:
            for side in [-1, 1]:
                shaft(d, center, offset(center, sx*span*k*side, sy*span*k*side), .45*k, 'dull', 'field', .22)
    for rotor in rotors:
        fore = rotor == 'A'
        ink, fill = ('fore', 'foreFill') if fore else ('aft', 'aftFill')
        data = SPIN['rotors'][0 if fore else 1]
        base = data['phase'] + phase*data['sign']
        for slot in SLOTS.values():
            if slot['rotor'] != rotor:
                continue
            angle = slot['angle']+phase*data['sign']
            def p(r, t=0):
                return at(at(center, k*r, angle), k*t, angle+90)
            a, b = D['spokeLoadRadius'], G['moduleAxisRadius']-D['moduleRadius']
            for side in [-1, 1]:
                d.line(p(a, 3.5*side), p(b+1, 3.5*side), ink, .22)
            shaft(d, p(a), p(b), k*D['liftRadius'], ink, fill, .28)
            if detailed:
                for i in range(12):
                    r = a+(i+.5)*(b-a)/12
                    shaft(d, p(r-1), p(r+1), k*3.54, ink, 'paper', .31)
            d.line(p(0), p(D['rimOuter']+7), 'rule', .18, 'centre')
            for m in [-1, 1]:
                d.line(p(233, 3.5*m), p(D['rimInner']+.4, 4*m), ink, .51)
            pod = p(G['moduleAxisRadius'])
            d.circle(pod, D['moduleRadius']*k, ink, .48, fill)
            if detailed:
                d.line(p(SPIN['radius'], -12), p(SPIN['radius'], 12), 'pen', .32)
            for r in [10, 5.6]:
                d.circle(pod, r*k, ink, .26)
            d.cross(pod, D['moduleRadius']*k+1.07, 'rule', .2)
            if ids:
                marker = p(D['rimOuter']+22)
                d.line(p(D['rimOuter']+3), marker, ink, .28)
                d.marker(marker, slot['id'], ink, 6.5)
        if rotor == rotors[-1]:
            for r in [D['rimInner'], D['rimOuter']]:
                d.polygon([at(center, k*r, base+i*360/D['bays']) for i in range(D['bays'])], ink, .38)
            for i in range(D['bays']):
                angle = base+i*360/D['bays']
                low = k*D['rimInner']
                high = k*D['rimOuter']
                d.line(at(center, low, angle), at(center, high, angle), ink, .24)
                d.line(at(center, low if i%2 else high, angle), at(center, high if i%2 else low, angle+360/D['bays']), ink, .22)
                if detailed and i%3 == 0:
                    p = at(center, (D['rimInner']-13)*k, angle+180/D['bays'])
                    if i%24 != 0:
                        d.label(p[0], p[1]+1.08, pair(i+1), 2.93, 'dull', 'center', mono=True, backdrop=True)
            d.circle(center, D['hubOuter']*k, ink, .39, fill)
            d.circle(center, D['hubInner']*k, ink, .31, 'paper')
            d.circle(center, D['spineRadius']*k, 'pen', .28, 'shade')
    d.cross(center, D['hubOuter']*k+4.2, 'dull', .2, 'centre')


def side_view(d, center, k):
    x, y = center
    for sign in [-1, 1]:
        c = x+D['plane']*k*sign
        color = 'fore' if sign==1 else 'aft'
        ext = D['rimOuter']*k
        half = G['headToHead']*.5*k
        d.rect(c-half, y-ext, half*2, ext*2, 'rule', .27, 'field', 'phantom')
        d.line((c, y-ext-3), (c, y+ext+3), 'rule', .2, 'centre')
        for loc in [-1, 1]:
            for i in [-1, 1]:
                a = c+D['liftAxis']*k*i
                z = y+sign*ext*loc
                d.line((a, y), (a, z), color, .22, 'hidden')
        for rotor in SLOTS.values():
            if rotor['sign'] != sign:
                continue
            theta = math.sin(math.radians(rotor['angle']))
            length = D['barrel']*k
            radius = D['moduleRadius']*k
            h = D['head']*k
            p = y-G['moduleAxisRadius']*k*theta
            if abs(theta)>.8 or math.cos(math.radians(rotor['angle']))<0:
                for idx in [-1, 1]:
                    xx = c+D['liftAxis']*k*idx
                    shaft(d, (xx, y), (xx, p), k*D['liftRadius'], color, color+'Fill')
                for side in [-1, 1]:
                    d.ellipse((c+side*length/2, p), h, radius, color, .28, color+'Fill')
                d.rect(c-length/2, p-radius, length, 2*radius, color, .34, color+'Fill')
                for dx in (-1, 1):
                    d.line((c+dx*D['liftAxis']*k, p-radius), (c+dx*D['liftAxis']*k, p+radius), color, .2)
                d.line((c-half-2, p), (c+half+2, p), 'rule', .2, 'centre')
        pitch = 360/D['bays']
        edge = (D['rimAxial']-.55)*k
        for direction in [-1, 1]:
            for i in range(D['bays']//4):
                p, q = (y+direction*ext*math.sin(math.radians((i+j)*pitch)) for j in [0, 1])
                if abs(p-q) < .48:
                    continue
                d.line((c-edge, p), (c+edge, p), color, .22)
                sign2 = 1 if i%2 else -1
                d.line((c-edge*sign2, p), (c+edge*sign2, q), color, .22)
            d.line((c-edge, y+ext*direction), (c+edge, y+ext*direction), color, .38)
            d.line((c+edge*direction, y-ext), (c+edge*direction, y+ext), color, .41)
        span = D['hubSpan']*k
        height = D['hubOuter']*k
        d.rect(c-span/2, y-height, span, 2*height, color, .44, color+'Fill')
        d.hatch(c-span/2, y-height, span, 2*height, color, .16, 2, sign==1)
    for station in THERMAL['stations']:
        for sign in [-1, 1]:
            xx = x+station*k
            yy = y+THERMAL['root']*k*sign
            d.line((xx, y), (xx, yy), 'pen', .66)
            chord = THERMAL['chord']*k
            span = THERMAL['span']*k*sign
            d.rect(xx-chord/2, yy, chord, span, 'pen', .31, 'shade')
            for j in range(1, 10):
                vv = yy+j*span/10
                d.line((xx-chord/2, vv), (xx+chord/2, vv), 'rule', .2)
    w = G['axialLength']*k
    shaft(d, (x-w/2, y), (x+w/2, y), k*D['portRadius'], 'pen', 'paper')
    shaft(d, (x-D['spineLength']*k/2, y), (x+D['spineLength']*k/2, y), k*D['spineRadius'], 'pen', 'paper')
    for dx in [-175, -155, -135, -115, -95, -78, 0, 78, 95, 135, 175]:
        d.rect(x+dx*k-1.5, y-8.5*k, 3, 17*k, 'pen', .23, 'shade')
    d.line((x-w/2-5, y), (x+w/2+5, y), 'dull', .24, 'centre')


def arrangement(d):
    d.section(23, 26, 272, '01', 'Axial view   /   from +X', '1:2000')
    d.section(313, 26, 258, '02', 'Side view   /   from −Y', '1:2000')
    a, b, k = (158, 183), (442, 183), .5
    d.grid(28, 53, 260, 260)
    d.grid(322, 53, 240, 260)
    d.cross(a, 127, 'rule', .19, 'centre')
    front(d, a, k, wings=True)
    for theta, label in [(90, '+Z'), (0, '+Y')]:
        p = at(a, 130, theta)
        d.label(p[0]+(8 if theta==90 else 0), p[1]+1, label, 3.6, 'dull', bold=True, mono=True)
    radius = D['rimOuter']*k
    d.dh(a[0]-radius, a[0]+radius, a[1], 330, f"Ø {G['rimDiameter']}   OUTER LIMIT")
    d.arc(a, 89, -16, 63, 'fore', .5, arrow=4)
    d.arc(a, 79, -13, -81, 'aft', .5, arrow=4)
    d.label(210, 131, 'A   +2 rpm', 3.65, 'fore', 'center', True, True, backdrop=True)
    d.label(193, 239, 'B   −2 rpm', 3.65, 'aft', 'center', True, True, backdrop=True)
    d.leader(a, (134, 147), 'F00', align='right')
    d.leader(at(a, 108, 150), (76, 96), '6 × Ø26', 'aft', 'right')
    d.label(25, 43, 'EPOCH  0.0 s    /    REAR RIM COINCIDENT', 3.4, 'dull', mono=True)
    side_view(d, b, k)
    x, y = b
    ca, cb = x-D['plane']*k, x+D['plane']*k
    d.dh(ca, cb, y-radius, 45, f"{2*D['plane']}   PITCH")
    d.dh(x-G['axialLength']*k/2, x+G['axialLength']*k/2, y, 330, f"{G['axialLength']}   PORT TO PORT")
    d.dv(y-radius, y+radius, ca-D['rimAxial']*k, 323, f"Ø {G['rimDiameter']}   SWEPT")
    d.label(560, 184, '+X', 3.8, 'dull', bold=True, mono=True)
    d.leader((x+57.5, y-36), (517, 128), 'HX  /  4', 'pen')
    d.leader((x-77.5, y-3), (372, 156), 'PV  ROOT', 'pen')
    d.leader((ca-15.25, y-65), (391, 104), 'SWEEP', 'aft', 'right')
    d.leader((cb+7, y+74), (498, 273), 'AR0   /   RIM', 'fore')
    d.leader((ca-10, y+110.5), (388, 277), 'B03', 'aft', 'right')
    d.leader((cb+2, y-110.5), (499, 75), 'A01', 'fore')
    d.line((304, 22), (304, 336), 'light', .25)
    d.bar(25, 352, 2000, 100)
    d.label(93, 353, 'DIRECTED ORTHOGRAPHIC VIEWS    /    DIMENSIONS IN METERS', 3.5, 'dull', bold=True, mono=True)
    d.label(313, 353, 'A  FORWARD WHEEL', 3.5, 'fore', bold=True, mono=True)
    d.label(373, 353, 'B  AFT WHEEL', 3.5, 'aft', bold=True, mono=True)
    d.label(433, 353, 'F  FIXED FRAME   •   PV  POWER   •   HX  HEAT', 3.5, 'pen', bold=True, mono=True)


def wheels(d):
    d.section(23, 26, 268, '01', 'Forward wheel   /   from +X', '1:2000')
    d.grid(26, 40, 260, 270)
    c, k = (157, 178), .5
    d.cross(c, 127, 'rule', .2, 'centre')
    front(d, c, k, rotors='A', detailed=True)
    for alpha, bravo in [(90, 210), (210, 330), (330, 450)]:
        for angle in (alpha, bravo):
            d.line(at(c, 17, angle), at(c, 48, angle), 'fore', .23, 'centre')
        d.arc(c, 48, alpha, bravo, 'fore', .27, arrow=3.1)
        d.tip(at(c, 48, alpha+.5), at(c, 48, alpha), 'fore', 3.1)
        p = at(c, 48, (alpha+bravo)/2)
        d.label(*offset(p, 0, 1.22), '120°', 3.7, 'fore', 'center', True, True, backdrop=True)
    d.arc(c, 73, -19, 51, 'fore', .51, arrow=4.4)
    d.label(219, 161, '+2 rpm', 3.74, 'fore', 'center', True, True, backdrop=True)
    d.leader(at(c, k*239, 141), (56, 88), 'AR0', 'pen', 'right')
    d.leader(at(c, k*111, 90), (181, 98), '2 × WAY', 'fore')
    d.leader(c, (128, 167), 'A00', 'pen', 'right')
    d.label(27, 48, 'BAY 01 AT A01', 3.46, 'dull', mono=True)
    d.label(27, 55, 'COUNT +5°', 3.46, 'dull', mono=True)
    d.label(23, 324, 'REFERENCE CONFIGURATION', 3.74, 'fore', bold=True, mono=True)
    d.words(23, 334, 265, 'The aft wheel has the same truss at X = −42 m. Module B01 starts at 30°, which is 60° behind A01. The numbers increase with azimuth on both wheels. The phase difference changes by 24° each second.', 3.8)
    d.line((300, 22), (300, 356), 'light', .26)
    x, y = 325, 91
    scale = 1000/800
    width, length = 2*D['liftAxis']*scale, G['spokeRun']*scale
    d.section(311, 26, 260, '02', 'Paired radial ways', '1:800')
    d.grid(316, 40, 250, 107)
    for side in [-1, 1]:
        yy = y+width*side/2
        shaft(d, (x, yy), (x+length, yy), D['liftRadius']*scale, 'pen', 'shade', .41)
        for i in [-1, 1]:
            d.line((x, yy+i*D['clearBore']*scale/2), (x+length, yy+i*D['clearBore']*scale/2), 'dull', .18, 'hidden')
        for j in [0, 1]:
            xx = x+scale*3+(length-6*scale)*j
            d.rect(xx-.9*scale, yy-4.3*scale, 1.8*scale, 8.6*scale, 'aft', .33, 'aftFill')
        for i in range(12):
            xx = x+(i+.5)*length/12
            d.rect(xx-.56*scale, yy-3.85*scale, 1.12*scale, 7.7*scale, 'fore', .26, 'foreFill')
        d.line((x-2, yy), (x+length+2, yy), 'dull', .22, 'centre')
    for i in range(3):
        xx = x+i*length/3
        off = (width/2-2.2*scale)*(1 if i%2 else -1)
        d.line((xx, y+off), (xx+length/3, y-off), 'rule', .53)
        d.line((xx+length/6, y-off), (xx+length/6, y+off), 'rule', .55)
        d.rect(xx+length/6-1.7, y-1.07, 3.4, 2.14, 'pen', .3, 'shade')
    d.dh(x, x+length, y-width/2-3, 46, f"{G['spokeRun']}   R19 TO R208")
    d.dv(y-width/2, y+width/2, x, 314, '42   AXIAL')
    d.label(x, 139, 'HUB', 3.68, 'dull', bold=True, mono=True)
    d.label(x+length, 139, 'MODULE', 3.68, 'dull', 'right', True, True)
    d.label(x+length/2, 139, 'Ø4.40 ENVELOPE    /    Ø3.60 CLEAR', 3.52, 'pen', 'center', True, True)
    d.words(311, 157, 258, 'A radial way connects the drum to a module. Each way contains one lift. Two ties are at offsets of ±3.50 m. The diagonals show the proposed braces. The STEP model shows space for these load paths.', 3.69)
    d.section(311, 184, 128, '03', 'Rim bay', '1:250')
    d.section(453, 184, 118, '04', 'Load path')
    xx, yy = 375, 240
    width = 2*(D['rimAxial']-.55)*4
    chord = G['rimRailChord']*4
    x, y = xx-width/2, yy-chord/2
    d.grid(315, 194, 120, 100)
    for s in [-1, 1]:
        u = xx+width/2*s
        v = yy+chord/2*s
        shaft(d, (u, y), (u, y+chord), G['rimRailRadius']*4, 'pen', 'shade', .4)
        shaft(d, (x, v), (x+width, v), .32*4, 'pen', 'shade', .4)
    shaft(d, (x, y), (x+width, y+chord), .24*4, 'aft', 'aftFill', .31)
    for sx in [x, x+width]:
        for sy in [y, y+chord]:
            d.circle((sx, sy), 2.4, 'pen', .34, 'paper')
            d.cross((sx, sy), 3.2, 'rule', .23)
    d.dh(x, x+width, y+chord, 295, f'{width/4:.2f}   RAIL PITCH')
    d.dv(y, y+chord, x, 312, f'{chord/4:.3f}', 'fore')
    d.words(311, 307, 126, f"The view faces the axis. The dimension is at the centerline of the outer rail. At the outer limit, the bay width is {G['rimEnvelopeChord']:.3f} m. The diagonals alternate.", 3.57, 'pen', 5.6)
    d.bar(314, 354, 250, 10)
    d.field(453, 201, 'Per module', f"{S['podForceMN']:.2f} MN", 116, 'fore')
    d.field(453, 223, 'Per way at the root', f"{S['spokeRootMN']:.2f} MN", 116, 'fore')
    d.field(453, 245, 'Rim tension', f"{S['rimTensionMN']:.3f} MN", 116, 'fore')
    d.words(453, 268, 116, 'Each radial way carries half the load of one module. The root load includes the mass of the way. A separate calculation gives the tension in the rim.', 3.81, 'pen', 5.75)
    d.words(453, 305, 116, 'Joint stiffness changes the load on each part. The final dimensions depend on rim deflection, vibration and loads during a failure.', 3.81, 'pen', 5.75)
    d.label(453, 355, 'LOAD ASSUMPTIONS   /   AR-302', 3.57, 'dull', bold=True, mono=True)


def drum_slice(d, center, k):
    x, y = center
    R, r, c = D['hubOuter']*k, D['hubInner']*k, D['spineRadius']*k
    w, b = D['hubSpan']*k/2, D['bearingWidth']*k
    d.rect(x-w-12, y-c, 2*w+24, 2*c, 'pen', .41, 'shade')
    for s in [-1, 1]:
        top = y-R if s < 0 else y+r
        d.rect(x-w, top, w*2, R-r, 'fore', .48, 'foreFill')
        d.hatch(x-w, top, w*2, R-r, 'fore', .21, 3.3)
        edge = x-w if s<0 else x+w-b
        for v in [-1, 1]:
            yy = min(y+v*r, y+v*c)
            d.rect(edge, yy, b, r-c, 'aft', .4, 'aftFill')
            d.hatch(edge, yy, b, r-c, 'aft', .2, 1.94, True)
            xx = x+s*D['liftAxis']*k
            height = D['carDepth']*k
            mid = y+v*D['carRadius']*k
            room = D['carLength']*k
            d.rect(xx-room/2, mid-height/2, room, height, 'pen', .37, 'paper', radius=.96)
            d.rect(xx-room/2+1.63, mid-height/2+1.7, room-3.26, height-3.4, 'dull', .24, 'field', radius=.63)
            d.line((xx, yy-4), (xx, yy+r-c+4), 'dull', .19, 'centre')
    d.line((x-w-15, y), (x+w+15, y), 'dull', .21, 'centre')
    d.line((x, y-R-4), (x, y+R+4), 'dull', .21, 'centre')
    d.dh(x-w, x+w, y-R, y-R-16, f"{D['hubSpan']}   DRUM SPAN")
    d.dh(x-D['liftAxis']*k, x+D['liftAxis']*k, y+R, y+R+13, f"{2*D['liftAxis']}   LANE PITCH")
    d.dv(y-R, y+R, x+w, x+w+19, f"Ø {2*D['hubOuter']}")
    d.dv(y-r, y+r, x-w, x-w-18, f"Ø {2*D['hubInner']}")
    d.label(x, y-c*.42, 'F00   /   FIXED SPINE    Ø12', 3.75, 'bold', 'center', True, True)
    d.label(x, y+(r+c)*.5+1.1, 'TRANSFER GAP    5.00', 3.72, 'dull', 'center', True, True)
    d.label(x, y-(r+R)*.5+1.4, 'A00   /   ROTATING DRUM', 3.82, 'fore', 'center', True, True, backdrop=True)
    d.leader((x+w-b/2, y-(r+c)*.5), (x+42, y-c-7), '2.40   LAND', 'aft', 'right')


def transfer(d):
    d.section(23, 26, 265, '01', 'Longitudinal cut   /   A00', '1:250')
    d.grid(25, 39, 260, 200)
    drum_slice(d, (154, 139), 4)
    d.section(305, 26, 137, '02', 'Car section', '1:80')
    d.grid(311, 40, 130, 130)
    x, y = 373, 207
    k = 12.5
    for radius, label, ink in [(D['hubInner'], 'R11    A00', 'fore'), (D['carRadius'], 'R8.50', 'dull'), (D['spineRadius'], 'R6   F00', 'pen')]:
        d.arc((x, y), k*radius, 66, 114, ink, .51 if ink!='dull' else .27, 'centre' if ink=='dull' else None)
        p = at((x, y), k*radius, 108)
        d.label(p[0], p[1]-2.74, label, 3.11, ink, 'center', True, True, backdrop=True)
    w, h = k*D['carWidth'], k*D['carDepth']
    ay = y-k*D['carRadius']
    top = ay-h/2
    d.rect(x-w/2, top, w, h, 'pen', .52, 'shade', radius=.34)
    d.rect(x-w/2+2.5, top+3.5, w-5, h-7, 'dull', .3, 'paper', radius=2.48)
    d.line((x, top-20), (x, top+h+19), 'dull', .24, 'centre')
    d.dh(x-w/2, x+w/2, top, top-20, f"{D['carWidth']:.2f}")
    d.dv(top, top+h, x+w/2, x+w/2+20, f"{D['carDepth']:.2f}")
    d.label(x, ay+1.22, 'CAR', 3.68, 'bold', 'center', True, True, backdrop=True)
    d.point((x+w/2, top), 'C', (422, 63), 'aft')
    d.point((x, top+h), 'S', (396, 145), 'fore')
    d.label(310, 158, 'RADIAL ↑', 3.2, 'dull', bold=True, mono=True)
    d.label(436, 158, 'TANGENT →', 3.2, 'dull', 'right', True, True)
    d.section(453, 26, 117, '03', 'Axial gap', '1:50')
    d.grid(459, 40, 110, 130)
    x, y = 465, 105
    end = x+4.8*20
    left = x-5
    d.rect(left, y-40, end-left-31, 80, 'pen', .38, 'shade')
    d.rect(left, y-35, end-left-36, 70, 'dull', .27, 'paper')
    d.rect(end-27, y-50, 30, 100, 'aft', .38, 'aftFill')
    d.hatch(end-27, y-50, 30, 100, 'aft', .21, 3.73)
    d.label(492, y+1, 'CAR', 3.84, 'pen', 'center', True, True)
    d.label(end-11, y+1, 'BEARING', 3.4, 'aft', 'center', True, True, turn=-90, backdrop=True)
    d.dh(end-31, end-27, y-50, 46, f"{G['carBearingGap']:.2f}", 'aft')
    d.label(460, 164, 'AXIAL END   /   PARTIAL VIEW', 3.27, 'dull', bold=True, mono=True)
    d.section(305, 185, 265, '04', 'Geometric clearance   /   doors retracted')
    d.table(305, 196, [13, 65, 116, 31, 40], ['ID', 'LOCATION', 'CALCULATION', 'MIN  m', 'STATE'], [
        ['S', 'Stationary wall', '8.50 − 2.00 − 6.00', f"{G['carStaticGap']:.3f}", 'Nominal'],
        ['C', 'Outer corner', '11.00 − √(10.50² + 1.60²)', f"{G['carRotatingGap']:.3f}", 'Nominal'],
        ['L', 'Bearing land', '26.00 − 2.40 − 21.00 − 2.40', f"{G['carBearingGap']:.3f}", 'Nominal']
    ], 10, ['left', 'left', 'left', 'right', 'left'])
    d.section(23, 256, 547, '05', 'Transfer sequence   /   speculative machinery', 'NTS')
    for i, (tag, title, text) in enumerate([
        ('A', 'Fixed entrance', 'The car stops at the fixed entrance. The inner sleeve extends across the gap. Both doors close. The sleeve retracts before the car moves.'),
        ('B', 'Match the speed', f"At the center of the track, the car speed increases to {S['matchSpeedMS']:.2f} m/s. The opposite car acts as a counterweight. Only one car transfers the crew."),
        ('C', 'Drum connection', 'The car stays in line with the radial way. The outer sleeve connects to the drum. Transfer requires checks of relative motion, pressure and seals.'),
        ('D', 'Lift to the deck', 'The crew enters the radial lift. The drum closes. The cars return to the spine. Each lane has a separate lift. Apparent gravity increases with radius.')
    ]):
        xx = 23+i*139
        d.marker((xx+4.5, 274), tag, 'fore')
        d.label(xx+13, 275.7, title, 4.88, 'bold', bold=True, max_width=113)
        d.words(xx, 288, 126, text, 3.78, 'pen', 5.86)
        if i<3:
            d.arrow((xx+115, 274), (xx+131, 274), 'rule', .33, 3.86)
    d.line((23, 326), (570, 326), 'rule', .25)
    d.label(23, 338, 'UNRESOLVED', 3.81, 'aft', bold=True, mono=True)
    d.words(68, 338, 500, 'The space for one car is 4.80 × 3.20 × 4.00 m. The dimensions of the track, seals, doors, drives, brakes and recovery equipment remain open. The design needs checks for deflection and installation tolerances during operation and after a failure.', 3.83, 'pen', 6)
    d.bar(25, 356, 250, 10)
    d.label(82, 356, 'VIEW 01   /   REPEAT AT B00 WITH REVERSED ROTATION', 3.26, 'dull', mono=True)


def utilities(d, fits):
    x, y = 297, 169
    extent, port = D['spineLength']/2, D['portLength']
    end = extent+port
    d.section(24, 26, 546, '01', 'Equipment layout    /    panels unfolded into common view', '1:1000')
    d.grid(27, 42, 540, 240)
    d.label(32, 51, 'XY   /   LOOKING −Z', 3.69, 'dull', bold=True, mono=True)
    d.label(563, 51, 'XZ   /   LOOKING +Y', 3.69, 'dull', 'right', True, True)
    d.label(x, 51, 'X DATUM   0.00', 3.57, 'dull', 'center', True, True)
    d.line((x, 56), (x, 285), 'rule', .22, 'centre')
    for s in [-1, 1]:
        a = x+D['plane']*s
        width = G['headToHead']
        ink = 'fore' if s>0 else 'aft'
        d.rect(a-width/2, 60, width, 216, ink, .28, 'field', 'phantom')
        d.hatch(a-width/2, 60, width, 216, 'light', .15, 4.7, s>0)
        d.label(a, 73, 'A   +42' if s>0 else 'B   −42', 4.22, ink, 'center', True, True, backdrop=True)
        d.label(a, 82, 'SWEEP', 3.53, ink, 'center', True, True, backdrop=True)
        d.label(a, 234, 'TO R241', 3.61, 'pen', 'center', True, True, backdrop=True)
        d.line((a, 89), (a, 227), ink, .23, 'centre')
        d.rect(a-D['hubSpan']/2, y-D['hubOuter'], D['hubSpan'], 2*D['hubOuter'], ink, .46, ink+'Fill')
        d.label(a, y-12.5, ('A' if s>0 else 'B')+'00', 3.75, ink, 'center', True, True)
        d.dh(a-width/2, a+width/2, 276, 291, '61  LIMIT', ink)
    d.dh(x-D['plane']+G['headToHead']/2, x+D['plane']-G['headToHead']/2, 276, 291, '23', 'pen')
    for family, data, ink in [('PV', SOLAR, 'fore'), ('HX', THERMAL, 'aft')]:
        for row, loc in enumerate(data['stations']):
            chord, span, root = data['chord'], data['span'], data['root']
            xx = x+loc
            for edge, sign in enumerate([-1, 1]):
                title = family+pair(2+row*2-edge)
                far = y+sign*(root+span)
                near = y+sign*root
                d.rect(xx-chord/2, near, chord, span*sign, ink, .37, ink+'Fill')
                for side in [-1, 1]:
                    d.line((xx, y), (xx+side*chord*.42, near), 'pen', .41)
                d.line((xx, y), (xx, near), 'pen', 1.12)
                d.line((xx, near), (xx, far), 'pen', .24)
                count = 40 if family=='PV' else 10
                for j in range(1, count):
                    z = near+sign*span*j/count
                    d.line((xx-chord/2, z), (xx+chord/2, z), ink, .24 if j%4 == 0 else .14)
                for f in [-.4, -.25, .25, .4]:
                    dx = chord*f
                    d.line((xx+dx, near), (xx+dx, far), 'rule', .19)
                d.label(xx, (near+far)/2+1.25, title, 3.96, ink, 'center', True, True, backdrop=True)
            d.label(xx, 287, f'{loc:+d}', 3.68, 'dull', 'center', True, True)
            if (family == 'PV' and row == 0) or (family == 'HX' and row == 1):
                sign = -1 if family == 'PV' else 1
                d.dh(xx-chord/2, xx+chord/2, y-root-span, y-root-span-9, str(chord), ink)
                d.dv(y-root-span, y-root, xx+sign*chord/2, xx+sign*(chord/2+14), str(span), ink)
                dim = x+sign*(end+19)
                d.dv(y, y+root, dim, dim, str(root), ink, second=xx+sign*chord/2)
    limit = D['plane']+G['headToHead']/2
    d.dh(x+SOLAR['stations'][-1]+SOLAR['chord']/2, x-limit, 275, 291, f"{fits['utilityStandoffM']:.1f}", 'fore', second=276)
    d.dh(x+limit, x+THERMAL['stations'][0]-THERMAL['chord']/2, 276, 291, '33.5', 'aft', second=267)
    d.rect(x-end, y-D['portRadius'], end*2, D['portRadius']*2, 'pen', .39, 'field')
    d.rect(x-extent, y-D['spineRadius'], extent*2, D['spineRadius']*2, 'pen', .47, 'shade')
    for sign in [-1, 1]:
        d.rect(x+sign*(extent-8), y-8.4, sign*8, 16.8, 'pen', .34, 'paper')
        d.rect(x+sign*(end-1.4), y-4.2, sign*1.4, 8.4, 'pen', .4, 'paper')
    for loc in [-175, -135, -95, -78, 0, 78, 95, 135, 175]:
        d.rect(x+loc-3, y-8.5, 6, 17, 'pen', .29, 'paper')
    d.line((x-end-22, y), (x+end+22, y), 'rule', .25, 'centre')
    d.dh(x-end, x-extent, y-6, y-29, str(port))
    d.dh(x+extent, x+end, y-6, y-29, str(port))
    for sign, name in [(-1, 'AFT   −X'), (1, 'FWD   +X')]:
        d.arrow((x+sign*(end+27), y), (x+sign*(end+53), y), 'fore', .39, 4.1)
        d.label(x+sign*(end+40), y-4, name, 3.72, 'fore', 'center', True, True)
    d.dv(y-D['portRadius'], y+D['portRadius'], x+end, x+end+8, f"Ø{2*D['portRadius']}", 'pen', label_y=y-17)
    d.line((24, 303), (570, 303), 'rule', .27)
    d.field(24, 315, 'PV  /  ±Y pair × two rows', '7,920 m²', 127, 'fore')
    d.words(24, 337, 152, 'Four solar wings have joints at X = −155 m and −115 m. AR-303 gives the power calculation.', 3.67)
    d.field(211, 315, 'F00  /  stationary bus', '380 m', 132)
    d.words(211, 337, 151, 'The ports extend 20 m past each end. The approach path follows the axis. The dashed bands show the path of the modules.', 3.67)
    d.field(397, 315, 'HX  /  ±Z pair × two rows', '11,808 m²', 145, 'aft')
    d.words(397, 337, 169, 'Four radiators have two exposed faces each. Their positions are X = +115 m and +155 m. The vertical axis is +Z. AR-304 gives the heat calculation.', 3.67)


def shell(d, cache):
    import edges
    from plans import glyphs
    room, slot = ROOMS['lobby'], SLOTS['lobby']
    d.section(23, 26, 340, '01', 'Axial section   /   A01 installed', '1:200')
    k, x, y = 5, 191, 130
    d.grid(27, 38, 330, 184)
    def p(u, v):
        return x+u*k, y-v*k
    def local(v, w):
        return p(v-slot['roomOriginY'], w-D['deckOffset'])
    half, h, r = D['barrel']/2, D['head'], D['moduleRadius']
    def arc(orientation):
        pts = []
        for i in range(51):
            angle = math.pi*i/50
            pts.append(p((half+h*math.sin(angle))*orientation, r*math.cos(angle)))
        return pts
    outline = [*arc(1), *reversed(arc(-1))]
    d.polygon(outline, 'bold', .66, 'field')
    decks = SUPPORT['decks']
    bottom = D['deckOffset'] - decks['service']['floor']
    for sign in [-1, 1]:
        a = sign*D['liftAxis']
        xx = x+a*k
        d.line(p(sign*half, r), p(sign*half, -r), 'rule', .24, 'hidden')
        d.rect(xx-D['liftRadius']*k, y-(r+4.2)*k, D['liftRadius']*2*k, 2*D['liftRadius']*k,
               'fore', .43, 'foreFill')
        d.rect(xx-D['clearBore']*k/2, y-(r+4.2)*k, D['clearBore']*k, 2*D['liftRadius']*k,
               'fore', .28, 'paper')
        d.rect(xx-D['liftRadius']*k, y-r*k+2, 2*D['liftRadius']*k, (r+bottom)*k-2, 'fore', .21, 'foreFill', 'hidden')
        d.line((xx, y-(r+4.9)*k), (xx, y+(bottom+.5)*k), 'dull', .23, 'centre')
        d.arrow((xx, y-r*k+6), (xx, y+(bottom-1)*k), 'fore', .41, 3.63)
        d.marker((xx, y-r*k+14), 'L1' if sign>0 else 'L2', 'fore')
    face = D['liftAxis'] - D['liftRadius']
    for name, level in decks.items():
        z = level['floor']-D['deckOffset']
        ink = 'fore' if name=='crew' else 'aft'
        d.line(p(-face,z), p(face,z), ink, .66)
        d.line(p(-18,z+level['height']),p(18,z+level['height']),ink,.24,'hidden')
        d.label(x,y-z*k-5.1,f"{name.upper()} DECK   /   w {level['floor']:+.2f}",3.51,ink,'center',True,True)
    rail = D['rimAxial']-.55
    for sign in [-1, 1]:
        d.line(p(sign*rail, -r+.7), p(sign*rail, -16.4), 'aft', 1.75)
        d.circle(p(sign*rail, -16.4), 2.06, 'aft', .32, 'aftFill')
    d.line(p(-rail, -16.4), p(rail, -16.4), 'pen', 1.25)
    pixel = edges.room('lobby', cache)['side']
    glyphs(d, pixel, local)
    d.line(p(-half-h-2, 0), p(half+h+2, 0), 'dull', .23, 'centre')
    d.line(p(-20, -3), p(20, -3), 'fore', .47)
    d.dh(x-half*k, x+half*k, y-r*k, 40, f"{2*half:g}   BARREL")
    d.dh(x-(half+h)*k, x+(half+h)*k, y, 230, f"{G['headToHead']}   OVER HEADS")
    d.leader(local(29.4, 5.65), (266, 74), 'DISPLAY', 'aft', 'right')
    d.leader(p(25.4, -6), (330, 187), 'HEAD', 'pen')
    d.label(191, 57, 'INBOARD    /    LIFTS TO A00', 3.6, 'fore', 'center', True, True, backdrop=True)
    d.label(190, 220, 'RIM CRADLE', 3.34, 'aft', 'center', True, True)
    d.section(382, 26, 188, '02', 'Transverse envelope', '1:200')
    x, y = 477, 129
    d.grid(387, 38, 180, 180)
    d.circle((x, y), r*k, 'bold', .67, 'field')
    d.circle((x, y), r*k-.95, 'rule', .23)
    deck = y+D['deckOffset']*k
    d.cross((x, y), r*k+6, 'rule', .24, 'centre')
    w = math.sqrt(r*r-D['deckOffset']**2)
    d.line((x-w*k, deck), (x+w*k, deck), 'fore', .7)
    d.label(x, deck+6, 'R224   MAIN', 3.3, 'fore', 'center', True, True, backdrop=True)
    for name,level in decks.items():
        ink = 'fore' if name=='crew' else 'aft'
        span, height = level['width']*k,level['height']*k
        z = deck-level['floor']*k
        d.rect(x-span/2,z-height,span,height,ink,.32,ink+'Fill')
        d.line((x-span/2,z),(x+span/2,z),ink,.66)
        d.label(x,z-height/2+1,f"R{SPIN['radius']-level['floor']:.1f}   {name.upper()}",3.3,ink,'center',True,True)
    d.label(x, y-3, 'R221   BARREL AXIS', 3.33, 'pen', 'center', True, True, backdrop=True)
    half = room['width']/2
    centre, wall = 2.3, 4.6
    radius = room['height']-centre
    angle = math.acos((wall-centre)/radius)
    steps = int(math.degrees(angle)/2.5)
    arch = [(x-half*k, deck), (x-half*k, deck-wall*k)]
    for i in range(-steps, steps+1):
        t = angle*i/steps
        arch.append((x+radius*math.sin(t)*k, deck-(centre+radius*math.cos(t))*k))
    arch.extend([(x+half*k, deck-wall*k), (x+half*k, deck)])
    d.poly(arch, 'fore', .4, 'hidden')
    d.leader(arch[-8], (538, 95), 'A01', 'fore')
    d.arrow((x, y-21), (x, y-45), 'fore', .47, 4)
    d.label(x+4, y-38, '+w', 4, 'fore', bold=True, mono=True)
    d.arrow((x, deck), (x+33, deck), 'fore', .57, 3.7)
    d.label(x+27, deck-3, '+u', 4, 'fore', bold=True, mono=True)
    d.dv(y-r*k, y+r*k, x, 561, f"Ø {2*r}")
    d.dv(y, deck, x-w*k, 400, '3.0', 'fore')
    d.dh(x-half*k, x+half*k, deck, 210, '20   A01 NOMINAL')
    d.label(x, 229, f'VAULT R{radius:.2f}    /    WALL {wall:.2f}    /    PORTALS OMITTED', 3.43, 'dull', 'center', True, True)
    d.section(24, 250, 170, '03', 'Coordinate system')
    d.words(24, 265, 168, 'The room origin is on the deck centerline at v = 0. The sign s is +1 for A and −1 for B. The radial unit vector points out. The tangent points in the direction of increasing azimuth.', 3.7)
    d.table(24, 290, [52, 118], ['AXIS', 'MAPPING'], [
        ['u right', '−s × tangent'], ['v forward', 's × X'], ['w up', '−radial'], ['World X', 's × (42 + v − v₀)'], ['A01 only', f"v₀ = {SLOTS['lobby']['roomOriginY']:.2f} m"]
    ], 9.6, size=3.61)
    d.section(209, 250, 171, '04', 'Access and isolation')
    d.words(209, 265, 170, 'Two lifts at axial offsets of ±21 m serve all three levels. Both front portals of A01 lead to L1. The level rear exit at point 04 leads to L2.', 3.79)
    d.words(209, 295, 170, 'AR-401 to AR-404 in the crew supplement show the proposed landings, cabins, equipment and access. Verify pressure isolation and assisted escape.', 3.79)
    d.bar(212, 350, 200, 10)
    d.label(274, 351, 'VIEWS 01 AND 02', 3.4, 'dull', bold=True, mono=True)
    d.section(395, 250, 175, '05', 'Light-field wall')
    d.words(395, 265, 174, 'Cameras on the end caps supply images to a display. It increases the size of the Moon and keeps the horizon level. The angle of simulated sunlight changes from room to room.', 3.73)
    d.words(395, 295, 174, 'The display removes the need for a 9.2 m opening in the pressure shell. Tests must include delay, glare, visual comfort, loss of tracking and shutter operation.', 3.73)
    d.label(395, 350, 'CONCEPT TECHNOLOGY   /   NO QUALIFICATION DATA', 3.28, 'aft', bold=True, mono=True)


def sequencing(d):
    steps = [
        ('01', 'Establish the spine', 'Join the sections of the spine in the orbital yard. Measure the position of each docking collar. Supply temporary power to the command bus.'),
        ('02', 'Supply power', 'Extend the utility wings in opposite pairs. With the station at rest, check the wing angles. Check heat transfer and energy storage. Test the battery during an eclipse.'),
        ('03', 'Install the drums', 'Install both sets of bearings. Install the transfer cars. Close the return load paths. Test the connections with no crew on board.'),
        ('04', 'Close the rims', 'Use a jig to hold opposite sections in position. Connect the pairs of radial ways. Connect the 72 bays on each wheel. Use external supports during assembly.'),
        ('05', 'Fit the laboratories', 'In the yard, wind each shell around a removable mandrel. Inspect the pressure shell. Install the equipment. Attach three modules of equal mass to each wheel.'),
        ('06', 'Commission in stages', 'With no crew on board, check for leaks. Check the balance. Increase the wheel speeds in steps. Test for resonance and transfer faults. Check rescue access.')
    ]
    d.section(23, 26, 547, '01', 'Proposed assembly sequence   /   concept only', 'NTS')
    for i, (code, name, detail) in enumerate(steps):
        x, y = 24+i%3*185, 37+i//3*145
        d.grid(x, y, 170, 88, 10)
        if i<3:
            project(d, (x+83, y+41), .347, stage=i+1, direction=(.63, -.85, .5), roll=12)
        else:
            project(d, (x+83, y+43), .164, stage=i+1)
        if i==5:
            d.arc((x+83, y+43), 42, -38, 67, 'fore', .49, arrow=4)
            d.arc((x+83, y+43), 42, 210, 120, 'aft', .49, arrow=4)
        if i%3<2:
            d.arrow((x+159, y+43), (x+179, y+43), 'fore', .41, 3.7)
        d.label(x, y+96, code, 5.35, 'fore', bold=True, mono=True)
        d.label(x+16, y+96, name, 5.37, 'bold', bold=True)
        d.words(x, y+106, 165, detail, 3.74, 'pen', 5.6)
    d.line((24, 322), (570, 322), 'rule', .27)
    d.label(24, 334, 'YARD ASSUMPTION', 3.85, 'aft', bold=True, mono=True)
    d.words(83, 334, 487, 'The yard supplies tools, tugs, temporary attitude control, inspection and waste services. The mass and power estimates exclude the yard. The study needs more data about shell manufacture in orbit, joint tests and protection from debris.', 3.89, 'pen', 6.16)


def sheet(d, index, fits, cache):
    fns = {'000': (register, index, fits), '101': (arrangement,), '102': (wheels,), '103': (transfer,),
           '104': (utilities, fits), '105': (shell, cache), '106': (sequencing,)}
    renderer, *inputs = fns[d.code]
    renderer(d, *inputs)
