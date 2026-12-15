# Living and service level plans, cabin detail and service rack cross section.
from __future__ import annotations

from arrangements import AISLE, CABINS, FACE, SERVICE
from model import ROUTES, SUPPORT


def tag(d, p, text, ink='pen', size=3.2, **opts):
    d.label(p[0], p[1]+size*.33, text, size, ink, 'center', True, True, **opts)


def note(d, x, y, width, title, paragraph, ink='fore'):
    d.label(x, y, title.upper(), 3.72, ink, bold=True, mono=True, max_width=width)
    return d.words(x, y+7.4, width, paragraph, 3.74, line=5.65)


def box(d, p, x, y, w, h, ink='pen', fill='field', weight=.28, r=0):
    a, b = p(x, y+h)
    c, e = p(x+w, y)
    d.rect(min(a,c), min(b,e), abs(c-a), abs(e-b), ink, weight, fill, radius=r)


def marker(d, x, y, text):
    d.rect(x-4.9, y-3.3, 9.8, 6.6, 'fore', .4, 'paper', radius=1)
    tag(d, (x, y), text, 'fore', 3.15)


def capsule(d, p, x, y, sign=1, detail=False):
    length, width = CABINS['bed']
    box(d, p, x, y, sign*length, width, 'pen', 'paper', .36, 1.4)
    box(d, p, x+.11*sign, y+.10, sign*.37, width-.2, 'dull', 'shade', .23, 1)
    for f in [.65, 1.83]:
        box(d, p, x+f*sign, y+.01, .08*sign, width-.02, 'rule', 'shade', .18)
    if detail:
        for a in [.92, 1.21, 1.50]:
            d.line(p(x+a*sign, y+.1), p(x+a*sign, y+width-.1), 'light', .2, 'dot')
        tag(d, p(x+1.25*sign, y+width/2), '2.20 × 0.90', 'pen', backdrop=True)


def cabin(d, p, detail=False):
    capsule(d, p, .22, 1.91, detail=detail)
    box(d, p, .22, .16, .58, 1.42, 'pen', 'shade', .35)
    box(d, p, 1.44, .16, 1.38, .47, 'dull', 'paper', .3)
    box(d, p, 3.10, .16, .7, .52, 'dull', 'shade', .3)
    d.line(p(.22,.9), p(.8,.9), 'dull', .22)
    if detail:
        for j in range(2):
            d.circle(p(.66,.53+j*.72), .79, 'pen', .35)
        for j in range(7):
            d.line(p(.09, 2.02+j*.11), p(.17, 2.02+j*.11), 'fore', .5)
            d.line(p(3.3, .25+j*.057), p(3.7, .25+j*.057), 'fore', .38)
        d.rect(*p(1.73,.53), 25.9, 8.4, 'pen', .24, 'field', radius=.5)
        d.rect(*p(2.22,.42), 3.5, 3.6, 'dull', .2, 'paper', radius=.55)
        d.line(p(.99,2.92), p(3.42,2.92), 'aft', .48, 'hidden')
        for point, direction in [((.22,2.84), (1.02,2.84)), ((3.42,1.14), (3.42,.72))]:
            d.arrow(p(*point), p(*direction), 'fore', .5, 2.3)
        for text, point in [('01',(.53,1.2)), ('02',(2.09,.9)), ('03',(3.45,.45)), ('04',(.33,2.49)), ('05',(2.91,2.63))]:
            d.marker(p(*point), text, 'aft' if text == '05' else 'fore', 4.0)


