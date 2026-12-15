# Rigid-envelope and mass-symmetry checks for the station and its six room meshes.
import json
import math
import sys

from assembly import parts
from model import CONFIG, MASS, OUT, ROOMS, ROOT, SLOTS, SPIN, STRUCT, geometry, rotation, rounded, transform

sys.path.insert(0, str(ROOT / 'tools'))
import geomcheck


def require(test, message):
    if not test:
        raise ValueError(message)


def room_fit(name, geometry_path=None):
    folder = ROOT / 'assets-src' / name
    gltf, buf = geomcheck.read(geometry_path or folder / 'room.glb')
    scene = json.loads((folder / 'scene.json').read_text(encoding='utf-8'))
    room = ROOMS[name]
    slot = SLOTS[name]
    require(math.dist(scene['doors'][0]['c'][:2], room['entry']) < .01, name + ' entry differs from door')
    center = scene.get('holo') or scene.get('map', {}).get('c') or scene.get('comms', {}).get('c') or scene.get('drone', {}).get('dock')
    if not center:
        center = scene['focus'][0 if name == 'about' else -1]['c']
    require(math.dist(center, room['feature']) < .01, name + ' exhibit coordinate differs')
    positions = []
    def visit(i, parent):
        node = gltf['nodes'][i]
        local = geomcheck.matrix(node)
        world = [[sum(parent[r][k] * local[k][c] for k in range(4)) for c in range(4)] for r in range(4)]
        if 'mesh' in node:
            identity = world == unit
            for mesh in gltf['meshes'][node['mesh']]['primitives']:
                for p in geomcheck.values(gltf, buf, mesh['attributes']['POSITION']):
                    x, h, b = p if identity else [sum(world[r][k]*v for k, v in enumerate((*p, 1))) for r in range(3)]
                    positions.append((x, -b, h))
        for j in node.get('children', []):
            visit(j, world)
    unit = [[int(r == c) for c in range(4)] for r in range(4)]
    for index in gltf['scenes'][gltf.get('scene', 0)]['nodes']:
        visit(index, unit)
    max_r = max(math.hypot(u, h - STRUCT['deckOffset']) for u, v, h in positions)
    reach = max(abs(v - slot['roomOriginY']) for u, v, h in positions)
    radial_gap = STRUCT['moduleRadius'] - max_r
    lift_gap = STRUCT['liftAxis'] - STRUCT['liftRadius'] - reach
    require(radial_gap >= .5 and lift_gap >= .4, f'{name} has radial gap {radial_gap:.3f} m and lift gap {lift_gap:.3f} m')
    return {
        'id': slot['id'], 'positions': len(positions), 'radialGapM': radial_gap, 'axialGapM': lift_gap,
        'deckBoundsM': [[min(v), max(v)] for v in zip(*positions)],
        'worldFeatureM': list(transform(name, *room['feature']))
    }


def check():
    geom = geometry()
    for key in ['rotorClearance', 'rimClearance', 'carStaticGap', 'carRotatingGap', 'carBearingGap']:
        require(geom[key] > .1, 'Insufficient geometric separation at ' + key)
    require(set(SLOTS) == set(ROOMS), 'Each room needs a mounting position')
    require(len(SLOTS) == sum(len(r['locations']) for r in SPIN['rotors']), 'Duplicate room allocation')
    require(STRUCT['barrel']/2 > STRUCT['liftAxis'] + STRUCT['liftRadius'], 'Radial way reaches an end cap')
    require(STRUCT['clearBore'] < 2*STRUCT['liftRadius'], 'Transfer bore exceeds tube envelope')
    limit = STRUCT['plane'] + geom['headToHead']/2
    standoff = min(abs(x) - fam['chord']/2 - limit for fam in [CONFIG['solar'], CONFIG['thermal']] for x in fam['stations'])
    require(standoff > 0, 'Utility wing inside swept volume')
    require(sum(r['sign'] for r in SPIN['rotors']) == 0, 'Unmatched nominal spin')
    for rotor in SPIN['rotors']:
        for t in [0, 3.4, 7.5, 18, 29.75]:
            centers = [transform(name, 0, SLOTS[name]['roomOriginY'], STRUCT['deckOffset'], t) for name in rotor['locations']]
            residual = math.hypot(*(sum(p[i] * MASS['module'] for p in centers) for i in (1, 2)))
            require(residual < .001, 'Unbalanced point-mass layout')
    for name, slot in SLOTS.items():
        origin = transform(name, 0, slot['roomOriginY'], 0)
        require(abs(math.hypot(*origin[1:]) - SPIN['radius']) < 1e-6, 'Deck radius error')
        require(math.dist(origin, transform(name, 0, slot['roomOriginY'], 0, rotation()['periodS'])) < 1e-6, 'Spin closure error')
    bodies = list(parts())
    require(len({(p.group, p.name) for p in bodies}) == len(bodies), 'Duplicate assembly ID')
    return {
        'scope': 'The check uses rigid parts at nominal dimensions. Cylinders give the limits of each pressure module and spoke. The gaps exclude thermal expansion, assembly tolerances, motion and hull thickness.',
        'bodies': len(bodies), 'utilityStandoffM': standoff,
        'roomFit': {name: room_fit(name) for name in SLOTS}
    }


if __name__ == '__main__':
    result = rounded(check())
    print('Body count', result['bodies'])
    for room, info in result['roomFit'].items():
        print(room, info['positions'], 'hull gap', round(info['radialGapM'], 3), 'way gap', round(info['axialGapM'], 3))
    if '--write' in sys.argv:
        (OUT / 'clearances.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
