# Fan-shaped strelitzia leaves, smaller rosettes and the split fronds in the atrium planters
def planting(base, height, seed, count=12, plumes=False):
    rng = random.Random(seed)
    root = Vector(base)
    z = Vector((0, 0, 1))
    shades = ('leaf_deep', 'leaf', 'leaf_sage')
    blades = [bmesh.new() for _ in shades]
    phase = rng.uniform(0, 2 * pi)

    def surface(bm, previous, points):
        edge = [bm.verts.new(p) for p in points]
        if previous:
            for j in range(len(edge) - 1):
                bm.faces.new((previous[j], previous[j+1], edge[j+1], edge[j])).smooth = True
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
        steps = 10 if plumes else 8
        for j in range(steps + 1):
            t = j / steps
            center = elbow + out * (extent * (t * .8 + t * t * .2)) + z * (reach * t - curve * t ** 2.5) + side * curl * t * t
            tangent = (out * (extent * (.8 + .4 * t)) + z * (reach - 2.5 * curve * t ** 1.5) + side * (2 * curl * t)).normalized()
            normal = tangent.cross(side).normalized()
            across = side * math.cos(twist * t) + normal * math.sin(twist * t)
            fold = tangent.cross(across).normalized()
            w = width * (max(0, math.sin(pi * (t ** .87))) ** .675 + .021 * (1.46 - t))
            edges = []
            for sign in (-1, 1):
                split = .36 if plumes and j in (4, 6, 8) and (j + i + sign) % 3 else 1
                edges.append(center + w * split * (across * sign * rng.uniform(.91, 1.08) + fold * (.315 + .105 * math.sin(j * 2 + sign * i)) + tangent * .26))
            prev = surface(bm, prev, [edges[0], center, edges[1]])
    for tint, blade in zip(shades, blades):
        if blade.faces: finish('strelitzia', blade, tint, 'props', keep_normals=True)
        else: blade.free()
