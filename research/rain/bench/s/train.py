# physics features + boosted trees. Trains on 'train' events, writes predictions for the tune events -> pred/<name>_<day>.npz
import sys;sys.path.insert(0,'s')
from feat import *
import lightgbm as lgb,pickle
GEO=['px','py','elev','elev10','coast','coast0','elev0','upslope','upslope_path','land_path','rise'];TIME=['hour_s','hour_c','seas_s','seas_c'];TREND=['old10_s5','old30_s5','old30_s12','old50_s12','oldf30_10','oldf30_30']
SETS={'full':[],'nogeo':GEO,'notime':TIME,'notrend':TREND,'phys':GEO+TIME+TREND+['here_s3','heref_10','u','v','speed','wet','range','div'],'xy':[g for g in GEO if g not in('px','py')]}
def data(days):
    X,O,D=[],[],[]
    for d in days:
        q=np.load(f'feat/{d}.npz');X.append(q['x'].reshape(-1,len(NAMES)));O.append(q['o'].ravel());D.append(np.full(O[-1].size,int(d)))
    X=np.concatenate(X);O=np.concatenate(O);D=np.concatenate(D);k=np.isfinite(X[:,1]);return X[k],O[k],D[k]
if __name__=='__main__':
    names=sys.argv[1].split(',');thr=[int(a) for a in sys.argv[2].split(',')];tr={e[1] for e in json.load(open('events.json')) if e[0]=='train'}
    days=[f[-12:-4] for f in sorted(glob.glob('feat/*.npz')) if f[-12:-4] in tr];X,O,D=data(days);print('events',len(days),'rows',len(X),flush=True)
    h=np.array([int(d) for d in days])[::8];va=np.isin(D,h)   # every 8th training event decides when to stop
    for n in names:
        use=[i for i,q in enumerate(NAMES) if q not in SETS[n]];ds=lgb.Dataset(X[~va][:,use].astype('f4'),free_raw_data=False);
        for t in thr:
            y=(O>=t).astype('f4');a=lgb.Dataset(X[~va][:,use].astype('f4'),y[~va],feature_name=[NAMES[i] for i in use]);b=lgb.Dataset(X[va][:,use].astype('f4'),y[va],reference=a);T=time.time()
            m=lgb.train(dict(objective='binary',learning_rate=.05,num_leaves=63,min_data_in_leaf=2000,feature_fraction=.6,bagging_fraction=.5,bagging_freq=1,lambda_l2=20,metric='binary_logloss',num_threads=4,verbose=-1,seed=1),a,1200,[b],callbacks=[lgb.early_stopping(60,verbose=False)])
            m.save_model(f'models/{n}_{t}.txt');im=sorted(zip(m.feature_importance('gain'),[NAMES[i] for i in use]),reverse=True);s=sum(i for i,_ in im)
            print(n,t,'trees',m.best_iteration,'logloss',round(m.best_score['valid_0']['binary_logloss'],5),'top',[(q,round(float(i/s),3)) for i,q in im[:12]],int(time.time()-T),'s',flush=True)
