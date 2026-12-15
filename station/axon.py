# Axonometric assembly views and construction stages.
from __future__ import annotations

from functools import lru_cache
import math

import numpy as np
from shapely import MultiPoint

from assembly import parts
from model import SLOTS, STRUCT

ANG = np.linspace(0, math.tau, 40, endpoint=False)
RHO = np.column_stack([np.cos(ANG), np.sin(ANG)])


def unit(v):
    return np.asarray(v)/np.linalg.norm(v)


def frame(direction, roll):
    look = unit(direction)
    right = unit(np.cross((0, 0, 1), look))
    up = np.cross(look, right)
    c, s = math.cos(math.radians(roll)), math.sin(math.radians(roll))
    return np.array((c*right-s*up, -c*up-s*right, look))


def stage_of(p):
    if p.group == 'F00':
        return 3 if p.name.startswith('Shuttle') else 1
    if p.group.startswith(('HX', 'PV')):
        return 2
    if p.group.endswith('00'):
        return 3
    if p.group.endswith('R0') or p.name.endswith('way') or ' tie' in p.name or 'coupler' in p.name:
        return 4
    return 5


@lru_cache
def bodies():
    return list(parts())


def project(d, origin, scale, stage=6, direction=(1, -.79, .49), roll=-17, explode=0, labels=False):
    matrix = frame(direction, roll)
    base = np.asarray(origin)
    def xyz(value, shift=0):
        point = (matrix @ (np.asarray(value)+(shift, 0, 0)))*scale
        point[:2] += base
        return point
    def depth(p):
        if p.shape in ('tube', 'rod'):
            return np.dot(matrix[2], (np.array(p.a)+np.array(p.b))/2)
        return np.dot(matrix[2], p.a)
    def shift(p):
        return explode*(-1 if p.group.startswith('B') else 1 if p.group.startswith('A') else 0)
    ordered = sorted([p for p in bodies() if stage_of(p) <= stage], key=lambda p: depth(p)+shift(p)*matrix[2, 0])
    ink_scale = .78 if scale < .38 else 1
    for part in ordered:
        g, name = part.group, part.name
        if scale < .38 and (name.endswith('link') or 'tie ' in name or 'coupler' in name or 'brace' in name or 'shear tie' in name):
            continue
        if scale < .38 and name.endswith('transom') and int(name[:2]) % 4:
            continue
        color = 'fore' if g[0]=='A' else 'aft' if g[0]=='B' else 'pen'
        fill = color+'Fill' if color != 'pen' else 'shade'
        if part.finish == 'graphite':
            fill = 'shade'
        a = xyz(part.a, shift(part))
        if part.shape == 'box':
            axes = [matrix @ axis*scale*size/2 for axis, size in zip(part.axes, part.sizes)]
            for i in range(3):
                x, y, z = axes[i], axes[(i+1)%3], axes[(i+2)%3]
                c = a+(x if x[2] > 0 else -x)
                d.polygon([c-y-z, c+y-z, c+y+z, c-y+z], color, .27*ink_scale, 'field' if i==2 else fill)
                if i==2 and name=='Wing' and scale>.38:
                    d.multi([(c-y+z*j, c+y+z*j) for j in np.linspace(-.8, .8, 9)], 'rule', .19)
                    d.line(c-z, c+z, 'rule', .19)
            continue
        if part.shape == 'head':
            radius, length = part.sizes
            points = []
            axis = np.array(part.b)
            for t in np.linspace(0, math.pi/2, 12):
                end = a+matrix@axis*scale*length*math.sin(t)
                shell = end[:2]+(RHO @ matrix[:2, 1:].T)*radius*scale*math.cos(t)
                points.extend(shell.tolist())
            contour = MultiPoint(points).convex_hull.exterior.coords
            d.polygon(list(contour), color, .36*ink_scale, fill)
            continue
        b = xyz(part.b, shift(part))
        if a[2] > b[2]:
            a, b = b, a
        rad, bore = (v*scale for v in part.sizes)
        if rad < .45:
            d.line(a, b, color if rad > .185 else 'rule', max(.145, rad*1.12)*ink_scale)
            continue
        u = b-a
        v = np.array([-u[1], u[0], 0.])
        if np.linalg.norm(v) > 1e-7:
            h = unit(v)*rad
        else:
            h = np.array([0, rad, 0])
        narrow = max(.01, min(1., abs(unit(u)[2])))
        angle = math.degrees(math.atan2(h[1], h[0]))
        d.ellipse(a, rad, rad*narrow, color, .29*ink_scale, fill, rot=angle)
        d.polygon([a+h, b+h, b-h, a-h], color, .26*ink_scale, fill)
        d.ellipse(b, rad, rad*narrow, color, .31*ink_scale, fill, rot=angle)
        if bore > .35:
            d.ellipse(b, bore, bore*narrow, color, .21*ink_scale, 'field', rot=angle)
    if labels:
        for room, slot in SLOTS.items():
            a = math.radians(slot['angle'])
            r = 221
            q = xyz((slot['x'], math.cos(a)*r, math.sin(a)*r), slot['sign']*explode)
            p = base+unit(q[:2]-base)*scale*288
            ink = 'fore' if slot['sign'] > 0 else 'aft'
            d.point(q[:2], slot['id'], p, ink, 5.95)
    return xyz
