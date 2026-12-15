# Lift motion, service clearances and human factors sheets for Arcadia.
from __future__ import annotations

import math

from crew import tag
from drawing import at, offset
from model import HAB, ROUTES, SPIN, STRUCT as D, SUPPORT, rotation


def profile(d,tr):
    d.section(23,26,292,'01','Radial transfer at design speed','2 rpm')
    left,right,top,bottom = 44,290,52,128
    def x(r):
        return left + (r-tr['start'])/tr['travel']*(right-left)
    def p(r):
        return (x(r),bottom-(bottom-top)*tr['omega']**2*r/10)
    def q(r):
        head = tr['airDensity']*tr['omega']**2*(r*r-tr['start']**2)/2000
        return (x(r),bottom-(bottom-top)*head/1.5)
    radii = [tr['start'],60,100,140,180,tr['end']]
    for i in range(6):
        y = bottom-i*(bottom-top)/5
        d.line((left,y),(right,y),'light' if i else 'dull',.22 if i else .39)
        d.label(left-3,y+1.03,str(i*2),3.39,'fore','right',True,True)
        d.label(right+3,y+1.03,f'{i*.3:.1f}',3.39,'aft',bold=True,mono=True)
    for r in radii:
        d.line((x(r),top),(x(r),bottom),'light',.24,'hidden')
        tag(d,(x(r),bottom+6.3),f'R{r:g}','dull',3.27)
    points = [tr['start']+j*tr['travel']/100 for j in range(101)]
    d.poly([p(r) for r in points],'fore',.8)
    d.poly([q(r) for r in points],'aft',.7,'hidden')
    for r in radii:
        d.circle(p(r),1.04,'fore',.39,'paper')
        d.rect(*offset(q(r),-.91,-.91),1.82,1.82,'aft',.39,'paper')
    d.label(left,43,'SPIN ACCELERATION   /   m/s²',3.37,'fore',bold=True,mono=True)
    d.label(right,43,'AIR PRESSURE RISE   /   kPa',3.37,'aft','right',True,True)
    tag(d,(x(95),80),'ω²r','fore',4.37)
    tag(d,(x(158),108),'Δp = ½ ρ ω² (r² − 19²)   /   Pa','aft',3.68,backdrop=True)
    d.field(24,149,'Lift travel',f"{tr['travel']:g} m",64)
    d.field(96,149,'At R19',f"{tr['initialAcceleration']:.3f} m/s²",67,'fore')
    d.field(171,149,'At R224',f"{tr['deckAcceleration']:.3f} m/s²",67,'fore')
    d.field(245,149,'Coriolis at 2 m/s',f"{tr['transverseAcceleration']:.3f} m/s²",69,'aft')
    d.words(24,170,289,'Slow the lift near the drum. At 2 m/s the sideways acceleration nearly equals the local spin acceleration at R19. Provide restraints and test stops in both directions.',3.78,line=5.9)


