# Fetch only the lowest radar sweep (DBZH) of a scan from NCI's daily zips, by HTTP range.
# Early years store the lowest sweep first. Later years store it about 70% in, so we pick up the
# deflate stream mid-file (find a block start, decode with an empty window) and rely on the inner
# zlib checksum of each HDF5 chunk to prove that what we got is intact.
import urllib.request,struct,zlib,numpy as np,time
B="https://thredds.nci.org.au/thredds/fileServer/rq0/71/"
def rng(u,a,b,tries=4):
    for k in range(tries):
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers={'Range':f'bytes={a}-{b}'}),timeout=100)
            return r.read(),int(r.headers['Content-Range'].split('/')[1])
        except Exception as e: err=e;time.sleep(3*(k+1))
    raise err
def url(d): return B+f"{d[:4]}/vol/71_{d}.pvol.zip"
def index(u):
    _,N=rng(u,0,0);t,_=rng(u,max(0,N-70000),N-1);i=t.rfind(b'PK\5\6');sz,off=struct.unpack('<II',t[i+12:i+20])
    c=t[len(t)-(N-off):] if N-off<=len(t) else rng(u,off,off+sz-1)[0];out={};p=0
    while c[p:p+4]==b'PK\1\2':
        cs,us=struct.unpack('<II',c[p+20:p+28]);n,e,k=struct.unpack('<HHH',c[p+28:p+34]);lo,=struct.unpack('<I',c[p+42:p+46]);nm=c[p+46:p+46+n].decode()
        k6=nm.split('_')[2][:6] if nm.count('_')>1 else ''
        if k6.isdigit(): out[k6]=(lo,cs,us,46-16+n)
        p+=46+n+e+k   # HHMMSS -> offset, sizes, local header length
    return out
def streams(raw,limit=None):
    out=[];p=0
    while True:
        c=[i for i in (raw.find(h,p) for h in (b'\x78\x9c',b'\x78\x5e',b'\x78\x01',b'\x78\xda')) if i>=0]
        if not c: return out
        i=min(c);o=zlib.decompressobj()
        try:
            v=o.decompress(raw[i:i+900000])
            if o.eof and len(v)>=360*20: out.append((i,v));p=len(raw[i:i+900000])-len(o.unused_data)+i
            else: p=i+1
        except zlib.error: p=i+1
        if limit and len(out)>=limit: return out
import ctypes as C,ctypes.util
Z=C.CDLL(ctypes.util.find_library('z') or 'libz.so.1')
class ZS(C.Structure): _fields_=[('ni',C.c_void_p),('ai',C.c_uint),('ti',C.c_ulong),('no',C.c_void_p),('ao',C.c_uint),('to',C.c_ulong),('msg',C.c_char_p),('st',C.c_void_p),('za',C.c_void_p),('zf',C.c_void_p),('op',C.c_void_p),('dt',C.c_int),('ad',C.c_ulong),('rs',C.c_ulong)]
Z.zlibVersion.restype=C.c_char_p
def inflate(b,k):
    # raw inflate from bit k of the first byte (inflatePrime keeps byte alignment right for stored blocks)
    s=ZS();Z.inflateInit2_(C.byref(s),-15,Z.zlibVersion(),C.sizeof(ZS));Z.inflateSetDictionary(C.byref(s),bytes(32768),32768)
    if k: Z.inflatePrime(C.byref(s),8-k,b[0]>>k);b=b[1:]
    ib=C.create_string_buffer(b,len(b));n=len(b)*6+1000;ob=C.create_string_buffer(n);s.ni=C.addressof(ib);s.ai=len(b);s.no=C.addressof(ob);s.ao=n
    Z.inflate(C.byref(s),0);t=s.to;Z.inflateEnd(C.byref(s));return ob.raw[:t]
