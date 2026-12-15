# Orbit, load, utility and verification study drawings.
from __future__ import annotations

import math

from drawing import at, offset
from model import (CONFIG, ORBIT, HAB, MASS, SOLAR, THERMAL, SPIN, STRUCT, SLOTS, ROOMS, REFERENCES, habitat, orbit,
                   energy, heat, masses, geometry, rotation)

G, S, O = geometry(), rotation(), orbit()
P, Q, T, U = energy(), energy(1), heat(), heat(1)
M, H = masses(), habitat()


def figure(d, x, y, w, label, text, ink='fore', size=4.6):
    d.label(x, y, label.upper(), 3.43, 'dull', bold=True, mono=True)
    d.label(x, y+9, text, size, ink, bold=True, mono=True, max_width=w)


def chart(d, x, y, w, h, limits, xs, ys, xlabel, ylabel, legend=None):
    x0, x1, y0, y1 = limits
    def point(a, b):
        return (x+(a-x0)*w/(x1-x0), y+h-(b-y0)*h/(y1-y0))
    d.rect(x, y, w, h, 'light', .26, 'field')
    for a in xs:
        px, py = point(a, y0)
        d.line((px, py), (px, y), 'light', .19)
        d.label(px, py+6, f'{a:g}', 3.26, 'dull', 'center', mono=True)
    for b in ys:
        px, py = point(x0, b)
        d.line((px, py), (px+w, py), 'light', .19)
        d.label(px-2.6, py+1.1, f'{b:g}', 3.26, 'dull', 'right', mono=True)
    d.label(x, y-4, ylabel, 3.75, 'pen', bold=True, mono=True)
    d.label(x+w, y+h+13, xlabel, 3.58, 'pen', 'right', True, True)
    if legend:
        d.label(x+w, y-4, legend, 3.4, 'dull', 'right', mono=True)
    return point


