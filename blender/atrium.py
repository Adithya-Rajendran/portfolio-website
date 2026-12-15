# A01 orientation deck, acoustic vault, service galleries and projection table
exec(open(os.path.join(HERE, 'assets_habitat.py')).read(), globals())
exec(open(os.path.join(HERE, 'assets_tech.py')).read(), globals())

quad('floor_near', [(-FX, Y0, 0), (FX, Y0, 0), (FX, FLOOR_SPLIT, 0), (-FX, FLOOR_SPLIT, 0)], 'floor', 'floorN')
quad('floor_far', [(-FX, FLOOR_SPLIT, 0), (FX, FLOOR_SPLIT, 0), (FX, Y1, 0), (-FX, Y1, 0)], 'floor', 'floorF')
TW = math.degrees(math.acos((WALL_Z - HC) / RL))
RIB_Y = [-5 + 4.11 * k for k in range(8)]
BOUNDARIES = [Y0, *RIB_Y, Y1]
TOP = MEZ_Z + .4


def shell(name, a0, a1, y0, y1, outer, inner, m=None, group=None, step=4, **kw):
    return band(name, profiles.arc(outer, a0, a1, HC, step), profiles.arc(inner, a0, a1, HC, step), y0, y1, m, group, **kw)


def vault_frame(a, y, r):
    return T((0, y, HC), (0, math.radians(a), 0)) @ T((0, 0, r))


def panel_run(side, low, high, visual, group):
    center = (low+high)/2
    for index, (a, b) in enumerate(profiles.panels(low+.131, high-.131, 1.633, .021)):
        for z0, z1 in ((.251, 2.825), (2.848, 4.185)):
            box('liner', side*9.858, side*9.982, a, b, z0, z1, 'ceramic', group, bevel=.023, seg=1)
        for y in (a+.083, b-.083):
            for z in (2.725, 2.944):
                optic('clip', T((side*9.862, y, z)), (0, -side*pi/2, 0), .022, .013, 'titanium', group, 6)
    if visual == 'seat':
        ribbed_inset(wall_M(side, side*9.819, center, 1.486), high-low-.56, 2.663, group)
        seat_bank(T((side*9.224, center, 0), (0, 0, pi if side > 0 else 0)), high-low-.655, group, 3)
        lightbox('reading_pool', (side*8.653, center, 3.837), (side*9.239, center, .78), 1.1, 2.23, 82)
    elif visual == 'tree':
        irrigator(T((side*8.181, center, 0), (0, 0, pi if side > 0 else 0)), .543, .641, 2.991, int(center*31+side*4), group, True)
        for delta in (-1, 1):
            box('tray', side*8.353, side*9.673, center+delta*.675, center+delta*1.445, .048, .479, 'veneer', group, bevel=.061)
            box('tray_mat', side*8.434, side*9.598, center+delta*.736, center+delta*1.4, .455, .525, 'seal', group, bevel=.018)
            planting((side*8.992, center+delta*1.067, .514), .711, int(center*17+delta*23), 9)
    elif visual == 'utility':
        holder = wall_M(side, side*9.786, center, 1.49)
        half = (high-low)/2 - .213
        if half < .733:
            raise ValueError('A relay bay needs room for its side rails')
        box('quick_change', -half, half, -1.307, 1.239, -.035, .025, 'marine', group, M=holder, bevel=.034)
        relay_module(holder @ T((0, -.723, .141)), 7, group)
        for d in (-1, 1):
            handrail(holder @ T((d*(half-.086), 0, .012)), 1.112, grp=group)
            box('utility_lock', d*.027, d*(half-.181), .679, 1.156, .033, .132, 'ceramic', group, M=holder, bevel=.018)
            box('tie', d*.245, d*.359, .709, .761, .128, .141, 'graphite', group, M=holder)
    elif visual == 'water':
        irrigator(T((side*8.481, center+.091, 0), (0, 0, pi if side > 0 else 0)), .651, .72, 2.153, int(center*12+side*112), group)
        handrail(wall_M(side, side*9.848, center+1.279, 1.301), 1.088, grp=group)
    y = center
    for i in range(2):
        optic('can', T((side*8.376, y+i*.528-.266, MEZ_Z)), (pi, 0, 0), .125, .035, 'marine', group)
        lathe('down', [(0, 0), (.096, 0), (.097, .006), (0, .006)], em='panel_day', segs=12, closed=False, M=T((side*8.376, y+i*.528-.266, MEZ_Z-.04)))
    lightbox('soffit', (side*9.177, center, MEZ_Z-.105), (side*9.762, center, 1.793), .413, 2.39, 64, (1., .642, .36))