def fittings(d, p, key, rect):
    x0, y0, x1, y1 = rect
    x, y = (x0+x1)/2, (y0+y1)/2
    s = -1 if x < 0 else 1
    if key.startswith('Q'):
        def local(u, a):
            return p(s*(AISLE + CABINS['width'] - u), y0 + a)
        cabin(d, local)
        tag(d, local(2.66,1.35), key, 'fore', 3.28)
        return
    if key == 'Mess':
        box(d, p, -8.78, 6.31, .84, 7.38, 'dull', 'shade')
        for j in range(6):
            d.line(p(-8.78,7.54+j*1.23),p(-7.94,7.54+j*1.23),'pen',.21)
        box(d, p, -5.9, 8.17, 1.22, 3.74, 'pen', 'paper', .32, 1.85)
        for j in range(4):
            for side in [-1,1]:
                box(d, p, -5.57+side*1.11, 8.43+j*.9, .55, .55, 'dull', 'shade', .24, .72)
        tag(d, p(-4.8,13), 'MESS / 8')
        tag(d, p(-4.8,7.14), 'GALLEY', 'dull', 2.94)
        return
    if key in ('Exercise', 'Clinic', 'Private call', 'WC', 'Wash'):
        box(d, p, s*8.71, y0+.38, -s*.6, y1-y0-.76, 'dull', 'shade')
        pos = (4.08 if x>0 else x,y)
        if key == 'Exercise':
            pos = (x,-10.87)
            for j in range(2):
                box(d,p,-7.4,-13.60+j*4.12,4.63,1.43,'rule','paper',.28,1.6)
                box(d,p,-7.1,-13.38+j*4.12,2.86,1.03,'dull','field',.25,.7)
                d.circle(p(-3.62,-12.90+j*4.12),3.27,'dull',.31,'shade')
        elif key == 'Clinic':
            capsule(d, p, 5.32, 12.61)
        elif key == 'Private call':
            pos = (4.36,8.83)
            box(d,p, 2.68,6.41,1.96,.5,'dull','paper')
            d.circle(p(3.71,7.31),1.85,'pen',.24,'shade')
        elif key == 'Wash':
            pos = (3.94,-7.17)
            for j in range(2):
                box(d,p,3.91+j*2.1,y0+.22,1.64,1.52,'rule','paper',.25)
                d.cross(p(4.73+j*2.1,y0+.98),3.27,'dull',.32)
        else:
            for j in range(2):
                box(d,p,5.97,y0+.33+j*1.78,1.64,1.52,'rule','paper',.25)
                d.ellipse(p(6.9,y0+1.08+j*1.78),2.69,2.19,'dull',.25,'shade')
        tag(d, p(*pos), key.upper(), size=3.1, max_width=29, backdrop=True)
        return
    if abs(x)>6:
        for j in range(4):
            box(d, p, s*8.81, y0+.35+j*1.34,-s*.93,1.26,'rule','shade')
        tag(d, p(s*6.38,y), key.upper(), 'dull', 3.15, turn=-90)
        return
    for j in range(5):
        box(d,p,s*(1.72+j*1.38),y0+.35,s*1.3,.82,'dull','shade')
    tag(d, p(x,y+.38),key.upper())


def threshold(d, p, center, across=False, width=1.22):
    x, y = center
    if across:
        ends = p(x-width/2,y), p(x+width/2,y)
    else:
        ends = p(x,y-width/2), p(x,y+width/2)
    d.line(*ends, 'paper', 1.37)
    d.line(*ends, 'fore', .26, 'dot')
    for point in ends:
        d.circle(point,.59,'fore',.26,'paper')


