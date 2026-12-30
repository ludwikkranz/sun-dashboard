# does the ground help when the rain comes in off the sea? tune events split by motion direction
import sys;sys.path.insert(0,'s')
from common import *
import glob
r=[]
for f in sorted(glob.glob('sc/2025*.npz')):
    Z,T,ok=load('polar/'+f[-12:]);V=velocity(Z,T,11);m=RR<100;u,v=V[0][m].mean()*60,-V[1][m].mean()*60;d=np.load(f);n=list(d['names']);S=d['S'][0,0,2:9];q=lambda k:S[:,n.index(k),2].sum();r.append((np.hypot(u,v),np.degrees(np.arctan2(u,v))%360,q('full'),q('nogeo'),q('steps'),S[:,0,0].sum()))
r=np.array(r);on=(r[:,1]>202)&(r[:,1]<338)&(r[:,0]>10)
for n,k in (('onshore',on),('other',~on)):
    b=lambda w:(100*(1-(w@r[k,2])/(w@r[k,3])),100*(1-(w@r[k,2])/(w@r[k,4])));E=k.sum();g=np.random.default_rng(0);B=np.array([b(np.bincount(g.integers(0,E,E),minlength=E)) for _ in range(2000)]);print(n,E,'storms; ground helps by %.1f%% [%.1f, %.1f]'%(b(np.ones(E))[0],*np.percentile(B[:,0],[2.5,97.5])),'; below STEPS %.1f%% [%.1f, %.1f]'%(b(np.ones(E))[1],*np.percentile(B[:,1],[2.5,97.5])))
