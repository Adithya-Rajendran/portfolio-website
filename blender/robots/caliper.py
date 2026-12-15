# Fabrication metrology carriage with two coupled scissor stages and a rotating target
import json
from math import atan2, cos, sin, pi, degrees, radians
from pathlib import Path
from arcadia_tools.machinery import Part
from arcadia_tools.rig import pose
from fittings import alloy, amber, bars, badge, bolts, bright, chassis, dark, drive, front, hull, lens, mint, night, pearl, porcelain, rear, right, rubber, signal, steel, stripes, white, yellow
from gantry import ease

period=17
foot=[-3.68,8.73,0.]
extent=[.68,2.17]
sx,sy,angle=json.loads(Path(__file__).parents[1].joinpath('surveyors.json').read_text())['projects']
heading=degrees(atan2(sx+.148*cos(angle)-foot[0],foot[1]-sy-.148*sin(angle)))
arm=.592

def motion(t):
    u=t%period
    q={}
    rise=ease((u-1.4)/2.48)-ease((u-8.5)/3.35)
    tilt=ease((u-4.51)/1.08)-ease((u-6.67)/1.39)
    alpha=19+37*rise
    h,w=arm*sin(radians(alpha)),arm*cos(radians(alpha))
    base=pose(foot,(0,0,heading))
    drive(q,base)
    for level in range(2):
        for j,d in enumerate((-1,1)):
            q[f'link{level}{j}']=base @ pose((0,0,.515+(level+.5)*h),(d*alpha,0,0))
        q[f'joint{level}']=base @ pose((0,0,.515+(level+.5)*h))
        for j,d in enumerate((-1,1)):
            q[f'pin{level}{j}']=base @ pose((0,d*w/2,.515+level*h))
            if level==1:
                q[f'cap{j}']=base @ pose((0,d*w/2,.515+2*h))
    q['stage']=base @ pose((0,0,.515+2*h))
    q['datum']=q['stage'] @ pose((0,-.1,.327),(0,-14+54*tilt,0))
    return q

def geometry(skin):
    chassis(skin,pearl,'24',signal)
    p=Part(skin,'base')
    platform=Part(skin,'stage')
    p.drum((0,0,.508),.026,.59,alloy,n=14,angles=front)
    for k in range(31):
        p.drum((0,.018*(k-15),.508),.028,.005,steel,n=12,angles=front)
    p.slab((0,.311,.501),(.216,.073,.102),hull,radius=.017,bevel=.007)
    for d in (-1,1):
        Part(skin,f'pin0{1 if d>0 else 0}').slab((0,0,-.002),(.083,.05,.075),signal,radius=.009,bevel=.005)
        p.slab((d*.169,0,.467),(.161,.696,.046),steel,radius=.021,bevel=.009)
        p.slab((d*.207,0,.511),(.029,.693,.081),hull,radius=.009,bevel=.007)
        p.slab((d*.222,0,.515),(.006,.621,.036),dark)
        platform.slab((d*.206,0,.008),(.029,.668,.077),hull,radius=.009,bevel=.006)
        platform.slab((d*.221,0,0),(.005,.611,.037),dark)
        for y in (-.322,.322):
            p.drum((.224*d,y,.514),.009,.008,bright,n=6,angles=right)
        for i in range(2):
            for j in range(2):
                link=Part(skin,f'link{i}{j}').at((d*(.134 if j==i else .177),0,0),(0,90,0))
                link.slab((0,0,0),(.073,arm+.069,.034),signal if j==i else pearl,radius=.035,bevel=.006,steps=4)
                for k in (-1,1):
                    link.slab((0,k*.157,.017*d),(.023,.165,.005),hull if j==i else steel,radius=.011)
            pin=Part(skin,f'joint{i}')
            if d>0: pin.drum((0,0,0),.026,.423,steel,n=16,angles=right)
            pin.drum((d*.197,0,0),.041,.028,night,n=18,angles=right,lip=.004)
            pin.drum((d*.215,0,0),.026,.018,alloy,n=16,angles=right)
            pin.drum((d*.226,0,0),.014,.012,dark,n=6,angles=right)
    for name in ['pin00','pin01','pin10','pin11','cap0','cap1']:
        p=Part(skin,name)
        p.drum((0,0,0),.018,.46,steel,n=12,angles=right)
        for j in (-1,1):
            p.drum((j*.223,0,0),.026,.028,alloy,n=16,angles=right)
            p.drum((j*.239,0,0),.017,.007,night,n=10,angles=right)
            p.drum((j*.244,0,0),.008,.005,yellow,n=6,angles=right)
    p=platform
    p.slab((0,0,.057),(.496,.712,.051),signal,radius=.045,bevel=.009)
    p.slab((0,0,.092),(.446,.639,.033),night,radius=.036,bevel=.007)
    p.slab((0,.167,.181),(.386,.244,.164),pearl,radius=.037,bevel=.012)
    for d in (-1,1):
        f=p.at((d*.194,.167,.187),(90,0,d*90))
        bars(f,.151,.081,6)
        bolts(f.at((0,0,.006)),.176,.113)
    for j in (-1,1):
        p.bar((j*.144,.149,.242),(j*.032,.012,.333),.021,steel,n=12)
        p.bar((j*.131,.067,.104),(j*.046,-.012,.315),.031,alloy,n=12)
        p.drum((j*.128,-.106,.128),.031,.039,night,n=16)
        p.drum((j*.128,-.106,.152),.022,.019,amber,n=14)
    p.drum((0,.015,.327),.097,.216,hull,n=28,lip=.009,angles=front)
    p.drum((0,-.071,.327),.11,.044,alloy,n=28,lip=.006,angles=front)
    p.drum((0,-.106,.327),.061,.038,dark,n=20,angles=front)
    r=Part(skin,'datum').at(angles=front)
    for i,c in enumerate([pearl,signal,pearl]):
        f=r.at(angles=(0,0,i*120))
        f.slab((0,.127,.045),(.063,.237,.047),c,radius=.027,bevel=.006,steps=4)
        f.slab((0,.13,.069),(.021,.117,.004),steel,radius=.009,steps=2)
        f.drum((0,.241,.047),.073,.044,night,n=24,lip=.005)
        f.drum((0,.241,.072),.063,.015,bright,n=24)
        f.drum((0,.241,.081),.053,.012,dark,n=24)
        f.drum((0,.241,.087),.043,.006,porcelain,n=24)
        for d in (0,180):
            g=f.at((0,.241,.091),angles=(0,0,d+45))
            g.slab((.012,.012,0),(.024,.024,.003),dark)
        for j in range(i+1):
            f.drum((.013*(j-i*.5),.186,.085),.0047,.006,amber,n=8)
    r.drum((0,0,.047),.076,.049,signal,n=24,lip=.006)
    lens(r.at((0,0,.081)),.054,mint)