def shell(d,decks):
    d.section(23,195,292,'02','Lower shell section   /   a = 0','1:100')
    x,y,k=168,218,10
    r=D['moduleRadius']
    h=D['deckOffset']
    def point(u,w):
        return x+u*k, y+(h-w)*k
    d.grid(32,206,271,146)
    d.poly([point(r*math.cos(math.pi*t/96), h-r*math.sin(math.pi*t/96)) for t in range(97)],'bold',.72)
    d.line((x-r*k-3,y),(x+r*k+3,y),'dull',.29,'centre')
    d.line((x,208),(x,355),'dull',.23,'centre')
    d.cross((x,y),3,'pen',.32)
    tag(d,(x,211),'AXIS   R221','dull',3.36,backdrop=True)
    half=math.sqrt(r*r-h*h)
    d.line(point(-half,0),point(half,0),'fore',.83)
    tag(d,(x,y+h*k-6),'MAIN   /   w  0.00   /   R224.00','fore',3.71,backdrop=True)
    for name,info in decks.items():
        ink='aft' if name=='service' else 'fore'
        span=info['width']/2
        floor=info['floor']
        a,b=point(-span,floor+info['height'])
        d.rect(a,b,2*span*k,info['height']*k,ink,.36,ink+'Fill')
        d.line(point(-span,floor),point(span,floor),ink,.8)
        d.line(point(-1.2,floor),point(-1.2,floor+info['height']),ink,.31,'hidden')
        d.line(point(1.2,floor),point(1.2,floor+info['height']),ink,.31,'hidden')
        z=point(0,floor+info['height']/2)[1]
        tag(d,(x-span*k*.55,z-3),name.upper(),ink,3.75)
        tag(d,(x-span*k*.55,z+3),f"w {floor:+.2f}",ink,3.53)
        tag(d,(x+span*k*.55,z-3),f"R{info['radius']:.2f}",ink,3.77)
        tag(d,(x+span*k*.55,z+3),f"{info['height']:.2f} HIGH",ink,3.53)
        tag(d,(x,z),'2.40',ink,3.28)
        hypot=math.hypot(span,h-floor)
        corner=point(span,floor)
        limit=point(span*r/hypot,h-(h-floor)*r/hypot)
        d.line(corner,limit,'aft',.43)
        d.circle(corner,.8,'aft',.26,'paper')
        d.circle(limit,.8,'aft',.26,'paper')
        d.leader(((corner[0]+limit[0])/2,(corner[1]+limit[1])/2),offset(corner,16,7),
                 f"{info['gaps']['shell']:.3f}",'aft',size=3.41)
        d.dh(a,a+span*2*k,b,b-1.9 if name=='service' else b-4.5,f"{span*2:.2f}",ink,size=3.13)
    d.label(24,355,'GAPS TO OUTER CYLINDER   /   SLABS AND FITTINGS EXCLUDED',3.31,'dull',bold=True,mono=True)


def lift(d,tr):
    d.section(331,26,240,'03','Radial lift   /   end view','1:40')
    x,y,k=394,105,25
    a,b=tr['liftFootprint']
    d.grid(333,38,121,127)
    d.circle((x,y),D['liftRadius']*k,'bold',.61,'shade')
    d.circle((x,y),D['clearBore']*k/2,'fore',.5,'paper')
    d.rect(x-b*k/2,y-a*k/2,b*k,a*k,'pen',.54,'foreFill')
    d.rect(x-b*k/2+1.14,y-a*k/2+1.14,b*k-2.28,a*k-2.28,'fore',.26)
    d.line((x-b*k/2,y-a*k/2),(x+b*k/2,y+a*k/2),'dull',.25,'hidden')
    d.cross((x,y),3.7,'fore',.27)
    tag(d,(x,y-4),'LIFT','fore',3.58,backdrop=True)
    tag(d,(x,y+4),'1.80 × 2.40','fore',3.24,backdrop=True)
    d.dh(x-b*k/2,x+b*k/2,y-a*k/2,62,'1.80')
    d.dv(y-a*k/2,y+a*k/2,x-b*k/2,x-b*k/2-9.7,'2.40')
    d.leader((x+b*k/2,y+a*k/2),(430,151),'0.30','aft',size=3.3,tail=4)
    d.dh(x-D['liftRadius']*k,x+D['liftRadius']*k,y,170,'Ø4.40   EXTERNAL')
    d.label(466,46,'FROM THE SPINE TO A DECK',3.63,'fore',bold=True,mono=True)
    d.words(466,55,104,'The transfer car follows the drum at R8.5. After the speeds match and the connection seals, the crew enters a separate lift. See AR-103.',3.7,line=5.7)
    d.words(466,91,104,'A 3.00 m diagonal fits inside the 3.60 m bore. The 0.30 m corner gap must accommodate guides, drives and deflection.',3.7,line=5.7)
    d.words(466,127,104,'Check clear cabin size after lining. Test door motion, emergency braking, manual recovery and a litter transfer with attendants.',3.7,line=5.7)


