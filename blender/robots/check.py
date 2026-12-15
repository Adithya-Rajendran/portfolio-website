# Geometric checks for wheel contact, the glass, the card labels and the lift
import json
import numpy as np
from arcadia_tools.rig import Skin
from build import home
import gantry, caliper, indexer

def check(item):
    name=item.__name__
    rest=item.motion(0)
    skin=Skin(rest)
    item.geometry(skin)
    indices=np.array(skin.joint)[:,0]
    basis=skin.evaluator()
    h=0
    gap=float('inf')
    reaches=set()
    pad=json.loads((home/'station/routes.json').read_text())['rooms']['writing']['service']
    for t in np.linspace(0,item.period,15*item.period+1):
        frame=item.motion(t)
        pts=basis(frame)
        h=max(h,pts[:,2].max()-item.foot[2])
        assert np.linalg.norm(pts[:,:2]-item.foot[:2],axis=1).max() < item.extent[0]
        if item==gantry:
            blade=pts[indices==skin.ids['blade']]
            margin=blade[:,0].min()+6.849
            gap=min(gap,margin)
            assert margin>=0
            assert pts[:,2].max()<5.661
            near=blade[blade[:,0]<-6.79]
            if len(near):
                assert abs((near[:,1]%2)-1).max()<.91
            if margin<.001:
                reaches.add(round(frame['blade'][1,3]))
            continue
        assert abs(pts[:,2].min())<.002
        if item==caliper:
            for layer in (0,1):
                for j,d in enumerate((-1,1)):
                    link=frame[f'link{layer}{j}']
                    for k in (0,1):
                        side=(2*k-1)*d
                        pole=link @ [0,side*item.arm/2,0,1]
                        key=('cap' if k+layer==2 else f'pin{k+layer}')+str(int(side>0))
                        assert np.linalg.norm(pole-frame[key][:,3])<.0001
        if item==indexer:
            assert pts[:,0].min()>pad[0]+pad[2]/2
            gap=min(gap,4.032-pts[:,0].max())
            assert gap>0
            scan=frame['imager'][:3,3]
            if scan[0]>3.903:
                c,r=(scan[1]-2.75)/.22,(scan[2]-.607)/.142
                if abs(c-round(c))+abs(r-round(r))<.001:
                    reaches.add((round(c),round(r)))
    assert h<item.extent[1],h
    if item==indexer: assert len(reaches)==36
    if item==gantry: assert reaches=={9,11}
    assert all(np.allclose(frame[k],rest[k]) for k in rest)
    print(name,round(float(h),3),'m',len(reaches),'locations',round(float(gap*1000),3) if np.isfinite(gap) else '-','mm gap')

if __name__=='__main__':
    for model in (gantry,caliper,indexer):
        check(model)
