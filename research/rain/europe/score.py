import json,csv,re,sys,numpy as np,datetime as D
from sklearn.isotonic import IsotonicRegression
def wet(x): return re.fullmatch(r'[-+]?(TS|SH|FZ)?(DZ|RA|SN|GR|GS|PL|UP)+(RA|DZ|GR|GS)*',x)
cs=lambda p,y:(p&(y==1)).sum()/(p|(y==1)).sum()
def ets(p,y):
    h=(p&(y==1)).sum();r=p.sum()*y.sum()/len(y);return (h-r)/((p|(y==1)).sum()-r)
def obs(s):
    ob={}
    for r in csv.DictReader(open(f'{s}.csv')):
        t=D.datetime.fromisoformat(r['valid']);m=re.split(r' (?:TEMPO|BECMG|INTER|PROB|NOSIG|RMK|FM\d)',r['metar'])[0]
        w=any(wet(x) for x in m.split()[2:]);h=t.replace(minute=0)+(D.timedelta(hours=1) if t.minute else D.timedelta());ob.setdefault(h,[]).append(w)
    return ob
print('stn  model hours wet%  | fresh: CSIbest ETSbest BSS | day-1: CSIbest ETSbest BSS | persist 1h 2h 3h')
import glob
O={}
for f in sorted(glob.glob('*_*.json')):
    s,m=f[:-5].split('_',1);O.setdefault(s,obs(s));ob=O[s];J=json.load(open(f))['hourly']
    T=[D.datetime.fromisoformat(t) for t in J['time']]
    ix=[i for i,t in enumerate(T) if len(ob.get(t,[]))>=2];y=np.array([any(ob[T[i]]) for i in ix]).astype(int);mon=np.array([T[i].month for i in ix])
    out=[]
    for k in ('precipitation','precipitation_previous_day1'):
        x=np.nan_to_num(np.array([J[k][i] for i in ix],float));p=np.zeros(len(y));c=p.copy();q=p.copy()
        for M in set(mon):
            tr,te=mon!=M,mon==M;c[te]=y[tr].mean();p[te]=IsotonicRegression(out_of_bounds='clip').fit(x[tr],y[tr]).predict(x[te])
            b=max([.05,.1,.2,.3,.5,.8,1.2],key=lambda v:cs(x[tr]>=v,y[tr]));q[te]=x[te]>=b
        q=q>0;out+=[f'{cs(q,y):.2f} {ets(q,y):.2f} {1-((p-y)**2).mean()/((c-y)**2).mean():.3f}']
    pr=[f'{cs(y[:-l]==1,y[l:]):.2f}' for l in (1,2,3)]
    print(s,m[:10],len(y),round(y.mean()*100,1),'|',out[0],'|',out[1],'|',*pr)
for s in 'YSSY YBBN YMML YPPH EGLL EHAM EDDF LSZH LFPG EKCH LIRF LEMD EIDW LPPT'.split():
    ob=O.get(s) or obs(s);k=sorted(t for t in ob if len(ob[t])>=2);y=np.array([any(ob[t]) for t in k]).astype(int)
    print(s,'wet%',round(y.mean()*100,1),'persist CSI/ETS',*[f'{l}h {cs(y[:-l]==1,y[l:]):.2f}/{ets(y[:-l]==1,y[l:]):.2f}' for l in (1,2,3)], 'median spell',np.median([len(q) for q in ''.join(map(str,y)).split('0') if q]))