def orbit_and_spin(d):
    d.section(24, 26, 255, '01', 'Earth shadow   /   zero solar beta', 'NTS')
    c, r = (148, 138), 81
    alpha = O['earthHalfAngleDeg']
    planet = r*ORBIT['earthRadiusKm']/O['semimajorKm']
    d.grid(26, 41, 250, 190)
    d.rect(c[0], c[1]-planet, 116, planet*2, None, fill='shade')
    for m in range(-5, 6):
        yy = c[1]+16*m
        d.arrow((30, yy), (53 if abs(m)<4 else 70, yy), 'rule', .22, 3.19)
    d.label(30, 49, 'SUN', 3.74, 'aft', bold=True, mono=True)
    d.circle(c, planet, 'pen', .58, 'foreFill')
    for f in [.33, .67]:
        d.ellipse(c, planet*f, planet, 'rule', .2)
        d.ellipse(c, planet, planet*f, 'rule', .2)
    d.cross(c, r+2, 'dull', .19, 'centre')
    d.arc(c, r, alpha, 360-alpha, 'aft', 1.1)
    d.arc(c, r, -alpha, alpha, 'fore', 1.1)
    for angle, ink in [(20, 'fore'), (200, 'aft')]:
        d.tip(at(c, r, angle-1), at(c, r, angle), ink, 6.5)
    for sign in [-1, 1]:
        pos = at(c, r, sign*alpha)
        d.line(c, pos, 'pen', .31)
        d.circle(pos, 1.48, 'fore', .32, 'paper')
        d.line((c[0], pos[1]), (267, pos[1]), 'dull', .28, 'hidden')
        d.label(263, pos[1]-2, 'B' if sign>0 else 'A', 3.5, 'dull', 'right', True, True)
    d.arc(c, 31, 0, alpha, 'pen', .27, arrow=2.8)
    d.label(188, 120, f"α  {alpha:.2f}°", 3.68, 'pen', 'center', True, True, backdrop=True)
    d.label(c[0], c[1]+1.35, 'EARTH', 4.12, 'bold', 'center', True, True, backdrop=True)
    d.label(243, 149, 'UMBRA', 3.67, 'fore', 'center', True, True, backdrop=True)
    d.label(c[0]-5, 231, f"{O['sunMin']:.2f} MIN IN SUN", 3.67, 'aft', 'center', True, True)
    d.label(242, 74, f"{O['eclipseMin']:.2f} MIN", 3.27, 'fore', 'center', True, True)
    d.field(24, 245, 'Circular orbit', f"{ORBIT['altitudeKm']} km", 76)
    d.field(110, 245, 'Period', f"{O['periodMin']:.2f} min", 76)
    d.field(196, 245, 'Orbital speed', f"{O['speedKmS']:.3f} km/s", 82)
    d.words(24, 267, 252, f"The model uses R = {ORBIT['earthRadiusKm']:,} km, μ = {ORBIT['muKm']:,.4f} km³/s² and an inclination of {ORBIT['inclination']}°. At the station, Earth covers {2*alpha:.2f}°. Solar beta (β) is the angle of the Sun to the orbital plane. With a cylindrical shadow, no eclipse occurs if |β| ≥ α.", 3.77, 'pen', 5.92)
    figure(d, 24, 297, 249, 'Circular two-body period', f"T = 2π √(a³/μ)      a = {O['semimajorKm']:,} km")
    figure(d, 24, 321, 249, 'Maximum shadow arc   /   β = 0', f'α = asin(R/a)      2α = {2*alpha:.2f}°      tₑ = T α/π')
    d.label(24, 353, 'USE α IN RADIANS FOR ECLIPSE TIME    /    A ENTRY   B EXIT', 3.42, 'dull', bold=True, mono=True)
    d.line((290, 21), (290, 356), 'light', .26)
    d.section(301, 26, 269, '02', 'Apparent weight across a deck')
    p = chart(d, 322, 48, 241, 104, (0, 3, 0, 2.4), [0, .5, 1, 1.5, 2, 2.5, 3], [0, .5, 1, 1.5, 2], 'SPIN RATE  /  rpm', 'RADIAL ACCELERATION  /  g₀')
    d.poly([p(i/30, (i/30/S['rpm'])**2*S['floorG']) for i in range(91)], 'fore', .8)
    d.line(p(0, 1), p(3, 1), 'aft', .41, 'hidden')
    mark = p(S['rpm'], S['floorG'])
    d.line(p(S['rpm'], 0), mark, 'dull', .32, 'centre')
    d.circle(mark, 1.9, 'fore', .58, 'paper')
    d.leader(mark, (452, 86), f"{S['floorG']:.4f} g₀", 'fore', 'right')
    d.label(330, 66, 'R 224 m', 4.05, 'dull', bold=True, mono=True)
    d.field(301, 182, 'Nominal period', f"{S['periodS']:.1f} s", 83)
    d.field(395, 182, 'Floor speed', f"{S['speedMS']:.2f} m/s", 80)
    d.field(489, 182, 'Exactly 1 g₀', f"{S['rpmAtOneG']:.4f} rpm", 79)
    figure(d, 301, 207, 266, 'At fixed rotation', 'ω = 2πn/60       a = ω²R       |aC| = 2ωv⊥')
    d.table(301, 226, [81, 111, 77], ['EFFECT', 'CONDITION', 'ESTIMATE'], [
        ['Deck center', 'R = 224.00 m', f"{S['floorMS2']:.4f} m/s²"],
        ['Head', f"{SPIN['stance']} m above center", f"{S['headG']:.4f} g₀"],
        ['Gradient', 'Relative to floor', f"{S['gradientPct']:.3f} %"],
        ['Coriolis term', 'Perpendicular at 1.4 m/s', f"{S['coriolisMS2']:.3f} m/s²"],
        ['Local vertical', 'At u = 10 m on a flat deck', f"{S['wideDeckTiltDeg']:.2f}° tilt"]
    ], 9.8, ['left', 'left', 'right'])
    d.section(301, 300, 269, '03', 'Human factors')
    d.words(301, 316, 266, 'Acceleration increases with the distance from the axis. Motion perpendicular to the axis adds a Coriolis acceleration. Motion parallel to the axis gives no Coriolis acceleration. The reference value is g₀ = 9.80665 m/s².', 3.81, 'pen', 6)
    d.words(301, 340, 266, 'The calculation gives acceleration only. Crew tests must include head movement, adaptation, emergency transport and visual references.', 3.81, 'pen', 6)


