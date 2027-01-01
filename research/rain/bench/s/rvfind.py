import json,io,sys,time,urllib.request,numpy as np,concurrent.futures as cf
from PIL import Image
U='Mozilla/5.0';get=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':U}),timeout=40).read()
RV='88ddee,6cd1eb,51c5e8,36bae5,1baee2,00a3e0,009ad5,0091ca,0088bf,007fb4,0077aa,0070a3,00699c,006295,005b8e,005588,005180,004e78,004a70,004768,ffee00,ffe000,ffd200,ffc500,ffb700,ffaa00,ff9f00,ff9500,ff8b00,ff8100,ff4400,f23600,e62800,d91b00,cd0d00,c10000,a80000,8f0000,760000,5d0000,ffaaff,ff9fff,ff95ff,ff8bff,ff81ff,ff77ff,ff6cff,ff62ff,ff58ff,ff4eff,ffffff'.split(',')
LK=np.full(1<<24,0,'u1');[LK.__setitem__(int(h,16),15+i) for i,h in reversed(list(enumerate(RV)))]
def dbz(png):
    a=np.array(Image.open(io.BytesIO(png)).convert('RGBA')).astype(int);o=LK[(a[...,0]<<16)|(a[...,1]<<8)|a[...,2]].astype('f4');al=a[...,3];return np.where(al<255,np.maximum(0,(al-20)/7.1-10),o)*(al>0)
if __name__=='__main__':
    m=json.loads(get('https://api.rainviewer.com/public/weather-maps.json'));f=m['radar']['past'][-1];Z=3
    def t(a):
        x,y=a
        try: return a,dbz(get(f"{m['host']}{f['path']}/512/{Z}/{x}/{y}/2/1_0.png"))
        except Exception as e: return a,np.zeros((512,512))
    W=np.zeros((4096,4096),'f4')
    with cf.ThreadPoolExecutor(4) as ex:
        for (x,y),d in ex.map(t,[(x,y) for x in range(8) for y in range(2,6)]): W[y*512:y*512+512,x*512:x*512+512]=d
    lat=np.degrees(2*np.arctan(np.exp(np.pi*(1-2*(np.arange(4096)+.5)/4096)))-np.pi/2);C=[]
    for la in np.arange(-46,52,2.):
        if abs(la)<22: continue
        r=int(np.argmin(abs(lat-la)));h=max(3,int(160/(40075/4096*np.cos(np.radians(la)))))
        for c in range(h,4096-h,h): w=W[r-h:r+h,c-h:c+h];C.append(((w>=20).mean(),(w>=35).mean(),float(la),(c+.5)/4096*360-180))
    C=[c for c in C if c[0]>.08];C.sort(key=lambda c:-c[0]);P=[]
    for c in C:
        if all(abs(c[2]-p[2])>3.5 or abs(c[3]-p[3])>4 for p in P): P.append(c)
    P.sort(key=lambda c:c[2]);[print('%.2f %.3f %.0f %.1f'%c) for c in P];json.dump(P,open('rv/places.json','w'))
