# the page's own code on Sydney test storms from 2024-25 (10-minute scans), fed through the same zoom-7 pixels it gets from RainViewer
import sys;sys.path.insert(0,'s')
from common import *
import subprocess,glob,multiprocessing as mp
LA0,LO0=-33.7008,151.209;S=512*128;tx,ty=116,75;g=np.arange(1536)+.5
py=(ty*512+g)/S;la=np.degrees(np.arctan(np.sinh(np.pi*(1-2*py))))[:,None];lo=((tx*512+g)/S*360-180)[None];GY=159.5-np.radians(la-LA0)*6371;GY=np.broadcast_to(GY,(1536,1536));GX=159.5+np.radians(lo-LO0)*6371*np.cos(np.radians(la))
SP=json.load(open('split.json'));D=[d for d in sorted(SP) if SP[d]=='test' and d>='20240101' and os.path.exists(f'base/{d}.npz')];Q=(0,1)
def dump(d):
    Z,T,ok=load(f'polar/{d}.npz')
    if not ok.all(): return []
    o=[]
    for i in (1,3):
        s=STARTS[i]
        if abs(np.diff(T[s-5:s+1])-10).max()>1.5: continue
        R=np.stack([np.round(3*np.maximum(map_coordinates(np.where(z<=0,0,z),[GY,GX],order=1,cval=0),0)) for z in Z[s-5:s+1]]).astype('u1');n=f'p{d}_{i}';R.tofile(f'/tmp/rvj/{n}.bin');import datetime as dt
        t0=int(dt.datetime.strptime(d,'%Y%m%d').replace(tzinfo=dt.timezone.utc).timestamp());o.append(dict(name=n,s=5,la=LA0,lo=LO0,org=[tx,ty],times=[int(t0+T[k]*60) for k in range(s-5,s+1)]))
    return o
def score(j):
    d,i=j['name'][1:].split('_');i=int(i);p=np.fromfile(f"/tmp/rvj/{j['name']}_5.out",'u1').reshape(12,160,160)/250.;b=np.load(f'base/{d}.npz');s=STARTS[i];ob=b['ob'][i].astype('f4');q=b['s20'][i].astype('f4');e=[]
    for k in range(12):
        v=np.isfinite(q[k])&np.isfinite(b['flow'][i,k])&np.isfinite(b['live'][i,k]);y=(ob[k]>=20)*1.;x=map_coordinates(p[k],[(PY-.5)/2,(PX-.5)/2],order=1,mode='nearest');e.append([v.sum(),((x-y)[v]**2).sum(),((q[k]-y)[v]**2).sum(),(((b['live'][i,k]>=20)-y)[v]**2).sum(),x[v].sum(),y[v].sum(),(q[k]*(1-q[k]))[v].sum()/23])
    return np.array(e)
if __name__=='__main__':
    os.makedirs('/tmp/rvj',exist_ok=True);tot=[]
    with mp.get_context('fork').Pool(3) as ex:
        for c in range(0,len(D),24):
            J=sum(ex.map(dump,D[c:c+24]),[]);json.dump(J,open('/tmp/rvj/jobs.json','w'));r=subprocess.run(['node','s/rvjs.js',os.environ.get('JS','../../../js')],capture_output=True,text=True);assert r.returncode==0,r.stderr[:500];tot+=ex.map(score,J);[os.remove(f) for f in glob.glob('/tmp/rvj/p*')]
    E=np.array(tot)[:,2:9].sum(0);e=lambda j:(E[:,j]/E[:,0]).mean();print('starts',len(tot),'error x1000: page %.1f STEPS %.1f dashboard now %.1f'%tuple(1000*e(j) for j in (1,2,3)),'| below STEPS %.1f%%, endless STEPS %.1f%%, dashboard now %.1f%%; said %.3f happened %.3f'%(100*(1-e(1)/e(2)),100*(1-e(1)/(e(2)-e(6))),100*(1-e(1)/e(3)),e(4),e(5)))
