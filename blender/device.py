# Selection of the Cycles device for station renders and lightmaps
import os
import bpy


def cycles_device(scene, default='CUDA'):
    name = os.environ.get('LOBBY_DEVICE', default).strip().upper()
    if name == 'CPU':
        scene.cycles.device = 'CPU'
        print('DEVICES CPU', flush=True)
        return name
    if name not in {'OPTIX', 'CUDA', 'METAL', 'HIP', 'ONEAPI'}:
        raise ValueError('Unsupported Cycles device ' + name)
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = name
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == name
    selected = [d.name for d in prefs.devices if d.use]
    if not selected:
        raise RuntimeError('No Cycles device for ' + name)
    scene.cycles.device = 'GPU'
    print('DEVICES', name, selected, flush=True)
    return name
