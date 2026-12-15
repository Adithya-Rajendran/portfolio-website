# Main deck route sheets with model sections and conceptual lift connections.
from __future__ import annotations

import math

import edges
from crew import box, note, tag
from drawing import offset
from model import ROOMS, ROUTES, SLOTS, STRUCT as D


SCALES = dict(lobby=125, projects=125, writing=80, about=75, experience=95, comms=85)
TASKS = {
    'lobby': (
        ('Orient the crew', 'Two passages skirt the display and join the same lift, L1. Keep the center of the arrival area level. Mark 04 as the direct route to L2. Leave both long aisles clear during a briefing.'),
        ('Inspect the display', 'Set a cart on the service pad behind the orbital display. Isolate the projector. Change one optical module at a time. Keep carts out of the turning areas.'),
        ('Park the robot', 'Hold the mobile unit beside the right bench at u +6.95, v +9.50. Connect the charger only after the wheels lock. Keep planter trays captive. Test an obstructed approach to either portal.')
    ),
    'projects': (
        ('Receive a kit', 'Bring closed carriers from L1 along the right gallery. Start at the inspection bench. Build large assemblies on the stand from smaller parts. Establish mass and lift limits before moving a load.'),
        ('Set up the stand', 'Use the pad at the end of the aisle to align a test fixture. Secure the tool cart and loose fasteners. Keep the overhead rail clear of suspended loads during crew transfer.'),
        ('Run a camera trial', 'Guard the arm’s sweep. Provide a local stop and restart by the operator. Capture debris at each bench. Verify isolation, lockout and fume control before powered work.')
    ),
    'writing': (
        ('Request a record', 'Use the left aisle to reach the reading area. Keep books latched until the retrieval unit reaches the dock. Confirm the selected record before releasing the tray.'),
        ('Inspect the handoff', 'Place the service cart to the right of the dock. Park the mechanism and remove drive power. Check the book restraint and replace the reader from the service side.'),
        ('Return to service', 'Test loss of position and an obstructed path with the aisle empty. A person must authorize restart. Keep an offline copy of flight procedures available at both ends of the module.')
    ),
    'about': (
        ('Protect the resident', 'This is a private cabin with an observation display. Route routine traffic along the crew deck below. Maintain emergency access to both exits. Transfer the Q8 assignment here from AR-402.'),
        ('Use the quiet period', 'Close the shade and turn off the display for sleep. Retain a low alarm light and an independent call circuit. Secure personal objects in the bedside bins before transfer.'),
        ('Service the display', 'Use the pad beside the folio for local checks. Protect private records before service. Access the image panels from the outer gallery. Verify fan noise and air movement at the berth.')
    ),
    'experience': (
        ('Load a scenario', 'Approach the chart table from 04 or the outer arc. Keep the sky projection separate from the working display. Mark simulation mode at every active console.'),
        ('Reach the chart table', 'Reserve the pad for a seated operator and a removable control panel. Lock the seat in use and during stowage. Provide a tactile input at the edge of the table.'),
        ('Recover a failed display', 'Keep an independent readout for position and time. Isolate projection power before servicing the optics. Compare the chart with an independent solution before resuming a trial.')
    ),
    'comms': (
        ('Receive a call', 'Keep the cross aisle clear between the left entry and 04. Stow headsets in individual docks. Move private conversations to the call booth at a +8 on the lower crew deck.'),
        ('Maintain the terminal', 'Place a diagnostic unit on the pad beside the relay. Switch to the standby path before opening the rack. Check the antenna selector and replace a single signal unit.'),
        ('Verify the circuit', 'Keep the delay simulator off the live path. Confirm the station clock and the selected channel. Test local alarms during a link outage. Retain a separate crew call circuit.')
    )
}


