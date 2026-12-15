# Common flight fittings, pressure partitions, deck clearances and room exports
mat('marine', (.018, .039, .072), .361, .23, coat=.13, var=.062)
mat('lining', (.665, .645, .606), .415, .042, var=.057, seams=(1.512, 1.96, 1.456), seam_w=.008)
mat('veneer', (.285, .128, .059), .429, .07, var=.117)
mat('reed', (.376, .169, .068), .371, .09, var=.12)
mat('burl', (.215, .098, .047), .407, .09, var=.096)
mat('satin', (.421, .358, .272), .362, .73, var=.102)
mat('seal', (.016, .021, .028), .518, var=.066)
mat('deck', (.163, .18, .19), .421, .09, var=.13, seams=(1.2, 1.6, 0), seam_w=.006)
for name, rgb, strength in [('wash', (1, .592, .289), 3.7), ('panel_day', (1, .924, .833), 2.4), ('cue', (1, .354, .087), .96)]:
    EM[name] = (rgb, strength)
    mat('EM_' + name, (0, 0, 0), emis=rgb, estr=strength)


def lightbox(name, loc, target, width, depth, watts, rgb=(1, .753, .532)):
    data = bpy.data.lights.new(name, 'AREA')
    data.shape = 'RECTANGLE'
    data.size = width
    data.size_y = depth
    data.energy = watts
    data.color = rgb
    lamp = bpy.data.objects.new(name, data)
    lamp.location = loc
    lamp.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    lamp.visible_glossy = False
    COL.objects.link(lamp)
    return lamp


def stencil(name, body, size, matrix, group, material='marine', spacing=1.18):
    o = text3d(name, body, size, matrix, spacing=spacing, extrude=.005)
    o.data.materials[0] = MAT[material]
    del o['em']
    o['grp'] = group
    return o


def pressure_door(name, M, grp, title, sub='', to='', w=1.8, h=2.5, stops=None, *, pick=True):
    r = w / 2
    shoulder = .173
    PASSAGES.append((M, w, h))
    def profile(u, t, clip):
        return profiles.jamb(u, t, clip, .002)
    def trim(suffix, outer, inner, d0, d1, finish_name, bevel=0):
        data = profiles.ribbon(outer, inner, d0, d1)
        return finish(name + suffix, mesh_data(data), finish_name, grp, M=M, bevel=bevel, seg=1)
    def part(n, xyz, dims, material=None, bevel=0, em=None):
        return rbox(name + n, dims, M @ T(xyz), material, None if em else grp, bevel=bevel, em=em, seg=2)
    def normal(x, y, z):
        return M @ Matrix(((0, 0, 1, x), (1, 0, 0, y), (0, 1, 0, z), (0, 0, 0, 1)))
    outline = profile(r, h, shoulder)
    stop = profile(r+.065, h+.065, shoulder+.033)
    body = profile(r+.334, h+.338, shoulder+.176)
    trim('_tunnel', body, stop, -.455, .054, 'titanium')
    trim('_seal', stop, outline, -.188, .113, 'seal', .012)
    trim('_rim', body, stop, .032, .183, 'ceramic', .025)
    trim('_groove', profile(r+.288, h+.292, shoulder+.159), profile(r+.271, h+.275, shoulder+.148), .177, .19, 'titanium')
    trim('_lip', profile(r+.093, h+.093, shoulder+.047), stop, .161, .195, 'satin')
    for d in (-1, 1):
        for z in (.218, h-.505, h*.38, h*.67):
            y = d*(r+.179)
            part('_keeper', (.187, y, z), (.038, .139, .168), 'titanium', .015)
            optic('pin', normal(.206, y, z), (0, 0, 0), .04, .015, 'seal', grp, 10)
            optic('drive', normal(.212, y, z), (0, 0, 0), .024, .022, 'satin', grp, 6)
        part('_sensor', (.075, d*(r+.466), 1.313), (.187, .165, .321), 'graphite', .026)
        part('_witness', (.171, d*(r+.466), 1.375), (.017, .087, .032), em='gate')
        part('_tab', (.181, d*(r+.466), 1.256), (.046, .075, .116), 'signal', .014)
    if pick:
        part('_enameled', (.102, 0, h+.514), (.123, w+.36, .382), 'marine', .018)
        for d in (-1, 1):
            part('_locate', (.162, d*(r+.115), h+.516), (.015, .028, .266), 'signal')
        text3d(name + '_name', title, min(.248, (w+.068) / (.824 * len(title))), normal(.169, 0, h+.532), 'sign', 1.08, .004)
        if sub:
            text3d(name + '_sub', sub, .086, normal(.169, 0, h+.392), 'mark', 1.45, .004)
        DOORS.append(dict(c=list(M @ Vector((.3, 0, h/2))), n=list(M.to_3x3() @ Vector((1, 0, 0))),
                          to=to, label=title, **({'stops': stops} if stops else {})))
    part('_lightwell', (.191, 0, h+.209), (.084, w*.59, .12), 'marine', .017)
    part('_lintel', (.232, 0, h+.204), (.008, w*.55, .066), em='panel_day')
    part('_sill', (.039, 0, .003), (.647, w+.53, .006), 'titanium')
    part('_line', (.289, 0, .007), (.039, w, .007), 'signal')
    before = set(COL.objects)
    prism(name + '_leaf', profile(r+.02, h+.012, shoulder), 'X', -.181, .028, 'marine' if pick else 'graphite', grp, M=M, bevel=.025, seg=2)
    border = profiles.jamb(r-.067, h-.068, shoulder, .093, .158)
    trim('_rebate', border, profiles.jamb(r-.085, h-.086, shoulder, .111, .158), .025, .038, 'titanium')
    porthole = normal(.029, 0, 1.663)
    for i, (radius, depth, material) in enumerate(((.233, .056, 'titanium'), (.197, .066, 'seal'), (.176, .077, 'glasstop'))):
        optic('sight', porthole, (0, 0, 0), radius, depth, material, grp, 24)
    for i in range(8):
        a = i * pi / 4
        optic('bezel_socket', porthole @ T((.211*math.cos(a), .211*math.sin(a), .049)), (0, 0, 0), .012, .019, 'graphite', grp, 6)
    handrail(normal(.033, -r+.24, 1.149), .638, grp=grp)
    for z in (.445, h-.438):
        part('_hinge', (.091, r-.016, z), (.109, .241, .124), 'titanium', .019)
        rod('hinge_axle', (.138, r-.051, z-.106), (.138, r-.051, z+.106), .044, 'satin', grp, M=M, n=12)
    part('_nameplate', (.041, 0, 2.082), (.023, .476, .097), 'satin', .009)
    part('_grip', (.057, 0, .958), (.051, .311, .157), 'graphite', .02)
    part('_release', (.096, 0, .964), (.047, .236, .046), 'signal', .014)
    if not pick:
        text3d('egress', title, .15, normal(.046, 0, 1.275), 'gate', 1.136, .004)
    for ob in set(COL.objects) - before:
        ob['leaf'] = name


