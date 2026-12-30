# does rain grow or fade depending on the ground below? Per event: sums on a 2 km map of rain that motion alone would
# have brought (A), rain that came (B), 30 min ahead, split by the way the rain moves. -> grow/<day>.npz
import sys;sys.path.insert(0,'s')
from common import *
import glob,concurrent.futures as cf
G=np.load('terrain320.npz')
def run(f):
    day=f[-12:-4];g=f'grow/{day}.npz'
    if os.path.exists(g): return
    try:
        Z,T,ok=load(f)
        if not ok.all(): return day,'incomplete'
        R=np.zeros((8,4,160,160),'f4');q=lambda a:np.nan_to_num(a).reshape(160,2,160,2).sum((1,3))
        for s in range(3,27,3):
            z=Z[s]
            if (z[RR<110]>=20).mean()<.01: continue
            V=velocity(Z,T,s);fx,fy,_=back(V,T[s+3]-T[s]);a=smp(z,fx,fy);k=np.isfinite(a);m=(RR<100);uu,vv=V[0][m].mean(),-V[1][m].mean();sp=np.hypot(uu,vv)*60
            d=int(((np.degrees(np.arctan2(uu,vv))%360)+22.5)//45)%8 if sp>10 else None    # heading, 0 = towards north, clockwise
            if d is None: continue
            o=Z[s+3];lin=lambda x:np.where(x>=10,10**(np.minimum(x,53)/16),0)/39.8   # mm/h, Marshall-Palmer
            R[d]+=np.stack([q((a>=20)&k),q((o>=20)&k),q(np.where(k,lin(np.nan_to_num(a,nan=-10)),0)),q(np.where(k,lin(o),0))])
        np.savez_compressed(g,R=R);return day,'ok'
    except Exception as e: return day,'FAIL',repr(e)[:100]
if __name__=='__main__':
    D={e[1] for e in json.load(open('events.json')) if e[0]=='train'}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,[f for f in sorted(glob.glob('polar/*.npz')) if f[-12:-4] in D]):
            if r and r[1]!='ok': print(*r,flush=True)
