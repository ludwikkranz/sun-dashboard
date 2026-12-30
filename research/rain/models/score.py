import json,csv,glob,re,numpy as np,datetime as D
from sklearn.linear_model import LogisticRegression
from sklearn.isotonic import IsotonicRegression
from sklearn.ensemble import HistGradientBoostingClassifier
ob={}
for r in csv.DictReader(open('metar.csv')):
    t=D.datetime.fromisoformat(r['valid']);m=re.split(r' (?:TEMPO|BECMG|INTER|PROB|NOSIG|RMK|FM\d)',r['metar'])[0]
    w=any(re.fullmatch(r'[-+]?(TS|SH|FZ)?(DZ|RA|SN|GR|GS|PL|UP)+(RA|DZ|GR|GS)*',x) for x in m.split()[2:])
    h=t.replace(minute=0)+(D.timedelta(hours=1) if t.minute else D.timedelta());ob.setdefault(h,[]).append(w)
F=sorted(f for f in glob.glob('*.json'));nm=[f[:-5] for f in F];J=[json.load(open(f))['hourly'] for f in F]
T=[D.datetime.fromisoformat(t) for t in J[0]['time']];ix=[i for i,t in enumerate(T) if len(ob.get(t,[]))>=2];y=np.array([any(ob[T[i]]) for i in ix]).astype(int)
mon=np.array([T[i].month for i in ix]);hr=np.array([T[i].hour for i in ix]);print('hours',len(y),'rain in',round(y.mean()*100,1),'% from',T[ix[0]],'to',T[ix[-1]])
A={k:np.array([[np.nan if J[j][k][i] is None else J[j][k][i] for j in range(len(F))] for i in ix]) for k in ('precipitation','precipitation_previous_day1')}
br=lambda p:((p-y)**2).mean();clim=np.zeros(len(y))
for m in set(mon): clim[mon==m]=y[mon!=m].mean()
def cs(p,yy=y): h=(p&(yy==1)).sum();return h/(p|(yy==1)).sum()
wk=np.array([T[i].isocalendar()[1] for i in ix])
def cv(fit):
    p=np.zeros(len(y))
    for m in set(mon): tr,te=(mon!=m),(mon==m);p[te]=fit(tr,te)
    return p
P={}
for k,X in A.items():
    print('\n',k,'| CSI at 0.1 mm | best-cutoff CSI (other months) | Brier skill vs climatology')
    R=[]
    for j,n in enumerate(nm):
        x=np.nan_to_num(X[:,j]);
        def f(tr,te): return IsotonicRegression(out_of_bounds='clip').fit(x[tr],y[tr]).predict(x[te])
        def g(tr,te): c=[.05,.1,.2,.3,.5,.8,1.2];b=max(c,key=lambda q:cs(x[tr]>=q,y[tr]));return x[te]>=b
        p=cv(f);P[k,n]=p;R.append((1-br(p)/br(clim),n,cs(x>=.1),cs(cv(g)>0),(x>=.1).mean()/y.mean(),np.isnan(X[:,j]).mean()))
    L=np.nan_to_num(np.log1p(5*np.nan_to_num(X)));L=np.c_[L,(np.nan_to_num(X)>=.1).mean(1)]
    p=cv(lambda tr,te:LogisticRegression(C=.3, max_iter=2000).fit(L[tr],y[tr]).predict_proba(L[te])[:,1]);P[k,'BLEND']=p;R.append((1-br(p)/br(clim),'BLEND of all 11',0,cs(p>=.35),0,0))
    for r in sorted(R,reverse=True): print(f'{r[1]:34}{r[2]:6.2f}{r[3]:8.2f}{r[0]:8.3f}   bias {r[4]:.1f} missing {r[5]:.2f}')
    b=max((r for r in R if 'BLEND' not in r[1]))[1];rng=np.random.default_rng(0);W=sorted(set(wk));e=lambda q:np.array([((q-y)**2)[wk==w].sum() for w in W]);u,v=e(P[k,'BLEND']),e(P[k,b]);z=[1-u[i].sum()/v[i].sum() for i in (rng.integers(0,len(W),len(W)) for _ in range(3000))];print('blend vs best single',b,'error cut',round(1-u.sum()/v.sum(),3),np.percentile(z,[2.5,97.5]).round(3))
# "raining now" for the next hour(s)
for l in (1,2,3,6):
    print('persistence',l,'h CSI',round(cs((y[:-l]==1),y[l:]),2))
