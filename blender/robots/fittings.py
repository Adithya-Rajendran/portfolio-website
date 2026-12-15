# Station service robot finishes, optics, running gear and identification marks
from math import pi, cos, sin
from arcadia_tools.machinery import Part, Finish

paint = Finish.paint
pearl = paint('e2ded2',.31,.19)
porcelain = paint('fff5dc',.34,.09)
hull = paint('324151',.28,.52)
blue = paint('225565',.27,.2)
night = paint('162230',.33,.37)
signal = paint('e8601f',.28,.16)
yellow = paint('ffad35',.32,.18)
dark = paint('101720',.55,.1)
rubber = paint('202329',.79,.03)
alloy = paint('98a5ad',.28,.85)
steel = paint('53616f',.26,.78)
bright = paint('d2dce1',.21,.86)
brass = paint('d79748',.26,.74)
copper = paint('ad6640',.31,.7)
glass = paint('144069',.11,.42)
deep = paint('05101c',.13,.22)
mint = paint('56ecff',.21,2.5)
amber = paint('ff9d31',.17,3.2)
white = paint('f6fbff',.21,2.7)
front = (90,0,0)
right = (90,0,90)
left = (90,0,-90)
rear = (90,0,180)

def bolts(p, width, height, size=.005):
    for x in (-width/2,width/2):
        for y in (-height/2,height/2):
            p.drum((x,y,0),size,size*.55,bright,n=8)
            p.drum((x,y,size*.3),size*.48,size*.17,dark,n=6)

def badge(p, number, unit=.01, ink=porcelain):
    for i,c in enumerate(number):
        offset=(i-len(number)*.5+.5)*unit*1.66
        for j,(x,y,w,h) in enumerate([(0,1,1,.23),(0,0,.81,.22),(0,-1,1,.23),
                                (-.42,.5,.21,.84),(.42,.5,.21,.84),(-.42,-.5,.21,.84),(.42,-.5,.21,.84)]):
            if str(j) in ('023456','46','01245','01246','1346','01236','012356','046','0123456','012346')[int(c)]:
                p.slab((offset+x*unit,y*unit,.00062),(w*unit,h*unit,.00123),ink)

def bars(p, w, h, n=6):
    p.slab((0,0,0),(w,h,.005),dark,radius=min(.009,h/5,w/8),steps=2)
    for i in range(n):
        p.slab((0,((i+.5)/n-.5)*h*.88,.004),(w*.85,h*.27/n,.006),steel,angles=(-17,0,0))

def stripes(p,n=4,d=.011,c=yellow):
    for i in range(n):
        p.slab(((i-(n-1)/2)*d*1.47,0,.00088),(.79*d,2.13*d,.00174),c,angles=(0,0,-27))

def lens(p,r,lit=mint,band=alloy):
    p.turned([(-r*.52,r*.92),(-r*.33,r),(r*.14,r),(r*.235,r*.944)],night,n=28)
    p.drum((0,0,r*.225),r*.88,r*.081,band,n=28)
    p.drum((0,0,r*.274),r*.796,r*.054,deep,n=28)
    p.turned([(r*.299,.71*r),(r*.33,.705*r),(r*.33,.67*r),(r*.299,.67*r)],lit,n=32,hollow=True)
    p.turned([(r*.29,.528*r),(r*.38,.468*r),(r*.427,.33*r),(r*.44,.23*r)],glass,n=24)
    p.drum((0,0,r*.445),.241*r,r*.017,deep,n=20)
    p.drum((-.173*r,.245*r,.44*r),.083*r,r*.05,white,n=10)
    p.drum((-.288*r,.111*r,.421*r),.034*r,r*.017,bright,n=8)
    for i in range(6):
        f=p.at(angles=(0,0,60*i))
        f.slab((0,.94*r,.246*r),(r*.041,r*.093,r*.043),steel)

def wheel(p):
    p.turned([(-.052,.106),(-.048,.122),(-.036,.129),(.037,.129),(.049,.12),(.052,.108)],rubber,n=32)
    for j in range(18):
        f=p.at(angles=(0,0,j*20))
        f.slab((0,.128,0),(.027,.008,.079),dark,angles=(0,14,0))
    p.drum((0,0,.049),.099,.016,steel,n=24,lip=.004)
    p.drum((0,0,.057),.083,.011,night,n=24)
    p.drum((0,0,.063),.057,.014,alloy,n=20,lip=.003)
    p.drum((0,0,.072),.034,.011,signal,n=16)
    p.drum((0,0,.078),.016,.005,hull,n=8)
    for j in range(6):
        p.at(angles=(0,0,j*60)).drum((0,.072,.063),.0065,.004,bright,n=6)

def chassis(skin, color, code, brand, width=1.):
    import numpy as np
    scale=np.diag([width,1.,1.,1.])
    p=Part(skin,'base',scale)
    p.slab((0,0,.189),(.502,.751,.188),dark,radius=.071,bevel=.023)
    p.slab((0,0,.278),(.606,.814,.059),rubber,radius=.096,bevel=.012)
    p.slab((0,0,.307),(.594,.789,.023),brand,radius=.081,bevel=.006)
    p.slab((0,0,.372),(.606,.811,.124),color,radius=.093,bevel=.024)
    p.slab((0,0,.432),(.529,.732,.038),steel,radius=.074,bevel=.009)
    for d,angle in [(-1,left),(1,right)]:
        f=p.at((d*.302,0,.37),angle)
        f.slab((0,0,0),(.36,.103,.008),hull,radius=.019)
        bars(f.at((.044,0,.006)),.19,.064)
        stripes(f.at((-.113,0,.005)),4,.014,brand)
        bolts(f.at((0,0,.005)),.337,.076,.004)
        p.bar((d*.222,0,.139),(d*.284,0,.139),.057,steel)
        p.slab((d*.265,0,.162),(.079,.179,.153),hull,radius=.025,bevel=.009)
        for j in (-1,1):
            y=j*.239
            p.bar((d*.189,y,.132),(d*.3,y,.132),.043,alloy)
            p.bar((d*.278,j*.09,.184),(d*.278,j*.192,.15),.024,steel)
            wheel(Part(skin,axle(d,j),scale).at(angles=angle))
    for d,angle in [(-1,front),(1,rear)]:
        f=p.at((0,d*.405,.37),angle)
        f.slab((0,0,0),(.386,.086,.011),night,radius=.026)
        badge(f.at((.024,0,.006)),code,.022)
        f.slab((-.056,0,.007),(.009,.049,.003),brand)
        for j in (-1,1):
            f.drum((j*.143,0,.006),.023,.012,steel,n=16)
            f.drum((j*.143,0,.013),.017,.006,mint if d<0 else amber,n=16)
            f.slab((j*.137,-.181,-.024),(.138,.072,.029),hull,radius=.015)
            f.drum((j*.137,-.18,-.007),.023,.008,dark,n=12)
            f.slab((j*.137,-.18,-.002),(.029,.005,.003),bright)
        f.slab((0,-.193,-.02),(.087,.076,.023),dark,radius=.015)
        lens(f.at((0,-.193,-.009)),.024,glass)

def axle(x,y):
    return 'drive_' + ('L' if x<0 else 'R') + ('F' if y<0 else 'B')

def drive(q,base,angle=0,width=1.):
    from arcadia_tools.rig import pose
    q['base']=base
    for x in (-1,1):
        for y in (-1,1):
            q[axle(x,y)]=base @ pose((x*.31*width,y*.239,.132),(angle,0,0))
