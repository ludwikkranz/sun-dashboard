# score every method on one split -> sc/<split>_<day>.npz : sums per lead, threshold, subset, method
import sys;sys.path.insert(0,'s')
from feat import *
import lightgbm as lgb
from train import SETS
BINS=100;MODELS=[f.split('/')[-1][:-7] for f in sorted(glob.glob('models/*_20.txt'))]
B0=['still','live','flow','flow+spread','steps']
def run(f):
    day=f[-12:-4];g=f'sc/{day}.npz'
    if os.path.exists(g) and list(np.load(g)['names'])==B0+MODELS: return
    if not os.path.exists(f'base/{day}.npz'): return
    try:
        Z,T,ok=load(f);b={k:v.astype('f4') for k,v in np.load(f'base/{day}.npz').items()};names=B0+MODELS
        bo={(m,t):lgb.Booster(model_file=f'models/{m}_{t}.txt') for m in MODELS for t in (20,35)}
        S=np.zeros((2,2,12,len(names),3,BINS+1));P=np.full((len(STARTS),12,len(PY),2),np.nan,'f2')   # thr, subset(all, dry now), lead, method, (n, hits, sq err)
        for i,s in enumerate(STARTS):
            x,o,V=feats(Z,T,s,day,(PY,PX),range(1,13));dry=b['still'][i,0]<20
            for k in range(12):
                a=x[k].astype('f4');fx,fy,_=back(V,T[s+k+1]-T[s]);fl=smp(Z[s],fx,fy);good=np.isfinite(b['flow'][i,k])&np.isfinite(b['live'][i,k])&np.isfinite(b['s20'][i,k])
                for ti,t in enumerate((20,35)):
                    y=(b['ob'][i,k]>=t).astype('f4');r=int(round(2+(k+1)*1.5));p=[b['still'][i,k]>=t,b['live'][i,k]>=t,b['flow'][i,k]>=t,uniform_filter(np.where(np.nan_to_num(fl,nan=-10)>=t,1.,0.),2*r+1)[PY,PX],b[f's{t}'][i,k]]
                    for m in MODELS: p.append(bo[m,t].predict(a[:,[NAMES.index(q) for q in bo[m,t].feature_name()]],num_threads=1))
                    if 'full' in MODELS: P[i,k,:,ti]=p[len(B0)+MODELS.index('full')]
                    for j,q in enumerate(p):
                        q=np.clip(np.asarray(q,'f8'),0,1)
                        for si,m in enumerate((good,good&dry)):
                            h=np.round(q[m]*BINS).astype(int);S[ti,si,k,j,0]+=np.bincount(h,minlength=BINS+1);S[ti,si,k,j,1]+=np.bincount(h,y[m],minlength=BINS+1);S[ti,si,k,j,2]+=np.bincount(h,(q[m]-y[m])**2,minlength=BINS+1)
        np.savez_compressed(g,S=S,names=np.array(names));np.savez_compressed(f'pred/{day}.npz',P=P);return day,'ok'
    except Exception as e: return day,'FAIL',repr(e)[:200]
if __name__=='__main__':
    D={e[1] for e in json.load(open('events.json')) if e[0]==sys.argv[2]}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,[f for f in sorted(glob.glob('polar/*.npz')) if f[-12:-4] in D]):
            if r: print(*r,flush=True)
