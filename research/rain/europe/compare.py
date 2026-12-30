exec(open('score.py').read().split("print('stn")[0])
import glob
W={};C={}
def run(s,k):
    ob=obs(s);J=json.load(open(f'{s}_ecmwf_ifs.json'))['hourly'];T=[D.datetime.fromisoformat(t) for t in J['time']]
    ix=[i for i,t in enumerate(T) if len(ob.get(t,[]))>=2];y=np.array([any(ob[T[i]]) for i in ix]).astype(int);mon=np.array([T[i].month for i in ix]);wk=np.array([T[i].isocalendar()[1] for i in ix])
    x=np.nan_to_num(np.array([J[k][i] for i in ix],float));p=np.zeros(len(y));c=p.copy()
    for M in set(mon):
        tr,te=mon!=M,mon==M;c[te]=y[tr].mean();p[te]=IsotonicRegression(out_of_bounds='clip').fit(x[tr],y[tr]).predict(x[te])
    a,b=(p-y)**2,(c-y)**2;return a,b,wk,mon
rng=np.random.default_rng(0);R={}
for k in ('precipitation','precipitation_previous_day1'):
    for s in 'YSSY YPPH EGLL EDDF LSZH LFPG'.split():
        a,b,wk,mon=run(s,k);w=sorted(set(wk));A=np.array([a[wk==q].sum() for q in w]);B=np.array([b[wk==q].sum() for q in w])
        i=rng.integers(0,len(w),(4000,len(w)));v=1-A[i].sum(1)/B[i].sum(1);R[k,s]=v
        warm=np.isin(mon,[10,11,12,1,2,3]) if s[0]=='Y' else np.isin(mon,[4,5,6,7,8,9])
        print(k[-4:],s,round(1-a.sum()/b.sum(),3),np.percentile(v,[2.5,97.5]).round(2),'warm',round(1-a[warm].sum()/b[warm].sum(),2),'cool',round(1-a[~warm].sum()/b[~warm].sum(),2))
    e=np.mean([R[k,s] for s in 'EGLL EDDF LSZH LFPG'.split()],0)
    for s in('YSSY','YPPH'):print(s,'minus Europe mean',np.percentile(R[k,s]-e,[2.5,50,97.5]).round(3))