shell('pressure_liner', -TW-3, TW+3, Y0, Y1, RL+.12, RL, 'marine', 'archC', step=2)
for i, y in enumerate(RIB_Y):
    group = 'archC' if i else 'back'
    shell('transverse_frame', -TW-2, TW+2, y-.246, y+.246, RL+.152, RL-.438, 'ceramic', group, step=3, bevel=.037, seg=1)
    for d in (-1, 1):
        shell('extrusion', -TW-1, TW+1, y+d*.231, y+d*.279, RL-.181, RL-.366, 'satin', group)
        shell('reflected_cove', -64, 64, y+d*.25, y+d*.284, RL-.079, RL-.145, em='wash')
    for a in (-57, -31, 0, 31, 57):
        support = vault_frame(a, y, RL-.431)
        rbox('splice', (.272, .453, .034), support, 'titanium', group, .013, seg=1)
        for d in (-1, 1):
            rbox('cap_screw', (.064, .064, .041), support @ T((0, .157*d, -.024)), 'seal', group)
        if a and i % 2:
            rbox('witness', (.282, .042, .014), support @ T((0, 0, -.023)), 'signal', group)

for i, (y0, y1) in enumerate(zip(BOUNDARIES, BOUNDARIES[1:])):
    a, b = y0+.29, y1-.29
    yc = (a+b)/2
    group = 'back' if i == 0 else 'archC'
    for j, (lo, hi) in enumerate(profiles.panels(a+.029, b-.027, .164, .036)):
        shell('acoustic_leaf', -46, 46, lo, hi, RL-.008, RL-.096, ('veneer', 'burl', 'veneer', 'reed')[j%4], group, step=6)
    for d in (-1, 1):
        shell('spandrel', d*48, d*71, a, b, RL, RL-.115, 'marine', group, bevel=.016, seg=1)
        shell('perimeter_light', d*46.56, d*47.18, a, b, RL-.04, RL-.124, em='wash')
        shell('secondary_rail', d*48.19, d*48.816, a+.027, b-.027, RL-.092, RL-.247, 'satin', group)
        for k in range(2):
            c = d*(63+k*2.12)
            x, z = profiles.arc(RL-.214, c, c+.1, HC)[0]
            tube('trunk', x, z, .073 if k else .105, a, b, 'titanium', group, n=8)
            for y in (a+.18, b-.18):
                tube('coupling', x, z, .094 if k else .126, y, y+.088, 'graphite', group, n=8)
        shell('light_case', d*51, d*57, a+.219, b-.219, RL-.083, RL-.194, 'seal', group)
        shell('diffuser', d*51.62, d*56.38, a+.336, b-.336, RL-.162, RL-.213, em='panel_day')
    if i:
        for d in (-1, 1):
            lightbox('softbox', (d*5.91, yc, 9.434), (d*1.5, yc, .294), 2.21, 2.77, 147, (.854, .912, 1))
    if i in (1, 3, 5, 7):
        shell('daylight_bed', -8.5, 8.5, yc-.67, yc+.67, RL-.091, RL-.215, 'marine', group, bevel=.016, seg=1)
        shell('thermal_frame', -7.126, 7.126, yc-.489, yc+.489, RL-.209, RL-.259, 'satin', group)
        shell('daylight_lens', -6.732, 6.732, yc-.436, yc+.436, RL-.23, RL-.271, em='panel_day')
        for x in (-1, 0, 1):
            shell('lamp_divider', x*4.1-.091, x*4.1+.091, yc-.449, yc+.449, RL-.256, RL-.278, 'titanium', group)

layouts = {-1: ('utility', 'seat', 'tree', 'seat', 'tree', 'seat', 'water', '', ''),
           1: ('utility', 'water', 'seat', 'tree', 'seat', 'seat', 'tree', '', '')}
