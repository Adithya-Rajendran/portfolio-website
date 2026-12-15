# Instanced geometry, Cycles exposure and camera data for the orbital approach.
from collections import defaultdict
import gzip
import math
import json
from pathlib import Path
import struct
import sys

import bpy
import numpy as np
from mathutils import Matrix

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from assembly import radial, tangent
from exterior import occlusion, setup
from model import SLOTS, SPIN, STRUCT, geometry, polar
from visual import Model, PALETTE, V, X, Y, Z


class Flight(Model):
    def __init__(self, detail):
        super().__init__(True, detail)
        self.batches = defaultdict(list)
        self.spans = defaultdict(list)

    def instance(self, kind, n, center, size, basis, color, ratio=0):
        orientation = Matrix(basis).transposed()
        if orientation.determinant() < 0:
            orientation.col[2] *= -1
        if abs(orientation.determinant()-1) > .001:
            raise ValueError('Skewed basis for ' + self.tag)
        rotation = orientation.to_quaternion()
        sign = {'A': 1, 'B': 2}.get(self.tag[0], 0)
        record = bytearray(struct.pack('<3h3H4hHBB6Bxx',
            *(round(v * 128) for v in center), *(max(1, round(r * 256)) for r in size),
            *(round(v * 32767) for v in (rotation.x, rotation.y, rotation.z, rotation.w)),
            round(ratio * 65535), self.colors[color], sign, *([240]*6)))
        self.batches[(kind, n)].append(record)
        self.spans[self.tag].append((kind, n, record))

    def box(self, c, dims, color, basis=(X, Y, Z)):
        self.instance(0, 0, c, [x/2 for x in dims], basis, color)
        super().box(c, dims, color, basis)

    def turn(self, base, axis, sections, color, n, closed=False):
        u = axis.cross(X if abs(axis.x) < .8 else Y).normalized()
        basis = u, axis.cross(u), axis
        radius = sections[0][1]
        if self.detail:
            close = 65 < abs(base.x) < 73 and 2.5 <= radius <= 13.2
            n = min(48, max(36, n)) if close else min(n, 24 if radius <= 6.5 else 48 if radius <= 14 else 64)
        else:
            n = min(n, 12 if radius <= 4.7 else 16 if radius <= 8 else 20 if radius <= 14 else 28)
        if len(sections) == 7:
            self.instance(3, n, base, (radius, radius, sections[-1][0]), basis, color)
        else:
            length = sections[1][0]
            ratio = sections[2][1]/radius if closed else 0
            assert len(sections) == (4 if closed else 2) and radius == sections[1][1] and 0 <= ratio < 1
            self.instance(2 if closed else 1, n, base + axis * (length/2), (radius, radius, length/2), basis, color, ratio)
        super().turn(base, axis, sections, color, n, closed)

    def rims(self):
        super().rims()
        n = STRUCT['bays']
        outer = STRUCT['rimAxial']
        for rotor in SPIN['rotors']:
            self.tag = rotor['id'] + 'R0'
            x = rotor['sign'] * STRUCT['plane']
            light = 'ice' if rotor['sign'] == 1 else 'sunlit'
            for i in range(n):
                theta = rotor['phase'] + (i+.5) * 360/n
                v, t = V(radial(theta)), V(tangent(theta))
                basis = (X, v, t)
                for side in [-1, 1]:
                    plate = (x + side*(outer+.11))*X + 239.18*v
                    self.box(plate + 9.5*t, (.13, .66, .56), 'marker' if i%4 == 0 else 'lamp', basis)
                    strip = (x + side*7.1)*X + 236.84*v
                    if self.detail:
                        for k in range(-2, 3):
                            p = strip + k*4.13*t
                            self.box(p, (1.75, .54, 3.95), 'charcoal', basis)
                            if (i+k)%3:
                                self.box(p - .36*v, (.61, .24, 3.14), 'lamp' if i%17 == 11 else light, basis)
                            p = p + side*3.6*X
                            self.box(p + .19*v, (5.11, .41, 3.91), 'porcelain' if (i+k)%5 else 'wool', basis)
                            top = p + 3.61*v
                            self.box(top, (5.16, .55, 3.91), 'wool' if (i+k)%4 else 'graphite', basis)
                    elif i%3:
                        self.box(strip - .07*v, (.8, .22, 12.4), 'lamp' if i%17 == 11 else light, basis)

    def pressure_modules(self):
        super().pressure_modules()
        for slot in SLOTS.values():
            self.tag = slot['id']
            c = X*slot['x'] + V(radial(slot['angle']))*geometry()['moduleAxisRadius']
            light = 'ice' if slot['sign'] == 1 else 'sunlit'
            for side in [-1, 1]:
                end = c + X*side*STRUCT['barrel']/2
                self.band(end + X*side*6.49, X, 3.49, .18, light, 36, 3.19)
                if side == slot['sign']:
                    self.plate(end, side, light)
                if self.detail:
                    continue
                for i in range(12):
                    a = slot['angle'] + 30*i
                    v, t = V(radial(a)), V(tangent(a))
                    self.box(end + X*side*5.19 + 7.73*v, (.44, 1.32, 3.1), 'graphite', (X, v, t))
                    if i%2:
                        self.box(end + X*side*5.49 + 7.73*v, (.23, .5, 2.3), light, (X, v, t))
                self.band(c + X*side*3.18, X, 13.13, .52, light, 28, 12.84)

    def collect(self, group, ao):
        i = 0
        for kind, n, record in self.spans[group]:
            def group_mean(length):
                nonlocal i
                i += length
                return ao[i-length:i].mean()
            if kind == 0:
                values = [group_mean(4) for k in range(6)]
            elif kind == 3:
                values = [group_mean(n*4) for k in range(6)]
                i += 2*n
            else:
                values = [group_mean(n) for k in range(4)]
                if kind == 1:
                    values.extend([group_mean(n), group_mean(n)])
                else:
                    top = group_mean(n*4)
                    i += n*4
                    values.extend([group_mean(n*4), top])
            record[24:30] = bytes(17*round(15*min(1, max(.03, v))) for v in values)
        if i != len(ao):
            raise ValueError(f'Exposure count differs for {group}. Expected {i}, received {len(ao)}')

    def write(self, file):
        stream = bytearray(struct.pack('<4sHH', b'ARC1', len(PALETTE), len(self.batches)))
        for rgb, rough, metal, *emit in PALETTE.values():
            stream.extend(struct.pack('<6f', *rgb, rough, metal, emit[0] if emit else 0))
        for (kind, n), records in sorted(self.batches.items()):
            stream.extend(struct.pack('<BBH', kind, n, len(records)))
            stream.extend(b''.join(records))
        zipped = gzip.compress(stream, compresslevel=9, mtime=0)
        file.write_bytes(zipped)
        print(file.name, 'instances', sum(map(len, self.batches.values())), 'batches', len(self.batches),
              'bytes', len(stream), 'wire', len(zipped), flush=True)


