# does STEPS really gain what the formula in fair.py says? 96 members on a random sample of test storms, one start each
import sys;sys.path.insert(0,'s')
from common import *
import concurrent.futures as cf
def run(d):
    Z,T,ok=load(f'polar/{d}.npz');s=STARTS[2];b=np.load(f'base/{d}.npz')
    if b['fail'][2].any(): return
    V=velocity(Z,T,s);h=np.where(Z[s-2:s+1]>=10,Z[s-2:s+1],5.)
    with contextlib.redirect_stdout(io.StringIO()): e=nowcasts.get_method('steps')(h,V*10,9,n_ens_members=96,n_cascade_levels=6,precip_thr=10.,kmperpixel=1.,timestep=10,noise_method='nonparametric',vel_pert_method='bps',mask_method='incremental',seed=2,num_workers=1)
    r=[]
    for k in range(3,10):
        x=e[:,k-1][:,PY,PX];bad=~np.isfinite(x);w=np.maximum((~bad).sum(0),1);p=((x>=20)&~bad).sum(0)/w;q=b['s20'][2,k-1].astype('f8');y=(b['ob'][2,k-1]>=20)*1.;g=np.isfinite(q)&~bad.all(0);p,q,y=p[g],q[g],y[g]
        r.append([((q-y)**2).sum(),((q-y)**2-q*(1-q)/23).sum(),((p-y)**2).sum(),g.sum()])
    return np.sum(r,0)
if __name__=='__main__':
    D=sorted(d for d,k in json.load(open('split.json')).items() if k=='test' and os.path.exists(f'base/{d}.npz'));D=np.random.default_rng(3).choice(D,int(sys.argv[2]),replace=False)
    with cf.ProcessPoolExecutor(int(sys.argv[1]),max_tasks_per_child=1) as ex: R=np.array([r for r in ex.map(run,D) if r is not None])
    t=R.sum(0);print(len(R),'storms: 24 members %.2f, formula for endless %.2f, 96 members %.2f'%tuple(1000*t[:3]/t[3]))