def transfer(d,data):
    tr=data['transfer']
    d.line((323,21),(323,356),'light',.24)
    profile(d,tr)
    shell(d,data['decks'])
    lift(d,tr)
    d.section(331,195,240,'04','Pressure head and route availability')
    d.table(331,206,[55,52,61,72],['FLUID','DENSITY kg/m³','R19 → R224','DESIGN ACTION'],[
        ['Cabin air',f"{tr['airDensity']:.1f}",f"{tr['pressureRiseAir']/1000:.3f} kPa",'Equalize at stops'],
        ['Water',f"{tr['waterDensity']:,.0f}",f"{tr['pressureRiseWater']/1e6:.3f} MPa",'Segment fluid circuits']
    ],10.05,['left','right','right','left'],size=3.7)
    d.words(331,247,239,'Assume steady rotation and a continuous fluid column at constant density. A pressure break shortens the column. Check wall loads in each segment, including closed return loops.',3.83,line=6.05)
    d.words(331,276,239,'The spoke runs 189 m from R19 to R208. The lift travels 16 m farther to the main floor and serves both lower levels. Each lower landing bridges 0.80 m to the lift face. In A01 only 0.60 m separates the rear opening and L2. Keep the sill level.',3.83,line=6.05)
    d.words(331,305,239,'Put the pressure boundary at the lift. Provide a manual release on each side, emergency power and a call circuit. Test escape to the other shaft with one route blocked. Both shafts still depend on the same rotating drum.',3.83,line=6.05)
    d.label(331,351,'OPEN   /   STALLED CAR RECOVERY, SHELTER TIME AND RETURN VEHICLE ACCESS',3.35,'aft',bold=True,mono=True)


def turning(d,tr):
    d.section(23,26,250,'01','Aisle and turn   /   proposed','1:40')
    x,y,k=120,95,25
    diameter=ROUTES['turnDiameter']
    w=ROUTES['clearWidth']
    l,b=tr['litter']
    d.grid(24,39,246,111)
    d.line((x-74,y),(x+74,y),'foreFill',w*k)
    d.line((x-75,y-w*k/2),(x+75,y-w*k/2),'fore',.32,'hidden')
    d.line((x-75,y+w*k/2),(x+75,y+w*k/2),'fore',.32,'hidden')
    d.circle((x,y),diameter*k/2,'fore',.55,'paper')
    d.circle((x,y),math.hypot(l,b)*k/2,'aft',.36,dash='dot')
    for angle in [0,90,34]:
        def p(u,v):
            return at(at((x,y),u*k,angle),v*k,angle+90)
        points = [p(a*l/2,c*b/2) for a,c in [(-1,-1),(-1,1),(1,1),(1,-1)]]
        d.polygon(points,'aft' if angle==34 else 'rule',.48 if angle==34 else .23,
                  'aftFill' if angle==34 else None, None if angle==34 else 'hidden')
    d.cross((x,y),2,'aft',.32)
    d.dh(x-30,x+30,y-30,53,'Ø2.40')
    d.dv(y-w*k/2,y+w*k/2,x-75,x-86,'1.50')
    d.leader((x+20,y+19),(x+47,y+36),'2.10 × 0.65   LITTER','aft',size=3.37)
    for sign in [-1,1]:
        d.arrow((x+sign*39,y),(x+sign*63,y),'fore',.45,3.17)
    xx=230
    d.rect(xx-23,y+26-64,46,64,'pen',.53,'field')
    d.rect(xx-20,y+26-60,40,60,'fore',.44,'foreFill')
    d.rect(xx-18.75,y+26-55,37.5,55,'dull',.29,'paper','hidden')
    tag(d,(xx,y-12),'TRAVEL','dull',3.23)
    tag(d,(xx,y-6),'1.50 × 2.20','dull',3.19)
    d.line((xx-26,y+26),(xx+26,y+26),'pen',.62)
    d.dh(xx-20,xx+20,y-34,46,'1.60')
    d.dv(y-34,y+26,xx+20,263,'2.40')
    tag(d,(xx,140),'MAIN EXIT   /   LEVEL SILL','fore',3.14)
    d.words(24,160,247,f"A centered litter has a {math.hypot(l,b):.3f} m diagonal and {tr['litterGap']:.3f} m radial clearance. The geometric check omits hands and assistants. Check the complete trip with a physical mockup, including approach angles, doors and the lift interior.",3.8,line=5.86)