def resync(buf,need=60000):
    a=np.frombuffer(buf,'u1').astype('u2');bits=np.unpackbits(np.frombuffer(buf[:need+400],'u1'),bitorder='little').astype('i4');n=need*8
    v=lambda p,k:sum(bits[p+j]<<j for j in range(k));P=np.arange(n);P=P[(bits[P]==0)&(bits[P+1]==0)&(bits[P+2]==1)];P=P[(v(P+3,5)<=29)&(v(P+8,5)<=29)]
    hc=v(P+13,4)+4;K=np.zeros(len(P))
    for j in range(19): l=v(P+17+3*j,3);K+=np.where((j<hc)&(l>0),2.0**-l,0)
    for p in P[np.abs(K-1)<1e-9]:
        y,k=divmod(int(p),8)
        if len(inflate(buf[y:y+40000],k))<30000: continue
        r=inflate(buf[y:],k)
        if len(r)>.95*(len(buf)-y): return r   # a real start decodes to the end, a lucky one breaks off
    return None
def early(u,m):
    lo,cs,us,hl=m;a=lo
    for n in (190_000,420_000):
        raw,_=rng(u,a,a+min(n,cs+hl)-1);q=struct.unpack('<HH',raw[26:30]);raw=raw[30+sum(q):];raw=zlib.decompressobj(-15).decompress(raw);s=[v for _,v in streams(raw,2) if len(set(v))>=45]   # 2018-19 files start with a class map, which has few distinct values
        if s: return s[0]
    return None
def late(u,m,st):
    lo,cs,us,hl=m;a=lo+hl;f=st.get('f')
    tries=[(f-.035,f+.045)] if f else [];tries+=[(.60,.80),(.45,.95)]
    for x,y in tries:
        p=a+int(cs*x);buf,_=rng(u,p,min(a+int(cs*y),a+cs)-1);raw=resync(buf)
        if raw is None: continue
        S=streams(raw)
        for i in range(1,len(S)):
            b,pb=len(S[i][1]),len(S[i-1][1])
            if b%360==0 and 1190<=b//360<=1400 and pb not in(b,2*b):   # first field of the lowest sweep
                st['f']=x+(y-x)*S[i][0]/len(raw);return S[i][1]
    return None
def pairs(S):   # DBZH is followed 3 fields later by TH, the same picture before clutter removal: find such pairs
    A=[np.frombuffer(v,'u1')[::7].astype('f4') if 1190<=len(v)/360<=1400 and v.count(255)<20 else None for _,v in S];out=[]
    for i,a in enumerate(A):
        for j in (i+3,i+2):
            if a is not None and j<len(A) and A[j] is not None and len(A[j])==len(a) and a.std()>1 and A[j].std()>1:
                w=a>0
                if w.mean()>.002 and np.median(np.abs(a[w]-A[j][w]))<=3 and np.corrcoef(a[w],A[j][w])[0,1]>.6: out.append(i);break
    return out
def mid(u,m,st):   # Oct 2020 to Dec 2023: the two lowest sweeps are equally long. The lowest comes second, so take the last pair
    lo,cs,us,hl=m;a=lo+hl
    for x,y in ([st['w']] if 'w' in st else [])+[(.42,.82),(.47,.86),(.40,.95)]:
        buf,_=rng(u,a+int(cs*x),min(a+int(cs*y),a+cs)-1);raw=resync(buf)
        if raw is None: continue
        S=streams(raw);p=pairs(S)
        if p: st['w']=(x,y);return S[p[-1]][1]
    return None
xx,yy=np.meshgrid(np.arange(-127.5,128),np.arange(127.5,-128,-1));rr=np.hypot(xx,yy);az=np.degrees(np.arctan2(xx,yy))%360
def polar(v):   # 360 rays x 300 one-km gates, mean rain power, 0.5 dBZ steps from -32, 0 = nothing
    v=np.frombuffer(v,'u1').reshape(360,-1);q=np.where(v==0,0.,10**((v*.5-32)/10));m=min(300,q.shape[1]//4);q=q[:,:m*4].reshape(360,m,4).mean(2)
    o=np.zeros((360,300),'u1');o[:,:m]=np.clip(np.round((10*np.log10(np.maximum(q,1e-3))+32)*2),0,255);return o
