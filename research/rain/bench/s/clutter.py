import sys;sys.path.insert(0,'s')
import os;os.path.exists('clutter.npz') and os.remove('clutter.npz')
from common import *
import glob
C=np.zeros((N,N));n=np.zeros((N,N));A=np.zeros((N,N));m=0
for f in sorted(glob.glob('polar/*.npz')):
    if f[-12:-8]>='2026': continue
    Z,T,ok=load(f)
    for z in Z[::10]:
        w=z>=20;b=uniform_filter(w.astype('f4'),21)<.04;C+=w&b;n+=b;A+=w;m+=1
r=C/np.maximum(n,1);a=A/m;np.savez('clutter.npz',r=r.astype('f4'),a=a.astype('f4'))
G=np.load('terrain320.npz');ring=(RR>5)&(RR<100);print('isolated echo rate percentiles',np.percentile(r[ring],[50,90,95,99,100]).round(4))
for t in (.01,.02,.05): print(t,'share flagged: all',(r[ring]>t).mean().round(4),'mountains>600',(r[ring&(G['elev']>600)]>t).mean().round(4),'hills',(r[ring&(G['elev']>200)&(G['elev']<=600)]>t).mean().round(4),'sea',(r[ring&(G['coast']<0)]>t).mean().round(4),'near coast land',(r[ring&(G['coast']>0)&(G['coast']<15)]>t).mean().round(4))