for side in (-1, 1):
    g = 'archL' if side < 0 else 'archR'
    def sx(x):
        return side*x
    quad('wall_' + g, [(sx(W), Y0, 0), (sx(W), Y1, 0), (sx(W), Y1, WALL_Z+.3), (sx(W), Y0, WALL_Z+.3)], 'marine', g)
    quad('side_deck', [(sx(FX), Y0, 0), (sx(W), Y0, 0), (sx(W), Y1, 0), (sx(FX), Y1, 0)], 'deck', g)
    box('base_track', sx(9.78), sx(10), Y0, Y1, 0, .27, 'marine', g, bevel=.013)
    box('kick_strip', sx(9.769), sx(9.81), Y0, Y1, .237, .256, 'satin', g)
    prism('balcony', [(sx(7.344), MEZ_Z), (sx(W), MEZ_Z), (sx(W), TOP), (sx(6.756), TOP), (sx(6.756), TOP-.266), (sx(7.059), MEZ_Z+.059)],
          'Y', Y0, Y1, 'ceramic', g, bevel=.022)
    box('rim', sx(6.728), sx(6.779), Y0, Y1, TOP-.162, TOP-.044, 'marine', g)
    box('slot', sx(6.716), sx(6.736), Y0, Y1, TOP-.104, TOP-.076, 'satin', g)
    box('indirect', sx(9.617), sx(9.733), Y0, Y1, MEZ_Z-.024, MEZ_Z+.043, em='wash')
    box('shoe', sx(6.815), sx(6.973), Y0, Y1, TOP-.005, TOP+.138, 'titanium', g, bevel=.016)
    box('channel_lamp', sx(6.804), sx(6.833), Y0, Y1, TOP+.047, TOP+.073, em='wash')
    for y in range(-6, 27, 2):
        box('post', sx(6.876), sx(6.953), y-.038, y+.038, TOP+.1, TOP+1.109, 'titanium', g)
        for z in (TOP+.216, TOP+.932):
            box('glass_shoe', sx(6.795), sx(6.916), y-.092, y+.092, z-.055, z+.055, 'satin', g, bevel=.011, seg=1)
            optic('blind_nut', T((sx(6.807), y, z)), (0, -side*pi/2, 0), .031, .038, 'titanium', g, 8)
    quad('FX_glass_' + g, [(sx(6.849), Y0, TOP+.105), (sx(6.849), Y1, TOP+.105), (sx(6.849), Y1, TOP+1.088), (sx(6.849), Y0, TOP+1.088)],
         'chrome', fx='glass', uv=True)
    tube('gallery_rail', sx(6.86), TOP+1.113, .052, Y0, Y1, 'signal', g, n=12)
    for y in RIB_Y:
        box('stanchion', sx(9.208), sx(10.031), y-.176, y+.176, 0, TOP, 'ceramic', g, bevel=.042)
        prism('knee', [(sx(9.327), 2.816), (sx(9.327), 4.259), (sx(7.123), 4.239), (sx(7.123), 4.124), (sx(8.523), 3.874), (sx(9.01), 3.532)],
              'Y', y-.144, y+.144, 'ceramic', g, bevel=.038, seg=1)
        box('sole', sx(9.137), sx(9.895), y-.21, y+.21, -.009, .163, 'titanium', g, bevel=.023)
        handrail(wall_M(side, sx(9.217), y, 1.298), .866, grp=g)
        box('brace', sx(9.186), sx(9.25), y-.175, y+.175, 2.82, 2.964, 'satin', g)
        box('pier', sx(9.272), sx(9.759), y-.247, y+.247, TOP, TOP+.986, 'ceramic', g, bevel=.023)
    for i, visual in enumerate(layouts[side]):
        panel_run(side, BOUNDARIES[i], BOUNDARIES[i+1], visual, g)
    for x in (3.836, 5.733):
        box('aisle_edge', sx(x), sx(x+.038), Y0, 21.04, -.011, .0035, 'satin', g)
    for y in profiles.centers(-5, 21, 13):
        box('route_beacon', sx(5.746), sx(5.777), y-.139, y+.139, -.011, .006, em='mark')
    for x in (7.136, 9.231):
        box('transfer_edge', sx(x), sx(x+.033), 22.981, 25.76, -.008, .004, 'satin', g)
    box('lane_link', sx(3.84), sx(9.26), 20.988, 21.029, -.01, .005, 'satin', g)
    lightbox('lift_task', (sx(8.219), 23.677, 3.974), (sx(8.21), 25.784, 1.947), 1.336, 1.117, 109)
    lightbox('hull_return', (sx(6.484), 21.688, 7.217), (sx(5.986), 26, 5.957), 3.6, 2.917, 149, (.891, .935, 1))
    for y in (5.822, 16.411):
        box('gallery_pot', sx(7.161), sx(7.69), y-.679, y+.679, TOP-.009, TOP+.406, 'veneer', g, bevel=.061)
        box('gallery_root', sx(7.212), sx(7.645), y-.62, y+.62, TOP+.402, TOP+.431, 'seal', g)
        for d in (-1, 1):
            planting((sx(7.363), y+d*.326, TOP+.414), .906, int(y*17+d*5*side), 9)
    box('locker', sx(7.735), sx(8.942), 23.751, 25.425, TOP, TOP+.628, 'ceramic', g, bevel=.084)
    planting((sx(8.047), 24.31, TOP+.625), .78, 20+side, 9)