def plate(d, name, traces, row):
    scale = SCALES[name]
    k = 1000/scale
    lines = traces['plan']
    sample = [pt for group in lines.values() for line in group for pt in line]
    left, bottom = map(min, zip(*sample))
    right, top = map(max, zip(*sample))
    if (right-left)*k > 221 or (top-bottom)*k > 299:
        raise ValueError(f'{name} needs a smaller plan scale')
    def p(u,v):
        return 137 + k*(u-(left+right)/2), 191 - k*(v-(bottom+top)/2)
    d.section(23,26,229,'01','Travel and task areas   /   +v up','1:'+str(scale))
    d.grid(24,36,226,308, k*2)
    for route in row['routes']:
        d.poly([p(*pt) for pt in route['room']], 'foreFill', k*ROUTES['clearWidth'])
    for pt in ROUTES['rooms'][name]['turns']:
        d.circle(p(*pt),k*ROUTES['turnDiameter']/2,None,fill='foreFill')
    for group, ink, weight in [('edges','rule',.206),('cut','pen',.51)]:
        d.multi([[p(*pt) for pt in path] for path in lines[group]],ink,weight)
    for pt in ROUTES['rooms'][name]['turns']:
        d.circle(p(*pt),k*ROUTES['turnDiameter']/2,'fore',.48,dash='hidden')
        d.cross(p(*pt),2.1,'fore',.34)
    for i,route in enumerate(row['routes']):
        path = [p(*pt) for pt in route['room']]
        d.poly(path, 'paper', 1.17)
        d.poly(path, 'fore', .71)
        d.tip(path[-2],path[-1], 'fore',6.14)
        if not i:
            d.tip(path[1],path[0], 'fore',6.14)
        anchor = path[-1]
        sign = 1 if anchor[0] > 137 else -1
        dx = sign*(12.4 if name == 'experience' else 15.1)
        d.point(anchor,route['entry'],offset(anchor,dx,-12),'fore')
    start = p(*row['routes'][0]['room'][0])
    d.point(start,'04',offset(start,-16.7,-10.2),'fore')
    u0,v0,u1,v1 = row['taskPad']
    a,b = p(u0,v1)
    w,h = (u1-u0)*k,(v1-v0)*k
    d.rect(a,b,w,h,'aft',.48,'aftFill')
    d.hatch(a,b,w,h,'aft',.21,2.44)
    d.marker((a+w/2,b+h/2),'S','aft',3.86)
    focus = p(*row['feature'][:2])
    target = offset(focus,-16, -10.4) if name=='about' else offset(focus,17,-10.4)
    d.point(focus,'02',target,'aft')
    d.bar(27,355,scale,4)
    d.label(251,356,f"SECTION   w +{edges.PLAN_CUT:.2f}   /   VIEW −w",3.28,'dull','right',True,True)


def overview(d,name,row):
    k=4
    x,y=323,142
    v0=row['originV']
    def p(u,v):
        return x+u*k, y-(v-v0)*k
    room = ROOMS[name]
    d.section(264,26,117,'02','To the lifts','1:250')
    half = math.sqrt(D['moduleRadius']**2-D['deckOffset']**2)
    a,b = p(-half,v0+D['barrel']/2)
    d.rect(a,b,2*half*k,D['barrel']*k,'bold',.53,'field')
    d.line((x,b-5),(x,b+D['barrel']*k+5),'dull',.22,'centre')
    for pos in range(-20,21,5):
        for sign in (-1,1):
            d.line(p(sign*half,v0+pos),p(sign*(half-.48),v0+pos),'rule',.25)
    w = room['width']
    if room['shape']=='round':
        d.circle(p(0,v0),w*k/2,'pen',.38,'paper')
    else:
        box(d,p,-w/2,room['y'][0],w,room['y'][1]-room['y'][0],'pen','paper',.38)
    if name=='lobby':
        box(d,p,-6.9,26,13.8,3.44,'dull','shade',.29)
        tag(d,p(0,27.72),'DISPLAY','dull',2.96)
    for route in row['routes']:
        d.poly([p(*pt) for pt in [*route['rear'],*route['room'],*route['gallery']]],'foreFill',ROUTES['clearWidth']*k)
    for route in row['routes']:
        for cat in ['rear','room','gallery']:
            path = [p(*pt) for pt in route[cat]]
            d.poly(path,'fore',.62,dash='hidden' if cat!='room' else None)
            if cat=='gallery':
                for center in path[1:-1]:
                    d.circle(center,ROUTES['turnDiameter']*k/2,'fore',.26,dash='dot')
        for point in (route['room'][0],route['room'][-1]):
            d.circle(p(*point),1.21,'fore',.37,'paper')
    for idx,v in enumerate(row['liftAxisV']):
        q = p(0,v)
        d.circle(q,D['liftRadius']*k,'fore',.52,'paper')
        d.circle(q,D['clearBore']*k/2,'pen',.23)
        tag(d,q,'L'+str(2-idx),'fore',3.61)
    mid = (-4.4 if name in ('projects','experience','about') else 3.95) if name!='lobby' else 0
    tag(d,p(mid,v0),row['id'],'bold',3.66,backdrop=True)
    d.label(323,248,'48 m BARREL   /   HEADS OMITTED',3.05,'dull','center',True,True)
    d.section(264,264,117,'03','Drawing key')
    for i,label in enumerate([
        f"Level aisle, {ROUTES['clearWidth']:.2f} m wide", f"Turning area, Ø{ROUTES['turnDiameter']:.2f} m", 'Passage outside room',
        'Service or work area', 'L1  /  Lift at a +21.00', 'L2  /  Lift at a −21.00'
    ]):
        a,b = 273,279+i*13.42
        if i==0:
            d.line((a-5,b),(a+5,b),'foreFill',5.1)
            d.arrow((a-5,b),(a+5,b),'fore',.52,3.08)
            d.tip((a+5,b),(a-5,b),'fore',3.08)
        elif i==1:
            d.circle((a,b),4.43,'fore',.41,'foreFill','hidden')
        elif i==2:
            d.line((a-6,b),(a+6,b),'fore',.56,'hidden')
        elif i==3:
            d.marker((a,b),'S','aft',4.18)
        else:
            d.marker((a,b),'L'+str(i-3),'fore',4.32)
        d.label(a+11,b+1.3,label,3.68)