def deckplan(d, info, crew):
    x, y, k = (118 if crew else 109), 191, 8
    def p(u, a):
        return x+u*k, y-a*k
    left, bottom, right, top = info['bounds']
    zones = info['zones']
    width = 189 if crew else 171
    d.section(23,26,width,'01', ('Crew' if crew else 'Service')+' deck   /   +a up', '1:125')
    d.grid(24,37,width,310,8)
    a, b = p(left,top)
    c, e = p(right,bottom)
    box(d, p, left,bottom,right-left,top-bottom,'bold','field',.74)
    if crew:
        for key, rect in zones.items():
            if key == 'Passage':
                continue
            x0, y0, x1, y1 = rect
            box(d,p,x0,y0,x1-x0,y1-y0,'pen','field' if key.startswith('Q') else 'paper',.46)
            fittings(d,p,key,rect)
    else:
        for key, rect in zones.items():
            if key == 'Passage':
                continue
            x0, y0, x1, y1 = rect
            xmid, ymid = (x0+x1)/2, (y0+y1)/2
            kind = key.split()[1]
            if kind == 'chase':
                box(d,p,x0,y0,x1-x0,y1-y0,'rule','shade')
                for j in range(3):
                    u = xmid+(j-1)*.37
                    d.line(p(u,y0),p(u,y1),'fore' if xmid<0 else 'aft',.32)
                    for v in (y0+.37, y1-.37):
                        d.circle(p(u,v),.67,'dull',.2,'paper')
            elif kind == 'rack':
                pitch = SERVICE['cellPitch']
                for j in range(round((y1-y0)/pitch)):
                    low = y0+j*pitch
                    box(d,p,x0,low,x1-x0,pitch,'pen','field',.3)
                    box(d,p,x0+.18,low+.16,x1-x0-.36,pitch-.32,'dull','paper',.18,.5)
                    d.line(p(xmid-.16, low+.57), p(xmid+.16, low+.57), 'pen', .43)
            else:
                box(d,p,x0,y0,x1-x0,y1-y0,'light','paper',.19)
                for v in [ymid-1.24,ymid+1.24]:
                    direction = -1 if xmid < 0 else 1
                    d.arrow(p(xmid+direction*.55,v),p(xmid-direction*.54,v),'rule',.27,1.73)
                marker(d, *p(xmid,ymid), key[:2])
        for code, s in [('1',-1), ('2',1)]:
            tag(d, p(4.41*s,19.08),'ROW '+code,'dull',3.25)
    box(d,p,-AISLE,-FACE,AISLE*2,2*FACE,'fore','foreFill',.27)
    if crew:
        for a0, a1 in info['walls']:
            d.line(p(*a0),p(*a1),'pen',.46)
        for (x0,y0),(x1,y1) in info['doors'].values():
            threshold(d,p,((x0+x1)/2,(y0+y1)/2),y0==y1,(x1-x0)+(y1-y0))
    else:
        for side in [-1,1]:
            d.arrow(p(8.54*side,-.34),p(8.54*side,-1.02),'aft',.36,2.69)
            tag(d,p(8.54*side,.53),'T','aft',3.6)
        d.line(p(-8.54,-1.02),p(8.54,-1.02),'aft',.28,'phantom')
    for center in info['turnCenters']:
        d.circle(p(*center), k*ROUTES['turnDiameter']/2, 'fore', .37, 'paper','hidden')
        d.cross(p(*center), 2.21, 'fore', .23)
    for s, label in [(1,'L1'),(-1,'L2')]:
        d.arrow(p(0,s*.05),p(0,s*(FACE-.12)),'fore',.57,3.35)
        d.line(p(-.8,s*FACE),p(.8,s*FACE),'fore',1.12)
        marker(d,*p(0,s*(FACE+.54)),label)
    tag(d,p(.01,7),'2.40  PASSAGE','fore',3.22,turn=-90,backdrop=True)
    tag(d,p(.01,-7),'a   /   ±18.00','fore',3.22,turn=-90,backdrop=True)
    d.dv(b,e,a,a-14,'36.00',label_y=y-17)
    d.dh(a,c,e,353, f"{info['width']:.2f}")
    chain = (4,8,3,3,3,3,8,4) if crew else (6,)*6
    pos = top
    for item in chain:
        d.dv(p(0,pos)[1],p(0,pos-item)[1],c,c+12,f'{item:.1f}','dull',size=3.06)
        pos -= item
    if not crew:
        tag(d,p(-5.1,-19.04),'−u','dull')
        tag(d,p(5.1,-19.04),'+u','dull')


def cabin_detail(d):
    x, y, k = 246, 136, 31.25
    def p(u,v):
        return x+u*k, y-v*k
    d.section(228,26,157,'02','Private cabin   /   Q1','1:32')
    d.grid(239,38,140,102)
    box(d,p,0,0,4,3,'bold','field',.73)
    cabin(d,p,True)
    center = 1.5+SUPPORT['openings']['privateOffset']
    threshold(d,p,(4,center),width=SUPPORT['openings']['private'])
    for side in (-1,1):
        d.line(p(3.92,center+side*.07),p(3.92,center+side*.60),'fore',.66)
        d.arrow(p(3.92,center+side*.60),p(3.92,center+side*1.23),'fore',.28,2.6)
    d.dh(x,x+4*k,y,148,'4.00  BAY')
    d.dv(y-3*k,y,x,x-11,'3.00')
    d.section(401,26,170,'03','Fit and ventilation')
    d.table(401,37,[13,47,110],['ID','FEATURE','DESIGN INTENT'],[
        ['01','Locker','Latch bins and tether loose items'],
        ['02','Work surface','Fold flat for clear access'],
        ['03','Return','Remove filter from room side'],
        ['04','Supply','Diffuse air above the head'],
        ['05','Acoustic wall','Clip off slats to inspect backing']
    ],step=9.3,size=3.55)
    d.words(401,104,169,'Each cabin has a horizontal berth and a 1.25 m sliding door with a release on each side. Provide a reading light, a call switch and a blackout shade.',3.78,line=5.77)
    d.words(401,134,169,'Separate supply and return air. Check airflow at the pillow, fan noise and alarm audibility during sleep.',3.78,line=5.77)


