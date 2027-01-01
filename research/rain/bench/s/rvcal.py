# the Bureau's raw radar against the RainViewer numbers our logger saved, same places and times
import sys;sys.path.insert(0,'s')
import nci,gzip,json,glob,datetime as dt,os
from common import *
d='20261231';u=nci.url(d);ix=nci.index(u);L={}
for f in sorted(glob.glob('/tmp/log/*.gz')): L.update({int(k):v for k,v in json.load(gzip.open(f))['radar']['measured'].items()})
mn=lambda q:int(q[:2])*60+int(q[2:4])+int(q[4:])/60;day0=int(dt.datetime(2026,12,31,tzinfo=dt.timezone.utc).timestamp())
W=[t for t in sorted(L) if day0<=t<day0+86400 and max(v[2] for v in L[t].values())>5]
print(len(W),'wet times');st={};out=[]
def grab(k):
    for _ in range(3):
        try:
            v=nci.late(u,ix[k],st)
            if v is not None: return nci.polar(v)
        except Exception as e: err=e
need=sorted({k for t in W for k in sorted(ix,key=lambda q:mn(q))if -11<=mn(k)-(t-day0)/60<=6});print(len(need),'scans',len(ix),flush=True)
import concurrent.futures as cf
g0=grab(need[0])
with cf.ThreadPoolExecutor(10) as ex: G=dict(zip(need,ex.map(grab,need)))
ks=[k for k in need if G[k] is not None];np.savez_compressed('rv/raw1231.npz',z=np.array([G[k] for k in ks]),t=np.array(ks));json.dump({str(t):L[t] for t in W},open('rv/log1231.json','w'));print('ok',len(ks))
