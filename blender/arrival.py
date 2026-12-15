# Cycles room pictures with the station screens and projections.
import json
import math
from pathlib import Path
import sys
import bpy
from mathutils import Vector


exec(Path(__file__).with_name('device.py').read_text(), globals())


def emissive(path, strength, additive=False, transmission=False):
    material = bpy.data.materials.new(path.stem)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    image = nodes.new('ShaderNodeTexImage')
    image.image = bpy.data.images.load(str(path))
    image.image.alpha_mode = 'CHANNEL_PACKED' if transmission else 'NONE'
    emission = nodes.new('ShaderNodeEmission')
    emission.inputs['Strength'].default_value = strength
    links.new(image.outputs['Color'], emission.inputs['Color'])
    light = emission.outputs[0]
    if additive:
        add = nodes.new('ShaderNodeAddShader')
        transparent = nodes.new('ShaderNodeBsdfTransparent')
        if transmission:
            mask = nodes.new('ShaderNodeMath')
            mask.operation = 'SUBTRACT'
            mask.inputs[0].default_value = 1
            links.new(image.outputs['Alpha'], mask.inputs[1])
            links.new(mask.outputs[0], transparent.inputs['Color'])
        links.new(transparent.outputs[0], add.inputs[0])
        links.new(light, add.inputs[1])
        light = add.outputs[0]
    links.new(light, nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
    return material


def guard_panels(scene):
    panels = [o for o in scene.objects if o.get('fx') == 'glass']
    if not panels:
        return
    glass = bpy.data.materials.new('Gallery safety panel')
    glass.use_nodes = True
    tree = glass.node_tree
    tree.nodes.clear()
    coat = tree.nodes.new('ShaderNodeBsdfAnisotropic')
    coat.inputs['Roughness'].default_value = .129
    coat.inputs['Color'].default_value = (.71, .807, .874, 1)
    transparent = tree.nodes.new('ShaderNodeBsdfTransparent')
    transparent.inputs['Color'].default_value = (.847, .94, .975, 1)
    edge = tree.nodes.new('ShaderNodeLayerWeight')
    edge.inputs['Blend'].default_value = .312
    mix = tree.nodes.new('ShaderNodeMixShader')
    tree.links.new(edge.outputs['Fresnel'], mix.inputs[0])
    tree.links.new(transparent.outputs[0], mix.inputs[1])
    tree.links.new(coat.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], tree.nodes.new('ShaderNodeOutputMaterial').inputs[0])
    for panel in panels:
        panel.data.materials[0] = glass
        panel.hide_render = False
        panel.visible_shadow = False


def service_robot(path):
    bpy.ops.import_scene.gltf(filepath=str(path), import_pack_images=False)
    model, = (o for o in bpy.context.selected_objects if o.type == 'MESH')
    material = model.data.materials[0]
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    components=tree.nodes.new('ShaderNodeSeparateXYZ')
    tree.links.new(tree.nodes.new('ShaderNodeTexCoord').outputs['UV'],components.inputs[0])
    tree.links.new(components.outputs['X'],shader.inputs['Roughness'])
    metal=tree.nodes.new('ShaderNodeMath')
    metal.operation='SUBTRACT'
    metal.inputs[0].default_value=1.
    tree.links.new(components.outputs['Y'],metal.inputs[1])
    tree.links.new(metal.outputs[0],shader.inputs['Metallic'])
    glowing=tree.nodes.new('ShaderNodeMath')
    glowing.operation='GREATER_THAN'
    tree.links.new(metal.outputs[0],glowing.inputs[0])
    glowing.inputs[1].default_value=1.1
    strength=tree.nodes.new('ShaderNodeMath')
    strength.operation='MULTIPLY'
    tree.links.new(glowing.outputs[0],strength.inputs[0])
    tree.links.new(metal.outputs[0],strength.inputs[1])
    tree.links.new(strength.outputs[0],shader.inputs['Emission Strength'])
    tree.links.new(shader.inputs['Base Color'].links[0].from_socket,shader.inputs['Emission Color'])


def displays(scene, source):
    guard_panels(scene)
    data = scene['lobby'].to_dict()
    room = data['room']
    for name in data['screens']:
        scene.objects[name].data.materials[0] = emissive(source / f'{room}-{name}.png', 2.0)
    for path in sorted(source.glob(f'{room}-robot-*.glb')):
        service_robot(path)
    if 'drone' in data or 'comms' in data:
        bpy.ops.import_scene.gltf(filepath=str(source / f'{room}.glb'))
    if not ('holo' in data or 'map' in data):
        return
    anchor = Vector(data['holo'] if 'holo' in data else data['map']['c'])
    camera = scene.camera
    depth = -(camera.matrix_world.inverted() @ anchor).z
    h = math.tan(camera.data.angle_y / 2) * depth
    w = h * 16 / 9
    uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    vertices = [((u * 2 - 1) * w, (v * 2 - 1) * h, -depth) for u, v in uv]
    mesh = bpy.data.meshes.new('Projection')
    mesh.from_pydata(vertices, [], [(0, 1, 2, 3)])
    tex = mesh.uv_layers.new(name='UVMap')
    for i, point in enumerate(uv):
        tex.data[i].uv = point
    mesh.materials.append(emissive(source / f'{room}.exr', 1.27 if 'map' in data else 2.4, True, 'map' in data))
    plane = bpy.data.objects.new('Projection', mesh)
    plane.matrix_world = camera.matrix_world.copy()
    plane.visible_shadow = False
    plane.visible_diffuse = False
    scene.collection.objects.link(plane)