def living(d, data):
    info = data['decks']['crew']
    deckplan(d,info,True)
    cabin_detail(d)
    d.section(228,166,343,'04','Gross areas including partitions and fittings','m²')
    areas = info['areas']
    groups = [
        ('Cabin bays', [f'Q{i}' for i in range(1,9)], '8 × 4.00 × 3.00'),
        ('Stores beside cabins', ['Pantry','Linen','Fitness kits','Towels'], '4 × 3.80 × 6.00'),
        ('Meals, care and calls', ['Mess','Clinic','Private call'], '2 × 7.80 × 8.00'),
        ('Exercise and hygiene', ['Exercise','Wash','WC'], '2 × 7.80 × 8.00'),
        ('End compartments', ['Clean kits','First aid','Repair kits','Returns'], '4 × 7.80 × 4.00'),
        ('Through passage', ['Passage'], '1 × 2.40 × 36.00')
    ]
    d.table(228,176,[65,55,32],['USE','MULTIPLIER × u × a','AREA'],[
        [title, rule, f'{sum(areas[key] for key in ids):.1f}'] for title, ids, rule in groups
    ]+[['Gross floor','18.00 × 36.00',f"{info['grossArea']:.1f}"]],9.33,['left','left','right'])
    d.field(395,181,'Floor / w',f"{info['floor']:+.2f} m",76,'fore')
    d.field(484,181,'Headroom',f"{info['height']:.2f} m",79,'fore')
    d.field(395,203,'Passage to lift faces',f"{info['lengthToFaces']:.2f} m",80)
    d.field(484,203,'Shell gap', f"{info['gaps']['shell']:.3f} m",79)
    d.words(395,225,171,'Q1–Q8 normally sleep eight. In B01 one person sleeps in the Observation Lounge and Q8 holds linen. That gives the station 47 berths on this level and one above.',3.78,line=5.78)
    access = info['approaches']
    minimum = min(door['fixtureGap'] for door in access['doors'].values())
    d.words(395,245,171,f"A {access['width']:.2f} m test path extends {access['depthEachSide']:.2f} m to each side of {len(access['doors'])} doors. The smallest gap to a fixed fitting is {minimum:.3f} m. Check the moving leaves separately.",3.6,line=5.44)
    d.section(228,270,343,'05','Crew flow and separation')
    for j,(title,body,extra) in enumerate([
        ('Meals and supplies','Clean kits enter at L1. The pantry opens to the galley. Eight seats share the table. Lock the chairs to the deck.','Keep food preparation surfaces away from waste and medical work.'),
        ('Quiet and active areas','Mount exercise gear on isolators. Keep vibration away from bunks. Use a separate exhaust for the washroom and toilets.','Take sealed returns to L2 during a scheduled collection period.'),
        ('Two directions of travel','Keep the central passage open. Close the smoke doors at a = ±14 if a landing fills with smoke. Mark the route to the other lift.','Check assisted travel, independent lighting and exit capacity with a full crew.')
    ]):
        x = 228+j*117
        ypos = note(d,x,284,108,title,body)
        d.words(x,ypos+4,108,extra,3.74,line=5.65)


    d.line((228,341),(571,341),'light',.23)
    d.bar(231,354,125,4)
    d.label(271,355,'01   /   1:125',3.2,'dull',bold=True,mono=True)
    d.bar(334,354,32,2)
    d.label(405,355,'02   /   1:32',3.2,'dull',bold=True,mono=True)
    threshold(d,lambda u,a:(472+u*8,353-a*8),(0,0),True,1.6)
    d.label(484,354,'SLIDING DOOR',3.2,'fore',bold=True,mono=True)


