import sys;sys.path.insert(0,'s')
from common import *
import datetime as dt
d=np.load('rv/raw1231.npz');z=d['z'].astype('f4')*.5-32;z[d['z']==0]=-10;G=np.maximum(z[:,gi,np.minimum(gj,299)],-10);G2=G[:,FI[0],FI[1]];mn=np.array([int(k[:2])*60+int(k[2:4])+int(k[4:])/60 for k in d['t'].astype(str)])
L=json.load(open('rv/log1231.json'));day0=int(dt.datetime(2026,12,31,tzinfo=dt.timezone.utc).timestamp())
PL={'YSSY':(-33.9461,151.1772),'YSBK':(-33.9244,150.9883),'YSRI':(-33.6006,150.7808),'YSCN':(-34.0403,150.6872),'maroubra':(-33.95,151.257)}
ob=[];R={k:[] for k in (-10,-7.5,-5,-2.5,0,2.5)}
def tup(g,la,lo):
    y=159.5-np.radians(la+33.7008)*6371;x=159.5+np.radians(lo-151.209)*6371*np.cos(np.radians(la));r=np.hypot(Y-y,X-x);return [g[int(round(y)),int(round(x))],100*(g[r<=5]>=20).mean(),100*(g[r<=15]>=20).mean(),g[r<=15].mean()]
for t in L:
    m=(int(t)-day0)/60
    for p,(la,lo) in PL.items():
        ob.append(L[t][p])
        for o in R: R[o].append(tup(G2[np.argmin(abs(mn-m-o))],la,lo))
ob=np.array(ob,float)
for o in R:
    r=np.array(R[o]);print(o,'corr 15 km area %.3f 5 km %.3f point %.3f  mean area raw %.1f rv %.1f'%(np.corrcoef(r[:,2],ob[:,2])[0,1],np.corrcoef(r[:,1],ob[:,1])[0,1],np.corrcoef(np.maximum(r[:,0],0),ob[:,0])[0,1],r[:,2].mean(),ob[:,2].mean()))
o=max(R,key=lambda o:np.corrcoef(np.array(R[o])[:,2],ob[:,2])[0,1]);r=np.array(R[o]);w=(r[:,0]>10)&(ob[:,0]>10);print('best',o,'wet both',w.sum(),'rv minus raw dBZ median',np.median(ob[w,0]-r[w,0]),'quantiles raw',np.percentile(r[w,0],[10,25,50,75,90]),'rv',np.percentile(ob[w,0],[10,25,50,75,90]))
i=R[o]
for th in (14,16,18,20,22,24): pass
# which raw threshold gives the same area as RainViewer's 20 dBZ
for th in (14,16,18,20,22,24,26):
    a=[]
    for t in L:
        m=(int(t)-day0)/60;g=G2[np.argmin(abs(mn-m-o))]
        for p,(la,lo) in PL.items(): y=159.5-np.radians(la+33.7008)*6371;x=159.5+np.radians(lo-151.209)*6371*np.cos(np.radians(la));a.append(100*(g[np.hypot(Y-y,X-x)<=15]>=th).mean())
    print(th,round(np.mean(a),1),'rmse',round(float(np.sqrt(np.mean((np.array(a)-ob[:,2])**2))),1))
