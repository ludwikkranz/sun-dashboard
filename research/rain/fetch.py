# Pilot data: 12 rain events in 2026 from Sydney (Terrey Hills) radar, lowest sweep on a 1 km, 256 x 256 grid, every 10 min.
import urllib.request,json,struct,zlib,io,random,numpy as np,h5py,concurrent.futures as cf,sys,time
B="https://thredds.nci.org.au/thredds/fileServer/rq0/71/2026/vol/";random.seed(7)
R=json.load(open('lists.json'));m={d:np.mean([x[1] for x in r]) for d,r in R};o=sorted(m,key=m.get,reverse=True)
big=random.sample(o[:25],6);mod=random.sample([d for d in o if 1500<m[d]<8000],6)
def rng(u,a,b):
    for k in range(4):
        try:return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':f'bytes={a}-{b}'}),timeout=60).read()
        except Exception as e: err=e;time.sleep(2*(k+1))
    raise err
def index(u):
    r=urllib.request.urlopen(urllib.request.Request(u,headers={'Range':'bytes=0-0'}),timeout=60);N=int(r.headers['Content-Range'].split('/')[1])
    t=rng(u,N-70000,N-1);i=t.rfind(b'PK\5\6');sz,off=struct.unpack('<II',t[i+12:i+20]);c=t[len(t)-(N-off):] if N-off<=len(t) else rng(u,off,off+sz-1)
    out={};p=0
    while c[p:p+4]==b'PK\1\2':
        cs,=struct.unpack('<I',c[p+20:p+24]);n,e,k=struct.unpack('<HHH',c[p+28:p+34]);lo,=struct.unpack('<I',c[p+42:p+46]);out[c[p+46:p+46+n].decode()[-18:-8]]=(lo,cs);p+=46+n+e+k
    return out
xx,yy=np.meshgrid(np.arange(-127.5,128),np.arange(127.5,-128,-1));rr=np.hypot(xx,yy);az=np.degrees(np.arctan2(xx,yy))%360
def grid(raw):
    f=h5py.File(io.BytesIO(raw));ds=sorted((k for k in f if k.startswith('dataset')),key=lambda k:f[k]['where'].attrs['elangle'])[0];w=f[ds]['where'].attrs
    for k in f[ds]:
        if k.startswith('data') and f[ds][k]['what'].attrs['quantity'] in(b'DBZH',):
            a=f[ds][k]['what'].attrs;v=f[ds][k]['data'][:];z=v*a['gain']+a['offset'];z[(v==a['nodata'])|(v==a['undetect'])]=-10;break
    # average rain power over about 1 km along the beam
    n=max(1,int(round(1000/w['rscale'])));q=10**(z[:,:z.shape[1]//n*n]/10);q=q.reshape(q.shape[0],-1,n).mean(2);z=10*np.log10(q)
    i=(az/360*z.shape[0]).astype(int)%z.shape[0];j=(rr-float(w['rstart'])).astype(int);g=np.where(j<z.shape[1],z[i,np.clip(j,0,z.shape[1]-1)],np.nan)
    return g.astype('f4')
def day(d):
    try:
        u=B+f"71_{d}.pvol.zip";ix=index(u);keys=sorted(ix)  # HHMMSS-ish keys, 5 min apart
        A=dict((x[0],x[1]) for x in dict(R)[d]);T=[f"{h:02d}{q:02d}" for h in range(24) for q in range(0,60,10)]
        W=27;best=max(range(len(T)-W),key=lambda s:sum(A.get(t,0) for t in T[s:s+W])*(0.6+0.4*random.random()));fr=[]
        K={k[-6:-2] if len(k)>=6 else k:v for k,v in ix.items()}
        for t in T[best:best+W]:
            if t not in K: fr.append(np.full((256,256),np.nan,'f4'));continue
            lo,cs=K[t];b=rng(u,lo,lo+cs+300);n,e=struct.unpack('<HH',b[26:30]);fr.append(grid(zlib.decompressobj(-15).decompress(b[30+n+e:])))
        np.savez_compressed(f'grid/{d}.npz',z=np.array(fr),t=T[best:best+W]);return d,T[best],'ok',int(np.isnan(np.array(fr)).all((1,2)).sum()),'missing'
    except Exception as x: return d,'FAIL',repr(x)[:200]
if __name__=='__main__':
    print('big',big,'moderate',mod,flush=True);t=time.time()
    with cf.ThreadPoolExecutor(6) as ex:
        for r in ex.map(day,big+mod): print(r,int(time.time()-t),'s',flush=True)