surveyor('lobby')
well = Vector((-8.37, 7.92, 6.656))
aim = Vector((.327, .269, .087))
beam = lightbox('solar_guide', well, aim, .466, .198, 4290, (1., .663, .419))
beam.data.spread = math.radians(56)
focus = Matrix.Translation(well) @ (aim-well).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
box('guide_body', -.74, .74, -.394, .394, .031, .861, 'marine', 'archL', M=focus, bevel=.051)
box('guide_face', -.614, .614, -.248, .248, .017, .048, em='wash', M=focus)
for d in (-1, 1):
    rod('support', (-8.351, well.y+d*.534, 6.592), (-8.351, well.y+d*.534, 7.678), .044, 'titanium', 'archL')
    for j in (1, 2):
        x = d*(.291*j)
        box('louvre', x-.032, x+.032, -.329, .329, -.361, .008, 'satin', 'archL', M=focus)
for j in (-1, 0, 1):
    y = 6.365+j*.598
    box('rail_stiffener', -6.879, -6.804, y-.039, y+.039, TOP+.115, TOP+1.085, 'titanium', 'archL')

def profile_pts():
    return [(-W, 0), (W, 0), (W, WALL_Z)] + profiles.arc(RL, TW, -TW, HC, 2.5) + [(-W, WALL_Z)]


bm = bmesh.new(); bm.faces.new([bm.verts.new((x, Y0, z)) for x, z in profile_pts()])
face_in(bm); finish('backwall', bm, 'lining', 'back', keep_normals=True)
box('backdoor', -2.4, 2.4, Y0 - .012, Y0 + 0.12, -.017, 4.2, 'wall2', 'back', bevel=0.03)
return_hatch(Y0 + .263, 'A01')
plate(T((0, Y0 + .145, 3.248), (pi / 2, 0, pi)), 'A01', 'ATRIUM', 2.827, 'back')
for side in (-1, 1):
    unit = T((4.925 * side, Y0 + .484, .38), (pi / 2, 0, pi))
    relay_module(unit, 8, 'back')
    relay_module(unit @ T((0, 1.675, 0)), 8, 'back')
    handrail(T((1.629 * side, Y0 + .138, 1.362), (pi / 2, 0, pi)), 1.753, grp='back')
for xx in (-3.6, 3.6):
    box('backlum', xx - 0.5, xx + 0.5, Y0, Y0 + 0.05, 0.6, 6.5, 'lum_cool', 'back')
box('backlum_t', -2.2, 2.2, Y0, Y0 + 0.05, 4.6, 5.2, 'lum_cool', 'back')

def ray_poly(c, a, poly):
    d = (math.cos(a), math.sin(a)); best = 1e9
    for i in range(len(poly)):
        p, q = poly[i], poly[(i + 1) % len(poly)]
        ex, ez = q[0] - p[0], q[1] - p[1]
        den = d[0] * ez - d[1] * ex
        if abs(den) < 1e-9: continue
        t = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den
        u = ((p[0] - c[0]) * d[1] - (p[1] - c[1]) * d[0]) / den
        if t > 0 and -1e-6 <= u <= 1 + 1e-6: best = min(best, t)
    return (c[0] + d[0] * best, c[1] + d[1] * best)