def return_hatch(y, code, x=0, grp='back'):
    pressure_door('return_' + code, T((x, y, 0), (0, 0, pi/2)), grp, 'EXIT  02', w=1.6, h=2.4, pick=False)


def save_room(key):
    liners = ('wall_arch', 'base_arch', 'dado_arch', 'wash_arch', 'skirt_arch', 'wains', 'bay_plinth', 'backwall', 'drum', 'backdoor', 'endwall', 'base', 'panel0')
    for frame, width, height in PASSAGES:
        removed = 0
        for ob in COL.objects:
            if ob.type == 'MESH' and ob.name.startswith(liners) and len(ob.data.vertices):
                removed += cut_opening(ob, frame, width+.083, height+.054, depth=1.62 if key == 'lobby' else .61)
        if removed == 0:
            raise ValueError('Missing opening at ' + str(frame.translation[:]))
    if os.environ.get('CHECK_ROUTES'):
        plan = json.loads((Path(HERE).parent / 'station' / 'routes.json').read_text())
        room = plan['rooms'][key]
        geometry = triangles(ob for ob in COL.objects if 'leaf' not in ob)
        result = clearance.check(geometry, room['paths'], width=plan['clearWidth'], height=plan['clearHeight'],
                                 turns=room['turns'], diameter=plan['turnDiameter'], pads=[room['service']] if 'service' in room else [])
        print('CHECK', key, json.dumps(result), flush=True)
        if os.environ['CHECK_ROUTES'] == 'strict' and result['hits']:
            raise ValueError('Obstructed route')
    for image in bpy.data.images:
        if image.source == 'FILE' and image.filepath and os.path.isabs(image.filepath):
            image.filepath_raw = '//' + os.path.relpath(image.filepath, HERE).replace(os.sep, '/')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, key + '.blend'), compress=True)
    (Path(HERE) / (key + '.camera.json')).write_text(json.dumps(scene['lobby'].to_dict()), encoding='utf-8')