def camera(name):
    eye, q, lens, shift, down, sun, sky, focus = setup(name)
    def vector(v):
        return [round(a, 8) for a in v]
    return dict(eye=vector(eye), right=vector(q @ X), up=vector(q @ Y), lens=lens, shift=shift,
                earth=vector(down), sun=vector(sun), crop=.75 if name == 'zenith' else 1)


def write(file, samples='0'):
    directory = Path(file).resolve()
    directory.mkdir(exist_ok=True, parents=True)
    modules = {room: [round(c, 6) for c in polar(slot['x'], geometry()['moduleAxisRadius'], slot['angle'])]
               for room, slot in SLOTS.items()}
    frames = dict(portal=camera('portal'), zenith=camera('zenith'), modules=modules,
                  rpm=SPIN['rpm'], hatch=STRUCT['barrel']/2 + STRUCT['head'], port=STRUCT['spineLength']/2+STRUCT['portLength'])
    (directory / 'frames.json').write_text(json.dumps(frames, indent=2)+'\n', encoding='utf8')
    for name, detail in [('approach', False), ('orbital', True)]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        model = Flight(detail)
        model.build()
        if int(samples):
            occlusion(bpy.context.scene, int(samples), model.collect)
        model.write(directory / f'{name}.arc')


if __name__ == '__main__':
    write(*sys.argv[sys.argv.index('--')+1:])
