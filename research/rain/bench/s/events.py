# Fixed rule for choosing rain events. Same rule for every split; only the years differ.
# A day qualifies if some 5-hour window (30 scans, 10 min apart, none missing) averages over 1,500 km2 of echo.
# Days are taken in an order fixed by a hash of the date, and so is the window within the day.
import json,hashlib,sys,os
H=lambda s:int(hashlib.sha256(s.encode()).hexdigest()[:12],16)
PILOT='20260104 20260113 20260222 20260302 20260303 20260307 20260810 20260924 20261004 20261128 20261207'.split()
def split(d):
    if d in PILOT: return None
    if d>='20260101': return 'test'
    if d>='20250101': return 'tune'
    if '20200925'<=d<='20230920': return 'bureau'
    return 'train'
def windows(rows,L=30,area=1500,tol=2):   # tol 3 min for 2012-2020, when the radar scanned every 6 min (training only)
    A={}
    rows=sorted(rows,key=lambda x:abs((int(x[0][2:4])+5)%10-5) if x[0].isdigit() else 99)
    for t,a,_,n in rows:
        if not (len(t)==6 and t.isdigit()): continue
        m=int(t[:2])*60+int(t[2:4]);s=round(m/10)
        if abs(m-10*s)<=tol and n>3 and s<144 and s not in A: A[s]=(t,a)
    return [[A[i][0] for i in range(s,s+L)] for s in range(144-L+1) if all(i in A for i in range(s,s+L)) and sum(A[i][1] for i in range(s,s+L))/L>area]
def pick(want):
    out=[]
    for key,(years,n) in want.items():
        c=[]
        for y in years:
            if not os.path.exists(f'lists/{y}.json'): continue
            for d,r in json.load(open(f'lists/{y}.json')).items():
                if r and split(d)==key.split(':')[0] and not (key=='bureau' and d<'20211001'):   # Oct 2020 to Sep 2021 uses a file layout we can't read cheaply
                    w=windows(r,tol=3 if key=='train:old' else 2)
                    if w: c.append((H(d),d,w[H(d+'w')%len(w)]))
        c.sort();print(key,'qualifying days',len(c),'taken',min(n,len(c)),file=sys.stderr);out+=[(key.split(':')[0],d,t) for _,d,t in c[:n]]
    return out
if __name__=='__main__':
    W={'tune':([2025],50),'test':([2026],80),'train:old':(range(2012,2020),220),'train:new':([2020,2024],30),'bureau':([2021,2022,2023],45)}
    json.dump(pick(W),open('events.json','w'))
    for y in range(2012,2027):
        try: R=json.load(open(f'lists/{y}.json'))
        except Exception: continue
        m=sorted(sum(x[1] for x in r)/len(r) for r in R.values() if r);print(y,len(m),'median area',int(m[len(m)//2]),'p10',int(m[len(m)//10]),'days>1500',sum(a>1500 for a in m),'days with window',sum(bool(windows(r)) for r in R.values() if r),'scans/day',max(len(r) for r in R.values() if r))
