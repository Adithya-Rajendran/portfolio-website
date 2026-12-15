# Shared analytic components of the Arcadia orbital assembly.
from __future__ import annotations

import math
from typing import NamedTuple

from model import SLOTS, SOLAR, SPIN, STRUCT as D, THERMAL, geometry, polar

Point = tuple[float, float, float]
X = (1.0, 0.0, 0.0)
Y = (0.0, 1.0, 0.0)
Z = (0.0, 0.0, 1.0)
AXES = X, Y, Z


class Part(NamedTuple):
    group: str
    name: str
    shape: str
    finish: str
    a: Point
    b: Point
    sizes: tuple
    axes: tuple = AXES


def delta(a, b):
    return tuple(v - u for u, v in zip(a, b))


def scale(a, n):
    return tuple(u * n for u in a)


def plus(a, *vectors):
    return tuple(sum(c) for c in zip(a, *vectors))


def radial(angle):
    return polar(0, 1, angle)


def tangent(angle):
    return polar(0, 1, angle + 90)


def rod(group, name, finish, a, b, r, bore=0):
    return Part(group, name, 'tube' if bore else 'rod', finish, a, b, (r, bore))


def block(group, name, finish, center, dims, axes=AXES):
    return Part(group, name, 'box', finish, center, center, dims, axes)


def head(group, name, center, sign):
    return Part(group, name, 'head', 'porcelain', center, scale(X, sign), (D['moduleRadius'], D['head']))


def cylinder_x(group, name, finish, x, length, r, bore=0, y=0, z=0):
    return rod(group, name, finish, (x - length/2, y, z), (x + length/2, y, z), r, bore)


def spine():
    group = 'F00'
    yield cylinder_x(group, 'Spine', 'alloy', 0, D['spineLength'], D['spineRadius'])
    for sign in [-1, 1]:
        x = sign * D['spineLength'] / 2
        key = 'Fore' if sign == 1 else 'Aft'
        yield cylinder_x(group, key + ' port', 'porcelain', x + sign * D['portLength'] / 2, D['portLength'], D['portRadius'])
        yield cylinder_x(group, key + ' berth', 'gold', x + sign * (D['portLength'] - 0.7), 1.4, D['portRadius'] + 1.0, D['portRadius'])
        yield cylinder_x(group, key + ' adapter', 'graphite', x - 4 * sign, 8, 8.4, D['spineRadius'])
    for i, x in enumerate((-175, -135, -95, -78, 0, 78, 95, 135, 175)):
        yield cylinder_x(group, f'Node {i+1:02}', 'porcelain', x, 6, 8.5, D['spineRadius'])
    for family, config, color, along, normal in [('PV', SOLAR, 'cells', Y, Z), ('HX', THERMAL, 'ceramic', Z, Y)]:
        for row, x in enumerate(config['stations']):
            for side, direction in enumerate([-1, 1]):
                tag = family + f'{1+row*2+side:02}'
                d = scale(along, direction)
                near = (x, 0, 0)
                start = plus(near, scale(d, D['spineRadius'] - 0.15))
                end = plus(near, scale(d, config['root']))
                yield rod(tag, 'Hinge', 'gold', start, end, 1.1)
                for m in [-1, 1]:
                    yield rod(tag, 'Yoke ' + str(m), 'alloy', plus(start, scale(X, 0.8*m)), plus(end, scale(X, (config['chord']*.42)*m)), .3)
                center = plus(end, scale(d, config['span']/2))
                dims = (config['chord'], config['span'], 0.28)
                yield block(tag, 'Wing', color, center, dims, (X, along, normal if family == 'PV' else scale(normal, -1)))
                for i in [-1, 1]:
                    foot = plus(end, scale(X, i*(config['chord']/2 - .22)), scale(normal, -.28))
                    yield rod(tag, 'Spar ' + str(i), 'alloy', foot, plus(foot, scale(d, config['span'])), .21)


