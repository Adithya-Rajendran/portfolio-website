# Habitable deck drawings, room coordinates and exhibits.
from __future__ import annotations

import math

import edges
from drawing import at, offset, truncate
from model import ROOMS, ROUTES, SLOTS, room_points, transform

SCALES = dict(lobby=125, projects=125, writing=80, about=75, experience=100, comms=100)
PROGRAM = {
    'lobby': (
        'Station model',
        'The model shows the fixed spine and the two wheels. The room directory identifies the six modules.',
        'External cameras supply the image of Earth. The outer lift blocks a direct view.',
        'Both front portals connect to L1. The crew uses the drum and spine to change modules. Point 04 leads to L2.'
    ),
    'projects': (
        'Object identification',
        'The benches flank the central aisle. The integration stand holds a model at the end of the bay.',
        'The camera arm shows a proposed test. Can a second view show whether an object is behind another object?',
        'The project records give the results of the camera test and the detector evaluation.'
    ),
    'writing': (
        'Technical library',
        'A retrieval unit delivers the selected book to the table in front of the display.',
        'Test the range, stop distance and restraint at the dock. Check the manual stop before each trial.',
        'The books contain field notes about GPU memory, Kubernetes and the home lab.'
    ),
    'about': (
        'Private quarters',
        'The assigned resident has a private berth and a view of the Earth display. Use the lower deck for through traffic.',
        'A blackout shade protects sleep. Check the air supply at the pillow and the noise of each fan.',
        'The records describe work on private clouds at Canonical and research on visual perception at SJSU.'
    ),
    'experience': (
        'Navigation records',
        'The central instrument projects a route. Each point on the route identifies a record.',
        'A display above the instrument shows a simulated sky. The radial lift is above the room.',
        'The records give dates for each job and course of study. They also include credentials.'
    ),
    'comms': (
        'Ground contact',
        'The console connects to the ground. Keep the aisle between the side entry and 04 clear.',
        'A relay connects this module to the ground. The space above the terminal is clear for the projection.',
        'The terminal has options for questions about employment, research and joint projects.'
    )
}


def glyphs(d, lines, project):
    for group, ink, thickness in [('edges', 'pen', .235), ('cut', 'bold', .59)]:
        d.multi([[project(*p) for p in line] for line in lines[group]], ink, thickness)


def side(d, name, traces, bounds, color):
    info = ROOMS[name]
    scale = SCALES[name]
    k = 1000/scale
    x0, x1 = bounds[1]
    cx = 418-(x0+x1)*k*.5
    deck = 106 + (bounds[2][0]+bounds[2][1])*k*.5
    d.section(265, 25, 306, '02', 'Longitudinal section   /   S–S', '1:'+str(scale), color)
    d.grid(268, 36, 300, 140)
    def p(v, w=0):
        return cx+v*k, deck-w*k
    glyphs(d, traces['side'], p)
    wall, cap = info['y']
    a, b = p(wall)[0], p(cap)[0]
    d.dh(a, b, deck, deck+12, f'{truncate(cap-wall)}   FLOOR LIMITS', color)
    d.dv(deck-info['height']*k, deck, a, max(260, a-11), f"{truncate(info['height'])}   H", color)
    d.line(p(x0, edges.PLAN_CUT), p(x1, edges.PLAN_CUT), 'aft', .36, 'phantom')
    d.label(a+6, deck-edges.PLAN_CUT*k-1.8, f'PLAN  +{edges.PLAN_CUT:.2f}', 3.12, 'aft', bold=True, mono=True, backdrop=True)
    d.line(p(wall, 0), p(cap, 0), 'fore', .4)
    d.label(b-2, deck+5.83, 'w = 0.00', 3.1, 'fore', 'right', True, True, backdrop=True)
    d.label(567, 40, 'VIEW  −u', 3.06, 'dull', 'right', True, True, backdrop=True)


def floor(d, name, traces, bounds, points, color):
    info = ROOMS[name]
    scale = SCALES[name]
    k = 1000/scale
    v0, v1 = bounds[1]
    cx, cy = 134, 192+(v0+v1)*k*.5
    def p(u, v):
        return cx+u*k, cy-v*k
    d.section(22, 25, 221, '01', 'Deck plan   /   +v up', '1:'+str(scale), color)
    d.grid(22, 36, 220, 310)
    glyphs(d, traces['plan'], p)
    wall, cap = info['y']
    half = info['width']/2
    a, b = p(-half, wall), p(half, cap)
    if info['shape'] == 'round':
        d.circle(p(0, 0), half*k, 'dull', .22, dash='hidden')
        d.dh(a[0], b[0], cy+1, a[1]+14, 'Ø '+truncate(half*2), color)
    else:
        d.dh(a[0], b[0], a[1], a[1]+12, truncate(half*2)+'   u SPAN', color)
        d.dv(b[1], a[1], a[0], a[0]-12, truncate(cap-wall)+'   v SPAN', color)
    y0, y1 = p(0, v0)[1], p(0, v1)[1]
    u = cx+k*edges.SIDE_CUT
    d.line((u, y0+4.4), (u, y1-4.4), 'dull', .27, 'centre')
    for y in [y0+4.4, y1-4.4]:
        d.arrow((u+13.5, y), (u, y), 'dull', .47, 3.6)
        d.label(u+15.25, y+1.11, 'S', 3.35, 'dull', bold=True, mono=True, backdrop=True)
    def location(key):
        return p(*points[key][1][:2])
    eye = location('03')
    origin = p(0, 0)
    d.cross(origin, 5.5, 'fore', .27)
    d.circle(origin, 1.64, 'fore', .38)
    d.point(eye, '03', offset(eye, -19, 1), 'fore')
    d.poly([offset(eye, -8, -13), eye, offset(eye, 8, -13)], 'fore', .26, 'hidden')
    for key in ('01', '05'):
        if key in points:
            q = location(key)
            dx = math.copysign(20 if name == 'lobby' else 10.5, q[0]-cx)
            d.point(q, key, offset(q, dx, -11.5), color)
    q = location('02')
    d.point(q, '02', offset(q, 17.6, -10), 'aft')
    q = location('04')
    d.point(q, '04', offset(q, 23, -9), 'fore')
    half_door = k * ROUTES['doorWidth']/2
    d.line(offset(q, -half_door), offset(q, half_door), 'fore', .53, 'dot')
    for sign in (-1,1):
        d.line(offset(q, sign*half_door, -2.6), offset(q, sign*half_door, 2.6), 'fore', .54)
    d.bar(27, 355, scale, 5 if scale >= 100 else 4)
    d.label(244, 356, 'DECK ORIGIN     u 0   /   v 0', 3.23, 'dull', 'right', True, True)
    d.cross((179, 354.9), 3.5, 'fore', .26)
    d.circle((179, 354.9), 1.64, 'fore', .38)