def mass(d):
    d.section(24, 26, 261, '01', 'Installed mass   /   planning allocations')
    entries = list(M['bySystemKg'].items())
    counts = [6, 12, 2, 2, 1, 8, 1]
    rows = []
    for (key, weight), count in zip(entries, counts):
        rows.append([key, count, f'{weight/count/1000:,.1f}', f'{weight/1000:,.1f}', f"{weight/M['basicKg']:.1%}"])
    d.table(24, 39, [86, 30, 47, 47, 51], ['ITEM', 'QTY', 'MEAN t', 'SUM t', 'SHARE'], rows, 11, ['left']+['right']*4)
    d.field(24, 142, 'Basic mass', f"{M['basicKg']/1000:,.0f} t", 81, 'fore')
    d.field(114, 142, 'Allowance', f"{MASS['allowance']:.0%}", 75, 'aft')
    d.field(197, 142, 'With allowance', f"{M['allocatedKg']/1000:,.2f} t", 87, 'bold')
    xx = 24
    for i, (_, mass_kg) in enumerate(entries):
        ww = 261*mass_kg/M['allocatedKg']
        ink = ['fore','dull','light','dull','light','dull','light'][i]
        d.rect(xx, 159, ww, 8.5, 'paper', .49, ink)
        xx += ww
    d.rect(xx, 159, 285-xx, 8.5, 'aft', .32, 'aftFill')
    d.hatch(xx, 159, 285-xx, 8.5, 'aft', .36, 2.48)
    d.words(24, 181, 259, 'One delivery puts 100 t in orbit. If each delivery carries the maximum load, the station needs '+str(M['equivalentLots'])+' deliveries. This minimum excludes the yard, transfer losses and resupply. The model specifies no launch vehicle.', 3.88)
    d.section(24, 218, 261, '02', 'Force carried at the root of one way')
    figure(d, 24, 235, 258, 'Two-way equilibrium', 'F = ½ mₚ ω² Rₚ + mᵥ ω² (R₁ + R₂)/2')
    d.words(24, 257, 259, 'The module mass acts at Rₚ = 221 m. Each radial way has a constant mass per meter from R₁ = 19 m to R₂ = 208 m. The calculation excludes the mass allowance and support from the rim.', 3.83, 'pen', 6.1)
    d.field(24, 287, 'Half module load', f"{S['podForceMN']/2:.3f} MN", 76)
    d.field(112, 287, 'Radial way', f"{S['spokeSelfMN']:.3f} MN", 77)
    d.field(198, 287, 'Total per root', f"{S['spokeRootMN']:.3f} MN", 86, 'fore')
    figure(d, 24, 312, 258, 'Continuous free ring at R = 239 m', 'T = λ(ωR)²      λ = mᵣ/(2πR)')
    d.words(24, 335, 257, 'Local loads, truss geometry, starting torque and unequal inertia can increase these loads. The study does not specify the dimensions of each structural part.', 3.79, 'pen', 5.9)
    d.line((294, 21), (294, 356), 'light', .27)
    d.section(305, 26, 265, '03', 'Rotor inertia   /   one wheel')
    inputs = [('Modules', 3*MASS['module']*G['moduleAxisRadius']**2),
              ('Ways', 6*MASS['spoke']*(19**2+19*208+208**2)/3),
              ('Rim', MASS['rim']*239**2), ('Drum', MASS['rotorDrum']*(11**2+19**2)/2)]
    d.table(305, 39, [57, 121, 87], ['ITEM', 'MODEL', 'I  /  10⁹ kg m²'], [
        [name, shape, f'{i/1e9:.4f}'] for (name, i), shape in zip(inputs, ['3 point masses', '6 slender members', 'Thin ring', 'Thick cylinder'])]+[
        ['Sum', 'Rigid rotation', f"{S['rotorInertiaKgM2']/1e9:.4f}"]], 10.51, ['left', 'left', 'right'])
    figure(d, 305, 119, 261, 'Nominal momentum and energy', 'L = Iω        E = ½ Iω²')
    d.field(305, 145, 'Momentum magnitude', f"{S['momentumNms']/1e9:.3f} GN m s", 120, 'fore')
    d.field(443, 145, 'Stored per wheel', f"{S['rotorEnergyMWh']:.3f} MWh", 116, 'aft')
    d.words(305, 170, 262, f"At ±{S['rpm']} rpm, the wheels have equal inertia. Their angular momenta cancel. Their rotational energies add. The power calculation excludes drive losses and the time to reach full speed.", 3.79, 'pen', 5.96)
    d.section(305, 201, 265, '04', 'Sensitivity to unmatched mass')
    p = chart(d, 326, 222, 234, 81, (0, 10, 0, 110), [0, 2, 4, 6, 8, 10], [0, 25, 50, 75, 100], 'EXTRA MASS ON ONE MODULE   /   t', 'UNBALANCED RADIAL FORCE   /   kN')
    factor = G['moduleAxisRadius']*S['omegaRadS']**2
    d.line(p(0, 0), p(10, 10*factor), 'aft', .82)
    for i in [1, 5, 10]:
        d.circle(p(i, i*factor), 1.5, 'aft', .48, 'paper')
    d.label(340, 240, f'1 t → {factor:.2f} kN', 4.21, 'aft', bold=True, mono=True)
    d.words(305, 333, 262, 'An imbalance in one wheel turns with that wheel. Crew movement, fluid transfer and car positions change the balance. Tests must include balance control, overspeed protection and the stop sequence.', 3.76, 'pen', 5.95)


