# reference forecasts at every scored square -> base/<day>.npz
import sys;sys.path.insert(0,'s')
from common import *
import glob,subprocess,time,concurrent.futures as cf
M=24;JS=os.environ.get('NOWCAST',os.path.abspath('../../../js/nowcast.js'))
co=lambda z:np.where((c:=z.reshape(N//2,2,N//2,2).max((1,3)))>=8,np.clip(c*3,0,255),0).astype(int)
def run(f):
    day=f[-12:-4];g=f'base/{day}.npz'
    if os.path.exists(g): return
    try:
        Z,T,ok=load(f)
        if not ok.all(): return day,'incomplete'
        t=time.time();sets=[[co(Z[i]).ravel().tolist() for i in range(s-4,s+1)] for s in STARTS]
        J=json.loads(subprocess.run(['node','s/live.js',JS],input=json.dumps({'n':N//2,'sets':sets}),capture_output=True,text=True,check=True).stdout)
        R={k:np.zeros((len(STARTS),12,len(PY)),'f4') for k in ('ob','still','live','flow','s20','s35','fail')}
        for i,s in enumerate(STARTS):
            now=Z[s];V=velocity(Z,T,s);R['still'][i]=now[PY,PX];hist=np.where(Z[s-2:s+1]>=10,Z[s-2:s+1],5.);en=None
            if (now>=15).mean()>.001:
                try:
                    with contextlib.redirect_stdout(io.StringIO()):
                        en=nowcasts.get_method('steps')(hist,V*10,12,n_ens_members=M,n_cascade_levels=6,precip_thr=10.,kmperpixel=1.,timestep=10,noise_method='nonparametric',vel_pert_method='bps',mask_method='incremental',seed=1,num_workers=1)
                except Exception as e: R['fail'][i]=1
            else: R['fail'][i]=1
            q=int(N/16)+1
            for k in range(1,13):
                R['ob'][i,k-1]=Z[s+k][PY,PX];fx,fy,_=back(V,T[s+k]-T[s]);R['flow'][i,k-1]=smp(now,fx,fy)[PY,PX]
                if J[i]: o=np.array(J[i][k-1]).reshape(q,q,2);u=map_coordinates(o[...,0],[Y/16,X/16],order=1)*2;v=map_coordinates(o[...,1],[Y/16,X/16],order=1)*2;R['live'][i,k-1]=smp(now,u,v)[PY,PX]
                else: R['live'][i,k-1]=now[PY,PX]
                if en is not None:
                    e=en[:,k-1][:,PY,PX];bad=~np.isfinite(e);w=np.maximum((~bad).sum(0),1)
                    for th in (20,35): p=((e>=th)&~bad).sum(0)/w;p[bad.all(0)]=np.nan;R[f's{th}'][i,k-1]=p
                else:
                    for th in (20,35): R[f's{th}'][i,k-1]=(R['flow'][i,k-1]>=th)
        np.savez_compressed(g,**{k:v.astype('f2') for k,v in R.items()});return day,'ok','steps failed',int(R['fail'][:,0,0].sum()),round(time.time()-t,1)
    except Exception as e: return day,'FAIL',repr(e)[:200]
if __name__=='__main__':
    D={e[1] for e in json.load(open('events.json')) if e[0] in sys.argv[2].split(',')}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,[f for f in sorted(glob.glob('polar/*.npz')) if f[-12:-4] in D]):
            if r: print(*r,flush=True)
