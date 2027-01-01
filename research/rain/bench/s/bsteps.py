# STEPS at each whole hour of the Bureau storms: chance of 0.2 mm or more in hour 1 and hour 2, and mean amount -> bst/<day>.npz
import sys;sys.path.insert(0,'s')
from common import *
import glob,concurrent.futures as cf
lin=lambda x:np.where(x>=10,10**(np.minimum(x,53)/16),0)/39.8
def run(f):
    day=f[-12:-4];g=f'bst/{day}.npz'
    if os.path.exists(g) or not os.path.exists(f'acc/{day}.npz'): return
    try:
        Z,T,ok=load(f)
        if not ok.all(): return
        m=np.load(f'acc/{day}.npz')['m'];R=np.full((len(m),2,2,len(PY)),np.nan,'f4')
        for i,s in enumerate(m[:,0].astype(int)):
            V=velocity(Z,T,s);h=np.where(Z[s-2:s+1]>=10,Z[s-2:s+1],5.)
            if (Z[s]>=15).mean()<=.001: R[i]=0;continue
            with contextlib.redirect_stdout(io.StringIO()): e=nowcasts.get_method('steps')(h,V*10,12,n_ens_members=24,n_cascade_levels=6,precip_thr=10.,kmperpixel=1.,timestep=10,noise_method='nonparametric',vel_pert_method='bps',mask_method='incremental',seed=1,num_workers=1)
            e=lin(np.nan_to_num(e[:,:,PY,PX],nan=-10))
            for H in (0,1): a=e[:,6*H:6*H+6].mean(1);R[i,H]=[(a>=.2).mean(0),np.minimum(a,20).mean(0)]
        np.savez_compressed(g,R=R);return day,'ok'
    except Exception as e: return day,'FAIL',repr(e)[:150]
if __name__=='__main__':
    D={e[1] for e in json.load(open('events_all.json'))+json.load(open('events_oldfmt.json')) if e[0].startswith('bureau')}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,[f for f in sorted(glob.glob('polar/2*.npz')) if f[-12:-4] in D]):
            if r: print(*r,flush=True)