def power(d):
    d.section(24, 26, 213, '01', 'Operational load')
    d.table(24, 39, [119, 44, 50], ['SYSTEM', 'kW', 'SHARE'], [
        [k, v, f"{v/P['averageLoadKW']:.1%}"] for k, v in CONFIG['loads'].items()
    ]+[['Baseline', int(P['averageLoadKW']), '100.0%']], 10.27, ['left', 'right', 'right'])
    d.section(24, 149, 213, '02', 'Array model   /   DC bus')
    figure(d, 24, 164, 210, 'Sunlit output', 'P = F × A × η × p × d × c × b')
    d.table(24, 182, [27, 124, 62], ['TERM', 'MEANING', 'VALUE'], [
        ['F', 'Incident flux', f"{ORBIT['solarFlux']:,} W/m²"],
        ['A', 'Gross area per wing', f"{P['grossArrayAreaM2']/P['activeWings']:,.0f} m²"],
        ['η', 'Cell efficiency', f"{SOLAR['cell']:.2f}"],
        ['p', 'Active packing', f"{SOLAR['packing']:.2f}"],
        ['d', 'Retained output', f"{SOLAR['degradation']:.2f}"],
        ['c', 'Pointing factor', f"{SOLAR['pointing']:.2f}"],
        ['b', 'Distribution efficiency', f"{SOLAR['distribution']:.2f}"]
    ], 9.7, ['left', 'left', 'right'])
    d.words(24, 273, 211, 'The number of connected wings determines total power. The model calculates the energy from the wings during sunlight. The battery has a round-trip efficiency of 90%.', 3.86, 'pen', 6.06)
    d.field(24, 305, 'Eclipse demand', f"{P['eclipseKWh']:.1f} kWh", 98, 'fore')
    d.field(130, 305, 'Mean charge input', f"{P['chargeKW']:.1f} kW", 102, 'fore')
    d.words(24, 330, 210, 'The battery starts full. The usable energy is 1,400 kWh × 0.65 × 0.94. These factors give the depth of discharge and discharge efficiency. The round-trip efficiency includes discharge losses.', 3.65)
    d.line((249, 22), (249, 356), 'light', .25)
    d.section(260, 26, 310, '03', 'Eclipse and recovery   /   maximum shadow case')
    p = chart(d, 279, 49, 284, 108, (0, 100, 0, 1000), [0, 20, 40, 60, 80, 100],
              [0, 200, 400, 600, 800, 1000], 'ELAPSED MINUTES', 'ENERGY AVAILABLE TO BUS  /  kWh')
    t0, t1 = O['eclipseMin'], O['periodMin']
    peak, low = P['storageDeliveredKWh'], P['storageMarginKWh']
    x0, x1 = p(t0, 0)[0], p(t1, 0)[0]
    d.rect(279, 49, x0-279, 108, None, fill='shade')
    d.line(p(0, 0), p(t0, 0), 'dull', .26)
    d.line(p(t0, 0), p(t0, 1000), 'dull', .26, 'hidden')
    d.line(p(t1, 0), p(t1, 1000), 'dull', .26, 'hidden')
    d.line(p(0, peak), p(t0, low), 'bold', .81)
    d.label(282, 57, 'SHADOW', 3.51, 'pen', bold=True, mono=True)
    d.label(x0+4, 57, f'SUNLIGHT STARTS AT {t0:.2f} min', 3.56, 'dull', bold=True, mono=True)
    for data, ink in [(Q, 'aft'), (P, 'fore')]:
        t = t0+P['eclipseKWh']*60/((data['powerKW']-P['averageLoadKW'])*SOLAR['roundTrip'])
        d.poly([p(t0, low), p(t, peak), p(t1, peak)], ink, .88, 'hidden' if ink=='aft' else None)
        d.circle(p(t, peak), 1.68, ink, .43, 'paper')
        d.label(*offset(p(t, peak), 0, 8.6), f"{data['activeWings']}  /  {t:.1f} min", 3.42, ink, 'center', True, True, backdrop=True)
    d.circle(p(t0, low), 1.8, 'bold', .44, 'paper')
    d.leader(p(t0, low), (401, 129), f'{low:.1f} kWh', 'pen')
    d.label(x1-3, 149, 'END OF ORBIT', 3.51, 'dull', 'right', True, True)
    d.words(260, 182, 309, 'The curves use all available surplus power until the battery is full. Charge limits, temperature and battery age can change these times.', 3.76, 'pen', 5.95)
    d.section(260, 205, 310, '04', 'Array isolation   /   energy per orbit')
    d.table(260, 216, [120, 95, 95], ['MEASURE', '4 WINGS', '3 WINGS'], [
        [tag, f"{P[key]:,.2f}", (f"{Q[key]:,.2f}", 'aft')] for tag, key in [
            ('Bus output in sunlight   /   kW', 'powerKW'), ('Energy harvested   /   kWh', 'solarKWh'),
            ('Energy required   /   kWh', 'requiredKWh'), ('Energy remaining   /   kWh', 'balanceKWh'),
            ('Balance over demand   /   %', 'marginPct'), ('Steady load limit   /   kW', 'steadyLoadLimitKW')
        ]
    ], 10.07, ['left', 'right', 'right'])
    d.label(260, 302, 'LIMITING CASE', 3.7, 'aft', bold=True, mono=True)
    d.words(260, 313, 307, f"With three wings, a further loss of {Q['additionalLossLimitPct']:.1f}% of the supply removes the energy margin. An additional constant load of 100 kW puts the total load {P['averageLoadKW']+100-Q['steadyLoadLimitKW']:.1f} kW above the limit.", 3.86, 'pen', 6.15)
    d.words(260, 341, 307, 'The model assumes that all connected wings point at the Sun. Hardware tests must include eclipse transitions, radio loads, partial shadow, deployment failures and maximum current.', 3.74, 'pen', 6)


