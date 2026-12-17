# Broad strelitzia leaves with curved ribs and smaller rosettes for the station planters.
def leaf_surface(name):
    surface = MAT[name].copy()
    g = NT(surface.node_tree)
    inputs = g.nt.nodes['Principled BSDF'].inputs
    base = inputs['Base Color'].links[0].from_socket
    param = g.node('ShaderNodeAttribute', attribute_name='venation')
    coords = g.node('ShaderNodeSeparateXYZ')
    g._set(coords.inputs[0], param.outputs['Vector'])
    wave = g.math('COSINE', coords.outputs[0])
    vein = g.smooth(wave, .58, 1.0)
    tone = g.math('ADD', coords.outputs[1], g.math('MULTIPLY', wave, .06))
    lit = g.mix(vein, (1, 1, 1, 1), (1.39, 1.19, 1.05, 1))
    g._set(inputs['Base Color'], g.vmath('MULTIPLY', g.scale(base, tone), lit))
    return surface


def planting(base, height, seed, count=12, *, plumes=False):
    rng = random.Random(seed)
    root = Vector(base)
    z = Vector((0, 0, 1))
    shades = ('leaf_deep', 'leaf', 'leaf_sage')
    blades = [bmesh.new() for _ in shades]
    veins = [bm.verts.layers.float_vector.new('venation') for bm in blades] if plumes else []
    phase = rng.uniform(0, 2 * pi)

    def surface(bm, previous, points):
        edge = [bm.verts.new(p) for p in points]
        if previous:
            for j in range(len(edge) - 1):
                face = bm.faces.new((previous[j], previous[j+1], edge[j+1], edge[j]))
                face.smooth = True
                if plumes and j == 2:
                    face.material_index = 1
        return edge

    for i in range(count):
        u = (i + rng.uniform(.08, .9)) / count
        phi = phase + i * 2.39996 + rng.uniform(-.22, .22)
        out = Vector((math.cos(phi), math.sin(phi), 0))
        side = z.cross(out)
        scale = height * rng.uniform(.92, 1.07)
        origin = root + out * scale * (.009 + u * .055)
        elbow = origin + (z * (.48 - .265 * u) + out * (.018 + .122 * u)) * scale
        extent = (.19 + .165 * u) * scale
        reach = (.506 - .293 * u) * scale
        curve = (.046 + .213 * u * u) * scale
        curl = rng.uniform(-.077, .077) * scale
        twist = rng.uniform(-.78, .78)
        width = rng.uniform(.062, .099) * scale
        if plumes: width *= 1.45
        rod('petiole', origin, elbow, max(.0035, scale * .0061), 'leaf_stem', 'props', n=6)
        tint = 2 if u < .19 or rng.random() < .13 else (0 if u > .63 else 1)
        bm = blades[tint]
        prev = None
        steps = 21 if plumes else 8
        for j in range(steps + 1):
            t = j / steps
            center = elbow + out * (extent * (t * .8 + t * t * .2)) + z * (reach * t - curve * t ** 2.5) + side * curl * t * t
            tangent = (out * (extent * (.8 + .4 * t)) + z * (reach - 2.5 * curve * t ** 1.5) + side * (2 * curl * t)).normalized()
            normal = tangent.cross(side).normalized()
            across = side * math.cos(twist * t) + normal * math.sin(twist * t)
            fold = tangent.cross(across).normalized()
            if plumes:
                span = width * (.078 - .055*t + .86 * math.sin(pi*t)**.78 * (1.12 - .30*t))
                rib = scale * (.0027 - .0022*t) / span
                ripple = .032 * math.sin(4*pi*t + phi) + rng.uniform(-.005, .005)
                def blade_point(v):
                    arch = v*v * (.19 + v*ripple)
                    return center + span * (across*v + fold*arch + tangent*(.11*v*v))
                sections = (-1, -.54, -rib, rib, .54, 1)
                prev = surface(bm, prev, [blade_point(v) for v in sections])
                for vert, v in zip(prev, sections):
                    spread = abs(v) * (.095 + .056 * math.sin(pi*t) + .011 * v)
                    bands = (t - spread + .026 * v*v) * (19 + i % 6)
                    tone = .83 + .24*math.sin(pi*t) + .1*v - .12*v*v
                    vert[veins[tint]] = (2*pi*bands + phi, tone, 1)
                continue
            w = width * (max(0, math.sin(pi * (t ** .87))) ** .675 + .021 * (1.46 - t))
            edges = []
            for sign in (-1, 1):
                edges.append(center + w * (across * sign * rng.uniform(.91, 1.08) + fold * (.315 + .105 * math.sin(j * 2 + sign * i)) + tangent * .26))
            prev = surface(bm, prev, [edges[0], center, edges[1]])
    for tint, blade in zip(shades, blades):
        if not blade.faces:
            blade.free()
            continue
        plant = finish('strelitzia', blade, tint, 'foliage' if plumes else 'props', keep_normals=True)
        if plumes:
            plant.data.materials[0] = leaf_surface(tint)
            plant.data.materials.append(MAT['leaf_stem'])
