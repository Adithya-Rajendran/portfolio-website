# Parametric station layout, room datums and first-order engineering calculations.
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = ROOT / 'public' / 'station'
CONFIG = json.loads((HERE / 'design.json').read_text(encoding='utf-8'))
ROUTES = json.loads((HERE / 'routes.json').read_text(encoding='utf-8'))
SUPPORT = json.loads((HERE / 'support.json').read_text(encoding='utf-8'))
STRUCT = CONFIG['structure']
SPIN = CONFIG['spin']
ROOMS = CONFIG['rooms']
MASS = CONFIG['mass']
SOLAR = CONFIG['solar']
THERMAL = CONFIG['thermal']
ORBIT = CONFIG['orbit']
HAB = CONFIG['habitat']
REFERENCES = [
    ('NASA/SP-2016-6105 Rev 2', 'Systems Engineering Handbook',
     'Life cycle and verification methods.'),
    ('NASA-STD-3001 Vol 2 Rev F, §§8.3–8.4', 'Spaceflight Human-System Standard',
     'Translation paths, hatches and doorways.'),
    ('KSC-GP-435 Vol I Rev H, NTRS 20205010487', 'Engineering Drawing Practices',
     'Drawing identification and product definition.'),
    ('NASA SP-413, NTRS 19770014162', 'Space Settlements, A Design Study',
     'Rotating habitats and construction in orbit.'),
    ('NASA-CR-181617 §2, NTRS 19880017013', 'Rotating advanced-technology space station',
     'Earlier concept for separating rotating and fixed functions.'),
    ('NASA NTRS 20150009486 and 20230013553', 'Artificial gravity and radiation shielding',
     'Human research evidence and large-radius habitat studies.'),
    ('IERS Technical Note 13, Chapter 1', 'Numerical Standards',
     'Geocentric gravitational parameter of 398,600.4418 km³/s² in terrestrial time units.'),
    ('NASA Goddard', 'Earth Fact Sheet and Solar Irradiance Science',
     'Mean Earth radius of 6,371 km and reference irradiance of 1,361 W/m².'),
    ('NASA NTRS 20220006584, Rev 5.1, p. 34', 'Passive Thermal Control Engineering Guidebook',
     'Effect of solar beta angle on time in eclipse.'),
    ('NASA Office of Safety and Mission Assurance', 'Orbital Debris, Frequently Asked Questions',
     'High debris concentrations near 750–800 km. Item V06 on AR-305 calls for an orbit comparison.')
]


def placements():
    for rotor in SPIN['rotors']:
        sign = rotor['sign']
        for index, name in enumerate(rotor['locations']):
            yield name, {
                'id': rotor['id'] + f'{index+1:02}', 'rotor': rotor['id'], 'sign': sign,
                'x': STRUCT['plane'] * sign,
                'angle': (rotor['phase'] + index * 360 / len(rotor['locations'])) % 360,
                'roomOriginY': ROOMS[name].get('originY', sum(ROOMS[name]['y']) / 2)
            }


SLOTS = dict(placements())


def room_points(name):
    room = ROOMS[name]
    scene = json.loads((ROOT / 'assets-src' / name / 'scene.json').read_text(encoding='utf-8'))
    doors = scene['doors']
    points = {
        '01': (doors[0]['label'].title() if name == 'lobby' else 'Entry centre', doors[0]['c']),
        '02': (room['featureName'], room['feature']),
        '03': ('Arrival eye', scene['cam']),
        '04': ('Rear threshold', (*room['reserve'], 0))
    }
    if name == 'lobby':
        points['05'] = (doors[1]['label'].title(), doors[1]['c'])
    return points


def polar(x, radius, degrees):
    a = math.radians(degrees)
    return x, radius * math.cos(a), radius * math.sin(a)