def thermal(d):
    d.section(24, 26, 276, '01', 'Heat rejection   /   two exposed faces')
    p = chart(d, 47, 50, 247, 108, (210, 300, 0, 3200), list(range(210, 301, 15)), [0, 800, 1600, 2400, 3200],
              'EFFECTIVE SINK  /  K', 'CAPACITY  /  kW')
    for data, ink in [(T, 'fore'), (U, 'aft')]:
        pts = []
        for t in range(210, 301):
            q = THERMAL['sigma']*THERMAL['emissivity']*THERMAL['viewFactor']*(THERMAL['panelK']**4-t**4)
            pts.append(p(t, q*data['emittingM2']/1000))
        d.poly(pts, ink, .81, 'hidden' if ink=='aft' else None)
        d.circle(p(THERMAL['sinkK'], data['capacityKW']), 1.75, ink, .43, 'paper')
        d.circle(p(data['maxSinkK'], data['loadKW']), 1.45, ink, .43, 'paper')
    d.label(73, 55, '4 PANELS', 3.52, 'fore', bold=True, mono=True, backdrop=True)
    d.label(73, 100, '3 PANELS', 3.52, 'aft', bold=True, mono=True, backdrop=True)
    d.line(p(210, T['loadKW']), p(300, T['loadKW']), 'pen', .43, 'centre')
    d.label(53, 123, f"DEMAND  {T['loadKW']:.1f} kW", 3.66, 'pen', bold=True, mono=True, backdrop=True)
    figure(d, 24, 186, 275, 'Screening equation', 'Q = ε σ F A (Tpanel⁴ − Tsink⁴)')
    d.words(24, 208, 272, 'The radiator is at 300 K. The effective sink is at 250 K. The model uses an emissivity of 0.88, a view factor of 0.80 and σ = 5.670374419 × 10⁻⁸ W/(m² K⁴). Both faces of an 82 × 18 m panel radiate heat.', 3.78, 'pen', 5.91)
    d.table(24, 233, [119, 78, 79], ['MEASURE', '4 PANELS', '3 PANELS'], [
        [name, f'{T[key]:,.2f}', (f'{U[key]:,.2f}', 'aft')] for name, key in [
            ('Area   /   m²', 'emittingM2'), ('Capacity   /   kW', 'capacityKW'), ('Load   /   kW', 'loadKW'),
            ('Net heat margin   /   kW', 'balanceKW'), ('Break-even sink   /   K', 'maxSinkK')
        ]
    ], 9.95, ['left', 'right', 'right'])
    d.words(24, 308, 273, 'The electrical loads produce 760 kW of heat. Each person adds 130 W. Other sources add 165 kW. One sink temperature represents the environment. Exposure to the Sun and Earth depends on station attitude.', 3.79, 'pen', 5.94)
    d.label(24, 352, 'OPEN   /   ROTARY COOLANT INTERFACES, CONDENSATION AND FREEZE PROTECTION', 3.36, 'aft', bold=True, mono=True)
    d.line((310, 22), (310, 356), 'light', .26)
    d.section(321, 26, 249, '02', 'Habitat water   /   one process stream')
    nodes = [(324, 'SUPPLY', '21.6'), (421, 'CABIN', '216.0'), (515, 'RECOVERY', '194.4')]
    for x, name, quantity in nodes:
        d.rect(x, 54, 51, 29, 'fore', .43, 'foreFill')
        d.label(x+25.5, 64, name, 3.78, 'fore', 'center', True, True)
        d.label(x+25.5, 76, quantity, 6.27, 'bold', 'center', True, True)
    d.arrow((375, 68.5), (421, 68.5), 'pen', .43, 3.76)
    d.arrow((472, 68.5), (515, 68.5), 'pen', .43, 3.76)
    d.poly([(540, 54), (540, 40), (399, 40), (399, 68.5)], 'fore', .44)
    d.tip((399, 40), (399, 67.7), 'fore', 3.35)
    d.circle((399, 68.5), 1, 'pen', .32, 'paper')
    d.arrow((540, 83), (540, 99), 'aft', .43, 3.73)
    d.label(535, 97, 'LOSS  21.6', 3.58, 'aft', 'right', True, True)
    d.label(468, 38, 'RETURN   90%', 3.56, 'fore', 'center', True, True)
    d.label(324, 97, 'FLOW   /   kg PER DAY', 3.46, 'dull', bold=True, mono=True)
    d.words(321, 114, 246, 'The water system processes 4.5 kg per person each day. For 48 people, the total is 216 kg per day. Water loss depends on the recovery rate. The calculation includes two separate reserves.', 3.79, 'pen', 6)
    d.field(321, 144, '30 days at 90% recovery', f"{H['nominalWaterKg']:,.0f} kg", 110)
    d.field(445, 144, '3 days without recovery', f"{H['unrecoveredBufferKg']:,.0f} kg", 121)
    d.words(321, 167, 247, 'The estimate excludes the initial supply and the reserves for other processes. It also excludes solid waste, food, oxygen production and humidity control.', 3.73, 'pen', 5.88)
    d.section(321, 199, 249, '03', 'Module volume and pressure')
    d.table(321, 212, [155, 94], ['ASSUMPTION OR ESTIMATE', 'VALUE'], [
        ['Gross envelope per module', f"{H['moduleOuterM3']:,.0f} m³"],
        ['Gas at 1.20 kg/m³ throughout', f"{H['grossAirBoundKg']/1000:.2f} t"],
        ['Trial pressure difference', f"{HAB['pressurePa']/1000:.3f} kPa"],
        ['Trial cylindrical wall gauge', f"{HAB['wallGauge']*1000:.0f} mm"],
        ['Uniform hoop stress', f"{H['hoopScreenMPa']:.1f} MPa"]
    ], 9.68, ['left', 'right'])
    figure(d, 321, 284, 246, 'Cylindrical membrane only', 'σθ = Δp r / t      r = 13 m')
    d.words(321, 307, 247, 'The total volume includes both end caps. Decks and tanks decrease the gas volume. The calculation uses an assumed wall thickness. The study specifies no allowable stress. Ports, joints, cracks, fatigue and other loads need separate checks.', 3.8, 'pen', 6)
    d.label(321, 352, 'OPEN   /   NO PRESSURE QUALIFICATION OR MASS CLOSURE', 3.42, 'aft', bold=True, mono=True)


