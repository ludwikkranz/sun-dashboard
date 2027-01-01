# inputs for the 12-times-at-once net, on a 2 km, 320 km grid that moves with the rain -> lg/<day>.npz
#  Q: 30 pictures (mean dBZ), O: squares out of 4 with rain / heavy rain, P: pictures 10, 30, 50 min old carried to now, V: motion, B: where the air came from
import sys;sys.path.insert(0,'s')
from common import *
import glob,concurrent.futures as cf
ST=range(5,18);c2=lambda a:a.reshape(a.shape[0],160,2,160,2);u8=lambda a:np.clip(np.round((np.nan_to_num(a,nan=-10)+10)*4),0,255).astype('u1')
cc=np.arange(160)*2+.5;CX,CY=np.meshgrid(cc,cc);k8=np.arange(20)*16+7.5;KX,KY=np.meshgrid(k8,k8)
def tr(V,x,y,mins):   # like back(), for chosen points
    n=max(1,int(np.ceil(mins/10)));h=mins/n;x,y=x.copy(),y.copy();f=lambda a,p,q:map_coordinates(a,[q,p],order=1,mode='nearest')
    for _ in range(n): a,b=x-f(V[0],x,y)*h/2,y-f(V[1],x,y)*h/2;x,y=x-f(V[0],a,b)*h,y-f(V[1],a,b)*h
    return x,y
def run(f):
    day=f[-12:-4];g=f'lg/{day}.npz'
    if os.path.exists(g): return
    try:
        Z,T,ok=load(f)
        if not ok.all(): return day,'incomplete'
        q=c2(Z);Qf=q.mean((2,4));O=np.stack([(q>=20).sum((2,4)),(q>=35).sum((2,4))],1).astype('u1');P=np.zeros((13,3,160,160),'u1');W=np.zeros((13,2,20,20),'f2');B=np.zeros((13,12,2,20,20),'f2');L=np.zeros((13,12),'f4')
        for i,s in enumerate(ST):
            V=velocity(Z,T,s);W[i]=[map_coordinates(v,[KY,KX],order=1) for v in V]
            for j,b in enumerate((1,3,5)): x,y=tr(V,CX,CY,T[s]-T[s-b]);P[i,j]=u8(map_coordinates(Qf[s-b],[(y-.5)/2,(x-.5)/2],order=1,cval=-10))
            for k in range(1,13): L[i,k-1]=T[s+k]-T[s];B[i,k-1]=tr(V,KX,KY,L[i,k-1])
        np.savez_compressed('lg/tmp_'+day+'.npz',Q=u8(Qf),O=O,P=P,V=W,B=B,L=L,T=T);os.replace('lg/tmp_'+day+'.npz',g);return day,'ok'
    except Exception as e: return day,'FAIL',repr(e)[:150]
if __name__=='__main__':
    D=set(json.load(open('split.json'))) if sys.argv[2]=='pool' else {e[1] for e in json.load(open('events_all.json'))+json.load(open('events_oldfmt.json')) if e[0].startswith(sys.argv[2])}
    with cf.ProcessPoolExecutor(int(sys.argv[1])) as ex:
        for r in ex.map(run,[f for f in sorted(glob.glob('polar/2*.npz')) if f[-12:-4] in D]):
            if r and r[1]!='ok': print(*r,flush=True)