def transform(room, u, v, w, elapsed=0):
    slot = SLOTS[room]
    a = math.radians(slot['angle'] + slot['sign'] * SPIN['rpm'] * 6 * elapsed)
    x = slot['x'] + slot['sign'] * (v - slot['roomOriginY'])
    r, t = SPIN['radius'] - w, -slot['sign'] * u
    return x, r * math.cos(a) - t * math.sin(a), r * math.sin(a) + t * math.cos(a)


def rotation(rpm=None):
    s = SPIN
    r = s['radius']
    rate = s['rpm'] if rpm is None else rpm
    if not 0 < rate <= 4:
        raise ValueError('Outside the study range of 0 < rpm <= 4')
    omega = math.tau * rate / 60
    floor = r * omega**2
    head = (r - s['stance']) * omega**2
    core = r - STRUCT['deckOffset']
    module_n = MASS['module'] * core * omega**2
    tube = core - STRUCT['moduleRadius']
    root = STRUCT['spokeLoadRadius']
    spoke_n = MASS['spoke'] * (root + tube) * omega**2 / 2
    rim = (STRUCT['rimInner'] + STRUCT['rimOuter']) / 2
    line_mass = MASS['rim'] / (2 * math.pi * rim)
    tension = line_mass * (rim * omega)**2
    modules = len(ROOMS) // 2
    inertia = modules * (MASS['module'] * core**2 +
                         2 * MASS['spoke'] * (root**2 + root*tube + tube**2) / 3)
    inertia += MASS['rim'] * rim**2 + MASS['rotorDrum'] * (STRUCT['hubInner']**2 + STRUCT['hubOuter']**2) / 2
    return {
        'rpm': rate, 'omegaRadS': omega, 'periodS': 60 / rate, 'speedMS': omega * r,
        'floorMS2': floor, 'floorG': floor / s['g0'], 'headG': head / s['g0'],
        'rpmAtOneG': math.sqrt(s['g0']/r) * 60 / math.tau,
        'wideDeckTiltDeg': math.degrees(math.atan(max(room['width'] for room in ROOMS.values()) / (2*r))),
        'gradientPct': 100 * (floor - head) / floor,
        'coriolisMS2': 2 * omega * s['walkSpeed'], 'matchSpeedMS': omega * STRUCT['carRadius'],
        'podForceMN': module_n / 1e6, 'spokeSelfMN': spoke_n / 1e6,
        'spokeRootMN': (module_n / 2 + spoke_n) / 1e6, 'rimTensionMN': tension / 1e6,
        'rotorInertiaKgM2': inertia, 'momentumNms': inertia * omega, 'rotorEnergyMWh': inertia * omega**2 / 7.2e9
    }


def orbit():
    r = ORBIT['earthRadiusKm'] + ORBIT['altitudeKm']
    t = math.tau * math.sqrt(r**3 / ORBIT['muKm'])
    alpha = math.asin(ORBIT['earthRadiusKm'] / r)
    eclipse = t * alpha / math.pi
    return {
        'semimajorKm': r, 'periodMin': t / 60, 'speedKmS': math.sqrt(ORBIT['muKm'] / r),
        'eclipseMin': eclipse / 60, 'sunMin': (t - eclipse) / 60, 'earthHalfAngleDeg': math.degrees(alpha),
        'zenithLightTimeMs': ORBIT['altitudeKm'] / 299792.458 * 1000
    }


