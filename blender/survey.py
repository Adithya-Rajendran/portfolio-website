# Moving assemblies and static mesh checks after a Cycles bake
import json
import math
from pathlib import Path
import sys
from arcadia_tools.partition import isolate, remove_collapsed

rooms = json.loads(Path(__file__).with_name('surveyors.json').read_text())

def arm(info, path, out):
    spec = json.loads(Path(__file__).with_name('inspection.json').read_text())
    x, y, _ = info['focus'][1]['c']
    az = math.radians(spec['heading'])
    co, si = math.cos(az), math.sin(az)
    x += spec['offset'][0]
    y += spec['offset'][1]
    z = spec['pedestal']
    def local(a,b,c):
        return (a-x)*co-(c+y)*si, -(a-x)*si-(c+y)*co, b-z
    def brush(a,b,c):
        u,v,w = local(a,b,c)
        return 1.34<u<1.65 and -.17<v<.19 and .91<w<1.343
    def body(a,b,c):
        u,v,w = local(a,b,c)
        return -.2<u<1.71 and -.267<v<.327 and (.207 if u<.283 else .802)<w<1.82
    for part, pick in [('wrist', brush), ('shoulder', body)]:
        groups = {name:dict(arm=part, atlas=name) for name in ('props','polish')}
        groups['EM_static'] = dict(arm=part, em='static')
        parts = isolate(path,out,groups,(x-2,z,-y-.6),(x+.6,z+2.15,-y+1.4),
                        inside=pick,name=part,whole_islands=True)
        if not parts.get('props') or not parts.get('EM_static'):
            raise ValueError(f'Incomplete {part}: {parts}')
        print(part,parts)
        out.replace(path)
    info['arm'] = True


def split(key):
    base = Path(__file__).resolve().parents[1] / 'assets-src' / key
    scene = base / 'scene.json'
    info = json.loads(scene.read_text())
    path = base / 'room.glb'
    out = base / 'sensor.glb'
    removed = remove_collapsed(path,out)
    if removed:
        out.replace(path)
    else:
        out.unlink()
    print(key,'collapsed',removed)
    if key == 'projects' and not info.get('arm'):
        arm(info, path, out)
        scene.write_text(json.dumps(info,indent=1)+'\n', encoding='utf-8', newline='\n')
    if key not in rooms or 'survey' in info:
        return
    x, y, az = rooms[key]
    u, v = x+.148*math.cos(az), y+.148*math.sin(az)
    center = [u,v,1.904]
    groups = {name:dict(survey=True, atlas=name) for name in ('props','polish')}
    groups['EM_static'] = dict(survey=True, em='static')
    parts = isolate(path,out,groups,(u-.37,1.789,-v-.37),(u+.37,2.06,-v+.37),name='gimbal', whole_islands=True)
    if not parts.get('props') or not parts.get('EM_static'):
        raise ValueError('Incomplete camera head')
    info['survey'] = dict(center=center,azimuth=az)
    out.replace(path)
    scene.write_text(json.dumps(info,indent=1)+'\n', encoding='utf-8', newline='\n')
    print(key, parts)

if __name__=='__main__':
    for name in sys.argv[1:] or ('lobby','projects','writing','about','experience','comms'):
        split(name)