def verification(d, fits):
    d.section(24, 26, 267, '01', 'Room fit    /    rigid geometry only')
    rows = []
    for key, slot in SLOTS.items():
        check = fits['roomFit'][key]
        rows.append([slot['id'], ROOMS[key]['name'], f"{check['positions']:,}",
                     f"{check['radialGapM']:.3f}", f"{check['axialGapM']:.3f}"])
    d.table(24, 39, [23, 94, 53, 46, 51], ['ID', 'ROOM', 'VERTICES', 'HULL  m', 'WAY  m'],
            rows, 10.5, ['left','left','right','right','right'])
    d.words(24, 127, 264, 'The check uses the deck coordinates of each vertex. It measures the distance to the cylinder axis and to the limits of the lift shafts. The shell and equipment decrease the available space.', 3.76, 'pen', 5.93)
    figure(d, 24, 158, 258, 'Hull gap to outer cylinder   /   m', '13 − max √(u² + (w − 3)²)')
    figure(d, 24, 182, 258, 'Axial gap to nearest way envelope   /   m', '21 − 2.2 − max |v − v₀|')
    d.section(309, 26, 261, '02', 'Assembly fit    /    reference model')
    d.table(309, 39, [136, 65, 60], ['ITEM', 'METHOD', 'RESULT'], [
        ['STEP solids', 'Read-back', f"{fits['bodies']:,}"],
        ['End cap to end cap', 'Axial sweep', f"{G['rotorClearance']:.3f} m"],
        ['Utilities to nearest sweep limit', 'Axial sweep', f"{fits['utilityStandoffM']:.3f} m"],
        ['Barrel to inner rim rail', 'Apothem less radius', f"{G['rimClearance']:.3f} m"],
        ['Car to rotating wall', 'Corner', f"{G['carRotatingGap']:.3f} m"],
        ['Car to bearing face', 'Axial gap', f"{G['carBearingGap']:.3f} m"],
        ['Car to spine', 'Radial gap', f"{G['carStaticGap']:.3f} m"],
        ['Spin closure at 30 s', 'Deck origins', '< 1 µm']
    ], 10.5, ['left', 'left', 'right'])
    d.words(309, 148, 260, 'On each wheel, three equal masses give a first moment of zero. The check calculates positions at 0, 3.4, 7.5, 18 and 29.75 seconds. The final check measures the position error after one full turn.', 3.75, 'pen', 5.96)
    d.words(309, 177, 260, 'The checks exclude fairings, loose equipment, joint overlap, tolerances and deflection. The final design also needs clearance checks for all moving parts.', 3.75, 'pen', 5.87)
    d.section(24, 210, 546, '03', 'Tests and analyses that the design still needs', ink='aft')
    d.table(24, 222, [25, 85, 132, 226, 78], ['ID', 'TOPIC', 'DRIVER', 'EVIDENCE STILL REQUIRED', 'METHOD'], [
        ['V01', 'Structure', 'Rim modes, failed way, imbalance', 'Coupled dynamics, joints, fatigue and loss-of-load-path cases', 'Analysis / test'],
        ['V02', 'Pressure', 'Seal drift, leaks, rupture', 'Fracture control, pressure cycles, joint inspection and leak tests', 'Test / inspect'],
        ['V03', 'Transfer', 'Power loss during carriage motion', 'Full-scale transfer rig with faults, brakes, retrieval and alternate access', 'Demonstrate'],
        ['V04', 'Life support', 'Heat, air, waste, isolation', 'Closed-loop cabin trial and fault-tree review including water inventory', 'Test / analysis'],
        ['V05', 'Crew', 'Rotation, vision, reach and egress', 'Human-in-the-loop trials for head turns, navigation and assisted escape', 'Demonstrate'],
        ['V06', 'Orbit', f"Debris and radiation at {ORBIT['altitudeKm']} km", 'Comparison of shielding, collision risk, reboost and disposal at lower altitudes', 'Analysis'],
        ['V07', 'Utilities', 'Shadowing and thermal extremes', 'Time history with off-pointing, aged cells, sink geometry and peak loads', 'Analysis / test'],
        ['V08', 'Delivery', 'Size, interfaces and throughput', 'Packaging, logistics, tug fleet, construction jigs and schedule reserves', 'Trade study']
    ], 11.19, size=3.8, ink='aft')
    d.label(24, 338, 'SCOPE', 3.68, 'aft', bold=True, mono=True)
    d.words(54, 338, 513, 'A gap in the model gives the distance between rigid parts. The operating clearance also depends on motion, deflection, temperature, tolerances and maintenance access. These results give no safety margin or approval for flight.', 3.84, 'pen', 5.97)