def energy(offline=0):
    o, s = orbit(), SOLAR
    if offline not in (0, 1):
        raise ValueError('The study covers zero or one isolated solar wing')
    gross = sum(CONFIG['loads'].values())
    count = len(s['stations']) * 2 - offline
    area = s['chord'] * s['span'] * count
    net = math.prod(s[key] for key in ['cell', 'packing', 'degradation', 'pointing', 'distribution'])
    generation = ORBIT['solarFlux'] * area * net / 1000
    harvested = generation * o['sunMin'] / 60
    shadow = gross * o['eclipseMin'] / 60
    need = gross * o['sunMin'] / 60 + shadow / s['roundTrip']
    deliverable = s['storage'] * s['depthOfDischarge'] * s['discharge']
    return {
        'activeWings': count, 'grossArrayAreaM2': area, 'powerKW': generation, 'averageLoadKW': gross,
        'solarKWh': harvested, 'requiredKWh': need, 'chargeKW': shadow / s['roundTrip'] * 60 / o['sunMin'],
        'steadyLoadLimitKW': gross * harvested / need,
        'additionalLossLimitPct': 100 * (1 - need / harvested),
        'balanceKWh': harvested - need, 'marginPct': 100 * (harvested / need - 1),
        'eclipseKWh': shadow, 'storageDeliveredKWh': deliverable, 'enduranceMin': 60 * deliverable / gross,
        'storageMarginKWh': deliverable - shadow
    }


def heat(offline=0):
    t = THERMAL
    if offline not in (0, 1):
        raise ValueError('The study covers zero or one isolated radiator')
    count = len(t['stations']) * 2 - offline
    emitting = t['chord'] * t['span'] * count * t['faces']
    net = t['sigma'] * t['emissivity'] * t['viewFactor'] * (t['panelK']**4 - t['sinkK']**4)
    rejection = emitting * net / 1000
    duty = sum(CONFIG['loads'].values()) + HAB['crew'] * t['crewHeat'] + t['parasitic']
    return {
        'activePanels': count, 'emittingM2': emitting, 'netWM2': net, 'capacityKW': rejection,
        'loadKW': duty, 'balanceKW': rejection - duty, 'marginPct': 100 * (rejection / duty - 1),
        'maxSinkK': (t['panelK']**4 - duty*1000/(emitting*t['sigma']*t['emissivity']*t['viewFactor']))**.25
    }


def masses():
    pairs = len(SPIN['rotors'])
    schedule = {
        'Pressure modules': len(ROOMS) * MASS['module'],
        'Radial ways': len(ROOMS) * 2 * MASS['spoke'],
        'Braced rims': pairs * MASS['rim'],
        'Transfer drums': pairs * MASS['rotorDrum'],
        'Fixed spine': MASS['core'],
        'Utility wings': MASS['utilityWings'],
        'Logistics and stores': MASS['logistics']
    }
    base = sum(schedule.values())
    allocated = base * (1 + MASS['allowance'])
    return {'bySystemKg': schedule, 'basicKg': base, 'allocatedKg': allocated, 'equivalentLots': math.ceil(allocated / MASS['deliveryLot'])}


def habitat():
    r = STRUCT['moduleRadius']
    volume = math.pi * r**2 * (STRUCT['barrel'] + 4 * STRUCT['head'] / 3)
    water = HAB['crew'] * HAB['waterKgDay']
    return {
        'moduleOuterM3': volume,
        'grossAirBoundKg': HAB['gasDensity'] * volume,
        'hoopScreenMPa': HAB['pressurePa'] * r / HAB['wallGauge'] / 1e6,
        'waterProcessedKgDay': water, 'waterTopUpKgDay': water * (1 - HAB['recovery']),
        'nominalWaterKg': water * (1 - HAB['recovery']) * HAB['waterDays'],
        'unrecoveredBufferKg': water * HAB['minimumBufferDays']
    }