def sunlight(scene):
    data = scene['lobby'].to_dict()
    if 'sun' not in data:
        return
    distance = 2800
    center = scene.camera.location + Vector(data['sun']) * distance
    bpy.ops.mesh.primitive_uv_sphere_add(radius=distance * math.tan(math.radians(0.27)), location=center)
    disk = bpy.context.object
    disk.visible_diffuse = disk.visible_glossy = disk.visible_shadow = False
    material = bpy.data.materials.new('Solar disk')
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    emission = tree.nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = (1, 0.79, 0.58, 1)
    emission.inputs['Strength'].default_value = 4000
    tree.links.new(emission.outputs[0], tree.nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
    disk.data.materials.append(material)


def glare(scene):
    scene.render.compositor_device = 'CPU'
    tree = bpy.data.node_groups.new('Station lights', 'CompositorNodeTree')
    scene.compositing_node_group = tree
    tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    src = tree.nodes.new('CompositorNodeRLayers')
    glow = tree.nodes.new('CompositorNodeGlare')
    for name, value in [('Type', 'Fog Glow'), ('Quality', 'High'), ('Threshold', 1.3), ('Strength', 0.12), ('Size', 0.6)]:
        glow.inputs[name].default_value = value
    out = tree.nodes.new('NodeGroupOutput')
    tree.links.new(src.outputs['Image'], glow.inputs['Image'])
    tree.links.new(glow.outputs['Image'], out.inputs['Image'])


STUDIES = json.loads(Path(__file__).with_name('studies.json').read_text())


def position(camera, study):
    camera.location = Vector(study['eye'])
    direction = Vector(study['aim']) - camera.location
    camera.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return direction.length


def focus(camera, key):
    study = STUDIES[key]
    distance = position(camera, study)
    camera.data.sensor_fit = 'VERTICAL'
    camera.data.angle_y = math.radians(study['angle'])
    camera.data.dof.use_dof = True
    camera.data.dof.focus_distance = distance
    camera.data.dof.aperture_fstop = study['aperture']
    camera.data.dof.aperture_blades = 9


def inspection(scene, source, shot, width):
    view = json.loads((source / 'inspections.json').read_text())[shot]
    camera = scene.camera
    position(camera, view)
    camera.data.sensor_fit = 'VERTICAL'
    camera.data.angle_y = math.radians(view['angle'])
    camera.data.dof.use_dof = False
    scene.render.resolution_x = int(width) or view['width']
    scene.render.resolution_y = round(scene.render.resolution_x * view['height'] / view['width'])


def render(source, out, samples='512', width='2560', shot=''):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    cycles_device(scene, 'OPTIX')
    scene.cycles.samples = int(samples)
    scene.cycles.adaptive_threshold = 0.003
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.sample_clamp_indirect = 12
    if scene['lobby']['room'] == 'lobby':
        scene.view_settings.look = 'AgX - High Contrast'
        scene.view_settings.exposure = -0.15
    scene.render.resolution_x = int(width)
    scene.render.resolution_y = int(width) * 9 // 16
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.filepath = str(Path(out).resolve())
    still = shot in ('tall', 'scope', 'crane')
    if shot and not still:
        if scene['lobby']['room'] != 'projects':
            raise ValueError('Study outside the fabrication bay')
        if '-view-' in shot:
            inspection(scene, Path(source), shot, width)
        else:
            focus(scene.camera, shot)
    displays(scene, Path(source).resolve())
    sunlight(scene)
    if shot in ('tall', 'crane'):
        if shot == 'crane':
            if scene['lobby']['room'] != 'projects':
                raise ValueError('Crane view outside the fabrication bay')
            position(scene.camera, STUDIES['crane'])
        camera = scene.camera.data
        ceiling = math.radians(STUDIES['crane']['angle'] if shot == 'crane' else 96)
        span = math.tan(camera.angle_y / 2) * 16 / 9
        scene.render.resolution_y = round(scene.render.resolution_x * math.tan(ceiling / 2) / span)
        camera.angle_y = ceiling
    elif shot == 'scope':
        scene.render.resolution_y = round(scene.render.resolution_x / 2.56)
    elif shot and '-view-' not in shot:
        scene.view_settings.look = 'AgX - High Contrast'
        scene.view_settings.exposure += .17
    glare(scene)
    bpy.ops.render.render(write_still=True)


render(*sys.argv[sys.argv.index('--') + 1:])
