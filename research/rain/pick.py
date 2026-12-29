import urllib.request,re,concurrent.futures as cf,json,struct
B="https://thredds.nci.org.au/thredds/"
t=urllib.request.urlopen(B+"catalog/rq0/71/2026/list/catalog.xml",timeout=40).read().decode();F=re.findall(r'urlPath="([^"]+)"',t)
def g(f):
    for _ in range(2):
        try:
            r=[l.split(',') for l in urllib.request.urlopen(B+"fileServer/"+f,timeout=25).read().decode().splitlines() if l.startswith('71_')]
            return f[-20:-12] if 0 else re.search(r'_(\d{8})_',f).group(1),[(x[2][9:13],float(x[-2]),float(x[-1])) for x in r]
        except Exception as e: err=e
    return None
with cf.ThreadPoolExecutor(8) as ex: R=[x for x in ex.map(g,F) if x and x[1]]
json.dump(R,open('lists.json','w'));print('days',len(R))
# mean low-reflectivity rain area per day
S=sorted(((sum(a for _,a,_ in r)/len(r),max(h for *_,h in r),d) for d,r in R),reverse=True)
print('wettest',[(d,int(a),int(h)) for a,h,d in S[:14]]);print('days with mean echo >1500 km2',sum(a>1500 for a,_,_ in S),'>3000',sum(a>3000 for a,_,_ in S))
def rng(u,a,b): return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':f'bytes={a}-{b}'}),timeout=40).read()
u=B+"fileServer/rq0/71/2026/vol/71_20261225.pvol.zip"
h=rng(u,0,200);sig,ver,fl,meth,*_=struct.unpack('<IHHH',h[:10]);n,e=struct.unpack('<HH',h[26:30]);print('zip method',meth,'(0=stored)',h[30:30+n])
