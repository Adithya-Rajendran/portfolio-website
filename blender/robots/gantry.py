# Atrium carriage and telescopic cleaning blade on the left gallery track
from arcadia_tools.rig import pose
from arcadia_tools.machinery import Part
from fittings import alloy, amber, bars, badge, blue, bolts, bright, dark, front, glass, hull, lens, mint, night, pearl, rear, right, rubber, signal, steel, stripes, white

period = 20
foot = [-6.716,10.,4.51]
extent = [1.82,1.81]

def ease(x):
    x=max(0,min(1,x))
    return x*x*x*(10+x*(6*x-15))

def motion(t):
    u=t%10
    panel=9. if t%20<10 else 11.
    run=ease((u-6.36)/3.06)
    y=panel+(20-2*panel)*run
    high=ease((u-1.45)/2.7)-ease((u-4.84)/1.36)
    fold=1-ease((u-.38)/.95)+ease((u-4.19)/.64)
    base=pose((foot[0],y,foot[2]))
    height=.754*high
    return dict(carrier=base, sleeve=base @ pose((0,0,height*.5)), slide=base @ pose((0,0,height)),
                blade=base @ pose((.194*fold,0,height)),
                datum=base @ pose((.334,0,.312+height)))

def geometry(skin):
    p=Part(skin,'carrier')
    p.slab((.201,0,-.041),(.318,1.079,.285),night,radius=.084,bevel=.028)
    p.slab((.231,0,-.128),(.316,1.048,.084),signal,radius=.101,bevel=.016)
    p.slab((.26,0,-.014),(.33,1.138,.171),pearl,radius=.115,bevel=.026)
    p.slab((.261,0,.072),(.284,.988,.038),alloy,radius=.072,bevel=.009)
    p.slab((.236,0,-.18),(.304,.882,.047),hull,radius=.049,bevel=.01)
    f=p.at((.422,0,-.012),right)
    f.slab((0,0,0),(.355,.148,.015),blue,radius=.041,bevel=.006)
    badge(f.at((-.052,0,.008)),'07',.041)
    stripes(f.at((.088,.024,.009)),4,.013)
    f.slab((.087,-.022,.011),(.087,.009,.007),mint)
    for d,angle in ((-1,front),(1,rear)):
        x=d*.327
        f=p.at((.424,x,-.008),right)
        bars(f,.209,.087,4)
        bolts(f.at((0,0,.002)),.211,.116,.006)
        f=p.at((.265,.566*d,-.008),angle)
        f.slab((0,0,0),(.121,.084,.018),dark,radius=.021)
        lens(f.at((0,0,.01)),.034,amber)
        p.slab((.027,x,0),(.049,.234,.103),steel,radius=.01)
        p.slab((-.004,x,0),(.022,.179,.024),dark)
        for q in (-1,1):
            p.drum((.034,x+.103*q,.019),.032,.075,rubber,n=16)
            p.drum((.034,x+.103*q,.062),.019,.014,alloy,n=10)
        p.slab((.213,x,.063),(.161,.182,.142),night,radius=.028,bevel=.012)
        p.slab((.208,x,.136),(.14,.151,.026),signal,radius=.028,bevel=.005)
        p.drum((.214,x,.141),.049,.039,hull,n=16)
        p.drum((.214,x,.093),.043,.224,alloy,n=18)
        p.drum((.214,x,.201),.046,.018,night,n=18)
        sleeve=Part(skin,'sleeve')
        sleeve.drum((.214,x,.047),.033,.478,steel,n=16)
        sleeve.drum((.214,x,.266),.037,.027,signal,n=18)
        sleeve.drum((.214,x,.283),.036,.013,bright,n=18)
        slide=Part(skin,'slide')
        slide.drum((.214,x,.075),.023,.442,bright,n=14)
        slide.slab((.198,x,.315),(.181,.097,.097),pearl,radius=.018,bevel=.009)
        slide.drum((.105,x,.315),.041,.041,night,n=14,angles=right)
        slide.drum((.083,x,.315),.032,.012,signal,n=14,angles=right)
        blade=Part(skin,'blade')
        blade.drum((.049,x,.315),.022,.237,alloy,n=14,angles=right)
        blade.drum((-.063,x,.315),.033,.032,hull,n=16,angles=right)
        blade.slab((-.092,d*.566,.315),(.062,.078,.101),signal,radius=.015,bevel=.008)
        blade.drum((-.059,d*.566,.315),.021,.013,steel,n=10,angles=right)
    p.slab((.078,0,.105),(.047,.43,.127),hull,radius=.014,bevel=.009)
    slide.slab((.221,0,.313),(.094,1.018,.056),hull,radius=.021,bevel=.009)
    slide.slab((.221,0,.345),(.068,.956,.015),steel,radius=.015)
    for d in (-1,1):
        slide.slab((.271,.429*d,.316),(.008,.116,.009),mint)
        slide.slab((.224,.507*d,.312),(.112,.033,.081),signal,radius=.01,bevel=.005)
    blade.slab((-.092,0,.315),(.044,1.111,.079),alloy,radius=.013,bevel=.006)
    blade.slab((-.118,0,.315),(.014,1.093,.067),night)
    for z in (.294,.335):
        blade.slab((-.1288,0,z),(.008,1.088,.011),rubber)
    slide.slab((.295,0,.312),(.096,.246,.124),pearl,radius=.033,bevel=.018)
    registration=Part(skin,'datum').at(angles=right)
    registration.slab((0,0,.009),(.211,.099,.017),dark,radius=.024,bevel=.004)
    lens(registration.at((0,0,.023)),.041,mint)
    for d in (-1,1):
        registration.drum((.077*d,0,.018),.015,.006,white,n=12)