def geometry():
    a = STRUCT
    module = SPIN['radius'] - a['deckOffset']
    half_bay = math.pi / a['bays']
    rail_radius = .4
    inner = a['rimInner'] + rail_radius
    outer = a['rimOuter'] - rail_radius
    return {
        'moduleAxisRadius': module, 'rimDiameter': 2 * a['rimOuter'],
        'rimRailRadius': rail_radius, 'rimRailChord': 2 * outer * math.sin(half_bay),
        'rimEnvelopeChord': 2 * a['rimOuter'] * math.sin(half_bay),
        'axialLength': a['spineLength'] + 2 * a['portLength'],
        'headToHead': a['barrel'] + 2 * a['head'],
        'rotorClearance': 2 * a['plane'] - a['barrel'] - 2 * a['head'],
        'spokeRun': module - a['moduleRadius'] - a['spokeLoadRadius'],
        'rimClearance': inner * math.cos(half_bay) - rail_radius - module - a['moduleRadius'],
        'carStaticGap': a['carRadius'] - a['carDepth'] / 2 - a['spineRadius'],
        'carRotatingGap': a['hubInner'] - math.hypot(a['carRadius'] + a['carDepth'] / 2, a['carWidth'] / 2),
        'carBearingGap': a['hubSpan']/2 - a['bearingWidth'] - a['liftAxis'] - a['carLength']/2,
        'datumFrame': '+X toward forward docking. Azimuth from +Y toward +Z. Dimensions at the drawing epoch.',
        'roomFrame': 'u right, v toward the forward wall of the room, w inward from deck. Basis (-s tangent, s X, -radial).',
        'roomIndex': SLOTS
    }


def assumptions():
    return {
        'basis': [
            'The model uses a circular orbit and a cylindrical shadow. The longest eclipse occurs when the Sun is in the orbital plane.',
            'The two wheels have equal inertia. They turn at the same speed in opposite directions. Thus, their angular momenta cancel.',
            'The rotation rate is constant. The reference position for the head is above the center of the deck.',
            'Two radial ways connect each module to its drum. Each way carries half the module load and its own mass. The rim carries its own tension.',
            'The inertia calculation uses point masses for the modules. It also uses slender radial ways, a thin rim and a thick cylindrical drum.',
            'The pressure calculation uses a thin cylinder. The wall thickness is an input. The study specifies no allowable stress for the material.',
            'The model applies the packing and pointing factors to the total array area. The battery efficiency includes discharge losses.',
            'Each radiator has two exposed surfaces. The heat calculation uses one effective sink temperature. All electrical loads on the bus produce heat.',
            'The water calculation includes one process stream. Other consumables and resupply need separate estimates.'
        ],
        'speculative': [
            'Robots form each pressure shell around a removable mandrel in orbit. They then inspect the shell.',
            'A pressurized car moves on a track around the fixed spine. The car matches the speed of the drum before the two connect.',
            'External cameras supply images to light-field displays inside the pressure shell.'
        ],
        'open': [
            f"NASA reports a high concentration of debris at 750 to 800 km. How does collision risk at {ORBIT['altitudeKm']} km compare with the risk in lower orbits?",
            'How does the altitude affect orbit maintenance and disposal?',
            'Which launch containers and supply intervals does the orbital yard need?',
            'What loads can the joints and seals accept during repeated starts, vibration and changes in temperature?',
            'How can the station supply power and coolant across the rotating joints at maximum load?',
            'How do partial shadow and battery age affect the power supply?',
            'How does the crew adapt to rotation? How does the station control air quality and radiation exposure?',
            'How can the crew evacuate after a fire?'
        ],
        'referenceIds': [code + ', ' + title for code, title, _ in REFERENCES]
    }


def assess():
    return {
        'inputs': CONFIG, 'geometry': geometry(), 'orbit': orbit(), 'rotation': rotation(),
        'nominalPower': energy(), 'oneSolarWingOut': energy(1), 'nominalThermal': heat(), 'oneRadiatorOut': heat(1),
        'mass': masses(), 'habitat': habitat(), 'studyLimits': assumptions()
    }


def rounded(data):
    if isinstance(data, dict): return {k: rounded(v) for k, v in data.items()}
    if isinstance(data, list): return [rounded(v) for v in data]
    return float(f'{data:.10g}') if isinstance(data, float) else data


def save(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rounded(assess()), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Calculate Arcadia design-point estimates.')
    parser.add_argument('--write', action='store_true')
    if parser.parse_args().write:
        save(OUT / 'model.json')
    else:
        print(json.dumps(rounded(assess()), indent=2))