def position_key(d, name, center, color):
    slot = SLOTS[name]
    r = 18.5
    d.circle(center, r, 'rule', .34)
    d.circle(center, r-1.2, 'rule', .21)
    for other in SLOTS.values():
        selected = other['id'] == slot['id']
        p = at(center, r-1.7, other['angle'])
        ink = color if selected else 'rule' if other['sign'] == slot['sign'] else 'light'
        d.line(center, p, ink, .34)
        d.circle(p, 2.35 if selected else 1.31, ink, .29, ink if selected else 'paper')
    d.circle(center, 1.9, 'rule', .27, 'paper')
    d.arc(center, r+2.75, 80, 80+52*slot['sign'], color, .38, arrow=2.33)
    d.label(center[0], center[1]+26, 'FROM +X', 3, 'dull', 'center', True, True)


def schedule(d, name, fit, points, color):
    info, slot = ROOMS[name], SLOTS[name]
    inks = {'02': 'aft', '03': 'fore', '04': 'fore'}
    rows = [[(k, inks.get(k, color)), tag, *(f'{v:.2f}' for v in p)] for k, (tag, p) in points.items()]
    d.section(265, 199, 147, '03', 'Local coordinates', 'm', color)
    d.table(265, 209, [13, 62, 24, 24, 24], ['ID', 'REFERENCE', 'u', 'v', 'w'], rows, step=42.25/(1+len(rows)),
            align=['left', 'left', 'right', 'right', 'right'], ink=color)
    page = 411 + list(SLOTS).index(name)
    d.label(265, 259, f'04   /   LEVEL EXIT TO L2     •     SEE AR-{page}', 3.15, 'fore', bold=True, mono=True)
    d.label(265, 267, 'Allow 1.50 m width and 2.20 m headroom for travel.', 3.59)
    d.label(265, 273, 'Verify assisted passage and actual door clearance.', 3.59)
    d.section(265, 290, 147, '04', 'Rigid envelope check', 'AR-105', color)
    d.field(265, 304, 'To hull cylinder', f"{fit['radialGapM']:.3f} m", 68, color)
    d.field(341, 304, 'To nearest way', f"{fit['axialGapM']:.3f} m", 69, color)
    d.words(265, 323, 143, 'The gaps start at the nearest mesh vertices. They exclude shell thickness, thermal expansion and assembly tolerances.', 3.65)
    d.label(265, 354, f"{fit['positions']:,} VERTICES   /   S–S AT u +{edges.SIDE_CUT:.3f} m", 3.2, 'dull', mono=True)
    d.section(426, 199, 145, '05', 'Mounting station', slot['id'], color)
    position_key(d, name, (449, 230), color)
    d.field(481, 216, 'Rotor / initial angle', f"{slot['rotor']}    {slot['angle']:03.0f}°", 86, color)
    d.field(481, 236, 'Module plane / X', f"{slot['x']:+.2f} m", 85)
    world = transform(name, *info['feature'])
    d.label(426, 266, '02   /   X, Y, Z AT EPOCH     '+'   '.join(f'{x:+.2f}' if abs(x) > .001 else '0.00' for x in world), 3.32, 'dull', bold=True, mono=True, max_width=143)
    title, use, issue, work = PROGRAM[name]
    d.section(426, 281, 145, '06', title, ink=color)
    y = 295
    for paragraph in [use, issue, work]:
        y = d.words(426, y, 144, paragraph, 3.61, 'pen', 5.4)+3.4
    if y > 368:
        d.warnings.append('Room notes exceed space')


def room_sheet(d, name, fit, cache):
    data = edges.room(name, cache)
    ink = 'fore' if SLOTS[name]['sign'] == 1 else 'aft'
    points = room_points(name)
    d.line((254, 21), (254, 356), 'light', .24)
    floor(d, name, data, fit['deckBoundsM'], points, ink)
    side(d, name, data, fit['deckBoundsM'], ink)
    schedule(d, name, fit, points, ink)