def basis(d):
    d.section(24, 26, 258, '01', 'Datums and signs')
    o = (89, 89)
    d.grid(25, 39, 124, 100)
    d.circle(o, 35, 'rule', .28)
    d.circle(o, 3.4, 'pen', .33)
    d.circle(o, .97, None, fill='pen')
    d.arrow(offset(o, 5), offset(o, 48), 'fore', .42, 3.51)
    d.arrow(offset(o, 0, -5), offset(o, 0, -44), 'fore', .42, 3.51)
    d.label(138, 90, '+Y', 3.5, 'fore', bold=True, mono=True)
    d.label(93, 46, '+Z', 3.5, 'fore', bold=True, mono=True)
    d.label(81, 95, '+X', 3.5, 'pen', 'right', True, True)
    d.arc(o, 20, 0, 49, 'aft', .39, arrow=3.41)
    d.line(o, at(o, 35, 49), 'aft', .34)
    d.circle(at(o, 35, 49), 2.55, 'aft', .42, 'aftFill')
    d.label(113, 79, 'θ', 4.21, 'aft', bold=True)
    d.label(87, 134, 'LOOKING ALONG −X', 3.5, 'dull', 'center', True, True)
    d.words(158, 47, 123, 'The origin is at the center of the fixed spine. The +X axis points forward. Azimuth increases from +Y to +Z in accordance with the right-hand rule.', 3.77, 'pen', 5.92)
    d.words(158, 82, 122, 'At time t in seconds, the azimuth is θ₀ + 6snt degrees. The speed n is in rpm. The sign s is +1 on A and −1 on B.', 3.77, 'pen', 5.92)
    d.words(158, 117, 122, 'Each room uses local axes from AR-105. At v = v₀ the deck crosses the module midplane at X = ±42 m.', 3.74, 'pen', 5.89)
    d.table(24, 154, [29, 57, 62, 54, 56], ['ID', 'X  m', 'θ₀  deg', 'v₀  m', 'SHEET'], [
        [s['id'], f"{s['x']:+.2f}", f"{s['angle']:.2f}", f"{s['roomOriginY']:.2f}", f'AR-{201+i}'] for i, s in enumerate(SLOTS.values())
    ], 9.73, ['left','right','right','right','right'])
    d.section(24, 239, 258, '02', 'Line conventions and units')
    for j, (label, weight, dash, ink) in enumerate([
        ('Visible edge or section cut', .53, None, 'bold'), ('Hidden or reserved feature', .31, 'hidden', 'dull'),
        ('Axis or line of symmetry', .3, 'centre', 'dull'), ('Sweep or cutting limit', .36, 'phantom', 'aft')
    ]):
        y = 254+j*9
        d.line((25, y), (74, y), ink, weight, dash)
        d.label(81, y+1.1, label, 3.66)
    d.words(24, 297, 254, 'Dimensions are in meters unless a drawing gives other units. The STEP file uses millimeters. The parts list and DXF files use meters. One metric ton is 1,000 kg. Energy is in kWh. Power is in kW.', 3.77, 'pen', 5.96)
    d.words(24, 333, 254, 'Arrows show the view direction. Hatching identifies material in section or an area that must stay clear. NTS means no scale. The specified scales apply to A2 paper at 100%. Rounding can cause small differences.', 3.77, 'pen', 5.95)
    d.line((292, 22), (292, 356), 'light', .28)
    d.section(303, 26, 267, '03', 'Background literature')
    for i, (code, title, scope) in enumerate(REFERENCES):
        y = 40+i*232/len(REFERENCES)
        d.label(303, y, f'R{i+1:02}', 3.62, 'fore', bold=True, mono=True)
        d.label(320, y, code, 3.38, 'dull', bold=True, mono=True)
        d.label(320, y+7, title, 4.48, 'bold', bold=True)
        d.label(320, y+13, scope, 3.62, 'pen')
        d.line((303, y+17), (570, y+17), 'light', .23)
    d.section(303, 281, 267, '04', 'Configuration A   /   first issue', ink='aft')
    d.words(303, 295, 264, 'Arcadia is an independent design study. The dimensions, mass estimates and performance targets apply only to this concept. The references give technical information. They do not indicate approval or affiliation.', 3.75, 'pen', 5.98)
    d.words(303, 322, 265, 'The website supplies the inputs, results, room clearances and parts list. The drawings show the reference configuration. Changes to the controls on the website affect only the test case.', 3.75, 'pen', 5.98)


def study(d, fits):
    if d.code == '305':
        verification(d, fits)
    else:
        {'301': orbit_and_spin, '302': mass, '303': power, '304': thermal, '306': basis}[d.code](d)