def duty(d,name,row):
    room = ROOMS[name]
    route = row['routes'][0]
    center = ROOMS[name]['feature']
    pad = ROUTES['rooms'][name]['service']
    x = 395
    d.section(x,26,176,'04','Deck references','u, v')
    points = [
        ['04','To L2',*route['room'][0]],
        ['01','To L1',*route['room'][-1]],
        *([['05','Also to L1',*row['routes'][1]['room'][-1]]] if len(row['routes']) > 1 else []),
        ['02',room['featureName'],*center[:2]],
        ['S','Task center',*pad[:2]],
        ['L1','Primary lift axis',0,row['liftAxisV'][1]],
        ['L2','Rear lift axis',0,row['liftAxisV'][0]]
    ]
    d.table(x,36,[16,86,37,37],['ID','POINT','u','v'],[
        [(key,'aft' if key in ['02','S'] else 'fore'),label,f'{u:.3f}',f'{v:.3f}'] for key,label,u,v in points
    ],step=69/(len(points)+1),align=['left','left','right','right'],size=3.65)
    d.label(x,114,f"S   /   {pad[2]:.2f} × {pad[3]:.2f} m      a = v − {row['originV']:.2f}",3.52,'aft',bold=True,mono=True)
    d.section(x,131,176,'05','Lift face to lift face','m')
    run_label = '04–01 or 05' if len(row['routes'])>1 else '04–01'
    d.table(x,140,[40,49,40,47],['L2–04',run_label,'TO L1','TOTAL'],[
        [f"{route['toRear']:.2f}",f"{route['inside']:.2f}",f"{route['toLift']:.2f}",(f"{route['lengthToFaces']:.2f}",'fore')]
    ],step=9.57,align=['right']*4,size=4.2)
    d.words(x,168,173,f"Plan for travel in both directions. The gap from pad S to the planned aisle or turn area is {route['workPadGap']:.2f} m. Test the route with doors, tools and crew in position. See AR-404.",3.73,line=5.64)
    d.section(x,193,176,'06','Operating sequence')
    for i,(title,paragraph) in enumerate(TASKS[name]):
        baseline = 207+i*48
        end = note(d,x,baseline,174,f'0{i+1}   /   {title}',paragraph,'fore' if i!=1 else 'aft')
        if end > baseline+47:
            d.warnings.append('Operating notes exceed space')
    index = list(SLOTS).index(name)
    d.label(x,355,f'ROOM SECTION   AR-{201+index}     /     ACCESS STUDY   AR-401',3.32,'dull',bold=True,mono=True)


def draw(d,name,row,cache):
    d.line((257,21),(257,356),'light',.25)
    d.line((388,21),(388,356),'light',.25)
    plate(d,name,edges.room(name,cache),row)
    overview(d,name,row)
    duty(d,name,row)