poly = profile_pts(); c2 = (PORTAL_C.x, PORTAL_C.z)
angs = [2 * pi * i / 128 for i in range(128)] + [math.atan2(p[1] - c2[1], p[0] - c2[0]) % (2 * pi) for p in poly]
angs = sorted(set(round(a, 6) for a in angs))
for yy, nm in ((Y1, 'endwall'), (Y1 + 1.2, 'endwall_out')):
    bm = bmesh.new()
    inn = [bm.verts.new((c2[0] + (PORTAL_R + 0.3) * math.cos(a), yy, c2[1] + (PORTAL_R + 0.3) * math.sin(a))) for a in angs]
    out = []
    for a in angs:
        p = ray_poly(c2, a, poly); out.append(bm.verts.new((p[0], yy, p[1])))
    for i in range(len(angs)):
        j = (i + 1) % len(angs)
        bm.faces.new((inn[i], inn[j], out[j], out[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); face_in(bm)
    finish(nm, bm, 'lining', 'archC' if nm == 'endwall' else 'back', keep_normals=True)


for side in (-1, 1):
    entry = T((side * 7.917, Y0 + .277, TOP), (0, 0, pi/2))
    pressure_door('gallery' + str(side), entry, 'back', 'GALLERY', w=1.18, h=2.08, pick=False)
    mark = T((side * 6.084, Y1 - .016, 3.858), (pi / 2, 0, 0))
    stencil('designation', 'ARCADIA' if side < 0 else 'A01', .263 if side < 0 else .331, mark, 'archC', spacing=1.115)
    box('ident_stripe', side*5.102, side*9.961, Y1-.023, Y1+.003, 3.475, 3.558, 'signal', 'archC')
    for k in range(4):
        box('reveal', side*5.942, side*5.958, Y1-.012, Y1+.006, .114+k*.831, .926+k*.831, 'satin', 'archC')
    lightbox('transfer', (side*6.3, 15.5, 6.7), (side*4.98, Y1, 4.9), 3, 3.2, 147)
MP = T(PORTAL_C, (pi / 2, 0, 0))
R = PORTAL_R
lathe('portal_frame', [(R, 0.3), (R + 0.12, 0.45), (R + 0.62, 0.45), (R + 0.78, 0.3), (R + 0.78, -0.05), (R + 0.4, -1.25), (R, -1.25)],
      'marine', 'center', segs=160, M=MP)

lathe('window_ring', [(R+.264, .441), (R+.312, .441), (R+.312, .478), (R+.264, .478)], 'satin', 'center', segs=128, M=MP)
lathe('shade_track', [(R-.029, -.351), (R+.015, -.351), (R+.015, -.447), (R-.029, -.447)], 'titanium', 'center', segs=128, M=MP)
lathe('seal_trim', [(R+.755, .291), (R+.844, .291), (R+.844, .008), (R+.755, .008)], 'satin', 'center', segs=128, M=MP)
for i in range(12):
    a = 2 * pi * (i + 0.5) / 12
    Mc = MP @ Matrix.Rotation(a, 4, 'Z')
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=T((R + 0.42, 0, 0.36)) @ Matrix.Diagonal((0.95, 0.5, 0.36, 1)), verts=bm.verts)
    finish(f'portal_clamp{i}', bm, 'wall2', 'center', bevel=0.03, M=Mc)
    for radial in (R + .146, R + .694):
        for yy in (-.124, .124):
            stud = Mc @ T((radial, yy, .533))
            optic('clamp_socket', stud, (0, 0, 0), .071, .039, 'graphite', 'center', 12)
            optic('clamp_stud', stud @ T((0, 0, .028)), (0, 0, 0), .048, .048, 'titanium', 'center', 6)
    box('stabilizer', R + .29, R + .537, -.202, .202, .501, .561, 'graphite', 'center', bevel=.014, M=Mc)
    for row in range(3):
        x = R + .331 + row * .064
        box('servo_bar', x, x + .037, -.127, .127, .553, .57, m='signal' if row == 0 else 'titanium', grp='center', M=Mc)
lathe('oculus_barrel', [(R, -1.25), (R, -3.4), (R + 0.05, -3.4), (R + 0.05, -1.25)], 'dark', 'center', segs=96, M=MP)
for depth, lip in ((-2.2, 0.16), (-3.4, 0.34)):
    lathe(f'oculus_baffle{-depth}', [(R - lip, depth), (R + 0.05, depth), (R + 0.05, depth - 0.04), (R - lip, depth - 0.04)], 'dark', 'center', segs=96, M=MP)
ROUTES = [['A02  /  PROJECTS', 'projects'], ['A03  /  WRITING', 'writing'], ['B01  /  ABOUT', 'about'],
          ['B02  /  EXPERIENCE', 'experience'], ['B03  /  CONTACT', 'comms']]
for sx_, title, sub_, to, stops in ((1, 'HUB LIFT', 'A   /   B     ALL PODS', '', ROUTES),
                                    (-1, 'LAB ROUTE', 'A02   /   A03', '', ROUTES[:2])):

    pressure_door(f'door{sx_}', T((sx_ * 8.2, Y1 - .22, 0), (0, 0, -pi / 2)), 'center', title, sub_, to, stops=stops)

MD = T(DAIS)
lathe('recess', [(0, -.014), (3.093, -.014), (3.093, .008), (0, .008)], 'marine', 'center', segs=96, closed=False, M=MD)
lathe('flush_line', [(3.039, -.008), (3.079, -.008), (3.079, .011), (3.039, .011)], 'satin', 'center', segs=96, M=MD)
lathe('turntable', [(0, .009), (2.126, .009), (2.276, .117), (2.28, .282), (2.402, .574), (2.4, .728), (2.249, .76), (.81, .76), (.742, .691), (0, .691)],
      'marine', 'center', segs=112, closed=False, M=MD)
lathe('top', [(2.253, .697), (2.446, .689), (2.464, .719), (2.451, .768), (2.238, .797), (2.151, .793), (2.144, .735)],
      'satin', 'center', segs=112, M=MD)
lathe('plane', [(.687, .673), (.762, .721), (2.188, .751), (2.192, .778), (.743, .778), (.687, .731)],
      'glasstop', 'center', segs=96, M=MD)
lathe('indirect', [(2.229, .107), (2.284, .107), (2.284, .126), (2.223, .126)], em='wash', segs=96, M=MD)
for i in range(16):
    a = i * pi / 8
    lathe('removable_panel', [(2.246, .178), (2.311, .166), (2.442, .603), (2.431, .642), (2.337, .635), (2.221, .278)],
          'ceramic' if i%4 else 'titanium', 'center', segs=6, a0=a+.005, a1=a+pi/8-.005, M=MD, bevel=.012, seg=1)
    mount = MD @ Matrix.Rotation(a + pi/16, 4, 'Z')
    if i%4:
        for y in (-.34, .34):
            rbox('retainer', (.026, .079, .105), mount @ T((2.389, y, .521), (0, .291, 0)), 'titanium', 'center', .008)
    else:
        for j in range(7):
            z = .261 + j*.044
            rbox('inlet', (.081, .425, .023), mount @ T((2.307+.047*j/4, 0, z)), 'seal', 'center')
    if i%2 == 0:
        for d in (-1, 1):
            rod('rail_socket', (2.303, d*.22, .759), (2.303, d*.22, .881), .026, 'graphite', 'center', M=mount)
            rod('return', (2.303, d*.22, .873), (2.303, d*.178, .924), .023, 'signal', 'center', M=mount)
        rod('grab', (2.303, -.182, .92), (2.303, .182, .92), .024, 'signal', 'center', M=mount, n=10)
    for j in range(3):
        tick = MD @ Matrix.Rotation(a+j*pi/24, 4, 'Z')
        box('azimuth', 2.759 if j == 0 else 2.853, 2.949, -.01, .01, .005, .012, 'satin', 'center', M=tick)
a_projector(MD @ T((0, 0, .476)))
lathe('holo_lens', [(.601, .714), (.636, .714), (.636, .739), (.601, .739)], em='ice', segs=80, M=MD)
