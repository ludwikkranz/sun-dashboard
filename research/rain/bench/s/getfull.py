# Oct 2020 to Sep 2021: the order of the sweeps changes too often to guess, so read whole scans
import sys;sys.path.insert(0,'s')
import nci,json,os,zlib,struct,h5py,io,time,numpy as np,concurrent.futures as cf
def scan(u,m):
    lo,cs,us,hl=m;b,_=nci.rng(u,lo,lo+cs+hl+200);n=sum(struct.unpack('<HH',b[26:30]));F=h5py.File(io.BytesIO(zlib.decompressobj(-15).decompress(b[30+n:])))
    g=min((q for q in F if q.startswith('dataset')),key=lambda q:F[q]['where'].attrs['elangle'])
    if F[g]['where'].attrs['elangle']>.7: return None
    for q in F[g]:
        if q.startswith('data') and F[g][q]['what'].attrs['quantity']==b'DBZH':
            w=F[g][q]['what'].attrs;assert (w['gain'],w['offset'])==(.5,-32) and F[g][q]['data'].dtype=='u1';return nci.polar(F[g][q]['data'][:].tobytes())
mn=lambda q:int(q[:2])*60+int(q[2:4])+int(q[4:])/60
def day(e):
    s,d,T=e;t=time.time()
    try:
        u=nci.url(d);ix=nci.index(u);K=[None]*len(T)
        def one(i):
            for k in sorted(ix,key=lambda q:abs(mn(q)-mn(T[i])))[:3]:
                try: z=scan(u,ix[k])
                except Exception: z=None
                if z is not None: K[i]=k;return z
        with cf.ThreadPoolExecutor(6) as ex: fr=list(ex.map(one,range(len(T))))
        ok=np.array([f is not None for f in fr]);z=np.array([f if f is not None else np.zeros((360,300),'u1') for f in fr]);np.savez_compressed(f'polar/tmp_{d}.npz',z=z,ok=ok,t=np.array([k or x for k,x in zip(K,T)]),split='bureau');os.replace(f'polar/tmp_{d}.npz',f'polar/{d}.npz');return d,'bad',int((~ok).sum()),int(time.time()-t),'s'
    except Exception as x: return d,'FAIL',repr(x)[:150]
E=[e for e in json.load(open('events_oldfmt.json')) if not os.path.exists(f'polar/{e[1]}.npz')]
with cf.ThreadPoolExecutor(int(sys.argv[1])) as ex:
    for f in cf.as_completed([ex.submit(day,e) for e in E]): print(*f.result(),flush=True)
