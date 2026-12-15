# Materials, hardware and surface details of the orbital model in Blender.
import math
from collections import defaultdict

import bpy
from mathutils import Matrix, Vector

from assembly import parts, polar, radial, tangent
from model import CONFIG, SLOTS, SPIN, STRUCT, geometry

V = Vector
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
PALETTE = {
    'porcelain': ((.79, .805, .82), .32, .17), 'wool': ((.5, .53, .54), .54, .05),
    'alloy': ((.43, .49, .55), .32, .79), 'graphite': ((.064, .079, .104), .35, .72),
    'charcoal': ((.019, .025, .036), .28, .42), 'amber': ((.92, .23, .031), .36, .33),
    'gold': ((.92, .55, .18), .24, .8), 'foil': ((.49, .21, .03), .27, .78),
    'cells': ((.019, .046, .13), .24, .56), 'indigo': ((.056, .05, .14), .27, .53),
    'ceramic': ((.58, .69, .72), .48, .25), 'petrol': ((.02, .24, .3), .31, .4),
    'ice': ((.105, .72, 1), .17, .2, 14), 'sunlit': ((1, .36, .07), .13, .1, 13),
    'lamp': ((.87, .94, 1), .18, .1, 28), 'marker': ((1, .058, .014), .2, .1, 55),
    'camera': ((.013, .058, .13), .1, .72), 'aperture': ((.018, .27, .84), .11, .43, .25),
    'gilt': ((.91, .42, .13), .28, .73), 'window': ((1, .75, .38), .27, .31, 4)
}


def material(key):
    mat = bpy.data.materials.new(key)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get('Principled BSDF')
    rgb, rough, metallic, *emit = PALETTE[key]
    mat.diffuse_color = (*rgb, 1)
    for name, data in [('Base Color', (*rgb, 1)), ('Roughness', rough), ('Metallic', metallic)]:
        node.inputs[name].default_value = data
    if emit:
        node.inputs['Emission Color'].default_value = (*rgb, 1)
        node.inputs['Emission Strength'].default_value = emit[0]
    elif key in ('gold', 'foil', 'wool', 'porcelain', 'alloy'):
        nodes, wire = mat.node_tree.nodes, mat.node_tree.links
        noise = nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 12 if key in ('gold', 'foil') else 4
        noise.inputs['Detail'].default_value = 6
        noise.inputs['Roughness'].default_value = .65
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = .35 if key in ('gold', 'foil') else .11
        bump.inputs['Distance'].default_value = .017
        wire.new(nodes.new('ShaderNodeTexCoord').outputs['Object'], noise.inputs['Vector'])
        wire.new(noise.outputs['Fac'], bump.inputs['Height'])
        wire.new(bump.outputs['Normal'], node.inputs['Normal'])
    return mat


