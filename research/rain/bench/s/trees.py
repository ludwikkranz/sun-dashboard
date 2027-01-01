# boosted trees on the 'fit' storms. usage: trees.py <name> <drop: none|geo> [storms]
import sys;sys.path.insert(0,'s')
from feat import *
import lightgbm as lgb,time
from train import GEO
from events import H
name,drop=sys.argv[1:3];lim=int(sys.argv[3]) if len(sys.argv)>3 else 10**6;S=json.load(open('split.json'));g=lambda k:sorted((d for d,v in S.items() if v==k and os.path.exists(f'feat/{d}.npz')),key=H)
fit,stop=g('fit')[:lim],g('stop');use=[i for i,n in enumerate(NAMES) if drop=='none' or n not in GEO];cap=14_000_000;rng=np.random.default_rng(0)
def data(D,frac=1.):
    X,O=[],[]
    for d in D:
        q=np.load(f'feat/{d}.npz');x=q['x'].reshape(-1,len(NAMES));o=q['o'].ravel();k=np.isfinite(x[:,1])
        if frac<1: k&=rng.random(len(k))<frac
        X.append(x[k][:,use]);O.append(o[k])
    return np.concatenate(X).astype('f4'),np.concatenate(O)
X,O=data(fit,min(1,cap/(len(fit)*30000)));XV,OV=data(stop);print(name,'storms',len(fit),'stop',len(stop),'rows',len(X),flush=True);a=lgb.Dataset(X,feature_name=[NAMES[i] for i in use],free_raw_data=False,params=dict(verbose=-1));a.construct()
for t in (20,35):
    t0=time.time();a.set_label((O>=t).astype('f4'));b=lgb.Dataset(XV,(OV>=t).astype('f4'),reference=a,free_raw_data=False)
    m=lgb.train(dict(objective='binary',learning_rate=.06,num_leaves=95,min_data_in_leaf=3000,feature_fraction=.6,bagging_fraction=.5,bagging_freq=1,lambda_l2=20,metric='binary_logloss',num_threads=4,verbose=-1,seed=1),a,1500,[b],callbacks=[lgb.early_stopping(60,verbose=False)])
    m.save_model(f'models/{name}_{t}.txt');print(name,t,'trees',m.best_iteration,round(m.best_score['valid_0']['binary_logloss'],5),int(time.time()-t0),'s',flush=True)
