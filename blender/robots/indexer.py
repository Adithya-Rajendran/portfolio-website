# A mobile optical reader for the six rows and six columns of the card catalogue
from math import degrees
from arcadia_tools.rig import pose
from arcadia_tools.machinery import Part, Finish
from fittings import alloy, amber, bars, badge, blue, bolts, bright, brass, chassis, dark, deep, drive, front, glass, hull, lens, mint, night, pearl, rear, right, rubber, signal, steel, stripes, white
from gantry import ease

period = 54
foot = [3.696,3.3,0]
gauge = .798
extent = [1.18,1.86]
enamel = Finish.paint('207879',.275,.32)
trim = Finish.paint('edae54',.34,.52)

def motion(t):
    step = int(t//9)%6
    local = t%9
    start=step*.22
    end=((step+1)%6)*.22
    travel=start+(end-start)*ease((local-6.15)/2.78)
    row=sum(ease((local-i-0.47)/.62) for i in range(5))
    if step%2: row=5-row
    height=.607+row*.142
    retract=ease((local-5.57)/.79)+1-ease(local/.42)
    q={}
    base=pose((foot[0],foot[1]-.55+travel,0))
    drive(q,base,-degrees(travel/.132),gauge)
    q['readout']=base @ pose((.081,0,height))
    q['imager']=base @ pose((.211-.036*retract,0,height))
    q['head']=base @ pose((-.067,0,1.64),(-4,-3,-34))
    return q

def geometry(skin):
    chassis(skin,enamel,'36',trim,gauge)
    p=Part(skin,'base')
    p.slab((-.078,0,.503),(.34,.58,.122),night,radius=.066,bevel=.022)
    p.slab((-.093,0,.567),(.306,.478,.039),brass,radius=.044,bevel=.009)
    p.slab((-.096,0,.98),(.23,.392,.824),hull,radius=.058,bevel=.022)
    p.slab((-.16,0,.981),(.209,.413,.773),pearl,radius=.06,bevel=.022)
    f=p.at((-.256,0,.992),(90,0,-90))
    f.slab((0,0,.009),(.231,.606,.016),enamel,radius=.036,bevel=.006)
    bars(f.at((0,-.135,.019)),.164,.18,10)
    badge(f.at((0,.162,.019)),'36',.045)
    stripes(f.at((0,.071,.019)),6,.012,trim)
    bolts(f.at((0,0,.019)),.189,.544)
    for side,orient in [(-1,front),(1,rear)]:
        p.slab((-.075,.202*side,1.004),(.126,.046,.779),enamel,radius=.017,bevel=.011)
        f=p.at((-.075,.225*side,1.031),orient)
        f.slab((0,0,0),(.076,.363,.014),night,radius=.019,bevel=.003)
        for i in range(6):
            f.slab((0,-.134+.053*i,.009),(.038,.026,.006),mint if i<2 else alloy,radius=.006)
        bars(f.at((0,-.298,.002)),.068,.097,6)
        p.drum((.097,.142*side,.98),.024,1.,bright,n=16)
        p.drum((.038,.142*side,.95),.016,.912,steel,n=12)
        p.slab((.064,.142*side,.514),(.16,.113,.095),alloy,radius=.014,bevel=.01)
        p.slab((.064,.142*side,1.426),(.16,.114,.08),alloy,radius=.014,bevel=.01)
    p.drum((.09,0,.97),.021,.94,night,n=16)
    for i in range(32):
        p.drum((.09,0,.557+.026*i),.022,.006,steel,n=10)
    p.slab((-.038,0,1.45),(.397,.517,.093),enamel,radius=.081,bevel=.018)
    p.slab((-.038,0,1.502),(.352,.456,.018),trim,radius=.062,bevel=.006)
    p.drum((-.067,0,1.533),.093,.046,night,n=24,lip=.007)
    p.drum((-.067,0,1.568),.069,.061,steel,n=24,lip=.007)
    p.drum((-.067,0,1.589),.071,.012,brass,n=24)
    p.slab((-.188,-.252,.467),(.124,.151,.045),steel,radius=.022,bevel=.008)
    f=Part(skin,'readout')
    f.slab((.004,0,0),(.101,.412,.119),enamel,radius=.025,bevel=.012)
    for side in (-1,1):
        f.drum((0,.142*side,0),.041,.152,night,n=14)
        f.drum((0,.142*side,.068),.044,.013,brass,n=14)
        f.drum((0,.142*side,-.067),.044,.014,brass,n=14)
        f.drum((.026,.082*side,0),.029,.087,hull,angles=right,n=16)
        f.drum((.053,.082*side,0),.031,.015,brass,angles=right,n=16)
    f=Part(skin,'imager')
    for d in (-1,1):
        f.drum((-.067,.082*d,0),.017,.078,alloy,n=12,angles=right)
    f.slab((0,0,0),(.089,.324,.135),pearl,radius=.04,bevel=.02)
    f.slab((.039,0,0),(.034,.289,.109),enamel,radius=.011,bevel=.006)
    optic=f.at((.06,0,0),right)
    lens(optic,.048,amber,brass)
    for d in (-1,1):
        optic.slab((d*.087,0,0),(.022,.067,.024),night,radius=.009)
        optic.slab((d*.087,0,.014),(.008,.049,.006),white,radius=.002)
    f=Part(skin,'head')
    f.drum((0,0,-.038),.071,.087,steel,n=18)
    f.slab((0,0,.049),(.438,.247,.211),pearl,radius=.08,bevel=.035,steps=5)
    f.slab((0,.061,.049),(.449,.172,.168),enamel,radius=.06,bevel=.025)
    for side in (-1,1):
        f.drum((.222*side,.018,.053),.063,.035,night,angles=right,lip=.005,n=24)
        f.drum((.242*side,.018,.053),.05,.011,trim,angles=right,n=20)
        f.drum((.249*side,.018,.053),.031,.009,hull,angles=right,n=16)
    f=f.at((0,-.114,.054),front)
    f.slab((0,0,0),(.371,.164,.051),night,radius=.063,bevel=.014,steps=5)
    f.slab((0,0,.023),(.343,.136,.019),deep,radius=.057,steps=5)
    for d in (-1,1):
        lens(f.at((.094*d,0,.039)),.058,mint,brass)
    f.slab((0,-.029,.037),(.033,.009,.009),amber,radius=.003)