def rack_section(d):
    x, y, k = 386, 121, 25
    def p(u,h):
        return x+u*k, y-h*k
    d.section(209,26,362,'02','Section T–T   /   service access','1:40')
    d.grid(216,36,339,113)
    for side in (-1,1):
        def q(u,h):
            return p(side*u,h)
        ink = 'fore' if side<0 else 'aft'
        box(d,q,0,0,6,2.5,'rule','field',.27)
        box(d,q,4.2,0,1.8,2.5,'rule','shade',.22)
        for j in range(3):
            low = .16+j*.74
            box(d,q,3,low,1.2,.7,'pen','paper',.4)
            box(d,q,3.15,low+.09,.75,.52,'dull','field',.24,.77)
            for i in range(4):
                d.line(q(3.25,low+.18+.11*i),q(3.77,low+.18+.11*i),'dull',.2)
            d.line(q(4.2,low+.35),q(4.84,low+.35),ink,.68)
            d.circle(q(4.99,low+.35),3.63,'pen',.34,'paper')
            d.circle(q(4.99,low+.35),2.68,ink,.3)
            d.cross(q(4.99,low+.35),1.35,'dull',.26)
            d.circle(q(5.61,low+.35),1.89,ink,.39,'paper')
        d.line(q(5.95,0),q(5.95,2.5),'bold',.65)
        d.line(q(1.2,0),q(1.2,2.5),'fore',.32,'hidden')
        tag(d,q(5.1,2.77),'CHASE','dull')
        tag(d,q(3.6,2.77),'RACK','dull')
        tag(d,q(2.1,2.77),'ACCESS','dull')
        if side<0:
            box(d,q,2.35,.91,.65,.66,'aft','aftFill',.39)
            box(d,q,1.2,.03,.9,2.06,'fore','foreFill',.33)
            tag(d,q(1.65,1.06),'OPERATOR  0.90','fore',3.29,turn=-90)
            d.arrow(q(2.98,1.79),q(2.36,1.79),'aft',.36,2.67)
            tag(d,q(2.665,1.24),'0.65','aft',3.2)
        else:
            for h in (.43,1.17,1.91):
                d.circle(q(3.01,h),1.12,'aft',.4,'paper')
            d.leader(q(3.01,1.17),q(2.56,1.31),'LOCKS','aft','right',3.21)
    d.line(p(-6,0),p(6,0),'bold',.82)
    d.line(p(-6,2.5),p(6,2.5),'pen',.55)
    tag(d,p(0,2.77),'PASSAGE','fore')
    tag(d,p(0,1.4),'1.50 × 2.20','fore',3.42)
    tag(d,p(0,1.11),'TRAVEL','fore',3.3)
    d.rect(*p(-.75,2.2),1.5*k,2.2*k,'fore',.31,dash='hidden')
    d.dv(y-2.5*k,y,x-6*k,x-6*k-13,'2.50','fore')
    for left,right in zip([-6,-4.2,-3,-1.2,1.2,3,4.2],[-4.2,-3,-1.2,1.2,3,4.2,6]):
        d.dh(x+left*k,x+right*k,y,133,f'{right-left:.2f}','dull',size=3.29)
    d.dh(x-6*k,x+6*k,y,146,'12.00  GROSS')


def utility(d,data):
    info = data['decks']['service']
    deckplan(d,info,False)
    rack_section(d)
    d.section(210,161,361,'03','Equipment schedule   /   6 m bays')
    d.table(210,171,[28,30,72,114,117],['ID','SERVICE','LIMITS / a','ROW 1   /   −u','ROW 2   /   +u'],[
        [code+'1 / '+code+'2', title, f'{18-j*6:+.2f}  to  {12-j*6:+.2f}', left, right]
        for j,(code,title,left,right) in enumerate(SERVICE['bays'])
    ],9.13,size=3.64)
    for i,(name, value) in enumerate([
        ('Floor / w', f"{info['floor']:+.2f} m"), ('Gross area',f"{info['grossArea']:g} m²"),
        ('Shell gap',f"{info['gaps']['shell']:.3f} m"),('Above ceiling',f"{data['occupancy']['interdeck']:.2f} m"),
        ('Service margin',f"{data['occupancy']['drawerGap']:.2f} m")
    ]):
        d.field(210+i*73,245,name,value,68,'fore' if i==4 else 'bold')
    d.section(210,270,361,'04','Inspection and containment')
    for j,(title,body,extra) in enumerate([
        ('Rack service','Each bay has five stations at 1.20 m pitch. A 0.65 m drawer and a 0.90 m work space leave 0.25 m clear of the passage.','Use latched modules. Isolate power and fluids before removal. Check real tool and reach envelopes.'),
        ('Rear connections','Keep feeds on separate sides. Use removable panels for access to the rear chase. Inspect couplings through the empty rack.','Provide local leak detection, shutoff valves and drip trays. Separate potable and waste lines.'),
        ('Availability','Use cross connections only after fault isolation. Keep spares away from contaminated returns. Transfer waste at L2.','Prove heat rejection, gas supply and air quality after a failure. Paired locations alone cannot establish capacity.')
    ]):
        x = 210+j*123
        ypos = note(d,x,284,114,title,body)
        d.words(x,ypos+4,114,extra,3.74,line=5.65)

    d.line((210,341),(571,341),'light',.23)
    d.bar(213,354,125,4)
    d.label(253,355,'01   /   1:125',3.2,'dull',bold=True,mono=True)
    d.bar(316,354,40,2)
    d.label(374,355,'02   /   1:40',3.2,'dull',bold=True,mono=True)
    d.label(571,355,'REAR ACCESS THROUGH RACK OPENING',3.2,'dull','right',True,True)
