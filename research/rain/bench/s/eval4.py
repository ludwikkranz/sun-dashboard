# every model on the random test storms -> ev/<day>.npz (same sums as table.py reads). usage: eval3.py <workers> fit|score
import sys;sys.path.insert(0,'s')
from feat import *
import lightgbm as lgb,pickle
from events import H
BINS=100;B0=['still','live','flow','flow+spread','steps'];CF=json.load(open(os.environ.get('CF','models3.json')))   # {"trees":[...],"nets":[[name,width],...],"best":[tree,net]}
lo=lambda p:np.log(np.clip(p,1e-4,1-1e-4)/(1-np.clip(p,1e-4,1-1e-4)));si=lambda x:1/(1+np.exp(-x))
VIEWS={x[0]:(x[2] if len(x)>2 else 8) for x in CF["nets"]}   # 8 = average of turned and mirrored views, 1 = as is
def netprob(day,nm,w,iset):   # logits averaged over the 8 turned and mirrored views, at the scored squares: [starts,2,12,points]
    import torch,lnet;torch.set_num_threads(1);n=lnet.Net(w);n.load_state_dict(torch.load(f'models/{nm}.pt'));n.eval();n.to(memory_format=torch.channels_last);q=lnet.load(day);out=[]
    with torch.no_grad():
        for i in iset:
            x=lnet.inputs(q,i,day)[None];vw=[(k,f) for k in range(4) for f in (False,True)][:VIEWS[nm]];o=sum(lnet.turned(n,x,k,f) for k,f in vw)/len(vw);l,v=lnet.carry(o,torch.from_numpy(q['B'][i:i+1].astype('f4')));l=l[0].numpy()
            out.append([[map_coordinates(l[t,k],[(PY-.5)/2,(PX-.5)/2],order=1,mode='nearest') for k in range(12)] for t in (0,1)])
    return np.array(out,'f4')
def treeprob(day,names,Z,T):
    bo={(m,t):lgb.Booster(model_file=f'models/{m}_{t}.txt') for m in names for t in (20,35)};R={m:np.zeros((5,2,12,len(PY)),'f4') for m in names}
    for i,s in enumerate(STARTS):
        x,_,_=feats(Z,T,s,day,(PY,PX),range(1,13));x=x.reshape(-1,len(NAMES)).astype('f4')
        for m in names:
            for ti,t in enumerate((20,35)): b=bo[m,t];R[m][i,ti]=lo(b.predict(x[:,[NAMES.index(q) for q in b.feature_name()]],num_threads=1)).reshape(12,-1)
    return R
def allprob(day,Z,T,best=False):
    P=treeprob(day,[m for m in CF['trees'] if m in CF['best'] or not best],Z,T)
    for n,w,*_ in CF['nets']:
        if not best or n in CF['best']: P[n]=netprob(day,n,w,[s-5 for s in STARTS])
    return P
def stackx(P,k): L=np.full(P[0].shape,k/12.-.5,'f4');return np.stack([*P,L,*[a*L for a in P]],-1)
def sample(f):
    day=f[-12:-4];Z,T,ok=load(f)
    if not ok.all(): return
    P=allprob(day,Z,T,True);r=np.random.default_rng(int(day));q=r.choice(len(PY),400,replace=False);X,O=[],[]
    for i,s in enumerate(STARTS):
        for k in range(12): X.append(np.stack([stackx([P[n][i,t,k,q] for n in CF['best']],k+1) for t in (0,1)]));O.append(np.stack([Z[s+k+1][PY[q],PX[q]]>=t for t in (20,35)]))
    return np.concatenate(X,1),np.concatenate(O,1)
def score(f):
    day=f[-12:-4];g=os.environ.get('EV','ev')+f'/{day}.npz'
    if os.path.exists(g) or not os.path.exists(f'base/{day}.npz') or not os.path.exists(f'lg/{day}.npz'): return
    try:
        Z,T,ok=load(f);b={k:v.astype('f4') for k,v in np.load(f'base/{day}.npz').items()};P=allprob(day,Z,T);ST=pickle.load(open(os.environ.get('STK','models/stack.pkl') ,'rb'));na=list(P);names=B0+na+['average','stacked'];S=np.zeros((2,2,12,len(names),3,BINS+1))
        for i,s in enumerate(STARTS):
            V=velocity(Z,T,s);dry=b['still'][i,0]<20
            for k in range(12):
                fx,fy,_=back(V,T[s+k+1]-T[s]);fl=np.nan_to_num(smp(Z[s],fx,fy),nan=-10);good=np.isfinite(b['flow'][i,k])&np.isfinite(b['live'][i,k])&np.isfinite(b['s20'][i,k])
                for ti,t in enumerate((20,35)):
                    y=(b['ob'][i,k]>=t).astype('f4');r=int(round(2+(k+1)*1.5));p=[b['still'][i,k]>=t,b['live'][i,k]>=t,b['flow'][i,k]>=t,uniform_filter(np.where(fl>=t,1.,0.),2*r+1)[PY,PX],b[f's{t}'][i,k]]+[si(P[n][i,ti,k]) for n in na]
                    A=[P[m][i,ti,k] for m in CF['best']];p+=[si(sum(A)/len(A)),ST[ti].predict_proba(stackx(A,k+1))[:,1]]
                    for j,q in enumerate(p):
                        q=np.clip(np.asarray(q,'f8'),0,1)
                        for u,m in enumerate((good,good&dry)): h=np.round(q[m]*BINS).astype(int);S[ti,u,k,j,0]+=np.bincount(h,minlength=BINS+1);S[ti,u,k,j,1]+=np.bincount(h,y[m],minlength=BINS+1);S[ti,u,k,j,2]+=np.bincount(h,(q[m]-y[m])**2,minlength=BINS+1)
        np.savez_compressed(g,S=S,names=np.array(names));return day,'ok'
    except Exception as e: return day,'FAIL',repr(e)[:200]
if __name__=='__main__':
    SP=json.load(open('split.json'));fs=sorted(glob.glob('polar/2*.npz'));mode=sys.argv[2]
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        if mode=='fit':
            from sklearn.linear_model import LogisticRegression
            R=[r for r in ex.map(sample,[f for f in fs if SP.get(f[-12:-4])=='stop']) if r];X=np.concatenate([r[0] for r in R],1);O=np.concatenate([r[1] for r in R],1);M=[LogisticRegression(C=1.).fit(X[t],O[t]) for t in (0,1)];pickle.dump(M,open(os.environ.get('STK','models/stack.pkl') ,'wb'));k=len(CF['best']);LD=np.round((X[0][:,k]+.5)*12).astype(int);md=(LD>=3)&(LD<=9);import itertools
            for t in (0,1):
                for c in range(1,k+1):
                    for g in itertools.combinations(range(k),c): print(('rain','heavy')[t],[CF['best'][j] for j in g],round(1000*np.mean((si(X[t][md][:,list(g)].mean(1))-O[t][md])**2),2))
                print('stacked, fitted on the same storms',round(1000*np.mean((M[t].predict_proba(X[t][md])[:,1]-O[t][md])**2),2))
            print('fitted on',len(R),'storms',[(m.coef_.round(2).tolist(),m.intercept_.round(2).tolist()) for m in M])
        else:
            for r in ex.map(score,[f for f in fs if SP.get(f[-12:-4])=='test']):
                if r and r[1]!='ok': print(*r,flush=True)