class Model:
    def __init__(self, simple=False, detail=False):
        self.simple = simple
        self.detail = detail
        self.groups = defaultdict(lambda: ([], [], [], []))
        self.tag = 'F00'
        self.colors = {key: i for i, key in enumerate(PALETTE)}
        self.materials = {key: material(key) for key in PALETTE}

    def face_set(self, vertices, faces, color, smooth=False):
        pos, indices, colors, normals = self.groups[self.tag]
        offset = len(pos)
        pos.extend(tuple(p) for p in vertices)
        for f in faces:
            indices.append(tuple(i+offset for i in f))
            colors.append(self.colors[color])
            normals.append(smooth)

    def box(self, c, dims, color, basis=(X, Y, Z)):
        u, v, w = [axis * (size/2) for size, axis in zip(dims, basis)]
        coords = [c + i*u + j*v + k*w for k in (-1, 1) for j in (-1, 1) for i in (-1, 1)]
        faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6)]
        self.face_set(coords, faces, color)

    def turn(self, base, axis, sections, color, n, closed=False):
        m = X if abs(axis.x) < .8 else Y
        u = axis.cross(m).normalized()
        v = axis.cross(u)
        radial_vectors = [(math.cos(math.tau*i/n)*u + math.sin(math.tau*i/n)*v) for i in range(n)]
        points = [base + z*axis + r*d for z, r in sections for d in radial_vectors]
        faces = []
        for j in range(len(sections) - (0 if closed else 1)):
            lo, hi = j*n, ((j+1) % len(sections))*n
            faces.extend((lo+i, lo+(i+1)%n, hi+(i+1)%n, hi+i) for i in range(n))
        self.face_set(points, faces, color, True)
        if not closed and sections[0][1] > 0:
            self.face_set(points[:n], [tuple(reversed(range(n)))], color)
        if not closed and sections[-1][1] > 0:
            self.face_set(points[-n:], [tuple(range(n))], color)

    def tube(self, a, b, r, color, n=None, inner=0):
        direction = (b - a).normalized()
        length = (b - a).length
        if n is None:
            n = 64 if r >= 3 else 24 if r > 1 else 10 if r > .21 else 6
            if self.simple:
                n = max(4, n//3)
        if not self.simple and r > 1:
            bvl = min(.11, length/8, (r-inner)/5)
            path = [(0, r-bvl), (bvl, r), (length-bvl, r), (length, r-bvl)]
        else:
            path = [(0, r), (length, r)]
        if inner:
            path.extend([(length, inner), (0, inner)])
        self.turn(a, direction, path, color, n, bool(inner))

    def band(self, center, axis, radius, width, color, n=64, inner=0):
        self.tube(center - axis*(width/2), center + axis*(width/2), radius, color, n, inner)

    def lettering(self, text, center, u, v, size, color='porcelain', spacing=1.15):
        if self.simple:
            return
        model = bpy.data.curves.new(text, 'FONT')
        model.body = text
        model.size = size
        model.align_x = model.align_y = 'CENTER'
        model.space_character = spacing
        model.extrude = .005
        model.materials.append(self.materials[color])
        obj = bpy.data.objects.new(text, model)
        bpy.context.scene.collection.objects.link(obj)
        obj.matrix_world = Matrix.Translation(center) @ Matrix([u, v, u.cross(v)]).transposed().to_4x4()

    def base_parts(self):
        for p in parts():
            self.tag = p.group
            if p.shape == 'box':
                if p.name == 'Wing':
                    self.box(V(p.a), p.sizes, 'graphite', tuple(map(V, p.axes)))
                else:
                    self.box(V(p.a), p.sizes, p.finish, tuple(map(V, p.axes)))
            elif p.shape == 'head':
                r, depth = p.sizes
                n = 6 if self.simple else 32
                outline = [(depth*math.sin(math.pi*.5*i/n), r*math.cos(math.pi*.5*i/n)) for i in range(n+1)]
                self.turn(V(p.a), V(p.b), outline, p.finish, 28 if self.simple else 96)
            else:
                r, inner = p.sizes
                if self.simple and r < .3:
                    continue
                a, b = V(p.a), V(p.b)
                if p.name.endswith(' port'):
                    inner = 2.75
                if p.name == 'Fore berth':
                    b -= .13*X
                if p.name == 'Aft berth':
                    a += .13*X
                self.tube(a, b, r, p.finish, inner=inner)

    def wings(self):
        for key, code, direction, normal in [('solar', 'PV', Y, Z), ('thermal', 'HX', Z, -Y)]:
            data = CONFIG[key]
            span, chord = data['span'], data['chord']
            for row, x in enumerate(data['stations']):
                for edge, side in enumerate([-1, 1]):
                    self.tag = code + f'{1+row*2+edge:02}'
                    a = x*X + side*data['root']*direction
                    basis = (X, direction, normal)
                    for i in range(10):
                        center = a + (i+.5)*side*span/10*direction
                        for s in [-1, 1]:
                            tile = center+s*chord*.25*X
                            if code == 'PV':
                                color = 'cells' if i%3 else 'indigo'
                            else:
                                color = 'ceramic'
                            self.box(tile, (chord/2 - .28, span/10 - .26, .38), color, basis)
                            if self.simple and not self.detail:
                                continue
                            for k in range(1, 10, 2 if self.simple else 1):
                                bar = tile + (k/10 - .5)*(chord/2 - .28)*X + .21*normal
                                self.box(bar, (.032, span/10 - .26, .03), 'alloy', basis)
                            if code == 'PV':
                                for j in range(1, 5):
                                    bar = tile + (j/5-.5)*(span/10-.26)*direction + .21*normal
                                    self.box(bar, (chord/2-.28, .033, .03), 'foil', basis)
                        top = a + (i+1)*side*span/10*direction
                        self.box(top, (chord, .12, .5), 'alloy', basis)
                    self.tube(a, a + side*span*direction, .38, 'gold')
                    if self.simple and not self.detail:
                        continue
                    for i in range(6):
                        self.band(x*X + side*(7 + i*1.5)*direction, direction, 1.6, .8, 'porcelain' if i%2 else 'graphite', 24)

    def stencil(self, code, center, n, u, v, light):
        strokes = {
            'A': [[(-.58, -.82), (-.16, .81), (.16, .81), (.58, -.82)], [(-.39, -.21), (.39, -.21)]],
            'B': [[(-.49, -.82), (-.49, .82), (.32, .82), (.49, .64), (.49, .17), (.3, 0), (.49, -.17),
                   (.49, -.64), (.32, -.82), (-.49, -.82)], [(-.49, 0), (.32, 0)]],
            '0': [[(-.47, -.62), (-.47, .62), (-.27, .82), (.27, .82), (.47, .62), (.47, -.62),
                   (.27, -.82), (-.27, -.82), (-.47, -.62)]],
            '1': [[(-.39, .5), (.08, .82), (.08, -.82)]],
            '2': [[(-.46, .57), (-.24, .82), (.27, .82), (.47, .62), (.47, .28), (-.47, -.58),
                   (-.47, -.82), (.47, -.82)]],
            '3': [[(-.46, .82), (.47, .82), (.47, .58), (-.16, .08), (.27, .08), (.47, -.12),
                   (.47, -.62), (.27, -.82), (-.28, -.82), (-.49, -.59)]],
        }
        for i, letter in enumerate(code):
            anchor = center + .11*n + (i-1)*1.47*u
            for path in strokes[letter]:
                for (x, y), (x1, y1) in zip(path, path[1:]):
                    direction = u*(x1-x) + v*(y1-y)
                    length = direction.length
                    direction.normalize()
                    p = anchor + (x1+x)*.5*u + (y1+y)*.5*v
                    self.box(p, (.082, length+.084, .194), 'lamp', (n, direction, n.cross(direction)))
        self.box(center + .11*n + 1.56*v, (.068, 1.47, .124), light, (n, u, v))
        for j in [-1, 0, 1]:
            self.box(center + .11*n - 1.56*v + .44*j*u, (.086, .27, .18), 'sunlit', (n, u, v))

    def plate(self, end, side, light):
        n, u, v = side*X, side*Y, Z
        center = end + n*6.56
        self.band(center, n, 3.17, .14, 'charcoal', 48)
        self.band(center + .084*n, n, 3.02, .11, 'alloy', 48, 2.89)
        self.stencil(self.tag, center, n, u, v, light)
        if self.simple and not self.detail:
            return
        self.band(end + n*5.77, n, 6.41, .13, 'graphite', 48, 6.15)
        self.band(end + n*4.83, n, 8.75, .09, 'alloy', 48, 8.66)
        self.band(end + n*4.84, n, 9.75, .112, 'alloy', 48, 9.57)
        for j in range(36):
            angle = math.tau * j / 36
            r = math.cos(angle)*v + math.sin(angle)*u
            t = n.cross(r)
            q = end + n*4.88 + r*9.16
            self.box(q, (.16, .23, 1.32), 'graphite', (n, r, t))
            if j%9 in [0, 1, 8]:
                self.box(q + n*.1, (.066, .15, 1.19), 'amber' if j%9 else light, (n, r, t))
            elif j%3 == 0:
                self.box(q + n*.11, (.09, .21, .48), 'wool', (n, r, t))
            a = end + n*4.2 + r*10.22
            b = end + n*1.86 + r*12.65
            self.tube(a, b, .069, 'ceramic', 6)
            if j%3 != 1:
                grip = end + n*3.39 + r*11.34
                k = (.84*n + .54*r).normalized()
                self.box(grip, (.23, 1.32, 1.33), 'wool', (k, t.cross(k), t))
                frame = k, t.cross(k), t
                self.box(grip + k*.13, (.08, 1.13, 1.16), 'porcelain', frame)
                self.box(grip + k*.18 - .26*frame[1], (.058, .24, .83), 'graphite', frame)
                if j%3 == 0:
                    self.box(grip + k*.183 + frame[1]*.29, (.084, .19, .69), 'gilt', frame)
                else:
                    for offset in (-.16, .16):
                        self.box(grip + k*.181 + frame[1]*(.21+offset), (.08, .092, .82), 'alloy', frame)
        self.band(center + .11*n, n, 2.78, .082, 'graphite', 48, 2.74)
        self.band(center - .14*n, n, 4.72, .12, 'gilt', 48, 4.62)
        for j in range(12):
            angle = math.tau * j / 12
            r = math.cos(angle)*v + math.sin(angle)*u
            t = n.cross(r)
            p = center + 3.87*r
            self.box(p + .05*n, (.27, .59, 1.82), 'graphite', (n, r, t))
            self.box(p + .19*n, (.06, .35, 1.56), 'alloy' if j%3 else 'amber', (n, r, t))
            self.box(p + .24*n, (.07, .19, 1.16), 'charcoal', (n, r, t))
            self.band(center + .102*n + 2.55*r, n, .084, .067, 'gold', 6)
            if j%3 == 0:
                self.box(p + .32*n, (.16, .23, .41), light, (n, r, t))

    def pressure_modules(self):
        r, half = STRUCT['moduleRadius'], STRUCT['barrel']/2
        for slot in SLOTS.values():
            self.tag = slot['id']
            v = V(radial(slot['angle']))
            t = V(tangent(slot['angle']))
            center = X*slot['x'] + v*geometry()['moduleAxisRadius']
            sign = slot['sign']
            light, paint = ('ice', 'petrol') if sign == 1 else ('sunlit', 'amber')
            for side in [-1, 1]:
                end = center + X*half*side
                self.band(end, X, r+.15, 1, 'graphite', 48 if self.simple else 96)
                self.band(end + X*side*4.4, X, 9.8, .8, paint, 48 if self.simple else 96)
                self.band(end + X*side*5.67, X, 5.9, 1.12, 'charcoal', 48 if self.simple else 96)
                self.band(end + X*side*6.25, X, 4.7, .36, 'alloy', 48)
                self.band(end + X*side*6.36, X, 4.05, .32, 'graphite', 48)
                if not self.simple or self.detail:
                    for j in range(18):
                        m = math.tau*j/18
                        q, h = math.cos(m)*v + math.sin(m)*t, -math.sin(m)*v + math.cos(m)*t
                        p = end + X*side*6.22 + q*5.29
                        self.box(p, (.24, .25, 1.19), light if j%3 else 'lamp', (X, q, h))
                    for j in range(12):
                        m = math.tau*j/12
                        q, h = math.cos(m)*v + math.sin(m)*t, -math.sin(m)*v + math.cos(m)*t
                        x = end + side*4.76*X + q*7.73
                        self.box(x, (1.05, 1.36, 3.25), 'graphite', (X, q, h))
                        for n in [-1, 0, 1]:
                            target = x + side*.5*X + .96*n*h
                            self.band(target, X, .4, .46, 'gilt', 6 if self.simple else 16)
                            self.band(target + side*.15*X, X, .334, .49, 'camera', 6 if self.simple else 16)
                            self.band(target + side*.27*X, X, .218, .36, 'aperture', 6 if self.simple else 16)
                        self.box(x + side*.49*X - q*.64, (.24, .14, 2.15), 'window', (X, q, h))
                    for j in range(36):
                        m = math.tau*j/36
                        q, h = math.cos(m)*v + math.sin(m)*t, -math.sin(m)*v + math.cos(m)*t
                        a = end + side*.27*X + 13.13*q
                        b = end + side*4.12*X + 10.27*q
                        self.tube(a, b, .091, 'alloy', 8)
                        self.box(a, (.62, .28, .74), 'graphite', (X, q, h))
                        if j%3 == 1:
                            self.box(a+side*.38*X, (.18, .19, .56), light, (X, q, h))
                for k in range(3):
                    self.band(center + X*(half-1.8-k*1.1)*side, X, r+.2, .62, paint if k==1 else 'alloy', 36 if self.simple else 96)
            self.band(center, X, r+.22, 5.3, 'graphite', 32 if self.simple else 96)
            if self.simple and not self.detail:
                continue
            for k in range(24):
                a = math.tau*k/24
                q, h = math.cos(a)*v + math.sin(a)*t, -math.sin(a)*v + math.cos(a)*t
                atlas = (X, q, h)
                position = center + q*(r+.18)
                self.box(position, (3.8, .54, 3.14), 'alloy', atlas)
                self.box(position + q*.33, (2.4, .16, 2.8), 'charcoal', atlas)
                self.box(position + q*.425, (.31, .08, 2.16), light if k%4 else 'lamp', atlas)
                for j in [-1, 1]:
                    for i in range(5):
                        p = position + X*(4.3 + 3.42*i)*j
                        color = ('porcelain', 'wool', 'porcelain', 'alloy')[int((k*23 + i*13 + j*4) % 4)] if (k+i)%4 == 1 else 'porcelain'
                        self.box(p, (3.24, .48, 3.25), color, atlas)
                        if (i == 4 and k%3) or (k%8 == 2 and i == 1):
                            self.box(p + q*.3, (2.2, .13, 2.25), 'graphite', atlas)
                            for step in [-1, 0, 1]:
                                self.box(p + q*.4 + h*step*.53, (1.85, .18, .15), 'alloy', atlas)
                        elif k%5 == 2 and i == 3:
                            self.box(p + q*.3, (2.5, .25, 1.8), paint, atlas)
            for j in [-1, 1]:
                for k in range(3):
                    p = center + j*13.31*t + v*(k-1)*.7
                    self.tube(p - 19*X, p + 19*X, .22, 'gold' if k == 0 else 'graphite')

    def rims(self):
        d = STRUCT
        n, half = d['bays'], d['rimAxial']
        for rotor in SPIN['rotors']:
            self.tag = rotor['id'] + 'R0'
            x = rotor['sign']*d['plane']
            light, paint = ('ice', 'petrol') if rotor['sign'] == 1 else ('sunlit', 'amber')
            offset = 180/n
            for i in range(n):
                theta = rotor['phase'] + 360*i/n + offset
                r, t = V(radial(theta)), V(tangent(theta))
                base = x*X
                frame = (X, r, t)
                def slab(u, radius, z, span, thickness, pitch, color):
                    p = base + r * (radius * math.cos(math.pi/n)) + X*u + t*z
                    self.box(p, (span, thickness, pitch), color, frame)
                def length(rho):
                    return 2*rho*math.sin(math.pi/n)
                lighted = i%6 != 5
                for side in [-1, 1]:
                    slab(side*(half-.5), 239, 0, .7, 3.65, length(239)-.38, 'graphite')
                    slab(side*(half-.11), 239.42, 0, .24, 1.94, length(239)-.65, paint if i%12 in (0, 11) else 'wool')
                    if lighted:
                        slab(side*(half-.1), 237.98, 0, .26, .44, length(239)-.8, light)
                    slab(side*9.7, 240.42, 0, 7.14, .5, length(240)-.4, 'alloy')
                    slab(side*9.7, 237.65, 0, 7.14, .5, length(237)-.4, 'graphite')
                    if self.simple:
                        if self.detail:
                            slab(side*(half+.04), 239.3, 0, .12, .42, 17.9, 'graphite')
                            for z in (-7.2, -3.6, 0, 3.6, 7.2):
                                slab(side*(half+.105), 239.3, z, .12, .21, 2.1, 'window' if (i+side)%4 else 'lamp')
                            slab(side*8.3, 240.95, 0, .51, .06, 20.3, 'gold')
                            for j in [-1, 1]:
                                slab(side*(half-.09), 239.44, j*9.5, .35, 2.36, .6, 'graphite')
                        continue
                    for k in range(5):
                        z = (k-2)*length(239)/5
                        typ = 'porcelain' if (i+k)%5 else 'wool'
                        if i%12 in (0, 11):
                            typ = paint
                        slab(side*10.7, 240.7, z, 5.1, .46, 3.88, typ)
                        slab(side*10.7, 237.28, z, 5.1, .35, 3.88, typ)
                        slab(side*7.1, 237.26, z, 1.54, .3, 3.85, 'charcoal')
                        if (i+k)%5 != 1:
                            slab(side*(half+.025), 239.28, z, .13, .61, 2.87, 'graphite')
                            slab(side*(half+.105), 239.28, z, .12, .31, 2.21, 'window' if (i+k)%6 else 'lamp')
                        if (i+k)%3:
                            slab(side*7.1, 237.05, z, .47, .18, 3.14, 'lamp' if i%17 == 11 else light)
                        if (i+k)%4 == 0:
                            slab(side*10.85, 240.95, z, 3.14, .07, 2.11, 'graphite')
                            for g in range(4):
                                slab(side*10.85, 240.975, z+(g-1.5)*.43, 2.87, .05, .128, 'alloy')
                    slab(side*8.3, 240.95, 0, .51, .06, 20.3, 'gold')
                    for c in range(2):
                        p0 = V(polar(x + side*(5.08+c*.6), 238.36, theta-offset))
                        p1 = V(polar(x + side*(5.08+c*.6), 238.36, theta+offset))
                        self.tube(p0, p1, .237, 'foil' if c == 1 else 'alloy')
                    for j in [-1, 1]:
                        slab(side*(half-.09), 239.44, j*9.5, .35, 2.36, .6, 'graphite')
                        slab(side*(half+.11), 239.7, j*9.5, .09, .4, .32, 'marker' if i%4 == 0 else 'lamp')
                if i%6 in (2, 3):
                    slab(0, 239.1, 0, 10.72, 3.22, 20.19, 'charcoal')
                    for j in [-1, 1]:
                        slab(0, 239.28+j*1.68, 0, 8.7, .19, 6, 'foil')
                    if not self.simple:
                        for v in range(9):
                            for side in [-1, 1]:
                                slab(0, 239.1 + side*1.7, (v-4)*2.1, 8.28, .3, 1.62, 'cells')
                if not self.simple and i%9 == 5:
                    p = base + r * (239.38*math.cos(math.pi/n)) + X*(half+.11)*rotor['sign']
                    self.lettering('ARCADIA    ' + self.tag[0] + f'   {i+1:02}', p, t*(-rotor['sign']), r, 1.43, 'graphite')

    def ways(self):
        d = STRUCT
        tip = geometry()['moduleAxisRadius'] - d['moduleRadius']
        start = d['spokeLoadRadius']
        step = (tip-start)/12
        for slot in SLOTS.values():
            self.tag = slot['id']
            sign = slot['sign']
            paint, light = ('petrol', 'ice') if sign == 1 else ('amber', 'sunlit')
            a = slot['angle']
            q, t = V(radial(a)), V(tangent(a))
            frame = (X, q, t)
            base = X*slot['x']
            for side in [-1, 1]:
                u = base + X*d['liftAxis']*side
                for j in range(12):
                    p = u + q*(start+(j+.5)*step)
                    self.band(p, q, 3.85, 1.11, paint if j%3==2 else 'graphite', 12 if self.simple else 32, d['liftRadius'])
                    if not self.simple or self.detail:
                        for h in [-1, 1]:
                            self.band(p + h*q*.72, q, 2.66, .26, 'alloy', 10 if self.simple else 20, d['liftRadius'])
                            target = p + 3.51*t*h
                            self.box(target, (1.2, 1.8, 1.21), 'alloy', frame)
                            self.box(target + .624*t*h, (.92, .86, .14), light, frame)
                            self.tube(p + step*.5*q + 3.5*t*h, p - step*.5*q + 2.3*t*h, .14, 'alloy')
                            self.tube(p + step*.5*q + X*2.53*h, p - step*.5*q + X*2.53*h, .19, 'foil')
                    if j in (0, 5, 11):
                        for local in [-1, 1]:
                            self.band(p + q*local*3.5, q, 2.41, 4.7, 'alloy' if j==5 else paint, 16 if self.simple else 36, d['liftRadius'])
                for k in ((2, 6, 10) if side == 1 else ()):
                    p = base + q*(start+k*step)
                    self.tube(p - X*(d['liftAxis']-2.16), p + X*(d['liftAxis']-2.16), .57, 'alloy', 10)
                    if not self.simple:
                        self.box(p, (3.2, 2.2, 2.2), 'gold', frame)
                        for direction in [-1, 1]:
                            self.box(p + t*direction*1.11, (1.42, 1.31, .27), light, frame)
                if side == 1:
                    for k in range(3):
                        p = base + q*(start + k*4*step)
                        a0 = 1 if k%2 else -1
                        self.tube(p + a0*X*18.8, p - a0*X*18.8 + 4*step*q, .32, 'alloy', 8)

    def hub(self):
        d = STRUCT
        for rotor in SPIN['rotors']:
            self.tag = rotor['id'] + '00'
            sign = rotor['sign']
            base = sign*d['plane']*X
            paint, light = ('petrol', 'ice') if sign==1 else ('amber', 'sunlit')
            for i in [-1, 1]:
                for j, dr in enumerate([25.3, 23.8, 18.1, 15.8, 14.1, 10.2, 6.6, 4.6, 3.2]):
                    c = paint if j==3 else 'graphite' if j%3 else 'porcelain'
                    self.band(base + i*X*dr, X, 19.6, 1.12, c, 48 if self.simple else 96, d['hubOuter'])
                self.band(base + i*X*5.7, X, 19.82, .36, light, 48, d['hubOuter'])
            if self.simple and not self.detail:
                continue
            for k in range(36):
                a = 10*k
                q, t = V(radial(a)), V(tangent(a))
                p = base + 19.47*q
                frame = (X, q, t)
                self.box(p, (6, 1.25, 3.05), 'porcelain', frame)
                self.box(p + .69*q, (4.16, .26, 2.31), 'charcoal', frame)
                self.box(p + .87*q, (2.83, .11, .25), 'lamp', frame)
                for i in (-1, 1):
                    self.box(p + 11.35*i*X, (8.0, .96, 3), 'foil' if k%3 else 'wool', frame)
                    self.box(p + 13.5*i*X + q*.55, (1.38, .36, 1.86), 'alloy', frame)
        self.tag = 'F00'
        for sign in [-1, 1]:
            end = d['spineLength']/2
            for j in range(5):
                c = X*(end + 2+4*j)*sign
                self.band(c, X, 3.64, .79, 'alloy' if j%2 else 'graphite', inner=d['portRadius'])
            tip = X*(end + d['portLength'] - .28)*sign
            self.band(tip, X, 2.82, .41, 'charcoal')
            self.band(tip + .158*sign*X, X, 2.41, .13, 'alloy')
            self.band(tip + .223*sign*X, X, 2.08, .07, 'graphite')
            for j in range(12):
                q = V(radial(j*30))
                p = X*(end + d['portLength'] - .63)*sign
                self.band(p + q*3.69 + sign*X*.3, X, .24, .66, 'lamp' if j%3 else 'marker', 12)
                if not self.simple:
                    self.tube(p + q*3.0 + sign*X*.18, p + q*3.0 + sign*X*.59, .11, 'gold')
            for j in range(14):
                c = (76 + 8*j)*sign*X
                self.band(c, X, 6.5, .7, 'graphite', inner=d['spineRadius'])
                if self.simple and not self.detail:
                    continue
                for k in range(12):
                    a = 30*k
                    q, t = V(radial(a)), V(tangent(a))
                    p = c + 6.23*q + X*4*sign
                    self.box(p, (6.22, 1.32, 2.96), 'porcelain' if k%4 else 'foil', (X, q, t))
                    self.box(p + q*.8, (4, .38, 1.64), 'alloy', (X, q, t))
                    if (k+j)%3:
                        self.box(p + q*1.01, (3.43, .12, .56), 'window' if k%3 else 'lamp', (X, q, t))

    def build(self):
        self.base_parts()
        self.wings()
        self.rims()
        self.pressure_modules()
        self.ways()
        self.hub()
        for tag, (positions, faces, indices, smooth) in self.groups.items():
            mesh = bpy.data.meshes.new(tag)
            mesh.from_pydata(positions, [], faces)
            mesh.update()
            if self.simple:
                colors = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='CORNER')
                rgb = [m[0] for m in PALETTE.values()]
                data = []
                for index, face in zip(indices, faces):
                    data.extend((*rgb[index], 1.0) * len(face))
                colors.data.foreach_set('color', data)
                mesh.color_attributes.active_color_index = 0
            else:
                for mat in self.materials.values():
                    mesh.materials.append(mat)
                mesh.polygons.foreach_set('material_index', indices)
            mesh.polygons.foreach_set('use_smooth', smooth)
            obj = bpy.data.objects.new(tag, mesh)
            bpy.context.scene.collection.objects.link(obj)
        bpy.context.view_layer.update()
        print('Geometry', sum(len(g[0]) for g in self.groups.values()), 'vertices in', len(self.groups), 'groups', flush=True)