def basis(d,data):
    turning(d,data['transfer'])
    d.section(289,26,282,'02','Habitability targets and tests')
    d.table(289,37,[85,66,131],['CONDITION','REFERENCE','MEASUREMENT'],[
        ['Passage or stowage','≥ 108 lx','Along the travel path and at stored items'],
        ['Ambient work','≥ 350 / 200 lx','Horizontal / vertical planes'],
        ['Technical or medical work','≥ 750 lx','At the task surface'],
        ['Sleep','≤ 0.02 lx','At the eyes during planned sleep'],
        ['Sleep beyond 30 days','NC-40','Continuous noise criterion curve']
    ],9.3,size=3.62)
    d.label(289,101,'NASA-STD-3001 VOL 2 REV F   /   TABLE 8.7-1 AND §6.6.1.8   /   PERFORMANCE UNTESTED',3.13,'dull',bold=True,mono=True)
    d.words(289,114,281,'Place controls on both sides of each pressure hatch. Show pressure difference, closure and latch state separately. Provide direct sight, manual equalization and tactile orientation. Keep a continuous handhold and independent route lights.',3.76,line=5.73)
    spin = rotation()
    d.words(289,139,281,f"Walking across the main floor at {SPIN['walkSpeed']} m/s produces {spin['coriolisMS2']:.3f} m/s² of Coriolis acceleration. The effect vanishes along the spin axis. The apparent vertical tilts by {spin['wideDeckTiltDeg']:.2f}° at the edge of the Atrium. Test balance and load handling in both directions.",3.76,line=5.73)
    d.words(289,164,281,'Use removable acoustic faces with a walnut pattern and enclosed backing. Test finish samples, bedding and planter housings for fire behavior and offgassing. Provide captive soil, liquid containment and access to inspect for mold.',3.76,line=5.73)
    d.section(23,195,339,'03','Design references   /   independent study')
    d.table(23,206,[88,72,179],['SOURCE','LOCATION','APPLICATION'],SUPPORT['sources'],10,size=3.56)
    d.words(23,298,336,'The project sets the door, aisle, lift and task dimensions. Reference values guide tests. A flight program would still need crew size ranges, suited and assisted movement trials, material tests and a hazard analysis.',3.82,line=5.9)
    d.words(23,324,336,'The room cuts come from the visual models. Colored bands show the proposed routes. Gross floor areas and nominal shell checks omit insulation, plumbing, structural thickness and tolerances. Establish the mass and balance of the loaded station after installation.',3.82,line=5.9)
    d.section(378,195,193,'04','Water allowance','AR-304')
    water=data['water']
    d.table(378,206,[71,78,44],['STREAM','BASIS','kg'],[
        ['Daily input','48 × 4.5',f"{water['processed']:.1f}"],
        ['Daily return','90% recovery',f"{water['processed']*HAB['recovery']:.1f}"],
        ['Daily makeup','10% loss',f"{water['makeup']:.1f}"],
        ['Normal reserve','30 days × 21.6',f"{water['nominal']:.0f}"],
        ['Recovery outage','3 days × 216',f"{water['buffer']:.0f}"],
        ['Station total','Two reserves',f"{water['nominal']+water['buffer']:,.0f}"],
        ['Each module','Six equal shares',f"{water['perModule']:.0f}"]
    ],9.93,['left','left','right'],size=3.62)
    d.words(378,298,192,'Keep 108 kg for routine losses and 108 kg for an outage in each module. The calculation covers one water stream. It excludes initial fill and other processes.',3.82,line=5.9)
    d.words(378,324,192,'Size food, oxygen, waste, heat and power reserves for the mission. Test a blocked lift and a prolonged loss of recovery before assigning a shelter duration.',3.82,line=5.9)
