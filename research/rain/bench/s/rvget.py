# the last 2 h of RainViewer pictures (13) around places where it is raining, on the same 320 x 320 1 km grid as the benchmark -> rv/<t>_<place>.npz
import sys;sys.path.insert(0,'s')
from rvfind import *
from scipy.ndimage import map_coordinates
import os,threading
P=json.load(open(sys.argv[1]));m=json.loads(get('https://api.rainviewer.com/public/weather-maps.json'));F=m['radar']['past'];T=np.array([f['time'] for f in F]);lk=threading.Lock();last=[0]
def tile(u):
    for k in range(4):
        with lk: w=max(0,last[0]+.16-time.time());last[0]=time.time()+w
        time.sleep(w)
        try: return dbz(get(u)).astype('f4')
        except Exception as e: time.sleep(5*(k+1))
    raise IOError(u)
g=np.arange(320)-159.5
for p in P:
    la0,lo0=p[2],p[3];o=f'rv/{T[-1]}_{la0:.0f}_{lo0:.0f}.npz'
    if os.path.exists(o): continue
    la=la0-np.degrees(g/6371)[:,None];lo=lo0+np.degrees(g[None]/6371/np.cos(np.radians(la)));S=512*128;px=(lo+180)/360*S-.5;py=(1-np.arcsinh(np.tan(np.radians(np.broadcast_to(la,lo.shape))))/np.pi)/2*S-.5
    x0,x1,y0,y1=int(px.min())//512,int(px.max()+1)//512,int(py.min())//512,int(py.max()+1)//512;K=[(f,x,y) for f in range(len(F)) for y in range(y0,y1+1) for x in range(x0,x1+1)]
    try:
        with cf.ThreadPoolExecutor(6) as ex: R=dict(zip(K,ex.map(lambda k:tile(f"{m['host']}{F[k[0]]['path']}/512/7/{k[1]%128}/{k[2]}/2/1_0.png"),K)))
    except Exception as e: print('fail',p,e,flush=True);continue
    A=np.stack([np.block([[R[f,x,y] for x in range(x0,x1+1)] for y in range(y0,y1+1)]) for f in range(len(F))]);Z=np.stack([map_coordinates(a,[py-y0*512,px-x0*512],order=1) for a in A])
    np.savez_compressed(o,Z=np.round(Z*4).astype('u1'),raw=np.round(A*3).astype('u1'),T=T,la=la0,lo=lo0,org=[x0,y0]);print(o,len(K),round(float((Z[-1]>=20).mean()),2),flush=True)
