# hour 1 and hour 2 after each whole hour: chance of at least 0.2 mm. Radar nowcast against the Bureau's 1.5 km model, and both together.
# Each source gets the same small tree model on neighbourhood shares and amounts, fitted on other storms (5 folds).
import sys;sys.path.insert(0,'s')
from common import *
import glob,lightgbm as lgb,concurrent.futures as cf
G=np.load('terrain320.npz');lin=lambda x:np.where(x>=10,10**(np.minimum(x,53)/16),0)/39.8
sub=np.arange(len(PY))[::3];py,px=PY[sub],PX[sub];TH=.2
def ev(f):
    day=f[-12:-4];Z,T,ok=load(f);a=np.load(f'acc/{day}.npz');lo0,la0=151.209,-33.7008
    la=la0+np.degrees(-(Y-159.5)/6371);lo=lo0+np.degrees((X-159.5)/6371/np.cos(np.radians(la)));fy=np.interp(la,a['lat'][::-1],np.arange(len(a['lat']))[::-1]) if a['lat'][0]>a['lat'][-1] else np.interp(la,a['lat'],np.arange(len(a['lat'])));fx=np.interp(lo,a['lon'],np.arange(len(a['lon'])));out=[]
    for A,m in zip(a['a'],a['m']):
        s=int(m[0]);V=velocity(Z,T,s)
        for h in (0,1):
            fr=range(s+1+6*h,s+7+6*h);tr=np.mean([lin(Z[k]) for k in fr],0);fl=[];va=np.ones((N,N),bool)
            for k in fr: gx,gy,_=back(V,T[k]-T[s]);q=smp(lin(Z[s]),gx,gy);va&=np.isfinite(q);fl.append(np.nan_to_num(q))
            fl=np.mean(fl,0);ac=map_coordinates(A[h+1]-A[h],[fy,fx],order=1)
            F=lambda q:[np.minimum(q,20)]+[uniform_filter((q>=TH).astype('f4'),2*r+1) for r in (4,12,25,45)]+[uniform_filter(np.minimum(q,20).astype('f4'),51)]
            k=va[py,px];c=np.stack([q[py,px] for q in F(fl)+F(ac)],1)[k];o=(tr[py,px]>=TH)[k];out.append(np.column_stack([np.full(k.sum(),int(day)),np.full(k.sum(),h),o,c,(fl[py,px]>=TH)[k],(ac[py,px]>=TH)[k]]))
    return np.concatenate(out).astype('f4')
if __name__=='__main__':
    fs=[f for f in sorted(glob.glob('polar/*.npz')) if f[-12:-4] not in ('20220306','20220929','20230221','20230318','20230416') and os.path.exists(f'acc/{f[-12:-4]}.npz') and np.load(f)['ok'].all()]
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex: P=list(ex.map(ev,fs))
    D=np.concatenate([np.column_stack([np.full(len(p),i),p]) for i,p in enumerate(P)]);E=len(P);print('storms',E,'squares',len(D));e=D[:,0].astype(int);h=D[:,2];y=D[:,3];C=D[:,4:16]
    R={'climate (mean of other storms)':None,'radar nowcast':range(6),'Bureau ACCESS-C':range(6,12),'both together':range(12)};pr={}
    rng=np.random.default_rng(1);fold=rng.permutation(E)%5
    for n,c in R.items():
        p=np.zeros(len(D))
        for k in range(5):
            for H in (0,1):
                t=(fold[e]!=k)&(h==H);v=(fold[e]==k)&(h==H)
                p[v]=y[t].mean() if c is None else lgb.train(dict(objective='binary',learning_rate=.05,num_leaves=8,min_data_in_leaf=1500,lambda_l2=50,verbose=-1,num_threads=1),lgb.Dataset(C[t][:,list(c)],y[t]),120).predict(C[v][:,list(c)])
        pr[n]=p
    W=np.stack([np.bincount(rng.integers(0,E,E),minlength=E) for _ in range(1000)]);cnt=lambda q,m:np.bincount(e[m],q[m],minlength=E)
    for H in (0,1):
        m=h==H;n=cnt(np.ones(len(D)),m);print(f'\nhour {H+1}: rain in {100*y[m].mean():.0f}% of squares');b0=cnt((pr["Bureau ACCESS-C"]-y)**2,m)
        for k,p in pr.items(): b=cnt((p-y)**2,m);r=[100*(1-(w@b)/(w@b0)) for w in W];print(f'  {k:32} Brier x1000 {1000*b.sum()/n.sum():6.1f}   below ACCESS-C {100*(1-b.sum()/b0.sum()):5.1f}% [{np.percentile(r,2.5):.1f}, {np.percentile(r,97.5):.1f}]')
        for k,c in (('radar nowcast, yes/no',16),('ACCESS-C, yes/no',17)): f=D[:,c]>0;print(f'  {k:32} hits/(hits+misses+false alarms) {((f&(y>0))[m]).sum()/((f|(y>0))[m]).sum():.2f}')