def drum(rotor):
    tag = rotor['id'] + '00'
    x = rotor['sign'] * D['plane']
    yield cylinder_x(tag, 'Transfer drum', 'alloy', x, D['hubSpan'], D['hubOuter'], D['hubInner'])
    for side in [-1, 1]:
        ax = x + side * D['liftAxis']
        edge = x + side * (D['hubSpan']/2 - D['bearingWidth']/2)
        yield cylinder_x(tag, f'Bearing {side}', 'gold', edge, D['bearingWidth'], D['hubInner'], D['spineRadius'])
        for car, theta in enumerate([0, 180]):
            yield block('F00', f'Shuttle {tag}-{side}-{car}', 'amber', polar(ax, D['carRadius'], theta),
                        (D['carLength'], D['carDepth'], D['carWidth']), (X, radial(theta), tangent(theta)))


def pod(slot):
    tag, x, theta = slot['id'], slot['x'], slot['angle']
    axis = geometry()['moduleAxisRadius']
    r, length = D['moduleRadius'], D['barrel']
    _, y, z = polar(x, axis, theta)
    yield cylinder_x(tag, 'Barrel', 'porcelain', x, length, r, y=y, z=z)
    for sign in [-1, 1]:
        abscissa = x + sign * D['liftAxis']
        cap = x + sign * length/2
        end = 'Outer' if sign == slot['sign'] else 'Inner'
        yield head(tag, end + ' head', (cap, y, z), sign)
        low = polar(abscissa, D['spokeLoadRadius'], theta)
        high = polar(abscissa, axis - r, theta)
        yield rod(tag, end + ' radial way', 'porcelain', low, high, D['liftRadius'], D['clearBore']/2)
        for side in [-1, 1]:
            offset = scale(tangent(theta), side * 3.5)
            yield rod(tag, end + ' tie ' + str(side), 'graphite', plus(low, offset, scale(radial(theta), -.4)),
                      plus(high, offset, scale(radial(theta), .52)), .45)
        for j, rho in enumerate([D['spokeLoadRadius'] + 3, axis - r - 3]):
            yield rod(tag, end + ' coupler ' + str(j), 'amber', polar(abscissa, rho - .9, theta),
                      polar(abscissa, rho + .9, theta), 4.3, D['liftRadius'])
        for side in [-1, 1]:
            center = x + sign * (D['rimAxial'] - .55)
            root = plus(polar(center, axis+r-.65, theta), scale(tangent(theta), 3.5*side))
            tip = plus(polar(center, D['rimInner']+.4, theta), scale(tangent(theta), 4*side))
            yield rod(tag, end + ' cradle ' + str(side), 'gold', root, tip, .72)


def rim(rotor):
    tag, x = rotor['id'] + 'R0', rotor['sign'] * D['plane']
    n, half = D['bays'], D['rimAxial'] - .55
    lo, hi = D['rimInner'] + .4, D['rimOuter'] - .4
    def at(i, side, rho):
        return polar(x + half*side, rho, rotor['phase'] + 360*i/n)
    for i in range(n):
        b = f'{i+1:02}'
        for d, edge in [(-1, 'L'), (1, 'R')]:
            prefix = b + edge
            for label, radius in [('inner', lo), ('outer', hi)]:
                yield rod(tag, prefix + ' ' + label, 'porcelain', at(i, d, radius), at(i+1, d, radius), .4)
            yield rod(tag, prefix + ' link', 'alloy', at(i, d, lo), at(i, d, hi), .28)
            yield rod(tag, prefix + ' brace', 'alloy', at(i, d, lo if i%2 else hi), at(i+1, d, hi if i%2 else lo), .22)
        yield rod(tag, b + ' transom', 'graphite', at(i, -1, lo), at(i, 1, lo), .32)
        sign = 1 if i%2 else -1
        yield rod(tag, b + ' shear tie', 'gold', at(i, -sign, hi), at(i+1, sign, hi), .24)


def parts():
    yield from spine()
    for rotor in SPIN['rotors']:
        yield from drum(rotor)
        yield from rim(rotor)
        for room in rotor['locations']:
            yield from pod(SLOTS[room])


if __name__ == '__main__':
    import collections
    all_parts = list(parts())
    print(len(all_parts), 'bodies', collections.Counter(p.group for p in all_parts))
