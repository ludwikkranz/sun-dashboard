# Bureau-period storms, whole-hour starts: chance of at least 0.2 mm in hour 1 and hour 2. usage: bureau3.py <workers>
# Every source gets the same small tree model, fitted on other wet spells (5 folds).
import sys;sys.path.insert(0,'s')
from eval3 import *
import datetime as dt
lin=lambda x:np.where(x>=10,10**(np.minimum(x,53)/16),0)/39.8;sub=np.arange(len(PY))[::5];py,px=PY[sub],PX[sub];TH=.2
def ev(f):
    day=f[-12:-4];g=f'bp/{day}.npy'
    if os.path.exists(g): return
    if not all(os.path.exists(x) for x in (f'acc/{day}.npz',f'bst/{day}.npz',f'lg/{day}.npz')): return day,'missing input'
    try:
        Z,T,ok=load(f);a=np.load(f'acc/{day}.npz');R=np.load(f'bst/{day}.npz')['R'][...,sub];la=-33.7008+np.degrees(-(Y-159.5)/6371);lo_=151.209+np.degrees((X-159.5)/6371/np.cos(np.radians(la)));A0=a['lat'];k=np.argsort(A0);fy=np.interp(la,A0[k],k.astype(float));fx=np.interp(lo_,a['lon'],np.arange(len(a['lon'])));out=[];S=a['m'][:,0].astype(int)
        net=sum(netprob(day,n,w,[s-5 for s in S]) for n,w,*_ in CF['nets'] if n in CF['best']);nn=sum(x[0] in CF['best'] for x in CF['nets']);tn=[m for m in CF['trees'] if m in CF['best']];assert len(tn)==1;bo=[lgb.Booster(model_file=f"models/{tn[0]}_{t}.txt") for t in (20,35)]
        for i,(A,s) in enumerate(zip(a['a'],S)):
            V=velocity(Z,T,s);x,_,_=feats(Z,T,s,day,(PY[sub],PX[sub]),range(1,13));x=x.reshape(-1,len(NAMES)).astype('f4');tr=[lo(b.predict(x[:,[NAMES.index(q) for q in b.feature_name()]],num_threads=1)).reshape(12,-1) for b in bo];p=[si((tr[t]+net[i,t][:,sub])/(1+nn)) for t in (0,1)]
            for h in (0,1):
                fr=range(s+1+6*h,s+7+6*h);o=np.mean([lin(Z[k]) for k in fr],0)[py,px]>=TH;fl=[];va=np.ones((N,N),bool)
                for k in fr: gx,gy,_=back(V,T[k]-T[s]);q=smp(lin(Z[s]),gx,gy);va&=np.isfinite(q);fl.append(np.nan_to_num(q))
                fl=np.mean(fl,0);ac=map_coordinates(A[h+1]-A[h],[fy,fx],order=1);B=lambda q:[np.minimum(q,20)]+[uniform_filter((q>=TH).astype('f4'),2*r+1) for r in (4,12,25,45)]+[uniform_filter(np.minimum(q,20).astype('f4'),51)]
                w=slice(6*h,6*h+6);C=[q[py,px] for q in B(fl)+B(ac)]+[R[i,h,0],R[i,h,1]]+[p[0][w].mean(0),p[0][w].max(0),p[1][w].mean(0),p[1][w].max(0)];v=va[py,px];out.append(np.column_stack([np.full(len(py),int(day)),np.full(len(py),h),o]+C)[v])
        np.save(g,np.concatenate(out).astype('f4'));return day,'ok'
    except Exception as e: return day,'FAIL',repr(e)[:150]
if __name__=='__main__':
    odd=set(json.load(open('odd.json')));D={e[1] for e in json.load(open('events_all.json'))+json.load(open('events_oldfmt.json')) if e[0].startswith('bureau')}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(ev,[f for f in sorted(glob.glob('polar/2*.npz')) if f[-12:-4] in D-odd]):
            if r and r[1]!='ok': print(*r,flush=True)
    fs=[f for f in sorted(glob.glob('bp/*.npy')) if f[-12:-4] not in odd];P=[np.load(f) for f in fs];D=np.concatenate(P);days=[f[-12:-4] for f in fs];E=len(P);e=np.repeat(np.arange(E),[len(p) for p in P]);h=D[:,1];y=D[:,2];C=D[:,3:]
    sp=[0]
    for a,b in zip(days,days[1:]): sp.append(sp[-1]+((dt.datetime.strptime(b,'%Y%m%d')-dt.datetime.strptime(a,'%Y%m%d')).days>2))
    sp=np.array(sp);rng=np.random.default_rng(1);fold=(rng.permutation(sp.max()+1)%5)[sp];K=sp.max()+1;print('storms',E,'wet spells',K,'squares',len(D))
    Rr={'average of other storms':None,'Bureau ACCESS-C':range(6,12),'simple radar motion':range(6),'STEPS':(12,13),'AI blend':range(14,18),'AI blend + ACCESS-C':list(range(14,18))+list(range(6,12))};pr={}
    for n,c in Rr.items():
        p=np.zeros(len(D))
        for k in range(5):
            for H_ in (0,1):
                t=(fold[e]!=k)&(h==H_);v=(fold[e]==k)&(h==H_);p[v]=y[t].mean() if c is None else lgb.train(dict(objective='binary',learning_rate=.05,num_leaves=16,min_data_in_leaf=3000,lambda_l2=50,verbose=-1,num_threads=4),lgb.Dataset(C[t][:,list(c)],y[t]),150).predict(C[v][:,list(c)])
        pr[n]=p
    W=np.stack([np.bincount(rng.integers(0,K,K),minlength=K) for _ in range(2000)]);cnt=lambda q,m:np.bincount(sp[e[m]],q[m],minlength=K)
    for H_ in (0,1):
        m=h==H_;n=m.sum();print(f'\nhour {H_+1}: rain in {100*y[m].mean():.0f}% of squares');b={k:cnt((p-y)**2,m) for k,p in pr.items()}
        ci=lambda a,r:'%6.1f%% [%.1f, %.1f]'%((100*(1-a.sum()/r.sum()),)+tuple(np.percentile(100*(1-(W@a)/(W@r)),[2.5,97.5])))
        for k in pr: print(f'  {k:26} Brier x1000 {1000*b[k].sum()/n:6.1f}   below ACCESS-C {ci(b[k],b["Bureau ACCESS-C"])}   below STEPS {ci(b[k],b["STEPS"])}')
        print('  adding ACCESS-C to the AI blend lowers its error by',ci(b['AI blend + ACCESS-C'],b['AI blend']))
