import sys;sys.path.insert(0,'s')
import nci,json,os,numpy as np,concurrent.futures as cf,time,threading
E=json.load(open('events_more.json'));sp=sys.argv[1].split(',');nw=int(sys.argv[2]);E=[e for e in E if e[0] in sp and not (os.path.exists(f'polar/{e[1]}.npz') and np.load(f'polar/{e[1]}.npz')['ok'].all())]
E=E[::-1];t0=time.time()
mn=lambda q:int(q[:2])*60+int(q[2:4])+int(q[4:])/60
def T0(d): return [str(x) for x in np.load(f'polar/{d}.npz')['t']] if os.path.exists(f'polar/{d}.npz') else None
def old_frames(d,fr):
    if not os.path.exists(f'polar/{d}.npz'): return fr
    q=np.load(f'polar/{d}.npz');return [z if k else None for z,k in zip(q['z'],q['ok'])]
def day(e):
    s,d,T=e;t=time.time();st={}
    if os.path.exists(f'polar/{d}.npz') and np.load(f'polar/{d}.npz')['ok'].all(): return f'{s} {d} skip bad 0'
    try:
        u=nci.url(d);ix=nci.index(u);keys=T0(d) or [k if k in ix else min(ix,key=lambda q:abs(int(q)-int(k))) for k in T]
        fr=[None]*len(T)
        v=nci.early(u,ix[keys[0]]);mode='early' if v is not None and 1190<=len(v)/360<=1400 else 'late'
        fr=old_frames(d,fr)
        def one(i):
            a=sorted(ix,key=lambda q:abs(mn(q)-mn(keys[i])))[:3]   # if a scan lacks its lowest sweep, use the one 5 min either side
            for key in [a[0]]+a:
                try:
                    keys[i]=key
                    v=nci.early(u,ix[keys[i]]) if mode=='early' else (nci.mid if '20211001'<=d<'20240101' else nci.late)(u,ix[keys[i]],st)
                    if v is not None: return nci.polar(v)
                except Exception as x: err=x
            return None
        if mode=='late' and fr[0] is None: fr[0]=one(0)
        with cf.ThreadPoolExecutor(8) as ex:
            for i,g in zip([i for i in range(len(T)) if fr[i] is None],ex.map(one,[i for i in range(len(T)) if fr[i] is None])): fr[i]=g
        bad=sum(f is None for f in fr);ok=np.array([f is not None for f in fr]);z=np.array([f if f is not None else np.zeros((360,300),'u1') for f in fr])
        np.savez_compressed(f'polar/tmp_{d}.npz',z=z,ok=ok,t=np.array(keys),split=s);os.replace(f'polar/tmp_{d}.npz',f'polar/{d}.npz');return f'{s} {d} {mode} bad {bad} {time.time()-t:.0f}s'
    except Exception as x: return f'{s} {d} FAIL {x!r}'[:200]
with cf.ThreadPoolExecutor(nw) as ex:
    for i,r in enumerate((f.result() for f in cf.as_completed([ex.submit(day,e) for e in E]))): print(i+1,'/',len(E),r,int(time.time()-t0),'s',flush=True)
